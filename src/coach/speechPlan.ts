import { hashString, mulberry32, type Rng } from './random';
import { MARKED_MOVE, MOVE_NUMBER_BEFORE_MARKER } from './markers';
import { sanToSpeech } from './notation';

/**
 * Turns coach text into a SPEAKING PLAN: short pieces with their own pace, pitch and the pause that follows.
 * Browsers cannot take SSML, so natural delivery has to come from how the text is cut up and paced:
 * sentences breathe, "..." hesitates, "!" gets a little energy, a question lifts, paragraphs get a real
 * pause, and no two sentences share exactly the same rhythm.
 */
export type VoiceKind = 'neural' | 'google' | 'standard';

export interface SpeechSegment {
  text: string;
  /** Multiplier on the user's chosen speed. */
  rate: number;
  pitch: number;
  pauseAfterMs: number;
}

export interface PlanOptions {
  seed: string;
  voiceKind: VoiceKind;
}

const EMOJI = /[\p{Extended_Pictographic}\uFE0F\u200D]/gu;
const MAX_PIECE = 170;

/** Kind of voice from its name. Edge's cloud voices are "... Online (Natural)": they already phrase well. */
export function voiceKindOf(name: string | null | undefined): VoiceKind {
  const n = (name ?? '').toLowerCase();
  if (/natural|neural|online/.test(n)) return 'neural';
  if (/google/.test(n)) return 'google';
  return 'standard';
}

/** Long runs of moves are tiring to listen to: keep the first three, then "and so on". */
function shortenMoveRuns(text: string): string {
  const run = /(?:(?:\d+\.{1,3}\s+)?\u27e6[^\u27e7]+\u27e7[\s,]*){4,}/g;
  return text.replace(run, (match) => {
    const moves = [...match.matchAll(MARKED_MOVE)].map((m) => m[0]);
    const kept = moves.slice(0, 3).join(' ');
    return `${kept} and so on `;
  });
}

/** Everything that should never be read out: markers, emoji, number asides, move numbers. */
function cleanForSpeech(paragraph: string): string {
  return shortenMoveRuns(paragraph)
    .replace(MOVE_NUMBER_BEFORE_MARKER, '')
    .replace(MARKED_MOVE, (_m, san: string) => sanToSpeech(san))
    .replace(/\s*\((?:about\s+)?\d+\s+points?\)/gi, '') // "a piece (about 3 points)" -> "a piece"
    .replace(EMOJI, '')
    .replace(/%/g, ' percent')
    .replace(/\s+[\u2014\u2013]\s+/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Splits into sentences, keeping the closing punctuation ("...", "!", "?", "."). */
function sentencesOf(paragraph: string): string[] {
  const out: string[] = [];
  const re = /[^.!?]+(?:\.{3}|[.!?])+(?:\s+|$)|[^.!?]+$/g;
  for (const m of paragraph.match(re) ?? []) {
    const t = m.trim();
    if (t) out.push(t);
  }
  return out;
}

/** Breaks a long sentence at commas/colons into phrases that can be said in one breath. */
function phrasesOf(sentence: string): string[] {
  if (sentence.length <= MAX_PIECE) return [sentence];
  const parts: string[] = [];
  let rest = sentence;
  while (rest.length > MAX_PIECE) {
    let cut = Math.max(rest.lastIndexOf(', ', MAX_PIECE), rest.lastIndexOf(': ', MAX_PIECE));
    if (cut < MAX_PIECE / 3) cut = rest.lastIndexOf(' ', MAX_PIECE);
    if (cut <= 0) cut = MAX_PIECE;
    parts.push(rest.slice(0, cut + 1).trim());
    rest = rest.slice(cut + 1).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export function planSpeech(displayText: string, opts: PlanOptions): SpeechSegment[] {
  const rng: Rng = mulberry32(hashString(`speech|${opts.seed}`));
  const neural = opts.voiceKind === 'neural';
  const paragraphs = displayText.split(/\n\s*\n/).map(cleanForSpeech).filter((p) => p !== '');
  const plan: SpeechSegment[] = [];

  paragraphs.forEach((paragraph, pi) => {
    const sentences = sentencesOf(paragraph);
    sentences.forEach((sentence, si) => {
      const first = pi === 0 && si === 0;
      const lastOfParagraph = si === sentences.length - 1;
      const lastOfAll = pi === paragraphs.length - 1 && lastOfParagraph;
      const ends = /\.{3}$/.test(sentence) ? '...' : (sentence.match(/[.!?]$/)?.[0] ?? '.');

      // base pace and pitch for this sentence
      let rate = 1 + (rng() - 0.5) * (neural ? 0.05 : 0.08); // +-2.5% / +-4%
      let pitch = 1;
      if (!neural) pitch += (rng() - 0.5) * 0.05;
      if (first) rate *= 1.04; // the opening line is livelier
      if (lastOfAll) rate *= 0.96; // the last line lands a little slower
      if (ends === '!') {
        rate *= 1.05;
        if (!neural) pitch += 0.07;
      } else if (ends === '?') {
        if (!neural) pitch += 0.09;
      } else if (ends === '...') {
        rate *= 0.93;
      }
      // pauses after the sentence
      let pause = neural ? 160 + Math.round(rng() * 90) : 260 + Math.round(rng() * 160);
      if (ends === '...') pause += 220;
      if (ends === '!') pause += 60;
      if (lastOfParagraph) pause = (neural ? 480 : 650) + Math.round(rng() * 120);

      const phrases = phrasesOf(sentence);
      phrases.forEach((text, k) => {
        const lastPhrase = k === phrases.length - 1;
        plan.push({
          text,
          rate: clamp(rate * (lastPhrase ? 1 : 1.01), 0.6, 1.4),
          pitch: clamp(pitch, 0.8, 1.3),
          pauseAfterMs: lastPhrase ? pause : neural ? 60 : 130,
        });
      });
    });
  });
  if (plan.length > 0) plan[plan.length - 1].pauseAfterMs = 0;
  return plan;
}
