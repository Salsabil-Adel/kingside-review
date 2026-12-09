import { parsePlacement, type BoardPiece } from '../board/fen';
import type { PromotionPiece, RulesEngine } from '../rules/types';
import type { Color, PieceType } from './types';

export const PIECE_NAMES: Record<PieceType, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
export const PIECE_VALUES: Record<PieceType, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** Material, White minus Black, in pawns (P1 N3 B3 R5 Q9). */
export function materialBalance(fen: string): number {
  let sum = 0;
  for (const p of parsePlacement(fen).values()) sum += (p.color === 'w' ? 1 : -1) * PIECE_VALUES[p.type];
  return sum;
}

const HOME: Record<Color, Record<'n' | 'b', string[]>> = {
  w: { n: ['b1', 'g1'], b: ['c1', 'f1'] },
  b: { n: ['b8', 'g8'], b: ['c8', 'f8'] },
};

export interface MoveFacts {
  uci: string;
  san: string;
  fenAfter: string;
  color: Color;
  piece: PieceType;
  from: string;
  to: string;
  captured: PieceType | null;
  isCheck: boolean;
  isMate: boolean;
  castle: 'kingside' | 'queenside' | null;
  promotion: PromotionPiece | null;
  /** A knight or bishop leaving its starting square. */
  developsPiece: boolean;
}

export function parseUci(uci: string): { from: string; to: string; promotion?: PromotionPiece } | null {
  const m = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/.exec(uci);
  return m ? { from: m[1], to: m[2], promotion: m[3] as PromotionPiece | undefined } : null;
}

/** What a legal move does, read from the board. Null if the move is not legal in the position. */
export function describeMove(fenBefore: string, uci: string, rules: RulesEngine): MoveFacts | null {
  const mv = parseUci(uci);
  if (!mv) return null;
  const board = parsePlacement(fenBefore);
  const mover = board.get(mv.from);
  if (!mover) return null;
  const res = rules.play(fenBefore, mv);
  if (!res) return null;
  const target = board.get(mv.to);
  let captured: PieceType | null = target && target.color !== mover.color ? target.type : null;
  if (!captured && mover.type === 'p' && mv.from[0] !== mv.to[0]) captured = 'p'; // en passant
  const castle = res.san.startsWith('O-O-O') ? 'queenside' : res.san.startsWith('O-O') ? 'kingside' : null;
  const developsPiece =
    (mover.type === 'n' || mover.type === 'b') && HOME[mover.color][mover.type].includes(mv.from) && !HOME[mover.color][mover.type].includes(mv.to);
  return {
    uci: res.uci,
    san: res.san,
    fenAfter: res.fenAfter,
    color: mover.color,
    piece: mover.type,
    from: mv.from,
    to: mv.to,
    captured,
    isCheck: res.san.endsWith('+') || res.san.endsWith('#'),
    isMate: res.san.endsWith('#'),
    castle,
    promotion: mv.promotion ?? null,
    developsPiece,
  };
}

export interface TraceStep {
  ply: number;
  color: Color;
  san: string;
  uci: string;
  piece: PieceType;
  captured: PieceType | null;
}

export interface Trace {
  steps: TraceStep[];
  /** Position after each half-move of the line. */
  fens: string[];
  /** Material change for the side that moves first, after each half-move (positive = they gained). */
  nets: number[];
  /** Change in the starting side's material at the settled point (positive = they gained). */
  net: number;
  /** True when the line ends after complete exchanges (an even number of plies). */
  settled: boolean;
  /** How many plies the net figure covers. */
  pliesCounted: number;
}

/**
 * Follows an engine line from `fen` and tracks material from the point of view of the side that
 * moves first. The figure is read after an even number of plies (so recaptures are included).
 */
export function traceLine(fen: string, pv: string[], maxPlies: number, rules: RulesEngine): Trace {
  const startColor: Color = fen.split(' ')[1] === 'b' ? 'b' : 'w';
  const sign = startColor === 'w' ? 1 : -1;
  const base = materialBalance(fen);
  const steps: TraceStep[] = [];
  const nets: number[] = [];
  const fens: string[] = [];
  let cur = fen;
  for (let i = 0; i < Math.min(pv.length, maxPlies); i++) {
    const facts = describeMove(cur, pv[i], rules);
    if (!facts) break;
    steps.push({ ply: i + 1, color: facts.color, san: facts.san, uci: facts.uci, piece: facts.piece, captured: facts.captured });
    cur = facts.fenAfter;
    fens.push(cur);
    let bal = materialBalance(cur);
    if (facts.promotion) bal += 0; // promotion changes the count itself; materialBalance already reflects it
    nets.push((bal - base) * sign);
  }
  if (steps.length === 0) return { steps, fens: [], nets: [], net: 0, settled: true, pliesCounted: 0 };
  const evenEnd = steps.length - (steps.length % 2);
  const counted = evenEnd >= 2 ? evenEnd : steps.length;
  return { steps, fens, nets, net: nets[counted - 1], settled: counted % 2 === 0, pliesCounted: counted };
}

export interface Attack {
  attacker: PieceType;
  attackerSquare: string;
  victim: PieceType;
  victimSquare: string;
  san: string;
}

function withTurn(fen: string, side: Color): string {
  const parts = fen.trim().split(/\s+/);
  parts[1] = side;
  parts[3] = '-'; // an en passant square would no longer make sense
  return parts.join(' ');
}

/**
 * Captures that `side` could make right now if it were its turn (a "what is attacked" view).
 * Skipped (returns []) when the position would be illegal after switching the turn,
 * i.e. when the other side is currently in check.
 */
export function attacksBy(fen: string, side: Color, rules: RulesEngine): Attack[] {
  const turn: Color = fen.split(' ')[1] === 'b' ? 'b' : 'w';
  let probe = fen;
  if (turn !== side) {
    if (rules.status(fen).inCheck) return [];
    probe = withTurn(fen, side);
  }
  const board = parsePlacement(fen);
  const out: Attack[] = [];
  for (const m of rules.legalMoves(probe)) {
    const mover: BoardPiece | undefined = board.get(m.from);
    const target = board.get(m.to);
    if (!mover || !target || target.color === side) continue;
    if (m.promotion && m.promotion !== 'q') continue; // list each capture once
    out.push({ attacker: mover.type, attackerSquare: m.from, victim: target.type, victimSquare: m.to, san: m.san });
  }
  return out;
}

/** Enemy pieces cheaper than a queen that can capture `owner`'s queen right now. */
export function queenAttackers(fen: string, owner: Color, rules: RulesEngine): Attack[] {
  const enemy: Color = owner === 'w' ? 'b' : 'w';
  return attacksBy(fen, enemy, rules).filter((a) => a.victim === 'q' && PIECE_VALUES[a.attacker] < PIECE_VALUES.q);
}

export function pointsPhrase(points: number): string {
  const n = Math.round(points);
  if (n === 1) return 'a pawn';
  if (n === 2) return 'two pawns';
  if (n === 3) return 'a piece (about 3 points)';
  if (n === 5) return 'a rook (about 5 points)';
  if (n === 9) return 'a queen (about 9 points)';
  return `about ${n} points of material`;
}
