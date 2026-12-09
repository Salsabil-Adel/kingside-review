import type { GameResult } from '../../domain/types';

/** Chess.com per-player result codes that mean "this player lost". */
const LOSS_REASONS: Record<string, string> = {
  checkmated: 'checkmate',
  resigned: 'resignation',
  timeout: 'timeout',
  abandoned: 'abandonment',
  lose: 'a loss',
  kingofthehill: 'king of the hill',
  threecheck: 'three checks',
  bughousepartnerlose: 'partner loss',
};

const DRAW_REASONS: Record<string, string> = {
  agreed: 'agreement',
  repetition: 'repetition',
  stalemate: 'stalemate',
  insufficient: 'insufficient material',
  '50move': 'the 50-move rule',
  timevsinsufficient: 'timeout vs insufficient material',
};

export function resultFromCodes(white: string | undefined, black: string | undefined): GameResult | null {
  if (white === 'win') return '1-0';
  if (black === 'win') return '0-1';
  if (white && black && white in DRAW_REASONS && black in DRAW_REASONS) return '1/2-1/2';
  return null;
}

/** e.g. "White won by checkmate", "Draw by repetition". Null when codes are unknown. */
export function describeTermination(white: string | undefined, black: string | undefined): string | null {
  if (white === 'win') {
    const reason = black ? LOSS_REASONS[black] : undefined;
    return reason ? `White won by ${reason}` : 'White won';
  }
  if (black === 'win') {
    const reason = white ? LOSS_REASONS[white] : undefined;
    return reason ? `Black won by ${reason}` : 'Black won';
  }
  const draw = white ? DRAW_REASONS[white] : undefined;
  if (draw) return `Draw by ${draw}`;
  return null;
}
