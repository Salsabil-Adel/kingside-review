import type { TimeCategory, TimeControlInfo } from './types';

/**
 * Time-control classification used when no explicit category is supplied
 * (manual PGN imports). Based on "estimated duration" = base + 40 x increment,
 * the same idea chess sites use:
 *
 *   under 3 min   -> bullet
 *   3 to <10 min  -> blitz
 *   10 to <60 min -> rapid
 *   60 min or more -> classical
 *
 * Chess.com games carry their own time_class, which takes priority.
 */
export const CATEGORY_THRESHOLDS = { bulletBelow: 180, blitzBelow: 600, rapidBelow: 3600 } as const;

const UNKNOWN: TimeControlInfo = {
  raw: null,
  baseSeconds: null,
  incrementSeconds: null,
  daysPerMove: null,
  category: 'unknown',
  label: 'Unknown',
};

export function categoryFromSeconds(base: number, increment: number): TimeCategory {
  const estimated = base + 40 * increment;
  if (estimated < CATEGORY_THRESHOLDS.bulletBelow) return 'bullet';
  if (estimated < CATEGORY_THRESHOLDS.blitzBelow) return 'blitz';
  if (estimated < CATEGORY_THRESHOLDS.rapidBelow) return 'rapid';
  return 'classical';
}

export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  if (seconds % 60 === 0) {
    const m = seconds / 60;
    if (m >= 60 && m % 60 === 0) return `${m / 60} h`;
    return `${m} min`;
  }
  const m = Math.floor(seconds / 60);
  return `${m} min ${seconds % 60} s`;
}

/** Parses PGN-style TimeControl values: "600", "600+5", "1/86400", "40/7200:900", "-", "?" */
export function parseTimeControl(raw: string | null | undefined): TimeControlInfo {
  const value = (raw ?? '').trim();
  if (value === '' || value === '-' || value === '?') return { ...UNKNOWN };

  // Daily / correspondence: "moves/seconds", e.g. "1/86400" = 1 move per day.
  const daily = /^(\d+)\/(\d+)$/.exec(value);
  if (daily) {
    const moves = Number(daily[1]);
    const seconds = Number(daily[2]);
    if (moves > 0 && seconds > 0) {
      const days = seconds / 86400 / moves;
      const rounded = Math.round(days * 100) / 100;
      return {
        raw: value,
        baseSeconds: null,
        incrementSeconds: null,
        daysPerMove: rounded,
        category: 'daily',
        label: `${rounded} ${rounded === 1 ? 'day' : 'days'} per move`,
      };
    }
  }

  // Multi-stage, e.g. "40/7200:900". Classify by the first stage's time.
  if (value.includes(':')) {
    const first = value.split(':')[0];
    const stage = /^(?:\d+\/)?(\d+)$/.exec(first);
    if (stage) {
      const base = Number(stage[1]);
      return {
        raw: value,
        baseSeconds: base,
        incrementSeconds: null,
        daysPerMove: null,
        category: categoryFromSeconds(base, 0),
        label: `${value} (multi-stage)`,
      };
    }
    return { ...UNKNOWN, raw: value, label: value };
  }

  const simple = /^(\d+)(?:\+(\d+))?$/.exec(value);
  if (simple) {
    const base = Number(simple[1]);
    const inc = simple[2] ? Number(simple[2]) : 0;
    const label = inc > 0 ? `${formatDuration(base)} + ${formatDuration(inc)}` : formatDuration(base);
    return {
      raw: value,
      baseSeconds: base,
      incrementSeconds: inc,
      daysPerMove: null,
      category: categoryFromSeconds(base, inc),
      label,
    };
  }

  return { ...UNKNOWN, raw: value, label: value };
}

const CHESSCOM_CLASSES: readonly TimeCategory[] = ['bullet', 'blitz', 'rapid', 'daily'];

/** Chess.com tells us the class directly; trust it over our own estimate. */
export function applyChessComTimeClass(info: TimeControlInfo, timeClass: string | undefined): TimeControlInfo {
  if (timeClass && (CHESSCOM_CLASSES as readonly string[]).includes(timeClass)) {
    return { ...info, category: timeClass as TimeCategory };
  }
  return info;
}
