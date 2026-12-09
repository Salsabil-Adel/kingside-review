import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CoachSettingsStore, DEFAULT_COACH_SETTINGS, sanitizeSettings, type StorageLike } from '../../src/coach/settings';
import { AnalysisCache } from '../../src/engine/cache';
import { authored, cp } from '../support/authored';

class MemStorage implements StorageLike {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
}

test('settings: defaults, persistence across "page loads", change notifications', () => {
  const storage = new MemStorage();
  const a = new CoachSettingsStore(storage);
  assert.deepEqual(a.get(), DEFAULT_COACH_SETTINGS);
  let n = 0;
  a.subscribe(() => n++);
  a.update({ muted: true, level: 'chatty', voiceURI: 'voice-1', rate: 1.25 });
  assert.equal(n, 1);
  const b = new CoachSettingsStore(storage);
  assert.deepEqual(b.get(), { enabled: true, level: 'chatty', autoVoice: true, muted: true, voiceURI: 'voice-1', rate: 1.25 });
});

test('settings: junk in storage, bad values and unavailable storage never break the app', () => {
  const s = new MemStorage();
  s.setItem('kingside-review.coach.v1', 'not json{');
  assert.deepEqual(new CoachSettingsStore(s).get(), DEFAULT_COACH_SETTINGS);
  assert.deepEqual(sanitizeSettings({ level: 'shouty', rate: 99, muted: 'yes', voiceURI: 42, enabled: false }), { ...DEFAULT_COACH_SETTINGS, rate: 1.6, enabled: false });
  assert.equal(sanitizeSettings({ rate: 0.01 }).rate, 0.6);
  assert.deepEqual(sanitizeSettings(null), DEFAULT_COACH_SETTINGS);
  const throwing: StorageLike = {
    getItem() {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('full');
    },
  };
  const store = new CoachSettingsStore(throwing);
  store.update({ muted: true });
  assert.equal(store.get().muted, true); // still works for this session
  assert.doesNotThrow(() => new CoachSettingsStore(null).update({ level: 'quiet' }));
});

const snap = (fen: string, depth: number, lines: number) => authored(fen, Array.from({ length: lines }, () => ({ score: cp(10), pv: ['e2e4'] })), depth);

test('analysis cache: deeper/wider results answer shallower requests, not the reverse', () => {
  const c = new AnalysisCache();
  c.set('A', 14, snap('A', 14, 1));
  assert.ok(c.get('A', 14, 1));
  assert.ok(c.get('A', 10, 1)); // shallower request: fine
  assert.equal(c.get('A', 18, 1), null); // deeper request: not satisfied
  assert.equal(c.get('A', 14, 2), null); // more lines: not satisfied
  assert.equal(c.get('B', 10, 1), null);
  c.set('A', 18, snap('A', 18, 3));
  assert.ok(c.get('A', 18, 3));
  assert.ok(c.get('A', 14, 1));
});

test('analysis cache: empty results are not stored; old entries are evicted', () => {
  const c = new AnalysisCache(3);
  c.set('E', 10, authored('E', []));
  assert.equal(c.size, 0);
  for (const f of ['1', '2', '3']) c.set(f, 10, snap(f, 10, 1));
  c.get('1', 10, 1); // touch 1 so it is "recent"
  c.set('4', 10, snap('4', 10, 1));
  assert.equal(c.size, 3);
  assert.ok(c.get('1', 10, 1));
  assert.equal(c.get('2', 10, 1), null); // the least recently used went
  c.clear();
  assert.equal(c.size, 0);
});
