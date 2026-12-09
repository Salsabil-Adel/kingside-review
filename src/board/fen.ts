export const FILES = 'abcdefgh';
export const STANDARD_START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export interface BoardPiece {
  color: 'w' | 'b';
  type: 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
}

/** FEN piece placement -> map of square name ("e4") to piece. Tolerant of bad input (returns what it can read). */
export function parsePlacement(fen: string): Map<string, BoardPiece> {
  const pieces = new Map<string, BoardPiece>();
  const rows = fen.trim().split(/\s+/)[0]?.split('/') ?? [];
  rows.slice(0, 8).forEach((row, r) => {
    let file = 0;
    for (const ch of row) {
      if (/[1-8]/.test(ch)) file += Number(ch);
      else if (/[pnbrqkPNBRQK]/.test(ch) && file < 8) {
        pieces.set(`${FILES[file]}${8 - r}`, { color: ch === ch.toUpperCase() ? 'w' : 'b', type: ch.toLowerCase() as BoardPiece['type'] });
        file++;
      }
    }
  });
  return pieces;
}

export function sideToMove(fen: string): 'w' | 'b' {
  return fen.trim().split(/\s+/)[1] === 'b' ? 'b' : 'w';
}

export function fullmoveNumber(fen: string): number {
  const n = Number(fen.trim().split(/\s+/)[5]);
  return Number.isInteger(n) && n > 0 ? n : 1;
}

export function findKing(fen: string, color: 'w' | 'b'): string | null {
  for (const [sq, p] of parsePlacement(fen)) if (p.type === 'k' && p.color === color) return sq;
  return null;
}

/** Column/row (0-7) of a square as drawn on screen, taking board orientation into account. */
export function squareToXY(square: string, flipped: boolean): { x: number; y: number } {
  const file = FILES.indexOf(square[0]);
  const rank = Number(square[1]);
  return flipped ? { x: 7 - file, y: rank - 1 } : { x: file, y: 8 - rank };
}

/** Inverse of squareToXY. */
export function xyToSquare(x: number, y: number, flipped: boolean): string {
  return flipped ? `${FILES[7 - x]}${y + 1}` : `${FILES[x]}${8 - y}`;
}

export function isLightSquare(square: string): boolean {
  return (FILES.indexOf(square[0]) + Number(square[1])) % 2 === 0;
}

/** Squares in on-screen order (top-left to bottom-right) for the given orientation. */
export function squaresInDisplayOrder(flipped: boolean): string[] {
  const out: string[] = [];
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) out.push(xyToSquare(x, y, flipped));
  return out;
}

/** "1. Nf3 d5 2. d4" or "1... d5 2. d4" for a list of SAN moves starting from the given position. */
export function formatSanLine(fen: string, sans: string[]): string {
  let turn = sideToMove(fen);
  let n = fullmoveNumber(fen);
  const parts: string[] = [];
  sans.forEach((san, i) => {
    if (turn === 'w') parts.push(`${n}. ${san}`);
    else parts.push(i === 0 ? `${n}... ${san}` : san);
    if (turn === 'b') n++;
    turn = turn === 'w' ? 'b' : 'w';
  });
  return parts.join(' ');
}
