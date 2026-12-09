import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePgnDateTime } from '../../src/domain/dates';
import { formatPlayedAt, formatResult, formatUnixDate, monthName, userOutcome, userSide } from '../../src/domain/format';
import { buildOpening, openingNameFromUrl } from '../../src/domain/opening';
import { stableHash } from '../../src/services/pgn/hash';
import { describeTermination, resultFromCodes } from '../../src/services/chesscom/resultCodes';
import { buildGameFromRaw } from '../../src/services/pgn/buildGame';
import { parsePgnText } from '../../src/services/pgn/tokenizer';

test('parsePgnDateTime', () => {
  assert.equal(parsePgnDateTime('2024.01.15', '19:02:11', true), '2024-01-15T19:02:11Z');
  assert.equal(parsePgnDateTime('2024.01.15', '19:02:11', false), '2024-01-15');
  assert.equal(parsePgnDateTime('2024.01.15', 'nonsense', true), '2024-01-15');
  assert.equal(parsePgnDateTime('2024.??.??', undefined, false), null);
  assert.equal(parsePgnDateTime('2024.13.01', undefined, false), null);
  assert.equal(parsePgnDateTime(undefined, undefined, false), null);
});

test('formatPlayedAt never throws', () => {
  assert.equal(formatPlayedAt('2024-01-15T19:02:11Z'), '15 Jan 2024');
  assert.equal(formatPlayedAt('2023-12-02'), '2 Dec 2023');
  assert.equal(formatPlayedAt(null), 'Unknown date');
  assert.equal(formatPlayedAt('garbage'), 'Unknown date');
  assert.equal(formatPlayedAt('2024-13-01'), 'Unknown date');
});

test('formatResult and monthName', () => {
  assert.equal(formatResult('1-0'), '1–0');
  assert.equal(formatResult('1/2-1/2'), '½–½');
  assert.equal(formatResult('*'), 'unfinished');
  assert.equal(monthName(1), 'January');
  assert.equal(monthName(12), 'December');
});

test('opening names from Chess.com URLs', () => {
  assert.equal(openingNameFromUrl('https://www.chess.com/openings/Philidor-Defense-3.Bc4-Bg4'), 'Philidor Defense');
  assert.equal(openingNameFromUrl('https://www.chess.com/openings/Sicilian-Defense-Najdorf-Variation-6.Be3'), 'Sicilian Defense Najdorf Variation');
  assert.equal(openingNameFromUrl('https://www.chess.com/openings/Scandinavian-Defense-2...Qxd5'), 'Scandinavian Defense');
  assert.equal(openingNameFromUrl('https://www.chess.com/openings/Queens-Pawn-Opening'), 'Queens Pawn Opening');
  assert.equal(openingNameFromUrl('https://example.com/nothing'), null);
  assert.equal(openingNameFromUrl(null), null);
  assert.equal(openingNameFromUrl(''), null);
});

test('buildOpening prefers an explicit Opening header', () => {
  assert.equal(buildOpening({ Opening: 'Italian Game', ECO: 'C50' }).name, 'Italian Game');
  assert.equal(buildOpening({ ECO: '?' }).eco, null);
});

test('stableHash is deterministic, 16 hex chars, and input-sensitive', () => {
  assert.equal(stableHash('abc'), stableHash('abc'));
  assert.notEqual(stableHash('abc'), stableHash('abd'));
  assert.match(stableHash(''), /^[0-9a-f]{16}$/);
});

test('Chess.com result codes', () => {
  assert.equal(resultFromCodes('win', 'checkmated'), '1-0');
  assert.equal(resultFromCodes('timeout', 'win'), '0-1');
  assert.equal(resultFromCodes('agreed', 'agreed'), '1/2-1/2');
  assert.equal(resultFromCodes('repetition', 'repetition'), '1/2-1/2');
  assert.equal(resultFromCodes(undefined, undefined), null);
  assert.equal(describeTermination('win', 'resigned'), 'White won by resignation');
  assert.equal(describeTermination('abandoned', 'win'), 'Black won by abandonment');
  assert.equal(describeTermination('stalemate', 'stalemate'), 'Draw by stalemate');
  assert.equal(describeTermination('win', 'somethingnew'), 'White won');
  assert.equal(describeTermination(undefined, undefined), null);
});

test('userSide / userOutcome (case-insensitive, from the user\'s point of view)', () => {
  const game = (result: string) =>
    buildGameFromRaw(parsePgnText(`[White "Example_Player"]\n[Black "Other"]\n[Result "${result}"]\n1. e4 e5 ${result}`)[0], 'pgn');
  assert.equal(userSide(game('1-0'), 'example_player'), 'w');
  assert.equal(userSide(game('1-0'), 'OTHER'), 'b');
  assert.equal(userSide(game('1-0'), 'nobody'), null);
  assert.equal(userSide(game('1-0'), null), null);
  assert.equal(userOutcome(game('1-0'), 'example_player'), 'win');
  assert.equal(userOutcome(game('1-0'), 'other'), 'loss');
  assert.equal(userOutcome(game('0-1'), 'example_player'), 'loss');
  assert.equal(userOutcome(game('1/2-1/2'), 'other'), 'draw');
  assert.equal(userOutcome(game('*'), 'other'), 'unfinished');
  assert.equal(userOutcome(game('1-0'), 'nobody'), null);
});

test('formatUnixDate', () => {
  assert.equal(formatUnixDate(1705345660), '15 Jan 2024');
  assert.equal(formatUnixDate(null), 'Unknown');
  assert.equal(formatUnixDate(Number.NaN), 'Unknown');
});
