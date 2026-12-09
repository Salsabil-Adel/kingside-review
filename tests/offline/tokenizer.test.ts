import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePgnText } from '../../src/services/pgn/tokenizer';
import { readPgn } from '../helpers';

const sans = (g: { moves: { san: string }[] }) => g.moves.map((m) => m.san);

test("Fool's mate fixture", () => {
  const games = parsePgnText(readPgn('fools-mate.pgn'));
  assert.equal(games.length, 1);
  const g = games[0];
  assert.deepEqual(sans(g), ['f3', 'e5', 'g4', 'Qh4#']);
  assert.equal(g.result, '0-1');
  assert.equal(g.headers.White, 'Alice');
  assert.equal(g.headers.Result, '0-1');
  assert.deepEqual(g.errors, []);
});

test('Chess.com-style game with clock comments (Opera Game fixture)', () => {
  const [g] = parsePgnText(readPgn('opera-game-chesscom.pgn'));
  assert.equal(g.moves.length, 33);
  assert.equal(g.moves[0].san, 'e4');
  assert.equal(g.moves[32].san, 'Rd8#');
  assert.equal(g.moves[0].comment, '[%clk 0:03:01.9]');
  assert.equal(g.result, '1-0');
  assert.equal(g.headers.TimeControl, '180+2');
  assert.equal(g.headers.Link, 'https://www.chess.com/game/live/100000000001');
  assert.equal(g.moves[22].san, 'O-O-O'); // white's 12th move
  assert.equal(g.moves[27].san, 'Qe6'); // black's 14th move
  assert.deepEqual(g.errors, []);
  assert.deepEqual(g.warnings, []);
});

test('messy formatting: escape lines, NAGs, variations, glued move numbers, 0-0, annotations, ; comments', () => {
  const [g] = parsePgnText(readPgn('messy-formatting.pgn'));
  assert.deepEqual(sans(g), ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7']);
  assert.equal(g.headers.Event, 'Messy "annotated" game');
  assert.deepEqual(g.moves[2].nags, [1]);
  assert.equal(g.moves[4].comment, 'Ruy Lopez, a classic.');
  assert.equal(g.moves[5].comment, 'rest of line comment');
  assert.equal(g.result, '*');
  assert.deepEqual(g.errors, []);
});

test('multi-game file is split into separate games', () => {
  const games = parsePgnText(readPgn('multi-game.pgn'));
  assert.equal(games.length, 3);
  assert.deepEqual(games.map((g) => g.headers.Event), ['Game one', 'Game two', 'Game three']);
  assert.deepEqual(games.map((g) => g.result), ['0-1', '1-0', '1/2-1/2']);
  assert.deepEqual(games.map((g) => g.moves.length), [4, 7, 2]);
  assert.ok(games[1].text.startsWith('[Event "Game two"]'));
  assert.ok(!games[0].text.includes('Game two'));
});

test('games without headers are split at result markers', () => {
  const games = parsePgnText(readPgn('no-headers-multi.pgn'));
  assert.equal(games.length, 2);
  assert.deepEqual(sans(games[0]), ['e4', 'e5', 'Nf3', 'Nc6']);
  assert.deepEqual(sans(games[1]), ['d4', 'd5', 'c4', 'e6']);
  assert.equal(games[0].result, '1-0');
  assert.equal(games[1].result, '0-1');
  assert.equal(games[0].text, '1. e4 e5 2. Nf3 Nc6 1-0');
  assert.equal(games[1].text, '1. d4 d5 2. c4 e6 0-1');
});

test('UTF-8 BOM and Windows line endings', () => {
  const [g] = parsePgnText(readPgn('bom-crlf.pgn'));
  assert.equal(g.headers.Event, 'BOM and CRLF');
  assert.equal(g.moves.length, 7);
  assert.equal(g.result, '1-0');
  assert.deepEqual(g.errors, []);
});

test('header-only game (no movetext) is kept with zero moves', () => {
  const games = parsePgnText('[White "A"]\n[Black "B"]\n');
  assert.equal(games.length, 1);
  assert.equal(games[0].moves.length, 0);
});

test('empty or whitespace-only input gives no games', () => {
  assert.deepEqual(parsePgnText(''), []);
  assert.deepEqual(parsePgnText('  \n\t \n'), []);
});

test('no-moves fixture (aborted game)', () => {
  const [g] = parsePgnText(readPgn('no-moves.pgn'));
  assert.equal(g.moves.length, 0);
  assert.equal(g.result, '*');
});

test('separate "1." and "..." tokens and glued numbers', () => {
  const [g] = parsePgnText('1. e4 1. ... e5 2.Nf3 2...Nc6 *');
  assert.deepEqual(sans(g), ['e4', 'e5', 'Nf3', 'Nc6']);
});

test('promotion, captures, disambiguation and check markers are accepted', () => {
  const [g] = parsePgnText('1. e8=Q+ exd8=N Nbd7 R1a3 Qh4xe1 O-O-O+ e8Q *');
  assert.deepEqual(sans(g), ['e8=Q+', 'exd8=N', 'Nbd7', 'R1a3', 'Qh4xe1', 'O-O-O+', 'e8Q']);
  assert.deepEqual(g.errors, []);
});

test('unterminated comment gives a warning, keeps earlier moves', () => {
  const [g] = parsePgnText('1. e4 {oops e5 2. Nf3');
  assert.deepEqual(sans(g), ['e4']);
  assert.equal(g.warnings.length, 1);
  assert.match(g.warnings[0], /never closed/);
});

test('unreadable move text is reported as an error, not silently dropped', () => {
  const [g] = parsePgnText('1. e4 e5 2. Nf3 Nxz9 3. Bc4');
  assert.equal(g.errors.length, 1);
  assert.match(g.errors[0], /Nxz9/);
  assert.match(g.errors[0], /after move 3/);
});

test('null moves are reported as an error', () => {
  const [g] = parsePgnText('1. e4 -- 2. d4');
  assert.equal(g.errors.length, 1);
  assert.match(g.errors[0], /Null moves/);
});

test('malformed header is an error; duplicate header is a warning', () => {
  const [bad] = parsePgnText('[White Alice]\n1. e4 *');
  assert.ok(bad.errors.some((e) => e.startsWith('Unreadable header')));
  const [dup] = parsePgnText('[White "A"]\n[White "B"]\n1. e4 *');
  assert.equal(dup.headers.White, 'A');
  assert.ok(dup.warnings.some((w) => w.includes('Duplicate header')));
});

test('header values with escaped quotes and backslashes', () => {
  const [g] = parsePgnText('[Event "A \\"quoted\\" \\\\ name"]\n1. e4 *');
  assert.equal(g.headers.Event, 'A "quoted" \\ name');
});

test('unicode half-point result', () => {
  const [g] = parsePgnText('1. e4 e5 ½-½');
  assert.equal(g.result, '1/2-1/2');
});

test('plain text that is not PGN yields errors rather than fake moves', () => {
  const games = parsePgnText('hello world');
  assert.equal(games[0].moves.length, 0);
  assert.ok(games[0].errors.length > 0);
});

test('variations nested and containing braces are skipped entirely', () => {
  const [g] = parsePgnText('1. e4 (1. d4 {a } comment} d5 (1... Nf6)) e5 *');
  assert.deepEqual(sans(g), ['e4', 'e5']);
});

test('castling written with zeros is normalized, including check markers and queenside', () => {
  const [g] = parsePgnText('1. 0-0 0-0-0 2. 0-0+ 0-0-0# 3.0-0 3...0-0-0 *');
  assert.deepEqual(sans(g), ['O-O', 'O-O-O', 'O-O+', 'O-O-O#', 'O-O', 'O-O-O']);
  assert.deepEqual(g.errors, []);
});
