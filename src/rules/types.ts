/**
 * The chess-rules operations the UI needs, behind an interface.
 * Production uses chess.js (chessJsRules.ts). Tests also run against an independent
 * reference implementation (tests/support/referenceRules.ts) so the logic built on top
 * can be verified without chess.js.
 */
export type PromotionPiece = 'q' | 'r' | 'b' | 'n';

export interface LegalMove {
  from: string;
  to: string;
  promotion?: PromotionPiece;
  san: string;
  uci: string;
}

export interface MoveResult {
  san: string;
  uci: string;
  fenAfter: string;
}

export interface PositionStatus {
  turn: 'w' | 'b';
  inCheck: boolean;
  checkmate: boolean;
  stalemate: boolean;
  /** Draw by insufficient material, the 50-move rule, etc. (not repetition: that needs history). */
  draw: boolean;
  gameOver: boolean;
}

export interface RulesEngine {
  /** Every legal move in the position. Empty for invalid FENs. */
  legalMoves(fen: string): LegalMove[];
  /** Plays a move; null if it is illegal or the FEN is invalid. */
  play(fen: string, move: { from: string; to: string; promotion?: PromotionPiece }): MoveResult | null;
  status(fen: string): PositionStatus;
  /** Converts UCI moves (e.g. "e2e4") to SAN, stopping at the first illegal move. */
  uciLineToSan(fen: string, uciMoves: string[]): string[];
}
