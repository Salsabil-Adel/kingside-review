import { parsePgnDateTime } from '../../domain/dates';
import { buildOpening } from '../../domain/opening';
import { parseTimeControl } from '../../domain/timeControl';
import type { Color, GameResult, GameSourceKind, ImportedGame, ImportedMove } from '../../domain/types';
import { parseClockMs, stripCommands } from './clock';
import { stableHash } from './hash';
import type { RawPgnGame } from './tokenizer';

export const STANDARD_START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function parseRating(value: string | undefined): number | null {
  if (!value) return null;
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function playerName(value: string | undefined, fallback: string): string {
  return value && value !== '?' && value.trim() !== '' ? value : fallback;
}

function toResult(value: string | null | undefined): GameResult | null {
  return value === '1-0' || value === '0-1' || value === '1/2-1/2' || value === '*' ? value : null;
}

function startOf(fen: string | null): { color: Color; moveNumber: number } {
  if (!fen) return { color: 'w', moveNumber: 1 };
  const parts = fen.trim().split(/\s+/);
  const color: Color = parts[1] === 'b' ? 'b' : 'w';
  const num = Number(parts[5]);
  return { color, moveNumber: Number.isInteger(num) && num > 0 ? num : 1 };
}

/** Turns one tokenized PGN game into an ImportedGame (moves are not yet checked for legality). */
export function buildGameFromRaw(raw: RawPgnGame, source: GameSourceKind): ImportedGame {
  const h = raw.headers;
  const warnings = [...raw.warnings];

  // Result: the movetext marker wins over the header; mention a disagreement.
  const headerResult = toResult(h.Result);
  const moveResult = toResult(raw.result);
  let result: GameResult = moveResult ?? headerResult ?? '*';
  if (moveResult && headerResult && moveResult !== headerResult) {
    warnings.push(`The header says ${headerResult} but the moves end with ${moveResult}; using ${moveResult}.`);
  }

  // Starting position.
  const rawFen = h.FEN && h.SetUp !== '0' ? h.FEN.trim() : null;
  const initialFen = rawFen && rawFen !== STANDARD_START_FEN ? rawFen : null;
  const start = startOf(initialFen);

  // Variants are out of scope for now.
  const variantHeader = h.Variant?.trim() ?? '';
  const isStandardVariant = variantHeader === '' || /^(standard|chess|from position)$/i.test(variantHeader);
  const rules = isStandardVariant ? 'chess' : variantHeader.toLowerCase();
  const supported = isStandardVariant;
  const unsupportedReason = supported ? null : `The variant "${variantHeader}" is not supported (standard chess only).`;

  const moves: ImportedMove[] = raw.moves.map((m, idx) => {
    const plyOffset = start.color === 'w' ? idx : idx + 1;
    const color: Color = plyOffset % 2 === 0 ? 'w' : 'b';
    const moveNumber = start.moveNumber + Math.floor(plyOffset / 2);
    return {
      ply: idx + 1,
      moveNumber,
      color,
      san: m.san,
      uci: null,
      fenAfter: null,
      clockMs: parseClockMs(m.comment),
      comment: stripCommands(m.comment),
    };
  });

  const hasUtc = Boolean(h.UTCDate);
  const playedAt = hasUtc
    ? parsePgnDateTime(h.UTCDate, h.UTCTime, true)
    : parsePgnDateTime(h.Date, h.Time, false);

  const link = h.Link && /^https?:\/\//.test(h.Link) ? h.Link : null;
  const site = h.Site && /^https?:\/\//.test(h.Site) ? h.Site : null;

  let validation: ImportedGame['validation'] = { state: 'unvalidated' };
  if (raw.errors.length > 0) {
    validation = { state: 'invalid', message: raw.errors[0], ply: null };
  } else if (moves.length === 0) {
    validation = { state: 'invalid', message: 'This game has no moves.', ply: null };
  }

  if (result === '*' && moves.length > 0 && raw.result === null && headerResult === null) {
    warnings.push('No result was given, so the game is treated as unfinished.');
  }

  const idSeed = [h.White, h.Black, h.UTCDate ?? h.Date, h.UTCTime ?? h.Time, h.FEN ?? '', raw.moves.map((m) => m.san).join(' ')].join('|');
  return {
    id: `${source}-${stableHash(idSeed)}`,
    source,
    sourceUrl: link ?? site,
    white: { username: playerName(h.White, 'White'), rating: parseRating(h.WhiteElo) },
    black: { username: playerName(h.Black, 'Black'), rating: parseRating(h.BlackElo) },
    playedAt,
    timeControl: parseTimeControl(h.TimeControl),
    result,
    status: result === '*' ? 'unfinished' : 'finished',
    termination: h.Termination?.trim() ? h.Termination.trim() : null,
    opening: buildOpening(h),
    initialFen,
    rules,
    supported,
    unsupportedReason,
    moves,
    pgn: raw.text,
    validation,
    warnings,
  };
}
