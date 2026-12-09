import type { ImportedGame } from '../../domain/types';
import type { MoveValidator } from './validator';

/**
 * Replays the game on a real chess board. On success every move gets its UCI
 * and resulting FEN, and SAN is replaced by the engine's canonical form.
 * On failure the game is marked invalid and says exactly which move failed.
 * Never throws.
 */
export function validateGame(game: ImportedGame, validator: MoveValidator): ImportedGame {
  if (game.validation.state === 'invalid') return game;
  if (!game.supported) return game;

  let replay: ReturnType<MoveValidator['replay']>;
  try {
    replay = validator.replay(
      game.moves.map((m) => m.san),
      game.initialFen,
    );
  } catch (err) {
    return {
      ...game,
      validation: { state: 'invalid', message: `The chess engine failed on this game: ${(err as Error).message}`, ply: null },
    };
  }

  if (!replay.ok) {
    const e = replay.error;
    if (!e || e.ply === 0) {
      return { ...game, validation: { state: 'invalid', message: e?.message ?? 'Invalid game.', ply: null } };
    }
    const move = game.moves[e.ply - 1];
    const label = move ? `${move.moveNumber}${move.color === 'w' ? '.' : '...'} ${e.san}` : e.san;
    // Keep the legal moves before the failure so the board can still replay them.
    const prefix = replay.moves.length;
    return {
      ...game,
      moves: game.moves.map((m, i) =>
        i < prefix ? { ...m, san: replay.moves[i].san, uci: replay.moves[i].uci, fenAfter: replay.moves[i].fenAfter } : m,
      ),
      validation: { state: 'invalid', message: `Move ${label} is not legal in this position.`, ply: e.ply },
    };
  }

  const warnings = [...game.warnings];
  if (replay.outcome === 'checkmate' && game.result === '*') {
    warnings.push('The final position is checkmate, but the game has no result.');
  }
  if (replay.outcome === 'checkmate') {
    const last = game.moves[game.moves.length - 1];
    const expected = last?.color === 'w' ? '1-0' : '0-1';
    if (game.result !== '*' && game.result !== expected) {
      warnings.push(`The final position is checkmate, which does not match the result ${game.result}.`);
    }
  }

  return {
    ...game,
    moves: game.moves.map((m, i) => ({ ...m, san: replay.moves[i].san, uci: replay.moves[i].uci, fenAfter: replay.moves[i].fenAfter })),
    validation: { state: 'valid' },
    warnings,
  };
}
