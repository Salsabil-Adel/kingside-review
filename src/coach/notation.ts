/** Chess notation read aloud the way a person would say it. */

const PIECE_SPOKEN: Record<string, string> = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' };

/** "Nxe5+" -> "knight takes e5, check". Anything that is not a move is returned unchanged. */
export function sanToSpeech(san: string): string {
  const castle = /^(O-O-O|O-O)([+#])?$/.exec(san);
  const suffix = (s: string | undefined) => (s === '+' ? ', check' : s === '#' ? ', checkmate' : '');
  if (castle) return `castles ${castle[1] === 'O-O' ? 'kingside' : 'queenside'}${suffix(castle[2])}`;
  const m = /^([KQRBN])?([a-h])?([1-8])?(x)?([a-h][1-8])(?:=([QRBN]))?([+#])?$/.exec(san);
  if (!m) return san;
  const [, piece, file, rank, takes, square, promo, check] = m;
  let out: string;
  if (piece) {
    const dis = `${file ?? ''}${rank ?? ''}`;
    out = `${PIECE_SPOKEN[piece]}${dis ? ` ${dis}` : ''}${takes ? ' takes' : ''} ${square}`;
  } else if (takes) {
    out = `${file ?? ''} pawn takes ${square}`;
  } else {
    out = square;
  }
  if (promo) out += ` promotes to ${PIECE_SPOKEN[promo]}`;
  return out + suffix(check);
}
