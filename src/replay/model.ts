import { STANDARD_START } from '../board/fen';
import type { ImportedGame } from '../domain/types';
import type { PromotionPiece, RulesEngine } from '../rules/types';

/** A move the user played on the board that is NOT part of the imported game. */
export interface ExploreMove {
  san: string;
  uci: string;
  fenAfter: string;
}

export interface ReplayState {
  /** How many half-moves of the imported game have been played (0 = starting position). */
  ply: number;
  /** Moves explored beyond the game position at `ply`. Empty = showing the real game. */
  line: ExploreMove[];
}

export type ReplayAction =
  | { type: 'first' }
  | { type: 'prev' }
  | { type: 'next' }
  | { type: 'last' }
  | { type: 'goto'; ply: number }
  | { type: 'play'; from: string; to: string; promotion?: PromotionPiece }
  | { type: 'exitLine' };

export const initialReplayState: ReplayState = { ply: 0, line: [] };

export function startFen(game: ImportedGame): string {
  return game.initialFen ?? STANDARD_START;
}

/** Number of half-moves that have a known position (a game that fails midway is replayable up to the failure). */
export function playablePlies(game: ImportedGame): number {
  let n = 0;
  while (n < game.moves.length && game.moves[n].fenAfter !== null) n++;
  return n;
}

export function gameFenAt(game: ImportedGame, ply: number): string {
  if (ply <= 0) return startFen(game);
  return game.moves[ply - 1]?.fenAfter ?? startFen(game);
}

export function currentFen(state: ReplayState, game: ImportedGame): string {
  return state.line.length > 0 ? state.line[state.line.length - 1].fenAfter : gameFenAt(game, state.ply);
}

export function squaresOfUci(uci: string | null | undefined): { from: string; to: string } | null {
  return uci && /^[a-h][1-8][a-h][1-8]/.test(uci) ? { from: uci.slice(0, 2), to: uci.slice(2, 4) } : null;
}

export function lastMoveSquares(state: ReplayState, game: ImportedGame): { from: string; to: string } | null {
  if (state.line.length > 0) return squaresOfUci(state.line[state.line.length - 1].uci);
  return state.ply > 0 ? squaresOfUci(game.moves[state.ply - 1]?.uci) : null;
}

export function canGoNext(state: ReplayState, game: ImportedGame): boolean {
  return state.line.length === 0 && state.ply < playablePlies(game);
}

export function canGoPrev(state: ReplayState): boolean {
  return state.line.length > 0 || state.ply > 0;
}

/** Playing moves on the board is only offered for standard-chess games. */
export function canExplore(game: ImportedGame): boolean {
  return game.supported;
}

export function replayReducer(state: ReplayState, action: ReplayAction, game: ImportedGame, rules: RulesEngine): ReplayState {
  const max = playablePlies(game);
  const clamp = (n: number) => Math.max(0, Math.min(max, n));
  switch (action.type) {
    case 'first':
      return { ply: 0, line: [] };
    case 'last':
      return { ply: max, line: [] };
    case 'goto':
      return { ply: clamp(action.ply), line: [] };
    case 'prev':
      if (state.line.length > 0) return { ply: state.ply, line: state.line.slice(0, -1) };
      return { ply: clamp(state.ply - 1), line: [] };
    case 'next':
      if (state.line.length > 0 || state.ply >= max) return state;
      return { ply: state.ply + 1, line: [] };
    case 'exitLine':
      return state.line.length === 0 ? state : { ply: state.ply, line: [] };
    case 'play': {
      if (!canExplore(game)) return state;
      const result = rules.play(currentFen(state, game), { from: action.from, to: action.to, promotion: action.promotion });
      if (!result) return state;
      return { ply: state.ply, line: [...state.line, { san: result.san, uci: result.uci, fenAfter: result.fenAfter }] };
    }
  }
}
