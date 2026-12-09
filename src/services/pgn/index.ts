import type { ImportedGame } from '../../domain/types';
import { buildGameFromRaw } from './buildGame';
import { parsePgnText } from './tokenizer';
import { validateGame } from './validateGame';
import type { MoveValidator } from './validator';

export interface PgnImportResult {
  games: ImportedGame[];
  /** Set when the text contained no readable game at all. */
  error: string | null;
}

/** Parses pasted/uploaded PGN text (one or many games). Validates legality when a validator is given. */
export function importPgnText(text: string, validator?: MoveValidator): PgnImportResult {
  if (text.trim() === '') return { games: [], error: 'Paste some PGN text first.' };
  const raws = parsePgnText(text).filter((r) => r.moves.length > 0 || Object.keys(r.headers).length > 0);
  if (raws.length === 0) return { games: [], error: 'No chess game was found in that text.' };
  const games = raws.map((raw) => {
    const game = buildGameFromRaw(raw, 'pgn');
    return validator ? validateGame(game, validator) : game;
  });
  return { games, error: null };
}

export { buildGameFromRaw, parsePgnText, validateGame };
export type { MoveValidator };
