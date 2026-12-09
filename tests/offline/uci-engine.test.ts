/**
 * Tests OUR protocol handling with a scripted pipe (tests/support/scriptedTransport.ts).
 * This is not Stockfish and says nothing about chess strength; it proves we send the
 * right commands, keep searches from mixing, and convert scores correctly.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EngineError, UciEngine } from '../../src/engine/UciEngine';
import { ScriptedTransport } from '../support/scriptedTransport';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const BLACK_TO_MOVE = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

async function ready() {
  const t = new ScriptedTransport();
  const e = new UciEngine(t);
  await e.init();
  return { t, e };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

test('handshake: sends uci, hash option, isready; records the engine name', async () => {
  const t = new ScriptedTransport();
  const e = new UciEngine(t, { hashMb: 32 });
  const info = await e.init();
  assert.deepEqual(t.sent, ['uci', 'setoption name Hash value 32', 'isready']);
  assert.equal(info.name, 'TestEngine 1.0 (scripted)');
  assert.equal(info.author, 'nobody');
});

test('handshake times out with a clear error when the engine is silent', async () => {
  const e = new UciEngine(new ScriptedTransport(() => []), { initTimeoutMs: 20 });
  await assert.rejects(e.init(), (err: unknown) => err instanceof EngineError && err.kind === 'timeout' && /did not answer/.test(err.message));
});

test('a worker error during startup rejects init and marks the engine dead', async () => {
  const t = new ScriptedTransport(() => []);
  const e = new UciEngine(t, { initTimeoutMs: 1000 });
  const p = e.init();
  t.fail('boom');
  await assert.rejects(p, (err: unknown) => err instanceof EngineError && err.kind === 'load-failed');
  assert.throws(() => e.analyze({ fen: START, depth: 5 }));
});

test('analysis sends position + go, streams updates and resolves on bestmove', async () => {
  const { t, e } = await ready();
  const updates: number[] = [];
  const h = e.analyze({ fen: START, depth: 12 }, (s) => updates.push(s.depth));
  assert.deepEqual(t.sent.slice(-2), [`position fen ${START}`, 'go depth 12']);
  t.emit('info depth 1 seldepth 1 multipv 1 score cp 20 nodes 20 nps 20000 time 1 pv e2e4');
  t.emit('info depth 12 seldepth 18 multipv 1 score cp 31 nodes 99000 nps 1000000 time 99 pv e2e4 e7e5');
  t.emit('bestmove e2e4 ponder e7e5');
  const r = await h.done;
  assert.deepEqual(updates, [1, 12]);
  assert.equal(r.bestMove, 'e2e4');
  assert.equal(r.completed, true);
  assert.equal(r.cancelled, false);
  assert.equal(r.depth, 12);
  assert.equal(r.nodes, 99000);
  assert.equal(r.nps, 1000000);
  assert.equal(r.timeMs, 99);
  assert.deepEqual(r.lines[0].pv, ['e2e4', 'e7e5']);
  assert.deepEqual(r.lines[0].score, { kind: 'cp', value: 31 });
});

test("scores are reported from White's view when Black is to move", async () => {
  const { t, e } = await ready();
  const h = e.analyze({ fen: BLACK_TO_MOVE, depth: 10 });
  t.emit('info depth 10 multipv 1 score cp 50 pv e7e5');
  t.emit('bestmove e7e5');
  assert.deepEqual((await h.done).lines[0].score, { kind: 'cp', value: -50 });
  const h2 = e.analyze({ fen: BLACK_TO_MOVE, depth: 10 });
  t.emit('info depth 4 multipv 1 score mate 2 pv d8h4');
  t.emit('bestmove d8h4');
  assert.deepEqual((await h2.done).lines[0].score, { kind: 'mate', value: -2 });
});

test('bound (non-exact) scores are not shown', async () => {
  const { t, e } = await ready();
  const seen: number[] = [];
  const h = e.analyze({ fen: START, depth: 10 }, (s) => seen.push(s.lines[0].score.value));
  t.emit('info depth 10 multipv 1 score cp 999 lowerbound pv e2e4');
  t.emit('info depth 10 multipv 1 score cp 25 pv e2e4');
  t.emit('bestmove e2e4');
  await h.done;
  assert.deepEqual(seen, [25]);
});

test('MultiPV: option sent only when it changes; lines sorted by index', async () => {
  const { t, e } = await ready();
  const h = e.analyze({ fen: START, depth: 8, multiPv: 3 });
  assert.ok(t.sent.includes('setoption name MultiPV value 3'));
  t.emit('info depth 8 multipv 2 score cp 10 pv d2d4');
  t.emit('info depth 8 multipv 1 score cp 30 pv e2e4');
  t.emit('info depth 8 multipv 3 score cp -5 pv g1f3');
  t.emit('bestmove e2e4');
  const r = await h.done;
  assert.deepEqual(r.lines.map((l) => l.multipv), [1, 2, 3]);
  const before = t.sent.filter((c) => c.startsWith('setoption name MultiPV')).length;
  const h2 = e.analyze({ fen: START, depth: 8, multiPv: 3 });
  t.emit('bestmove e2e4');
  await h2.done;
  assert.equal(t.sent.filter((c) => c.startsWith('setoption name MultiPV')).length, before);
  const h3 = e.analyze({ fen: START, depth: 8 }); // back to 1 line
  assert.ok(t.sent.includes('setoption name MultiPV value 1'));
  t.emit('bestmove e2e4');
  await h3.done;
});

test('movetime is passed to go', async () => {
  const { t, e } = await ready();
  const h = e.analyze({ fen: START, depth: 30, movetimeMs: 500 });
  assert.equal(t.sent[t.sent.length - 1], 'go depth 30 movetime 500');
  t.emit('bestmove e2e4');
  await h.done;
});

test('cancel sends stop once, ignores late info lines, resolves as cancelled after bestmove', async () => {
  const { t, e } = await ready();
  const updates: number[] = [];
  const h = e.analyze({ fen: START, depth: 30 }, (s) => updates.push(s.depth));
  t.emit('info depth 5 multipv 1 score cp 10 pv e2e4');
  h.cancel();
  h.cancel();
  assert.equal(t.sent.filter((c) => c === 'stop').length, 1);
  t.emit('info depth 6 multipv 1 score cp 12 pv e2e4'); // arrives after the stop request
  t.emit('bestmove e2e4');
  const r = await h.done;
  assert.deepEqual(updates, [5]);
  assert.equal(r.cancelled, true);
  assert.equal(r.completed, false);
});

test('starting a new analysis mid-search stops the old one and waits for its bestmove first', async () => {
  const { t, e } = await ready();
  const oldUpdates: number[] = [];
  const newUpdates: string[] = [];
  const a = e.analyze({ fen: START, depth: 30 }, (s) => oldUpdates.push(s.depth));
  const b = e.analyze({ fen: BLACK_TO_MOVE, depth: 10 }, (s) => newUpdates.push(`${s.fen === BLACK_TO_MOVE}:${s.depth}`));
  assert.equal(t.sent[t.sent.length - 1], 'stop'); // nothing new started yet
  assert.ok(!t.sent.includes(`position fen ${BLACK_TO_MOVE}`));
  t.emit('info depth 20 multipv 1 score cp 15 pv e2e4'); // stale line from the old search
  t.emit('bestmove e2e4'); // old search ends
  const ra = await a.done;
  assert.equal(ra.cancelled, true);
  assert.deepEqual(oldUpdates, []);
  assert.deepEqual(t.sent.slice(-2), [`position fen ${BLACK_TO_MOVE}`, 'go depth 10']);
  t.emit('info depth 10 multipv 1 score cp 40 pv e7e5');
  t.emit('bestmove e7e5');
  const rb = await b.done;
  assert.deepEqual(newUpdates, ['true:10']);
  assert.equal(rb.completed, true);
  assert.deepEqual(rb.lines[0].score, { kind: 'cp', value: -40 }); // black to move: flipped
});

test('rapid successive requests: only the latest one runs; skipped ones resolve as cancelled', async () => {
  const { t, e } = await ready();
  const a = e.analyze({ fen: START, depth: 30 });
  const b = e.analyze({ fen: BLACK_TO_MOVE, depth: 12 });
  const c = e.analyze({ fen: START, depth: 14 });
  assert.equal((await b.done).cancelled, true);
  t.emit('bestmove e2e4');
  assert.equal((await a.done).cancelled, true);
  assert.equal(t.sent[t.sent.length - 1], 'go depth 14');
  assert.ok(!t.sent.includes('go depth 12'));
  t.emit('bestmove d2d4');
  const rc = await c.done;
  assert.equal(rc.completed, true);
  assert.equal(rc.bestMove, 'd2d4');
});

test('cancelling a queued request removes it', async () => {
  const { t, e } = await ready();
  const a = e.analyze({ fen: START, depth: 30 });
  const b = e.analyze({ fen: BLACK_TO_MOVE, depth: 12 });
  b.cancel();
  assert.equal((await b.done).cancelled, true);
  t.emit('bestmove e2e4');
  await a.done;
  assert.ok(!t.sent.includes('go depth 12'));
});

test('"bestmove (none)" (no legal moves) completes with no best move', async () => {
  const { t, e } = await ready();
  const h = e.analyze({ fen: START, depth: 5 });
  t.emit('info depth 0 score mate 0');
  t.emit('bestmove (none)');
  const r = await h.done;
  assert.equal(r.bestMove, null);
  assert.equal(r.completed, true);
});

test('a crash mid-search rejects the analysis, notifies the failure handler, and blocks new work', async () => {
  const { t, e } = await ready();
  let notified: Error | null = null;
  e.setFailureHandler((err) => {
    notified = err;
  });
  const h = e.analyze({ fen: START, depth: 20 });
  t.fail('out of memory');
  await assert.rejects(h.done, /out of memory/);
  assert.ok(notified);
  assert.throws(() => e.analyze({ fen: START, depth: 5 }), /out of memory/);
});

test('dispose terminates the worker and cancels what is running', async () => {
  const { t, e } = await ready();
  const h = e.analyze({ fen: START, depth: 30 });
  e.dispose();
  assert.equal(t.terminated, true);
  assert.equal((await h.done).cancelled, true);
  assert.throws(() => e.analyze({ fen: START, depth: 5 }));
});

test('the log records sent and received lines', async () => {
  const { t, e } = await ready();
  t.emit('info string hello');
  const log = e.getLog();
  assert.ok(log.includes('> uci'));
  assert.ok(log.includes('< uciok'));
  assert.ok(log.includes('< info string hello'));
  await tick();
});

test('an engine that is slow to wake up is asked again until it answers', async () => {
  let asked = 0;
  const t = new ScriptedTransport((cmd) => {
    if (cmd === 'uci') {
      asked++;
      return asked >= 2 ? ['id name SlowStarter', 'uciok'] : []; // ignores the first "uci"
    }
    return cmd === 'isready' ? ['readyok'] : [];
  });
  const e = new UciEngine(t, { initTimeoutMs: 10_000 });
  const info = await e.init();
  assert.equal(info.name, 'SlowStarter');
  assert.equal(t.sent.filter((c) => c === 'uci').length, 2);
});
