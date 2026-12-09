/**
 * Delivery and voice choice. These check the PLAN (what is said, how it is cut up, paced and paused),
 * which is what can be tested without a speaker. How it actually sounds must be judged by ear.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isUsableVoice, pickDefaultVoice, scoreVoice, SpeechController, type VoiceInfo } from '../../src/coach/speech';
import { planSpeech, voiceKindOf } from '../../src/coach/speechPlan';
import { composeMoveComment } from '../../src/coach/compose';
import { judgeMove } from '../../src/coach/judge';
import { RecentPhrases } from '../../src/coach/random';
import { referenceRules as rules } from '../support/referenceRules';
import { authored, cp } from '../support/authored';
import { FakeSynth, ManualTimers, makeUtterance } from '../support/fakeSynth';

const MSG =
  'Okay, we need to talk about this move 😂\n\nYour rook was protecting your bishop on d3, and moving it away left that piece with no protection. Your opponent can now play ⟦Nxd3⟧, capturing your bishop on d3! The likely continuation: 1... ⟦Nxd3⟧ 2. ⟦Rd1⟧ ⟦Nb2⟧ 3. ⟦Rc1⟧ ⟦Nxc4⟧, leaving you a piece (about 3 points) down.\n\nYou should have played ⟦Bc2⟧, moving your bishop to safety. After ⟦Bc2⟧, would that be okay?';

test('the plan never contains markers, emoji, move numbers or number asides', () => {
  for (const kind of ['neural', 'standard', 'google'] as const) {
    const plan = planSpeech(MSG, { seed: 'a', voiceKind: kind });
    const all = plan.map((p) => p.text).join(' ');
    assert.ok(!/[\u27e6\u27e7]/.test(all), all);
    assert.ok(!/\p{Extended_Pictographic}/u.test(all), all);
    assert.ok(!/\(about/.test(all), all);
    assert.ok(!/\b\d+\.{1,3}\s/.test(all), all);
    assert.ok(/knight takes d3/.test(all) && /bishop c2/.test(all), all);
  }
});

test('a long run of moves is shortened to three, then "and so on"', () => {
  const all = planSpeech(MSG, { seed: 'a', voiceKind: 'standard' }).map((p) => p.text).join(' ');
  assert.match(all, /knight takes d3 rook d1 knight b2 and so on/);
  assert.ok(!/knight takes c4/.test(all));
  const short = planSpeech('After ⟦Bc2⟧, ⟦Nd5⟧ is likely.', { seed: 'a', voiceKind: 'standard' }).map((p) => p.text).join(' ');
  assert.match(short, /bishop c2.*knight d5/);
  assert.ok(!/and so on/.test(short));
});

test('paragraphs get a longer pause than sentences, and the last piece has no pause', () => {
  const plan = planSpeech('First sentence here. Second one follows.\n\nNew paragraph starts now.', { seed: 'p', voiceKind: 'standard' });
  assert.deepEqual(plan.map((p) => p.text), ['First sentence here.', 'Second one follows.', 'New paragraph starts now.']);
  assert.ok(plan[1].pauseAfterMs > plan[0].pauseAfterMs, `${plan[1].pauseAfterMs} vs ${plan[0].pauseAfterMs}`);
  assert.equal(plan[2].pauseAfterMs, 0);
  assert.ok(plan[0].pauseAfterMs >= 200 && plan[0].pauseAfterMs <= 500);
  // across many seeds the end-of-paragraph pause is always a real beat, and sentence pauses never are
  for (let i = 0; i < 40; i++) {
    for (const [kind, floor] of [['standard', 600], ['neural', 450]] as const) {
      const p = planSpeech('One sentence here. Another one follows.\n\nNew paragraph.', { seed: `k${i}`, voiceKind: kind });
      assert.ok(p[1].pauseAfterMs >= floor, `${kind}: paragraph pause ${p[1].pauseAfterMs}`);
      assert.ok(p[0].pauseAfterMs <= floor - 100, `${kind}: sentence pause ${p[0].pauseAfterMs}`);
    }
  }
});

test('punctuation shapes delivery: "..." hesitates, "!" has energy, "?" lifts (standard voices)', () => {
  const find = (text: string, kind: 'standard' | 'neural' = 'standard') => {
    const rates: number[] = [], pitches: number[] = [], pauses: number[] = [];
    for (let i = 0; i < 60; i++) {
      const p = planSpeech(`${text} Then something else follows.`, { seed: `s${i}`, voiceKind: kind })[0];
      rates.push(p.rate); pitches.push(p.pitch); pauses.push(p.pauseAfterMs);
    }
    const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
    return { rate: avg(rates), pitch: avg(pitches), pause: avg(pauses) };
  };
  const plain = find('That is fine.');
  const excited = find('That is fine!');
  const question = find('That is fine?');
  const hesitate = find('That is fine...');
  assert.ok(excited.rate > plain.rate + 0.02 && excited.pitch > plain.pitch + 0.04);
  assert.ok(question.pitch > plain.pitch + 0.05);
  assert.ok(hesitate.rate < plain.rate - 0.03 && hesitate.pause > plain.pause + 150);
  // neural voices already shape their own intonation: pitch is left alone
  assert.ok(Math.abs(find('That is fine!', 'neural').pitch - 1) < 1e-9);
});

test('the rhythm is not uniform: across a message pace and pauses vary, but stay in safe limits', () => {
  const plan = planSpeech(MSG, { seed: 'rhythm', voiceKind: 'standard' });
  assert.ok(plan.length >= 6);
  assert.ok(new Set(plan.map((p) => p.rate.toFixed(3))).size >= 4, 'pace should differ between sentences');
  assert.ok(new Set(plan.map((p) => p.pauseAfterMs)).size >= 3, 'pauses should differ');
  for (const p of plan) {
    assert.ok(p.rate >= 0.6 && p.rate <= 1.4 && p.pitch >= 0.8 && p.pitch <= 1.3, JSON.stringify(p));
    assert.ok(p.pauseAfterMs >= 0 && p.pauseAfterMs <= 900, JSON.stringify(p));
    assert.ok(p.text.length <= 180, p.text);
  }
});

test('the plan is repeatable for the same message and different for another one', () => {
  const a = planSpeech(MSG, { seed: 'same', voiceKind: 'standard' });
  const b = planSpeech(MSG, { seed: 'same', voiceKind: 'standard' });
  const c = planSpeech(MSG, { seed: 'other', voiceKind: 'standard' });
  assert.deepEqual(a, b);
  assert.notDeepEqual(a.map((x) => x.rate), c.map((x) => x.rate));
});

test('very long sentences are broken at commas into pieces that can be said in one breath', () => {
  const long = 'This is a really long sentence, with lots of little clauses, and it just keeps going, until it would exhaust anyone trying to say it out loud without taking a single breath, which is exactly why it gets split up.';
  const plan = planSpeech(long, { seed: 'x', voiceKind: 'standard' });
  assert.ok(plan.length >= 2);
  assert.ok(plan.every((p) => p.text.length <= 170));
  assert.equal(plan.map((p) => p.text).join(' ').replace(/\s+/g, ' '), long);
  assert.ok(plan[0].pauseAfterMs < 200, 'a short breath inside a sentence, not a full stop');
});

test('real coach messages produce a sensible plan (spoken text matches what is shown)', () => {
  const fen = '4k3/8/8/4p3/5n2/3B4/8/3R2K1 w - - 0 1';
  const j = judgeMove({ fenBefore: fen, uci: 'd1e1', before: authored('x', [{ score: cp(400), pv: ['d3c2', 'f4d5'] }]), after: authored('y', [{ score: cp(100), pv: ['f4d3', 'e1d1', 'd3b2'] }]), rules })!;
  const msg = composeMoveComment(j, { fenBefore: fen, who: 'you', level: 'balanced', recent: new RecentPhrases(), rules, after: null, nextId: () => 'id' })!;
  const spoken = planSpeech(msg.text, { seed: msg.id, voiceKind: 'neural' }).map((p) => p.text).join(' ');
  for (const must of ['rook', 'bishop on d3', 'knight takes d3', 'bishop c2']) assert.ok(spoken.includes(must), `"${must}" missing from: ${spoken}`);
  assert.ok(!/[\u27e6\u27e7%]/.test(spoken));
});

// ---------------- voices ----------------
test('voice kinds from names', () => {
  assert.equal(voiceKindOf('Microsoft Aria Online (Natural) - English (United States)'), 'neural');
  assert.equal(voiceKindOf('Google UK English Female'), 'google');
  assert.equal(voiceKindOf('Microsoft David - English (United States)'), 'standard');
  assert.equal(voiceKindOf(undefined), 'standard');
});

const mk = (name: string, lang: string, extra: Partial<{ default: boolean }> = {}) => ({ voiceURI: name, name, lang, ...extra });
test('Natural voices are ranked first and chosen by default; English before other languages; robotic ones last', () => {
  const raw = [
    mk('Microsoft David - English (United States)', 'en-US', { default: true }),
    mk('Microsoft Zira - English (United States)', 'en-US'),
    mk('Google UK English Female', 'en-GB'),
    mk('Microsoft Sonia Online (Natural) - English (United Kingdom)', 'en-GB'),
    mk('Microsoft Aria Online (Natural) - English (United States)', 'en-US'),
    mk('Microsoft Denise Online (Natural) - French (France)', 'fr-FR'),
    mk('eSpeak English', 'en'),
  ];
  const ranked: VoiceInfo[] = raw.map((v) => ({ uri: v.voiceURI, name: v.name, lang: v.lang, isDefault: Boolean(v.default), natural: voiceKindOf(v.name) === 'neural', score: scoreVoice(v) })).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  assert.deepEqual(ranked.slice(0, 2).map((v) => v.name.split(' ')[1]), ['Aria', 'Sonia']);
  assert.ok(ranked.findIndex((v) => v.name.includes('Google')) < ranked.findIndex((v) => v.name.includes('David')));
  assert.ok(ranked.findIndex((v) => v.name.includes('David')) < ranked.findIndex((v) => v.name.includes('eSpeak')));
  assert.equal(pickDefaultVoice(ranked), 'Microsoft Aria Online (Natural) - English (United States)');
  assert.ok(scoreVoice(mk('Microsoft Denise Online (Natural) - French (France)', 'fr-FR')) < scoreVoice(mk('Microsoft Zira - English (United States)', 'en-US')));
});

test('voice entries with missing fields (the Edge 150 problem) are ignored, and the controller says so', () => {
  assert.equal(isUsableVoice(mk('Microsoft undefined Online (Natural) - undefined', 'undefined')), false);
  assert.equal(isUsableVoice({ voiceURI: 'x', name: '', lang: 'en-US' }), false);
  assert.equal(isUsableVoice(mk('Microsoft Aria Online (Natural) - English (United States)', 'en-US')), true);
  const synth = new FakeSynth();
  synth.voices = [mk('Microsoft undefined Online (Natural) - undefined', 'undefined'), mk('Microsoft David - English (United States)', 'en-US')];
  const speech = new SpeechController({ synth, createUtterance: makeUtterance });
  assert.deepEqual(speech.getState().voices.map((v) => v.name), ['Microsoft David - English (United States)']);
  assert.equal(speech.getState().brokenVoices, true);
  synth.voices = [mk('Microsoft Aria Online (Natural) - English (United States)', 'en-US'), mk('Microsoft David - English (United States)', 'en-US')];
  synth.fireVoicesChanged();
  assert.equal(speech.getState().brokenVoices, false);
  assert.equal(speech.getState().voices[0].natural, true);
});

test('speaking with a natural voice uses gentler shaping than a robotic one, and real pauses between pieces', () => {
  const run = (voiceName: string) => {
    const synth = new FakeSynth();
    synth.voices = [mk(voiceName, 'en-US')];
    const timers = new ManualTimers();
    const speech = new SpeechController({ synth, createUtterance: makeUtterance, setTimer: timers.setTimer, clearTimer: timers.clearTimer });
    speech.speak('m', 'Wow, that was great! Now look at this one? Okay.', { voiceURI: voiceName, rate: 1 });
    const pitches: number[] = [];
    for (let i = 0; i < 6; i++) {
      pitches.push(synth.spoken[synth.spoken.length - 1].pitch);
      synth.finishLast();
      timers.runShort(2000);
    }
    return { pitches, count: synth.spoken.length };
  };
  const neural = run('Microsoft Aria Online (Natural) - English (United States)');
  const robotic = run('Microsoft David - English (United States)');
  assert.equal(neural.count, 3);
  assert.ok(neural.pitches.every((p) => p === 1), 'neural voices keep their own intonation');
  assert.ok(new Set(robotic.pitches.map((p) => p.toFixed(3))).size >= 2, 'robotic voices get some pitch variety');
});
