import { ChessComError } from './errors';
import type { ArchiveMonth, ChessComGameJson, ChessComProfile } from './types';

const DEFAULT_BASE = 'https://api.chess.com/pub';

export interface ChessComClientOptions {
  /** Inject a fetch function (used by tests). Defaults to the browser/Node fetch. */
  fetchFn?: typeof fetch;
  baseUrl?: string;
  /** Inject a sleep function (used by tests so they do not really wait). */
  sleep?: (ms: number) => Promise<void>;
  /** Clock used for cache expiry. */
  now?: () => number;
  /** How many times to retry after HTTP 429 (too many requests). Default 2. */
  maxRetries?: number;
  /** How long cached responses stay fresh. Default 5 minutes. */
  cacheTtlMs?: number;
}

export interface RequestOptions {
  /** Skip the cache and ask Chess.com again. */
  force?: boolean;
}

interface CacheEntry {
  at: number;
  value: unknown;
}

const USERNAME_RE = /^[A-Za-z0-9_-]{1,50}$/;

export function normalizeUsername(raw: string): string {
  const value = raw.trim();
  if (value === '') {
    throw new ChessComError('invalid-username', 'Please type your Chess.com username.');
  }
  if (!USERNAME_RE.test(value)) {
    throw new ChessComError(
      'invalid-username',
      'Chess.com usernames only use letters, numbers, underscores and hyphens. Please check for typos or spaces.',
    );
  }
  return value.toLowerCase();
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parseRetryAfter(header: string | null): number | null {
  if (!header) return null;
  const seconds = Number(header);
  return Number.isFinite(seconds) && seconds >= 0 ? Math.min(seconds * 1000, 30_000) : null;
}

function str(v: unknown): string | null {
  return typeof v === 'string' && v !== '' ? v : null;
}
function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/**
 * Minimal, polite client for Chess.com's public Published-Data API.
 *  - Read-only, no login, no keys.
 *  - Requests are sent ONE AT A TIME (Chess.com asks clients not to hammer it).
 *  - Identical requests in flight are shared; results are cached for a few minutes.
 *  - HTTP 429 is retried a couple of times, then reported clearly.
 */
export class ChessComClient {
  private readonly fetchFn: typeof fetch;
  private readonly base: string;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;
  private readonly maxRetries: number;
  private readonly ttl: number;
  private chain: Promise<unknown> = Promise.resolve();
  private readonly cache = new Map<string, CacheEntry>();
  private readonly inflight = new Map<string, Promise<unknown>>();

  constructor(options: ChessComClientOptions = {}) {
    this.fetchFn = options.fetchFn ?? ((input, init) => globalThis.fetch(input, init));
    this.base = (options.baseUrl ?? DEFAULT_BASE).replace(/\/+$/, '');
    this.sleep = options.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.now = options.now ?? (() => Date.now());
    this.maxRetries = options.maxRetries ?? 2;
    this.ttl = options.cacheTtlMs ?? 5 * 60_000;
  }

  /** Checks the username and returns the public profile. */
  async getProfile(username: string, opts: RequestOptions = {}): Promise<ChessComProfile> {
    const u = normalizeUsername(username);
    const json = await this.getJson(`${this.base}/player/${encodeURIComponent(u)}`, opts, `No Chess.com player named "${u}" was found.`);
    return parseProfile(json, u);
  }

  /** All months that have games, newest first. */
  async getArchives(username: string, opts: RequestOptions = {}): Promise<ArchiveMonth[]> {
    const u = normalizeUsername(username);
    const json = await this.getJson(
      `${this.base}/player/${encodeURIComponent(u)}/games/archives`,
      opts,
      `No game archive was found for "${u}".`,
    );
    const list = (json as { archives?: unknown })?.archives;
    if (!Array.isArray(list)) {
      throw new ChessComError('bad-response', 'Chess.com sent an archive list in an unexpected format.');
    }
    const months: ArchiveMonth[] = [];
    for (const entry of list) {
      if (typeof entry !== 'string') continue;
      const m = /\/games\/(\d{4})\/(\d{2})\/?$/.exec(entry);
      if (!m) continue;
      const month = Number(m[2]);
      if (month < 1 || month > 12) continue;
      months.push({ year: Number(m[1]), month, url: entry });
    }
    months.sort((a, b) => b.year - a.year || b.month - a.month);
    return months;
  }

  /** Raw games for one month, as sent by Chess.com. */
  async getMonthGames(username: string, year: number, month: number, opts: RequestOptions = {}): Promise<ChessComGameJson[]> {
    const u = normalizeUsername(username);
    if (!Number.isInteger(year) || year < 2000 || year > 2100 || !Number.isInteger(month) || month < 1 || month > 12) {
      throw new ChessComError('bad-response', `Invalid year/month: ${year}/${month}.`);
    }
    const json = await this.getJson(
      `${this.base}/player/${encodeURIComponent(u)}/games/${year}/${pad2(month)}`,
      opts,
      `Chess.com has no games for ${year}/${pad2(month)}.`,
    );
    const games = (json as { games?: unknown })?.games;
    if (!Array.isArray(games)) {
      throw new ChessComError('bad-response', 'Chess.com sent the games in an unexpected format.');
    }
    return games.filter(
      (g): g is ChessComGameJson =>
        typeof g === 'object' && g !== null && typeof (g as ChessComGameJson).white?.username === 'string' && typeof (g as ChessComGameJson).black?.username === 'string',
    );
  }

  // ---- internals ----

  private async getJson(url: string, opts: RequestOptions, notFoundMessage: string): Promise<unknown> {
    if (!opts.force) {
      const hit = this.cache.get(url);
      if (hit && this.now() - hit.at < this.ttl) return hit.value;
      const pending = this.inflight.get(url);
      if (pending) return pending;
    }
    const promise = this.enqueue(() => this.requestWithRetry(url, notFoundMessage))
      .then((value) => {
        this.cache.set(url, { at: this.now(), value });
        return value;
      })
      .finally(() => {
        this.inflight.delete(url);
      });
    this.inflight.set(url, promise);
    return promise;
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.chain.then(() => task());
    this.chain = run.catch(() => undefined);
    return run;
  }

  private async requestWithRetry(url: string, notFoundMessage: string): Promise<unknown> {
    for (let attempt = 0; ; attempt++) {
      let res: Response;
      try {
        res = await this.fetchFn(url);
      } catch {
        throw new ChessComError(
          'network',
          'Could not reach Chess.com. Check your internet connection (or whether something is blocking api.chess.com), then try again.',
        );
      }
      if (res.status === 429) {
        if (attempt >= this.maxRetries) {
          throw new ChessComError('rate-limited', 'Chess.com says we are sending too many requests. Please wait a minute and try again.', 429);
        }
        await this.sleep(parseRetryAfter(res.headers.get('retry-after')) ?? 1500 * (attempt + 1));
        continue;
      }
      if (res.status === 404 || res.status === 410) {
        throw new ChessComError('not-found', notFoundMessage, res.status);
      }
      if (!res.ok) {
        throw new ChessComError('http-error', `Chess.com answered with an error (HTTP ${res.status}). Please try again later.`, res.status);
      }
      try {
        return await res.json();
      } catch {
        throw new ChessComError('bad-response', 'Chess.com sent a reply that could not be read.');
      }
    }
  }
}

function parseProfile(json: unknown, requested: string): ChessComProfile {
  if (typeof json !== 'object' || json === null) {
    throw new ChessComError('bad-response', 'Chess.com sent a profile in an unexpected format.');
  }
  const p = json as Record<string, unknown>;
  const username = str(p.username);
  if (!username) throw new ChessComError('bad-response', 'Chess.com sent a profile without a username.');
  const countryUrl = str(p.country);
  const countryCode = countryUrl ? (countryUrl.split('/').filter(Boolean).pop() ?? null) : null;
  void requested;
  return {
    username,
    url: str(p.url),
    playerId: num(p.player_id),
    name: str(p.name),
    title: str(p.title),
    avatar: str(p.avatar),
    countryCode,
    location: str(p.location),
    followers: num(p.followers),
    joined: num(p.joined),
    lastOnline: num(p.last_online),
    status: str(p.status),
    isStreamer: p.is_streamer === true,
    verified: p.verified === true,
  };
}
