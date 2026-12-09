import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  findKing, formatSanLine, fullmoveNumber, isLightSquare, parsePlacement, sideToMove, squareToXY, squaresInDisplayOrder, xyToSquare, STANDARD_START,
} from '../../src/board/fen';

test('parsePlacement reads the standard start position', () => {
  const p = parsePlacement(STANDARD_START);
  assert.equal(p.size, 32);
  assert.deepEqual(p.get('e1'), { color: 'w', type: 'k' });
  assert.deepEqual(p.get('d8'), { color: 'b', type: 'q' });
  assert.deepEqual(p.get('a2'), { color: 'w', type: 'p' });
  assert.equal(p.get('e4'), undefined);
});

test('parsePlacement reads a middlegame position exactly', () => {
  const p = parsePlacement('rnbqkbnr/1pp1pppp/p2P4/8/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 3');
  assert.deepEqual(p.get('d6'), { color: 'w', type: 'p' });
  assert.deepEqual(p.get('a6'), { color: 'b', type: 'p' });
  assert.equal(p.get('d7'), undefined);
  assert.equal(p.get('e2'), undefined);
  assert.equal(p.size, 31);
});

test('parsePlacement tolerates garbage without throwing', () => {
  assert.equal(parsePlacement('').size, 0);
  assert.equal(parsePlacement('zzz/???').size, 0);
  assert.ok(parsePlacement('9/pppppppppp').size <= 8);
});

test('side to move, move number, king lookup', () => {
  assert.equal(sideToMove('8/8/8/8/8/8/8/K6k b - - 0 12'), 'b');
  assert.equal(sideToMove(STANDARD_START), 'w');
  assert.equal(fullmoveNumber('8/8/8/8/8/8/8/K6k b - - 0 12'), 12);
  assert.equal(fullmoveNumber('8/8/8/8/8/8/8/K6k b'), 1);
  assert.equal(findKing('8/8/8/8/8/8/8/K6k b - - 0 1', 'w'), 'a1');
  assert.equal(findKing('8/8/8/8/8/8/8/K6k b - - 0 1', 'b'), 'h1');
  assert.equal(findKing('8/8/8/8/8/8/8/8 w - - 0 1', 'w'), null);
});

test('square <-> screen coordinates, both orientations', () => {
  assert.deepEqual(squareToXY('a8', false), { x: 0, y: 0 });
  assert.deepEqual(squareToXY('h1', false), { x: 7, y: 7 });
  assert.deepEqual(squareToXY('a8', true), { x: 7, y: 7 });
  assert.deepEqual(squareToXY('h1', true), { x: 0, y: 0 });
  for (const flipped of [false, true]) {
    for (const sq of squaresInDisplayOrder(flipped)) {
      const { x, y } = squareToXY(sq, flipped);
      assert.equal(xyToSquare(x, y, flipped), sq);
    }
    assert.equal(new Set(squaresInDisplayOrder(flipped)).size, 64);
  }
  assert.equal(squaresInDisplayOrder(false)[0], 'a8');
  assert.equal(squaresInDisplayOrder(true)[0], 'h1');
});

test('light/dark squares: a1 is dark, h1 is light, a8 is light', () => {
  assert.equal(isLightSquare('a1'), false);
  assert.equal(isLightSquare('h1'), true);
  assert.equal(isLightSquare('a8'), true);
  assert.equal(isLightSquare('e4'), true);
  assert.equal(isLightSquare('d4'), false);
});

test('formatSanLine numbers moves from either side', () => {
  assert.equal(formatSanLine(STANDARD_START, ['e4', 'e5', 'Nf3']), '1. e4 e5 2. Nf3');
  assert.equal(formatSanLine('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', ['c5', 'Nf3', 'd6']), '1... c5 2. Nf3 d6');
  assert.equal(formatSanLine(STANDARD_START, []), '');
});
