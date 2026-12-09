/**
 * SAN moves inside coach text are wrapped in these two marker characters so the UI can style them
 * and speech can read them. Written as ASCII escapes on purpose, so no file-encoding problem
 * can ever change them.
 */
export const OPEN = '\u27e6';
export const CLOSE = '\u27e7';

/** Matches "[marker]move[marker]" and captures the move. */
export const MARKED_MOVE = /\u27e6([^\u27e7]+)\u27e7/g;
/** "3... " or "4. " move numbers that directly precede a marked move. */
export const MOVE_NUMBER_BEFORE_MARKER = /\b\d+\.{1,3}\s+(?=\u27e6)/g;

/** Wraps a SAN move in the markers. */
export const mv = (san: string): string => `${OPEN}${san}${CLOSE}`;
