/** Controller + loader logic with scripted pipes (not Stockfish). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EngineController } from '../../src/engine/controller';
import { createStockfishEngine, loadManifest } from '../../src/engine/loader';
import { EngineError, UciEngine } from '../../src/engine/UciEngine';
import { ScriptedTransport, handshake } from '../support/scriptedTransport';
import { jsonResponse } from '../helpers';

function scriptedEngineAnswering(answers: Record<string, string[]>) {
  let fen = '';
  return new ScriptedTransport((cmd) => {
    const hs = handshake(cmd);
    if (hs.length) return hs;
    if (cmd.startsWith('position fen ')) fen = cmd.slice('position fen '.length);
    if (cmd.startsWith('go ')) return answers[fen] ?? ['bestmove (none)'];
    return [];
  });
}

const MATE_W = '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1';
const MATE_B = 'r5k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1';
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

test('controller: idle -> loading -> ready, notifies subscribers, analyze is null until ready', async () => {
  const t = new ScriptedTransport();
  const c = new EngineController(async () => {
    const e = new UciEngine(t);
    await e.init();
    return e;
  });
  const seen: string[] = [];
  c.subscribe(() => seen.push(c.getState().status));
  assert.equal(c.getState().status, 'idle');
  assert.equal(c.analyze({ fen: START, depth: 5 }), null);
  const p1 = c.start();
  const p2 = c.start(); // idempotent while loading
  assert.equal(p1, p2);
  await p1;
  assert.deepEqual(seen, ['loading', 'ready']);
  assert.equal(c.getState().info?.name, 'TestEngine 1.0 (scripted)');
  assert.ok(c.analyze({ fen: START, depth: 5 }));
});

test('controller: a failed start becomes an error state with the message, and can be retried', async () => {
  let attempt = 0;
  const c = new EngineController(async () => {
    attempt++;
    if (attempt === 1) throw new EngineError('missing', 'files not found');
    const e = new UciEngine(new ScriptedTransport());
    await e.init();
    return e;
  });
  await c.start();
  assert.deepEqual({ s: c.getState().status, m: c.getState().error }, { s: 'error', m: 'files not found' });
  await c.start();
  assert.equal(c.getState().status, 'ready');
});

test('controller: a crash after startup flips the state to error', async () => {
  const t = new ScriptedTransport();
  const c = new EngineController(async () => {
    const e = new UciEngine(t);
    await e.init();
    return e;
  });
  await c.start();
  t.fail('worker died');
  assert.equal(c.getState().status, 'error');
  assert.match(c.getState().error ?? '', /worker died/);
  assert.equal(c.analyze({ fen: START, depth: 5 }), null);
});

test('self-test logic: PASS when the engine answers correctly, FAIL (with the actual answer) when it does not', async () => {
  const good = scriptedEngineAnswering({
    [MATE_W]: ['info depth 3 multipv 1 score mate 1 pv a1a8', 'bestmove a1a8'],
    [MATE_B]: ['info depth 3 multipv 1 score mate 1 pv a8a1', 'bestmove a8a1'], // mate for the side to move (Black)
    [START]: ['info depth 10 multipv 1 score cp 30 pv e2e4', 'bestmove e2e4'],
  });
  const c1 = new EngineController(async () => {
    const e = new UciEngine(good);
    await e.init();
    return e;
  });
  await c1.start();
  const items = await c1.selfTest();
  assert.equal(items.length, 4);
  assert.ok(items.every((i) => i.ok), JSON.stringify(items));

  const bad = scriptedEngineAnswering({
    [MATE_W]: ['info depth 3 multipv 1 score cp 10 pv a1a2', 'bestmove a1a2'],
    [MATE_B]: ['info depth 3 multipv 1 score mate -1 pv a8a1', 'bestmove a8a1'], // WRONG sign: not converted by a proper engine
    [START]: ['info depth 10 multipv 1 score cp 900 pv e2e4', 'bestmove e2e4'],
  });
  const c2 = new EngineController(async () => {
    const e = new UciEngine(bad);
    await e.init();
    return e;
  });
  await c2.start();
  const items2 = await c2.selfTest();
  assert.deepEqual(items2.map((i) => i.ok), [true, false, false, false]);
  assert.match(items2[1].detail, /best move a1a2/);
});

test('self-test refuses to run when the engine is not started', async () => {
  const c = new EngineController(async () => {
    throw new Error('never called');
  });
  const items = await c.selfTest();
  assert.equal(items[0].ok, false);
});

test('loader: missing files give the friendly message (404, HTML instead of JSON, or null script)', async () => {
  const f404 = (async () => jsonResponse({}, { status: 404 })) as typeof fetch;
  await assert.rejects(loadManifest({ fetchFn: f404 }), (e: unknown) => e instanceof EngineError && e.kind === 'missing' && /start\.bat/.test(e.message));
  const fHtml = (async () => new Response('<!doctype html><html></html>', { status: 200 })) as typeof fetch;
  await assert.rejects(loadManifest({ fetchFn: fHtml }), /not found/);
  const fNull = (async () => jsonResponse({ script: null, reason: 'the "stockfish" package is not installed' })) as typeof fetch;
  await assert.rejects(loadManifest({ fetchFn: fNull }), /package is not installed/);
  const fNet = (async () => {
    throw new TypeError('x');
  }) as typeof fetch;
  await assert.rejects(loadManifest({ fetchFn: fNet }), /not found/);
});

test('loader: reads the manifest, starts the worker at the right URL and completes the handshake', async () => {
  const t = new ScriptedTransport();
  let url = '';
  const fetchFn = (async (u: RequestInfo | URL) => {
    assert.equal(String(u), '/engine/manifest.json');
    return jsonResponse({ script: 'stockfish-17.1-lite-single-03e3232.js', wasm: 'stockfish-17.1-lite-single-03e3232.wasm', flavor: 'lite-single', version: '17.1.0' });
  }) as typeof fetch;
  const engine = await createStockfishEngine({
    baseUrl: '/engine/',
    fetchFn,
    transportFactory: (u) => {
      url = u;
      return t;
    },
  });
  assert.equal(url, '/engine/stockfish-17.1-lite-single-03e3232.js');
  assert.equal(engine.info.name, 'TestEngine 1.0 (scripted)');
});

test('loader: if the engine never answers, the worker is shut down and a timeout error is thrown', async () => {
  const t = new ScriptedTransport(() => []);
  const fetchFn = (async () => jsonResponse({ script: 'e.js' })) as typeof fetch;
  await assert.rejects(
    createStockfishEngine({ baseUrl: '/engine/', fetchFn, transportFactory: () => t, initTimeoutMs: 20 }),
    (e: unknown) => e instanceof EngineError && e.kind === 'timeout',
  );
  assert.equal(t.terminated, true);
});

test('loader: a worker that cannot even be created is reported clearly', async () => {
  const fetchFn = (async () => jsonResponse({ script: 'e.js' })) as typeof fetch;
  await assert.rejects(
    createStockfishEngine({ baseUrl: '/engine/', fetchFn, transportFactory: () => { throw new Error('Worker is not defined'); } }),
    /could not start the engine worker/,
  );
});

test('self-test has exclusive use of the engine: analysis is refused while it runs, and resumes after', async () => {
  const answers: Record<string, string[]> = {
    [MATE_W]: ['info depth 3 multipv 1 score mate 1 pv a1a8', 'bestmove a1a8'],
    [MATE_B]: ['info depth 3 multipv 1 score mate 1 pv a8a1', 'bestmove a8a1'],
    [START]: ['info depth 10 multipv 1 score cp 30 pv e2e4', 'bestmove e2e4'],
  };
  const t = scriptedEngineAnswering(answers);
  const c = new EngineController(async () => {
    const e = new UciEngine(t);
    await e.init();
    return e;
  });
  await c.start();
  const testingStates: boolean[] = [];
  c.subscribe(() => testingStates.push(c.getState().testing));
  const p = c.selfTest();
  assert.equal(c.getState().testing, true);
  assert.equal(c.analyze({ fen: START, depth: 5 }), null); // refused during the test
  const second = await c.selfTest(); // a second self-test cannot start concurrently
  assert.match(second[0].detail, /already running/);
  const items = await p;
  assert.ok(items.every((i) => i.ok), JSON.stringify(items));
  assert.equal(c.getState().testing, false);
  assert.ok(c.analyze({ fen: START, depth: 5 })); // normal analysis works again
  assert.deepEqual(testingStates.slice(0, 1), [true]);
});

test('self-test: an interrupted search is reported as interrupted, never as a wrong answer', async () => {
  let fen = '';
  let first = true;
  const t = new ScriptedTransport((cmd) => {
    const hs = handshake(cmd);
    if (hs.length) return hs;
    if (cmd.startsWith('position fen ')) fen = cmd.slice(13);
    if (cmd.startsWith('go ') && first) {
      first = false;
      return []; // search 1 stays running...
    }
    if (cmd === 'stop') return ['bestmove a1a2']; // ...until something stops it
    if (cmd.startsWith('go ')) return fen === MATE_B ? ['info depth 3 multipv 1 score mate 1 pv a8a1', 'bestmove a8a1'] : ['info depth 10 multipv 1 score cp 20 pv e2e4', 'bestmove e2e4'];
    return [];
  });
  const engine = new UciEngine(t);
  await engine.init();
  const c = new EngineController(async () => engine);
  await c.start();
  const p = c.selfTest();
  await new Promise((r) => setTimeout(r, 0));
  engine.analyze({ fen: START, depth: 5 }); // something else (wrongly) grabs the engine mid-test
  const items = await p;
  assert.match(items[1].detail, /Interrupted/);
  assert.equal(items[1].ok, false);
});
