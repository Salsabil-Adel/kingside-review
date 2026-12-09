import { formatSanLine } from '../board/fen';
import { describeScore, formatScore } from '../engine/score';
import type { AnalysisSnapshot } from '../engine/UciEngine';
import type { PositionStatus, RulesEngine } from '../rules/types';

export interface AnalysisView {
  fen: string;
  snapshot: AnalysisSnapshot | null;
  running: boolean;
  /** Search reached the requested depth. */
  complete: boolean;
  error: string | null;
  targetDepth: number;
}

function formatNodes(n: number | null): string {
  if (n === null) return '';
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M nodes`;
  if (n >= 1e3) return `${Math.round(n / 1e3)}k nodes`;
  return `${n} nodes`;
}

export function terminalText(status: PositionStatus): string | null {
  if (status.checkmate) return `Checkmate — ${status.turn === 'w' ? 'Black' : 'White'} wins`;
  if (status.stalemate) return 'Stalemate — the game is a draw';
  if (status.draw) return 'Draw (insufficient material or the 50-move rule)';
  return null;
}

interface Props {
  fen: string;
  status: PositionStatus;
  view: AnalysisView | null;
  engineReady: boolean;
  rules: RulesEngine;
}

export function EvalDisplay({ fen, status, view, engineReady, rules }: Props) {
  const terminal = terminalText(status);
  if (terminal) {
    return (
      <div className="rounded-md border border-zinc-800 bg-zinc-950 p-3" data-testid="eval-display">
        <p className="text-lg font-semibold text-zinc-50" data-testid="eval-terminal">{terminal}</p>
        <p className="text-xs text-zinc-500">The game is over in this position, so there is nothing for the engine to search.</p>
      </div>
    );
  }
  if (!engineReady) {
    return (
      <div className="rounded-md border border-zinc-800 bg-zinc-950 p-3 text-sm text-zinc-400" data-testid="eval-display">
        Start the engine below to see an evaluation of this position.
      </div>
    );
  }
  const current = view && view.fen === fen ? view : null;
  const snap = current?.snapshot ?? null;
  const top = snap?.lines[0] ?? null;
  if (current?.error) {
    return (
      <div role="alert" className="rounded-md border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300" data-testid="eval-display">
        The analysis failed: {current.error}
      </div>
    );
  }
  if (!top) {
    return (
      <div className="rounded-md border border-zinc-800 bg-zinc-950 p-3 text-sm text-zinc-400" data-testid="eval-display">
        {current?.running ? 'Thinking…' : 'No analysis for this position yet.'}
      </div>
    );
  }
  const bestSan = rules.uciLineToSan(fen, top.pv.slice(0, 1))[0] ?? null;
  const progress = current?.running ? `Analyzing… depth ${snap?.depth}/${current.targetDepth}` : current?.complete ? `Depth ${snap?.depth} · finished` : `Stopped at depth ${snap?.depth}`;
  const meta = [progress, formatNodes(snap?.nodes ?? null), snap?.timeMs != null ? `${(snap.timeMs / 1000).toFixed(1)} s` : ''].filter(Boolean).join(' · ');
  return (
    <div className="rounded-md border border-zinc-800 bg-zinc-950 p-3" data-testid="eval-display">
      <div className="flex items-baseline gap-3">
        <span className="text-3xl font-semibold tabular-nums text-zinc-50" data-testid="eval-number">{formatScore(top.score)}</span>
        <span className="text-sm text-zinc-300" data-testid="eval-words">{describeScore(top.score)}</span>
      </div>
      <p className="text-xs text-zinc-500" data-testid="eval-meta">{meta}</p>
      <p className="mt-1 text-[11px] text-zinc-600">Positive numbers favour White, negative favour Black (in pawns). “#3” means checkmate in 3.</p>
      {bestSan && (
        <p className="mt-2 text-sm text-zinc-300">
          Engine's top move: <span className="font-mono font-semibold text-emerald-300" data-testid="eval-best">{bestSan}</span>
        </p>
      )}
      <ol className="mt-2 space-y-1" data-testid="eval-lines">
        {snap!.lines.map((l) => {
          const sans = rules.uciLineToSan(fen, l.pv.slice(0, 10));
          return (
            <li key={l.multipv} className="flex gap-2 text-xs">
              <span className="w-14 shrink-0 font-mono font-semibold text-zinc-200">{formatScore(l.score)}</span>
              <span className="min-w-0 break-words font-mono text-zinc-400">{formatSanLine(fen, sans)}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
