import { formatPlayedAt, formatResult, userOutcome, userSide } from '../domain/format';
import type { ImportedGame } from '../domain/types';

interface Props {
  games: ImportedGame[];
  /** When set, results are shown from this player's point of view. */
  username: string | null;
  selectedId: string | null;
  onSelect: (game: ImportedGame) => void;
}

const BADGE: Record<string, string> = {
  win: 'bg-emerald-500/20 text-emerald-300',
  loss: 'bg-red-500/20 text-red-300',
  draw: 'bg-zinc-500/30 text-zinc-300',
  unfinished: 'bg-amber-500/20 text-amber-300',
};
const BADGE_TEXT: Record<string, string> = { win: 'Win', loss: 'Loss', draw: 'Draw', unfinished: 'Open' };

export function GameList({ games, username, selectedId, onSelect }: Props) {
  return (
    <ul className="divide-y divide-zinc-800 overflow-hidden rounded-lg border border-zinc-800" data-testid="game-list">
      {games.map((g, index) => {
        const outcome = userOutcome(g, username);
        const side = userSide(g, username);
        const opponent = side === 'w' ? g.black : side === 'b' ? g.white : null;
        const selected = g.id === selectedId;
        const invalid = g.validation.state === 'invalid';
        return (
          <li key={`${g.id}-${index}`}>
            <button
              onClick={() => onSelect(g)}
              aria-current={selected ? 'true' : undefined}
              className={`flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors ${
                selected ? 'bg-zinc-800' : 'bg-zinc-900 hover:bg-zinc-800/70'
              } ${!g.supported ? 'opacity-60' : ''}`}
            >
              <span
                className={`w-14 shrink-0 rounded px-2 py-1 text-center text-xs font-semibold ${
                  outcome ? BADGE[outcome] : 'bg-zinc-700/50 text-zinc-300'
                }`}
              >
                {outcome ? BADGE_TEXT[outcome] : formatResult(g.result)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 truncate text-sm text-zinc-100">
                  {side && (
                    <span
                      title={side === 'w' ? 'You played White' : 'You played Black'}
                      className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full border border-zinc-500 ${side === 'w' ? 'bg-zinc-100' : 'bg-zinc-900'}`}
                    />
                  )}
                  <span className="truncate">
                    {opponent
                      ? `vs ${opponent.username}${opponent.rating ? ` (${opponent.rating})` : ''}`
                      : `${g.white.username} vs ${g.black.username}`}
                  </span>
                </span>
                <span className="block truncate text-xs text-zinc-500">
                  {g.timeControl.label}
                  {g.timeControl.category !== 'unknown' ? ` · ${g.timeControl.category}` : ''}
                  {g.opening.name ? ` · ${g.opening.name}` : ''}
                </span>
              </span>
              <span className="shrink-0 text-right text-xs text-zinc-400">
                <span className="block">{formatPlayedAt(g.playedAt)}</span>
                <span className="block text-zinc-500">
                  {!g.supported ? 'variant' : invalid ? 'unreadable' : `${Math.ceil(g.moves.length / 2)} moves`}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
