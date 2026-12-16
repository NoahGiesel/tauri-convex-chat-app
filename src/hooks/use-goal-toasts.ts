import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { GoalToastController, type PauseReason } from "@/lib/goal-toast-controller";
import type { GoalAlert, GoalToastItem } from "@/lib/goal-toasts";

/** La finestra si vede e ha il focus: solo allora il toast consuma il suo tempo. */
function windowAttended(): boolean {
  return !document.hidden && document.hasFocus();
}

export interface GoalToasts {
  /** Il toast in vista, o null. */
  current: GoalToastItem | null;
  /** Vero negli ultimi GOAL_TOAST_EXIT_MS del toast: la vista fa partire l'animazione d'uscita. */
  leaving: boolean;
  /** Ferma il conto alla rovescia (mouse sopra, focus dentro); i due motivi si tengono separati. */
  pause: (reason: PauseReason) => void;
  resume: (reason: PauseReason) => void;
  /** Chiude subito il toast in vista (X, clic che apre la partita), con l'animazione d'uscita. */
  dismiss: () => void;
}

/**
 * La coda dei toast dei gol di una chat; la logica sta in GoalToastController, qui solo il collegamento a React.
 * `visible` è falso quando il pannello non è sullo schermo (display:none): il conto si ferma come con la finestra
 * non a fuoco.
 */
export function useGoalToasts(goalAlerts: GoalAlert[] | undefined, visible: boolean): GoalToasts {
  const [controller] = useState(() => new GoalToastController());
  const { current, leaving } = useSyncExternalStore(controller.subscribe, controller.getSnapshot);

  useEffect(() => {
    controller.activate();
    return () => controller.deactivate();
  }, [controller]);

  useEffect(() => controller.ingest(goalAlerts), [controller, goalAlerts]);
  useEffect(() => controller.setVisible(visible), [controller, visible]);

  useEffect(() => {
    const update = () => controller.setAttended(windowAttended());
    update();
    document.addEventListener("visibilitychange", update);
    window.addEventListener("focus", update);
    window.addEventListener("blur", update);
    return () => {
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("focus", update);
      window.removeEventListener("blur", update);
    };
  }, [controller]);

  // Funzioni stabili: i componenti le usano negli effetti.
  const actions = useMemo(
    () => ({
      pause: (reason: PauseReason) => controller.pause(reason),
      resume: (reason: PauseReason) => controller.resume(reason),
      dismiss: () => controller.dismiss(),
    }),
    [controller],
  );
  return { current, leaving, ...actions };
}
