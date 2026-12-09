import { monthName } from '../../domain/format';
import type { ImportedGame } from '../../domain/types';
import type { ChessComClient, RequestOptions } from './client';
import { mapChessComGame } from './mapper';

/** One browsable chunk of a game archive (for Chess.com: one month). */
export interface GamePeriod {
  id: string;
  label: string;
  year: number;
  month: number;
}

/**
 * Anything that can list periods and load games for them.
 * Chess.com is the first implementation; other authorized import methods
 * can be added later by implementing this same interface.
 */
export interface GameSource {
  readonly kind: string;
  listPeriods(opts?: RequestOptions): Promise<GamePeriod[]>;
  loadGames(period: GamePeriod, opts?: RequestOptions): Promise<ImportedGame[]>;
}

export class ChessComSource implements GameSource {
  readonly kind = 'chesscom';
  private readonly username: string;
  private readonly client: ChessComClient;

  constructor(username: string, client: ChessComClient) {
    this.username = username;
    this.client = client;
  }

  async listPeriods(opts: RequestOptions = {}): Promise<GamePeriod[]> {
    const months = await this.client.getArchives(this.username, opts);
    return months.map((m) => ({
      id: `${m.year}-${String(m.month).padStart(2, '0')}`,
      label: `${monthName(m.month)} ${m.year}`,
      year: m.year,
      month: m.month,
    }));
  }

  async loadGames(period: GamePeriod, opts: RequestOptions = {}): Promise<ImportedGame[]> {
    const raw = await this.client.getMonthGames(this.username, period.year, period.month, opts);
    const sorted = [...raw].sort((a, b) => (b.end_time ?? 0) - (a.end_time ?? 0));
    return sorted.map(mapChessComGame);
  }
}
