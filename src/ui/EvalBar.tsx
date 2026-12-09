import { formatScore, winPercent, type Score } from '../engine/score';

/** Vertical bar: the light part is White's share of the winning chances (display only). */
export function EvalBar({ score, flipped, terminalWinner }: { score: Score | null; flipped: boolean; terminalWinner: 'w' | 'b' | 'draw' | null }) {
  const white = terminalWinner === 'w' ? 100 : terminalWinner === 'b' ? 0 : terminalWinner === 'draw' ? 50 : score ? winPercent(score) : 50;
  const label = score ? formatScore(score) : '';
  return (
    <div
      role="meter"
      aria-label="Evaluation bar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(white)}
      data-testid="eval-bar"
      data-white-percent={white.toFixed(1)}
      className="relative w-6 shrink-0 overflow-hidden rounded bg-zinc-800"
    >
      <div
        className="absolute inset-x-0 bg-zinc-100 transition-[height] duration-200"
        style={flipped ? { top: 0, height: `${white}%` } : { bottom: 0, height: `${white}%` }}
      />
      {label && (
        <span
          className={`absolute inset-x-0 text-center text-[10px] font-semibold ${white >= 50 ? 'text-zinc-800' : 'text-zinc-200'}`}
          style={white >= 50 ? (flipped ? { top: 2 } : { bottom: 2 }) : flipped ? { bottom: 2 } : { top: 2 }}
        >
          {label}
        </span>
      )}
    </div>
  );
}
