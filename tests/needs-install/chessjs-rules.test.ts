/**
 * REQUIRES `npm install` (uses the real chess.js). Compares the chess.js-based RulesEngine
 * used by the app with an independent reference engine that is proven by perft
 * (tests/offline/referenceRules.test.ts). Any disagreement is a real bug in the adapter or chess.js.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createChessJsRules } from '../../src/rules/chessJsRules';
import type { RulesEngine } from '../../src/rules/types';
import { perft, referenceRules } from '../support/referenceRules';

const rules = createChessJsRules();
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const POSITIONS: Array<[string, string, number]> = [
  ['start', START, 3],
  ['Kiwipete', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 2],
  ['endgame (ep/pins)', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', 3],
  ['castling + promotion', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', 2],
  ['promotion-heavy', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', 2],
];

function perftVia(r: RulesEngine, fen: string, depth: number): number {
  const moves = r.legalMoves(fen);
  if (depth === 1) return moves.length;
  let n = 0;
  for (const m of moves) {
    const res = r.play(fen, { from: m.from, to: m.to, promotion: m.promotion });
    if (!res) throw new Error(`play() refused a move that legalMoves() listed: ${m.uci} in ${fen}`);
    n += perftVia(r, res.fenAfter, depth - 1);
  }
  return n;
}

for (const [name, fen, depth] of POSITIONS) {
  test(`chess.js adapter agrees with the reference: ${name}`, () => {
    // same moves with the same SAN at the root
    const a = rules.legalMoves(fen).map((m) => `${m.uci}:${m.san}`).sort();
    const b = referenceRules.legalMoves(fen).map((m) => `${m.uci}:${m.san}`).sort();
    assert.deepEqual(a, b);
    // same node counts through the tree, and equal to the published perft numbers
    assert.equal(perftVia(rules, fen, depth), perft(fen, depth));
  });
}

test('status: checkmate, stalemate, check, insufficient material, normal', () => {
  assert.equal(rules.status('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3').checkmate, true);
  assert.equal(rules.status('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1').stalemate, true);
  assert.equal(rules.status('4k3/8/8/8/8/8/4q3/4K3 w - - 0 1').inCheck, true);
  assert.equal(rules.status('4k3/8/8/8/8/8/8/4K3 w - - 0 1').draw, true);
  const normal = rules.status(START);
  assert.deepEqual({ ...normal }, { turn: 'w', inCheck: false, checkmate: false, stalemate: false, draw: false, gameOver: false });
  assert.equal(rules.status('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3').gameOver, true);
});

test('play(): legal move, illegal move, promotion needs a piece, en passant', () => {
  const e4 = rules.play(START, { from: 'e2', to: 'e4' });
  assert.equal(e4?.san, 'e4');
  assert.equal(e4?.uci, 'e2e4');
  assert.ok(e4?.fenAfter.startsWith('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq'));
  assert.equal(rules.play(START, { from: 'e2', to: 'e5' }), null);
  assert.equal(rules.play('7k/P7/6K1/8/8/8/8/8 w - - 0 1', { from: 'a7', to: 'a8' }), null);
  assert.equal(rules.play('7k/P7/6K1/8/8/8/8/8 w - - 0 1', { from: 'a7', to: 'a8', promotion: 'q' })?.san, 'a8=Q#');
  const ep = rules.play('rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3', { from: 'e5', to: 'd6' });
  assert.ok(ep?.fenAfter.startsWith('rnbqkbnr/ppp1pppp/3P4/8/8/8/PPPP1PPP/RNBQKBNR b '));
});

test('uciLineToSan matches the reference and stops at the first illegal move', () => {
  const line = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5'];
  assert.deepEqual(rules.uciLineToSan(START, line), referenceRules.uciLineToSan(START, line));
  assert.deepEqual(rules.uciLineToSan(START, ['e2e4', 'e7e5', 'e1e5', 'g1f3']), ['e4', 'e5']);
  assert.deepEqual(rules.uciLineToSan(START, ['zzzz']), []);
});

test('invalid FEN never throws', () => {
  assert.deepEqual(rules.legalMoves('nonsense'), []);
  assert.equal(rules.play('nonsense', { from: 'e2', to: 'e4' }), null);
  assert.equal(rules.status('nonsense').gameOver, false);
  assert.deepEqual(rules.uciLineToSan('nonsense', ['e2e4']), []);
});
