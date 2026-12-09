export type ChessComErrorKind =
  | 'invalid-username'
  | 'not-found'
  | 'rate-limited'
  | 'network'
  | 'bad-response'
  | 'http-error';

export class ChessComError extends Error {
  readonly kind: ChessComErrorKind;
  readonly status: number | null;

  constructor(kind: ChessComErrorKind, message: string, status: number | null = null) {
    super(message);
    this.name = 'ChessComError';
    this.kind = kind;
    this.status = status;
  }
}
