import { Chess } from 'chess.js';
import type { MoveValidator, ReplayResult, ReplayedMove } from './validator';

/** Production MoveValidator, backed by chess.js (real chess rules). */
export function createChessJsValidator(): MoveValidator {
  return {
    replay(sanMoves: string[], initialFen: string | null): ReplayResult {
      let chess: Chess;
      try {
        chess = initialFen ? new Chess(initialFen) : new Chess();
      } catch {
        return {
          ok: false,
          moves: [],
          error: { ply: 0, san: '', message: 'The starting position (FEN) is not valid.' },
          finalFen: null,
          outcome: 'ongoing',
        };
      }

      const moves: ReplayedMove[] = [];
      for (let i = 0; i < sanMoves.length; i++) {
        const san = sanMoves[i];
        try {
          const mv = chess.move(san);
          if (!mv) throw new Error('illegal');
          moves.push({
            san: mv.san,
            uci: mv.from + mv.to + (mv.promotion ?? ''),
            fenAfter: chess.fen(),
          });
        } catch {
          return {
            ok: false,
            moves,
            error: { ply: i + 1, san, message: 'This move is not legal (or is ambiguous) in the position.' },
            finalFen: chess.fen(),
            outcome: 'ongoing',
          };
        }
      }

      const outcome = chess.isCheckmate()
        ? 'checkmate'
        : chess.isStalemate()
          ? 'stalemate'
          : chess.isDraw()
            ? 'draw'
            : 'ongoing';
      return { ok: true, moves, finalFen: chess.fen(), outcome };
    },
  };
}
