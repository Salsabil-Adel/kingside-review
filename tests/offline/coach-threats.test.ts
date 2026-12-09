/**
 * "Which of my pieces can really be won?" Checked on positions whose answer follows from the rules
 * of chess, using the reference rules (proven by perft).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exchangeGain, threatsAgainst } from '../../src/coach/threats';
import { traceLine } from '../../src/coach/moveFacts';
import { referenceRules as rules } from '../support/referenceRules';

const key = (t: ReturnType<typeof threatsAgainst>) => (t ?? ['(cannot assess)' as never]).map((x) => `${x.attacker}${x.attackerSquare}x${x.victim}${x.victimSquare}:${x.gain}${x.undefended ? 'u' : ''}`);

test('exchangeGain: free pieces, defended pieces, and trades that are not worth it', () => {
  // pawn attacks an undefended bishop: wins 3
  assert.equal(exchangeGain('4k3/8/8/1p6/2B5/8/8/4K3 b - - 0 1', 'c4', rules), 3);
  // queen attacks a pawn that is defended by a pawn: capturing loses the queen for a pawn -> declines (0)
  assert.equal(exchangeGain('4k3/8/2p5/3p4/8/8/8/3QK3 w - - 0 1', 'd5', rules), 0);
  // knight takes a bishop that is defended by a rook: knight for bishop is an even trade -> 0
  assert.equal(exchangeGain('4k3/8/8/4p3/5n2/3B4/8/3R2K1 b - - 0 1', 'd3', rules), 0);
  // the same bishop with its defender gone: the knight simply wins it
  assert.equal(exchangeGain('4k3/8/8/4p3/5n2/3B4/8/4R1K1 b - - 0 1', 'd3', rules), 3);
  // a rook takes an undefended pawn: wins it
  assert.equal(exchangeGain('4k3/8/8/8/8/8/3pK3/3R4 w - - 0 1', 'd2', rules), 1);
  // empty square
  assert.equal(exchangeGain('4k3/8/8/8/8/8/8/4K3 w - - 0 1', 'e4', rules), 0);
});

test('exchangeGain respects pins: a pinned defender cannot recapture', () => {
  // White Bb5 pins the black knight on c6 to the king on e8 (b5-c6-d7-e8).
  // The pawn on e5 is attacked by Nf3 and "defended" only by that pinned knight, so Nxe5 wins a pawn.
  const fen = '4k3/8/2n5/1B2p3/8/5N2/8/4K3 w - - 0 1';
  assert.equal(exchangeGain(fen, 'e5', rules), 1);
  // without the pin the knight recaptures and the exchange is knight(3) for pawn(1): declined
  assert.equal(exchangeGain('4k3/8/2n5/4p3/8/5N2/8/4K2B w - - 0 1', 'e5', rules), 0); // bishop on h1 does not guard e5
});

test('threatsAgainst: a hanging bishop, with attacker, value and whether it is defended', () => {
  const t = threatsAgainst('4k3/8/8/1p6/2B5/8/8/4K3 w - - 0 1', 'w', rules); // White to move: the capturer (Black) is flipped in
  assert.deepEqual(key(t), ['pb5xbc4:3u']);
  assert.equal(t?.[0].captureSan, 'bxc4');
});

test('threatsAgainst: an equal trade is not a threat, an unprotected piece is', () => {
  // Re1 leaves the bishop on d3 with no defender: Nxd3 wins it
  const lost = threatsAgainst('4k3/8/8/4p3/5n2/3B4/8/4R1K1 w - - 0 1', 'w', rules);
  assert.deepEqual(key(lost), ['nf4xbd3:3u']);
  // with the rook still on d1 it is only a trade (knight for bishop), so nothing is "threatened"
  assert.deepEqual(threatsAgainst('4k3/8/8/4p3/5n2/3B4/8/3R2K1 w - - 0 1', 'w', rules), []);
});

test('threatsAgainst: several threats are ordered by the value of the piece at risk', () => {
  // a black pawn fork: pawn e5 attacks both the queen d4 and the bishop f4
  const t = threatsAgainst('4k3/8/8/4p3/3Q1B2/8/8/4K3 w - - 0 1', 'w', rules) ?? [];
  assert.deepEqual(t.map((x) => x.victim), ['q', 'b']);
  assert.ok(t.every((x) => x.attacker === 'p'));
});

test('threatsAgainst: works from either side, and for the side that is NOT to move', () => {
  const fen = '4k3/8/8/3n4/8/8/8/3RK3 b - - 0 1';
  assert.deepEqual(key(threatsAgainst(fen, 'b', rules)), ['rd1xnd5:3u']);
  assert.deepEqual(key(threatsAgainst('4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1', 'b', rules)), ['rd1xnd5:3u']);
});

test('threatsAgainst says "cannot assess" (null), not "nothing", when handing over the turn would be illegal', () => {
  // White is in check from the queen on e2; asking about White's pieces needs Black to move, which is not a legal position
  assert.equal(threatsAgainst('4k3/8/8/8/8/8/4q3/4K3 w - - 0 1', 'w', rules), null);
  // a position that can be assessed and has nothing to win gives an empty list
  assert.deepEqual(threatsAgainst('4k3/8/8/8/8/8/8/R3K3 w - - 0 1', 'w', rules), []);
});

test('the king is never listed as a threatened piece', () => {
  assert.deepEqual(threatsAgainst('4k3/8/8/8/8/8/4q3/4K3 b - - 0 1', 'w', rules), []);
});

test('traceLine also reports the position and running material after each half-move', () => {
  const t = traceLine('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', ['e2e4', 'd7d5', 'e4d5', 'd8d5'], 6, rules);
  assert.equal(t.fens.length, 4);
  assert.deepEqual(t.nets, [0, 0, 1, 0]);
  assert.ok(t.fens[0].startsWith('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b '));
});
