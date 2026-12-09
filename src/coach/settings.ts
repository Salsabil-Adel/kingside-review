import type { CommentaryLevel } from './types';

export interface CoachSettings {
  enabled: boolean;
  level: CommentaryLevel;
  autoVoice: boolean;
  muted: boolean;
  voiceURI: string | null;
  /** Speech speed, 0.6 (slow) to 1.6 (fast). */
  rate: number;
}

export const DEFAULT_COACH_SETTINGS: CoachSettings = { enabled: true, level: 'balanced', autoVoice: true, muted: false, voiceURI: null, rate: 1 };

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const KEY = 'kingside-review.coach.v1';

export function sanitizeSettings(raw: unknown): CoachSettings {
  const d = DEFAULT_COACH_SETTINGS;
  if (typeof raw !== 'object' || raw === null) return { ...d };
  const r = raw as Record<string, unknown>;
  const level = r.level === 'quiet' || r.level === 'balanced' || r.level === 'chatty' ? r.level : d.level;
  const rate = typeof r.rate === 'number' && Number.isFinite(r.rate) ? Math.min(1.6, Math.max(0.6, r.rate)) : d.rate;
  return {
    enabled: typeof r.enabled === 'boolean' ? r.enabled : d.enabled,
    level,
    autoVoice: typeof r.autoVoice === 'boolean' ? r.autoVoice : d.autoVoice,
    muted: typeof r.muted === 'boolean' ? r.muted : d.muted,
    voiceURI: typeof r.voiceURI === 'string' && r.voiceURI !== '' ? r.voiceURI : null,
    rate,
  };
}

/** Coach preferences, remembered in this browser only (never sent anywhere). */
export class CoachSettingsStore {
  private value: CoachSettings;
  private readonly storage: StorageLike | null;
  private readonly listeners = new Set<() => void>();

  constructor(storage: StorageLike | null) {
    this.storage = storage;
    let parsed: unknown = null;
    try {
      const text = storage?.getItem(KEY);
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }
    this.value = sanitizeSettings(parsed);
  }

  get = (): CoachSettings => this.value;

  subscribe = (l: () => void): (() => void) => {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  };

  update(patch: Partial<CoachSettings>): void {
    this.value = sanitizeSettings({ ...this.value, ...patch });
    try {
      this.storage?.setItem(KEY, JSON.stringify(this.value));
    } catch {
      /* private mode or full storage: the settings still work for this session */
    }
    for (const l of [...this.listeners]) l();
  }
}

export function browserStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}
