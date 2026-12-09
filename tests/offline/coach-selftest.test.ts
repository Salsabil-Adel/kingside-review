/**
 * Tests the coach self-test RUNNER with a scripted "engine" (authored answers, not Stockfish).
 * The real check is pressing "Run coach self-test" in the app, which uses real Stockfish.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COACH_CASES, runCoachCases, runCoachSelfTest } from '../../src/coach/selfTest';
import { EngineController } from '../../src/engine/controller';
import { UciEngine, type AnalysisRequest, type AnalysisResult } from '../../src/engine/UciEngine';
import { referenceRules as rules } from '../support/referenceRules';
import { ScriptedTransport, handshake } from '../support/scriptedTransport';
import { authored, cp, mate } from '../support/authored';

const A = {
  scholarBefore: COACH_CASES[0].fenBefore,
  scholarAfter: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
  mateBefore: COACH_CASES[1].fenBefore,
  mateAfter: '6k1/5ppp/8/8/8/7P/5PP1/R5K1 b - - 0 1',
  queenBefore: COACH_CASES[2].fenBefore,
  queenAfter: '4k3/8/8/3q4/8/8/4K3/3R4 b - - 1 1',
  start: COACH_CASES[3].fenBefore,
  startAfter: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
  hangBefore: COACH_CASES[4].fenBefore,
  hangAfter: '4k3/8/8/4p3/3Q4/8/4K3/8 b - - 1 1',
  defBefore: COACH_CASES[5].fenBefore,
  defAfter: '4k3/8/8/4p3/5n2/3B4/8/4R1K1 b - - 1 1',
  calmAfter: 'rnbqkbnr/pppppppp/8/8/8/P7/1PPPPPPP/RNBQKBNR b KQkq - 0 1',
};

/** Positions are matched on board + side to move + castling (the en-passant field is written differently by different rules engines). */
const k = (fen: string) => fen.split(' ').slice(0, 3).join(' ');

/** Authored answers shaped like a competent engine would give them. */
function goodAnalyze(req: AnalysisRequest): Promise<AnalysisResult> {
  const table: Record<string, Parameters<typeof authored>[1]> = {
    [k(A.scholarBefore)]: [{ score: cp(30), pv: ['g7g6', 'h5f3'] }],
    [k(A.scholarAfter)]: [{ score: mate(1), pv: ['h5f7'] }],
    [k(A.mateBefore)]: [{ score: mate(1), pv: ['a1a8'] }],
    [k(A.mateAfter)]: [{ score: cp(450), pv: ['g8h7'] }],
    [k(A.queenBefore)]: [{ score: cp(500), pv: ['d1d5'] }],
    [k(A.queenAfter)]: [{ score: cp(-420), pv: ['d5g5'] }],
    [k(A.start)]: [{ score: cp(30), pv: ['e2e4', 'e7e5', 'g1f3', 'b8c6'] }],
    [k(A.startAfter)]: [{ score: cp(30), pv: ['e7e5', 'g1f3', 'b8c6', 'f1c4'] }],
    [k(A.hangBefore)]: [{ score: cp(100), pv: ['d4e5', 'e8d7'] }],
    [k(A.hangAfter)]: [{ score: cp(-800), pv: ['e5d4', 'e2d3', 'e8d7', 'd3d4'] }],
    [k(A.defBefore)]: [{ score: cp(400), pv: ['d3c2', 'f4d5'] }],
    [k(A.defAfter)]: [{ score: cp(-100), pv: ['f4d3', 'e1d1', 'd3b2'] }],
    [k(A.calmAfter)]: [{ score: cp(-10), pv: ['e7e5', 'e2e4', 'g8f6', 'b1c3'] }],
  };
  const lines = table[k(req.fen)];
  return Promise.resolve({ ...authored(req.fen, lines ?? [], 12), bestMove: lines?.[0]?.pv[0] ?? null, completed: true, cancelled: false });
}

test('self-test runner: all seven cases pass when the engine answers as chess demands', async () => {
  const items = await runCoachCases(goodAnalyze, rules, 12);
  assert.equal(items.length, 7);
  assert.ok(items.every((i) => i.ok), JSON.stringify(items, null, 1));
  assert.match(items[0].detail, /Coach said: “/);
  assert.match(items[0].detail, /judged blunder/);
});

test('self-test runner: an engine that sees nothing (always 0.00) makes the cases FAIL, and says what it saw', async () => {
  const blind = (req: AnalysisRequest): Promise<AnalysisResult> =>
    Promise.resolve({ ...authored(req.fen, [{ score: cp(0), pv: [] }], 12), bestMove: null, completed: true, cancelled: false });
  const items = await runCoachCases(blind, rules, 12);
  assert.equal(items.filter((i) => !i.ok).length >= 5, true);
  assert.match(items[0].detail, /Expected/);
});

test('self-test runner: cancelled searches are reported as interrupted, not as wrong answers', async () => {
  const cancelled = (req: AnalysisRequest): Promise<AnalysisResult> =>
    Promise.resolve({ ...authored(req.fen, [], 3), bestMove: null, completed: false, cancelled: true });
  const items = await runCoachCases(cancelled, rules, 12);
  assert.ok(items.every((i) => !i.ok && /Interrupted/.test(i.detail)));
});

test('the controller-level coach self-test refuses when the engine is not running, and takes exclusive use when it is', async () => {
  const idle = new EngineController(async () => {
    throw new Error('never');
  });
  const r = await runCoachSelfTest(idle, rules);
  assert.equal(r[0].ok, false);
  assert.match(r[0].detail, /Start the engine/);

  let fen = '';
  const t = new ScriptedTransport((cmd) => {
    const hs = handshake(cmd);
    if (hs.length) return hs;
    if (cmd.startsWith('position fen ')) fen = cmd.slice(13);
    if (cmd.startsWith('go ')) return ['info depth 12 multipv 1 score cp 0 pv e2e4', 'bestmove e2e4'].concat([]);
    void fen;
    return [];
  });
  const c = new EngineController(async () => {
    const e = new UciEngine(t);
    await e.init();
    return e;
  });
  await c.start();
  const states: boolean[] = [];
  c.subscribe(() => states.push(c.getState().testing));
  const items = await runCoachSelfTest(c, rules);
  assert.equal(items.length, 7);
  assert.equal(states[0], true);
  assert.equal(c.getState().testing, false);
});
