/**
 * An independent, simple chess rules implementation used ONLY by tests and the
 * sandbox browser check. It is NOT shipped in the app (the app uses chess.js).
 * It is trusted only because tests/offline/referenceRules.test.ts proves it with
 * perft (the standard move-generator check) and with real game fixtures.
 */
import type { LegalMove, PositionStatus, PromotionPiece, RulesEngine } from '../../src/rules/types';
import type { MoveValidator, ReplayResult } from '../../src/services/pgn/validator';

interface Pos {
  board: string[]; // 64 squares, index = row*8+col, row 0 = rank 8, col 0 = file a. '' = empty
  turn: 'w' | 'b';
  castling: string; // subset of "KQkq"
  ep: number; // index or -1
  half: number;
  full: number;
}
interface Mv {
  from: number;
  to: number;
  promo?: PromotionPiece;
  castle?: 'K' | 'Q';
  ep?: boolean;
  double?: boolean;
}

const isWhite = (p: string) => p !== '' && p === p.toUpperCase();
const colorOf = (p: string): 'w' | 'b' => (isWhite(p) ? 'w' : 'b');
const sqName = (i: number) => 'abcdefgh'[i % 8] + String(8 - Math.floor(i / 8));
const sqIndex = (s: string) => (8 - Number(s[1])) * 8 + 'abcdefgh'.indexOf(s[0]);

export function parseFen(fen: string): Pos {
  const parts = fen.trim().split(/\s+/);
  if (parts.length < 4) throw new Error('bad fen');
  const board: string[] = [];
  const rows = parts[0].split('/');
  if (rows.length !== 8) throw new Error('bad fen');
  for (const row of rows) {
    let n = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) {
        for (let k = 0; k < Number(ch); k++) board.push('');
        n += Number(ch);
      } else {
        board.push(ch);
        n++;
      }
    }
    if (n !== 8) throw new Error('bad fen');
  }
  return {
    board,
    turn: parts[1] === 'b' ? 'b' : 'w',
    castling: parts[2] === '-' ? '' : parts[2],
    ep: parts[3] === '-' ? -1 : sqIndex(parts[3]),
    half: Number(parts[4] ?? 0) || 0,
    full: Number(parts[5] ?? 1) || 1,
  };
}

export function toFen(p: Pos): string {
  const rows: string[] = [];
  for (let r = 0; r < 8; r++) {
    let s = '';
    let empty = 0;
    for (let c = 0; c < 8; c++) {
      const piece = p.board[r * 8 + c];
      if (piece === '') empty++;
      else {
        if (empty) s += empty;
        empty = 0;
        s += piece;
      }
    }
    if (empty) s += empty;
    rows.push(s);
  }
  return `${rows.join('/')} ${p.turn} ${p.castling || '-'} ${p.ep >= 0 ? sqName(p.ep) : '-'} ${p.half} ${p.full}`;
}

const KNIGHT = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
const KING = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const ORTHO = [[-1, 0], [1, 0], [0, -1], [0, 1]];

function attacked(p: Pos, target: number, by: 'w' | 'b'): boolean {
  const tr = Math.floor(target / 8);
  const tc = target % 8;
  const at = (r: number, c: number) => (r < 0 || r > 7 || c < 0 || c > 7 ? null : p.board[r * 8 + c]);
  const P = by === 'w' ? 'P' : 'p';
  const pr = by === 'w' ? tr + 1 : tr - 1; // a pawn of `by` attacks from the row below/above
  if (at(pr, tc - 1) === P || at(pr, tc + 1) === P) return true;
  const N = by === 'w' ? 'N' : 'n';
  for (const [dr, dc] of KNIGHT) if (at(tr + dr, tc + dc) === N) return true;
  const K = by === 'w' ? 'K' : 'k';
  for (const [dr, dc] of KING) if (at(tr + dr, tc + dc) === K) return true;
  const slide = (dirs: number[][], a: string, b: string) => {
    for (const [dr, dc] of dirs) {
      let r = tr + dr;
      let c = tc + dc;
      while (r >= 0 && r < 8 && c >= 0 && c < 8) {
        const piece = p.board[r * 8 + c];
        if (piece !== '') {
          if (piece === a || piece === b) return true;
          break;
        }
        r += dr;
        c += dc;
      }
    }
    return false;
  };
  const u = (ch: string) => (by === 'w' ? ch.toUpperCase() : ch);
  return slide(DIAG, u('b'), u('q')) || slide(ORTHO, u('r'), u('q'));
}

function kingSquare(p: Pos, color: 'w' | 'b'): number {
  return p.board.indexOf(color === 'w' ? 'K' : 'k');
}

function pseudoMoves(p: Pos): Mv[] {
  const out: Mv[] = [];
  const me = p.turn;
  const enemy = me === 'w' ? 'b' : 'w';
  for (let from = 0; from < 64; from++) {
    const piece = p.board[from];
    if (piece === '' || colorOf(piece) !== me) continue;
    const r = Math.floor(from / 8);
    const c = from % 8;
    const type = piece.toLowerCase();
    const add = (to: number, extra: Partial<Mv> = {}) => out.push({ from, to, ...extra });
    const inside = (rr: number, cc: number) => rr >= 0 && rr < 8 && cc >= 0 && cc < 8;
    if (type === 'p') {
      const dir = me === 'w' ? -1 : 1;
      const startRow = me === 'w' ? 6 : 1;
      const lastRow = me === 'w' ? 0 : 7;
      const push = (to: number, extra: Partial<Mv> = {}) => {
        if (Math.floor(to / 8) === lastRow) for (const promo of ['q', 'r', 'b', 'n'] as const) add(to, { ...extra, promo });
        else add(to, extra);
      };
      if (inside(r + dir, c) && p.board[(r + dir) * 8 + c] === '') {
        push((r + dir) * 8 + c);
        if (r === startRow && p.board[(r + 2 * dir) * 8 + c] === '') add((r + 2 * dir) * 8 + c, { double: true });
      }
      for (const dc of [-1, 1]) {
        if (!inside(r + dir, c + dc)) continue;
        const to = (r + dir) * 8 + c + dc;
        if (p.board[to] !== '' && colorOf(p.board[to]) === enemy) push(to);
        else if (to === p.ep) add(to, { ep: true });
      }
    } else if (type === 'n' || type === 'k') {
      for (const [dr, dc] of type === 'n' ? KNIGHT : KING) {
        if (!inside(r + dr, c + dc)) continue;
        const to = (r + dr) * 8 + c + dc;
        if (p.board[to] === '' || colorOf(p.board[to]) === enemy) add(to);
      }
      if (type === 'k') {
        const row = me === 'w' ? 7 : 0;
        if (from === row * 8 + 4 && !attacked(p, from, enemy)) {
          const ks = me === 'w' ? 'K' : 'k';
          const qs = me === 'w' ? 'Q' : 'q';
          const rook = me === 'w' ? 'R' : 'r';
          if (p.castling.includes(ks) && p.board[row * 8 + 7] === rook && p.board[row * 8 + 5] === '' && p.board[row * 8 + 6] === '' && !attacked(p, row * 8 + 5, enemy)) {
            add(row * 8 + 6, { castle: 'K' });
          }
          if (p.castling.includes(qs) && p.board[row * 8] === rook && p.board[row * 8 + 1] === '' && p.board[row * 8 + 2] === '' && p.board[row * 8 + 3] === '' && !attacked(p, row * 8 + 3, enemy)) {
            add(row * 8 + 2, { castle: 'Q' });
          }
        }
      }
    } else {
      const dirs = type === 'b' ? DIAG : type === 'r' ? ORTHO : [...DIAG, ...ORTHO];
      for (const [dr, dc] of dirs) {
        let rr = r + dr;
        let cc = c + dc;
        while (inside(rr, cc)) {
          const to = rr * 8 + cc;
          if (p.board[to] === '') add(to);
          else {
            if (colorOf(p.board[to]) === enemy) add(to);
            break;
          }
          rr += dr;
          cc += dc;
        }
      }
    }
  }
  return out;
}

function apply(p: Pos, m: Mv): Pos {
  const board = [...p.board];
  const piece = board[m.from];
  const captured = board[m.to];
  board[m.to] = piece;
  board[m.from] = '';
  if (m.ep) board[m.to + (p.turn === 'w' ? 8 : -8)] = '';
  if (m.promo) board[m.to] = p.turn === 'w' ? m.promo.toUpperCase() : m.promo;
  if (m.castle) {
    const row = p.turn === 'w' ? 7 : 0;
    if (m.castle === 'K') {
      board[row * 8 + 5] = board[row * 8 + 7];
      board[row * 8 + 7] = '';
    } else {
      board[row * 8 + 3] = board[row * 8];
      board[row * 8] = '';
    }
  }
  let castling = p.castling;
  const strip = (chars: string) => {
    for (const ch of chars) castling = castling.replace(ch, '');
  };
  if (piece === 'K') strip('KQ');
  if (piece === 'k') strip('kq');
  for (const [sq, ch] of [[63, 'K'], [56, 'Q'], [7, 'k'], [0, 'q']] as const) if (m.from === sq || m.to === sq) strip(ch);
  const isPawn = piece.toLowerCase() === 'p';
  return {
    board,
    turn: p.turn === 'w' ? 'b' : 'w',
    castling,
    ep: m.double ? (m.from + m.to) / 2 : -1,
    half: isPawn || captured !== '' || m.ep ? 0 : p.half + 1,
    full: p.turn === 'b' ? p.full + 1 : p.full,
  };
}

function legal(p: Pos): Mv[] {
  return pseudoMoves(p).filter((m) => {
    const next = apply(p, m);
    return !attacked(next, kingSquare(next, p.turn), next.turn);
  });
}

const inCheck = (p: Pos) => attacked(p, kingSquare(p, p.turn), p.turn === 'w' ? 'b' : 'w');
const uciOf = (m: Mv) => sqName(m.from) + sqName(m.to) + (m.promo ?? '');

function sanOf(p: Pos, m: Mv, all: Mv[]): string {
  let san: string;
  const piece = p.board[m.from];
  const type = piece.toLowerCase();
  if (m.castle) san = m.castle === 'K' ? 'O-O' : 'O-O-O';
  else {
    const capture = p.board[m.to] !== '' || m.ep;
    if (type === 'p') {
      san = (capture ? sqName(m.from)[0] + 'x' : '') + sqName(m.to) + (m.promo ? '=' + m.promo.toUpperCase() : '');
    } else {
      const others = all.filter((o) => o !== m && o.to === m.to && p.board[o.from] === piece);
      let dis = '';
      if (others.length) {
        const sameFile = others.some((o) => o.from % 8 === m.from % 8);
        const sameRank = others.some((o) => Math.floor(o.from / 8) === Math.floor(m.from / 8));
        if (!sameFile) dis = sqName(m.from)[0];
        else if (!sameRank) dis = sqName(m.from)[1];
        else dis = sqName(m.from);
      }
      san = type.toUpperCase() + dis + (capture ? 'x' : '') + sqName(m.to);
    }
  }
  const next = apply(p, m);
  if (inCheck(next)) san += legal(next).length === 0 ? '#' : '+';
  return san;
}

function insufficient(p: Pos): boolean {
  const pieces = p.board.filter((x) => x !== '' && x.toLowerCase() !== 'k').map((x) => x.toLowerCase());
  return pieces.length === 0 || (pieces.length === 1 && (pieces[0] === 'n' || pieces[0] === 'b'));
}

export function perft(fen: string, depth: number): number {
  const walk = (p: Pos, d: number): number => {
    const moves = legal(p);
    if (d === 1) return moves.length;
    let n = 0;
    for (const m of moves) n += walk(apply(p, m), d - 1);
    return n;
  };
  return depth === 0 ? 1 : walk(parseFen(fen), depth);
}

function toLegalMoves(p: Pos): LegalMove[] {
  const all = legal(p);
  return all.map((m) => ({ from: sqName(m.from), to: sqName(m.to), promotion: m.promo, san: sanOf(p, m, all), uci: uciOf(m) }));
}

export const referenceRules: RulesEngine = {
  legalMoves(fen) {
    try {
      return toLegalMoves(parseFen(fen));
    } catch {
      return [];
    }
  },
  play(fen, move) {
    try {
      const p = parseFen(fen);
      const all = legal(p);
      const m = all.find((x) => sqName(x.from) === move.from && sqName(x.to) === move.to && (x.promo ?? undefined) === (move.promotion ?? undefined));
      if (!m) return null;
      return { san: sanOf(p, m, all), uci: uciOf(m), fenAfter: toFen(apply(p, m)) };
    } catch {
      return null;
    }
  },
  status(fen): PositionStatus {
    try {
      const p = parseFen(fen);
      const n = legal(p).length;
      const check = inCheck(p);
      const checkmate = n === 0 && check;
      const stalemate = n === 0 && !check;
      const draw = !checkmate && !stalemate && (insufficient(p) || p.half >= 100);
      return { turn: p.turn, inCheck: check, checkmate, stalemate, draw, gameOver: checkmate || stalemate || draw };
    } catch {
      return { turn: 'w', inCheck: false, checkmate: false, stalemate: false, draw: false, gameOver: false };
    }
  },
  uciLineToSan(fen, uciMoves) {
    const out: string[] = [];
    try {
      let p = parseFen(fen);
      for (const uci of uciMoves) {
        const all = legal(p);
        const m = all.find((x) => uciOf(x) === uci);
        if (!m) break;
        out.push(sanOf(p, m, all));
        p = apply(p, m);
      }
    } catch {
      /* return what we have */
    }
    return out;
  },
};

/** A MoveValidator built on the reference rules: replays SAN lists using real legality. */
export const referenceValidator: MoveValidator = {
  replay(sanMoves, initialFen): ReplayResult {
    const start = initialFen ?? 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    let p: Pos;
    try {
      p = parseFen(start);
    } catch {
      return { ok: false, moves: [], error: { ply: 0, san: '', message: 'The starting position (FEN) is not valid.' }, finalFen: null, outcome: 'ongoing' };
    }
    const moves = [];
    for (let i = 0; i < sanMoves.length; i++) {
      const all = legal(p);
      const wanted = sanMoves[i].replace(/[+#]$/, '');
      const m = all.find((x) => sanOf(p, x, all).replace(/[+#]$/, '') === wanted);
      if (!m) {
        return { ok: false, moves, error: { ply: i + 1, san: sanMoves[i], message: 'not legal' }, finalFen: toFen(p), outcome: 'ongoing' };
      }
      moves.push({ san: sanOf(p, m, all), uci: uciOf(m), fenAfter: toFen(apply(p, m)) });
      p = apply(p, m);
    }
    const n = legal(p).length;
    const outcome = n === 0 ? (inCheck(p) ? 'checkmate' : 'stalemate') : insufficient(p) || p.half >= 100 ? 'draw' : 'ongoing';
    return { ok: true, moves, finalFen: toFen(p), outcome };
  },
};
