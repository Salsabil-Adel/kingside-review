/**
 * The MoveValidator replays a list of SAN moves on a real chess board.
 * The production implementation uses chess.js (chessJsValidator.ts).
 * Keeping it behind an interface lets the rest of the code be tested without it.
 */
export interface ReplayedMove {
  /** Canonical SAN as produced by the rules engine (includes +/#). */
  san: string;
  uci: string;
  fenAfter: string;
}

export interface ReplayResult {
  ok: boolean;
  moves: ReplayedMove[];
  /** Set when ok is false. ply is 1-based; 0 means the starting position itself was invalid. */
  error?: { ply: number; san: string; message: string };
  finalFen: string | null;
  outcome: 'checkmate' | 'stalemate' | 'draw' | 'ongoing';
}

export interface MoveValidator {
  replay(sanMoves: string[], initialFen: string | null): ReplayResult;
}
