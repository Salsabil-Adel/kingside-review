/**
 * Maps SYNTHETIC archive data (modeled on the documented Chess.com format,
 * see tests/fixtures/chesscom) into ImportedGame objects. Offline.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ChessComClient } from '../../src/services/chesscom/client';
import { ChessComSource } from '../../src/services/chesscom/gameSource';
import { mapChessComGame } from '../../src/services/chesscom/mapper';
import type { ChessComGameJson } from '../../src/services/chesscom/types';
import { jsonResponse, readJson } from '../helpers';

const month = readJson<{ games: ChessComGameJson[] }>('month-2024-01.json');
const [blitz, rapidDraw, daily, chess960, noPgn] = month.games.map(mapChessComGame);

test('blitz win: structured fields override PGN names, ids come from the game URL', () => {
  assert.equal(blitz.id, 'chesscom-live-100000000001');
  assert.equal(blitz.source, 'chesscom');
  assert.equal(blitz.sourceUrl, 'https://www.chess.com/game/live/100000000001');
  assert.equal(blitz.white.username, 'example_player');
  assert.equal(blitz.black.username, 'Opponent_One'); // API spelling wins over the PGN's
  assert.equal(blitz.white.rating, 1523);
  assert.equal(blitz.black.rating, 1498);
  assert.equal(blitz.timeControl.category, 'blitz');
  assert.equal(blitz.timeControl.label, '3 min + 2 s');
  assert.equal(blitz.playedAt, '2024-01-15T19:02:11Z');
  assert.equal(blitz.result, '1-0');
  assert.equal(blitz.status, 'finished');
  assert.equal(blitz.termination, 'example_player won by checkmate');
  assert.equal(blitz.opening.name, 'Philidor Defense');
  assert.equal(blitz.opening.eco, 'C41');
  assert.equal(blitz.moves.length, 33);
  assert.equal(blitz.supported, true);
  assert.deepEqual(blitz.validation, { state: 'unvalidated' });
});

test('rapid draw: API ratings win over PGN ratings; termination built from the PGN', () => {
  assert.equal(rapidDraw.id, 'chesscom-live-100000000002');
  assert.equal(rapidDraw.white.rating, 1610);
  assert.equal(rapidDraw.black.username, 'example_player');
  assert.equal(rapidDraw.black.rating, 1530);
  assert.equal(rapidDraw.result, '1/2-1/2');
  assert.equal(rapidDraw.timeControl.category, 'rapid');
  assert.equal(rapidDraw.timeControl.label, '15 min + 10 s');
  assert.equal(rapidDraw.termination, 'Game drawn by agreement');
  assert.equal(rapidDraw.opening.name, 'Kings Pawn Opening');
  assert.equal(rapidDraw.moves.length, 2);
});

test('daily game: category, days per move, loss on time', () => {
  assert.equal(daily.id, 'chesscom-daily-200000000003');
  assert.equal(daily.timeControl.category, 'daily');
  assert.equal(daily.timeControl.daysPerMove, 3);
  assert.equal(daily.timeControl.label, '3 days per move');
  assert.equal(daily.result, '0-1');
  assert.equal(daily.playedAt, '2024-01-02T08:30:00Z');
});

test('variant games are kept but flagged as unsupported', () => {
  assert.equal(chess960.rules, 'chess960');
  assert.equal(chess960.supported, false);
  assert.match(chess960.unsupportedReason ?? '', /chess960/i);
  assert.equal(chess960.initialFen, 'bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR w HFhf - 0 1');
});

test('a game without PGN is kept, marked invalid, and filled in from structured fields', () => {
  assert.equal(noPgn.id, 'chesscom-live-100000000005');
  assert.equal(noPgn.moves.length, 0);
  assert.equal(noPgn.validation.state, 'invalid');
  assert.match(noPgn.validation.state === 'invalid' ? noPgn.validation.message : '', /did not provide the moves/);
  assert.equal(noPgn.result, '1-0'); // derived from win/timeout codes
  assert.equal(noPgn.termination, 'White won by timeout');
  assert.equal(noPgn.playedAt, '2024-01-30T23:00:00Z'); // from end_time
  assert.equal(noPgn.timeControl.category, 'bullet'); // from time_class
});

test('mapping never throws, even for garbage', () => {
  const g = mapChessComGame({ white: { username: 'a' }, black: { username: 'b' }, pgn: 'lol not chess' });
  assert.equal(g.validation.state, 'invalid');
  assert.equal(g.white.username, 'a');
  const h = mapChessComGame({ white: { username: 'a' }, black: { username: 'b' } });
  assert.equal(h.validation.state, 'invalid');
  assert.match(h.id, /^chesscom-/);
});

test('Chess.com result codes fill in when the PGN has no result', () => {
  const g = mapChessComGame({
    white: { username: 'a', result: 'checkmated' },
    black: { username: 'b', result: 'win' },
    pgn: '[White "a"]\n[Black "b"]\n\n1. f3 e5 2. g4 Qh4#',
  });
  assert.equal(g.result, '0-1');
  assert.equal(g.status, 'finished');
  assert.equal(g.termination, 'Black won by checkmate');
});

test('ChessComSource: lists periods newest first and loads a month, newest game first', async () => {
  const client = new ChessComClient({
    fetchFn: (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/games/archives')) return jsonResponse(readJson('archives.json'));
      if (url.endsWith('/games/2024/01')) return jsonResponse(month);
      return jsonResponse({}, { status: 404 });
    }) as typeof fetch,
  });
  const source = new ChessComSource('Example_Player', client);
  const periods = await source.listPeriods();
  assert.deepEqual(periods.map((p) => p.id), ['2024-01', '2023-12', '2023-11']);
  assert.deepEqual(periods.map((p) => p.label), ['January 2024', 'December 2023', 'November 2023']);
  const games = await source.loadGames(periods[0]);
  assert.deepEqual(
    games.map((g) => g.id),
    ['chesscom-live-100000000005', 'chesscom-daily-200000000003', 'chesscom-live-100000000004', 'chesscom-live-100000000002', 'chesscom-live-100000000001'],
  );
});
