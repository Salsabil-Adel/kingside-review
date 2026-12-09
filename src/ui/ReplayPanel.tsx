import { useCallback, useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import { Board } from '../board/Board';
import { findKing, formatSanLine } from '../board/fen';
import { pickDefaultVoice } from '../coach/speech';
import { userSide } from '../domain/format';
import type { ImportedGame } from '../domain/types';
import type { EngineController } from '../engine/controller';
import type { AnalysisHandle } from '../engine/UciEngine';
import {
  canExplore, canGoNext, canGoPrev, currentFen, gameFenAt, initialReplayState, lastMoveSquares, playablePlies, replayReducer, squaresOfUci,
  type ReplayAction, type ReplayState,
} from '../replay/model';
import type { PromotionPiece, RulesEngine } from '../rules/types';
import { CoachPanel } from './CoachPanel';
import { EnginePanel, type EngineSettings } from './EnginePanel';
import { EvalBar } from './EvalBar';
import { EvalDisplay, type AnalysisView } from './EvalDisplay';
import { MoveList } from './MoveList';
import { useCoach, type CoachLastMove } from './useCoach';
import type { CoachSettingsStore } from '../coach/settings';
import type { SpeechController } from '../coach/speech';
import type { AnalysisCache } from '../engine/cache';

interface Props {
  game: ImportedGame;
  username: string | null;
  rules: RulesEngine;
  engine: EngineController;
  speech: SpeechController;
  coachStore: CoachSettingsStore;
  cache: AnalysisCache;
}

const PROMOTIONS: Array<[PromotionPiece, string]> = [['q', 'Queen'], ['r', 'Rook'], ['b', 'Bishop'], ['n', 'Knight']];

export function ReplayPanel({ game, username, rules, engine, speech, coachStore, cache }: Props) {
  const reducer = useCallback((s: ReplayState, a: ReplayAction) => replayReducer(s, a, game, rules), [game, rules]);
  const [state, dispatch] = useReducer(reducer, initialReplayState);
  const [flipped, setFlipped] = useState(() => userSide(game, username) === 'b');
  const [selected, setSelected] = useState<string | null>(null);
  const [promo, setPromo] = useState<{ from: string; to: string } | null>(null);

  const fen = currentFen(state, game);
  const status = useMemo(() => rules.status(fen), [rules, fen]);
  const exploring = canExplore(game);
  const legal = useMemo(() => (exploring ? rules.legalMoves(fen) : []), [rules, fen, exploring]);
  const total = playablePlies(game);

  useEffect(() => {
    setSelected(null);
    setPromo(null);
  }, [fen]);

  // Keyboard: arrows step through the game, Home/End jump to the ends.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const action: ReplayAction | null =
        e.key === 'ArrowLeft' ? { type: 'prev' } : e.key === 'ArrowRight' ? { type: 'next' } : e.key === 'Home' ? { type: 'first' } : e.key === 'End' ? { type: 'last' } : null;
      if (!action) return;
      e.preventDefault();
      dispatch(action);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const onSquare = (sq: string) => {
    if (promo || !exploring) return;
    if (selected) {
      const moves = legal.filter((m) => m.from === selected && m.to === sq);
      if (moves.length > 0) {
        if (moves.some((m) => m.promotion)) setPromo({ from: selected, to: sq });
        else dispatch({ type: 'play', from: selected, to: sq });
        return;
      }
    }
    setSelected(legal.some((m) => m.from === sq) && sq !== selected ? sq : null);
  };

  const legalTargets = selected ? [...new Set(legal.filter((m) => m.from === selected).map((m) => m.to))] : [];

  // ---- engine analysis ----
  const engineState = useSyncExternalStore(engine.subscribe, engine.getState);
  const ready = engineState.status === 'ready';
  const [settings, setSettings] = useState<EngineSettings>({ depth: 14, lines: 1, auto: true, arrow: true });
  const [manualFen, setManualFen] = useState<string | null>(null);
  const [runId, setRunId] = useState(0);
  const [view, setView] = useState<AnalysisView | null>(null);
  const targetFen = settings.auto ? fen : manualFen;

  useEffect(() => {
    if (!ready || engineState.testing || !targetFen || rules.status(targetFen).gameOver) {
      setView((v) => (v && v.running ? { ...v, running: false } : v));
      return;
    }
    let cancelled = false;
    let handle: AnalysisHandle | null = null;
    const depth = settings.depth;
    const fail = (message: string) => setView({ fen: targetFen, snapshot: null, running: false, complete: false, error: message, targetDepth: depth });
    const timer = setTimeout(
      () => {
        setView({ fen: targetFen, snapshot: null, running: true, complete: false, error: null, targetDepth: depth });
        handle = engine.analyze({ fen: targetFen, depth, multiPv: settings.lines }, (snap) => {
          if (!cancelled) setView({ fen: targetFen, snapshot: snap, running: true, complete: false, error: null, targetDepth: depth });
        });
        if (!handle) return fail('The engine is not available.');
        handle.done
          .then((r) => {
            if (r.completed) cache.set(targetFen, depth, r);
            if (!cancelled) setView({ fen: targetFen, snapshot: r, running: false, complete: r.completed, error: null, targetDepth: depth });
          })
          .catch((e: unknown) => {
            if (!cancelled) fail(e instanceof Error ? e.message : 'The analysis failed.');
          });
      },
      settings.auto ? 150 : 0,
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
      handle?.cancel();
    };
  }, [ready, engineState.testing, targetFen, settings.depth, settings.lines, settings.auto, runId, engine, rules, cache]);

  const viewNow = view && view.fen === fen ? view : null;
  const topLine = viewNow?.snapshot?.lines[0] ?? null;
  const arrow = settings.arrow && ready && !status.gameOver ? squaresOfUci(topLine?.pv[0]) : null;
  const terminalWinner = status.checkmate ? (status.turn === 'w' ? 'b' : 'w') : status.stalemate || status.draw ? 'draw' : null;
  const checkSquare = status.inCheck ? findKing(fen, status.turn) : null;

  // ---- labels ----
  const move = state.ply > 0 ? game.moves[state.ply - 1] : null;
  const positionLabel =
    state.line.length > 0
      ? 'Exploring your own moves'
      : move
        ? `${move.moveNumber}${move.color === 'w' ? '.' : '...'} ${move.san}`
        : 'Starting position';
  const baseFen = gameFenAt(game, state.ply);

  // ---- coach ----
  const coachSettings = useSyncExternalStore(coachStore.subscribe, coachStore.get);
  const lastMove: CoachLastMove | null = useMemo(() => {
    if (state.line.length > 0) {
      const prev = state.line.length > 1 ? state.line[state.line.length - 2].fenAfter : gameFenAt(game, state.ply);
      return { fenBefore: prev, uci: state.line[state.line.length - 1].uci, explored: true };
    }
    const m = state.ply > 0 ? game.moves[state.ply - 1] : null;
    return m?.uci ? { fenBefore: gameFenAt(game, state.ply - 1), uci: m.uci, explored: false } : null;
  }, [state, game]);
  const { messages: coachMessages, thinking: coachThinking } = useCoach({
    game, username, rules, engine, cache, fen, lastMove, view: viewNow, settings: coachSettings, ready, testing: engineState.testing,
  });
  const currentKey = lastMove ? `${lastMove.fenBefore}|${lastMove.uci}` : null;

  // Speaking: new messages are read aloud in Auto voice mode; muting or switching games stops speech.
  const spokenIds = useRef(new Set<string>());
  useEffect(() => {
    const fresh = coachMessages.filter((m) => !spokenIds.current.has(m.id));
    for (const m of fresh) spokenIds.current.add(m.id);
    if (!coachSettings.autoVoice || coachSettings.muted || !coachSettings.enabled) return;
    const speakable = fresh.filter((m) => m.kind !== 'hint');
    const last = speakable[speakable.length - 1];
    if (last) speech.speak(last.id, last.text, { voiceURI: coachSettings.voiceURI ?? pickDefaultVoice(speech.getState().voices), rate: coachSettings.rate });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coachMessages]);
  useEffect(() => {
    if (coachSettings.muted || !coachSettings.enabled) speech.stop();
  }, [coachSettings.muted, coachSettings.enabled, speech]);
  useEffect(() => () => speech.stop(), [speech]); // leaving this game (or the analysis) silences the coach

  const navBtn = 'rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-200 hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40';
  return (
    <div className="space-y-3 wide:grid wide:grid-cols-[minmax(0,560px)_minmax(0,1fr)] wide:items-start wide:gap-x-4 wide:gap-y-3 wide:space-y-0" data-testid="replay-panel">
      <div className="space-y-3" data-testid="board-column">
      <div className="mx-auto flex max-w-[560px] items-stretch gap-2">
        <EvalBar score={ready && !status.gameOver ? (topLine?.score ?? null) : null} flipped={flipped} terminalWinner={terminalWinner} />
        <div className="min-w-0 flex-1">
          <Board
            fen={fen}
            flipped={flipped}
            lastMove={lastMoveSquares(state, game)}
            selected={selected}
            legalTargets={legalTargets}
            arrow={arrow}
            checkSquare={checkSquare}
            onSquareClick={exploring ? onSquare : undefined}
          />
        </div>
      </div>

      {promo && (
        <div className="mx-auto flex max-w-[560px] flex-wrap items-center gap-2 rounded-md border border-zinc-700 bg-zinc-900 p-2" data-testid="promotion-chooser">
          <span className="text-sm text-zinc-300">Promote the pawn to:</span>
          {PROMOTIONS.map(([p, name]) => (
            <button
              key={p}
              data-testid={`promo-${p}`}
              onClick={() => {
                dispatch({ type: 'play', from: promo.from, to: promo.to, promotion: p });
                setPromo(null);
              }}
              className="rounded-md bg-emerald-600 px-3 py-1.5 text-sm text-white hover:bg-emerald-500"
            >
              {name}
            </button>
          ))}
          <button onClick={() => setPromo(null)} className="rounded-md border border-zinc-600 px-3 py-1.5 text-sm text-zinc-300 hover:bg-zinc-800">
            Cancel
          </button>
        </div>
      )}

      <div className="mx-auto max-w-[560px] space-y-2">
        <div className="flex flex-wrap items-center gap-2" role="toolbar" aria-label="Move navigation">
          <button className={navBtn} aria-label="First move" data-testid="nav-first" disabled={!canGoPrev(state)} onClick={() => dispatch({ type: 'first' })}>« First</button>
          <button className={navBtn} aria-label="Previous move" data-testid="nav-prev" disabled={!canGoPrev(state)} onClick={() => dispatch({ type: 'prev' })}>‹ Prev</button>
          <button className={navBtn} aria-label="Next move" data-testid="nav-next" disabled={!canGoNext(state, game)} onClick={() => dispatch({ type: 'next' })}>Next ›</button>
          <button className={navBtn} aria-label="Last move" data-testid="nav-last" disabled={state.line.length === 0 && state.ply >= total} onClick={() => dispatch({ type: 'last' })}>Last »</button>
          <button className={`${navBtn} ml-auto`} data-testid="flip" onClick={() => setFlipped((f) => !f)}>Flip board</button>
        </div>
        <p className="text-sm text-zinc-300">
          <span data-testid="position-label" className="font-semibold text-zinc-100">{positionLabel}</span>
          <span className="text-zinc-500">
            {' '}
            · <span data-testid="ply-counter">{state.line.length > 0 ? `after move ${state.ply} of ${total}` : `move ${state.ply} of ${total}`}</span>
          </span>
          <span className="text-zinc-500"> · {status.turn === 'w' ? 'White' : 'Black'} to move</span>
        </p>
        {state.line.length > 0 && (
          <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-2 text-sm text-amber-200" data-testid="explore-banner">
            <p>
              Your own moves: <span className="font-mono" data-testid="explore-line">{formatSanLine(baseFen, state.line.map((m) => m.san))}</span>
            </p>
            <p className="text-xs text-amber-300/80">This does not change the imported game.</p>
            <div className="mt-1.5 flex gap-2">
              <button onClick={() => dispatch({ type: 'prev' })} className="rounded border border-amber-500/40 px-2 py-1 text-xs hover:bg-amber-500/10" data-testid="explore-undo">Undo last move</button>
              <button onClick={() => dispatch({ type: 'exitLine' })} className="rounded border border-amber-500/40 px-2 py-1 text-xs hover:bg-amber-500/10" data-testid="explore-exit">Back to the game</button>
            </div>
          </div>
        )}
        {!exploring ? (
          <p className="text-xs text-zinc-500">This game uses a chess variant. Only its starting position can be shown.</p>
        ) : (
          <p className="text-xs text-zinc-600">Tip: use the ← → arrow keys to step through the game. Click a piece, then a marked square, to try your own moves.</p>
        )}
      </div>

      </div>

      <div className="mx-auto w-full max-w-[640px] space-y-3 wide:row-span-2 wide:max-w-none" data-testid="coach-column">
        <CoachPanel
          messages={coachMessages}
          thinking={coachThinking}
          currentKey={currentKey}
          settings={coachSettings}
          store={coachStore}
          speech={speech}
          engine={engine}
          rules={rules}
          engineReady={ready}
        />
        <EvalDisplay fen={fen} status={status} view={view} engineReady={ready} rules={rules} />
        <EnginePanel
          controller={engine}
          state={engineState}
          settings={settings}
          onSettings={setSettings}
          running={Boolean(viewNow?.running)}
          onAnalyzeNow={() => {
            setManualFen(fen);
            setRunId((n) => n + 1);
          }}
          onStop={() => {
            setSettings((s) => ({ ...s, auto: false }));
            setManualFen(null);
          }}
          terminal={status.gameOver}
        />
      </div>

      <MoveList game={game} currentPly={state.line.length > 0 ? state.ply : state.ply} onSelectPly={(ply) => dispatch({ type: 'goto', ply })} playablePlies={total} />
    </div>
  );
}
