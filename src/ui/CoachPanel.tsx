import { useEffect, useState, useSyncExternalStore } from 'react';
import { CLOSE, OPEN } from '../coach/markers';
import { COACH_NAME, moodFor } from '../coach/mood';
import { runCoachSelfTest } from '../coach/selfTest';
import type { CoachSettings, CoachSettingsStore } from '../coach/settings';
import { pickDefaultVoice, type SpeechController, type VoiceInfo } from '../coach/speech';
import type { CoachMessage, CommentaryLevel, Evidence } from '../coach/types';
import type { EngineController, SelfTestItem } from '../engine/controller';
import { formatScore } from '../engine/score';
import type { RulesEngine } from '../rules/types';
import { CoachAvatar } from './CoachAvatar';

const KIND_LABEL: Record<CoachMessage['kind'], string> = {
  intro: 'Hello',
  hint: 'Tip',
  brilliant: 'Brilliant',
  best: 'Best move',
  good: 'Good move',
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  blunder: 'Blunder',
  opponentMistake: 'Opponent slipped',
  missedMate: 'Missed mate',
  queenDanger: 'Queen alert',
  checkmate: 'Checkmate',
  stalemate: 'Stalemate',
};

const TONE_BUBBLE: Record<CoachMessage['tone'], string> = {
  good: 'border-emerald-500/50 bg-emerald-950/40',
  bad: 'border-amber-500/50 bg-amber-950/30',
  neutral: 'border-zinc-600 bg-zinc-800/70',
};
const TONE_TAIL: Record<CoachMessage['tone'], string> = {
  good: 'border-emerald-500/50 bg-emerald-950',
  bad: 'border-amber-500/50 bg-amber-950',
  neutral: 'border-zinc-600 bg-zinc-800',
};
const TAG: Record<CoachMessage['tone'], string> = {
  good: 'bg-emerald-500/15 text-emerald-300',
  bad: 'bg-amber-500/15 text-amber-300',
  neutral: 'bg-zinc-700 text-zinc-300',
};

/** Text with ⟦SAN⟧ markers -> moves shown in a monospace style. */
export function CoachText({ text }: { text: string }) {
  const parts = text.split(new RegExp(`(${OPEN}[^${CLOSE}]+${CLOSE})`));
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith(OPEN) ? (
          <span key={i} className="rounded bg-zinc-950/60 px-1 font-mono text-[0.95em] font-semibold text-zinc-50">
            {p.slice(1, -1)}
          </span>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

/** The message as paragraphs (a blank line separates what happened, what can happen, and what to do). */
export function CoachParagraphs({ text }: { text: string }) {
  const paragraphs = text.split(/\n\s*\n/).filter((p) => p.trim() !== '');
  return (
    <div className="space-y-2.5 text-[15px] leading-relaxed text-zinc-100" data-testid="coach-text">
      {paragraphs.map((p, i) => (
        <p key={i}>
          <CoachText text={p} />
        </p>
      ))}
    </div>
  );
}

const TIMING_LABEL: Record<string, string> = {
  immediate: 'an immediate capture',
  later: 'a tactic a few moves later',
  mate: 'checkmate',
  missed: 'a missed chance to win material',
  positional: 'positional (nothing captured in the engine line)',
  unclear: 'unclear (engine line too short)',
};

function Numbers({ e }: { e: Evidence }) {
  const rows: Array<[string, string]> = [
    ['Move played', e.played],
    ["Engine's best move", e.best ?? (e.bestUci === e.playedUci ? `${e.played} (the move played)` : '–')],
    ['What the engine line shows', e.timing ? (TIMING_LABEL[e.timing] ?? e.timing) : '–'],
    ['Your pieces that could be won now', e.threatened.length > 0 ? e.threatened.join('; ') : 'none found'],
    ["Evaluation before → after (White's view)", `${formatScore(e.evalBefore)} → ${e.evalAfter ? formatScore(e.evalAfter) : 'game over'}`],
    ['Winning chances of the mover', `${e.winBefore.toFixed(0)}% → ${e.winAfter.toFixed(0)}% (lost ${e.lossPoints.toFixed(1)} points)`],
    ['Verdict', e.classification],
    ['Search depth', String(e.depth)],
    ["Engine's reply to the move", e.replySan ? `${e.replySan}${e.replyCaptures ? ` (captures a ${e.replyCaptures})` : ''}` : '–'],
    ['Material lost along that line', `${e.materialLossAfterPlayed}`],
    ['Material gained along the best line', `${e.materialGainWithBest}`],
  ];
  return (
    <div className="mt-2 rounded-md border border-zinc-700 bg-zinc-950/70 p-2 text-[11px]" data-testid="coach-evidence">
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-zinc-500">{k}</dt>
            <dd className="font-mono text-zinc-300">{v}</dd>
          </div>
        ))}
      </dl>
      {e.notes.length > 0 && <p className="mt-1 text-zinc-500">{e.notes.join(' ')}</p>}
      <p className="mt-1 text-zinc-600">These are the numbers behind the coach&apos;s words. “Winning chances” is a standard conversion of the engine score, for display only.</p>
    </div>
  );
}

const LEVELS: Array<[CommentaryLevel, string, string]> = [
  ['quiet', 'Quiet', 'Only big moments: blunders, mistakes, brilliant moves, missed mates'],
  ['balanced', 'Balanced', 'Plus inaccuracies, strong finds and the odd quip'],
  ['chatty', 'Chatty', 'Comments on most moves'],
];

function voiceLabel(v: VoiceInfo): string {
  const short = v.name.replace(/^Microsoft\s+/, '').replace(/\s+-\s+.*$/, '');
  return `${v.natural ? '★ ' : ''}${short} (${v.lang})`;
}

function firstSentence(text: string): string {
  const flat = text.replace(/[\u27e6\u27e7]/g, '').replace(/\s+/g, ' ');
  const m = /^.*?[.!?](?=\s|$)/.exec(flat);
  return (m ? m[0] : flat).slice(0, 90);
}

interface Props {
  messages: CoachMessage[];
  thinking: boolean;
  currentKey: string | null;
  settings: CoachSettings;
  store: CoachSettingsStore;
  speech: SpeechController;
  engine: EngineController;
  rules: RulesEngine;
  engineReady: boolean;
}

export function CoachPanel({ messages, thinking, currentKey, settings, store, speech, engine, rules, engineReady }: Props) {
  const sp = useSyncExternalStore(speech.subscribe, speech.getState);
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [showNumbers, setShowNumbers] = useState(false);
  const [results, setResults] = useState<SelfTestItem[] | null>(null);
  const [testing, setTesting] = useState(false);

  // moving to another move clears a message the person picked from the history
  useEffect(() => setPinnedId(null), [currentKey]);

  const canSpeak = sp.supported && !settings.muted;
  const voiceValue = settings.voiceURI && sp.voices.some((v) => v.uri === settings.voiceURI) ? settings.voiceURI : (pickDefaultVoice(sp.voices) ?? '');
  const opts = { voiceURI: settings.voiceURI ?? pickDefaultVoice(sp.voices), rate: settings.rate };
  const hasNatural = sp.voices.some((v) => v.natural);

  const forThisMove = currentKey ? messages.find((m) => m.key === currentKey) : undefined;
  const shown = (pinnedId ? messages.find((m) => m.id === pinnedId) : undefined) ?? forThisMove ?? messages[messages.length - 1] ?? null;
  const isCurrent = Boolean(shown && forThisMove && shown.id === forThisMove.id);
  const speakingShown = Boolean(shown && sp.speakingId === shown.id);
  const mood = !settings.enabled ? 'neutral' : thinking ? 'thinking' : moodFor(shown?.kind ?? null, shown?.tone ?? 'neutral');

  useEffect(() => setShowNumbers(false), [shown?.id]);

  const play = (m: CoachMessage) => {
    if (!canSpeak) return;
    if (sp.speakingId === m.id) speech.stop();
    else speech.speak(m.id, m.text, opts);
  };
  const statusText = !settings.enabled ? 'Coach is off' : thinking ? 'Checking with Stockfish…' : sp.speakingId ? 'Speaking…' : engineReady ? 'Listening' : 'Waiting for the engine';

  return (
    <section aria-label="Chess coach" className="rounded-xl border border-zinc-800 bg-zinc-900 p-3" data-testid="coach-panel">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold text-zinc-100">{COACH_NAME}</h3>
        <span className="text-xs text-zinc-500" data-testid="coach-status" role="status">{statusText}</span>
        <label className="ml-auto flex items-center gap-1.5 text-xs text-zinc-300">
          <input type="checkbox" checked={settings.enabled} onChange={(e) => { store.update({ enabled: e.target.checked }); if (!e.target.checked) speech.stop(); }} data-testid="coach-enabled" />
          Coach on
        </label>
        <button
          onClick={() => {
            store.update({ muted: !settings.muted });
            speech.stop();
          }}
          aria-pressed={settings.muted}
          disabled={!sp.supported}
          data-testid="coach-mute"
          className={`rounded-md border px-2.5 py-1 text-xs ${settings.muted ? 'border-amber-500/50 bg-amber-500/10 text-amber-300' : 'border-zinc-600 text-zinc-200 hover:bg-zinc-800'} disabled:opacity-40`}
        >
          {settings.muted ? '🔇 Unmute' : '🔈 Mute'}
        </button>
      </div>

      {!sp.supported && (
        <p className="mb-2 rounded-md border border-zinc-700 bg-zinc-800/60 px-3 py-2 text-xs text-zinc-300" data-testid="coach-unsupported">
          This browser can&apos;t speak aloud, so the coach will only write. Everything else works the same.
        </p>
      )}
      {sp.error && (
        <p role="alert" className="mb-2 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300" data-testid="coach-speech-error">
          {sp.error}
        </p>
      )}

      {/* ---- the coach and what they are saying ---- */}
      <div className="flex items-start gap-3 wide:flex-col" data-testid="coach-stage">
        <div className="w-16 shrink-0 sm:w-24 wide:w-24">
          <CoachAvatar mood={mood} speaking={speakingShown} />
        </div>
        <div className="relative min-w-0 flex-1 wide:w-full">
          {thinking ? (
            <div className="relative rounded-2xl rounded-tl-sm border border-zinc-600 bg-zinc-800/70 px-4 py-3" data-testid="coach-typing">
              <span aria-hidden="true" className={`absolute -left-1.5 top-5 h-3 w-3 rotate-45 border-b border-l wide:hidden ${TONE_TAIL.neutral}`} />
              <span aria-hidden="true" className={`absolute -top-1.5 left-10 hidden h-3 w-3 rotate-45 border-l border-t wide:block ${TONE_TAIL.neutral}`} />
              <p className="flex items-center gap-1.5 text-sm text-zinc-300">
                Hmm, let me check that with Stockfish
                <span className="inline-flex gap-1" aria-hidden="true">
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-zinc-400" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-zinc-400 [animation-delay:120ms]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-zinc-400 [animation-delay:240ms]" />
                </span>
              </p>
            </div>
          ) : shown ? (
            <div
              className={`relative rounded-2xl rounded-tl-sm border px-4 pb-3 pt-2.5 ${TONE_BUBBLE[shown.tone]} ${speakingShown ? 'ring-2 ring-emerald-400' : ''}`}
              data-testid="coach-stage-bubble"
              data-kind={shown.kind}
              data-key={shown.key}
              data-message-id={shown.id}
              data-speaking={speakingShown ? 'true' : 'false'}
              data-current={isCurrent ? 'true' : 'false'}
              data-mood={mood}
            >
              <span aria-hidden="true" className={`absolute -left-1.5 top-5 h-3 w-3 rotate-45 border-b border-l wide:hidden ${TONE_TAIL[shown.tone]}`} />
              <span aria-hidden="true" className={`absolute -top-1.5 left-10 hidden h-3 w-3 rotate-45 border-l border-t wide:block ${TONE_TAIL[shown.tone]}`} />
              <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-zinc-400" data-testid="coach-meta">
                {shown.moveLabel && <span className="font-mono text-zinc-300">{shown.moveLabel}</span>}
                <span className={`rounded px-1.5 py-0.5 font-medium ${TAG[shown.tone]}`}>{KIND_LABEL[shown.kind]}</span>
                {!isCurrent && shown.moveLabel && <span className="italic text-zinc-500">earlier comment</span>}
                {speakingShown && (
                  <span className="flex items-center gap-1 text-emerald-300" data-testid="coach-speaking">
                    <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" aria-hidden="true" /> speaking
                  </span>
                )}
              </div>
              <CoachParagraphs text={shown.text} />
              <div className="mt-2.5 flex items-center gap-2">
                {shown.evidence && (
                  <button onClick={() => setShowNumbers((v) => !v)} aria-expanded={showNumbers} data-testid="coach-numbers" className="rounded-md px-2 py-1 text-xs text-zinc-400 hover:bg-zinc-700/50">
                    {showNumbers ? 'Hide the numbers' : 'Show the numbers'}
                  </button>
                )}
                <button
                  onClick={() => play(shown)}
                  disabled={!canSpeak}
                  aria-label={speakingShown ? 'Stop speaking this message' : 'Play this message aloud'}
                  title={!canSpeak ? (settings.muted ? 'Muted: unmute to hear the coach' : 'Speech is not available in this browser') : speakingShown ? 'Stop' : 'Play aloud'}
                  data-testid="coach-speak"
                  className="ml-auto rounded-full border border-zinc-500 px-3 py-1 text-xs text-zinc-100 hover:bg-zinc-700/60 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {speakingShown ? '■ Stop' : '🔊 Play'}
                </button>
              </div>
              {showNumbers && shown.evidence && <Numbers e={shown.evidence} />}
            </div>
          ) : (
            <div className="relative rounded-2xl rounded-tl-sm border border-zinc-600 bg-zinc-800/70 px-4 py-3 text-sm text-zinc-300" data-testid="coach-empty">
              <span aria-hidden="true" className={`absolute -left-1.5 top-5 h-3 w-3 rotate-45 border-b border-l wide:hidden ${TONE_TAIL.neutral}`} />
              <span aria-hidden="true" className={`absolute -top-1.5 left-10 hidden h-3 w-3 rotate-45 border-l border-t wide:block ${TONE_TAIL.neutral}`} />
              {settings.enabled ? 'Step through the game and I will chime in.' : 'Turn the coach on to hear what it thinks.'}
            </div>
          )}
        </div>
      </div>

      {/* ---- earlier comments ---- */}
      <details className="mt-3 rounded-md border border-zinc-800 bg-zinc-950/40 p-2 text-xs" data-testid="coach-history">
        <summary className="cursor-pointer select-none text-zinc-300">Earlier comments ({messages.length})</summary>
        <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto pr-1" data-testid="coach-history-list">
          {messages.length === 0 && <li className="text-zinc-500">Nothing yet.</li>}
          {messages.map((m) => (
            <li key={m.id} className="flex items-center gap-1.5" data-testid="coach-history-item" data-kind={m.kind} data-key={m.key} data-message-id={m.id}>
              <button onClick={() => setPinnedId(m.id)} className="flex min-w-0 flex-1 items-center gap-2 rounded px-1.5 py-1 text-left hover:bg-zinc-800" data-testid="coach-history-show">
                {m.moveLabel && <span className="shrink-0 font-mono text-zinc-400">{m.moveLabel}</span>}
                <span className={`shrink-0 rounded px-1 ${TAG[m.tone]}`}>{KIND_LABEL[m.kind]}</span>
                <span className="truncate text-zinc-400">{firstSentence(m.text)}</span>
              </button>
              <button onClick={() => play(m)} disabled={!canSpeak} aria-label="Play this earlier message aloud" data-testid="coach-history-play" className="shrink-0 rounded border border-zinc-700 px-1.5 py-0.5 text-zinc-300 hover:bg-zinc-800 disabled:opacity-40">
                {sp.speakingId === m.id ? '■' : '🔊'}
              </button>
            </li>
          ))}
        </ul>
      </details>

      {/* ---- settings ---- */}
      <details className="mt-2 rounded-md border border-zinc-800 bg-zinc-950/40 p-2 text-xs" data-testid="coach-settings">
        <summary className="cursor-pointer select-none text-zinc-300">Voice and commentary settings</summary>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <label className="flex items-center gap-2 text-zinc-300">
            <input type="checkbox" checked={settings.autoVoice} onChange={(e) => store.update({ autoVoice: e.target.checked })} disabled={!sp.supported} data-testid="coach-auto" />
            Auto voice (read new messages aloud)
          </label>
          <label className="flex items-center gap-2 text-zinc-300">
            Commentary
            <select value={settings.level} onChange={(e) => store.update({ level: e.target.value as CommentaryLevel })} className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-zinc-100" data-testid="coach-level">
              {LEVELS.map(([v, label]) => (
                <option key={v} value={v}>{label}</option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-zinc-300 sm:col-span-2">
            Voice
            <select
              value={voiceValue}
              onChange={(e) => store.update({ voiceURI: e.target.value === '' ? null : e.target.value })}
              disabled={!sp.supported || sp.voices.length === 0}
              className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-zinc-100 disabled:opacity-50"
              data-testid="coach-voice"
            >
              {sp.voices.length === 0 ? <option value="">{sp.supported ? 'Browser default (no list available)' : 'Not available'}</option> : null}
              {sp.voices.map((v) => (
                <option key={v.uri} value={v.uri}>{voiceLabel(v)}</option>
              ))}
            </select>
          </label>
          {sp.supported && sp.voices.length > 0 && !hasNatural && (
            <p className="text-zinc-400 sm:col-span-2" data-testid="coach-voice-tip">
              Want a much more human voice? <strong className="text-zinc-200">Microsoft Edge</strong> offers free “Natural” voices (marked ★) that sound far less robotic than the standard Windows voices. They need an internet connection. Chrome does not offer them.
            </p>
          )}
          {sp.brokenVoices && (
            <p className="text-amber-300 sm:col-span-2" data-testid="coach-voice-broken">
              Your browser listed some voices without names, so they were left out. If you use Edge, updating it (Settings → About Microsoft Edge) usually brings the Natural voices back.
            </p>
          )}
          <label className="flex items-center gap-2 text-zinc-300 sm:col-span-2">
            Speed
            <input type="range" min={0.6} max={1.6} step={0.1} value={settings.rate} onChange={(e) => store.update({ rate: Number(e.target.value) })} disabled={!sp.supported} className="flex-1" data-testid="coach-rate" aria-label="Speech speed" />
            <span className="w-10 text-right font-mono text-zinc-400" data-testid="coach-rate-label">{settings.rate.toFixed(1)}×</span>
            <button
              onClick={() => speech.speak('voice-test', 'Hi! This is how I sound. Ready to look at some chess?', opts)}
              disabled={!canSpeak}
              className="rounded-md border border-zinc-600 px-2 py-1 text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
              data-testid="coach-test-voice"
            >
              Test voice
            </button>
          </label>
        </div>
        <p className="mt-2 text-zinc-500">{LEVELS.find(([v]) => v === settings.level)?.[2]}.</p>
        <div className="mt-3 border-t border-zinc-800 pt-2">
          <button
            onClick={async () => {
              setTesting(true);
              setResults(null);
              try {
                setResults(await runCoachSelfTest(engine, rules));
              } finally {
                setTesting(false);
              }
            }}
            disabled={!engineReady || testing}
            data-testid="coach-selftest"
            className="rounded-md border border-zinc-600 px-3 py-1.5 text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
          >
            {testing ? 'Testing the coach…' : 'Run coach self-test (real Stockfish)'}
          </button>
          {!engineReady && <span className="ml-2 text-zinc-500">Start the engine first.</span>}
          {results && (
            <ul className="mt-2 space-y-1.5" data-testid="coach-selftest-results">
              {results.map((r) => (
                <li key={r.name} className={r.ok ? 'text-emerald-300' : 'text-red-300'}>
                  <span className="font-semibold">{r.ok ? 'PASS' : 'FAIL'}</span> · {r.name}
                  <span className="block text-zinc-500">{r.detail}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </details>
    </section>
  );
}
