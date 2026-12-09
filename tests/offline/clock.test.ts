import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatClock, parseClockMs, stripCommands } from '../../src/services/pgn/clock';

test('parses h:mm:ss.f clock commands', () => {
  assert.equal(parseClockMs('[%clk 0:03:01.9]'), 181_900);
  assert.equal(parseClockMs('[%clk 1:02:03]'), 3_723_000);
  assert.equal(parseClockMs('[%clk 0:00:09.5]'), 9_500);
});

test('parses shorter clock forms and ignores surrounding text', () => {
  assert.equal(parseClockMs('great move [%clk 5:07] indeed'), 307_000);
  assert.equal(parseClockMs('[%clk 42.5]'), 42_500);
});

test('returns null for missing or malformed clocks', () => {
  assert.equal(parseClockMs(null), null);
  assert.equal(parseClockMs(''), null);
  assert.equal(parseClockMs('no clock here'), null);
  assert.equal(parseClockMs('[%clk abc]'), null);
  assert.equal(parseClockMs('[%clk 1:2:3:4]'), null);
});

test('stripCommands removes [%...] and keeps human text', () => {
  assert.equal(stripCommands('[%clk 0:03:01.9]'), null);
  assert.equal(stripCommands('Nice one [%clk 0:01:00] really'), 'Nice one really');
  assert.equal(stripCommands(null), null);
});

test('formatClock', () => {
  assert.equal(formatClock(null), '');
  assert.equal(formatClock(181_900), '3:01');
  assert.equal(formatClock(3_723_000), '1:02:03');
  assert.equal(formatClock(9_500), '0:09.5');
});
