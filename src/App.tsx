import { useState } from 'react';
import type { ImportedGame } from './domain/types';
import type { CoachSettingsStore } from './coach/settings';
import type { SpeechController } from './coach/speech';
import type { AnalysisCache } from './engine/cache';
import type { EngineController } from './engine/controller';
import type { RulesEngine } from './rules/types';
import type { ChessComClient } from './services/chesscom/client';
import { validateGame } from './services/pgn/validateGame';
import type { MoveValidator } from './services/pgn/validator';
import { ChessComPanel } from './ui/ChessComPanel';
import { GameDetail } from './ui/GameDetail';
import { PgnPanel } from './ui/PgnPanel';

export interface AppServices {
  client: ChessComClient;
  validator: MoveValidator;
  rules: RulesEngine;
  engine: EngineController;
  speech: SpeechController;
  coachStore: CoachSettingsStore;
  cache: AnalysisCache;
}

type Tab = 'chesscom' | 'pgn';

interface Selection {
  game: ImportedGame;
  /** The Chess.com username the game was loaded for (null for pasted PGN). */
  username: string | null;
}

export default function App({ services }: { services: AppServices }) {
  const [tab, setTab] = useState<Tab>('chesscom');
  const [selection, setSelection] = useState<Selection | null>(null);

  const select = (game: ImportedGame, username: string | null) => {
    setSelection({ game: validateGame(game, services.validator), username });
  };

  const tabClass = (t: Tab) =>
    `rounded-md px-4 py-2 text-sm font-medium transition-colors ${
      tab === t ? 'bg-emerald-600 text-white' : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
    }`;

  return (
    <div className="mx-auto min-h-screen max-w-[1600px] px-2.5 py-5 sm:px-4 sm:py-6">
      <header className="mb-6 flex flex-wrap items-baseline justify-between gap-2 border-b border-zinc-800 pb-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-50">Kingside Review</h1>
          <p className="text-sm text-zinc-400">Personal chess game review · board, engine &amp; coach</p>
        </div>
        <p className="max-w-md text-xs text-zinc-500">
          An independent personal project. Not affiliated with or endorsed by Chess.com.
        </p>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] wide:grid-cols-[22rem_minmax(0,1fr)]">
        <section aria-label="Import games">
          <div className="mb-4 flex gap-2" role="tablist">
            <button role="tab" aria-selected={tab === 'chesscom'} className={tabClass('chesscom')} onClick={() => setTab('chesscom')}>
              Chess.com
            </button>
            <button role="tab" aria-selected={tab === 'pgn'} className={tabClass('pgn')} onClick={() => setTab('pgn')}>
              Paste or open PGN
            </button>
          </div>
          <div className={tab === 'chesscom' ? '' : 'hidden'}>
            <ChessComPanel client={services.client} selectedId={selection?.game.id ?? null} onSelect={select} />
          </div>
          <div className={tab === 'pgn' ? '' : 'hidden'}>
            <PgnPanel validator={services.validator} selectedId={selection?.game.id ?? null} onSelect={(g) => select(g, null)} />
          </div>
        </section>

        <section aria-label="Selected game" className="min-w-0">
          <GameDetail game={selection?.game ?? null} username={selection?.username ?? null} rules={services.rules} engine={services.engine} speech={services.speech} coachStore={services.coachStore} cache={services.cache} />
        </section>
      </div>

      <footer className="mt-10 border-t border-zinc-800 pt-4 text-xs text-zinc-500">
        Your Chess.com username is sent only to Chess.com&apos;s public data service, straight from your browser. Nothing is stored, and no
        password is ever requested.
      </footer>
    </div>
  );
}
