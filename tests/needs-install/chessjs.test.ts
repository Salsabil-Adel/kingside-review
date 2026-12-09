/**
 * REQUIRES `npm install` (uses the real chess.js rules engine). No internet needed once installed.
 * These tests check actual chess rules: legality, SAN, castling, en passant, promotion,
 * checkmate and stalemate detection.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createChessJsValidator } from '../../src/services/pgn/chessJsValidator';
import { importPgnText } from '../../src/services/pgn';
import { mapChessComGame } from '../../src/services/chesscom/mapper';
import type { ChessComGameJson } from '../../src/services/chesscom/types';
import { validateGame } from '../../src/services/pgn/validateGame';
import { parsePgnText } from '../../src/services/pgn/tokenizer';
import { readJson, readPgn } from '../helpers';

const validator = createChessJsValidator();
const sansOf = (name: string) => parsePgnText(readPgn(name))[0].moves.map((m) => m.san);

test("Fool's mate: legal, ends in checkmate, correct UCI", () => {
  const r = validator.replay(sansOf('fools-mate.pgn'), null);
  assert.equal(r.ok, true);
  assert.equal(r.outcome, 'checkmate');
  assert.deepEqual(r.moves.map((m) => m.uci), ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
  assert.equal(r.moves[3].san, 'Qh4#');
});

test("Scholar's mate ends in checkmate", () => {
  const r = validator.replay(sansOf('scholars-mate.pgn'), null);
  assert.equal(r.ok, true);
  assert.equal(r.outcome, 'checkmate');
  assert.equal(r.moves[6].uci, 'h5f7');
});

test("Sam Loyd's 10-move stalemate is detected as stalemate", () => {
  const r = validator.replay(sansOf('stalemate-loyd.pgn'), null);
  assert.equal(r.ok, true);
  assert.equal(r.outcome, 'stalemate');
  assert.equal(r.moves.length, 19);
});

test('Opera Game: all 33 plies legal, canonical SAN identical, castling and mate', () => {
  const input = sansOf('opera-game-chesscom.pgn');
  const r = validator.replay(input, null);
  assert.equal(r.ok, true);
  assert.equal(r.moves.length, 33);
  assert.deepEqual(r.moves.map((m) => m.san), input);
  assert.equal(r.moves[22].uci, 'e1c1'); // 12. O-O-O
  assert.equal(r.moves[32].uci, 'd1d8');
  assert.equal(r.outcome, 'checkmate');
  assert.ok(r.moves[0].fenAfter.startsWith('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq'));
});

test('en passant capture removes the right pawn', () => {
  const r = validator.replay(sansOf('en-passant-unfinished.pgn'), null);
  assert.equal(r.ok, true);
  assert.equal(r.moves[4].uci, 'e5d6');
  assert.ok(r.moves[4].fenAfter.startsWith('rnbqkbnr/1pp1pppp/p2P4/8/8/8/PPPP1PPP/RNBQKBNR b '));
  assert.ok(r.moves[5].fenAfter.startsWith('rnbqkbnr/1p2pppp/p2p4/8/8/8/PPPP1PPP/RNBQKBNR w '));
  assert.equal(r.outcome, 'ongoing');
});

test('promotion with checkmate from a custom starting position', () => {
  const fen = parsePgnText(readPgn('promotion-mate-fen.pgn'))[0].headers.FEN;
  const r = validator.replay(['a8=Q#'], fen);
  assert.equal(r.ok, true);
  assert.equal(r.moves[0].uci, 'a7a8q');
  assert.equal(r.moves[0].san, 'a8=Q#');
  assert.equal(r.outcome, 'checkmate');
});

test('black-to-move starting position', () => {
  const fen = parsePgnText(readPgn('black-to-move-fen.pgn'))[0].headers.FEN;
  const r = validator.replay(['Nf6', 'Nc3'], fen);
  assert.equal(r.ok, true);
  assert.deepEqual(r.moves.map((m) => m.uci), ['g8f6', 'b1c3']);
});

test('illegal move is reported with its ply and nothing after it', () => {
  const r = validator.replay(['e4', 'e5', 'Qxf7#'], null);
  assert.equal(r.ok, false);
  assert.equal(r.error?.ply, 3);
  assert.equal(r.error?.san, 'Qxf7#');
  assert.equal(r.moves.length, 2);
});

test('an invalid starting FEN is reported as ply 0', () => {
  const r = validator.replay(['e4'], 'this is not a fen');
  assert.equal(r.ok, false);
  assert.equal(r.error?.ply, 0);
});

test('importPgnText with the real validator: every good fixture validates', () => {
  for (const name of [
    'fools-mate.pgn', 'scholars-mate.pgn', 'stalemate-loyd.pgn', 'opera-game-chesscom.pgn', 'messy-formatting.pgn',
    'en-passant-unfinished.pgn', 'promotion-mate-fen.pgn', 'black-to-move-fen.pgn', 'bom-crlf.pgn',
  ]) {
    const { games, error } = importPgnText(readPgn(name), validator);
    assert.equal(error, null, name);
    assert.equal(games.length, 1, name);
    assert.deepEqual(games[0].validation, { state: 'valid' }, name);
    assert.ok(games[0].moves.every((m) => m.uci && m.fenAfter), name);
  }
  const multi = importPgnText(readPgn('multi-game.pgn'), validator);
  assert.deepEqual(multi.games.map((g) => g.validation.state), ['valid', 'valid', 'valid']);
});

test('importPgnText with the real validator: the illegal-move fixture is rejected with a clear message', () => {
  const { games } = importPgnText(readPgn('illegal-move.pgn'), validator);
  assert.deepEqual(games[0].validation, { state: 'invalid', message: 'Move 2. Qxf7# is not legal in this position.', ply: 3 });
});

test('messy PGN: zero-castling becomes canonical O-O', () => {
  const { games } = importPgnText(readPgn('messy-formatting.pgn'), validator);
  assert.equal(games[0].moves[8].san, 'O-O');
  assert.equal(games[0].moves[8].uci, 'e1g1');
});

test('Chess.com fixture month: validation outcome per game', () => {
  const month = readJson<{ games: ChessComGameJson[] }>('month-2024-01.json');
  const [blitz, rapid, daily, chess960, noPgn] = month.games.map((g) => validateGame(mapChessComGame(g), validator));
  assert.equal(blitz.validation.state, 'valid');
  assert.equal(blitz.moves[32].uci, 'd1d8');
  assert.deepEqual(blitz.warnings, []);
  assert.equal(rapid.validation.state, 'valid');
  assert.equal(daily.validation.state, 'valid');
  assert.equal(chess960.validation.state, 'unvalidated'); // unsupported variant is skipped on purpose
  assert.equal(noPgn.validation.state, 'invalid');
});
