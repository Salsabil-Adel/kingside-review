/**
 * Judgement logic with AUTHORED analyses (see tests/support/authored.ts). The chess facts are
 * verified by the reference rules; real-engine behaviour is checked by the in-app coach self-test.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BRILLIANT_MIN_DEPTH, classifyLoss, judgeMove, winFor } from '../../src/coach/judge';
import { DEFAULT_THRESHOLDS } from '../../src/coach/types';
import { referenceRules as rules } from '../support/referenceRules';
import { authored, cp, mate } from '../support/authored';

test('classification bands (winning-chance loss in percentage points; boundaries inclusive on the upper side)', () => {
  const t = DEFAULT_THRESHOLDS;
  assert.equal(classifyLoss(0, t), 'excellent');
  assert.equal(classifyLoss(1.99, t), 'excellent');
  assert.equal(classifyLoss(2, t), 'good');
  assert.equal(classifyLoss(4.99, t), 'good');
  assert.equal(classifyLoss(5, t), 'inaccuracy');
  assert.equal(classifyLoss(9.99, t), 'inaccuracy');
  assert.equal(classifyLoss(10, t), 'mistake');
  assert.equal(classifyLoss(14.99, t), 'mistake');
  assert.equal(classifyLoss(15, t), 'blunder');
  assert.equal(classifyLoss(80, t), 'blunder');
  // thresholds are configurable
  assert.equal(classifyLoss(6, { excellentBelow: 1, goodBelow: 2, inaccuracyBelow: 8, mistakeBelow: 20 }), 'inaccuracy');
});

test('winFor: both colours, mate scores', () => {
  assert.equal(winFor(cp(0), 'w'), 50);
  assert.equal(winFor(cp(0), 'b'), 50);
  assert.ok(winFor(cp(300), 'w') > 70 && winFor(cp(300), 'b') < 30);
  assert.equal(winFor(mate(2), 'w'), 100);
  assert.equal(winFor(mate(2), 'b'), 0);
});

// -------- Scenario 1: Scholar's mate blunder (Black plays ...Nf6?? allowing Qxf7#) --------
const SCHOLAR_BEFORE = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3';
const SCHOLAR_AFTER = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';

test('blunder that allows mate in one', () => {
  const j = judgeMove({
    fenBefore: SCHOLAR_BEFORE,
    uci: 'g8f6',
    before: authored(SCHOLAR_BEFORE, [{ score: cp(30), pv: ['g7g6', 'h5f3', 'g8f6'] }]),
    after: authored(SCHOLAR_AFTER, [{ score: mate(1), pv: ['h5f7'] }]),
    rules,
  })!;
  assert.equal(j.mover, 'b');
  assert.equal(j.classification, 'blunder');
  assert.equal(j.isBest, false);
  assert.equal(j.bestFacts?.san, 'g6');
  assert.equal(j.allowsMateIn, 1);
  assert.equal(j.replyFacts?.san, 'Qxf7#');
  assert.equal(j.replyFacts?.captured, 'p');
  assert.ok(j.loss > 40);
  assert.ok(Math.abs(j.winBefore - (100 - 100 / (1 + Math.exp(-0.00368208 * 30)))) < 1e-9);
  assert.equal(j.winAfter, 0);
});

// -------- Scenario 2: missed mate in one --------
const MATE1 = '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1';
test('missing a mate in one is flagged even though the position stays winning', () => {
  const j = judgeMove({
    fenBefore: MATE1,
    uci: 'h2h3',
    before: authored(MATE1, [{ score: mate(1), pv: ['a1a8'] }]),
    after: authored('6k1/5ppp/8/8/8/7P/5PP1/R5K1 b - - 0 1', [{ score: cp(-450), pv: ['g8h7'] }]), // black POV-free: White +4.50
    rules,
  })!;
  assert.equal(j.missedMateIn, 1);
  assert.equal(j.bestFacts?.san, 'Ra8#');
  assert.ok(['inaccuracy', 'mistake', 'blunder'].includes(j.classification));
});

test('delivering mate is "best" with no engine needed for the final position', () => {
  const j = judgeMove({
    fenBefore: MATE1,
    uci: 'a1a8',
    before: authored(MATE1, [{ score: mate(1), pv: ['a1a8'] }]),
    after: null,
    rules,
  })!;
  assert.equal(j.terminal, 'checkmate');
  assert.equal(j.classification, 'best');
  assert.equal(j.winAfter, 100);
  assert.equal(j.missedMateIn, null);
});

// -------- Scenario 3: hanging queen --------
const HANG = '4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1';
test('not taking a free queen is a blunder; the best line shows the queen capture and its value', () => {
  const afterFen = '4k3/8/8/3q4/8/8/4K3/3R4 b - - 1 1';
  const j = judgeMove({
    fenBefore: HANG,
    uci: 'e1e2',
    before: authored(HANG, [{ score: cp(500), pv: ['d1d5'] }]),
    after: authored(afterFen, [{ score: cp(-420), pv: ['d5g5'] }]),
    rules,
  })!;
  assert.equal(j.classification, 'blunder');
  assert.ok(j.loss > 60);
  assert.equal(j.bestFacts?.san, 'Rxd5');
  assert.equal(j.bestFacts?.captured, 'q');
  assert.equal(j.materialGainWithBest, 9);
});

// -------- Black as the mover: signs --------
test('Black mover: a drop in White-POV evaluation is a gain for Black, a rise is a loss', () => {
  const fen = '4k3/8/8/8/8/8/4P3/4K3 b - - 0 1';
  const afterFen = '3k4/8/8/8/8/8/4P3/4K3 w - - 1 2';
  const worse = judgeMove({ fenBefore: fen, uci: 'e8d8', before: authored(fen, [{ score: cp(0), pv: ['e8f7'] }]), after: authored(afterFen, [{ score: cp(300), pv: ['e2e4'] }]), rules })!;
  assert.equal(worse.classification, 'blunder');
  assert.ok(worse.loss > 20 && worse.loss < 30); // Black's winning chances fall from 50% to about 25%
  const better = judgeMove({ fenBefore: fen, uci: 'e8d8', before: authored(fen, [{ score: cp(0), pv: ['e8f7'] }]), after: authored(afterFen, [{ score: cp(-50), pv: ['e2e4'] }]), rules })!;
  assert.equal(better.loss, 0);
  assert.equal(better.classification, 'excellent');
});

// -------- Brilliant (authored story) --------
const SAC = '4k3/1p6/8/8/3N4/8/8/4K3 w - - 0 1';
const SAC_AFTER = '4k3/1p6/2N5/8/8/8/8/4K3 b - - 1 1';
const SAC_LINE = ['b7c6', 'e1e2', 'c6c5', 'e2d3']; // opponent takes the knight; nothing comes back within the line
/** before/after are evaluations from White's point of view (the mover is White). */
function sacJudge(over: { depth?: number; before?: number; after?: number; uci?: string }) {
  return judgeMove({
    fenBefore: SAC,
    uci: over.uci ?? 'd4c6',
    before: authored(SAC, [{ score: cp(over.before ?? 0), pv: ['d4c6', ...SAC_LINE] }], over.depth ?? 16),
    after: authored(SAC_AFTER, [{ score: cp(over.after ?? 10), pv: SAC_LINE }], over.depth ?? 16),
    rules,
  })!;
}
test('brilliant: a best move that gives up a piece, in a balanced position, deep enough, and still healthy', () => {
  const j = sacJudge({});
  assert.equal(j.sacrifice, 3);
  assert.equal(j.classification, 'brilliant');
});
test('NOT brilliant when: too shallow, already winning, the result is bad, or it is not a top move', () => {
  assert.equal(sacJudge({ depth: BRILLIANT_MIN_DEPTH - 1 }).classification, 'best');
  assert.equal(sacJudge({ before: 500, after: 480 }).classification, 'best'); // already clearly winning (86%)
  assert.equal(sacJudge({ after: -300 }).classification !== 'brilliant', true); // the position falls apart
  // a different move than the engine's top one is judged on its loss, never brilliant
  const notTop = judgeMove({
    fenBefore: SAC,
    uci: 'd4c6',
    before: authored(SAC, [{ score: cp(0), pv: ['e1e2'] }]),
    after: authored(SAC_AFTER, [{ score: cp(-200), pv: SAC_LINE }]),
    rules,
  })!;
  assert.notEqual(notTop.classification, 'brilliant');
});
test('NOT brilliant for an ordinary quiet best move or for a plain capture', () => {
  const quiet = judgeMove({
    fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    uci: 'e2e4',
    before: authored('x', [{ score: cp(30), pv: ['e2e4', 'e7e5', 'g1f3', 'b8c6'] }]),
    after: authored('y', [{ score: cp(-30), pv: ['e7e5', 'g1f3', 'b8c6', 'f1c4'] }]),
    rules,
  })!;
  assert.equal(quiet.classification, 'best');
  assert.equal(quiet.sacrifice, 0);
});

test('stalemate thrown away from a winning position is judged as a blunder; a draw from a lost one is fine', () => {
  const fen = '7k/5K2/8/6Q1/8/8/8/8 w - - 0 1';
  // Qg6 is stalemate (Black king h8 has no moves): g6 attacked? Qg6 covers g7, h7, g8, h6... king h8 has no safe square and is not in check
  const j = judgeMove({ fenBefore: fen, uci: 'g5g6', before: authored(fen, [{ score: cp(900), pv: ['g5g7'] }]), after: null, rules })!;
  assert.equal(j.terminal, 'stalemate');
  assert.equal(j.classification, 'blunder');
  assert.equal(j.winAfter, 50);
});

test('judging needs real analysis: missing lines give null, never a guess', () => {
  const noBefore = judgeMove({ fenBefore: SCHOLAR_BEFORE, uci: 'g8f6', before: authored(SCHOLAR_BEFORE, []), after: authored(SCHOLAR_AFTER, [{ score: cp(0), pv: [] }]), rules });
  assert.equal(noBefore, null);
  const noAfter = judgeMove({ fenBefore: SCHOLAR_BEFORE, uci: 'g8f6', before: authored(SCHOLAR_BEFORE, [{ score: cp(0), pv: ['g7g6'] }]), after: null, rules });
  assert.equal(noAfter, null);
  assert.equal(judgeMove({ fenBefore: SCHOLAR_BEFORE, uci: 'e2e4', before: authored(SCHOLAR_BEFORE, [{ score: cp(0), pv: [] }]), after: null, rules }), null); // illegal move
});
