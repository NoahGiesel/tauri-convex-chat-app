import { useEffect, useRef, useState } from "react";
import { enqueueGoals, GOAL_TOAST_MS, type GoalAlert, type GoalToastItem } from "@/lib/goal-toasts";

export interface GoalToasts {
  /** Il toast in vista, o null. */
  current: GoalToastItem | null;
  /** Vero negli ultimi GOAL_TOAST_EXIT_MS del toast: la vista fa partire l'animazione d'uscita. */
  leaving: boolean;
  /** Ferma il conto alla rovescia (mouse sopra, focus dentro). Riprende da dove era con resume. */
  pause: () => void;
  resume: () => void;
  /** Chiude subito il toast in vista (X, clic che apre la partita), con l'animazione d'uscita. */
  dismiss: () => void;
}

/**
 * La coda dei toast dei gol di una chat. Al primo caricamento gli avvisi già presenti si segnano come visti.
 * Il conto alla rovescia va avanti solo con la finestra in vista e a fuoco, e non col mouse sopra.
 */
export function useGoalToasts(goalAlerts: GoalAlert[] | undefined): GoalToasts {
  // CONTRATTO: implementazione minima, da completare (impl-queue): pausa, finestra nascosta, uscita, intervallo.
  const [queue, setQueue] = useState<GoalToastItem[]>([]);
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!goalAlerts) return;
    const known = seen.current;
    const fresh = known ? goalAlerts.filter((goal) => !known.has(goal.id)) : [];
    seen.current = new Set(goalAlerts.map((goal) => goal.id));
    if (fresh.length > 0) setQueue((current) => enqueueGoals(current, fresh, Date.now()));
  }, [goalAlerts]);
  const current = queue[0] ?? null;
  const currentId = current?.goal.id;
  useEffect(() => {
    if (!currentId) return;
    const timer = window.setTimeout(() => setQueue((q) => q.slice(1)), GOAL_TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [currentId]);
  return { current, leaving: false, pause: () => {}, resume: () => {}, dismiss: () => setQueue((q) => q.slice(1)) };
}
