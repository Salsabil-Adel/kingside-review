/**
 * Parsing tests. The sample lines follow the public UCI protocol format that
 * Stockfish uses; they are written by hand, they are not recorded engine output.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseBestMove, parseInfoLine } from '../../src/engine/uci';
import { describeScore, formatScore, toWhitePov, winPercent } from '../../src/engine/score';

test('info line with centipawn score, nps, time and a pv', () => {
  const i = parseInfoLine('info depth 18 seldepth 24 multipv 1 score cp 35 nodes 1234567 nps 1500000 hashfull 120 tbhits 0 time 823 pv e2e4 e7e5 g1f3');
  assert.deepEqual(i, {
    depth: 18, seldepth: 24, multipv: 1, score: { kind: 'cp', value: 35, bound: 'exact' },
    nodes: 1234567, nps: 1500000, timeMs: 823, pv: ['e2e4', 'e7e5', 'g1f3'],
  });
});

test('mate scores, negative values, multipv index, promotion moves in pv', () => {
  const m = parseInfoLine('info depth 9 seldepth 4 multipv 2 score mate -3 nodes 900 nps 90000 time 10 pv a7a8q h8g8');
  assert.equal(m?.score.kind, 'mate');
  assert.equal(m?.score.value, -3);
  assert.equal(m?.multipv, 2);
  assert.deepEqual(m?.pv, ['a7a8q', 'h8g8']);
  assert.equal(parseInfoLine('info depth 3 score cp -120 pv d7d5')?.score.value, -120);
});

test('bound markers are recognised', () => {
  assert.equal(parseInfoLine('info depth 20 score cp 80 lowerbound nodes 5 pv e2e4')?.score.bound, 'lower');
  assert.equal(parseInfoLine('info depth 20 score cp 80 upperbound nodes 5 pv e2e4')?.score.bound, 'upper');
});

test('lines that carry no evaluation are ignored', () => {
  assert.equal(parseInfoLine('info currmove e2e4 currmovenumber 1'), null);
  assert.equal(parseInfoLine('info string NNUE evaluation using nn.nnue enabled'), null);
  assert.equal(parseInfoLine('info depth 5 nodes 100'), null);
  assert.equal(parseInfoLine('bestmove e2e4'), null);
  assert.equal(parseInfoLine(''), null);
});

test('an info line with a score but no pv (e.g. checkmate position) is accepted with an empty pv', () => {
  const i = parseInfoLine('info depth 0 score mate 0');
  assert.deepEqual(i?.pv, []);
  assert.equal(i?.score.value, 0);
});

test('bestmove parsing', () => {
  assert.deepEqual(parseBestMove('bestmove e2e4 ponder e7e5'), { move: 'e2e4', ponder: 'e7e5' });
  assert.deepEqual(parseBestMove('bestmove a7a8q'), { move: 'a7a8q', ponder: null });
  assert.deepEqual(parseBestMove('bestmove (none)'), { move: null, ponder: null });
  assert.deepEqual(parseBestMove('bestmove 0000'), { move: null, ponder: null });
  assert.equal(parseBestMove('info depth 1'), null);
});

test('scores are converted to White\'s point of view', () => {
  assert.deepEqual(toWhitePov({ kind: 'cp', value: 50 }, 'w'), { kind: 'cp', value: 50 });
  assert.deepEqual(toWhitePov({ kind: 'cp', value: 50 }, 'b'), { kind: 'cp', value: -50 });
  assert.deepEqual(toWhitePov({ kind: 'mate', value: 2 }, 'b'), { kind: 'mate', value: -2 });
});

test('score formatting', () => {
  assert.equal(formatScore({ kind: 'cp', value: 35 }), '+0.35');
  assert.equal(formatScore({ kind: 'cp', value: -120 }), '-1.20');
  assert.equal(formatScore({ kind: 'cp', value: 0 }), '0.00');
  assert.equal(formatScore({ kind: 'cp', value: 5000 }), '+50.00');
  assert.equal(formatScore({ kind: 'mate', value: 3 }), '#3');
  assert.equal(formatScore({ kind: 'mate', value: -2 }), '-#2');
});

test('win percentage: symmetric, monotonic, mate is 0 or 100', () => {
  assert.equal(winPercent({ kind: 'cp', value: 0 }), 50);
  assert.ok(Math.abs(winPercent({ kind: 'cp', value: 200 }) + winPercent({ kind: 'cp', value: -200 }) - 100) < 1e-9);
  assert.ok(winPercent({ kind: 'cp', value: 100 }) > winPercent({ kind: 'cp', value: 50 }));
  assert.ok(Math.abs(winPercent({ kind: 'cp', value: 100 }) - 59.1) < 0.2); // well-known value of this curve
  assert.equal(winPercent({ kind: 'mate', value: 4 }), 100);
  assert.equal(winPercent({ kind: 'mate', value: -1 }), 0);
});

test('plain-English descriptions', () => {
  assert.equal(describeScore({ kind: 'cp', value: 10 }), 'The position is equal');
  assert.equal(describeScore({ kind: 'cp', value: 45 }), 'White is slightly better');
  assert.equal(describeScore({ kind: 'cp', value: -45 }), 'Black is slightly better');
  assert.equal(describeScore({ kind: 'cp', value: 150 }), 'White is better');
  assert.equal(describeScore({ kind: 'cp', value: -300 }), 'Black is much better');
  assert.equal(describeScore({ kind: 'cp', value: 900 }), 'White is winning');
  assert.equal(describeScore({ kind: 'mate', value: 1 }), 'White can force checkmate in 1 move');
  assert.equal(describeScore({ kind: 'mate', value: -4 }), 'Black can force checkmate in 4 moves');
});
