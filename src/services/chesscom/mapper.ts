import { openingNameFromUrl } from '../../domain/opening';
import { applyChessComTimeClass, parseTimeControl } from '../../domain/timeControl';
import type { ImportedGame } from '../../domain/types';
import { buildGameFromRaw } from '../pgn/buildGame';
import { stableHash } from '../pgn/hash';
import { parsePgnText, type RawPgnGame } from '../pgn/tokenizer';
import { describeTermination, resultFromCodes } from './resultCodes';
import type { ChessComGameJson } from './types';

function idFromUrl(url: string | undefined, fallback: string): string {
  const m = /\/game\/(live|daily)\/(\d+)/.exec(url ?? '');
  return m ? `chesscom-${m[1]}-${m[2]}` : fallback;
}

function emptyRaw(json: ChessComGameJson, error: string): RawPgnGame {
  return {
    headers: { White: json.white.username, Black: json.black.username },
    moves: [],
    result: null,
    errors: [error],
    warnings: [],
    text: '',
  };
}

/**
 * Converts one game from the Chess.com monthly archive into an ImportedGame.
 * The moves come from the PGN; names, ratings and time class come from the
 * structured fields. Never throws: problem games come back marked invalid.
 */
export function mapChessComGame(json: ChessComGameJson): ImportedGame {
  let raw: RawPgnGame;
  if (typeof json.pgn !== 'string' || json.pgn.trim() === '') {
    raw = emptyRaw(json, 'Chess.com did not provide the moves (PGN) for this game.');
  } else {
    const parsed = parsePgnText(json.pgn);
    raw = parsed[0] ?? emptyRaw(json, 'The PGN from Chess.com could not be read.');
    if (parsed.length > 1) raw.warnings.push('Chess.com sent more than one game in this PGN; only the first is used.');
  }

  const base = buildGameFromRaw(raw, 'chesscom');

  let result = base.result;
  if (result === '*') {
    const derived = resultFromCodes(json.white.result, json.black.result);
    if (derived) result = derived;
  }

  const timeControl = applyChessComTimeClass(
    parseTimeControl(json.time_control ?? raw.headers.TimeControl),
    json.time_class,
  );

  const playedAt =
    base.playedAt ??
    (typeof json.end_time === 'number' && Number.isFinite(json.end_time)
      ? new Date(json.end_time * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z')
      : null);

  const rules = json.rules && json.rules !== '' ? json.rules : base.rules;
  const supported = base.supported && rules === 'chess';
  const unsupportedReason = supported
    ? null
    : (base.unsupportedReason ?? `The variant "${rules}" is not supported (standard chess only).`);

  const opening =
    base.opening.name || base.opening.url
      ? base.opening
      : { eco: base.opening.eco, name: openingNameFromUrl(json.eco), url: json.eco ?? null };

  const fallbackId = `chesscom-${stableHash(json.uuid ?? json.url ?? base.id)}`;

  return {
    ...base,
    id: idFromUrl(json.url, json.uuid ? `chesscom-${json.uuid}` : fallbackId),
    sourceUrl: json.url ?? base.sourceUrl,
    white: { username: json.white.username, rating: json.white.rating ?? base.white.rating },
    black: { username: json.black.username, rating: json.black.rating ?? base.black.rating },
    playedAt,
    timeControl,
    result,
    status: result === '*' ? 'unfinished' : 'finished',
    termination: base.termination ?? describeTermination(json.white.result, json.black.result),
    opening,
    rules,
    supported,
    unsupportedReason,
  };
}
