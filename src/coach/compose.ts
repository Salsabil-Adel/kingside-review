import { fullmoveNumber } from '../board/fen';
import { formatScore } from '../engine/score';
import type { AnalysisSnapshot } from '../engine/UciEngine';
import type { RulesEngine } from '../rules/types';
import { explainMove, explainSlip, standingPhrase, type Explanation } from './explain';
import type { Judgement } from './judge';
import { lineText } from './lineText';
import { CLOSE, mv, OPEN } from './markers';
import { describeMove, PIECE_NAMES, pointsPhrase, queenAttackers } from './moveFacts';
import {
  CHECKMATE, colorSide, HINT_NO_ENGINE, INTROS, OPENERS, OPPONENT, STALEMATE, STALEMATE_THROWN, YOU, type Side,
} from './phrases';
import { hashString, mulberry32, pickPhrase, type RecentPhrases, type Rng } from './random';
import type { CoachMessage, Color, CommentaryLevel, Evidence, MessageKind, Who } from './types';

export { OPEN, CLOSE, mv };

export interface ComposeContext {
  fenBefore: string;
  who: Who;
  level: CommentaryLevel;
  recent: RecentPhrases;
  rules: RulesEngine;
  /** The engine's analysis of the position after the move, if any (used for follow-up suggestions). */
  after: AnalysisSnapshot | null;
  nextId: () => string;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const movesWord = (n: number) => (n === 1 ? 'move' : 'moves');

function sidesFor(j: Judgement, who: Who): { mover: Side; opp: Side } {
  if (who === 'you') return { mover: YOU, opp: OPPONENT };
  if (who === 'opponent') return { mover: OPPONENT, opp: YOU };
  return j.mover === 'w' ? { mover: colorSide('White'), opp: colorSide('Black') } : { mover: colorSide('Black'), opp: colorSide('White') };
}

function moveLabel(fenBefore: string, san: string): string {
  const turn = fenBefore.split(' ')[1] === 'b' ? 'b' : 'w';
  return `${fullmoveNumber(fenBefore)}${turn === 'w' ? '.' : '...'} ${san}`;
}

function buildEvidence(j: Judgement, ex: Explanation | null): Evidence {
  const notes = [...j.notes];
  if (j.afterTrace && j.afterTrace.steps.length > 0) {
    notes.push(`Engine line after the move covers ${j.afterTrace.pliesCounted} half-move(s), material change for the side to move: ${j.afterTrace.net}.`);
  }
  if (ex?.caveat) notes.push(`Limit: ${ex.caveat}`);
  const threatened = (ex?.threatsAfter ?? []).map((t) => `${PIECE_NAMES[t.victim]} on ${t.victimSquare} (can be taken by the ${PIECE_NAMES[t.attacker]} on ${t.attackerSquare}${t.undefended ? ', unprotected' : ''})`);
  return {
    played: j.played.san,
    playedUci: j.played.uci,
    best: j.bestFacts?.san ?? null,
    bestUci: j.bestUci,
    evalBefore: j.evalBefore,
    evalAfter: j.evalAfter,
    winBefore: j.winBefore,
    winAfter: j.winAfter,
    lossPoints: j.loss,
    depth: j.depth,
    classification: j.classification,
    replySan: j.replyFacts?.san ?? null,
    replyCaptures: j.replyFacts?.captured ? PIECE_NAMES[j.replyFacts.captured] : null,
    materialLossAfterPlayed: j.materialLost,
    materialGainWithBest: j.materialGainWithBest,
    timing: ex?.timing ?? null,
    threatened,
    notes,
  };
}

function queenHanging(j: Judgement, ctx: ComposeContext): boolean {
  const r = j.replyFacts;
  if (!r || r.captured !== 'q' || j.materialLost < 3) return false;
  return queenAttackers(j.played.fenAfter, j.mover, ctx.rules).some((a) => a.victimSquare === r.to);
}

const chance = (rng: Rng, p: number) => rng() < p;

/** Opener, then what went wrong; what the opponent can do; what to do instead. Blank line between the three. */
function paragraphs(opener: string, ex: Explanation, full: boolean): string[] {
  const p1 = [opener, ...(full ? ex.mistake : ex.mistake.slice(0, 1))].join(' ');
  const threatText = ex.threat.join(' ');
  const fixText = full ? ex.fix.join(' ') : (ex.fix[0] ?? '');
  const caveat = ex.caveat ?? '';
  // the honest limit goes with the threat paragraph when there is no threat to describe, otherwise last
  const p2 = ex.threat.length === 0 && caveat ? caveat : threatText;
  const p3 = ex.threat.length === 0 && caveat ? fixText : [fixText, full ? caveat : ''].filter(Boolean).join(' ');
  return [p1, p2, p3].filter((x) => x.trim() !== '');
}

/**
 * Turns a verified judgement into a chat message, or null when the coach should stay quiet (most
 * ordinary moves). Funny wording comes from phrase pools; every factual sentence is built only from the
 * engine analysis and the board (see explain.ts).
 */
export function composeMoveComment(j: Judgement, ctx: ComposeContext): CoachMessage | null {
  const key = `${ctx.fenBefore}|${j.played.uci}`;
  const rng = mulberry32(hashString(key));
  const { who, level } = ctx;
  const { mover, opp } = sidesFor(j, who);
  const fenAfter = j.played.fenAfter;
  const label = moveLabel(ctx.fenBefore, j.played.san);
  const P = mv(j.played.san);
  const c = j.classification;
  const mine = who !== 'opponent';
  const loud = level !== 'quiet';
  const chatty = level === 'chatty';

  const make = (kind: MessageKind, tone: CoachMessage['tone'], paras: string[], ex: Explanation | null = null): CoachMessage => ({
    id: ctx.nextId(),
    key,
    kind,
    tone,
    moveLabel: label,
    text: paras.filter((x) => x.trim() !== '').join('\n\n'),
    evidence: buildEvidence(j, ex),
  });
  const opener = (pool: string) => {
    const list = OPENERS[`${pool}:${who}`] ?? OPENERS[`${pool}:neutral`] ?? [''];
    return pickPhrase(`${pool}:${who}`, list, rng, ctx.recent);
  };

  // ---- the game ended ----
  if (j.terminal === 'checkmate') {
    const o = pickPhrase(`checkmate:${who}`, CHECKMATE[who], rng, ctx.recent);
    const closing = who === 'you' ? `${P} finishes it.` : who === 'opponent' ? `${P} ends it.` : `${P} ends it: ${mover.Subj} wins.`;
    return make('checkmate', who === 'opponent' ? 'bad' : 'good', [o, closing]);
  }
  if (j.terminal === 'stalemate') {
    const thrown = j.winBefore >= 70 && mine;
    const o = pickPhrase(thrown ? 'stalemate-thrown' : 'stalemate', thrown ? STALEMATE_THROWN : STALEMATE, rng, ctx.recent);
    const extra = thrown ? [`Before ${P}, Stockfish had ${mover.subj} ${standingPhrase(j.winBefore)}, so one different move would have kept the win.`] : [];
    return make('stalemate', thrown ? 'bad' : 'neutral', [o, ...extra]);
  }

  // ---- brilliant ----
  if (c === 'brilliant') {
    if (!mine && !loud) return null;
    const idea = j.afterTrace && j.afterTrace.steps.length >= 2 ? [`The idea: ${lineText(fenAfter, j.afterTrace, 4)}.`] : [];
    return make('brilliant', 'good', [
      opener('brilliant'),
      `${cap(mover.subj)} gave up about ${j.sacrifice} points of material with ${P}, but Stockfish says the position holds up: ${mover.subj} ${mover.third ? 'is' : 'are'} still ${standingPhrase(j.winAfter)}.`,
      ...idea,
    ]);
  }

  // ---- a missed forced mate ----
  if (j.missedMateIn !== null && mine && j.bestFacts) {
    const n = j.missedMateIn;
    return make('missedMate', 'bad', [
      opener('missed-mate'),
      `${cap(mover.subj)} had ${mv(j.bestFacts.san)}: checkmate in ${n} ${movesWord(n)}! Instead ${mover.subj} played ${P}.`,
    ]);
  }

  // ---- a queen genuinely left hanging (engine agrees it gets captured, and it costs material) ----
  const hanging = queenHanging(j, ctx);
  if (hanging && mine && (c === 'blunder' || c === 'mistake')) {
    const ex = explainMove(j, { mover, opp }, ctx.rules);
    return make('blunder', 'bad', paragraphs(opener('queen-hanging'), ex, true), ex);
  }

  // ---- mistakes and blunders ----
  if (c === 'blunder' || c === 'mistake') {
    if (mine) {
      const ex = explainMove(j, { mover, opp }, ctx.rules);
      return make(c, 'bad', paragraphs(opener(c), ex, true), ex);
    }
    if (c === 'mistake' && !loud) return null;
    const ex = explainSlip(j, { mover, opp }, ctx.rules);
    return make('opponentMistake', 'good', paragraphs(opener(c), ex, true), ex);
  }

  // ---- a queen under attack in the new position ----
  const sideToMove: Color = j.mover === 'w' ? 'b' : 'w';
  const attackers = queenAttackers(fenAfter, sideToMove, ctx.rules);
  if (attackers.length > 0) {
    const a = attackers[0];
    const userQueen = who === 'opponent';
    if (userQueen || loud) {
      const follow = ctx.after?.lines[0]?.pv[0] ? describeMove(fenAfter, ctx.after.lines[0].pv[0], ctx.rules) : null;
      const sentence = userQueen
        ? `That ${PIECE_NAMES[a.attacker]} on ${a.attackerSquare} can capture your queen.${follow ? ` Stockfish suggests ${mv(follow.san)}.` : ''}`
        : who === 'you'
          ? `Your ${PIECE_NAMES[a.attacker]} on ${a.attackerSquare} attacks their queen.`
          : `${cap(mover.poss)} ${PIECE_NAMES[a.attacker]} on ${a.attackerSquare} attacks the queen.`;
      const pool = userQueen ? 'queen-danger:yours' : who === 'you' ? 'queen-danger:theirs' : 'queen-danger:neutral';
      return make('queenDanger', userQueen ? 'bad' : 'neutral', [pickPhrase(pool, OPENERS[pool], rng, ctx.recent), sentence]);
    }
  }

  // ---- inaccuracies: shorter, but still concrete ----
  if (c === 'inaccuracy') {
    if (mine && loud) {
      const ex = explainMove(j, { mover, opp }, ctx.rules);
      return make('inaccuracy', 'bad', paragraphs(opener('inaccuracy'), ex, false), ex);
    }
    if (!mine && chatty) return make('opponentMistake', 'neutral', [opener('inaccuracy')]);
    return null;
  }

  // ---- good moves: celebrate the notable ones, a quip for a few ordinary ones ----
  const defence = j.winBefore <= 40;
  const notable = j.isBest && mine && (j.played.isCheck || (j.played.captured !== null && j.materialGainWithBest >= 2) || defence);
  if (notable && loud) {
    const facts: string[] = [];
    if (j.played.captured !== null && j.materialGainWithBest >= 2) facts.push(`${P} wins ${pointsPhrase(j.materialGainWithBest)}.`);
    if (j.played.isCheck) facts.push(`${P} comes with check.`);
    if (defence && facts.length === 0) facts.push(`It was a difficult position, with Stockfish having ${mover.subj} ${standingPhrase(j.winBefore)}, and ${P} is exactly what it suggests.`);
    return make('best', 'good', [opener(defence && facts.length === 1 && !j.played.captured ? 'best-defence' : 'best-notable'), ...facts]);
  }

  const p = chatty ? (mine ? 0.7 : 0.25) : level === 'balanced' ? (mine ? 0.12 : 0) : 0;
  if (!chance(rng, p)) return null;
  const small: string[] = [];
  if (j.played.castle) small.push(`${P}: castling, nice and safe.`);
  else if (j.played.developsPiece) small.push(`${P} develops the ${PIECE_NAMES[j.played.piece]}.`);
  else if (j.played.captured) small.push(`${P} takes the ${PIECE_NAMES[j.played.captured]}.`);
  else small.push(`${P}.`);
  return make('good', 'good', [opener('good'), ...small]);
}

export function composeIntro(ctx: { recent: RecentPhrases; nextId: () => string; seed: string }): CoachMessage {
  const rng = mulberry32(hashString(ctx.seed));
  return { id: ctx.nextId(), key: `intro|${ctx.seed}`, kind: 'intro', tone: 'neutral', moveLabel: null, text: pickPhrase('intro', INTROS, rng, ctx.recent), evidence: null };
}

export function composeHint(ctx: { recent: RecentPhrases; nextId: () => string; seed: string }): CoachMessage {
  const rng = mulberry32(hashString(ctx.seed));
  return { id: ctx.nextId(), key: `hint|${ctx.seed}`, kind: 'hint', tone: 'neutral', moveLabel: null, text: pickPhrase('hint', HINT_NO_ENGINE, rng, ctx.recent), evidence: null };
}

/**
 * The greeting when a game opens. If the engine is not running yet, the same bubble also says how to start it,
 * so the person sees one friendly message rather than a greeting followed by a nag.
 */
export function composeGreeting(ctx: { recent: RecentPhrases; nextId: () => string; seed: string }, engineReady: boolean): CoachMessage {
  const intro = composeIntro(ctx);
  if (engineReady) return intro;
  const hint = composeHint(ctx);
  return { ...intro, text: `${intro.text}\n\n${hint.text}` };
}

/** Formats an engine score for the "numbers" view (White's point of view). */
export function scoreText(s: Judgement['evalBefore'] | null): string {
  return s ? formatScore(s) : '–';
}
