/**
 * The actionable explanations. Positions are real and legal (reference rules); the engine lines are
 * AUTHORED (tests/support/authored.ts), not Stockfish output. What is tested is that every claim about the
 * board is TRUE: which piece is at risk, who attacks it, what is better, and that nothing is invented.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePlacement } from '../../src/board/fen';
import { explainMove, explainSlip, standingPhrase, joinList, type Explanation } from '../../src/coach/explain';
import { judgeMove } from '../../src/coach/judge';
import { colorSide, OPPONENT, YOU, type Side } from '../../src/coach/phrases';
import { referenceRules as rules } from '../support/referenceRules';
import { authored, cp, mate } from '../support/authored';
import type { AnalysisSnapshot } from '../../src/engine/UciEngine';

const text = (e: Explanation) => [...e.mistake, ...e.threat, ...e.fix, e.caveat ?? ''].join(' ').replace(/[⟦⟧]/g, '');

interface Sc {
  fen: string;
  uci: string;
  before: AnalysisSnapshot;
  after: AnalysisSnapshot | null;
}
function run(sc: Sc, sides = { mover: YOU as Side, opp: OPPONENT as Side }, slip = false) {
  const j = judgeMove({ fenBefore: sc.fen, uci: sc.uci, before: sc.before, after: sc.after, rules });
  assert.ok(j, 'judgement');
  return { j, e: slip ? explainSlip(j, sides, rules) : explainMove(j, sides, rules) };
}

// ---- A. the rook that protected the bishop moves away ----
const A: Sc = {
  fen: '4k3/8/8/4p3/5n2/3B4/8/3R2K1 w - - 0 1',
  uci: 'd1e1',
  before: authored('x', [{ score: cp(400), pv: ['d3c2', 'f4d5', 'g1f1', 'e8d7'] }]),
  after: authored('y', [{ score: cp(100), pv: ['f4d3', 'e1d1', 'd3b2'] }]),
};
test('A: moving the defender: says which piece was protecting what, what the opponent takes, and the safe alternative', () => {
  const { e } = run(A);
  assert.equal(e.timing, 'immediate');
  assert.equal(e.mistake[0], 'Your rook was protecting your bishop on d3, and moving it away left that piece with no protection.');
  assert.match(e.threat[0], /^Your opponent can now play ⟦Nxd3⟧, capturing your bishop on d3\.$/);
  assert.match(e.threat.join(' '), /likely continuation: .*⟦Nxd3⟧/);
  assert.match(e.threat.join(' '), /leaving you a piece \(about 3 points\) down/);
  assert.equal(e.fix[0], 'You should have played ⟦Bc2⟧, moving your bishop to safety.');
  assert.match(e.fix[1], /^After ⟦Bc2⟧, your opponent would most likely answer ⟦Nd5⟧, and none of your pieces would be in danger\.$/);
  assert.equal(e.caveat, null);
});

// ---- B. a piece is moved into an attack ----
const B: Sc = {
  fen: '4k3/8/7p/8/8/5N2/8/4K3 w - - 0 1',
  uci: 'f3g5',
  before: authored('x', [{ score: cp(200), pv: ['f3d4', 'e8d7'] }]),
  after: authored('y', [{ score: cp(-100), pv: ['h6g5'] }]),
};
test('B: moving into an attack names the piece, the attacker and that nothing protects it', () => {
  const { e } = run(B);
  assert.equal(e.timing, 'immediate');
  assert.equal(e.mistake[0], 'You moved your knight to g5, where the pawn on h6 can capture it and nothing protects it.');
  assert.match(e.threat[0], /^Your opponent can now play ⟦hxg5⟧, capturing your knight on g5\.$/);
  assert.match(e.fix[0], /^You should have played ⟦Nd4⟧, putting your knight on a safe square instead\.$/);
});

// ---- C. an existing threat is ignored ----
const C_FEN = '4k3/8/8/1p6/2B5/8/8/4K3 w - - 0 1';
const C = (best: string[]): Sc => ({
  fen: C_FEN,
  uci: 'e1d2',
  before: authored('x', [{ score: cp(300), pv: best }]),
  after: authored('y', [{ score: cp(-50), pv: ['b5c4', 'd2c3'] }]),
});
test('C: an ignored attack on a piece is called out, with the retreat or the capture of the attacker', () => {
  const retreat = run(C(['c4b3', 'b5b4'])).e;
  assert.equal(retreat.mistake[0], 'Your bishop on c4 was already under attack from the pawn on b5, and ⟦Kd2⟧ did not deal with it.');
  assert.equal(retreat.fix[0], 'You should have played ⟦Bb3⟧, moving your bishop to safety.');
  const take = run(C(['c4b5', 'e8d8'])).e;
  assert.equal(take.fix[0], 'You should have played ⟦Bxb5+⟧, taking the pawn that was attacking it.');
});

// ---- D. the loss comes a few moves later ----
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
test('D: a tactic that arrives later is described as later, not as an immediate capture', () => {
  const { e } = run({
    fen: START,
    uci: 'a2a3',
    before: authored('x', [{ score: cp(30), pv: ['e2e4', 'e7e5'] }]),
    after: authored('y', [{ score: cp(-80), pv: ['d7d5', 'e2e4', 'd5e4', 'b1c3'] }]),
  });
  assert.equal(e.timing, 'later');
  assert.equal(e.threat[0], "Nothing is hanging this very second, but the engine's line shows trouble a few moves later: 1... ⟦d5⟧ 2. ⟦e4⟧ ⟦dxe4⟧ 3. ⟦Nc3⟧.");
  assert.equal(e.threat[1], 'In that line your opponent wins your pawn on e4.');
  assert.ok(!/can now play/.test(text(e)));
});

// ---- E/F. positional and unclear: honest, no invented threats ----
test('E: a purely positional difference says so, and names no threat', () => {
  const quiet = (best: string) =>
    run({
      fen: START,
      uci: 'a2a3',
      before: authored('x', [{ score: cp(30), pv: [best, 'e7e5'] }]),
      after: authored('y', [{ score: cp(-60), pv: ['e7e5', 'e2e4', 'g8f6', 'b1c3'] }]),
    });
  const e = quiet('e2e4').e;
  assert.equal(e.timing, 'positional');
  assert.deepEqual(e.threat, []);
  assert.match(e.caveat ?? '', /no immediate tactic/);
  assert.match(e.caveat ?? '', /cannot point to one concrete reason/);
  assert.equal(e.fix[0], 'A stronger move was ⟦e4⟧.');
  // when the better move has a verifiable point (development), it is stated instead
  const dev = quiet('g1f3').e;
  assert.equal(dev.fix[0], 'A stronger move was ⟦Nf3⟧, developing your knight.');
  assert.ok(!/cannot point to one concrete reason/.test(dev.caveat ?? ''));
});
test('F: a very short or shallow engine line is reported as too little to go on', () => {
  const { e } = run({
    fen: START,
    uci: 'a2a3',
    before: authored('x', [{ score: cp(30), pv: ['e2e4'] }], 6),
    after: authored('y', [{ score: cp(-100), pv: ['e7e5'] }], 6),
  });
  assert.equal(e.timing, 'unclear');
  assert.match(e.caveat ?? '', /too short to point to a specific threat/);
  assert.deepEqual(e.threat, []);
});

// ---- G. checkmate ----
test('G: allowing mate', () => {
  const before = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3';
  const { e } = run({
    fen: before,
    uci: 'g8f6',
    before: authored('x', [{ score: cp(30), pv: ['g7g6', 'h5f3'] }]),
    after: authored('y', [{ score: mate(1), pv: ['h5f7'] }]),
  });
  assert.equal(e.timing, 'mate');
  assert.deepEqual(e.mistake, ['That move allows checkmate.']);
  assert.equal(e.threat[0], 'Your opponent has ⟦Qxf7#⟧, which is checkmate.');
  assert.match(e.fix[0], /^You should have played ⟦g6⟧/);
});

// ---- K. "protecting" is only said when the better move really adds a defender ----
test('K: a better move that protects the attacked piece says "protecting"; one that merely removes the danger says "dealing with"', () => {
  const fen = '4k3/8/8/4p3/5n2/3B4/8/4R1K1 w - - 0 1';
  const after = authored('y', [{ score: cp(-100), pv: ['f4d3', 'f1e2', 'd3e1'] }]);
  const protect = run({ fen, uci: 'g1f1', before: authored('x', [{ score: cp(400), pv: ['e1d1', 'e8d7'] }]), after }).e;
  assert.equal(protect.mistake[0], 'Your bishop on d3 was already under attack from the knight on f4, and ⟦Kf1⟧ did not deal with it.');
  assert.equal(protect.fix[0], 'You should have played ⟦Rd1⟧, protecting your bishop on d3.');
  const scholar = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3';
  const dealing = run({
    fen: scholar,
    uci: 'g8f6',
    before: authored('x', [{ score: cp(30), pv: ['g7g6', 'h5f3'] }]),
    after: authored('y', [{ score: mate(1), pv: ['h5f7'] }]),
  }).e;
  assert.equal(dealing.fix[0], 'You should have played ⟦g6⟧, dealing with the threat to your pawn on f7.');
  assert.ok(!/protecting/.test(dealing.fix[0]));
});

// ---- L. an even trade is not a loss ----
test('L: a capture that is answered by a recapture is not described as winning material', () => {
  const { e } = run({
    fen: START,
    uci: 'a2a3',
    before: authored('x', [{ score: cp(30), pv: ['e2e4', 'e7e5'] }]),
    after: authored('y', [{ score: cp(-60), pv: ['e7e5', 'd2d4', 'e5d4', 'd1d4'] }]),
  });
  assert.equal(e.timing, 'positional');
  assert.ok(!/wins your|can now play|hanging/.test(text(e)), text(e));
});

// ---- M. a missed chance to win material ----
test('M: not taking a free queen is explained as a missed chance, not as "no tactic"', () => {
  const fen = '4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1';
  const { e } = run({
    fen,
    uci: 'e1e2',
    before: authored('x', [{ score: cp(500), pv: ['d1d5'] }]),
    after: authored('y', [{ score: cp(-420), pv: ['d5g5'] }]),
  });
  assert.equal(e.timing, 'missed');
  assert.equal(e.mistake[0], 'You missed a chance to win material: ⟦Rxd5⟧ takes their queen on d5.');
  assert.ok(!/no immediate tactic/.test(text(e)));
  assert.match(e.fix[0], /^You should have played ⟦Rxd5⟧, winning a queen \(about 9 points\)\.$/);
});

// ---- H. when the position cannot be assessed, no "already attacked" claim is made ----
test('H: when the side to move was in check, the coach does not claim a piece was "already under attack"', () => {
  const fen = '4k3/8/8/1p6/2B5/8/8/R3K2r w - - 0 1'; // White is in check from the rook on h1
  const { j, e } = run({
    fen,
    uci: 'e1d2',
    before: authored('x', [{ score: cp(0), pv: ['c4f1'] }]),
    after: authored('y', [{ score: cp(-500), pv: ['b5c4', 'd2c3'] }]),
  });
  assert.equal(e.threatsBefore, null);
  assert.ok(!/already under attack/.test(text(e)), text(e));
  assert.ok(j.played.san.length > 0);
});

// ---- I. the OPPONENT slips: told from the player's side ----
test('I: an opponent slip says what you can win now, using their piece and your attacker', () => {
  const { e } = run(A, { mover: OPPONENT, opp: YOU }, true);
  assert.equal(e.timing, 'immediate');
  assert.equal(e.mistake[0], 'Their bishop on d3 is now hanging, and your knight on f4 can take it.');
  assert.match(e.threat[0], /^Stockfish's move for you is ⟦Nxd3⟧, capturing their bishop on d3\.$/);
  assert.match(e.threat.join(' '), /which wins a piece \(about 3 points\)/);
  assert.deepEqual(e.fix, []);
});

// ---- J. colours when no player is selected ----
test('J: described by colour when no player is selected', () => {
  const { e } = run(A, { mover: colorSide('White'), opp: colorSide('Black') });
  assert.match(e.mistake[0], /^White's rook was protecting White's bishop on d3/);
  assert.match(e.threat[0], /^Black can now play ⟦Nxd3⟧, capturing White's bishop on d3\.$/);
  assert.match(e.fix[0], /^White should have played ⟦Bc2⟧, moving White's bishop to safety\.$/);
  assert.ok(!/\byou(r)?\b/i.test(text(e)));
});

// ---- the grounding sweep ----
const ALL: Sc[] = [A, B, C(['c4b3', 'b5b4']), C(['c4b5', 'e8d8'])];
test('GROUNDING: every "<owner> <piece> on <square>" in the text is a real piece on that square, owned by that side', () => {
  const re = /\b(your|their|the|White's|Black's) (pawn|knight|bishop|rook|queen|king) on ([a-h][1-8])\b/g;
  for (const sc of ALL) {
    for (const [sides, slip] of [[{ mover: YOU, opp: OPPONENT }, false], [{ mover: OPPONENT, opp: YOU }, true], [{ mover: colorSide('White'), opp: colorSide('Black') }, false]] as const) {
      const { e } = run(sc, sides, slip);
      const t = text(e);
      const found = [...t.matchAll(re)];
      for (const [, , name, square] of found) {
        const claim = e.claims.find((c) => c.square === square);
        assert.ok(claim, `"${name} on ${square}" was mentioned without being verified: ${t}`);
        const onBoard = parsePlacement(claim.fen).get(square);
        assert.ok(onBoard && onBoard.type === claim.type && onBoard.color === claim.color, `board disagrees about ${square}`);
        const spoken = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }[claim.type];
        assert.equal(spoken, name, `wrong piece named on ${square}: ${t}`);
      }
      // no percentages and no raw evaluation numbers in coaching text
      assert.ok(!/%/.test(t), t);
      assert.ok(!/[+-]\d+\.\d\d/.test(t), t);
    }
  }
});

test('helpers: plain-language standing and list joining (no numbers)', () => {
  assert.equal(standingPhrase(95), 'completely winning');
  assert.equal(standingPhrase(75), 'clearly better');
  assert.equal(standingPhrase(60), 'a bit better');
  assert.equal(standingPhrase(50), 'about equal');
  assert.equal(standingPhrase(35), 'a bit worse');
  assert.equal(standingPhrase(15), 'clearly worse');
  assert.equal(standingPhrase(3), 'in big trouble');
  assert.equal(joinList([]), '');
  assert.equal(joinList(['a']), 'a');
  assert.equal(joinList(['a', 'b']), 'a and b');
  assert.equal(joinList(['a', 'b', 'c']), 'a, b and c');
});
