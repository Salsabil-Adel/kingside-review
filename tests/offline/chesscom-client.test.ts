/**
 * Tests the Chess.com client against a MOCKED network (no internet needed).
 * They prove our request/response handling is correct for the documented API
 * shapes. They do NOT prove that the real Chess.com server behaves this way;
 * that needs tests/live (or simply using the app).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ChessComClient, normalizeUsername } from '../../src/services/chesscom/client';
import { ChessComError } from '../../src/services/chesscom/errors';
import { jsonResponse, readJson } from '../helpers';

type Handler = (url: string, call: number) => Response | Promise<Response>;

function setup(handler: Handler, extra: { cacheTtlMs?: number; now?: () => number; maxRetries?: number } = {}) {
  const urls: string[] = [];
  const sleeps: number[] = [];
  let active = 0;
  let maxActive = 0;
  const fetchFn = (async (input: RequestInfo | URL) => {
    const url = String(input);
    urls.push(url);
    active++;
    maxActive = Math.max(maxActive, active);
    try {
      return await handler(url, urls.length);
    } finally {
      active--;
    }
  }) as typeof fetch;
  const client = new ChessComClient({
    fetchFn,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    ...extra,
  });
  return { client, urls, sleeps, maxActive: () => maxActive };
}

async function rejectsWith(promise: Promise<unknown>, kind: string): Promise<ChessComError> {
  try {
    await promise;
  } catch (e) {
    if (!(e instanceof ChessComError)) throw new Error(`expected ChessComError, got ${String(e)}`);
    assert.equal(e.kind, kind);
    return e;
  }
  throw new Error('expected the promise to reject');
}

test('username validation happens before any network request', async () => {
  const { client, urls } = setup(() => jsonResponse({}));
  await rejectsWith(client.getProfile(''), 'invalid-username');
  await rejectsWith(client.getProfile('   '), 'invalid-username');
  await rejectsWith(client.getProfile('two words'), 'invalid-username');
  await rejectsWith(client.getProfile('../etc/passwd'), 'invalid-username');
  await rejectsWith(client.getArchives('a/b'), 'invalid-username');
  assert.equal(urls.length, 0);
});

test('normalizeUsername trims and lowercases', () => {
  assert.equal(normalizeUsername('  Example_Player-1 '), 'example_player-1');
});

test('getProfile: requests the right URL and maps the profile fields', async () => {
  const { client, urls } = setup(() => jsonResponse(readJson('profile.json')));
  const p = await client.getProfile(' Example_Player ');
  assert.deepEqual(urls, ['https://api.chess.com/pub/player/example_player']);
  assert.equal(p.username, 'example_player');
  assert.equal(p.name, 'Example Player');
  assert.equal(p.countryCode, 'EG');
  assert.equal(p.title, null); // empty string becomes null
  assert.equal(p.followers, 12);
  assert.equal(p.joined, 1500000000);
  assert.equal(p.url, 'https://www.chess.com/member/example_player');
  assert.equal(p.isStreamer, false);
});

test('getProfile: unknown user (404) gives a clear not-found error naming the user', async () => {
  const { client } = setup(() => jsonResponse({ code: 0, message: 'User "nobody" not found.' }, { status: 404 }));
  const err = await rejectsWith(client.getProfile('nobody'), 'not-found');
  assert.match(err.message, /nobody/);
  assert.equal(err.status, 404);
});

test('getProfile: a reply without a username is a bad-response', async () => {
  const { client } = setup(() => jsonResponse({ hello: 'world' }));
  await rejectsWith(client.getProfile('someone'), 'bad-response');
});

test('getArchives: parses, sorts newest first, ignores junk entries', async () => {
  const body = readJson<{ archives: unknown[] }>('archives.json');
  body.archives.push(42, 'https://api.chess.com/pub/player/example_player/games/2024/13', 'https://api.chess.com/pub/player/x/not-an-archive');
  const { client, urls } = setup(() => jsonResponse(body));
  const months = await client.getArchives('example_player');
  assert.deepEqual(urls, ['https://api.chess.com/pub/player/example_player/games/archives']);
  assert.deepEqual(months.map((m) => [m.year, m.month]), [[2024, 1], [2023, 12], [2023, 11]]);
  assert.equal(months[0].url, 'https://api.chess.com/pub/player/example_player/games/2024/01');
});

test('getArchives: empty list is fine; wrong shape is a bad-response', async () => {
  const empty = setup(() => jsonResponse({ archives: [] }));
  assert.deepEqual(await empty.client.getArchives('someone'), []);
  const wrong = setup(() => jsonResponse({ nope: true }));
  await rejectsWith(wrong.client.getArchives('someone'), 'bad-response');
});

test('getMonthGames: zero-pads the month, filters malformed games', async () => {
  const body = readJson<{ games: unknown[] }>('month-2024-01.json');
  body.games.push(null, { pgn: 'no players' }, 'text');
  const { client, urls } = setup(() => jsonResponse(body));
  const games = await client.getMonthGames('example_player', 2024, 1);
  assert.deepEqual(urls, ['https://api.chess.com/pub/player/example_player/games/2024/01']);
  assert.equal(games.length, 5);
});

test('getMonthGames: rejects impossible year/month without a request; maps 404 and wrong shape', async () => {
  const a = setup(() => jsonResponse({ games: [] }));
  await rejectsWith(a.client.getMonthGames('someone', 2024, 13), 'bad-response');
  await rejectsWith(a.client.getMonthGames('someone', 1850, 5), 'bad-response');
  assert.equal(a.urls.length, 0);
  const b = setup(() => jsonResponse({}, { status: 404 }));
  const err = await rejectsWith(b.client.getMonthGames('someone', 2024, 5), 'not-found');
  assert.match(err.message, /2024\/05/);
  const c = setup(() => jsonResponse({ games: 'nope' }));
  await rejectsWith(c.client.getMonthGames('someone', 2024, 5), 'bad-response');
});

test('429 is retried with Retry-After, then succeeds', async () => {
  const { client, urls, sleeps } = setup((_u, call) =>
    call === 1
      ? jsonResponse({}, { status: 429, headers: { 'retry-after': '2' } })
      : call === 2
        ? jsonResponse({}, { status: 429 })
        : jsonResponse({ archives: [] }),
  );
  assert.deepEqual(await client.getArchives('someone'), []);
  assert.equal(urls.length, 3);
  assert.deepEqual(sleeps, [2000, 3000]);
});

test('429 forever ends in a rate-limited error after the retries', async () => {
  const { client, urls } = setup(() => jsonResponse({}, { status: 429 }));
  const err = await rejectsWith(client.getArchives('someone'), 'rate-limited');
  assert.equal(err.status, 429);
  assert.equal(urls.length, 3); // first try + 2 retries
});

test('network failure, server error and unreadable JSON are reported distinctly', async () => {
  const net = setup(() => {
    throw new TypeError('Failed to fetch');
  });
  await rejectsWith(net.client.getProfile('someone'), 'network');
  const srv = setup(() => jsonResponse({}, { status: 500 }));
  const err = await rejectsWith(srv.client.getProfile('someone'), 'http-error');
  assert.equal(err.status, 500);
  const bad = setup(() => jsonResponse('this is not json'));
  await rejectsWith(bad.client.getProfile('someone'), 'bad-response');
});

test('responses are cached; force bypasses the cache; the cache expires', async () => {
  let t = 1_000;
  const { client, urls } = setup(() => jsonResponse({ archives: [] }), { cacheTtlMs: 60_000, now: () => t });
  await client.getArchives('someone');
  await client.getArchives('someone');
  assert.equal(urls.length, 1);
  await client.getArchives('someone', { force: true });
  assert.equal(urls.length, 2);
  t += 61_000;
  await client.getArchives('someone');
  assert.equal(urls.length, 3);
});

test('failed requests are not cached', async () => {
  const { client, urls } = setup((_u, call) => (call === 1 ? jsonResponse({}, { status: 500 }) : jsonResponse({ archives: [] })));
  await rejectsWith(client.getArchives('someone'), 'http-error');
  assert.deepEqual(await client.getArchives('someone'), []);
  assert.equal(urls.length, 2);
});

test('identical requests made at the same time share one network call', async () => {
  const { client, urls } = setup(async () => {
    await new Promise((r) => setTimeout(r, 10));
    return jsonResponse({ archives: [] });
  });
  await Promise.all([client.getArchives('someone'), client.getArchives('someone'), client.getArchives('someone')]);
  assert.equal(urls.length, 1);
});

test('different requests are sent one at a time, never in parallel', async () => {
  const { client, urls, maxActive } = setup(async (url) => {
    await new Promise((r) => setTimeout(r, 10));
    return url.endsWith('/archives') ? jsonResponse({ archives: [] }) : jsonResponse({ games: [] });
  });
  await Promise.all([
    client.getArchives('someone'),
    client.getMonthGames('someone', 2024, 1),
    client.getMonthGames('someone', 2024, 2),
    client.getMonthGames('someone', 2024, 3),
  ]);
  assert.equal(urls.length, 4);
  assert.equal(maxActive(), 1);
});

test('a failing request does not block the queue behind it', async () => {
  const { client } = setup((url) => (url.includes('/2024/01') ? jsonResponse({}, { status: 500 }) : jsonResponse({ games: [] })));
  const first = client.getMonthGames('someone', 2024, 1);
  const second = client.getMonthGames('someone', 2024, 2);
  await rejectsWith(first, 'http-error');
  assert.deepEqual(await second, []);
});

test('the client sends no custom headers (keeps browser requests simple, no CORS preflight)', async () => {
  let init: RequestInit | undefined;
  const client = new ChessComClient({
    fetchFn: (async (_i: RequestInfo | URL, i?: RequestInit) => {
      init = i;
      return jsonResponse({ archives: [] });
    }) as typeof fetch,
  });
  await client.getArchives('someone');
  assert.equal(init, undefined);
});
