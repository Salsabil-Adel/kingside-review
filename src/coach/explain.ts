import { parsePlacement } from '../board/fen';
import type { RulesEngine } from '../rules/types';
import type { Judgement } from './judge';
import { lineText } from './lineText';
import { mv } from './markers';
import { PIECE_NAMES, PIECE_VALUES, pointsPhrase, type MoveFacts, type Trace } from './moveFacts';
import type { Side } from './phrases';
import { threatsAgainst, type Threat } from './threats';
import type { Color, PieceType } from './types';

/**
 * What kind of problem the engine's line shows:
 *  immediate  - the opponent's best reply wins material right away
 *  later      - material is lost a few moves down the line (a tactic, not an immediate capture)
 *  mate       - the line ends in checkmate against the mover
 *  missed     - nothing is lost, but the engine's line wins material that the played move did not
 *  positional - the engine line loses no material; it is a quieter disadvantage
 *  unclear    - the engine gave too little to say anything reliable
 */
export type Timing = 'immediate' | 'later' | 'mate' | 'missed' | 'positional' | 'unclear';

/** A piece and square mentioned in the text, with the position it was read from (so tests can re-check it). */
export interface ClaimRef {
  fen: string;
  square: string;
  type: PieceType;
  color: Color;
}

export interface Explanation {
  timing: Timing;
  /** What was done wrong. */
  mistake: string[];
  /** What the opponent can do, what is threatened, the likely continuation. */
  threat: string[];
  /** What to play instead, why it is better, what happens after it. */
  fix: string[];
  /** An honest limit, when the engine's line does not support more. */
  caveat: string | null;
  claims: ClaimRef[];
  /** null = could not be assessed in that position. */
  threatsBefore: Threat[] | null;
  threatsAfter: Threat[] | null;
}

export interface ExplainSides {
  /** The side that made the move. */
  mover: Side;
  /** The other side. */
  opp: Side;
}

const nameOf = (t: PieceType) => PIECE_NAMES[t];
const movesWord = (n: number) => (n === 1 ? 'move' : 'moves');
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');

export function joinList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** How good the engine thinks a position is for one side, in plain words (never a number). */
export function standingPhrase(win: number): string {
  if (win >= 90) return 'completely winning';
  if (win >= 70) return 'clearly better';
  if (win >= 57) return 'a bit better';
  if (win >= 43) return 'about equal';
  if (win >= 30) return 'a bit worse';
  if (win >= 10) return 'clearly worse';
  return 'in big trouble';
}

interface Capture {
  index: number;
  step: Trace['steps'][number];
  /** The capturing side's material lead right after the reply to that capture. */
  netAfter: number;
}

/** The first capture in an engine line made by `color`, and how the material stands once it has been answered. */
function firstCaptureBy(trace: Trace | null, color: Color): Capture | null {
  if (!trace) return null;
  for (let i = 0; i < trace.steps.length; i++) {
    const step = trace.steps[i];
    if (step.color === color && step.captured) {
      const net = trace.nets[Math.min(i + 1, trace.nets.length - 1)];
      // nets are from the point of view of the side that moves first in the trace
      const startedBy = trace.steps[0].color;
      return { index: i, step, netAfter: startedBy === color ? net : -net };
    }
  }
  return null;
}

function withTurn(fen: string, side: Color): string {
  const parts = fen.trim().split(/\s+/);
  parts[1] = side;
  parts[3] = '-';
  return parts.join(' ');
}

/** True when the piece on `from` could have recaptured on `square` after the opponent's first capture there. */
function wasDefender(fenBefore: string, mover: Color, square: string, from: string, rules: RulesEngine): boolean {
  const opp = other(mover);
  const turn: Color = fenBefore.split(' ')[1] === 'b' ? 'b' : 'w';
  if (turn !== opp && rules.status(fenBefore).inCheck) return false;
  const probe = turn === opp ? fenBefore : withTurn(fenBefore, opp);
  const board = parsePlacement(probe);
  const cheapest = rules
    .legalMoves(probe)
    .filter((m) => m.to === square && board.has(m.from))
    .sort((a, b) => (board.get(a.from)!.type === 'k' ? 100 : 0) - (board.get(b.from)!.type === 'k' ? 100 : 0))[0];
  if (!cheapest) return false;
  const after = rules.play(probe, { from: cheapest.from, to: cheapest.to, promotion: cheapest.promotion });
  return after ? rules.legalMoves(after.fenAfter).some((m) => m.from === from && m.to === square) : false;
}

/** Looks pieces up on the board, words them, and records each mention so tests can re-verify it. */
class Refs {
  readonly claims: ClaimRef[] = [];
  /** "your bishop on c4" (owner words supplied by the caller). */
  owned(fen: string, square: string, possessive: string): string | null {
    const piece = parsePlacement(fen).get(square);
    if (!piece) return null;
    this.claims.push({ fen, square, type: piece.type, color: piece.color });
    return `${possessive} ${nameOf(piece.type)} on ${square}`;
  }
  /** "the knight on f4" */
  the(fen: string, square: string): string | null {
    const piece = parsePlacement(fen).get(square);
    if (!piece) return null;
    this.claims.push({ fen, square, type: piece.type, color: piece.color });
    return `the ${nameOf(piece.type)} on ${square}`;
  }
}

function timingFrom(j: Judgement, startedBy: Color): { timing: Timing; capture: Capture | null } {
  const capture = firstCaptureBy(j.afterTrace, startedBy);
  if (j.allowsMateIn !== null) return { timing: 'mate', capture };
  if (capture && capture.netAfter >= 1) return { timing: capture.index === 0 ? 'immediate' : 'later', capture };
  const reliable = j.depth >= 8 && (j.afterTrace?.steps.length ?? 0) >= 1;
  return { timing: reliable ? 'positional' : 'unclear', capture };
}

/**
 * Explains a mistake in plain chess language, using only (a) real legal-move facts about the board and
 * (b) the engine's own lines. Each sentence is produced only when the fact behind it checks out.
 */
export function explainMove(j: Judgement, sides: ExplainSides, rules: RulesEngine): Explanation {
  const { mover, opp } = sides;
  const m = j.mover;
  const after = j.afterTrace;
  const best = j.bestTrace;
  const fenAfter = j.played.fenAfter;
  const refs = new Refs();
  const P = mv(j.played.san);
  const pieceName = nameOf(j.played.piece);
  const reply = j.replyFacts;

  const threatsBefore = threatsAgainst(j.fenBefore, m, rules);
  const threatsAfter = threatsAgainst(fenAfter, m, rules);
  const base = timingFrom(j, other(m));
  const oppCapture = base.capture;
  let timing = base.timing;
  // Nothing is lost, but the engine's best line wins material that the played move does not.
  const playedNet = (j.played.captured ? PIECE_VALUES[j.played.captured] : 0) - j.materialLost;
  const missedGap = j.materialGainWithBest - playedNet;
  if ((timing === 'positional' || timing === 'unclear') && !j.isBest && j.bestFacts && missedGap >= 2) timing = 'missed';
  const tactical = timing === 'immediate' || timing === 'later';

  const mistake: string[] = [];
  const threat: string[] = [];
  const fix: string[] = [];
  let caveat: string | null = null;

  // ---- 1. What did I just do wrong? ----
  const replyVictimSquare = reply?.captured ? reply.to : null;
  const list = threatsAfter ?? [];
  const primary = tactical && list.length > 0 ? (list.find((t) => t.victimSquare === replyVictimSquare) ?? list[0]) : null;

  if (timing === 'mate') {
    mistake.push(`That move allows checkmate.`);
  } else if (primary) {
    const attacker = refs.the(fenAfter, primary.attackerSquare);
    const victim = refs.owned(fenAfter, primary.victimSquare, mover.poss);
    const knownBefore = threatsBefore !== null;
    const wasAttacked = knownBefore && threatsBefore.some((b) => b.victimSquare === primary.victimSquare && b.victim === primary.victim);
    if (primary.victimSquare === j.played.to) {
      refs.owned(fenAfter, j.played.to, mover.poss);
      mistake.push(
        `${cap(mover.subj)} moved ${mover.poss} ${pieceName} to ${j.played.to}, where ${attacker} can capture it${primary.undefended ? ' and nothing protects it' : ', and the exchange costs material'}.`,
      );
    } else if (!knownBefore) {
      mistake.push(`After that move, ${attacker} can capture ${victim}${primary.undefended ? ' and nothing protects it' : ' and win material'}.`);
    } else if (wasAttacked) {
      mistake.push(`${cap(victim ?? 'a piece')} was already under attack from ${attacker}, and ${P} did not deal with it.`);
    } else if (primary.undefended && wasDefender(j.fenBefore, m, primary.victimSquare, j.played.from, rules)) {
      mistake.push(`${cap(mover.poss)} ${pieceName} was protecting ${victim}, and moving it away left that piece with no protection.`);
    } else if (primary.undefended) {
      mistake.push(`That move left ${victim} unprotected.`);
    } else {
      mistake.push(`After that move, ${attacker} can take ${victim}, and even with a recapture that wins material.`);
    }
  } else if (tactical) {
    mistake.push(`That move lets ${opp.subj} win material.`);
  } else if (timing === 'missed' && j.bestFacts) {
    const bf = j.bestFacts;
    const target = bf.captured && parsePlacement(j.fenBefore).get(bf.to) ? refs.owned(j.fenBefore, bf.to, opp.poss) : null;
    mistake.push(
      target
        ? `${cap(mover.subj)} missed a chance to win material: ${mv(bf.san)} takes ${target}.`
        : `${cap(mover.subj)} missed a chance to win material: the engine's line with ${mv(bf.san)} comes out ${pointsPhrase(missedGap)} ahead.`,
    );
  } else {
    // nothing is captured in the engine's line: describe the size of the slip in words, not numbers
    const edge = j.winBefore >= 57 ? `${mover.poss} advantage` : `${mover.poss} chances`;
    mistake.push(
      j.loss >= 15 ? `That swung the game a lot, even though nothing gets captured right away.` : j.loss >= 10 ? `That gave away a good chunk of ${edge}.` : `That gave away a little of ${edge}.`,
    );
  }

  // ---- 2/3/4. What can my opponent do? Which pieces are threatened? What is the likely continuation? ----
  if (timing === 'mate' && reply?.isMate) {
    threat.push(`${cap(opp.subj)} ${opp.subj === 'you' ? 'have' : 'has'} ${mv(reply.san)}, which is checkmate.`);
  } else if (timing === 'mate') {
    threat.push(`${cap(opp.subj)} can force checkmate in ${j.allowsMateIn} ${movesWord(j.allowsMateIn as number)}.`);
    if (after && after.steps.length >= 2) threat.push(`The likely continuation: ${lineText(fenAfter, after, 4)}.`);
  } else if (timing === 'immediate' && reply) {
    const target = reply.captured ? (parsePlacement(fenAfter).get(reply.to) ? refs.owned(fenAfter, reply.to, mover.poss) : 'a pawn') : null;
    threat.push(`${cap(opp.subj)} can now play ${mv(reply.san)}${target ? `, capturing ${target}` : ''}${reply.isCheck ? ' with check' : ''}.`);
    const others = list.filter((t) => t.victimSquare !== replyVictimSquare).slice(0, 2);
    const names = others.map((t) => refs.owned(fenAfter, t.victimSquare, mover.poss)).filter((x): x is string => x !== null);
    if (names.length > 0) threat.push(`Right now ${joinList(names)} can also be captured.`);
    if (after && after.steps.length >= 2) {
      threat.push(`The likely continuation: ${lineText(fenAfter, after, 4)}${j.materialLost >= 1 ? `, leaving ${mover.subj} ${pointsPhrase(j.materialLost)} down` : ''}.`);
    }
  } else if (timing === 'later' && oppCapture && after) {
    const sq = oppCapture.step.uci.slice(2, 4);
    const victimPiece = oppCapture.step.captured ? `${mover.poss} ${nameOf(oppCapture.step.captured)}` : 'a piece';
    threat.push(`Nothing is hanging this very second, but the engine's line shows trouble a few moves later: ${lineText(fenAfter, after, Math.min(after.steps.length, oppCapture.index + 2))}.`);
    threat.push(`In that line ${opp.subj} win${opp.subj === 'you' ? '' : 's'} ${victimPiece} on ${sq}.`);
  } else if (timing === 'positional') {
    caveat = `There is no immediate tactic here: in the engine's line nothing gets captured. It is more about the position than a direct threat.`;
  } else if (timing === 'unclear') {
    caveat = `The engine's line is too short to point to a specific threat, so I would rather not guess at one.`;
  }

  // ---- 5/6/7. What should I have played? Why is it better? What happens after it? ----
  const b = j.bestFacts;
  if (!j.isBest && b) {
    const bestAfterThreats = threatsAgainst(b.fenAfter, m, rules);
    const victimThreat = primary ?? (threatsBefore && threatsBefore.length > 0 ? threatsBefore[0] : null);
    const how = howBestHelps(b, victimThreat, bestAfterThreats, j, mover.poss, refs, rules);
    const lead = tactical || timing === 'mate' || timing === 'missed' ? `${cap(mover.subj)} should have played` : `A stronger move was`;
    fix.push(`${lead} ${mv(b.san)}${how ? `, ${how}` : ''}.`);

    if (best && best.steps.length >= 2 && best.fens[1]) {
      const bestReply = best.steps[1];
      const afterReply = threatsAgainst(best.fens[1], m, rules);
      const took = bestReply.captured ? `, taking ${bestReply.captured === 'p' ? 'a pawn' : `a ${nameOf(bestReply.captured)}`}` : '';
      const state =
        afterReply !== null && afterReply.length === 0 && best.net >= 0
          ? `and none of ${mover.poss} pieces would be in danger`
          : `and ${mover.subj} ${mover.subj === 'you' ? 'stay' : 'stays'} ${standingPhrase(j.winBefore)}`;
      fix.push(`After ${mv(b.san)}, ${opp.subj} would most likely answer ${mv(bestReply.san)}${took}, ${state}.`);
    } else {
      fix.push(`With ${mv(b.san)}, ${mover.subj} ${mover.subj === 'you' ? 'stay' : 'stays'} ${standingPhrase(j.winBefore)}.`);
    }
    if (!how && !tactical && timing !== 'mate' && timing !== 'missed') {
      caveat = `${caveat ? `${caveat} ` : ''}The difference is subtle, so I cannot point to one concrete reason.`;
    }
  } else if (!j.isBest) {
    caveat = `${caveat ? `${caveat} ` : ''}I cannot describe the engine's preferred move reliably here.`;
  }

  return { timing, mistake, threat, fix, caveat, claims: refs.claims, threatsBefore, threatsAfter };
}

/** True when, after the better move, the piece that just moved could itself recapture on `square`. */
function bestMoveProtects(b: MoveFacts, square: string, rules: RulesEngine): boolean {
  const board = parsePlacement(b.fenAfter);
  const cheapest = rules
    .legalMoves(b.fenAfter)
    .filter((m) => m.to === square && board.has(m.from))
    .sort((x, y) => (board.get(x.from)!.type === 'k' ? 100 : 0) - (board.get(y.from)!.type === 'k' ? 100 : 0))[0];
  if (!cheapest) return false;
  const after = rules.play(b.fenAfter, { from: cheapest.from, to: cheapest.to, promotion: cheapest.promotion });
  return after ? rules.legalMoves(after.fenAfter).some((m) => m.from === b.to && m.to === square) : false;
}

/**
 * How the better move helps, in plain words, only when that can be verified: it mates, takes the
 * attacker, moves the attacked piece somewhere safe, protects it, wins material, castles, develops, or checks.
 */
function howBestHelps(b: MoveFacts, victim: Threat | null, afterBest: Threat[] | null, j: Judgement, poss: string, refs: Refs, rules: RulesEngine): string | null {
  if (b.isMate) return `which is checkmate`;
  const ev = j.evalBefore;
  if (ev.kind === 'mate' && ev.value !== 0 && (j.mover === 'w' ? ev.value > 0 : ev.value < 0)) {
    const n = Math.abs(ev.value);
    return `which leads to checkmate in ${n} ${movesWord(n)}`;
  }
  if (victim) {
    const stillThreatened = (sq: string) => (afterBest ?? []).some((t) => t.victimSquare === sq);
    const known = afterBest !== null;
    if (victim.victimSquare === j.played.to && b.from === j.played.from && known && !stillThreatened(b.to)) {
      return `putting ${poss} ${nameOf(victim.victim)} on a safe square instead`;
    }
    if (b.to === victim.attackerSquare && b.captured) {
      return `taking the ${nameOf(b.captured)} that was attacking it`;
    }
    if (b.from === victim.victimSquare) {
      return known && !stillThreatened(b.to) ? `moving ${poss} ${nameOf(victim.victim)} to safety` : `moving ${poss} ${nameOf(victim.victim)}`;
    }
    if (known && !stillThreatened(victim.victimSquare) && j.materialGainWithBest < 1) {
      const piece = refs.owned(b.fenAfter, victim.victimSquare, poss);
      if (piece) return bestMoveProtects(b, victim.victimSquare, rules) ? `protecting ${piece}` : `dealing with the threat to ${piece}`;
    }
  }
  if (b.captured && j.materialGainWithBest >= 1) {
    return j.materialGainWithBest >= 3 ? `winning ${pointsPhrase(j.materialGainWithBest)}` : `grabbing the ${nameOf(b.captured)} on ${b.to}`;
  }
  if (b.castle) return `castling ${b.castle === 'kingside' ? 'short' : 'long'} to tuck the king away and bring a rook into play`;
  if (b.developsPiece) return `developing ${poss} ${nameOf(b.piece)}`;
  if (b.isCheck) return `with check`;
  return null;
}

/**
 * The same idea from the other side of the board: the OPPONENT just slipped. Tells the player what they
 * can now win or do, using only verified facts and the engine's line.
 */
export function explainSlip(j: Judgement, sides: ExplainSides, rules: RulesEngine): Explanation {
  const { mover, opp } = sides; // mover = the one who slipped, opp = the player who benefits
  const m = j.mover;
  const fenAfter = j.played.fenAfter;
  const refs = new Refs();
  const threatsBefore = threatsAgainst(j.fenBefore, m, rules);
  const threatsAfter = threatsAgainst(fenAfter, m, rules);
  const reply = j.replyFacts;
  const after = j.afterTrace;
  const gain = after ? Math.max(0, after.net) : 0;
  const { timing } = timingFrom(j, other(m));

  const mistake: string[] = [];
  const threat: string[] = [];
  let caveat: string | null = null;

  const list = threatsAfter ?? [];
  const primary = (timing === 'immediate' || timing === 'later') && list.length > 0 ? (list.find((t) => reply?.captured && t.victimSquare === reply.to) ?? list[0]) : null;

  if (timing === 'mate') {
    mistake.push(`That move walks into checkmate.`);
  } else if (primary) {
    const victim = refs.owned(fenAfter, primary.victimSquare, mover.poss);
    const attacker = refs.owned(fenAfter, primary.attackerSquare, opp.poss);
    mistake.push(`${cap(victim ?? 'a piece')} is now ${primary.undefended ? 'hanging' : 'short of protection'}, and ${attacker} can take it.`);
  } else if (timing === 'immediate' || timing === 'later') {
    mistake.push(`That move lets ${opp.subj} win material.`);
  } else if (timing === 'positional') {
    mistake.push(`It is not a blunder you can pounce on right away, but the engine thinks it helped ${opp.subj}.`);
  } else {
    mistake.push(`The engine thinks that was not their best.`);
  }

  if (timing === 'mate' && reply?.isMate) {
    threat.push(`${mv(reply.san)} is checkmate!`);
  } else if (timing === 'mate') {
    threat.push(`${cap(opp.subj)} can force checkmate in ${j.allowsMateIn} ${movesWord(j.allowsMateIn as number)}${reply ? `, starting with ${mv(reply.san)}` : ''}.`);
  } else if (timing === 'immediate' && reply) {
    const target = reply.captured ? (parsePlacement(fenAfter).get(reply.to) ? refs.owned(fenAfter, reply.to, mover.poss) : 'a pawn') : null;
    threat.push(`Stockfish's move for ${opp.subj} is ${mv(reply.san)}${target ? `, capturing ${target}` : ''}${reply.isCheck ? ' with check' : ''}.`);
    if (after && after.steps.length >= 2) threat.push(`The likely continuation: ${lineText(fenAfter, after, 4)}${gain >= 1 ? `, which wins ${pointsPhrase(gain)}` : ''}.`);
  } else if (timing === 'later' && reply && after) {
    threat.push(`Stockfish's line goes ${lineText(fenAfter, after, 4)}, and a few moves later ${opp.subj} come${opp.subj === 'you' ? '' : 's'} out ahead.`);
  } else if (timing === 'positional' && reply) {
    threat.push(`Stockfish's pick for ${opp.subj} is ${mv(reply.san)}.`);
    caveat = `There is no immediate tactic in the engine's line, so this is a smaller edge.`;
  } else {
    caveat = `The engine's line is too short to point to anything specific.`;
  }
  return { timing, mistake, threat, fix: [], caveat, claims: refs.claims, threatsBefore, threatsAfter };
}
