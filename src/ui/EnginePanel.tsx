import { useState } from 'react';
import type { EngineController, EngineState, SelfTestItem } from '../engine/controller';

export interface EngineSettings {
  depth: number;
  lines: number;
  auto: boolean;
  arrow: boolean;
}

export const DEPTH_CHOICES = [10, 14, 18, 22];

interface Props {
  controller: EngineController;
  state: EngineState;
  settings: EngineSettings;
  onSettings: (s: EngineSettings) => void;
  running: boolean;
  onAnalyzeNow: () => void;
  onStop: () => void;
  terminal: boolean;
}

export function EnginePanel({ controller, state, settings, onSettings, running, onAnalyzeNow, onStop, terminal }: Props) {
  const [testing, setTesting] = useState(false);
  const [results, setResults] = useState<SelfTestItem[] | null>(null);
  const [log, setLog] = useState<string[] | null>(null);

  const runTest = async () => {
    setTesting(true);
    setResults(null);
    try {
      setResults(await controller.selfTest());
    } finally {
      setTesting(false);
    }
  };

  if (state.status === 'idle') {
    return (
      <div className="rounded-md border border-zinc-800 bg-zinc-900 p-3" data-testid="engine-panel">
        <p className="mb-2 text-sm text-zinc-300">The Stockfish chess engine runs inside your browser, on your own computer. Nothing is uploaded.</p>
        <button onClick={() => void controller.start()} className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500" data-testid="engine-start">
          Start engine
        </button>
      </div>
    );
  }
  if (state.status === 'loading') {
    return (
      <div role="status" className="rounded-md border border-zinc-800 bg-zinc-900 p-3 text-sm text-zinc-300" data-testid="engine-panel">
        Loading Stockfish… the first start can take a few seconds.
      </div>
    );
  }
  if (state.status === 'error') {
    return (
      <div className="space-y-2 rounded-md border border-red-500/30 bg-red-500/10 p-3" data-testid="engine-panel">
        <p role="alert" className="text-sm text-red-300" data-testid="engine-error">{state.error}</p>
        <div className="flex gap-2">
          <button onClick={() => void controller.start()} className="rounded-md border border-zinc-600 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800">
            Try again
          </button>
          <button onClick={() => setLog(controller.getLog())} className="rounded-md border border-zinc-600 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800">
            Show engine log
          </button>
        </div>
        {log && <pre className="max-h-40 overflow-auto rounded bg-zinc-950 p-2 text-[11px] text-zinc-400">{log.length ? log.join('\n') : '(empty)'}</pre>}
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-md border border-zinc-800 bg-zinc-900 p-3" data-testid="engine-panel">
      <p className="text-xs text-zinc-500">
        Engine running: <span className="text-zinc-300" data-testid="engine-name">{state.info?.name ?? 'unknown engine'}</span>
      </p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <label className="flex items-center gap-2 text-zinc-300">
          Depth
          <select value={settings.depth} onChange={(e) => onSettings({ ...settings, depth: Number(e.target.value) })} className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-zinc-100" data-testid="depth-select">
            {DEPTH_CHOICES.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-zinc-300">
          Lines
          <select value={settings.lines} onChange={(e) => onSettings({ ...settings, lines: Number(e.target.value) })} className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-zinc-100" data-testid="lines-select">
            {[1, 2, 3].map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-zinc-300">
          <input type="checkbox" checked={settings.auto} onChange={(e) => onSettings({ ...settings, auto: e.target.checked })} data-testid="auto-toggle" />
          Analyze automatically
        </label>
        <label className="flex items-center gap-2 text-zinc-300">
          <input type="checkbox" checked={settings.arrow} onChange={(e) => onSettings({ ...settings, arrow: e.target.checked })} data-testid="arrow-toggle" />
          Show best-move arrow
        </label>
      </div>
      <p className="text-[11px] text-zinc-600">Higher depth is stronger but slower. Depth 14 is a good balance; 18+ can take several seconds per position.</p>
      <div className="flex flex-wrap gap-2">
        {running ? (
          <button onClick={onStop} className="rounded-md border border-zinc-600 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800" data-testid="engine-stop">Stop</button>
        ) : (
          !settings.auto && (
            <button onClick={onAnalyzeNow} disabled={terminal} className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50" data-testid="engine-analyze">
              Analyze this position
            </button>
          )
        )}
        <button onClick={() => void runTest()} disabled={testing || running} className="ml-auto rounded-md border border-zinc-700 px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800 disabled:opacity-50" data-testid="engine-selftest">
          {testing ? 'Testing…' : 'Run engine self-test'}
        </button>
        <button onClick={() => setLog(controller.getLog())} className="rounded-md border border-zinc-700 px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800">Show engine log</button>
      </div>
      {results && (
        <ul className="space-y-1.5 text-xs" data-testid="selftest-results">
          {results.map((r) => (
            <li key={r.name} className={r.ok ? 'text-emerald-300' : 'text-red-300'}>
              <span className="font-semibold">{r.ok ? 'PASS' : 'FAIL'}</span> · {r.name}
              <span className="block text-zinc-500">{r.detail}</span>
            </li>
          ))}
        </ul>
      )}
      {log && <pre className="max-h-40 overflow-auto rounded bg-zinc-950 p-2 text-[11px] text-zinc-400" data-testid="engine-log">{log.length ? log.join('\n') : '(empty)'}</pre>}
    </div>
  );
}
