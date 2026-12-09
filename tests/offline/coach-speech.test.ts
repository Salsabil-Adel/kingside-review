/** Speech logic against a fake speech engine (no audio): text conversion, queueing, interrupting, stopping. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chunkSpeech, pickDefaultVoice, sanToSpeech, scoreVoice, sortVoices, SpeechController, toSpeech, type VoiceInfo } from '../../src/coach/speech';
import { FakeSynth, ManualTimers, makeUtterance } from '../support/fakeSynth';

test('chess notation is read aloud naturally', () => {
  const cases: Array<[string, string]> = [
    ['Nf3', 'knight f3'],
    ['e4', 'e4'],
    ['exd5', 'e pawn takes d5'],
    ['Qxf7#', 'queen takes f7, checkmate'],
    ['Bb5+', 'bishop b5, check'],
    ['O-O', 'castles kingside'],
    ['O-O-O+', 'castles queenside, check'],
    ['e8=Q+', 'e8 promotes to queen, check'],
    ['exd8=N', 'e pawn takes d8 promotes to knight'],
    ['Nbd7', 'knight b d7'],
    ['R1a3', 'rook 1 a3'],
    ['Qh4xe1', 'queen h4 takes e1'],
    ['not a move', 'not a move'],
  ];
  for (const [san, spoken] of cases) assert.equal(sanToSpeech(san), spoken, san);
});

test('toSpeech: removes markers, emoji and move numbers; says percent', () => {
  const t = 'Oh no... that was an expensive mistake! 😱 After ⟦Qh5⟧, Stockfish expects 3... ⟦Nxe5⟧ 4. ⟦d4⟧, and you end up a piece (about 3 points) down. Chances fall from about 62% to about 31%. 🔥👀';
  const s = toSpeech(t);
  assert.equal(
    s,
    'Oh no... that was an expensive mistake! After queen h5, Stockfish expects knight takes e5 d4, and you end up a piece (about 3 points) down. Chances fall from about 62 percent to about 31 percent.',
  );
  assert.ok(!/[⟦⟧]/.test(s));
  assert.ok(!/\p{Extended_Pictographic}/u.test(s));
  assert.equal(toSpeech('Wow ✨🔥'), 'Wow');
  assert.equal(toSpeech('   '), '');
});

test('chunkSpeech: sentences stay whole, long ones are split, nothing is lost', () => {
  assert.deepEqual(chunkSpeech('One. Two! Three?'), ['One.', 'Two!', 'Three?']);
  assert.deepEqual(chunkSpeech('Short one.'), ['Short one.']);
  const long = 'This is a very long sentence, with many clauses, that keeps going and going, well past the limit, so it must be split, somewhere sensible, before the browser gives up on it entirely.';
  const parts = chunkSpeech(long, 60);
  assert.ok(parts.length > 1);
  assert.ok(parts.every((p) => p.length <= 61), JSON.stringify(parts.map((p) => p.length)));
  assert.equal(parts.join(' ').replace(/\s+/g, ' '), long.replace(/\s+/g, ' '));
  assert.deepEqual(chunkSpeech(''), []);
});

const V = (uri: string, name: string, lang: string, isDefault = false): VoiceInfo => ({ uri, name, lang, isDefault, natural: /natural/i.test(name), score: scoreVoice({ name, lang, default: isDefault }) });
test('voice helpers: English first, sensible default', () => {
  const list = [V('fr', 'Zoe', 'fr-FR', true), V('us', 'Mark', 'en-US'), V('gb', 'Alice', 'en-GB', true), V('de', 'Hans', 'de-DE')];
  assert.deepEqual(sortVoices(list).map((v) => v.uri), ['us', 'gb', 'fr', 'de']);
  assert.equal(pickDefaultVoice(list), 'us'); // US English preferred when voices are otherwise equal
  assert.equal(pickDefaultVoice([V('fr', 'Zoe', 'fr-FR')]), null);
  assert.equal(pickDefaultVoice([V('us', 'Mark', 'en-US'), V('gb', 'Alice', 'en-GB')]), 'us');
  assert.equal(pickDefaultVoice([]), null);
});

function setup(voices: FakeSynth['voices'] = []) {
  const synth = new FakeSynth();
  synth.voices = voices;
  const timers = new ManualTimers();
  const speech = new SpeechController({ synth, createUtterance: makeUtterance, setTimer: timers.setTimer, clearTimer: timers.clearTimer });
  return { synth, timers, speech };
}
const OPTS = { voiceURI: null, rate: 1 };

test('unsupported browser: nothing happens, no errors, state says unsupported', () => {
  const speech = new SpeechController({ synth: null, createUtterance: makeUtterance });
  assert.equal(speech.getState().supported, false);
  speech.speak('m1', 'Hello there.', OPTS);
  speech.stop();
  assert.equal(speech.getState().speakingId, null);
});

test('speaking: starts at once when idle, highlights the message, pauses between sentences, ends when the browser says so', () => {
  const { synth, timers, speech } = setup();
  const seen: Array<string | null> = [];
  speech.subscribe(() => seen.push(speech.getState().speakingId));
  speech.speak('m1', 'Look at you! Playing like a pro!', OPTS);
  assert.deepEqual(synth.texts, ['Look at you!']);
  assert.equal(speech.getState().speakingId, 'm1');
  synth.finishLast(); // first sentence ends -> a short pause -> second starts
  assert.deepEqual(synth.texts, ['Look at you!']); // not yet: the pause comes first
  timers.runShort(1000);
  assert.deepEqual(synth.texts, ['Look at you!', 'Playing like a pro!']);
  assert.equal(speech.getState().speakingId, 'm1');
  synth.finishLast(); // last sentence ends
  assert.equal(speech.getState().speakingId, null);
  assert.deepEqual(seen, ['m1', null]);
});

test('speed and voice are applied; an unknown voice falls back to the browser default', () => {
  const { synth, speech } = setup([{ voiceURI: 'v-gb', name: 'Alice', lang: 'en-GB' }]);
  speech.speak('a', 'Hi.', { voiceURI: 'v-gb', rate: 1.3 });
  const u = synth.spoken[0];
  assert.ok(Math.abs(u.rate / 1.3 - 1) < 0.1, `rate ${u.rate} should stay close to the chosen 1.3`);
  assert.equal((u.voice as { voiceURI: string }).voiceURI, 'v-gb');
  assert.equal(u.lang, 'en-GB');
  speech.stop();
  speech.speak('b', 'Hi again.', { voiceURI: 'does-not-exist', rate: 99 });
  const u2 = synth.spoken[synth.spoken.length - 1];
  assert.equal(u2.voice, null);
  assert.ok(u2.rate <= 2 && u2.rate >= 1.7, `rate ${u2.rate} must be clamped near 2`);
});

test('speaking a new message interrupts the old one; late events from the old one are ignored', () => {
  const { synth, timers, speech } = setup();
  speech.speak('old', 'First message. It has two parts.', OPTS);
  const oldUtterance = synth.spoken[0];
  speech.speak('new', 'Second message.', OPTS);
  assert.equal(synth.cancels, 1);
  assert.equal(speech.getState().speakingId, 'new');
  assert.equal(synth.spoken.length, 1); // waits a moment after cancel()
  timers.runShort(100);
  assert.equal(synth.spoken.length, 2);
  assert.equal(synth.texts[1], 'Second message.');
  oldUtterance.onend?.(); // the browser reports the cancelled one finishing
  oldUtterance.onerror?.({ error: 'interrupted' });
  assert.equal(speech.getState().speakingId, 'new');
  assert.equal(synth.spoken.length, 2); // and nothing extra was spoken
  synth.finishLast();
  assert.equal(speech.getState().speakingId, null);
});

test('stop() silences at once and ignores anything that arrives later', () => {
  const { synth, timers, speech } = setup();
  speech.speak('m', 'One. Two. Three.', OPTS);
  speech.stop();
  assert.equal(synth.cancels, 1);
  assert.equal(speech.getState().speakingId, null);
  synth.spoken[0].onend?.();
  timers.runShort(1e9);
  assert.equal(synth.spoken.length, 1);
  assert.equal(timers.count, 0);
  // stop with nothing playing is harmless
  speech.stop();
});

test('stop() during the short pause after an interruption cancels the pending message too', () => {
  const { synth, timers, speech } = setup();
  speech.speak('a', 'Alpha.', OPTS);
  speech.speak('b', 'Beta.', OPTS);
  speech.stop();
  timers.runShort(100);
  assert.equal(synth.spoken.length, 1);
  assert.equal(speech.getState().speakingId, null);
});

test('real errors are reported; cancellations are not errors', () => {
  const { synth, speech } = setup();
  speech.speak('m', 'Hello.', OPTS);
  synth.spoken[0].onerror?.({ error: 'canceled' });
  assert.equal(speech.getState().error, null);
  assert.equal(speech.getState().speakingId, 'm');
  synth.spoken[0].onerror?.({ error: 'synthesis-failed' });
  assert.match(speech.getState().error ?? '', /synthesis-failed/);
  assert.equal(speech.getState().speakingId, null);
});

test('a browser that never reports the end does not leave the coach "speaking" forever', () => {
  const { synth, timers, speech } = setup();
  speech.speak('m', 'Only sentence.', OPTS);
  assert.equal(speech.getState().speakingId, 'm');
  assert.ok(timers.count >= 1);
  while (speech.getState().speakingId !== null && timers.runNext()) { /* time passes */ }
  assert.equal(speech.getState().speakingId, null);
  assert.equal(synth.spoken.length, 1);
});

test('voices that load late (voiceschanged) appear in the list; dispose detaches', () => {
  const { synth, speech } = setup();
  assert.deepEqual(speech.getState().voices, []);
  synth.voices = [
    { voiceURI: 'b', name: 'Bob', lang: 'de-DE' },
    { voiceURI: 'a', name: 'Amy', lang: 'en-US', default: true },
  ];
  let notified = 0;
  speech.subscribe(() => notified++);
  synth.fireVoicesChanged();
  assert.deepEqual(speech.getState().voices.map((v) => v.uri), ['a', 'b']);
  assert.equal(notified, 1);
  synth.fireVoicesChanged(); // same list again: no needless update
  assert.equal(notified, 1);
  speech.dispose();
  assert.equal(synth.listenerCount, 0);
});

test('empty or emoji-only text is not spoken', () => {
  const { synth, speech } = setup();
  speech.speak('m', '🔥👀', OPTS);
  assert.equal(synth.spoken.length, 0);
  assert.equal(speech.getState().speakingId, null);
});
