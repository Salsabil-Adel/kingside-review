import type { AnalysisSnapshot } from './UciEngine';

/**
 * Remembers finished engine analyses so stepping back and forth, or judging a move whose
 * "before" position was just analysed, does not repeat work. Only complete searches are stored,
 * keyed by position; a deeper / wider result can answer a shallower request.
 */
export class AnalysisCache {
  private readonly map = new Map<string, Array<{ depth: number; snapshot: AnalysisSnapshot }>>();
  private readonly limit: number;

  constructor(limit = 400) {
    this.limit = limit;
  }

  get(fen: string, depth: number, lines: number): AnalysisSnapshot | null {
    const entries = this.map.get(fen);
    if (!entries) return null;
    const hit = entries.find((e) => e.depth >= depth && e.snapshot.lines.length >= lines);
    if (!hit) return null;
    this.map.delete(fen); // refresh its place (most recently used last)
    this.map.set(fen, entries);
    return hit.snapshot;
  }

  /** `depth` is the depth that was REQUESTED for the search (not necessarily the one reported). */
  set(fen: string, depth: number, snapshot: AnalysisSnapshot): void {
    if (snapshot.lines.length === 0) return;
    const entries = (this.map.get(fen) ?? []).filter((e) => !(e.depth <= depth && e.snapshot.lines.length <= snapshot.lines.length));
    entries.push({ depth, snapshot });
    this.map.delete(fen);
    this.map.set(fen, entries);
    while (this.map.size > this.limit) {
      const oldest = this.map.keys().next().value;
      if (oldest === undefined) break;
      this.map.delete(oldest);
    }
  }

  get size(): number {
    return this.map.size;
  }

  clear(): void {
    this.map.clear();
  }
}
