/**
 * A TEST DOUBLE for the browser's speech engine: it records what would be spoken and lets a test
 * decide when each utterance "finishes". It produces no sound. Real audio is checked by ear on a real browser.
 */
import type { SynthLike, UtteranceLike } from '../../src/coach/speech';

export class FakeSynth implements SynthLike {
  spoken: UtteranceLike[] = [];
  cancels = 0;
  speaking = false;
  voices: Array<{ voiceURI: string; name: string; lang: string; default?: boolean }> = [];
  private listeners: Array<() => void> = [];

  speak(u: UtteranceLike): void {
    this.spoken.push(u);
    this.speaking = true;
  }
  cancel(): void {
    this.cancels++;
    this.speaking = false;
  }
  getVoices() {
    return this.voices;
  }
  addEventListener(_t: string, l: () => void): void {
    this.listeners.push(l);
  }
  removeEventListener(_t: string, l: () => void): void {
    this.listeners = this.listeners.filter((x) => x !== l);
  }
  get listenerCount(): number {
    return this.listeners.length;
  }
  fireVoicesChanged(): void {
    for (const l of [...this.listeners]) l();
  }
  /** The most recent utterance reaches its end. */
  finishLast(): void {
    const u = this.spoken[this.spoken.length - 1];
    this.speaking = false;
    u?.onend?.();
  }
  get texts(): string[] {
    return this.spoken.map((u) => u.text);
  }
}

export function makeUtterance(text: string): UtteranceLike {
  return { text, rate: 1, pitch: 1, lang: '', voice: null, onstart: null, onend: null, onerror: null };
}

/** Manual timers so tests control the passing of time. */
export class ManualTimers {
  private next = 1;
  private pending = new Map<number, { fn: () => void; ms: number }>();
  setTimer = (fn: () => void, ms: number): unknown => {
    const id = this.next++;
    this.pending.set(id, { fn, ms });
    return id;
  };
  clearTimer = (id: unknown): void => {
    this.pending.delete(id as number);
  };
  get count(): number {
    return this.pending.size;
  }
  /** Runs the earliest pending timer. */
  runNext(): boolean {
    const first = [...this.pending.entries()].sort((a, b) => a[1].ms - b[1].ms || a[0] - b[0])[0];
    if (!first) return false;
    this.pending.delete(first[0]);
    first[1].fn();
    return true;
  }
  runShort(maxMs: number): void {
    for (const [id, t] of [...this.pending.entries()]) {
      if (t.ms <= maxMs) {
        this.pending.delete(id);
        t.fn();
      }
    }
  }
}
