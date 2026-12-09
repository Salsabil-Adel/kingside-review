/** Shared data model for imported games. Everything in Phase 1 produces these. */

export type Color = 'w' | 'b';
export type GameResult = '1-0' | '0-1' | '1/2-1/2' | '*';
export type TimeCategory = 'bullet' | 'blitz' | 'rapid' | 'classical' | 'daily' | 'unknown';
export type GameSourceKind = 'chesscom' | 'pgn';

export interface PlayerInfo {
  username: string;
  rating: number | null;
}

export interface TimeControlInfo {
  /** The raw value as found in the data, e.g. "600+5" or "1/86400". */
  raw: string | null;
  baseSeconds: number | null;
  incrementSeconds: number | null;
  /** Only for daily/correspondence games. */
  daysPerMove: number | null;
  category: TimeCategory;
  /** Human-readable, e.g. "10 min" or "3 min + 2 s". */
  label: string;
}

export interface ImportedMove {
  /** 1-based half-move number. */
  ply: number;
  moveNumber: number;
  color: Color;
  san: string;
  /** Filled in by validation (needs a chess rules engine). */
  uci: string | null;
  /** Position after the move; filled in by validation. */
  fenAfter: string | null;
  /** Time left on the mover's clock after the move, if the PGN had clock data. */
  clockMs: number | null;
  /** Human text comment from the PGN with engine/clock commands removed. */
  comment: string | null;
}

export type ValidationState =
  | { state: 'unvalidated' }
  | { state: 'valid' }
  | { state: 'invalid'; message: string; ply: number | null };

export interface OpeningInfo {
  eco: string | null;
  name: string | null;
  url: string | null;
}

export interface ImportedGame {
  /** Stable id: same game imported twice gets the same id. */
  id: string;
  source: GameSourceKind;
  sourceUrl: string | null;
  white: PlayerInfo;
  black: PlayerInfo;
  /** ISO 8601. Full timestamp (…Z) when known, otherwise just YYYY-MM-DD. */
  playedAt: string | null;
  timeControl: TimeControlInfo;
  result: GameResult;
  /** Finished = has a result. Unfinished = result "*". */
  status: 'finished' | 'unfinished';
  termination: string | null;
  opening: OpeningInfo;
  /** null = the normal starting position. */
  initialFen: string | null;
  /** "chess" for standard chess; anything else is a variant. */
  rules: string;
  supported: boolean;
  unsupportedReason: string | null;
  moves: ImportedMove[];
  pgn: string;
  validation: ValidationState;
  warnings: string[];
}
