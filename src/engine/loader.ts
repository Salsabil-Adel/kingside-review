import { EngineError, UciEngine, type EngineTransport } from './UciEngine';
import { WorkerTransport } from './workerTransport';

/** Written by scripts/setup-engine.mjs: says which Stockfish build was copied to public/engine. */
export interface EngineManifest {
  script: string | null;
  wasm: string | null;
  flavor: string | null;
  version: string | null;
  reason?: string;
}

export interface LoaderOptions {
  /** Folder the engine files are served from. Default: BASE_URL + "engine/". */
  baseUrl?: string;
  fetchFn?: typeof fetch;
  transportFactory?: (scriptUrl: string) => EngineTransport;
  /** How long to wait for the engine's first answer. Default 45 s (the engine file is several MB). */
  initTimeoutMs?: number;
}

export function defaultEngineBase(): string {
  const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
  return `${base.endsWith('/') ? base : base + '/'}engine/`;
}

const MISSING_HELP =
  'The Stockfish engine files were not found. Close the app, double-click start.bat again (it installs them), and make sure you were online the first time.';

export async function loadManifest(options: LoaderOptions = {}): Promise<EngineManifest> {
  const base = options.baseUrl ?? defaultEngineBase();
  const fetchFn = options.fetchFn ?? ((i: RequestInfo | URL, init?: RequestInit) => globalThis.fetch(i, init));
  let res: Response;
  try {
    res = await fetchFn(`${base}manifest.json`, { cache: 'no-store' });
  } catch {
    throw new EngineError('missing', MISSING_HELP);
  }
  if (!res.ok) throw new EngineError('missing', MISSING_HELP);
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new EngineError('missing', MISSING_HELP); // the dev server answered with a web page instead of the file
  }
  const m = json as Partial<EngineManifest> | null;
  if (!m || typeof m !== 'object' || typeof m.script !== 'string' || m.script === '') {
    throw new EngineError('missing', m?.reason ? `${MISSING_HELP} (${m.reason})` : MISSING_HELP);
  }
  return { script: m.script, wasm: m.wasm ?? null, flavor: m.flavor ?? null, version: m.version ?? null };
}

/** Starts the real Stockfish in a Web Worker and completes the UCI handshake. */
export async function createStockfishEngine(options: LoaderOptions = {}): Promise<UciEngine> {
  const base = options.baseUrl ?? defaultEngineBase();
  const manifest = await loadManifest({ ...options, baseUrl: base });
  const make = options.transportFactory ?? ((url: string) => new WorkerTransport(url));
  let transport: EngineTransport;
  try {
    transport = make(`${base}${manifest.script}`);
  } catch (e) {
    throw new EngineError('load-failed', `The browser could not start the engine worker: ${(e as Error).message}`);
  }
  const engine = new UciEngine(transport, { initTimeoutMs: options.initTimeoutMs });
  try {
    await engine.init();
  } catch (e) {
    engine.dispose();
    throw e;
  }
  return engine;
}
