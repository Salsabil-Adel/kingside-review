import type { SelfTestItem } from '../engine/controller';
import type { EngineController } from '../engine/controller';
import { formatScore } from '../engine/score';
import type { AnalysisRequest, AnalysisResult } from '../engine/UciEngine';
import type { RulesEngine } from '../rules/types';
import { composeMoveComment } from './compose';
import { explainMove, type Explanation } from './explain';
import { judgeMove, type Judgement } from './judge';
import { CLOSE, OPEN } from './markers';
import { OPPONENT, YOU } from './phrases';
import { RecentPhrases } from './random';
import type { CoachMessage, CommentaryLevel } from './types';

type Analyze = (req: AnalysisRequest) => Promise<AnalysisResult>;

interface Case {
  name: string;
  fenBefore: string;
  uci: string;
  expected: string;
  check: (j: Judgement, msg: (level: CommentaryLevel) => CoachMessage | null, ex: Explanation) => boolean;
}

const plain = (t: string) => t.split(OPEN).join('').split(CLOSE).join('');

/** Positions whose correct judgement follows from chess itself, so a real engine must agree. */
export const COACH_CASES: Case[] = [
  {
    name: 'Coach spots a blunder that allows checkmate (Scholar\'s mate)',
    fenBefore: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3',
    uci: 'g8f6',
    expected: '...Nf6 judged a blunder, mate in 1 allowed with Qxf7#, and the message says so',
    check: (j, msg) => {
      const m = msg('balanced');
      return j.classification === 'blunder' && j.allowsMateIn === 1 && j.replyFacts?.san === 'Qxf7#' && m?.kind === 'blunder' && /Qxf7#/.test(m.text);
    },
  },
  {
    name: 'Coach notices a missed mate in 1',
    fenBefore: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1',
    uci: 'h2h3',
    expected: 'h3 flagged as missing mate in 1 (Ra8#), and the message names Ra8#',
    check: (j, msg) => {
      const m = msg('quiet');
      return j.missedMateIn === 1 && j.bestFacts?.san === 'Ra8#' && m?.kind === 'missedMate' && /Ra8#/.test(m.text);
    },
  },
  {
    name: 'Coach notices a free queen that was not taken',
    fenBefore: '4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1',
    uci: 'e1e2',
    expected: 'Ke2 judged a blunder; best move Rxd5 winning a queen (9 points); the message names Rxd5',
    check: (j, msg) => {
      const m = msg('balanced');
      return j.classification === 'blunder' && j.bestFacts?.san === 'Rxd5' && j.materialGainWithBest >= 9 && Boolean(m && /Rxd5/.test(m.text) && /queen/i.test(m.text));
    },
  },
  {
    name: 'Coach stays calm about a normal opening move',
    fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    uci: 'e2e4',
    expected: '1.e4 judged best/excellent/good (not a mistake or brilliant), no message in quiet mode, no queen or mate talk in chatty mode',
    check: (j, msg) => {
      const chatty = msg('chatty');
      return (
        ['best', 'excellent', 'good'].includes(j.classification) &&
        msg('quiet') === null &&
        (chatty === null || !/queen|mate/i.test(chatty.text))
      );
    },
  },
  {
    name: 'Coach explains a queen left to be captured by a pawn',
    fenBefore: '4k3/8/8/4p3/3Q4/8/8/4K3 w - - 0 1',
    uci: 'e1e2',
    expected: 'Ke2 judged a blunder; the explanation names the queen on d4, the pawn on e5 that attacks it, and the capture exd4',
    check: (j, msg, ex) => {
      const m = msg('balanced');
      const mistake = ex.mistake.join(' ').replace(/[\u27e6\u27e7]/g, '');
      return (
        j.classification === 'blunder' &&
        ex.timing === 'immediate' &&
        /queen on d4/.test(mistake) &&
        /pawn on e5/.test(mistake) &&
        j.replyFacts?.san === 'exd4' &&
        Boolean(m && /exd4/.test(m.text) && /queen on d4/.test(m.text))
      );
    },
  },
  {
    name: 'Coach explains a bishop left unprotected when its defender moved away',
    fenBefore: '4k3/8/8/4p3/5n2/3B4/8/3R2K1 w - - 0 1',
    uci: 'd1e1',
    expected: 'Re1 explained as leaving the bishop on d3 with no protection, with the engine reply Nxd3 capturing it',
    check: (_j, _msg, ex) => {
      const mistake = ex.mistake.join(' ');
      const threat = ex.threat.join(' ').replace(/[\u27e6\u27e7]/g, '');
      return ex.timing === 'immediate' && /bishop on d3/.test(mistake) && /(protecting|unprotected|no protection)/.test(mistake) && /Nxd3/.test(threat) && /bishop on d3/.test(threat);
    },
  },
  {
    name: 'Coach does not invent a threat in a calm position',
    fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    uci: 'a2a3',
    expected: 'a quiet opening move: no capture or hanging piece mentioned anywhere in the explanation',
    check: (_j, _msg, ex) => {
      const all = [...ex.mistake, ...ex.threat, ...ex.fix].join(' ');
      return ex.timing !== 'immediate' && ex.timing !== 'later' && ex.timing !== 'mate' && ex.threat.length === 0 && !/capturing|hanging|can now play|unprotected|wins your/.test(all);
    },
  },
];

/**
 * Runs the coach's judgement on each case using whatever `analyze` returns (the real engine in the app).
 * Reports what the engine actually said next to what was expected.
 */
export async function runCoachCases(analyze: Analyze, rules: RulesEngine, depth: number): Promise<SelfTestItem[]> {
  const items: SelfTestItem[] = [];
  for (const c of COACH_CASES) {
    try {
      const before = await analyze({ fen: c.fenBefore, depth });
      if (before.cancelled) {
        items.push({ name: c.name, ok: false, detail: 'Interrupted before it finished. Run the self-test again.' });
        continue;
      }
      const probe = rules.play(c.fenBefore, { from: c.uci.slice(0, 2), to: c.uci.slice(2, 4), promotion: c.uci[4] as 'q' | undefined });
      if (!probe) {
        items.push({ name: c.name, ok: false, detail: `The test move ${c.uci} was not legal (internal error).` });
        continue;
      }
      const terminal = rules.status(probe.fenAfter).gameOver;
      const after = terminal ? null : await analyze({ fen: probe.fenAfter, depth });
      if (after?.cancelled) {
        items.push({ name: c.name, ok: false, detail: 'Interrupted before it finished. Run the self-test again.' });
        continue;
      }
      const j = judgeMove({ fenBefore: c.fenBefore, uci: c.uci, before, after, rules });
      if (!j) {
        items.push({ name: c.name, ok: false, detail: `Expected ${c.expected}. The engine returned too little to judge the move.` });
        continue;
      }
      const make = (level: CommentaryLevel) => {
        let n = 0;
        return composeMoveComment(j, { fenBefore: c.fenBefore, who: 'you', level, recent: new RecentPhrases(), rules, after, nextId: () => `self-${++n}` });
      };
      const ex = explainMove(j, { mover: YOU, opp: OPPONENT }, rules);
      const ok = c.check(j, make, ex);
      const said = make('balanced');
      const facts = [
        `judged ${j.classification}`,
        `winning chances ${j.winBefore.toFixed(0)}% → ${j.winAfter.toFixed(0)}%`,
        `eval ${formatScore(j.evalBefore)} → ${j.evalAfter ? formatScore(j.evalAfter) : 'game over'}`,
        j.bestFacts ? `best ${j.bestFacts.san}` : 'best move played',
        j.replyFacts ? `reply ${j.replyFacts.san}` : '',
        `depth ${j.depth}`,
      ].filter(Boolean);
      items.push({ name: c.name, ok, detail: `Expected ${c.expected}. Engine-based result: ${facts.join(', ')}.${said ? ` Coach said: “${plain(said.text)}”` : ' Coach said nothing.'}` });
    } catch (e) {
      items.push({ name: c.name, ok: false, detail: `Failed: ${e instanceof Error ? e.message : 'unknown error'}` });
    }
  }
  return items;
}

/** The app's "Run coach self-test": real Stockfish, exclusive use of the engine while it runs. */
export async function runCoachSelfTest(controller: EngineController, rules: RulesEngine, depth = 12): Promise<SelfTestItem[]> {
  const r = await controller.runExclusive((analyze) => runCoachCases(analyze, rules, depth));
  if (!r.ok) return [{ name: 'Coach self-test', ok: false, detail: r.reason === 'busy' ? 'A self-test is already running.' : 'Start the engine first.' }];
  return r.value;
}
