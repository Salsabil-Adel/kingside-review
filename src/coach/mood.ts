import type { MessageKind } from './types';

/** How the coach character looks. */
export type Mood =
  | 'neutral'
  | 'happy'
  | 'delighted'
  | 'thinking'
  | 'concerned'
  | 'shocked'
  | 'cheeky'
  | 'celebrate'
  | 'sympathetic'
  | 'alarmed';

export const COACH_NAME = 'Coach Gambit';

/** The coach's reaction to what it is about to say. */
export function moodFor(kind: MessageKind | null, tone: 'good' | 'bad' | 'neutral' = 'neutral'): Mood {
  switch (kind) {
    case null:
      return 'neutral';
    case 'intro':
      return 'happy';
    case 'hint':
      return 'thinking';
    case 'brilliant':
      return 'delighted';
    case 'best':
    case 'good':
      return 'happy';
    case 'inaccuracy':
    case 'mistake':
      return 'concerned';
    case 'blunder':
    case 'missedMate':
      return 'shocked';
    case 'opponentMistake':
      return 'cheeky';
    case 'queenDanger':
      return tone === 'bad' ? 'alarmed' : 'cheeky';
    case 'checkmate':
      return tone === 'good' ? 'celebrate' : 'sympathetic';
    case 'stalemate':
      return tone === 'bad' ? 'sympathetic' : 'neutral';
  }
}
