/**
 * PGN dates are "YYYY.MM.DD" with "?" for unknown parts.
 * Returns:
 *  - "YYYY-MM-DDTHH:MM:SSZ" when a full UTC date + time are given,
 *  - "YYYY-MM-DD" when only a full date is known,
 *  - null when the date is missing or incomplete (we never invent missing parts).
 */
export function parsePgnDateTime(date: string | undefined, time: string | undefined, timeIsUtc: boolean): string | null {
  if (!date) return null;
  const d = /^(\d{4})[.\-/](\d{2})[.\-/](\d{2})$/.exec(date.trim());
  if (!d) return null;
  const [, y, mo, da] = d;
  const month = Number(mo);
  const day = Number(da);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const dateOnly = `${y}-${mo}-${da}`;
  if (timeIsUtc && time) {
    const t = /^(\d{2}):(\d{2}):(\d{2})$/.exec(time.trim());
    if (t && Number(t[1]) < 24 && Number(t[2]) < 60 && Number(t[3]) < 60) {
      return `${dateOnly}T${t[1]}:${t[2]}:${t[3]}Z`;
    }
  }
  return dateOnly;
}
