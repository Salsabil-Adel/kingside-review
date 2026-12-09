import { ChessComError } from '../services/chesscom/errors';

export function messageFromError(err: unknown): string {
  if (err instanceof ChessComError) return err.message;
  return 'Something unexpected went wrong. Please try again.';
}
