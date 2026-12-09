import { useState } from 'react';
import type { ImportedGame } from '../domain/types';
import { importPgnText } from '../services/pgn';
import { validateGame } from '../services/pgn/validateGame';
import type { MoveValidator } from '../services/pgn/validator';
import { GameList } from './GameList';

const MAX_FILE_BYTES = 20 * 1024 * 1024;
/** Files with more games than this are checked lazily (when a game is opened) to keep the page responsive. */
const EAGER_VALIDATION_LIMIT = 50;

interface Props {
  validator: MoveValidator;
  selectedId: string | null;
  onSelect: (game: ImportedGame) => void;
}

export function PgnPanel({ validator, selectedId, onSelect }: Props) {
  const [text, setText] = useState('');
  const [games, setGames] = useState<ImportedGame[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const read = () => {
    const result = importPgnText(text);
    if (result.error) {
      setError(result.error);
      setGames(null);
      return;
    }
    setError(null);
    setGames(
      result.games.length <= EAGER_VALIDATION_LIMIT ? result.games.map((g) => validateGame(g, validator)) : result.games,
    );
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      setError('That file is larger than 20 MB, which is too big to open here.');
      return;
    }
    try {
      setText(await file.text());
      setError(null);
      setGames(null);
    } catch {
      setError('That file could not be read.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-4">
        <label htmlFor="pgn-text" className="mb-1 block text-sm font-medium text-zinc-200">
          PGN text
        </label>
        <p className="mb-3 text-xs text-zinc-500">Paste one game or many, or open a .pgn file. This works without any Chess.com account.</p>
        <textarea
          id="pgn-text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={8}
          spellCheck={false}
          placeholder={'[Event "…"]\n[White "…"]\n[Black "…"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 …'}
          className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
        />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            onClick={read}
            disabled={text.trim() === ''}
            className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Read games
          </button>
          <label className="cursor-pointer rounded-md border border-zinc-700 px-3 py-2 text-sm text-zinc-300 hover:bg-zinc-800">
            Open .pgn file…
            <input
              type="file"
              accept=".pgn,.txt,text/plain"
              className="sr-only"
              onChange={(e) => {
                void onFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
          <button
            onClick={() => {
              setText('');
              setGames(null);
              setError(null);
            }}
            disabled={text === '' && !games && !error}
            className="rounded-md border border-zinc-700 px-3 py-2 text-sm text-zinc-300 hover:bg-zinc-800 disabled:opacity-50"
          >
            Clear
          </button>
        </div>
        {error && (
          <p role="alert" className="mt-3 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
            {error}
          </p>
        )}
      </div>

      {games && (
        <div>
          <h3 className="mb-2 text-sm font-medium text-zinc-300">
            {games.length} {games.length === 1 ? 'game' : 'games'} found
          </h3>
          <GameList games={games} username={null} selectedId={selectedId} onSelect={onSelect} />
        </div>
      )}
    </div>
  );
}
