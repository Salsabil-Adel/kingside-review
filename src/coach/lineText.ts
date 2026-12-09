import { formatSanLine } from '../board/fen';
import { mv } from './markers';
import type { Trace } from './moveFacts';

/** An engine line as text with move numbers, each move wrapped for styling: "3... ⟦Nxe5⟧ 4. ⟦d4⟧". */
export function lineText(fen: string, trace: Trace | null, maxPlies = 4): string {
  if (!trace) return '';
  const sans = trace.steps.slice(0, maxPlies).map((s) => s.san);
  const plain = formatSanLine(fen, sans);
  let i = 0;
  return plain.replace(/(?:O-O-O|O-O|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?[+#]?)(?=\s|$)/g, (m) => (sans[i] === m ? (i++, mv(m)) : m));
}
