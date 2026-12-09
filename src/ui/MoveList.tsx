import { useEffect, useRef } from 'react';
import type { ImportedGame, ImportedMove } from '../domain/types';
import { formatClock } from '../services/pgn/clock';

interface Row {
  number: number;
  white: ImportedMove | null;
  black: ImportedMove | null;
}

export function toRows(moves: ImportedMove[]): Row[] {
  const rows: Row[] = [];
  for (const m of moves) {
    let row = rows[rows.length - 1];
    if (!row || row.number !== m.moveNumber) {
      row = { number: m.moveNumber, white: null, black: null };
      rows.push(row);
    }
    if (m.color === 'w') row.white = m;
    else row.black = m;
  }
  return rows;
}

interface Props {
  game: ImportedGame;
  /** Half-move currently shown on the board (0 = start). Highlights that move. */
  currentPly?: number;
  /** When given, moves become clickable and jump the board to that half-move. */
  onSelectPly?: (ply: number) => void;
  /** Moves after this half-move have no known position and cannot be selected. */
  playablePlies?: number;
}

function Cell({ move, props }: { move: ImportedMove | null; props: Props }) {
  if (!move) return <td className="px-1 py-0.5 text-zinc-600">…</td>;
  const clock = formatClock(move.clockMs);
  const selectable = props.onSelectPly !== undefined && move.ply <= (props.playablePlies ?? Infinity);
  const current = props.currentPly === move.ply;
  const inner = (
    <>
      <span className="font-mono">{move.san}</span>
      {clock && <span className={`ml-2 text-[11px] ${current ? 'text-emerald-100' : 'text-zinc-500'}`}>{clock}</span>}
    </>
  );
  return (
    <td className="px-1 py-0.5" title={move.comment ?? undefined}>
      {selectable ? (
        <button
          onClick={() => props.onSelectPly?.(move.ply)}
          data-ply={move.ply}
          aria-current={current ? 'step' : undefined}
          className={`w-full rounded px-2 py-1 text-left ${current ? 'bg-emerald-600 font-semibold text-white' : 'text-zinc-100 hover:bg-zinc-700/70'}`}
        >
          {inner}
        </button>
      ) : (
        <span data-ply={move.ply} className="block px-2 py-1 text-zinc-100">
          {inner}
        </span>
      )}
    </td>
  );
}

export function MoveList(props: Props) {
  const { game, currentPly } = props;
  const box = useRef<HTMLDivElement>(null);
  const rows = toRows(game.moves);

  // Keep the current move visible inside the list without scrolling the whole page.
  useEffect(() => {
    const el = box.current?.querySelector<HTMLElement>(`[data-ply="${currentPly}"]`);
    const c = box.current;
    if (!el || !c) return;
    const top = el.offsetTop - c.offsetTop;
    if (top < c.scrollTop + 32) c.scrollTop = Math.max(0, top - 32);
    else if (top + el.offsetHeight > c.scrollTop + c.clientHeight) c.scrollTop = top + el.offsetHeight - c.clientHeight + 8;
  }, [currentPly]);

  if (rows.length === 0) return <p className="text-sm text-zinc-500">No moves to show.</p>;
  const hasClocks = game.moves.some((m) => m.clockMs !== null);
  return (
    <div ref={box} className="relative max-h-72 overflow-auto rounded-md border border-zinc-800" data-testid="move-list">
      <table className="w-full text-left text-sm">
        <thead className="sticky top-0 z-10 bg-zinc-900 text-xs uppercase tracking-wide text-zinc-500">
          <tr>
            <th className="w-10 px-2 py-1.5">#</th>
            <th className="px-2 py-1.5">
              <span className="mr-1 inline-block h-2.5 w-2.5 rounded-full border border-zinc-500 bg-zinc-100 align-middle" aria-hidden="true" />
              White{hasClocks ? ' · clock' : ''}
            </th>
            <th className="px-2 py-1.5">
              <span className="mr-1 inline-block h-2.5 w-2.5 rounded-full border border-zinc-500 bg-zinc-900 align-middle" aria-hidden="true" />
              Black{hasClocks ? ' · clock' : ''}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-800/60">
          {rows.map((r) => (
            <tr key={`${r.number}-${r.white?.ply ?? r.black?.ply}`}>
              <td className="px-2 py-0.5 text-zinc-500">{r.number}</td>
              <Cell move={r.white} props={props} />
              <Cell move={r.black} props={props} />
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
