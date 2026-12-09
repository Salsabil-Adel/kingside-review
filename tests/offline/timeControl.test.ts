import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyChessComTimeClass, categoryFromSeconds, formatDuration, parseTimeControl } from '../../src/domain/timeControl';

test('plain seconds', () => {
  const tc = parseTimeControl('600');
  assert.equal(tc.baseSeconds, 600);
  assert.equal(tc.incrementSeconds, 0);
  assert.equal(tc.category, 'rapid');
  assert.equal(tc.label, '10 min');
});

test('base + increment', () => {
  const tc = parseTimeControl('180+2');
  assert.equal(tc.baseSeconds, 180);
  assert.equal(tc.incrementSeconds, 2);
  assert.equal(tc.category, 'blitz'); // 180 + 80 = 260
  assert.equal(tc.label, '3 min + 2 s');
});

test('category boundaries (estimated = base + 40*increment)', () => {
  assert.equal(categoryFromSeconds(60, 0), 'bullet');
  assert.equal(categoryFromSeconds(120, 1), 'bullet'); // 160
  assert.equal(categoryFromSeconds(180, 0), 'blitz');
  assert.equal(categoryFromSeconds(300, 5), 'blitz'); // 500
  assert.equal(categoryFromSeconds(600, 0), 'rapid');
  assert.equal(categoryFromSeconds(900, 10), 'rapid'); // 1300
  assert.equal(categoryFromSeconds(3600, 0), 'classical');
  assert.equal(categoryFromSeconds(5400, 30), 'classical');
});

test('daily / correspondence "moves/seconds"', () => {
  const one = parseTimeControl('1/86400');
  assert.equal(one.category, 'daily');
  assert.equal(one.daysPerMove, 1);
  assert.equal(one.label, '1 day per move');
  const three = parseTimeControl('1/259200');
  assert.equal(three.daysPerMove, 3);
  assert.equal(three.label, '3 days per move');
});

test('multi-stage controls are classified by their first stage', () => {
  const tc = parseTimeControl('40/7200:900');
  assert.equal(tc.category, 'classical');
  assert.equal(tc.baseSeconds, 7200);
});

test('unknown and junk values never throw', () => {
  for (const v of [null, undefined, '', '-', '?']) {
    const tc = parseTimeControl(v as string | null | undefined);
    assert.equal(tc.category, 'unknown');
    assert.equal(tc.label, 'Unknown');
  }
  const junk = parseTimeControl('banana');
  assert.equal(junk.category, 'unknown');
  assert.equal(junk.raw, 'banana');
});

test('Chess.com time_class overrides our estimate; unknown classes are ignored', () => {
  const base = parseTimeControl('600');
  assert.equal(applyChessComTimeClass(base, 'blitz').category, 'blitz');
  assert.equal(applyChessComTimeClass(base, 'weird').category, 'rapid');
  assert.equal(applyChessComTimeClass(base, undefined).category, 'rapid');
});

test('formatDuration', () => {
  assert.equal(formatDuration(30), '30 s');
  assert.equal(formatDuration(90), '1 min 30 s');
  assert.equal(formatDuration(3600), '1 h');
  assert.equal(formatDuration(900), '15 min');
});
