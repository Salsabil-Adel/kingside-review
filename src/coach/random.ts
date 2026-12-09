/** Small deterministic random numbers, so the same move always gets the same wording. */
export type Rng = () => number;

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Remembers which phrases were used lately so the coach does not repeat itself. */
export class RecentPhrases {
  private readonly ids: string[] = [];
  private readonly limit: number;
  constructor(limit = 8) {
    this.limit = limit;
  }
  has(id: string): boolean {
    return this.ids.includes(id);
  }
  add(id: string): void {
    this.ids.push(id);
    if (this.ids.length > this.limit) this.ids.shift();
  }
}

/** Picks a phrase, preferring ones not used recently. Returns its id too. */
export function pickPhrase<T>(poolId: string, pool: readonly T[], rng: Rng, recent: RecentPhrases): T {
  const fresh = pool.map((_, i) => i).filter((i) => !recent.has(`${poolId}#${i}`));
  const candidates = fresh.length > 0 ? fresh : pool.map((_, i) => i);
  const idx = candidates[Math.floor(rng() * candidates.length)];
  recent.add(`${poolId}#${idx}`);
  return pool[idx];
}
