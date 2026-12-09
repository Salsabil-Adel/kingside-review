import type { UciScore } from './uci';

/** An engine score always from WHITE's point of view (so + is good for White, - good for Black). */
export interface Score {
  kind: 'cp' | 'mate';
  value: number;
}

/** UCI scores are from the side to move's view; this converts to White's view. */
export function toWhitePov(score: Pick<UciScore, 'kind' | 'value'>, turn: 'w' | 'b'): Score {
  return { kind: score.kind, value: turn === 'w' ? score.value : -score.value };
}

/** White's winning chances, 0-100, using the common logistic curve (display only). */
export function winPercent(score: Score): number {
  if (score.kind === 'mate') return score.value > 0 ? 100 : score.value < 0 ? 0 : 50;
  return 100 / (1 + Math.exp(-0.00368208 * score.value));
}

/** "+0.35", "-1.20", "0.00", "#3" (White mates), "-#2" (Black mates). */
export function formatScore(score: Score): string {
  if (score.kind === 'mate') return score.value > 0 ? `#${score.value}` : `-#${Math.abs(score.value)}`;
  const pawns = score.value / 100;
  if (Math.abs(score.value) < 0.5) return '0.00';
  return `${pawns > 0 ? '+' : '-'}${Math.abs(pawns).toFixed(2)}`;
}

/**
 * A plain-English reading of a score. The wording bands are for display only
 * (they are not the move-quality classes that come in a later phase):
 *   under 0.20 pawns: equal · under 0.70: slightly better · under 2.00: better ·
 *   under 4.00: much better · beyond: winning
 */
export function describeScore(score: Score): string {
  if (score.kind === 'mate') {
    if (score.value === 0) return 'Checkmate';
    const side = score.value > 0 ? 'White' : 'Black';
    const n = Math.abs(score.value);
    return `${side} can force checkmate in ${n} ${n === 1 ? 'move' : 'moves'}`;
  }
  const abs = Math.abs(score.value);
  if (abs < 20) return 'The position is equal';
  const side = score.value > 0 ? 'White' : 'Black';
  if (abs < 70) return `${side} is slightly better`;
  if (abs < 200) return `${side} is better`;
  if (abs < 400) return `${side} is much better`;
  return `${side} is winning`;
}
