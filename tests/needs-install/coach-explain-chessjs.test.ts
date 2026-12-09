/**
 * REQUIRES `npm install` (real chess.js). The explanations rely on asking "what could the other side capture
 * if it were its turn?", which hands the turn over in a FEN. This checks that chess.js and the independent
 * reference rules agree on those facts and on the finished explanations.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { explainMove } from '../../src/coach/explain';
import { judgeMove } from '../../src/coach/judge';
import { OPPONENT, YOU } from '../../src/coach/phrases';
import { exchangeGain, threatsAgainst } from '../../src/coach/threats';
import { createChessJsRules } from '../../src/rules/chessJsRules';
import { referenceRules } from '../support/referenceRules';
import { authored, cp, mate } from '../support/authored';

const cjs = createChessJsRules();
const POSITIONS = [
  '4k3/8/8/4p3/5n2/3B4/8/3R2K1 w - - 0 1',
  '4k3/8/8/4p3/5n2/3B4/8/4R1K1 w - - 0 1',
  '4k3/8/8/4p3/5n2/3B4/8/4R1K1 b - - 0 1',
  '4k3/8/8/1p6/2B5/8/8/4K3 w - - 0 1',
  '4k3/8/7p/6N1/8/8/8/4K3 b - - 0 1',
  '4k3/8/8/4p3/3Q1B2/8/8/4K3 w - - 0 1',
  '4k3/8/8/8/8/8/4q3/4K3 w - - 0 1', // White in check: cannot be assessed
  'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3',
  'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
];
const key = (t: ReturnType<typeof threatsAgainst>) => (t === null ? 'cannot-assess' : t.map((x) => `${x.attacker}${x.attackerSquare}x${x.victim}${x.victimSquare}:${x.gain}${x.undefended ? 'u' : ''}`).sort().join(','));

test('threats agree between chess.js and the reference rules, for both colours', () => {
  for (const fen of POSITIONS) for (const side of ['w', 'b'] as const) assert.equal(key(threatsAgainst(fen, side, cjs)), key(threatsAgainst(fen, side, referenceRules)), `${fen} ${side}`);
});

test('exchange values agree on every occupied square of the sample positions', () => {
  for (const fen of POSITIONS.slice(0, 6)) {
    for (const file of 'abcdefgh') for (const rank of '12345678') {
      const sq = `${file}${rank}`;
      assert.equal(exchangeGain(fen, sq, cjs), exchangeGain(fen, sq, referenceRules), `${fen} ${sq}`);
    }
  }
});

test('whole explanations are identical with chess.js and with the reference rules', () => {
  const scholarBefore = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3';
  const cases = [
    { fen: POSITIONS[0], uci: 'd1e1', before: authored('x', [{ score: cp(400), pv: ['d3c2', 'f4d5'] }]), after: authored('y', [{ score: cp(100), pv: ['f4d3', 'e1d1', 'd3b2'] }]) },
    { fen: '4k3/8/7p/8/8/5N2/8/4K3 w - - 0 1', uci: 'f3g5', before: authored('x', [{ score: cp(200), pv: ['f3d4', 'e8d7'] }]), after: authored('y', [{ score: cp(-100), pv: ['h6g5'] }]) },
    { fen: '4k3/8/8/1p6/2B5/8/8/4K3 w - - 0 1', uci: 'e1d2', before: authored('x', [{ score: cp(300), pv: ['c4b3', 'b5b4'] }]), after: authored('y', [{ score: cp(-50), pv: ['b5c4', 'd2c3'] }]) },
    { fen: scholarBefore, uci: 'g8f6', before: authored('x', [{ score: cp(30), pv: ['g7g6', 'h5f3'] }]), after: authored('y', [{ score: mate(1), pv: ['h5f7'] }]) },
    { fen: '4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1', uci: 'e1e2', before: authored('x', [{ score: cp(500), pv: ['d1d5'] }]), after: authored('y', [{ score: cp(-420), pv: ['d5g5'] }]) },
  ];
  for (const c of cases) {
    const run = (rules: typeof cjs) => {
      const j = judgeMove({ fenBefore: c.fen, uci: c.uci, before: c.before, after: c.after, rules });
      assert.ok(j);
      const e = explainMove(j, { mover: YOU, opp: OPPONENT }, rules);
      return JSON.stringify({ t: e.timing, m: e.mistake, th: e.threat, f: e.fix, c: e.caveat });
    };
    assert.equal(run(cjs), run(referenceRules), `${c.fen} ${c.uci}`);
  }
});
