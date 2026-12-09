/**
 * AUTHORED analysis snapshots for unit tests of the coach's logic.
 * They are written by hand to describe what an engine could say; they are NOT Stockfish output.
 * Every chess fact the tests assert (captures, mates, material) is checked against the reference rules.
 */
import type { Score } from '../../src/engine/score';
import type { AnalysisSnapshot } from '../../src/engine/UciEngine';

export function authored(fen: string, lines: Array<{ score: Score; pv: string[] }>, depth = 16): AnalysisSnapshot {
  return {
    fen,
    depth,
    nodes: 100000,
    nps: 1000000,
    timeMs: 100,
    lines: lines.map((l, i) => ({ multipv: i + 1, depth, score: l.score, pv: l.pv })),
  };
}
export const cp = (value: number): Score => ({ kind: 'cp', value });
export const mate = (value: number): Score => ({ kind: 'mate', value });
