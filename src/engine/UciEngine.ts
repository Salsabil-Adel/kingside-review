import { sideToMove } from '../board/fen';
import { toWhitePov, type Score } from './score';
import { parseBestMove, parseInfoLine } from './uci';

/** The thin pipe to the engine (a Web Worker in the app, a scripted fake in protocol tests). */
export interface EngineTransport {
  send(command: string): void;
  onMessage(handler: (line: string) => void): void;
  onError(handler: (message: string) => void): void;
  terminate(): void;
}

export interface EngineInfo {
  name: string | null;
  author: string | null;
}

export interface AnalysisRequest {
  fen: string;
  depth: number;
  /** Number of best lines to report (1-5). Default 1. */
  multiPv?: number;
  movetimeMs?: number;
}

export interface AnalysisLine {
  multipv: number;
  depth: number;
  /** From White's point of view. */
  score: Score;
  /** UCI moves. */
  pv: string[];
}

export interface AnalysisSnapshot {
  fen: string;
  lines: AnalysisLine[];
  depth: number;
  nodes: number | null;
  nps: number | null;
  timeMs: number | null;
}

export interface AnalysisResult extends AnalysisSnapshot {
  bestMove: string | null;
  /** true: the search ran to the requested depth/time. false: it was cancelled. */
  completed: boolean;
  cancelled: boolean;
}

export interface AnalysisHandle {
  done: Promise<AnalysisResult>;
  cancel(): void;
}

export class EngineError extends Error {
  readonly kind: 'missing' | 'load-failed' | 'timeout' | 'crashed' | 'disposed';
  constructor(kind: EngineError['kind'], message: string) {
    super(message);
    this.name = 'EngineError';
    this.kind = kind;
  }
}

interface Waiter {
  test: (line: string) => boolean;
  resolve: (line: string) => void;
  reject: (e: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface Search {
  req: AnalysisRequest;
  onUpdate?: (s: AnalysisSnapshot) => void;
  lines: Array<AnalysisLine | undefined>;
  depth: number;
  nodes: number | null;
  nps: number | null;
  timeMs: number | null;
  cancelled: boolean;
  stopSent: boolean;
  resolve: (r: AnalysisResult) => void;
  reject: (e: Error) => void;
}

const LOG_LIMIT = 300;

/**
 * Talks UCI to an engine, one search at a time.
 * Starting a new analysis while one is running stops the old one first and
 * waits for its "bestmove" before starting the new one, so results never mix.
 */
export class UciEngine {
  info: EngineInfo = { name: null, author: null };
  private readonly transport: EngineTransport;
  private readonly initTimeoutMs: number;
  private readonly hashMb: number;
  private waiters: Waiter[] = [];
  private searching: Search | null = null;
  private queued: Search | null = null;
  private multiPv = 1;
  private dead: Error | null = null;
  private log: string[] = [];
  private failureHandler: ((e: Error) => void) | null = null;

  constructor(transport: EngineTransport, options: { initTimeoutMs?: number; hashMb?: number } = {}) {
    this.transport = transport;
    this.initTimeoutMs = options.initTimeoutMs ?? 45_000;
    this.hashMb = options.hashMb ?? 16;
  }

  setFailureHandler(handler: (e: Error) => void): void {
    this.failureHandler = handler;
  }

  getLog(): string[] {
    return [...this.log];
  }

  /** Handshake: "uci" -> "uciok", then options, then "isready" -> "readyok". */
  async init(): Promise<EngineInfo> {
    this.transport.onMessage((line) => this.handleLine(line));
    this.transport.onError((message) => this.fail(new EngineError('load-failed', message)));
    // Register each wait BEFORE sending, so an instant reply can never be missed.
    const uciok = this.waitFor(
      (l) => l === 'uciok',
      this.initTimeoutMs,
      'The engine did not answer. Its files may have failed to load (see the engine log).',
    );
    this.send('uci');
    // A WebAssembly engine may ignore commands that arrive while it is still loading.
    // Repeating "uci" is harmless in UCI, so keep asking until it answers.
    const retry = setInterval(() => {
      if (!this.dead) this.send('uci');
    }, 3000);
    try {
      await uciok;
    } finally {
      clearInterval(retry);
    }
    this.send(`setoption name Hash value ${this.hashMb}`);
    const ready = this.waitFor((l) => l === 'readyok', 20_000, 'The engine started but did not report "ready".');
    this.send('isready');
    await ready;
    return this.info;
  }

  analyze(req: AnalysisRequest, onUpdate?: (s: AnalysisSnapshot) => void): AnalysisHandle {
    if (this.dead) throw this.dead;
    let resolve!: (r: AnalysisResult) => void;
    let reject!: (e: Error) => void;
    const done = new Promise<AnalysisResult>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    const search: Search = {
      req,
      onUpdate,
      lines: [],
      depth: 0,
      nodes: null,
      nps: null,
      timeMs: null,
      cancelled: false,
      stopSent: false,
      resolve,
      reject,
    };
    if (this.searching) {
      if (this.queued) this.settleCancelled(this.queued);
      this.queued = search;
      this.requestStop(this.searching);
    } else {
      this.start(search);
    }
    return { done, cancel: () => this.cancel(search) };
  }

  dispose(): void {
    if (this.dead) return;
    this.dead = new EngineError('disposed', 'The engine was shut down.');
    this.transport.terminate();
    this.rejectWaiters(this.dead);
    if (this.searching) this.settleCancelled(this.searching);
    if (this.queued) this.settleCancelled(this.queued);
    this.searching = null;
    this.queued = null;
  }

  // ---- internals ----

  private send(cmd: string): void {
    this.pushLog(`> ${cmd}`);
    this.transport.send(cmd);
  }

  private pushLog(line: string): void {
    this.log.push(line);
    if (this.log.length > LOG_LIMIT) this.log.splice(0, this.log.length - LOG_LIMIT);
  }

  private waitFor(test: (line: string) => boolean, timeoutMs: number, timeoutMessage: string): Promise<string> {
    return new Promise((resolve, reject) => {
      if (this.dead) return reject(this.dead);
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w !== waiter);
        reject(new EngineError('timeout', timeoutMessage));
      }, timeoutMs);
      const waiter: Waiter = { test, resolve, reject, timer };
      this.waiters.push(waiter);
    });
  }

  private rejectWaiters(e: Error): void {
    const list = this.waiters;
    this.waiters = [];
    for (const w of list) {
      clearTimeout(w.timer);
      w.reject(e);
    }
  }

  private fail(e: Error): void {
    if (this.dead) return;
    this.dead = e;
    this.rejectWaiters(e);
    for (const s of [this.searching, this.queued]) s?.reject(e);
    this.searching = null;
    this.queued = null;
    this.failureHandler?.(e);
  }

  private handleLine(raw: string): void {
    const line = raw.trim();
    if (!line) return;
    this.pushLog(`< ${line}`);
    if (line.startsWith('id name ')) this.info.name = line.slice(8).trim();
    else if (line.startsWith('id author ')) this.info.author = line.slice(10).trim();

    for (const w of [...this.waiters]) {
      if (w.test(line)) {
        clearTimeout(w.timer);
        this.waiters = this.waiters.filter((x) => x !== w);
        w.resolve(line);
      }
    }
    if (line.startsWith('info ')) this.onInfo(line);
    else if (line.startsWith('bestmove')) this.onBestMove(line);
  }

  private snapshot(s: Search): AnalysisSnapshot {
    const lines = s.lines.filter((l): l is AnalysisLine => l !== undefined).sort((a, b) => a.multipv - b.multipv);
    return { fen: s.req.fen, lines, depth: s.depth, nodes: s.nodes, nps: s.nps, timeMs: s.timeMs };
  }

  private onInfo(line: string): void {
    const s = this.searching;
    if (!s || s.cancelled) return;
    const info = parseInfoLine(line);
    if (!info || info.score.bound !== 'exact') return;
    s.lines[info.multipv - 1] = {
      multipv: info.multipv,
      depth: info.depth,
      score: toWhitePov(info.score, sideToMove(s.req.fen)),
      pv: info.pv,
    };
    s.depth = Math.max(s.depth, info.depth);
    if (info.nodes !== null) s.nodes = info.nodes;
    if (info.nps !== null) s.nps = info.nps;
    if (info.timeMs !== null) s.timeMs = info.timeMs;
    s.onUpdate?.(this.snapshot(s));
  }

  private onBestMove(line: string): void {
    const s = this.searching;
    if (!s) return;
    this.searching = null;
    const parsed = parseBestMove(line);
    s.resolve({
      ...this.snapshot(s),
      bestMove: parsed?.move ?? null,
      completed: !s.cancelled,
      cancelled: s.cancelled,
    });
    if (this.queued) {
      const next = this.queued;
      this.queued = null;
      this.start(next);
    }
  }

  private start(s: Search): void {
    this.searching = s;
    const mpv = Math.max(1, Math.min(5, Math.floor(s.req.multiPv ?? 1)));
    if (mpv !== this.multiPv) {
      this.send(`setoption name MultiPV value ${mpv}`);
      this.multiPv = mpv;
    }
    this.send(`position fen ${s.req.fen}`);
    this.send(s.req.movetimeMs ? `go depth ${s.req.depth} movetime ${s.req.movetimeMs}` : `go depth ${s.req.depth}`);
  }

  private requestStop(s: Search): void {
    s.cancelled = true;
    if (!s.stopSent) {
      s.stopSent = true;
      this.send('stop');
    }
  }

  private settleCancelled(s: Search): void {
    s.resolve({ ...this.snapshot(s), bestMove: null, completed: false, cancelled: true });
  }

  private cancel(s: Search): void {
    if (s === this.searching) this.requestStop(s);
    else if (s === this.queued) {
      this.queued = null;
      this.settleCancelled(s);
    }
  }
}
