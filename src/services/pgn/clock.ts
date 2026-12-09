/** Reads the [%clk h:mm:ss.f] command that Chess.com and Lichess put in PGN comments. */
export function parseClockMs(comment: string | null | undefined): number | null {
  if (!comment) return null;
  const m = /\[%clk\s+([0-9:.]+)\s*\]/.exec(comment);
  if (!m) return null;
  const parts = m[1].split(':');
  if (parts.length < 1 || parts.length > 3) return null;
  let seconds = 0;
  for (const p of parts) {
    if (!/^\d+(\.\d+)?$/.test(p)) return null;
    seconds = seconds * 60 + Number(p);
  }
  return Math.round(seconds * 1000);
}

/** The human-written part of a comment, with [%...] commands removed. */
export function stripCommands(comment: string | null | undefined): string | null {
  if (!comment) return null;
  const cleaned = comment.replace(/\[%[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();
  return cleaned === '' ? null : cleaned;
}

export function formatClock(ms: number | null): string {
  if (ms === null) return '';
  const totalTenths = Math.floor(ms / 100);
  const h = Math.floor(totalTenths / 36000);
  const m = Math.floor((totalTenths % 36000) / 600);
  const s = Math.floor((totalTenths % 600) / 10);
  const tenth = totalTenths % 10;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  const ss = String(s).padStart(2, '0');
  const base = h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  return h === 0 && m === 0 && s < 20 ? `${base}.${tenth}` : base;
}
