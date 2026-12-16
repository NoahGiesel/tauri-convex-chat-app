import { useCallback, useEffect, useRef, useState } from "react";
import {
  enqueueGoals,
  GOAL_TOAST_EXIT_MS,
  GOAL_TOAST_MS,
  type GoalAlert,
  type GoalToastItem,
} from "@/lib/goal-toasts";

/** Pausa tra un toast e il prossimo, col posto vuoto: il cambio non sembra uno sfarfallio. */
const GOAL_TOAST_GAP_MS = 250;

/** La finestra si vede e ha il focus: solo allora il toast consuma il suo tempo. */
function windowAttended(): boolean {
  return !document.hidden && document.hasFocus();
}

export interface GoalToasts {
  /** Il toast in vista, o null. */
  current: GoalToastItem | null;
  /** Vero negli ultimi GOAL_TOAST_EXIT_MS del toast: la vista fa partire l'animazione d'uscita. */
  leaving: boolean;
  /** Ferma il conto alla rovescia (mouse sopra, focus dentro). Riprende da dove era con resume. */
  pause: (reason: "hover" | "focus") => void;
  resume: (reason: "hover" | "focus") => void;
  /** Chiude subito il toast in vista (X, clic che apre la partita), con l'animazione d'uscita. */
  dismiss: () => void;
}

/**
 * La coda dei toast dei gol di una chat. Al primo caricamento gli avvisi già presenti si segnano come visti.
 * Il conto alla rovescia va avanti solo con la finestra in vista e a fuoco, e non col mouse sopra.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function useGoalToasts(goalAlerts: GoalAlert[] | undefined, _visible: boolean): GoalToasts {
  const [queue, setQueue] = useState<GoalToastItem[]>([]);
  const [leaving, setLeaving] = useState(false);
  const [gap, setGap] = useState(false);
  const [paused, setPaused] = useState(false);
  // Chiusura chiesta dall'utente: va avanti anche col mouse sopra (la X è sotto il mouse).
  const [forced, setForced] = useState(false);
  const [attended, setAttended] = useState(windowAttended);
  const seen = useRef<Set<string> | null>(null);
  const queueRef = useRef(queue);
  queueRef.current = queue;
  // Quanto resta al toast in vista, in ms; si scala solo mentre il conto è in corso.
  const remaining = useRef(GOAL_TOAST_MS);

  useEffect(() => {
    if (!goalAlerts) return;
    const known = seen.current;
    const fresh = known ? goalAlerts.filter((goal) => !known.has(goal.id)) : [];
    seen.current = new Set(goalAlerts.map((goal) => goal.id));
    if (fresh.length > 0) setQueue((current) => enqueueGoals(current, fresh, Date.now()));
  }, [goalAlerts]);

  useEffect(() => {
    const update = () => setAttended(windowAttended());
    document.addEventListener("visibilitychange", update);
    window.addEventListener("focus", update);
    window.addEventListener("blur", update);
    return () => {
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("focus", update);
      window.removeEventListener("blur", update);
    };
  }, []);

  const current = gap ? null : (queue[0] ?? null);
  const currentId = current?.goal.id;

  // Un toast nuovo, o uno che ha assorbito un altro gol della partita (id cambiato), riparte da capo.
  useEffect(() => {
    if (!currentId) return;
    remaining.current = GOAL_TOAST_MS;
    setLeaving(false);
    setForced(false);
  }, [currentId]);

  const running = !!currentId && (forced || (!paused && attended));
  useEffect(() => {
    if (!currentId || !running) return;
    const delay = leaving ? remaining.current : Math.max(0, remaining.current - GOAL_TOAST_EXIT_MS);
    const startedAt = Date.now();
    let fired = false;
    const timer = window.setTimeout(() => {
      fired = true;
      if (!leaving) {
        remaining.current = Math.min(remaining.current, GOAL_TOAST_EXIT_MS);
        setLeaving(true);
        return;
      }
      const hasNext = queueRef.current.length > 1;
      setQueue((q) => (q[0]?.goal.id === currentId ? q.slice(1) : q));
      setLeaving(false);
      setForced(false);
      if (hasNext) setGap(true);
    }, delay);
    return () => {
      window.clearTimeout(timer);
      // In pausa si conserva quanto resta; non si riparte da capo.
      if (!fired) remaining.current = Math.max(0, remaining.current - (Date.now() - startedAt));
    };
  }, [currentId, running, leaving]);

  useEffect(() => {
    if (!gap) return;
    const timer = window.setTimeout(() => setGap(false), GOAL_TOAST_GAP_MS);
    return () => window.clearTimeout(timer);
  }, [gap]);

  const pause = useCallback((_reason: "hover" | "focus") => setPaused(true), []);
  const resume = useCallback((_reason: "hover" | "focus") => setPaused(false), []);
  const dismiss = useCallback(() => {
    remaining.current = GOAL_TOAST_EXIT_MS;
    setForced(true);
    setLeaving(true);
  }, []);

  return { current, leaving, pause, resume, dismiss };
}
