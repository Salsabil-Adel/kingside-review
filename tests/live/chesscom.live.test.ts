/**
 * LIVE TESTS - these talk to the REAL Chess.com public API and need internet.
 *
 *   npm run test:live
 *
 * By default they use the public account "erik". To use a different public account:
 *   Windows (Command Prompt):  set CHESSCOM_TEST_USER=somebody&& npm run test:live
 *
 * NOTE: these run in Node, not in a browser, so they cannot prove browser CORS works.
 * The real browser check is simply using the app (see README).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ChessComClient } from '../../src/services/chesscom/client';
import { ChessComError } from '../../src/services/chesscom/errors';
import { ChessComSource } from '../../src/services/chesscom/gameSource';
import { createChessJsValidator } from '../../src/services/pgn/chessJsValidator';
import { validateGame } from '../../src/services/pgn/validateGame';

const USER = process.env.CHESSCOM_TEST_USER ?? 'erik';
const client = new ChessComClient();

test(`LIVE: profile for "${USER}" can be fetched`, async () => {
  const p = await client.getProfile(USER);
  assert.equal(p.username.toLowerCase(), USER.toLowerCase());
  console.log('  profile:', p.username, p.name ?? '(no name)', p.countryCode ?? '');
});

test('LIVE: a username that does not exist gives not-found', async () => {
  const fake = `zz-no-such-user-${Date.now()}`;
  await assert.rejects(client.getProfile(fake), (e: unknown) => e instanceof ChessComError && e.kind === 'not-found');
});

test(`LIVE: archives and one recent month of games for "${USER}" import and validate`, async () => {
  const source = new ChessComSource(USER, client);
  const periods = await source.listPeriods();
  console.log(`  ${periods.length} archive months found`);
  assert.ok(periods.length > 0, 'this account has no public archives');
  const validator = createChessJsValidator();
  for (const period of periods.slice(0, 3)) {
    const games = await source.loadGames(period);
    if (games.length === 0) continue;
    console.log(`  ${period.label}: ${games.length} games`);
    for (const g of games) {
      assert.ok(g.white.username && g.black.username);
      assert.match(g.id, /^chesscom-/);
    }
    const checked = games.filter((g) => g.supported && g.validation.state !== 'invalid').map((g) => validateGame(g, validator));
    const bad = checked.filter((g) => g.validation.state === 'invalid');
    assert.equal(
      bad.length,
      0,
      `games that failed validation: ${bad.map((g) => `${g.sourceUrl} (${g.validation.state === 'invalid' ? g.validation.message : ''})`).join('; ')}`,
    );
    return;
  }
  assert.fail('the 3 most recent months had no games; try another account with CHESSCOM_TEST_USER');
});
