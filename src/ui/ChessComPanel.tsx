import { useRef, useState } from 'react';
import { monthName } from '../domain/format';
import type { ImportedGame } from '../domain/types';
import type { ChessComClient } from '../services/chesscom/client';
import { ChessComSource, type GamePeriod } from '../services/chesscom/gameSource';
import type { ChessComProfile } from '../services/chesscom/types';
import { messageFromError } from './errors';
import { GameList } from './GameList';
import { ProfileCard } from './ProfileCard';

interface Session {
  profile: ChessComProfile;
  source: ChessComSource;
  periods: GamePeriod[];
}

interface Props {
  client: ChessComClient;
  selectedId: string | null;
  onSelect: (game: ImportedGame, username: string) => void;
}

export function ChessComPanel({ client, selectedId, onSelect }: Props) {
  const [input, setInput] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [games, setGames] = useState<ImportedGame[] | null>(null);
  const [loadingGames, setLoadingGames] = useState(false);
  const [gamesError, setGamesError] = useState<string | null>(null);
  const connectRef = useRef(0);
  const gamesRef = useRef(0);

  const loadPeriod = async (source: ChessComSource, period: GamePeriod, force = false) => {
    const id = ++gamesRef.current;
    setActiveId(period.id);
    setLoadingGames(true);
    setGamesError(null);
    setGames(null);
    try {
      const loaded = await source.loadGames(period, { force });
      if (gamesRef.current !== id) return;
      setGames(loaded);
    } catch (err) {
      if (gamesRef.current !== id) return;
      setGamesError(messageFromError(err));
    } finally {
      if (gamesRef.current === id) setLoadingGames(false);
    }
  };

  const connect = async () => {
    const id = ++connectRef.current;
    gamesRef.current++; // cancel any games request still in flight
    setConnecting(true);
    setError(null);
    setSession(null);
    setGames(null);
    setActiveId(null);
    setGamesError(null);
    setLoadingGames(false);
    try {
      const profile = await client.getProfile(input);
      if (connectRef.current !== id) return;
      const source = new ChessComSource(profile.username, client);
      const periods = await source.listPeriods();
      if (connectRef.current !== id) return;
      setSession({ profile, source, periods });
      if (periods.length > 0) await loadPeriod(source, periods[0]);
    } catch (err) {
      if (connectRef.current !== id) return;
      setError(messageFromError(err));
    } finally {
      if (connectRef.current === id) setConnecting(false);
    }
  };

  const disconnect = () => {
    connectRef.current++;
    gamesRef.current++;
    setSession(null);
    setGames(null);
    setActiveId(null);
    setError(null);
    setGamesError(null);
    setLoadingGames(false);
    setConnecting(false);
  };

  const years = session ? [...new Set(session.periods.map((p) => p.year))] : [];
  const activePeriod = session?.periods.find((p) => p.id === activeId) ?? null;
  const activeYear = activePeriod?.year ?? years[0];
  const monthsOfYear = session ? session.periods.filter((p) => p.year === activeYear) : [];

  return (
    <div className="space-y-4">
      {!session && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!connecting) void connect();
          }}
          className="rounded-lg border border-zinc-800 bg-zinc-900 p-4"
        >
          <label htmlFor="chesscom-username" className="mb-1 block text-sm font-medium text-zinc-200">
            Your Chess.com username
          </label>
          <p className="mb-3 text-xs text-zinc-500">
            Only public games are available. This never asks for a password and cannot change anything on your account.
          </p>
          <div className="flex gap-2">
            <input
              id="chesscom-username"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="your_chesscom_username"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              className="min-w-0 flex-1 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={connecting}
              className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:cursor-wait disabled:opacity-60"
            >
              {connecting ? 'Connecting…' : 'Connect'}
            </button>
          </div>
          {error && (
            <p role="alert" className="mt-3 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
              {error}
            </p>
          )}
        </form>
      )}

      {session && (
        <>
          <ProfileCard profile={session.profile} onDisconnect={disconnect} />

          {session.periods.length === 0 ? (
            <p className="rounded-md border border-zinc-800 bg-zinc-900 px-4 py-3 text-sm text-zinc-400">
              This account has no public games on Chess.com yet.
            </p>
          ) : (
            <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-4">
              <div className="mb-3 flex flex-wrap items-center gap-3">
                <label htmlFor="year-select" className="text-sm font-medium text-zinc-200">
                  Year
                </label>
                <select
                  id="year-select"
                  value={activeYear}
                  onChange={(e) => {
                    const first = session.periods.find((p) => p.year === Number(e.target.value));
                    if (first) void loadPeriod(session.source, first);
                  }}
                  className="rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-sm text-zinc-100"
                >
                  {years.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => activePeriod && void loadPeriod(session.source, activePeriod, true)}
                  disabled={!activePeriod || loadingGames}
                  className="ml-auto rounded-md border border-zinc-700 px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800 disabled:opacity-50"
                >
                  Reload this month
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Month">
                {monthsOfYear.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => void loadPeriod(session.source, p)}
                    aria-pressed={p.id === activeId}
                    disabled={loadingGames && p.id !== activeId}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                      p.id === activeId ? 'bg-emerald-600 text-white' : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                    } disabled:opacity-50`}
                  >
                    {monthName(p.month).slice(0, 3)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {loadingGames && (
            <p role="status" className="text-sm text-zinc-400">
              Loading games{activePeriod ? ` for ${activePeriod.label}` : ''}…
            </p>
          )}
          {gamesError && (
            <p role="alert" className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
              {gamesError}
            </p>
          )}
          {games && games.length === 0 && (
            <p className="rounded-md border border-zinc-800 bg-zinc-900 px-4 py-3 text-sm text-zinc-400">No games in this month.</p>
          )}
          {games && games.length > 0 && (
            <div>
              <h3 className="mb-2 text-sm font-medium text-zinc-300">
                {activePeriod?.label} · {games.length} {games.length === 1 ? 'game' : 'games'}
              </h3>
              <GameList games={games} username={session.profile.username} selectedId={selectedId} onSelect={(g) => onSelect(g, session.profile.username)} />
            </div>
          )}
        </>
      )}
    </div>
  );
}
