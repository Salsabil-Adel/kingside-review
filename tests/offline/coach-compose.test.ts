/**
 * The coach's messages, tested against AUTHORED analyses (tests/support/authored.ts, not Stockfish output)
 * and the reference rules. The point is grounding: nothing may be said that the facts do not support.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { composeGreeting, composeHint, composeIntro, composeMoveComment, type ComposeContext } from '../../src/coach/compose';
import { judgeMove, type Judgement } from '../../src/coach/judge';
import { queenAttackers } from '../../src/coach/moveFacts';
import { RecentPhrases } from '../../src/coach/random';
import type { CommentaryLevel, Who } from '../../src/coach/types';
import { referenceRules as rules } from '../support/referenceRules';
import { authored, cp, mate } from '../support/authored';
import type { AnalysisSnapshot } from '../../src/engine/UciEngine';

let counter = 0;
const nextId = () => `m${++counter}`;
const tokens = (text: string) => [...text.matchAll(/⟦([^⟧]+)⟧/g)].map((m) => m[1]);

interface Scenario {
  name: string;
  fenBefore: string;
  uci: string;
  before: AnalysisSnapshot;
  after: AnalysisSnapshot | null;
  /** The text may mention a queen / checkmate only for these scenarios. */
  queenOk?: boolean;
  mateOk?: boolean;
}

const SCHOLAR_BEFORE = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3';
const SCHOLAR_AFTER = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
const MATE1 = '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1';
const HANG_Q = '4k3/8/8/4p3/3Q4/8/8/4K3 w - - 0 1';
const HANG_Q_AFTER = '4k3/8/8/4p3/3Q4/8/4K3/8 b - - 1 1';
const WIN_Q = '4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1';
const WIN_Q_AFTER = '4k3/8/8/3q4/8/8/4K3/3R4 b - - 1 1';
const SAC = '4k3/1p6/8/8/3N4/8/8/4K3 w - - 0 1';
const SAC_AFTER = '4k3/1p6/2N5/8/8/8/8/4K3 b - - 1 1';
const SAC_LINE = ['b7c6', 'e1e2', 'c6c5', 'e2d3'];
const FORK = '4k3/8/3q4/8/8/2N5/8/4K3 w - - 0 1';
const FORK_AFTER = '4k3/8/3q4/8/4N3/8/8/4K3 b - - 1 1';
const STALE = '7k/5K2/8/6Q1/8/8/8/8 w - - 0 1';
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const S: Record<string, Scenario> = {
  scholarsBlunder: { name: 'scholars', fenBefore: SCHOLAR_BEFORE, uci: 'g8f6', before: authored(SCHOLAR_BEFORE, [{ score: cp(30), pv: ['g7g6', 'h5f3', 'g8f6'] }]), after: authored(SCHOLAR_AFTER, [{ score: mate(1), pv: ['h5f7'] }]), mateOk: true },
  missedMate: { name: 'missed mate', fenBefore: MATE1, uci: 'h2h3', before: authored(MATE1, [{ score: mate(1), pv: ['a1a8'] }]), after: authored('6k1/5ppp/8/8/8/7P/5PP1/R5K1 b - - 0 1', [{ score: cp(450), pv: ['g8h7'] }]), mateOk: true },
  queenHangs: { name: 'queen hangs', fenBefore: HANG_Q, uci: 'e1e2', before: authored(HANG_Q, [{ score: cp(100), pv: ['d4e5', 'e8d7'] }]), after: authored(HANG_Q_AFTER, [{ score: cp(-800), pv: ['e5d4', 'e2d3', 'e8d7', 'd3d4'] }]), queenOk: true },
  missedQueen: { name: 'missed free queen', fenBefore: WIN_Q, uci: 'e1e2', before: authored(WIN_Q, [{ score: cp(500), pv: ['d1d5'] }]), after: authored(WIN_Q_AFTER, [{ score: cp(-420), pv: ['d5g5'] }]), queenOk: true },
  sacrifice: { name: 'sacrifice', fenBefore: SAC, uci: 'd4c6', before: authored(SAC, [{ score: cp(0), pv: ['d4c6', ...SAC_LINE] }]), after: authored(SAC_AFTER, [{ score: cp(10), pv: SAC_LINE }]) },
  attacksQueen: { name: 'attacks queen', fenBefore: FORK, uci: 'c3e4', before: authored(FORK, [{ score: cp(-600), pv: ['c3e4'] }]), after: authored(FORK_AFTER, [{ score: cp(-450), pv: ['d6d5'] }]), queenOk: true },
  quiet: { name: 'quiet best move', fenBefore: START, uci: 'e2e4', before: authored(START, [{ score: cp(30), pv: ['e2e4', 'e7e5', 'g1f3', 'b8c6'] }]), after: authored('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', [{ score: cp(30), pv: ['e7e5', 'g1f3', 'b8c6', 'f1c4'] }]) },
  inaccuracy: { name: 'inaccuracy', fenBefore: START, uci: 'a2a3', before: authored(START, [{ score: cp(30), pv: ['e2e4'] }]), after: authored('rnbqkbnr/pppppppp/8/8/8/P7/1PPPPPPP/RNBQKBNR b KQkq - 0 1', [{ score: cp(-70), pv: ['e7e5', 'e2e4'] }]) },
};

function judge(sc: Scenario): Judgement {
  const j = judgeMove({ fenBefore: sc.fenBefore, uci: sc.uci, before: sc.before, after: sc.after, rules });
  assert.ok(j, `could not judge ${sc.name}`);
  return j;
}

function say(sc: Scenario, who: Who, level: CommentaryLevel, recent = new RecentPhrases(), fenBefore = sc.fenBefore) {
  const j = judge(sc);
  const ctx: ComposeContext = { fenBefore, who, level, recent, rules, after: sc.after, nextId };
  return { j, msg: composeMoveComment(j, ctx) };
}

/** Moves the coach is allowed to name: only ones that appear in the analysis or are the played move. */
function allowedMoves(j: Judgement, sc: Scenario): Set<string> {
  const set = new Set<string>([j.played.san]);
  if (j.bestFacts) set.add(j.bestFacts.san);
  if (j.replyFacts) set.add(j.replyFacts.san);
  for (const t of [j.afterTrace, j.bestTrace]) t?.steps.forEach((s) => set.add(s.san));
  const follow = sc.after?.lines[0]?.pv[0];
  if (follow) {
    const m = rules.legalMoves(j.played.fenAfter).find((x) => x.uci === follow);
    if (m) set.add(m.san);
  }
  return set;
}

test('blunder allowing mate: names the real reply and the real better move, says checkmate, no invented queen talk', () => {
  const { msg } = say(S.scholarsBlunder, 'you', 'balanced');
  assert.ok(msg);
  assert.equal(msg.kind, 'blunder');
  assert.deepEqual([...new Set(tokens(msg.text))].sort(), ['Qf3', 'Qxf7#', 'g6'].sort());
  assert.match(msg.text, /checkmate/);
  assert.match(msg.text, /You should have played ⟦g6⟧/);
  assert.ok(!/queen/i.test(msg.text), msg.text);
  assert.equal(msg.moveLabel, '3... Nf6');
  assert.equal(msg.evidence?.classification, 'blunder');
  assert.equal(msg.evidence?.replySan, 'Qxf7#');
});

test('missed mate in one: says exactly which mate and which move was played instead', () => {
  const { msg } = say(S.missedMate, 'you', 'quiet');
  assert.ok(msg);
  assert.equal(msg.kind, 'missedMate');
  assert.match(msg.text, /Ra8#/);
  assert.match(msg.text, /checkmate in 1 move\b/);
  assert.match(msg.text, /Instead you played/);
  assert.match(msg.text, /h3/);
});

test('a queen that really hangs: opener is the queen warning, the engine line and the cost are stated', () => {
  const { j, msg } = say(S.queenHangs, 'you', 'quiet');
  assert.ok(msg);
  assert.equal(j.replyFacts?.captured, 'q');
  assert.match(msg.text, /queen/i);
  assert.match(msg.text, /Qxe5\+/); // the better move, which captures the pawn with check
  assert.match(msg.text, /about 8 points of material down/);
  assert.match(msg.text, /likely continuation/);
  assert.equal(msg.kind, 'blunder');
});

test('not taking a free queen: the better move is named with the capture and the material it wins', () => {
  const { msg } = say(S.missedQueen, 'you', 'balanced');
  assert.ok(msg);
  assert.match(msg.text, /Rxd5/);
  assert.match(msg.text, /missed a chance to win material: ⟦Rxd5⟧ takes their queen on d5/);
  assert.match(msg.text, /winning a queen \(about 9 points\)/);
});

test('brilliant: only for a real sacrifice, and it says how much was given up and shows the line', () => {
  const { j, msg } = say(S.sacrifice, 'you', 'quiet');
  assert.equal(j.classification, 'brilliant');
  assert.ok(msg);
  assert.equal(msg.kind, 'brilliant');
  assert.match(msg.text, /gave up about 3 points of material with ⟦Nc6⟧/);
  assert.match(msg.text, /The idea:/);
});

test('attacking the opponent queen vs having your own queen attacked: right perspective and wording', () => {
  const mine = say(S.attacksQueen, 'you', 'balanced').msg;
  assert.ok(mine);
  assert.equal(mine.kind, 'queenDanger');
  assert.match(mine.text, /Your knight on e4 attacks their queen\./);
  assert.ok(!/your queen is/i.test(mine.text));
  // quiet mode keeps quiet about the opponent's queen
  assert.equal(say(S.attacksQueen, 'you', 'quiet').msg, null);
  // same move made by the opponent: the user's queen is in danger, in every mode, with the engine's suggestion
  const theirs = say(S.attacksQueen, 'opponent', 'quiet').msg;
  assert.ok(theirs);
  assert.equal(theirs.kind, 'queenDanger');
  assert.match(theirs.text, /That knight on e4 can capture your queen\./);
  assert.match(theirs.text, /Stockfish suggests ⟦Qd5⟧/);
  assert.match(theirs.text, /WAIT|Heads up|Careful/);
});

test('opponent blunder, seen from your side: celebratory opener, the real punishing move', () => {
  const { msg } = say(S.scholarsBlunder, 'opponent', 'balanced');
  assert.ok(msg);
  assert.equal(msg.kind, 'opponentMistake');
  assert.match(msg.text, /⟦Qxf7#⟧ is checkmate!/);
  assert.match(msg.text, /opponent|gift|slipped|Pounce|Stay sharp/i);
});

test('no user selected: described by colour, never "you"', () => {
  const { msg } = say(S.scholarsBlunder, 'neutral', 'balanced');
  assert.ok(msg);
  assert.match(msg.text, /Black/);
  assert.ok(!/\byou(r)?\b/i.test(msg.text), msg.text);
});

test('checkmate and stalemate endings', () => {
  const mateJ = judgeMove({ fenBefore: MATE1, uci: 'a1a8', before: authored(MATE1, [{ score: mate(1), pv: ['a1a8'] }]), after: null, rules })!;
  const mk = (who: Who) => composeMoveComment(mateJ, { fenBefore: MATE1, who, level: 'quiet', recent: new RecentPhrases(), rules, after: null, nextId })!;
  assert.equal(mk('you').kind, 'checkmate');
  assert.match(mk('you').text, /Ra8#/);
  assert.match(mk('opponent').text, /checkmate/i);
  assert.match(mk('neutral').text, /White wins/);
  const staleJ = judgeMove({ fenBefore: STALE, uci: 'g5g6', before: authored(STALE, [{ score: cp(900), pv: ['g5g7'] }]), after: null, rules })!;
  const m = composeMoveComment(staleJ, { fenBefore: STALE, who: 'you', level: 'quiet', recent: new RecentPhrases(), rules, after: null, nextId })!;
  assert.equal(m.kind, 'stalemate');
  assert.match(m.text, /Stockfish had you completely winning/);
});

test('commentary frequency: quiet stays quiet on ordinary moves; chatty talks more than balanced', () => {
  assert.equal(say(S.quiet, 'you', 'quiet').msg, null);
  // vary the position key so the (seeded) dice differ, over many ordinary moves
  let balanced = 0, chatty = 0, quietCount = 0;
  const N = 200;
  for (let i = 0; i < N; i++) {
    const fen = `rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 ${i + 1}`;
    if (say(S.quiet, 'you', 'quiet', new RecentPhrases(), fen).msg) quietCount++;
    if (say(S.quiet, 'you', 'balanced', new RecentPhrases(), fen).msg) balanced++;
    if (say(S.quiet, 'you', 'chatty', new RecentPhrases(), fen).msg) chatty++;
  }
  assert.equal(quietCount, 0);
  assert.ok(balanced > 0 && balanced < N * 0.3, `balanced talked ${balanced}/${N}`);
  assert.ok(chatty > N * 0.5, `chatty talked ${chatty}/${N}`);
  assert.ok(chatty > balanced);
});

test('inaccuracies are mentioned in balanced/chatty but not in quiet', () => {
  assert.equal(say(S.inaccuracy, 'you', 'quiet').msg, null);
  const m = say(S.inaccuracy, 'you', 'balanced').msg;
  assert.ok(m);
  assert.equal(m.kind, 'inaccuracy');
  assert.match(m.text, /e4/); // the engine's preferred move
});

test('the same move always gets the same words; different moves rotate phrases and avoid repeats', () => {
  const a = say(S.scholarsBlunder, 'you', 'balanced').msg!.text;
  const b = say(S.scholarsBlunder, 'you', 'balanced').msg!.text;
  assert.equal(a, b);
  const recent = new RecentPhrases();
  const openers = new Set<string>();
  for (let i = 0; i < 4; i++) {
    const fen = `${SCHOLAR_BEFORE.replace(/ \d+$/, '')} ${3 + i}`;
    const msg = say(S.scholarsBlunder, 'you', 'balanced', recent, fen).msg!;
    openers.add(msg.text.split(' After ')[0]);
  }
  assert.equal(openers.size, 4, 'four consecutive blunders should use four different openers');
});

test('GROUNDING: across every scenario, voice, level and phrasing, nothing is said that the facts do not support', () => {
  const banned = /\b(stupid|idiot|dumb|terrible|awful|pathetic|hopeless|loser|trash|garbage)\b/i;
  let produced = 0;
  for (const sc of Object.values(S)) {
    for (const who of ['you', 'opponent', 'neutral'] as Who[]) {
      for (const level of ['quiet', 'balanced', 'chatty'] as CommentaryLevel[]) {
        for (let v = 0; v < 12; v++) {
          const fen = `${sc.fenBefore.split(' ').slice(0, 5).join(' ')} ${v + 1}`;
          const { j, msg } = say(sc, who, level, new RecentPhrases(), fen);
          if (!msg) continue;
          produced++;
          const label = `${sc.name}/${who}/${level}/${v}: ${msg.text}`;
          // 1. every move named comes from the analysis
          const allowed = allowedMoves(j, sc);
          for (const t of tokens(msg.text)) assert.ok(allowed.has(t), `unexpected move ${t} in ${label}`);
          // 2. no junk, no insults
          assert.ok(!/undefined|NaN|\[object|null/.test(msg.text), label);
          assert.ok(!banned.test(msg.text), label);
          assert.ok(msg.text.length > 10 && msg.text.length < 900, label);
          assert.ok(msg.text.split(/\s+/).length <= 140, `too long to follow: ${label}`);
          assert.ok(!/%/.test(msg.text), `a percentage in coaching text: ${label}`);
          assert.ok(!/[+-]\d+\.\d\d/.test(msg.text), `a raw evaluation in coaching text: ${label}`);
          // 3. "queen" only where a queen is actually involved in the facts
          if (/\bqueen\b/i.test(msg.text) && !sc.queenOk) assert.fail(`invented queen talk: ${label}`);
          if (/\bqueen\b/i.test(msg.text)) {
            const involved =
              j.played.captured === 'q' || j.replyFacts?.captured === 'q' || j.bestFacts?.captured === 'q' ||
              queenAttackers(j.played.fenAfter, 'w', rules).length > 0 || queenAttackers(j.played.fenAfter, 'b', rules).length > 0 ||
              j.afterTrace?.steps.some((s) => s.captured === 'q') || j.bestTrace?.steps.some((s) => s.captured === 'q');
            assert.ok(involved, `queen mentioned but not involved: ${label}`);
          }
          // 4. "checkmate" only when mate is in the facts
          if (/checkmate|mate\b/i.test(msg.text)) {
            const mateFact = j.terminal === 'checkmate' || j.allowsMateIn !== null || j.missedMateIn !== null || j.bestFacts?.isMate || j.replyFacts?.isMate;
            assert.ok(mateFact, `mate mentioned without a mate fact: ${label}`);
          }
          // 5. a message about a bad move must come from a bad classification
          if (msg.kind === 'blunder' || msg.kind === 'mistake') assert.ok(['blunder', 'mistake'].includes(j.classification), label);
          if (msg.kind === 'brilliant') assert.equal(j.classification, 'brilliant');
          // 6. the evidence matches the judgement
          assert.equal(msg.evidence?.classification, j.classification);
        }
      }
    }
  }
  assert.ok(produced > 200, `only ${produced} messages were exercised`);
});

test('intro and hint messages make no chess claims', () => {
  const recent = new RecentPhrases();
  const intro = composeIntro({ recent, nextId, seed: 'g1' });
  const hint = composeHint({ recent, nextId, seed: 'g1' });
  assert.equal(intro.kind, 'intro');
  assert.equal(hint.kind, 'hint');
  assert.equal(tokens(intro.text + hint.text).length, 0);
  assert.match(hint.text, /engine/i);
});

test('a queen that is captured but traded back is NOT reported as "hanging" (no false alarm)', () => {
  // White's queen d4 is attacked by the e5 pawn, but the engine line is pawn takes queen, bishop takes queen: an exchange.
  const fen = '4k3/8/3q4/4p3/1B1Q4/8/8/6K1 w - - 0 1';
  const fenAfter = '4k3/8/3q4/4p3/1B1Q4/8/5K2/8 b - - 1 1';
  const sc: Scenario = {
    name: 'queen trade',
    fenBefore: fen,
    uci: 'g1f2',
    before: authored(fen, [{ score: cp(300), pv: ['b4d6', 'e8d7'] }]),
    after: authored(fenAfter, [{ score: cp(60), pv: ['e5d4', 'b4d6'] }]),
  };
  const { j, msg } = say(sc, 'you', 'balanced');
  assert.equal(j.replyFacts?.captured, 'q'); // the reply does capture the queen...
  assert.equal(j.materialLost, 0); // ...but the line gets it all back
  assert.ok(msg);
  assert.ok(!/queen/i.test(msg.text.replace(/queen \(about 9 points\)/gi, '')) || msg.kind !== 'blunder' || !/hanging|in danger/i.test(msg.text), msg.text);
  assert.ok(!/hanging/i.test(msg.text), msg.text);
});

test('a queen that is captured but traded back is NOT reported as "hanging" (no false alarm)', () => {
  // White's queen d4 is attacked by the e5 pawn, but the engine line is pawn takes queen, bishop takes queen: an exchange.
  const fen = '4k3/8/3q4/4p3/1B1Q4/8/8/6K1 w - - 0 1';
  const fenAfter = '4k3/8/3q4/4p3/1B1Q4/8/5K2/8 b - - 1 1';
  const sc: Scenario = {
    name: 'queen trade',
    fenBefore: fen,
    uci: 'g1f2',
    before: authored(fen, [{ score: cp(300), pv: ['b4d6', 'e8d7'] }]),
    after: authored(fenAfter, [{ score: cp(60), pv: ['e5d4', 'b4d6'] }]),
  };
  const { j, msg } = say(sc, 'you', 'balanced');
  assert.equal(j.replyFacts?.captured, 'q'); // the reply does capture the queen...
  assert.equal(j.materialLost, 0); // ...but the line gets it all back
  assert.ok(msg);
  assert.ok(!/hanging/i.test(msg.text), msg.text);
});

test('the greeting is one message: with the engine running it is just a hello, otherwise it also says how to start it', () => {
  const ctx = () => ({ recent: new RecentPhrases(), nextId, seed: 'g2' });
  const ready = composeGreeting(ctx(), true);
  const waiting = composeGreeting(ctx(), false);
  assert.equal(ready.kind, 'intro');
  assert.equal(waiting.kind, 'intro');
  assert.ok(!/engine/i.test(ready.text), ready.text);
  assert.match(waiting.text, /engine/i);
  assert.equal(waiting.text.split('\n\n').length, 2); // hello, then the tip, as two paragraphs
  assert.ok(waiting.text.startsWith(ready.text));
});
