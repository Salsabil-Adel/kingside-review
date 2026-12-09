/**
 * A forgiving PGN reader that needs no chess library.
 * It splits text into games, reads headers, and extracts move tokens, comments
 * and NAGs. It does NOT check that moves are legal - that is the job of the
 * MoveValidator (see validator.ts), which uses a real chess rules engine.
 */

export interface RawPgnMove {
  san: string;
  comment: string | null;
  nags: number[];
}

export interface RawPgnGame {
  headers: Record<string, string>;
  moves: RawPgnMove[];
  /** The result marker that ended the movetext, if any. */
  result: string | null;
  /** Problems that make the game unreliable (e.g. unreadable tokens). */
  errors: string[];
  /** Minor oddities that do not stop the import. */
  warnings: string[];
  /** The original text of this game. */
  text: string;
}

const TAG_RE = /\[\s*([A-Za-z0-9_]+)\s+"((?:[^"\\\n]|\\.)*)"\s*\]/y;
const RESULT_TOKENS = new Set(['1-0', '0-1', '1/2-1/2', '*']);
const SAN_RE = /^(?:O-O(?:-O)?|[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h](?:x[a-h])?[1-8](?:=?[QRBN])?)[+#]?$/;

interface Builder {
  headers: Record<string, string>;
  moves: RawPgnMove[];
  result: string | null;
  errors: string[];
  warnings: string[];
  start: number;
  sawMovetext: boolean;
}

function newBuilder(start: number): Builder {
  return { headers: {}, moves: [], result: null, errors: [], warnings: [], start, sawMovetext: false };
}

function unescapeTag(v: string): string {
  return v.replace(/\\(["\\])/g, '$1');
}

function normalizeSan(token: string): string {
  return token.replace(/^0-0-0/, 'O-O-O').replace(/^0-0/, 'O-O');
}

class Reader {
  readonly text: string;
  readonly games: RawPgnGame[] = [];
  private cur: Builder | null = null;
  private i = 0;
  private tokStart = 0;
  private atLineStart = true;

  constructor(input: string) {
    this.text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  }

  run(): RawPgnGame[] {
    const { text } = this;
    const n = text.length;
    while (this.i < n) {
      const ch = text[this.i];
      if (ch === '\n') {
        this.atLineStart = true;
        this.i++;
        continue;
      }
      if (ch === ' ' || ch === '\t') {
        this.i++;
        continue;
      }
      const wasLineStart = this.atLineStart;
      this.atLineStart = false;
      this.tokStart = this.i;

      if (ch === '%' && wasLineStart) this.i = this.lineEnd(this.i); // escape line
      else if (ch === ';') this.readLineComment();
      else if (ch === '{') this.readBraceComment();
      else if (ch === '[') this.readTag();
      else if (ch === '(') this.skipVariation();
      else if (ch === ')') {
        this.ensure().warnings.push('Unexpected ")" ignored.');
        this.i++;
      } else if (ch === '$') this.readNag();
      else this.readWord();
    }
    this.close(n);
    return this.games;
  }

  private lineEnd(from: number): number {
    const idx = this.text.indexOf('\n', from);
    return idx === -1 ? this.text.length : idx;
  }

  private ensure(): Builder {
    if (!this.cur) this.cur = newBuilder(this.tokStart);
    return this.cur;
  }

  private close(end: number): void {
    const b = this.cur;
    this.cur = null;
    if (!b) return;
    const hasContent =
      Object.keys(b.headers).length > 0 || b.moves.length > 0 || b.result !== null || b.errors.length > 0;
    if (!hasContent) return;
    this.games.push({
      headers: b.headers,
      moves: b.moves,
      result: b.result,
      errors: b.errors,
      warnings: b.warnings,
      text: this.text.slice(b.start, end).trim(),
    });
  }

  private attachComment(raw: string): void {
    const comment = raw.trim();
    const b = this.cur;
    if (!b || comment === '') return;
    const last = b.moves[b.moves.length - 1];
    if (!last) return; // a comment before the first move belongs to no move
    last.comment = last.comment === null ? comment : `${last.comment} ${comment}`;
  }

  private readLineComment(): void {
    const end = this.lineEnd(this.i);
    this.attachComment(this.text.slice(this.i + 1, end));
    this.i = end;
  }

  private readBraceComment(): void {
    const closeAt = this.text.indexOf('}', this.i + 1);
    const b = this.ensure();
    if (closeAt === -1) {
      b.warnings.push('A comment was never closed with "}".');
      this.attachComment(this.text.slice(this.i + 1));
      this.i = this.text.length;
    } else {
      this.attachComment(this.text.slice(this.i + 1, closeAt));
      this.i = closeAt + 1;
    }
  }

  private readTag(): void {
    TAG_RE.lastIndex = this.i;
    const m = TAG_RE.exec(this.text);
    if (m) {
      if (this.cur?.sawMovetext) this.close(this.i);
      const b = this.ensure();
      if (m[1] in b.headers) b.warnings.push(`Duplicate header "${m[1]}" ignored.`);
      else b.headers[m[1]] = unescapeTag(m[2]);
      this.i = TAG_RE.lastIndex;
      return;
    }
    const b = this.ensure();
    const rb = this.text.indexOf(']', this.i);
    const le = this.lineEnd(this.i);
    const end = rb !== -1 && rb < le ? rb + 1 : le;
    b.errors.push(`Unreadable header: ${this.text.slice(this.i, Math.min(end, this.i + 40)).trim()}`);
    this.i = Math.max(end, this.i + 1);
  }

  private skipVariation(): void {
    const { text } = this;
    const n = text.length;
    let depth = 0;
    let j = this.i;
    while (j < n) {
      const c = text[j];
      if (c === '{') {
        const e = text.indexOf('}', j + 1);
        j = e === -1 ? n : e + 1;
        continue;
      }
      if (c === ';') {
        j = this.lineEnd(j);
        continue;
      }
      if (c === '(') depth++;
      else if (c === ')') {
        depth--;
        if (depth === 0) {
          j++;
          break;
        }
      }
      j++;
    }
    if (depth !== 0) this.ensure().warnings.push('A variation was never closed with ")".');
    this.i = j;
  }

  private readNag(): void {
    const { text } = this;
    let j = this.i + 1;
    while (j < text.length && text[j] >= '0' && text[j] <= '9') j++;
    const num = Number(text.slice(this.i + 1, j));
    const b = this.ensure();
    const last = b.moves[b.moves.length - 1];
    if (last && j > this.i + 1) last.nags.push(num);
    this.i = Math.max(j, this.i + 1);
  }

  private readWord(): void {
    const { text } = this;
    const n = text.length;
    let j = this.i;
    while (j < n && !/[\s{};()]/.test(text[j])) j++;
    const rawWord = text.slice(this.i, j).replace(/^½-½$/, '1/2-1/2');
    this.i = j;

    if (RESULT_TOKENS.has(rawWord)) {
      const b = this.ensure();
      if (b.result !== null) b.warnings.push('More than one result marker found.');
      b.result = rawWord;
      b.sawMovetext = true;
      return;
    }

    // "1." right after a finished game, with no headers, starts a new game.
    if (this.cur && this.cur.result !== null && /^\d+\./.test(rawWord)) {
      this.close(this.tokStart);
    }
    const b = this.ensure();

    if (/^\.+$/.test(rawWord)) return; // "..." after a separate move number

    // Strip a leading move number such as "12." or "12..."
    let word = rawWord.replace(/^\d+\.*/, '');
    if (word === '' || word === '…') return; // it was only a move number
    if (!/^\d+\./.test(rawWord)) word = rawWord; // e.g. "0-0": the digits are part of the move

    word = word.replace(/[!?]+$/, '');
    if (word === '--' || word === 'Z0' || word === '@@@@') {
      b.errors.push('Null moves ("--") are not supported.');
      b.sawMovetext = true;
      return;
    }
    const san = normalizeSan(word);
    if (SAN_RE.test(san)) {
      // A move after a result marker means a new game that has no headers.
      if (b.result !== null) {
        this.close(this.tokStart);
        this.cur = newBuilder(this.tokStart);
        this.cur.moves.push({ san, comment: null, nags: [] });
        this.cur.sawMovetext = true;
        return;
      }
      b.moves.push({ san, comment: null, nags: [] });
      b.sawMovetext = true;
    } else {
      b.errors.push(`Unrecognized move text "${rawWord.slice(0, 20)}" after move ${b.moves.length}.`);
      b.sawMovetext = true;
    }
  }
}

export function parsePgnText(input: string): RawPgnGame[] {
  return new Reader(input).run();
}
