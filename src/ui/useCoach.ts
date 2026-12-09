import { useEffect, useRef, useState } from 'react';
import { composeGreeting, composeMoveComment } from '../coach/compose';
import { judgeMove, type Judgement } from '../coach/judge';
import { RecentPhrases } from '../coach/random';
import type { CoachSettings } from '../coach/settings';
import type { CoachMessage, Who } from '../coach/types';
import { userSide } from '../domain/format';
import type { ImportedGame } from '../domain/types';
import type { AnalysisCache } from '../engine/cache';
import type { EngineController } from '../engine/controller';
import type { AnalysisHandle, AnalysisSnapshot } from '../engine/UciEngine';
import type { RulesEngine } from '../rules/types';
import type { AnalysisView } from './EvalDisplay';

export interface CoachLastMove {
  fenBefore: string;
  uci: string;
  /** A move the user tried on the board (not part of the imported game). */
  explored: boolean;
}

interface Args {
  game: ImportedGame;
  username: string | null;
  rules: RulesEngine;
  engine: EngineController;
  cache: AnalysisCache;
  fen: string;
  lastMove: CoachLastMove | null;
  /** The board panel's analysis of the position now on the board. */
  view: AnalysisView | null;
  settings: CoachSettings;
  ready: boolean;
  testing: boolean;
}

/**
 * Decides when the coach speaks. For the move that led to the current position it needs two REAL
 * engine analyses: the position before the move (from the cache, or a quick search once the board's own
 * analysis has finished) and the position after it (the board panel's analysis). It never judges without both.
 */
export function useCoach(a: Args): { messages: CoachMessage[]; thinking: boolean } {
  const { game, username, rules, engine, cache, fen, lastMove, view, settings, ready, testing } = a;
  const [messages, setMessages] = useState<CoachMessage[]>([]);
  const [thinking, setThinking] = useState(false);
  const [recent] = useState(() => new RecentPhrases(10));
  const counter = useRef(0);
  const introduced = useRef(false);
  const judged = useRef(new Map<string, { j: Judgement; after: AnalysisSnapshot | null; who: Who }>());
  const messaged = useRef(new Set<string>());
  const nextId = () => `${game.id}:${++counter.current}`;

  // Greeting (once per game), plus a hint if the engine has not been started.
  useEffect(() => {
    if (!settings.enabled || introduced.current) return;
    introduced.current = true;
    const ctx = { recent, nextId, seed: game.id };
    setMessages((m) => [...m, composeGreeting(ctx, ready)]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.enabled]);

  const userColor = userSide(game, username);
  const depth = view?.targetDepth ?? 14;

  useEffect(() => {
    if (!settings.enabled || !ready || testing || !lastMove) return;
    const key = `${lastMove.fenBefore}|${lastMove.uci}`;
    const mover = lastMove.fenBefore.split(' ')[1] === 'b' ? 'b' : 'w';
    const who: Who = lastMove.explored || userColor === null ? 'neutral' : mover === userColor ? 'you' : 'opponent';

    const emit = (j: Judgement, after: AnalysisSnapshot | null) => {
      if (messaged.current.has(key)) return;
      const msg = composeMoveComment(j, { fenBefore: lastMove.fenBefore, who, level: settings.level, recent, rules, after, nextId });
      if (!msg) return;
      messaged.current.add(key);
      setMessages((m) => [...m, msg]);
    };

    const known = judged.current.get(key);
    if (known) {
      emit(known.j, known.after);
      return;
    }
    const over = rules.status(fen).gameOver;
    const afterSnap = !over && view && view.fen === fen && view.complete ? view.snapshot : null;
    if (!over && !afterSnap) return; // wait for the board's own analysis of this position

    let cancelled = false;
    let handle: AnalysisHandle | null = null;
    void (async () => {
      let before = cache.get(lastMove.fenBefore, depth, 1);
      if (!before) {
        handle = engine.analyze({ fen: lastMove.fenBefore, depth, multiPv: 1 });
        if (!handle) return;
        setThinking(true);
        try {
          const r = await handle.done;
          if (cancelled || !r.completed) return;
          cache.set(lastMove.fenBefore, depth, r);
          before = r;
        } catch {
          return;
        } finally {
          if (!cancelled) setThinking(false);
        }
      }
      if (cancelled || !before) return;
      const j = judgeMove({ fenBefore: lastMove.fenBefore, uci: lastMove.uci, before, after: afterSnap, rules });
      if (!j) return;
      judged.current.set(key, { j, after: afterSnap, who });
      emit(j, afterSnap);
    })();
    return () => {
      cancelled = true;
      handle?.cancel();
      setThinking(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen, lastMove, view, settings.enabled, settings.level, ready, testing, depth]);

  return { messages, thinking };
}
