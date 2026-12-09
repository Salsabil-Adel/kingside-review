import type { GameResult, ImportedGame } from './types';

/** "2024-01-15T12:34:56Z" or "2024-01-15" -> "15 Jan 2024". Never throws. */
export function formatPlayedAt(iso: string | null): string {
  if (!iso) return 'Unknown date';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return 'Unknown date';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const month = months[Number(m[2]) - 1];
  if (!month) return 'Unknown date';
  return `${Number(m[3])} ${month} ${m[1]}`;
}

export function formatResult(result: GameResult): string {
  switch (result) {
    case '1-0':
      return '1–0';
    case '0-1':
      return '0–1';
    case '1/2-1/2':
      return '½–½';
    default:
      return 'unfinished';
  }
}

export function monthName(month: number): string {
  const names = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  return names[month - 1] ?? String(month);
}

export type UserOutcome = 'win' | 'loss' | 'draw' | 'unfinished';

/** Which side the given username played (case-insensitive), or null if neither. */
export function userSide(game: ImportedGame, username: string | null): 'w' | 'b' | null {
  if (!username) return null;
  const u = username.toLowerCase();
  if (game.white.username.toLowerCase() === u) return 'w';
  if (game.black.username.toLowerCase() === u) return 'b';
  return null;
}

export function userOutcome(game: ImportedGame, username: string | null): UserOutcome | null {
  const side = userSide(game, username);
  if (!side) return null;
  if (game.result === '*') return 'unfinished';
  if (game.result === '1/2-1/2') return 'draw';
  const whiteWon = game.result === '1-0';
  return whiteWon === (side === 'w') ? 'win' : 'loss';
}

/** Unix seconds -> "15 Jan 2024" (UTC). Returns "Unknown" for missing/invalid values. */
export function formatUnixDate(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return 'Unknown';
  const d = new Date(seconds * 1000);
  if (Number.isNaN(d.getTime())) return 'Unknown';
  return formatPlayedAt(d.toISOString());
}
