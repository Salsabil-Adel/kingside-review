import type { ReactElement } from 'react';
import type { BoardPiece } from './fen';

/**
 * Original, simple piece artwork (drawn for this project). Each piece lives in a
 * 45x45 box. White pieces are light with a dark outline; black pieces are dark with a light outline.
 */
interface Ink {
  fill: string;
  stroke: string;
}

const SHAPES: Record<BoardPiece['type'], (ink: Ink) => ReactElement> = {
  p: () => (
    <>
      <circle cx="22.5" cy="14" r="6.5" />
      <path d="M15 35 C15 28 18.5 24.5 22.5 24.5 C26.5 24.5 30 28 30 35 Z" />
      <rect x="12" y="35" width="21" height="4.5" rx="2" />
    </>
  ),
  r: () => <path d="M12 39 V34 H15 V21 H12 V9 H17 V13.5 H20 V9 H25 V13.5 H28 V9 H33 V21 H30 V34 H33 V39 Z" />,
  n: (ink) => (
    <>
      <path d="M13.5 39 C13.5 31 15.5 25 20 21 C17 20 14.5 22 12.5 25 L9.5 22.5 C11.5 17 15.5 12 21 10 L22 6.5 L25.5 10 C31.5 12 35 19 35 28 C35 32 34 36 34 39 Z" />
      <circle cx="23" cy="15.5" r="1.4" fill={ink.stroke} stroke="none" />
    </>
  ),
  b: (ink) => (
    <>
      <circle cx="22.5" cy="8.5" r="3.2" />
      <path d="M22.5 12 C17 16 14.5 20 14.5 24.5 C14.5 27.5 16.5 29.5 18.5 30.5 L18.5 33 H26.5 V30.5 C28.5 29.5 30.5 27.5 30.5 24.5 C30.5 20 28 16 22.5 12 Z" />
      <rect x="12.5" y="33" width="20" height="5" rx="2" />
      <path d="M19.5 20 L25.5 20 M22.5 17 L22.5 23" fill="none" stroke={ink.stroke} />
    </>
  ),
  q: () => (
    <>
      <path d="M9.5 36 L7.5 15 L15.5 25 L18.5 10.5 L22.5 23 L26.5 10.5 L29.5 25 L37.5 15 L35.5 36 Z" />
      <rect x="9.5" y="36" width="26" height="4" rx="2" />
      <circle cx="7.5" cy="13.5" r="2.4" />
      <circle cx="18.5" cy="8.5" r="2.4" />
      <circle cx="26.5" cy="8.5" r="2.4" />
      <circle cx="37.5" cy="13.5" r="2.4" />
    </>
  ),
  k: (ink) => (
    <>
      <path d="M22.5 4 V14 M18 8.5 H27" fill="none" stroke={ink.stroke} strokeWidth="5.4" strokeLinecap="butt" />
      <path d="M22.5 5 V13 M19 8.5 H26" fill="none" stroke={ink.fill} strokeWidth="2.4" strokeLinecap="butt" />
      <path d="M12.5 36 C12.5 28 15 22.5 22.5 20 C30 22.5 32.5 28 32.5 36 Z" />
      <path d="M13.5 24 C11 17 18.5 14 22.5 19 C26.5 14 34 17 31.5 24 Z" />
      <rect x="10.5" y="36" width="24" height="4.5" rx="2" />
    </>
  ),
};

export function pieceId(p: BoardPiece): string {
  return `ksr-piece-${p.color}${p.type}`;
}

const COLORS = {
  w: { fill: '#f8fafc', stroke: '#1e293b' },
  b: { fill: '#1e293b', stroke: '#e2e8f0' },
};

/** Put once inside the board's <svg>. */
export function PieceDefs() {
  const types: BoardPiece['type'][] = ['p', 'n', 'b', 'r', 'q', 'k'];
  return (
    <defs>
      {(['w', 'b'] as const).flatMap((color) =>
        types.map((type) => (
          <symbol key={color + type} id={pieceId({ color, type })} viewBox="0 0 45 45">
            <g fill={COLORS[color].fill} stroke={COLORS[color].stroke} strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round">
              {SHAPES[type](COLORS[color])}
            </g>
          </symbol>
        )),
      )}
    </defs>
  );
}
