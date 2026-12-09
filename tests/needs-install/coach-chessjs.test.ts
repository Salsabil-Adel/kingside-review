/**
 * REQUIRES `npm install` (real chess.js). The coach's board-fact code (captures, attacked pieces,
 * material lines) and whole messages must come out identical with chess.js and with the independent
 * reference rules. A difference means a bug in the chess.js adapter or in how the coach uses it.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { composeMoveComment } from '../../src/coach/compose';
import { judgeMove } from '../../src/coach/judge';
import { attacksBy, describeMove, queenAttackers, traceLine } from '../../src/coach/moveFacts';
import { RecentPhrases } from '../../src/coach/random';
import { createChessJsRules } from '../../src/rules/chessJsRules';
import { referenceRules } from '../support/referenceRules';
import { authored, cp, mate } from '../support/authored';

const cjs = createChessJsRules();
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const POSITIONS = [
  START,
  'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
  'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3',
  '4k3/8/3q4/8/4N3/8/8/4K3 b - - 1 1',
  '4k3/8/3q4/8/8/2N5/8/4K3 w - - 0 1',
  '4k3/8/8/4p3/3Q4/8/8/4K3 w - - 0 1',
  '4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1',
  'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
  'rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3',
  '4k3/8/8/8/8/8/4q3/4K3 w - - 0 1', // White in check
];

const attackKey = (a: ReturnType<typeof attacksBy>) => a.map((x) => `${x.attacker}${x.attackerSquare}x${x.victim}${x.victimSquare}`).sort();

test('describeMove agrees for every legal move of every sample position', () => {
  for (const fen of POSITIONS) {
    for (const m of referenceRules.legalMoves(fen)) {
      const a = describeMove(fen, m.uci, cjs);
      const b = describeMove(fen, m.uci, referenceRules);
      assert.ok(a && b, `${fen} ${m.uci}`);
      const pick = (f: NonNullable<typeof a>) => ({ san: f.san, piece: f.piece, cap: f.captured, chk: f.isCheck, mate: f.isMate, castle: f.castle, promo: f.promotion, dev: f.developsPiece });
      assert.deepEqual(pick(a), pick(b), `${fen} ${m.uci}`);
    }
  }
});

test('attacked pieces and queen threats agree, for both colours', () => {
  for (const fen of POSITIONS) {
    for (const side of ['w', 'b'] as const) {
      assert.deepEqual(attackKey(attacksBy(fen, side, cjs)), attackKey(attacksBy(fen, side, referenceRules)), `${fen} ${side}`);
      assert.deepEqual(attackKey(queenAttackers(fen, side, cjs)), attackKey(queenAttackers(fen, side, referenceRules)), `${fen} ${side}`);
    }
  }
});

test('material lines agree', () => {
  const lines: Array<[string, string[]]> = [
    [START, ['e2e4', 'd7d5', 'e4d5', 'd8d5', 'b1c3', 'd5a5']],
    ['4k3/8/2p5/3p4/8/8/8/3QK3 w - - 0 1', ['d1d5', 'c6d5']],
    ['4k3/1p6/8/8/3N4/8/8/4K3 w - - 0 1', ['d4c6', 'b7c6', 'e1e2', 'c6c5']],
  ];
  for (const [fen, pv] of lines) {
    const a = traceLine(fen, pv, 6, cjs);
    const b = traceLine(fen, pv, 6, referenceRules);
    assert.deepEqual({ net: a.net, steps: a.steps.map((s) => s.san), settled: a.settled }, { net: b.net, steps: b.steps.map((s) => s.san), settled: b.settled });
  }
});

test('whole coach messages are identical with chess.js and with the reference rules', () => {
  const scholarBefore = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3';
  const scholarAfter = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
  const cases = [
    { fen: scholarBefore, uci: 'g8f6', before: authored(scholarBefore, [{ score: cp(30), pv: ['g7g6', 'h5f3'] }]), after: authored(scholarAfter, [{ score: mate(1), pv: ['h5f7'] }]) },
    { fen: '4k3/8/8/4p3/3Q4/8/8/4K3 w - - 0 1', uci: 'e1e2', before: authored('x', [{ score: cp(100), pv: ['d4e5', 'e8d7'] }]), after: authored('y', [{ score: cp(-800), pv: ['e5d4', 'e2d3', 'e8d7', 'd3d4'] }]) },
    { fen: '4k3/8/3q4/8/8/2N5/8/4K3 w - - 0 1', uci: 'c3e4', before: authored('x', [{ score: cp(-600), pv: ['c3e4'] }]), after: authored('y', [{ score: cp(-450), pv: ['d6d5'] }]) },
  ];
  for (const c of cases) {
    for (const who of ['you', 'opponent', 'neutral'] as const) {
      const run = (rules: typeof cjs) => {
        const j = judgeMove({ fenBefore: c.fen, uci: c.uci, before: c.before, after: c.after, rules });
        assert.ok(j);
        return composeMoveComment(j, { fenBefore: c.fen, who, level: 'chatty', recent: new RecentPhrases(), rules, after: c.after, nextId: () => 'id' });
      };
      assert.equal(run(cjs)?.text, run(referenceRules)?.text, `${c.fen} ${c.uci} ${who}`);
    }
  }
});
