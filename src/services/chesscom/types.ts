/** The parts of the Chess.com Published-Data API responses that we use. */

export interface ChessComProfile {
  username: string;
  url: string | null;
  playerId: number | null;
  name: string | null;
  title: string | null;
  avatar: string | null;
  /** Two-letter code taken from the country URL, e.g. "EG". */
  countryCode: string | null;
  location: string | null;
  followers: number | null;
  /** Unix seconds. */
  joined: number | null;
  lastOnline: number | null;
  status: string | null;
  isStreamer: boolean;
  verified: boolean;
}

export interface ArchiveMonth {
  year: number;
  /** 1-12 */
  month: number;
  url: string;
}

export interface ChessComPlayerResult {
  username: string;
  rating?: number;
  result?: string;
}

export interface ChessComGameJson {
  url?: string;
  pgn?: string;
  time_control?: string;
  time_class?: string;
  end_time?: number;
  rated?: boolean;
  rules?: string;
  uuid?: string;
  fen?: string;
  initial_setup?: string;
  eco?: string;
  white: ChessComPlayerResult;
  black: ChessComPlayerResult;
}
