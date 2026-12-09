import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MoveValidator, ReplayResult } from '../src/services/pgn/validator';

const here = dirname(fileURLToPath(import.meta.url));

export function readPgn(name: string): string {
  return readFileSync(join(here, 'fixtures', 'pgn', name), 'utf8');
}

export function readJson<T = unknown>(name: string): T {
  return JSON.parse(readFileSync(join(here, 'fixtures', 'chesscom', name), 'utf8')) as T;
}

/**
 * A STAND-IN validator for offline tests of our own wiring code.
 * It does NOT know chess: it accepts every move, optionally failing at a chosen ply.
 * Real chess-rule checks live in tests/needs-install (they use chess.js).
 */
export function standInValidator(opts: { failAtPly?: number; outcome?: ReplayResult['outcome'] } = {}): MoveValidator {
  return {
    replay(sanMoves, initialFen) {
      const moves = [];
      for (let i = 0; i < sanMoves.length; i++) {
        if (opts.failAtPly === i + 1) {
          return {
            ok: false,
            moves,
            error: { ply: i + 1, san: sanMoves[i], message: 'stand-in failure' },
            finalFen: null,
            outcome: 'ongoing',
          };
        }
        moves.push({ san: sanMoves[i], uci: `uci${i + 1}`, fenAfter: `fen-after-${i + 1}:${initialFen ?? 'start'}` });
      }
      return { ok: true, moves, finalFen: 'final', outcome: opts.outcome ?? 'ongoing' };
    },
  };
}

/** Builds a minimal fetch Response-like object for the Chess.com client tests. */
export function jsonResponse(body: unknown, init: { status?: number; headers?: Record<string, string> } = {}): Response {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status: init.status ?? 200,
    headers: { 'content-type': 'application/json', ...(init.headers ?? {}) },
  });
}
