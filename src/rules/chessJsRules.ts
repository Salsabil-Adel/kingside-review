import { Chess } from 'chess.js';
import type { LegalMove, MoveResult, PositionStatus, PromotionPiece, RulesEngine } from './types';

function load(fen: string): Chess | null {
  try {
    return new Chess(fen);
  } catch {
    return null;
  }
}

function isPromo(p: string | undefined): p is PromotionPiece {
  return p === 'q' || p === 'r' || p === 'b' || p === 'n';
}

/** Production RulesEngine, backed by chess.js. */
export function createChessJsRules(): RulesEngine {
  return {
    legalMoves(fen) {
      const chess = load(fen);
      if (!chess) return [];
      return chess.moves({ verbose: true }).map((m) => {
        const promotion = isPromo(m.promotion) ? m.promotion : undefined;
        return { from: m.from, to: m.to, promotion, san: m.san, uci: m.from + m.to + (promotion ?? '') } as LegalMove;
      });
    },

    play(fen, move) {
      const chess = load(fen);
      if (!chess) return null;
      try {
        const m = chess.move({ from: move.from, to: move.to, promotion: move.promotion });
        if (!m) return null;
        return { san: m.san, uci: m.from + m.to + (m.promotion ?? ''), fenAfter: chess.fen() } as MoveResult;
      } catch {
        return null;
      }
    },

    status(fen): PositionStatus {
      const chess = load(fen);
      if (!chess) {
        return { turn: 'w', inCheck: false, checkmate: false, stalemate: false, draw: false, gameOver: false };
      }
      const checkmate = chess.isCheckmate();
      const stalemate = chess.isStalemate();
      const draw = !checkmate && !stalemate && chess.isDraw();
      // "inCheck" is named isCheck() or inCheck() depending on the chess.js version.
      const anyChess = chess as unknown as { inCheck?: () => boolean; isCheck?: () => boolean };
      const inCheck = Boolean(anyChess.inCheck ? anyChess.inCheck() : anyChess.isCheck?.());
      return { turn: chess.turn(), inCheck, checkmate, stalemate, draw, gameOver: checkmate || stalemate || draw };
    },

    uciLineToSan(fen, uciMoves) {
      const chess = load(fen);
      if (!chess) return [];
      const out: string[] = [];
      for (const uci of uciMoves) {
        if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) break;
        try {
          const m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
          if (!m) break;
          out.push(m.san);
        } catch {
          break;
        }
      }
      return out;
    },
  };
}
