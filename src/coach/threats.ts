import { parsePlacement } from '../board/fen';
import type { RulesEngine } from '../rules/types';
import { PIECE_VALUES } from './moveFacts';
import type { Color, PieceType } from './types';

export interface Threat {
  victim: PieceType;
  victimSquare: string;
  /** The piece that would capture first (the least valuable one that legally can). */
  attacker: PieceType;
  attackerSquare: string;
  captureSan: string;
  /** Net material (in pawns) the capturing side wins by playing out the exchanges on that square. */
  gain: number;
  /** True when, after the first capture, the owner has no way to recapture on that square. */
  undefended: boolean;
}

const sortValue = (t: PieceType) => (t === 'k' ? 100 : PIECE_VALUES[t]);

/**
 * Static exchange on one square, using real legal moves (so pins and checks are respected).
 * The side to move may capture on `square` with its cheapest legal attacker, then the other side
 * may recapture, and so on. Returns the best net material the side to move can gain (never below 0,
 * because it can simply decline to capture).
 */
export function exchangeGain(fen: string, square: string, rules: RulesEngine, maxPlies = 8): number {
  if (maxPlies <= 0) return 0;
  const board = parsePlacement(fen);
  const target = board.get(square);
  if (!target) return 0;
  const caps = rules
    .legalMoves(fen)
    .filter((m) => m.to === square && board.has(m.from) && (!m.promotion || m.promotion === 'q'))
    .sort((a, b) => sortValue(board.get(a.from)!.type) - sortValue(board.get(b.from)!.type));
  if (caps.length === 0) return 0;
  const m = caps[0];
  const res = rules.play(fen, { from: m.from, to: m.to, promotion: m.promotion });
  if (!res) return 0;
  const gain = PIECE_VALUES[target.type] - exchangeGain(res.fenAfter, square, rules, maxPlies - 1);
  return Math.max(0, gain);
}

function withTurn(fen: string, side: Color): string {
  const parts = fen.trim().split(/\s+/);
  parts[1] = side;
  parts[3] = '-';
  return parts.join(' ');
}

/**
 * The pieces of `owner` (never the king) that the other side could win material from right now,
 * if it were its turn. Returns null when that cannot be assessed (the side to move is in check, so
 * handing the turn over would not be a legal position). null means "I cannot tell", while an empty
 * list means "nothing can be won".
 */
export function threatsAgainst(fen: string, owner: Color, rules: RulesEngine): Threat[] | null {
  const capturer: Color = owner === 'w' ? 'b' : 'w';
  const turn: Color = fen.split(' ')[1] === 'b' ? 'b' : 'w';
  let probe = fen;
  if (turn !== capturer) {
    if (rules.status(fen).inCheck) return null;
    probe = withTurn(fen, capturer);
  }
  const board = parsePlacement(probe);
  const moves = rules.legalMoves(probe);
  const out: Threat[] = [];
  for (const [square, piece] of board) {
    if (piece.color !== owner || piece.type === 'k') continue;
    const caps = moves.filter((m) => m.to === square && board.has(m.from) && (!m.promotion || m.promotion === 'q'));
    if (caps.length === 0) continue;
    const gain = exchangeGain(probe, square, rules);
    if (gain < 1) continue;
    caps.sort((a, b) => sortValue(board.get(a.from)!.type) - sortValue(board.get(b.from)!.type));
    const first = caps[0];
    const after = rules.play(probe, { from: first.from, to: first.to, promotion: first.promotion });
    const undefended = after ? !rules.legalMoves(after.fenAfter).some((m) => m.to === square) : false;
    out.push({
      victim: piece.type,
      victimSquare: square,
      attacker: board.get(first.from)!.type,
      attackerSquare: first.from,
      captureSan: first.san,
      gain,
      undefended,
    });
  }
  return out.sort((a, b) => PIECE_VALUES[b.victim] - PIECE_VALUES[a.victim] || b.gain - a.gain || a.victimSquare.localeCompare(b.victimSquare));
}
