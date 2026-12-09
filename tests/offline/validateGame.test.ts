/**
 * These tests check OUR wiring around validation, using a stand-in validator.
 * They do NOT test chess rules; see tests/needs-install/chessjs.test.ts for that.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGameFromRaw } from '../../src/services/pgn/buildGame';
import { importPgnText } from '../../src/services/pgn';
import { parsePgnText } from '../../src/services/pgn/tokenizer';
import { validateGame } from '../../src/services/pgn/validateGame';
import { readPgn, standInValidator } from '../helpers';

const build = (text: string) => buildGameFromRaw(parsePgnText(text)[0], 'pgn');

test('success fills uci and fen on every move and marks the game valid', () => {
  const g = validateGame(build(readPgn('fools-mate.pgn')), standInValidator());
  assert.deepEqual(g.validation, { state: 'valid' });
  assert.deepEqual(g.moves.map((m) => m.uci), ['uci1', 'uci2', 'uci3', 'uci4']);
  assert.equal(g.moves[3].fenAfter, 'fen-after-4:start');
});

test('the starting FEN is passed through to the validator', () => {
  const g = validateGame(build(readPgn('black-to-move-fen.pgn')), standInValidator());
  assert.ok(g.moves[0].fenAfter?.endsWith('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2'));
});

test('failure names the exact move that failed', () => {
  const g = validateGame(build(readPgn('fools-mate.pgn')), standInValidator({ failAtPly: 4 }));
  assert.deepEqual(g.validation, { state: 'invalid', message: 'Move 2... Qh4# is not legal in this position.', ply: 4 });
  const w = validateGame(build(readPgn('fools-mate.pgn')), standInValidator({ failAtPly: 3 }));
  assert.equal(w.validation.state === 'invalid' && w.validation.message, 'Move 2. g4 is not legal in this position.');
});

test('a validator that throws never crashes the app', () => {
  const g = validateGame(build(readPgn('fools-mate.pgn')), {
    replay() {
      throw new Error('boom');
    },
  });
  assert.equal(g.validation.state, 'invalid');
  assert.match(g.validation.state === 'invalid' ? g.validation.message : '', /boom/);
});

test('invalid or unsupported games are returned untouched', () => {
  const bad = build('1. e4 Nxz9 *');
  assert.equal(validateGame(bad, standInValidator()), bad);
  const variant = build('[Variant "Chess960"]\n1. g3 *');
  assert.equal(validateGame(variant, standInValidator()), variant);
});

test('checkmate / result consistency warnings', () => {
  const scholars = build(readPgn('scholars-mate.pgn'));
  const ok = validateGame(scholars, standInValidator({ outcome: 'checkmate' }));
  assert.deepEqual(ok.warnings, []);
  const wrong = validateGame({ ...scholars, result: '0-1' }, standInValidator({ outcome: 'checkmate' }));
  assert.ok(wrong.warnings.some((w) => w.includes('does not match')));
  const noResult = validateGame({ ...scholars, result: '*' }, standInValidator({ outcome: 'checkmate' }));
  assert.ok(noResult.warnings.some((w) => w.includes('has no result')));
});

test('importPgnText: empty input, garbage input, many games', () => {
  assert.equal(importPgnText('   ').error, 'Paste some PGN text first.');
  const garbage = importPgnText('hello world, this is not chess');
  assert.equal(garbage.games.length, 0);
  assert.equal(garbage.error, 'No chess game was found in that text.');
  const multi = importPgnText(readPgn('multi-game.pgn'));
  assert.equal(multi.error, null);
  assert.equal(multi.games.length, 3);
  assert.ok(multi.games.every((g) => g.validation.state === 'unvalidated'));
  const validated = importPgnText(readPgn('multi-game.pgn'), standInValidator());
  assert.ok(validated.games.every((g) => g.validation.state === 'valid'));
});
