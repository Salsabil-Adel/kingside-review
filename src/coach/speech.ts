/**
 * Spoken commentary with the browser's built-in SpeechSynthesis (free, no keys). The browser objects are
 * injected so the logic can be tested. Delivery (phrasing, pauses, pace) comes from speechPlan.ts.
 */
import { MARKED_MOVE, MOVE_NUMBER_BEFORE_MARKER } from './markers';
import { sanToSpeech } from './notation';
import { planSpeech, voiceKindOf } from './speechPlan';

export { sanToSpeech };

const EMOJI = /[\p{Extended_Pictographic}\uFE0F\u200D]/gu;

/** Display text (with move markers and emoji) -> plain text suitable for a speech engine. */
export function toSpeech(text: string): string {
  return text
    .replace(MOVE_NUMBER_BEFORE_MARKER, '') // "3... " move numbers inside engine lines
    .replace(MARKED_MOVE, (_m, san: string) => sanToSpeech(san))
    .replace(EMOJI, '')
    .replace(/%/g, ' percent')
    .replace(/\s*\.\.\.\s*/g, '... ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Splits long text into sentence-sized pieces (some browsers cut off long utterances). */
export function chunkSpeech(text: string, maxLen = 180): string[] {
  const sentences = text.split(/(?<=[.!?])\s+/).filter((s) => s.trim() !== '');
  const out: string[] = [];
  for (const s of sentences) {
    if (s.length <= maxLen) {
      out.push(s);
      continue;
    }
    let rest = s;
    while (rest.length > maxLen) {
      let cut = rest.lastIndexOf(',', maxLen);
      if (cut < maxLen / 3) cut = rest.lastIndexOf(' ', maxLen);
      if (cut <= 0) cut = maxLen;
      out.push(rest.slice(0, cut + 1).trim());
      rest = rest.slice(cut + 1);
    }
    if (rest.trim()) out.push(rest.trim());
  }
  return out;
}

export interface VoiceInfo {
  uri: string;
  name: string;
  lang: string;
  isDefault: boolean;
  /** True for Microsoft's cloud "Natural" (neural) voices, which sound far more human. */
  natural: boolean;
  /** Higher is better sounding. Used to order the list and choose the default. */
  score: number;
}

interface NativeVoice {
  voiceURI: string;
  name: string;
  lang: string;
  default?: boolean;
  localService?: boolean;
}

export interface UtteranceLike {
  text: string;
  rate: number;
  pitch: number;
  lang: string;
  voice: unknown;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
}

export interface SynthLike {
  speak(u: UtteranceLike): void;
  cancel(): void;
  getVoices(): NativeVoice[];
  speaking?: boolean;
  addEventListener?(type: string, listener: () => void): void;
  removeEventListener?(type: string, listener: () => void): void;
}

export interface SpeechDeps {
  synth: SynthLike | null;
  createUtterance: (text: string) => UtteranceLike;
  /** Injectable timers (tests). */
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (id: unknown) => void;
}

export interface SpeechState {
  supported: boolean;
  speakingId: string | null;
  voices: VoiceInfo[];
  error: string | null;
  /** The browser listed voices with missing names (a known Edge problem); they were left out. */
  brokenVoices: boolean;
}

export interface SpeakOptions {
  voiceURI: string | null;
  rate: number;
}

/** A usable voice has a real name, language and id. (Some Edge builds list "Microsoft undefined Online (Natural) - undefined".) */
export function isUsableVoice(v: Partial<NativeVoice> | null | undefined): v is NativeVoice {
  if (!v) return false;
  const ok = (x: unknown) => typeof x === 'string' && x.trim() !== '' && !/undefined|null/i.test(x);
  return ok(v.voiceURI) && ok(v.name) && ok(v.lang);
}

/** Friendly, conversational Microsoft voices first; names are generic voice personas, not real people's voices. */
const PREFERRED_NATURAL = /\b(aria|jenny|guy|ryan|sonia|davis|libby|michelle|brian|emma|andrew)\b/i;

export function scoreVoice(v: { name: string; lang: string; default?: boolean; localService?: boolean }): number {
  const lang = v.lang.toLowerCase();
  let score = 0;
  if (lang.startsWith('en')) score += 1000; // the coach speaks English
  if (/^en[-_]us/.test(lang)) score += 50;
  else if (/^en[-_]gb/.test(lang)) score += 40;
  const kind = voiceKindOf(v.name);
  if (kind === 'neural') score += 500 + (PREFERRED_NATURAL.test(v.name) ? 25 : 0);
  else if (kind === 'google') score += 250;
  if (/espeak|festival|flite/i.test(v.name)) score -= 400;
  if (v.default) score += 5;
  return score;
}

/** Best default: the best-sounding English voice (Natural voices first), else the first English voice, else the browser's choice. */
export function pickDefaultVoice(voices: VoiceInfo[]): string | null {
  const en = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
  const best = [...en].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))[0];
  return best?.uri ?? null;
}

/** Best-sounding English voices first, then the rest; alphabetical within equal scores. */
export function sortVoices(voices: VoiceInfo[]): VoiceInfo[] {
  return [...voices].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}

export class SpeechController {
  private readonly deps: SpeechDeps;
  private state: SpeechState;
  private token = 0;
  private timer: unknown = null;
  private readonly listeners = new Set<() => void>();
  private readonly onVoices = () => this.refreshVoices();

  constructor(deps: SpeechDeps) {
    this.deps = deps;
    this.state = { supported: deps.synth !== null, speakingId: null, voices: [], error: null, brokenVoices: false };
    this.refreshVoices();
    deps.synth?.addEventListener?.('voiceschanged', this.onVoices);
  }

  getState = (): SpeechState => this.state;

  subscribe = (l: () => void): (() => void) => {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  };

  private set(patch: Partial<SpeechState>): void {
    this.state = { ...this.state, ...patch };
    for (const l of [...this.listeners]) l();
  }

  private refreshVoices(): void {
    const synth = this.deps.synth;
    if (!synth) return;
    let list: NativeVoice[] = [];
    try {
      list = synth.getVoices();
    } catch {
      /* some browsers throw before voices are ready */
    }
    const usable = list.filter(isUsableVoice);
    const brokenVoices = usable.length !== list.length;
    const voices = sortVoices(
      usable.map((v) => ({
        uri: v.voiceURI,
        name: v.name,
        lang: v.lang,
        isDefault: Boolean(v.default),
        natural: voiceKindOf(v.name) === 'neural',
        score: scoreVoice(v),
      })),
    );
    const same = voices.length === this.state.voices.length && voices.every((v, i) => v.uri === this.state.voices[i]?.uri);
    if (!same || brokenVoices !== this.state.brokenVoices) this.set({ voices, brokenVoices });
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      (this.deps.clearTimer ?? ((id: unknown) => clearTimeout(id as ReturnType<typeof setTimeout>)))(this.timer);
      this.timer = null;
    }
  }

  private later(fn: () => void, ms: number): unknown {
    return (this.deps.setTimer ?? ((f: () => void, t: number) => setTimeout(f, t)))(fn, ms);
  }

  /** Speaks a message the way a person would (see speechPlan.ts). Anything already being spoken is interrupted. */
  speak(id: string, displayText: string, opts: SpeakOptions): void {
    const synth = this.deps.synth;
    if (!synth) return;
    this.refreshVoices();
    const voice = opts.voiceURI ? (synth.getVoices().find((v) => v.voiceURI === opts.voiceURI && isUsableVoice(v)) ?? null) : null;
    const plan = planSpeech(displayText, { seed: id, voiceKind: voiceKindOf(voice?.name) });
    if (plan.length === 0) return;
    this.clearTimer();
    const token = ++this.token;
    const wasBusy = this.state.speakingId !== null || Boolean(synth.speaking);
    this.set({ speakingId: id, error: null });
    const userRate = Math.min(2, Math.max(0.5, opts.rate));

    const finish = () => {
      if (token === this.token) {
        this.clearTimer();
        this.set({ speakingId: null });
      }
    };
    const next = (i: number) => {
      if (token !== this.token) return;
      this.clearTimer();
      if (i >= plan.length) return finish();
      const seg = plan[i];
      const u = this.deps.createUtterance(seg.text);
      u.rate = Math.min(2, Math.max(0.5, userRate * seg.rate));
      u.pitch = seg.pitch;
      u.voice = voice;
      u.lang = voice?.lang ?? 'en-US';
      const advance = () => {
        if (token !== this.token) return;
        this.clearTimer();
        if (i + 1 >= plan.length) return finish();
        // a real pause between pieces (this is what makes it sound like phrasing rather than a list)
        this.timer = this.later(() => next(i + 1), Math.round(seg.pauseAfterMs / Math.max(0.75, userRate)));
      };
      u.onend = advance;
      u.onerror = (e) => {
        if (token !== this.token) return;
        if (e?.error === 'canceled' || e?.error === 'interrupted') return;
        this.clearTimer();
        this.set({ speakingId: null, error: `The browser could not speak this (${e?.error ?? 'unknown error'}).` });
      };
      // If the browser never reports the end of this piece, move on rather than staying "speaking" forever.
      this.timer = this.later(advance, Math.round((seg.text.length * 110) / (userRate * seg.rate)) + 4000);
      try {
        synth.speak(u);
      } catch {
        this.clearTimer();
        this.set({ speakingId: null, error: 'The browser refused to speak.' });
      }
    };
    if (wasBusy) {
      synth.cancel();
      this.later(() => next(0), 40); // some browsers drop a speak() issued in the same moment as cancel()
    } else {
      next(0);
    }
  }

  /** Stops speaking immediately (used when muting, switching games, or leaving the analysis). */
  stop(): void {
    this.token++;
    this.clearTimer();
    try {
      this.deps.synth?.cancel();
    } catch {
      /* nothing to cancel */
    }
    if (this.state.speakingId !== null) this.set({ speakingId: null });
  }

  dispose(): void {
    this.stop();
    this.deps.synth?.removeEventListener?.('voiceschanged', this.onVoices);
  }
}

/** The real browser objects, or an "unsupported" controller when speech is not available. */
export function createBrowserSpeech(): SpeechController {
  const w = typeof window !== 'undefined' ? (window as unknown as { speechSynthesis?: SynthLike; SpeechSynthesisUtterance?: new (t: string) => UtteranceLike }) : undefined;
  const synth = w?.speechSynthesis ?? null;
  const Ctor = w?.SpeechSynthesisUtterance;
  return new SpeechController({
    synth: synth && Ctor ? synth : null,
    createUtterance: (text) => (Ctor ? new Ctor(text) : ({ text, rate: 1, pitch: 1, lang: 'en-US', voice: null, onstart: null, onend: null, onerror: null } as UtteranceLike)),
  });
}
