import { FILES, findKing, isLightSquare, parsePlacement, squareToXY, squaresInDisplayOrder } from './fen';
import { PieceDefs, pieceId } from './pieces';

export interface BoardProps {
  fen: string;
  flipped: boolean;
  lastMove: { from: string; to: string } | null;
  selected: string | null;
  legalTargets: string[];
  /** Squares of an engine-suggested move to draw as an arrow. */
  arrow: { from: string; to: string } | null;
  /** King square to highlight because it is in check. */
  checkSquare: string | null;
  onSquareClick?: (square: string) => void;
}

const SQ = 100;
const LIGHT = '#dbe3ee';
const DARK = '#7b8ca6';

function center(square: string, flipped: boolean): { cx: number; cy: number } {
  const { x, y } = squareToXY(square, flipped);
  return { cx: x * SQ + SQ / 2, cy: y * SQ + SQ / 2 };
}

function Arrow({ from, to, flipped }: { from: string; to: string; flipped: boolean }) {
  const a = center(from, flipped);
  const b = center(to, flipped);
  const dx = b.cx - a.cx;
  const dy = b.cy - a.cy;
  const len = Math.hypot(dx, dy);
  if (len === 0) return null;
  const ux = dx / len;
  const uy = dy / len;
  const head = 34;
  const tipX = b.cx - ux * 8;
  const tipY = b.cy - uy * 8;
  const baseX = tipX - ux * head;
  const baseY = tipY - uy * head;
  const startX = a.cx + ux * 22;
  const startY = a.cy + uy * 22;
  const px = -uy;
  const py = ux;
  return (
    <g data-testid="engine-arrow" opacity="0.85" pointerEvents="none">
      <line x1={startX} y1={startY} x2={baseX} y2={baseY} stroke="#10b981" strokeWidth="15" strokeLinecap="round" />
      <polygon points={`${tipX},${tipY} ${baseX + px * 24},${baseY + py * 24} ${baseX - px * 24},${baseY - py * 24}`} fill="#10b981" />
    </g>
  );
}

export function Board({ fen, flipped, lastMove, selected, legalTargets, arrow, checkSquare, onSquareClick }: BoardProps) {
  const pieces = parsePlacement(fen);
  const squares = squaresInDisplayOrder(flipped);
  const targets = new Set(legalTargets);

  return (
    <svg viewBox={`0 0 ${SQ * 8} ${SQ * 8}`} className="block h-auto w-full select-none" role="group" aria-label="Chessboard" data-testid="board" data-fen={fen}>
      <PieceDefs />
      {squares.map((sq) => {
        const { x, y } = squareToXY(sq, flipped);
        return <rect key={sq} x={x * SQ} y={y * SQ} width={SQ} height={SQ} fill={isLightSquare(sq) ? LIGHT : DARK} />;
      })}

      {lastMove &&
        [lastMove.from, lastMove.to].map((sq) => {
          const { x, y } = squareToXY(sq, flipped);
          return <rect key={`lm-${sq}`} x={x * SQ} y={y * SQ} width={SQ} height={SQ} fill="#facc15" opacity="0.5" data-testid={`last-${sq}`} />;
        })}
      {checkSquare && (() => {
        const { cx, cy } = center(checkSquare, flipped);
        return <circle cx={cx} cy={cy} r={SQ * 0.5} fill="#ef4444" opacity="0.6" data-testid="check-highlight" />;
      })()}
      {selected && (() => {
        const { x, y } = squareToXY(selected, flipped);
        return <rect x={x * SQ} y={y * SQ} width={SQ} height={SQ} fill="#38bdf8" opacity="0.55" data-testid="selected-square" />;
      })()}

      {/* coordinates */}
      {squares.map((sq) => {
        const { x, y } = squareToXY(sq, flipped);
        const color = isLightSquare(sq) ? DARK : LIGHT;
        return (
          <g key={`c-${sq}`} pointerEvents="none" fill={color} fontSize="20" fontWeight="600" fontFamily="ui-sans-serif, system-ui, sans-serif">
            {y === 7 && <text x={x * SQ + SQ - 6} y={y * SQ + SQ - 6} textAnchor="end">{sq[0]}</text>}
            {x === 0 && <text x={x * SQ + 6} y={y * SQ + 22}>{sq[1]}</text>}
          </g>
        );
      })}

      {[...pieces.entries()].map(([sq, piece]) => {
        const { x, y } = squareToXY(sq, flipped);
        return (
          <use
            key={sq}
            href={`#${pieceId(piece)}`}
            x={x * SQ + 5}
            y={y * SQ + 5}
            width={SQ - 10}
            height={SQ - 10}
            pointerEvents="none"
            data-piece={`${piece.color}${piece.type}`}
            data-on={sq}
          />
        );
      })}

      {arrow && <Arrow from={arrow.from} to={arrow.to} flipped={flipped} />}

      {legalTargets.length > 0 &&
        squares
          .filter((sq) => targets.has(sq))
          .map((sq) => {
            const { cx, cy } = center(sq, flipped);
            const occupied = pieces.has(sq);
            return occupied ? (
              <circle key={`t-${sq}`} cx={cx} cy={cy} r={SQ * 0.46} fill="none" stroke="#0f172a" strokeOpacity="0.45" strokeWidth="9" pointerEvents="none" data-testid={`target-${sq}`} />
            ) : (
              <circle key={`t-${sq}`} cx={cx} cy={cy} r={SQ * 0.16} fill="#0f172a" fillOpacity="0.4" pointerEvents="none" data-testid={`target-${sq}`} />
            );
          })}

      {/* click layer */}
      {onSquareClick &&
        squares.map((sq) => {
          const { x, y } = squareToXY(sq, flipped);
          return (
            <rect
              key={`k-${sq}`}
              x={x * SQ}
              y={y * SQ}
              width={SQ}
              height={SQ}
              fill="transparent"
              data-square={sq}
              onClick={() => onSquareClick(sq)}
              style={{ cursor: 'pointer' }}
            />
          );
        })}
      <title>{`Chessboard, ${FILES.length}x8`}</title>
    </svg>
  );
}

export { findKing };
