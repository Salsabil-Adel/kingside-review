/**
 * Proves the REFERENCE rules implementation (used by other tests) is correct:
 * perft node counts are the standard published numbers for these positions.
 * Then uses it to check that every Phase 1 PGN fixture is truly legal.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePgnText } from '../../src/services/pgn/tokenizer';
import { buildGameFromRaw } from '../../src/services/pgn/buildGame';
import { validateGame } from '../../src/services/pgn/validateGame';
import { importPgnText } from '../../src/services/pgn';
import { perft, referenceRules, referenceValidator } from '../support/referenceRules';
import { readPgn } from '../helpers';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const PERFT: Array<[string, string, number[]]> = [
  ['start position', START, [20, 400, 8902, 197281]],
  ['Kiwipete', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]],
  ['endgame (ep/pins)', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238]],
  ['castling + promotion', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]],
  ['promotion-heavy', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379]],
  ['middlegame', 'r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10', [46, 2079, 89890]],
];

for (const [name, fen, counts] of PERFT) {
  test(`perft: ${name}`, () => {
    counts.forEach((expected, i) => assert.equal(perft(fen, i + 1), expected, `depth ${i + 1}`));
  });
}

test('SAN generation: disambiguation, captures, promotion, castling, check and mate suffixes', () => {
  const san = (fen: string) => referenceRules.legalMoves(fen).map((m) => m.san);
  assert.ok(san(START).includes('Nf3') && san(START).includes('e4'));
  // two knights can reach d2 -> file disambiguation; rook pair on a file -> rank disambiguation
  const two = san('4k3/8/8/8/8/5N2/8/1N2K3 w - - 0 1');
  assert.ok(two.includes('Nbd2') && two.includes('Nfd2'));
  const rooks = san('4k3/R7/8/8/8/8/R7/4K3 w - - 0 1');
  assert.ok(rooks.includes('R7a3') && rooks.includes('R2a3'));
  assert.ok(san('7k/P7/6K1/8/8/8/8/8 w - - 0 1').includes('a8=Q#'));
  assert.ok(san('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1').includes('O-O-O'));
  assert.ok(san('rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3').includes('exd6'));
});

test('status: checkmate, stalemate, check, insufficient material', () => {
  const s = (fen: string) => referenceRules.status(fen);
  assert.equal(s('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3').checkmate, true);
  assert.equal(s('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1').stalemate, true);
  assert.equal(s('4k3/8/8/8/8/8/4q3/4K3 w - - 0 1').inCheck, true);
  assert.equal(s('4k3/8/8/8/8/8/8/4K3 w - - 0 1').draw, true);
  assert.equal(s(START).gameOver, false);
});

test('uciLineToSan converts a line and stops at the first illegal move', () => {
  assert.deepEqual(referenceRules.uciLineToSan(START, ['e2e4', 'e7e5', 'g1f3']), ['e4', 'e5', 'Nf3']);
  assert.deepEqual(referenceRules.uciLineToSan(START, ['e2e4', 'e7e5', 'e1e5', 'g1f3']), ['e4', 'e5']);
  assert.deepEqual(referenceRules.uciLineToSan('garbage', ['e2e4']), []);
});

test('play(): legal moves apply, illegal ones return null, en passant and promotion work', () => {
  assert.equal(referenceRules.play(START, { from: 'e2', to: 'e5' }), null);
  const r = referenceRules.play(START, { from: 'e2', to: 'e4' });
  assert.equal(r?.san, 'e4');
  assert.ok(r?.fenAfter.startsWith('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq'));
  const ep = referenceRules.play('rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3', { from: 'e5', to: 'd6' });
  assert.ok(ep?.fenAfter.startsWith('rnbqkbnr/ppp1pppp/3P4/8/8/8/PPPP1PPP/RNBQKBNR b '));
  const promo = referenceRules.play('7k/P7/6K1/8/8/8/8/8 w - - 0 1', { from: 'a7', to: 'a8', promotion: 'n' });
  assert.equal(promo?.san, 'a8=N');
  assert.equal(referenceRules.play('7k/P7/6K1/8/8/8/8/8 w - - 0 1', { from: 'a7', to: 'a8' }), null); // promotion piece required
});

// ---- Phase 1 fixtures verified with real rules (offline!) ----

const GOOD: Array<[string, 'checkmate' | 'stalemate' | 'ongoing']> = [
  ['fools-mate.pgn', 'checkmate'],
  ['scholars-mate.pgn', 'checkmate'],
  ['stalemate-loyd.pgn', 'stalemate'],
  ['opera-game-chesscom.pgn', 'checkmate'],
  ['messy-formatting.pgn', 'ongoing'],
  ['en-passant-unfinished.pgn', 'ongoing'],
  ['promotion-mate-fen.pgn', 'checkmate'],
  ['black-to-move-fen.pgn', 'ongoing'],
  ['bom-crlf.pgn', 'checkmate'],
];

for (const [file, outcome] of GOOD) {
  test(`fixture is legal under real rules: ${file}`, () => {
    const raw = parsePgnText(readPgn(file))[0];
    const fen = raw.headers.FEN ?? null;
    const r = referenceValidator.replay(raw.moves.map((m) => m.san), fen);
    assert.equal(r.ok, true, r.error ? `failed at ply ${r.error.ply} (${r.error.san})` : '');
    assert.equal(r.outcome, outcome);
    // SAN written in the fixture must equal the SAN generated by the rules (apart from 0-0 normalisation)
    assert.deepEqual(r.moves.map((m) => m.san), raw.moves.map((m) => m.san));
  });
}

test('fixture facts: Opera Game castling, en passant square, promotion', () => {
  const opera = parsePgnText(readPgn('opera-game-chesscom.pgn'))[0];
  const r = referenceValidator.replay(opera.moves.map((m) => m.san), null);
  assert.equal(r.moves[22].uci, 'e1c1');
  assert.equal(r.moves[32].uci, 'd1d8');
  const ep = referenceValidator.replay(parsePgnText(readPgn('en-passant-unfinished.pgn'))[0].moves.map((m) => m.san), null);
  assert.equal(ep.moves[4].uci, 'e5d6');
  assert.ok(ep.moves[4].fenAfter.startsWith('rnbqkbnr/1pp1pppp/p2P4/8/8/8/PPPP1PPP/RNBQKBNR b '));
  assert.ok(ep.moves[5].fenAfter.startsWith('rnbqkbnr/1p2pppp/p2p4/8/8/8/PPPP1PPP/RNBQKBNR w '));
  const promo = parsePgnText(readPgn('promotion-mate-fen.pgn'))[0];
  assert.equal(referenceValidator.replay(['a8=Q#'], promo.headers.FEN).moves[0].uci, 'a7a8q');
});

test('the illegal-move fixture is rejected with the exact failing move (Phase 1 pipeline + real rules)', () => {
  const { games } = importPgnText(readPgn('illegal-move.pgn'), referenceValidator);
  assert.deepEqual(games[0].validation, { state: 'invalid', message: 'Move 2. Qxf7# is not legal in this position.', ply: 3 });
});

test('every good fixture validates through the full Phase 1 pipeline with real rules', () => {
  for (const [file] of GOOD) {
    const g = validateGame(buildGameFromRaw(parsePgnText(readPgn(file))[0], 'pgn'), referenceValidator);
    assert.deepEqual(g.validation, { state: 'valid' }, file);
  }
});
