import { winPercent, type Score } from '../engine/score';
import type { AnalysisSnapshot } from '../engine/UciEngine';
import type { RulesEngine } from '../rules/types';
import { describeMove, PIECE_VALUES, traceLine, type MoveFacts, type Trace } from './moveFacts';
import { DEFAULT_THRESHOLDS, type Classification, type Color, type Thresholds } from './types';

export interface JudgeInput {
  fenBefore: string;
  uci: string;
  /** Real engine analysis of the position BEFORE the move. */
  before: AnalysisSnapshot;
  /** Real engine analysis of the position AFTER the move (not needed when the game ended). */
  after: AnalysisSnapshot | null;
  rules: RulesEngine;
  thresholds?: Thresholds;
}

export interface Judgement {
  fenBefore: string;
  mover: Color;
  played: MoveFacts;
  bestUci: string | null;
  bestFacts: MoveFacts | null;
  isBest: boolean;
  evalBefore: Score;
  evalAfter: Score | null;
  /** Mover's winning chances, 0-100. */
  winBefore: number;
  winAfter: number;
  /** Winning chances lost by the move, in percentage points (never negative). */
  loss: number;
  classification: Classification;
  depth: number;
  terminal: 'checkmate' | 'stalemate' | 'draw' | null;
  /** The opponent's best reply to the played move, per the engine. */
  replyFacts: MoveFacts | null;
  afterTrace: Trace | null;
  bestTrace: Trace | null;
  /** Material the mover loses along the engine's line after the played move. */
  materialLost: number;
  /** Material the mover gains along the engine's best line. */
  materialGainWithBest: number;
  /** Net material the mover gives up by the played move, kept through the engine line (a sacrifice). */
  sacrifice: number;
  allowsMateIn: number | null;
  missedMateIn: number | null;
  notes: string[];
}

const ORDER: Classification[] = ['best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder'];

export function classifyLoss(loss: number, t: Thresholds = DEFAULT_THRESHOLDS): Classification {
  if (loss < t.excellentBelow) return 'excellent';
  if (loss < t.goodBelow) return 'good';
  if (loss < t.inaccuracyBelow) return 'inaccuracy';
  if (loss < t.mistakeBelow) return 'mistake';
  return 'blunder';
}

/** Winning chances for `color`, from a White-point-of-view score. */
export function winFor(score: Score, color: Color): number {
  const w = winPercent(score);
  return color === 'w' ? w : 100 - w;
}

function mateForMover(score: Score, mover: Color): number | null {
  if (score.kind !== 'mate' || score.value === 0) return null;
  return (mover === 'w' ? score.value > 0 : score.value < 0) ? Math.abs(score.value) : null;
}
function mateAgainstMover(score: Score, mover: Color): number | null {
  if (score.kind !== 'mate' || score.value === 0) return null;
  return (mover === 'w' ? score.value < 0 : score.value > 0) ? Math.abs(score.value) : null;
}

/** Minimum search depth at which a "brilliant" label is allowed. */
export const BRILLIANT_MIN_DEPTH = 12;

/**
 * Judges one move using real engine analysis of the positions before and after it.
 * Returns null when the inputs are not enough to judge (so the coach says nothing rather than guess).
 */
export function judgeMove(input: JudgeInput): Judgement | null {
  const { fenBefore, uci, before, after, rules } = input;
  const thresholds = input.thresholds ?? DEFAULT_THRESHOLDS;
  const played = describeMove(fenBefore, uci, rules);
  const top = before.lines[0];
  if (!played || !top) return null;

  const mover = played.color;
  const status = rules.status(played.fenAfter);
  const terminal: Judgement['terminal'] = status.checkmate ? 'checkmate' : status.stalemate ? 'stalemate' : status.draw ? 'draw' : null;
  const afterTop = after?.lines[0] ?? null;
  if (!terminal && !afterTop) return null;

  const notes: string[] = [];
  const bestUci = top.pv[0] ?? null;
  const isBest = bestUci === uci;
  const bestFacts = bestUci && !isBest ? describeMove(fenBefore, bestUci, rules) : isBest ? played : null;
  const evalBefore = top.score;
  const evalAfter = afterTop?.score ?? null;
  const winBefore = winFor(evalBefore, mover);
  const winAfter = terminal === 'checkmate' ? 100 : terminal ? 50 : winFor(evalAfter as Score, mover);
  const depth = Math.min(before.depth, after?.depth ?? before.depth);

  const replyFacts = afterTop && afterTop.pv[0] ? describeMove(played.fenAfter, afterTop.pv[0], rules) : null;
  const afterTrace = afterTop ? traceLine(played.fenAfter, afterTop.pv, 8, rules) : null;
  const bestTrace = top.pv.length > 0 ? traceLine(fenBefore, top.pv, 8, rules) : null;

  const materialLost = afterTrace ? Math.max(0, afterTrace.net) : 0; // trace starts with the opponent
  const materialGainWithBest = bestTrace ? Math.max(0, bestTrace.net) : 0;
  const capturedValue = played.captured ? PIECE_VALUES[played.captured] : 0;
  const sacrifice = afterTrace && afterTrace.pliesCounted >= 4 ? Math.max(0, afterTrace.net - capturedValue) : 0;

  const allowsMateIn = evalAfter ? mateAgainstMover(evalAfter, mover) : null;
  const hadMate = mateForMover(evalBefore, mover);
  const stillMating = evalAfter ? mateForMover(evalAfter, mover) !== null : terminal === 'checkmate';
  const missedMateIn = hadMate !== null && !isBest && !stillMating ? hadMate : null;

  let loss = Math.max(0, winBefore - winAfter);
  let classification: Classification;
  if (terminal === 'checkmate' || isBest) {
    classification = 'best';
    loss = isBest ? 0 : loss;
  } else {
    classification = classifyLoss(loss, thresholds);
    if (missedMateIn !== null && ORDER.indexOf(classification) < ORDER.indexOf('inaccuracy')) {
      classification = 'inaccuracy';
      notes.push('Missed a forced mate, so the move is at least an inaccuracy.');
    }
  }

  // "Brilliant": a top move that gives up real material, keeps the position healthy, and was not
  // played in an already-won position. Needs a reasonably deep search and a long enough line.
  if (
    (isBest || loss <= 1) &&
    !terminal &&
    sacrifice >= 3 &&
    winBefore <= 85 &&
    winAfter >= 45 &&
    depth >= BRILLIANT_MIN_DEPTH
  ) {
    classification = 'brilliant';
    notes.push(`Gives up about ${sacrifice} points of material for a position that holds up (${winBefore.toFixed(0)}% → ${winAfter.toFixed(0)}% winning chances).`);
  }

  return {
    fenBefore,
    mover,
    played,
    bestUci,
    bestFacts,
    isBest,
    evalBefore,
    evalAfter,
    winBefore,
    winAfter,
    loss,
    classification,
    depth,
    terminal,
    replyFacts,
    afterTrace,
    bestTrace,
    materialLost,
    materialGainWithBest,
    sacrifice,
    allowsMateIn,
    missedMateIn,
    notes,
  };
}
