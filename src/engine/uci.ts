/** Parsing of UCI protocol lines (the standard text protocol chess engines speak). */

export interface UciScore {
  kind: 'cp' | 'mate';
  /** Centipawns, or moves-to-mate. Positive = good for the side to move (UCI convention). */
  value: number;
  bound: 'exact' | 'lower' | 'upper';
}

export interface UciInfo {
  depth: number;
  seldepth: number | null;
  multipv: number;
  score: UciScore;
  nodes: number | null;
  nps: number | null;
  timeMs: number | null;
  /** Principal variation as UCI moves, e.g. ["e2e4","e7e5"]. */
  pv: string[];
}

function intOrNull(v: string | undefined): number | null {
  if (v === undefined || !/^-?\d+$/.test(v)) return null;
  return Number(v);
}

/** Parses an "info ..." line. Returns null for lines without depth + score (currmove, info string, ...). */
export function parseInfoLine(line: string): UciInfo | null {
  const t = line.trim().split(/\s+/);
  if (t[0] !== 'info') return null;
  let depth: number | null = null;
  let seldepth: number | null = null;
  let multipv = 1;
  let score: UciScore | null = null;
  let nodes: number | null = null;
  let nps: number | null = null;
  let timeMs: number | null = null;
  let pv: string[] = [];
  for (let i = 1; i < t.length; i++) {
    switch (t[i]) {
      case 'string':
        return null; // free text: ignore the rest
      case 'depth':
        depth = intOrNull(t[++i]);
        break;
      case 'seldepth':
        seldepth = intOrNull(t[++i]);
        break;
      case 'multipv':
        multipv = intOrNull(t[++i]) ?? 1;
        break;
      case 'nodes':
        nodes = intOrNull(t[++i]);
        break;
      case 'nps':
        nps = intOrNull(t[++i]);
        break;
      case 'time':
        timeMs = intOrNull(t[++i]);
        break;
      case 'score': {
        const kind = t[++i];
        const value = intOrNull(t[++i]);
        if ((kind === 'cp' || kind === 'mate') && value !== null) {
          let bound: UciScore['bound'] = 'exact';
          if (t[i + 1] === 'lowerbound') {
            bound = 'lower';
            i++;
          } else if (t[i + 1] === 'upperbound') {
            bound = 'upper';
            i++;
          }
          score = { kind, value, bound };
        }
        break;
      }
      case 'pv':
        pv = t.slice(i + 1).filter((m) => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m));
        i = t.length;
        break;
      default:
        break;
    }
  }
  if (depth === null || score === null) return null;
  return { depth, seldepth, multipv, score, nodes, nps, timeMs, pv };
}

/** "bestmove e2e4 ponder e7e5" -> { move: "e2e4" }. "(none)" / "0000" -> move null. */
export function parseBestMove(line: string): { move: string | null; ponder: string | null } | null {
  const t = line.trim().split(/\s+/);
  if (t[0] !== 'bestmove') return null;
  const move = t[1] && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(t[1]) ? t[1] : null;
  const pi = t.indexOf('ponder');
  const ponder = pi >= 0 && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(t[pi + 1] ?? '') ? t[pi + 1] : null;
  return { move, ponder };
}
