import { EngineError, type AnalysisHandle, type AnalysisRequest, type AnalysisResult, type AnalysisSnapshot, type EngineInfo, type UciEngine } from './UciEngine';
import { formatScore } from './score';

export type EngineStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface EngineState {
  status: EngineStatus;
  info: EngineInfo | null;
  error: string | null;
  /** True while the self-test has exclusive use of the engine; normal analysis pauses. */
  testing: boolean;
}

export interface SelfTestItem {
  name: string;
  ok: boolean;
  /** What the engine actually answered. */
  detail: string;
}

/**
 * Owns the single engine instance for the whole app: starts it on demand,
 * reports status to the UI, and hands out analyses.
 */
export class EngineController {
  private state: EngineState = { status: 'idle', info: null, error: null, testing: false };
  private engine: UciEngine | null = null;
  private starting: Promise<void> | null = null;
  private readonly listeners = new Set<() => void>();
  private readonly factory: () => Promise<UciEngine>;

  constructor(factory: () => Promise<UciEngine>) {
    this.factory = factory;
  }

  getState = (): EngineState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private set(next: EngineState): void {
    this.state = next;
    for (const l of [...this.listeners]) l();
  }

  start(): Promise<void> {
    if (this.state.status === 'ready') return Promise.resolve();
    if (this.starting) return this.starting;
    this.set({ status: 'loading', info: null, error: null, testing: false });
    this.starting = (async () => {
      try {
        const engine = await this.factory();
        engine.setFailureHandler((e) => {
          this.engine = null;
          this.set({ status: 'error', info: null, error: messageOf(e), testing: false });
        });
        this.engine = engine;
        this.set({ status: 'ready', info: { ...engine.info }, error: null, testing: false });
      } catch (e) {
        this.engine = null;
        this.set({ status: 'error', info: null, error: messageOf(e), testing: false });
      } finally {
        this.starting = null;
      }
    })();
    return this.starting;
  }

  /** Returns null when the engine is not ready. */
  analyze(req: AnalysisRequest, onUpdate?: (s: AnalysisSnapshot) => void): AnalysisHandle | null {
    if (this.state.status !== 'ready' || !this.engine || this.state.testing) return null;
    try {
      return this.engine.analyze(req, onUpdate);
    } catch (e) {
      this.set({ status: 'error', info: null, error: messageOf(e), testing: false });
      return null;
    }
  }

  getLog(): string[] {
    return this.engine?.getLog() ?? [];
  }

  /**
   * Real searches on positions whose correct answer is known from chess itself.
   * Nothing here is simulated: every line reports what the engine really answered.
   */
  /**
   * Gives a job exclusive use of the engine: normal analysis pauses (and cancels its search) while it runs.
   * `analyze` runs a search and resolves when it ends.
   */
  async runExclusive<T>(
    job: (analyze: (req: AnalysisRequest) => Promise<AnalysisResult>) => Promise<T>,
  ): Promise<{ ok: true; value: T } | { ok: false; reason: 'not-ready' | 'busy' }> {
    if (this.state.status !== 'ready' || !this.engine) return { ok: false, reason: 'not-ready' };
    if (this.state.testing) return { ok: false, reason: 'busy' };
    const engine = this.engine;
    this.set({ ...this.state, testing: true });
    try {
      return { ok: true, value: await job((req) => engine.analyze(req).done) };
    } finally {
      if (this.state.status === 'ready') this.set({ ...this.state, testing: false });
    }
  }

  async selfTest(): Promise<SelfTestItem[]> {
    const r = await this.runExclusive(() => this.runSelfTest());
    if (!r.ok) {
      return r.reason === 'busy'
        ? [{ name: 'Self-test', ok: false, detail: 'A self-test is already running.' }]
        : [{ name: 'Engine is running', ok: false, detail: 'Start the engine first.' }];
    }
    return r.value;
  }

  private async runSelfTest(): Promise<SelfTestItem[]> {
    const items: SelfTestItem[] = [];
    const name = this.state.info?.name;
    items.push({ name: 'Engine answered the UCI handshake', ok: Boolean(name), detail: name ? `It identifies itself as "${name}".` : 'It did not identify itself.' });

    const run = async (label: string, req: AnalysisRequest, check: (r: Awaited<AnalysisHandle['done']>) => { ok: boolean; expected: string }) => {
      try {
        // Called directly on the engine: analyze() on the controller is closed while testing.
        const handle = this.engine?.analyze(req);
        if (!handle) throw new Error('engine not available');
        const r = await handle.done;
        if (r.cancelled) {
          items.push({ name: label, ok: false, detail: 'Interrupted before it finished. Run the self-test again.' });
          return;
        }
        const top = r.lines[0];
        const got = `best move ${r.bestMove ?? 'none'}, score ${top ? formatScore(top.score) : 'none'} at depth ${r.depth}`;
        const c = check(r);
        items.push({ name: label, ok: c.ok, detail: `Expected ${c.expected}. Engine said: ${got}.` });
      } catch (e) {
        items.push({ name: label, ok: false, detail: `Failed: ${messageOf(e)}` });
      }
    };

    await run(
      'Finds mate in 1 for White',
      { fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', depth: 8 },
      (r) => ({ ok: r.bestMove === 'a1a8' && r.lines[0]?.score.kind === 'mate' && r.lines[0].score.value === 1, expected: 'a1a8 and mate +1 (shown as #1)' }),
    );
    await run(
      "Reports Black's mate as negative (White's point of view)",
      { fen: 'r5k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1', depth: 8 },
      (r) => ({ ok: r.bestMove === 'a8a1' && r.lines[0]?.score.kind === 'mate' && r.lines[0].score.value === -1, expected: 'a8a1 and mate -1 (shown as -#1)' }),
    );
    await run(
      'Start position is judged roughly equal',
      { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', depth: 10 },
      (r) => {
        const s = r.lines[0]?.score;
        return { ok: Boolean(s && s.kind === 'cp' && Math.abs(s.value) < 120 && r.bestMove), expected: 'a score within ±1.20 and a best move' };
      },
    );
    return items;
  }

  dispose(): void {
    this.engine?.dispose();
    this.engine = null;
    this.set({ status: 'idle', info: null, error: null, testing: false });
  }
}

function messageOf(e: unknown): string {
  if (e instanceof EngineError) return e.message;
  if (e instanceof Error) return e.message;
  return 'The engine failed for an unknown reason.';
}
