import { useEffect, useRef, useState } from 'react';
import { formatPlayedAt, formatResult } from '../domain/format';
import type { ImportedGame } from '../domain/types';
import type { CoachSettingsStore } from '../coach/settings';
import type { SpeechController } from '../coach/speech';
import type { AnalysisCache } from '../engine/cache';
import type { EngineController } from '../engine/controller';
import type { RulesEngine } from '../rules/types';
import { ReplayPanel } from './ReplayPanel';

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-zinc-500">{label}</dt>
      <dd className="text-sm text-zinc-200">{value}</dd>
    </div>
  );
}

interface DetailProps {
  game: ImportedGame | null;
  username: string | null;
  rules: RulesEngine;
  engine: EngineController;
  speech: SpeechController;
  coachStore: CoachSettingsStore;
  cache: AnalysisCache;
}

export function GameDetail({ game, username, rules, engine, speech, coachStore, cache }: DetailProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');

  useEffect(() => {
    setCopyState('idle');
    if (game && typeof window !== 'undefined' && window.matchMedia?.('(max-width: 1023px)').matches) {
      ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [game?.id]);

  if (!game) {
    return (
      <div className="rounded-lg border border-dashed border-zinc-800 p-8 text-center text-sm text-zinc-500" data-testid="empty-detail">
        Select a game to see its details and move list.
      </div>
    );
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(game.pgn);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  };

  const v = game.validation;
  return (
    <div ref={ref} className="space-y-4 rounded-lg border border-zinc-800 bg-zinc-900 p-2.5 sm:p-4" data-testid="game-detail">
      <div>
        <h2 className="text-lg font-semibold text-zinc-50">
          {game.white.username}
          {game.white.rating ? ` (${game.white.rating})` : ''} <span className="font-normal text-zinc-500">vs</span> {game.black.username}
          {game.black.rating ? ` (${game.black.rating})` : ''}
        </h2>
        {username && <p className="text-xs text-zinc-500">Games are shown for {username}.</p>}
      </div>

      <ReplayPanel key={game.id} game={game} username={username} rules={rules} engine={engine} speech={speech} coachStore={coachStore} cache={cache} />

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
        <Fact label="Result" value={`${formatResult(game.result)}${game.termination ? ` · ${game.termination}` : ''}`} />
        <Fact label="Date" value={formatPlayedAt(game.playedAt)} />
        <Fact label="Time control" value={`${game.timeControl.label}${game.timeControl.category !== 'unknown' ? ` (${game.timeControl.category})` : ''}`} />
        <Fact label="Opening" value={game.opening.name ? `${game.opening.name}${game.opening.eco ? ` · ${game.opening.eco}` : ''}` : game.opening.eco ?? 'Not available'} />
        <Fact label="Status" value={game.status === 'finished' ? 'Finished' : 'Unfinished'} />
        <Fact label="Moves" value={String(Math.ceil(game.moves.length / 2))} />
      </dl>

      {!game.supported && (
        <p role="note" className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
          {game.unsupportedReason ?? 'This kind of game is not supported.'} The moves are shown as recorded but have not been checked.
        </p>
      )}
      {game.supported && v.state === 'valid' && (
        <p role="status" className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-300">
          All {game.moves.length} half-moves were checked against the rules of chess and are legal.
        </p>
      )}
      {game.supported && v.state === 'invalid' && (
        <p role="alert" className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
          This game could not be fully read: {v.message}
        </p>
      )}
      {game.warnings.length > 0 && (
        <ul className="space-y-1 text-xs text-amber-300" aria-label="Warnings">
          {game.warnings.map((w) => (
            <li key={w}>⚠ {w}</li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {game.sourceUrl && (
          <a href={game.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-sm text-emerald-400 hover:underline">
            Open the original game ↗
          </a>
        )}
        <button onClick={() => void copy()} disabled={game.pgn === ''} className="ml-auto rounded-md border border-zinc-700 px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800 disabled:opacity-50">
          {copyState === 'copied' ? 'Copied!' : copyState === 'failed' ? 'Copy failed' : 'Copy PGN'}
        </button>
      </div>
      {game.pgn !== '' && (
        <details className="text-xs text-zinc-400">
          <summary className="cursor-pointer select-none">Show PGN</summary>
          <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap rounded-md bg-zinc-950 p-3 font-mono text-[11px] text-zinc-300">{game.pgn}</pre>
        </details>
      )}
      <p className="text-xs text-zinc-600">Engine evaluation of single positions is available above. Whole-game review, move ratings and the dashboard arrive in later phases.</p>
    </div>
  );
}
