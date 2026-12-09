/**
 * Board-fact helpers, verified against the REFERENCE rules (proven by perft).
 * Every expected value below follows from the position itself, not from an engine.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attacksBy, describeMove, materialBalance, parseUci, pointsPhrase, queenAttackers, traceLine } from '../../src/coach/moveFacts';
import { referenceRules as rules } from '../support/referenceRules';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

test('material balance counts P1 N3 B3 R5 Q9', () => {
  assert.equal(materialBalance(START), 0);
  assert.equal(materialBalance('4k3/8/8/8/8/8/8/R3K3 w - - 0 1'), 5);
  assert.equal(materialBalance('4k3/pppp4/8/8/8/8/8/3QK3 w - - 0 1'), 5); // Q9 - 4 pawns
  assert.equal(materialBalance('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBN1 w KQkq - 0 1'), -5);
});

test('parseUci', () => {
  assert.deepEqual(parseUci('e2e4'), { from: 'e2', to: 'e4', promotion: undefined });
  assert.equal(parseUci('a7a8q')?.promotion, 'q');
  assert.equal(parseUci('nonsense'), null);
});

test('describeMove: quiet move, development, capture, check, mate, castling, en passant, promotion', () => {
  const e4 = describeMove(START, 'e2e4', rules)!;
  assert.equal(e4.san, 'e4');
  assert.equal(e4.piece, 'p');
  assert.equal(e4.captured, null);
  assert.equal(e4.developsPiece, false);
  const nf3 = describeMove(START, 'g1f3', rules)!;
  assert.deepEqual({ p: nf3.piece, dev: nf3.developsPiece }, { p: 'n', dev: true });
  // black knight development
  assert.equal(describeMove('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', 'g8f6', rules)!.developsPiece, true);
  // a knight moving from a non-home square is not "development"
  assert.equal(describeMove('rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2', 'b8c6', rules)!.developsPiece, true);
  assert.equal(describeMove('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', 'f3g5', rules)!.developsPiece, false);

  const capture = describeMove('rnbqkbnr/ppp2ppp/8/3pp3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 3', 'e4d5', rules)!;
  assert.deepEqual({ cap: capture.captured, san: capture.san }, { cap: 'p', san: 'exd5' });
  const scholars = describeMove('r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', 'h5f7', rules)!;
  assert.deepEqual({ cap: scholars.captured, chk: scholars.isCheck, mate: scholars.isMate }, { cap: 'p', chk: true, mate: true });
  const castle = describeMove('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'e1c1', rules)!;
  assert.equal(castle.castle, 'queenside');
  const ep = describeMove('rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3', 'e5d6', rules)!;
  assert.deepEqual({ cap: ep.captured, san: ep.san }, { cap: 'p', san: 'exd6' });
  const promo = describeMove('7k/P7/6K1/8/8/8/8/8 w - - 0 1', 'a7a8q', rules)!;
  assert.deepEqual({ p: promo.promotion, mate: promo.isMate }, { p: 'q', mate: true });
});

test('describeMove returns null for illegal or impossible moves', () => {
  assert.equal(describeMove(START, 'e2e5', rules), null);
  assert.equal(describeMove(START, 'e4e5', rules), null); // no piece there
  assert.equal(describeMove(START, 'zzzz', rules), null);
  assert.equal(describeMove('garbage', 'e2e4', rules), null);
});

test('traceLine: a clean exchange nets zero, a queen lost for a pawn nets minus 8, the settled point includes recaptures', () => {
  // 1.e4 d5 2.exd5 Qxd5: pawns traded
  const trade = traceLine(START, ['e2e4', 'd7d5', 'e4d5', 'd8d5'], 6, rules);
  assert.equal(trade.net, 0);
  assert.equal(trade.settled, true);
  assert.deepEqual(trade.steps.map((s) => s.san), ['e4', 'd5', 'exd5', 'Qxd5']);
  // white queen takes a defended pawn and is recaptured: from the start of that line White is -8
  const bad = traceLine('4k3/8/2p5/3p4/8/8/8/3QK3 w - - 0 1', ['d1d5', 'c6d5'], 4, rules);
  assert.equal(bad.net, -8);
  // only one ply available: unsettled, counts that single ply
  const one = traceLine('4k3/8/8/3p4/8/8/8/3RK3 w - - 0 1', ['d1d5'], 4, rules);
  assert.deepEqual({ net: one.net, settled: one.settled, plies: one.pliesCounted }, { net: 1, settled: false, plies: 1 });
  // illegal move stops the trace
  assert.equal(traceLine(START, ['e2e4', 'e2e4'], 4, rules).steps.length, 1);
  assert.equal(traceLine(START, [], 4, rules).net, 0);
});

test('traceLine is from the point of view of the side that moves first (Black)', () => {
  // black to move wins a pawn
  const t = traceLine('4k3/8/8/3p4/4P3/8/8/4K3 b - - 0 1', ['d5e4'], 2, rules);
  assert.equal(t.net, 1);
});

test('attacksBy lists real captures, including for the side NOT to move', () => {
  // White queen d1 attacks black queen d5 along the open file; black queen attacks the white queen too
  const fen = '4k3/8/8/3q4/8/8/8/3QK3 w - - 0 1';
  const white = attacksBy(fen, 'w', rules);
  assert.deepEqual(white.map((a) => [a.attacker, a.victim, a.victimSquare]), [['q', 'q', 'd5']]);
  const black = attacksBy(fen, 'b', rules);
  assert.deepEqual(black.map((a) => [a.attacker, a.victim, a.victimSquare]), [['q', 'q', 'd1']]);
  // nothing attacked at the start
  assert.deepEqual(attacksBy(START, 'w', rules), []);
  assert.deepEqual(attacksBy(START, 'b', rules), []);
});

test('attacksBy refuses to guess when the other side is in check (switching the turn would be illegal)', () => {
  const inCheck = '4k3/8/8/8/8/8/4q3/4K3 w - - 0 1'; // White is in check from the queen
  assert.deepEqual(attacksBy(inCheck, 'b', rules), []);
});

test('queenAttackers: only cheaper pieces count as a real threat', () => {
  // a black pawn attacks the white queen on d4 (pawn e5 attacks d4 and f4)
  const pawnThreat = '4k3/8/8/4p3/3Q4/8/8/4K3 w - - 0 1';
  assert.deepEqual(queenAttackers(pawnThreat, 'w', rules).map((a) => [a.attacker, a.attackerSquare]), [['p', 'e5']]);
  // queen vs queen facing each other is not "queen in danger"
  assert.deepEqual(queenAttackers('4k3/8/8/3q4/8/8/8/3QK3 w - - 0 1', 'w', rules), []);
  // no queen, no threat
  assert.deepEqual(queenAttackers(START, 'w', rules), []);
  // a knight fork-type attack on the black queen, while it is White's turn
  const knight = '4k3/8/3q4/8/4N3/8/8/4K3 b - - 0 1'; // Ne4 attacks d6; Black to move
  assert.deepEqual(queenAttackers(knight, 'b', rules).map((a) => a.attacker), ['n']);
});

test('pointsPhrase', () => {
  assert.equal(pointsPhrase(1), 'a pawn');
  assert.equal(pointsPhrase(3), 'a piece (about 3 points)');
  assert.equal(pointsPhrase(9), 'a queen (about 9 points)');
  assert.equal(pointsPhrase(4), 'about 4 points of material');
});
