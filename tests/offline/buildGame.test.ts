import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGameFromRaw } from '../../src/services/pgn/buildGame';
import { parsePgnText } from '../../src/services/pgn/tokenizer';
import { readPgn } from '../helpers';

const build = (text: string) => buildGameFromRaw(parsePgnText(text)[0], 'pgn');

test('Chess.com-style PGN: players, ratings, date, time control, opening, link', () => {
  const g = build(readPgn('opera-game-chesscom.pgn'));
  assert.equal(g.white.username, 'example_player');
  assert.equal(g.white.rating, 1523);
  assert.equal(g.black.username, 'opponent_one');
  assert.equal(g.black.rating, 1498);
  assert.equal(g.playedAt, '2024-01-15T19:02:11Z');
  assert.equal(g.timeControl.category, 'blitz');
  assert.equal(g.timeControl.label, '3 min + 2 s');
  assert.equal(g.result, '1-0');
  assert.equal(g.status, 'finished');
  assert.equal(g.termination, 'example_player won by checkmate');
  assert.deepEqual(g.opening, {
    eco: 'C41',
    name: 'Philidor Defense',
    url: 'https://www.chess.com/openings/Philidor-Defense-3.Bc4-Bg4',
  });
  assert.equal(g.sourceUrl, 'https://www.chess.com/game/live/100000000001');
  assert.equal(g.rules, 'chess');
  assert.equal(g.supported, true);
  assert.deepEqual(g.validation, { state: 'unvalidated' });
});

test('move list: numbering, colours, clocks', () => {
  const g = build(readPgn('opera-game-chesscom.pgn'));
  assert.equal(g.moves.length, 33);
  assert.deepEqual(
    { ply: g.moves[0].ply, n: g.moves[0].moveNumber, c: g.moves[0].color, clk: g.moves[0].clockMs, comment: g.moves[0].comment },
    { ply: 1, n: 1, c: 'w', clk: 181_900, comment: null },
  );
  assert.deepEqual({ n: g.moves[1].moveNumber, c: g.moves[1].color }, { n: 1, c: 'b' });
  assert.deepEqual({ ply: g.moves[32].ply, n: g.moves[32].moveNumber, c: g.moves[32].color, san: g.moves[32].san }, { ply: 33, n: 17, c: 'w', san: 'Rd8#' });
  assert.equal(g.moves[32].clockMs, 192_100);
  assert.ok(g.moves.every((m) => m.uci === null && m.fenAfter === null));
});

test('plain PGN without UTC fields gives a date-only value; plain seconds time control', () => {
  const g = build(readPgn('scholars-mate.pgn'));
  assert.equal(g.playedAt, '2023-05-03');
  assert.equal(g.white.rating, 1200);
  assert.equal(g.black.rating, 1150);
  assert.equal(g.timeControl.label, '5 min');
  assert.equal(g.timeControl.category, 'blitz');
  assert.equal(g.sourceUrl, null);
});

test('incomplete dates are not invented; "?" names fall back to colour names', () => {
  const g = build(readPgn('stalemate-loyd.pgn'));
  assert.equal(g.playedAt, null);
  assert.equal(g.result, '1/2-1/2');
  const anon = build('[White "?"]\n[Black ""]\n[WhiteElo "?"]\n[BlackElo "0"]\n1. e4 *');
  assert.equal(anon.white.username, 'White');
  assert.equal(anon.black.username, 'Black');
  assert.equal(anon.white.rating, null);
  assert.equal(anon.black.rating, null);
});

test('unfinished game (result "*")', () => {
  const g = build(readPgn('en-passant-unfinished.pgn'));
  assert.equal(g.result, '*');
  assert.equal(g.status, 'unfinished');
  assert.equal(g.moves.length, 6);
});

test('custom starting position: black to move numbers moves correctly', () => {
  const g = build(readPgn('black-to-move-fen.pgn'));
  assert.equal(g.initialFen, 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2');
  assert.deepEqual(g.moves.map((m) => [m.ply, m.moveNumber, m.color, m.san]), [
    [1, 2, 'b', 'Nf6'],
    [2, 3, 'w', 'Nc3'],
  ]);
});

test('FEN equal to the standard start is treated as the normal start', () => {
  const g = build('[SetUp "1"]\n[FEN "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"]\n1. e4 *');
  assert.equal(g.initialFen, null);
});

test('FEN fixture for promotion', () => {
  const g = build(readPgn('promotion-mate-fen.pgn'));
  assert.equal(g.initialFen, '7k/P7/6K1/8/8/8/8/8 w - - 0 1');
  assert.equal(g.moves[0].san, 'a8=Q#');
});

test('movetext result wins over header; disagreement produces a warning', () => {
  const g = build('[Result "1-0"]\n1. e4 e5 0-1');
  assert.equal(g.result, '0-1');
  assert.ok(g.warnings.some((w) => w.includes('header says 1-0')));
});

test('header result is used when movetext has none; no result at all means unfinished with a warning', () => {
  assert.equal(build('[Result "1-0"]\n1. e4 e5').result, '1-0');
  const none = build('1. e4 e5');
  assert.equal(none.result, '*');
  assert.equal(none.status, 'unfinished');
  assert.ok(none.warnings.some((w) => w.includes('No result')));
});

test('variants are flagged as unsupported', () => {
  const g = build('[Variant "Chess960"]\n[SetUp "1"]\n[FEN "bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR w HFhf - 0 1"]\n1. g3 *');
  assert.equal(g.supported, false);
  assert.equal(g.rules, 'chess960');
  assert.match(g.unsupportedReason ?? '', /Chess960/);
  assert.equal(build('[Variant "Standard"]\n1. e4 *').supported, true);
});

test('unreadable moves and empty games are marked invalid up front', () => {
  const bad = build('1. e4 e5 2. Nf3 Nxz9 *');
  assert.equal(bad.validation.state, 'invalid');
  const empty = build(readPgn('no-moves.pgn'));
  assert.deepEqual(empty.validation, { state: 'invalid', message: 'This game has no moves.', ply: null });
});

test('ids are stable for the same game and differ for different games', () => {
  const a1 = build(readPgn('scholars-mate.pgn'));
  const a2 = build(readPgn('scholars-mate.pgn'));
  const b = build(readPgn('fools-mate.pgn'));
  assert.equal(a1.id, a2.id);
  assert.notEqual(a1.id, b.id);
  assert.match(a1.id, /^pgn-[0-9a-f]{16}$/);
});

test('the original PGN text is kept on the game', () => {
  const g = build(readPgn('fools-mate.pgn'));
  assert.ok(g.pgn.startsWith('[Event "Casual game"]'));
  assert.ok(g.pgn.endsWith('0-1'));
});
