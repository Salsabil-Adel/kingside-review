import type { Score } from '../engine/score';

export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type Color = 'w' | 'b';

/** Whose move is being discussed, from the user's point of view. */
export type Who = 'you' | 'opponent' | 'neutral';

export type Classification = 'brilliant' | 'best' | 'excellent' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';

/** How much the coach talks. */
export type CommentaryLevel = 'quiet' | 'balanced' | 'chatty';

/**
 * Loss of winning chances (in percentage points, from the mover's point of view)
 * at which a move is called ... Lichess-style bands, adjustable.
 */
export interface Thresholds {
  excellentBelow: number;
  goodBelow: number;
  inaccuracyBelow: number;
  mistakeBelow: number; // at or above this: blunder
}

export const DEFAULT_THRESHOLDS: Thresholds = { excellentBelow: 2, goodBelow: 5, inaccuracyBelow: 10, mistakeBelow: 15 };

export type MessageKind =
  | 'intro'
  | 'hint'
  | 'brilliant'
  | 'best'
  | 'good'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder'
  | 'opponentMistake'
  | 'missedMate'
  | 'queenDanger'
  | 'checkmate'
  | 'stalemate';

/** The facts and numbers behind a message, shown by "Show the numbers". */
export interface Evidence {
  played: string;
  playedUci: string;
  best: string | null;
  bestUci: string | null;
  evalBefore: Score;
  evalAfter: Score | null;
  /** Mover's winning chances (0-100) before and after. */
  winBefore: number;
  winAfter: number;
  lossPoints: number;
  depth: number;
  classification: Classification;
  replySan: string | null;
  replyCaptures: string | null;
  materialLossAfterPlayed: number;
  materialGainWithBest: number;
  /** What kind of problem the engine line shows: immediate, later, mate, missed, positional, unclear. */
  timing: string | null;
  /** Your pieces that could be won right now, e.g. "bishop on d3 (can be taken by the knight on f4)". */
  threatened: string[];
  notes: string[];
}

export interface CoachMessage {
  id: string;
  /** Same position + same move => same key, so a message is never repeated. */
  key: string;
  kind: MessageKind;
  tone: 'good' | 'bad' | 'neutral';
  /** Label like "12... Qe6". */
  moveLabel: string | null;
  /** Display text. SAN moves are wrapped in ⟦ ⟧ markers. */
  text: string;
  evidence: Evidence | null;
}
