import {
  enqueueGoals,
  GOAL_TOAST_EXIT_MS,
  GOAL_TOAST_MS,
  GoalClock,
  type GoalAlert,
  type GoalToastItem,
} from "./goal-toasts";

/** Pausa tra un toast e il prossimo, col posto vuoto: il cambio non sembra uno sfarfallio. */
export const GOAL_TOAST_GAP_MS = 250;

export type GoalToastSnapshot = {
  /** Il toast in vista, o null. */
  current: GoalToastItem | null;
  /** Vero negli ultimi GOAL_TOAST_EXIT_MS del toast: la vista fa partire l'animazione d'uscita. */
  leaving: boolean;
};

export type PauseReason = "hover" | "focus";

/**
 * La macchina a stati dei toast dei gol, senza React: così si prova con i fake timer.
 * Il conto alla rovescia (GOAL_TOAST_MS) corre solo se il toast è in vista, la finestra è a fuoco e nessuno ci è sopra
 * (mouse o focus). Una volta in uscita, o chiuso dall'utente, va avanti comunque. Il tempo che resta si conserva tra le pause.
 */
export class GoalToastController {
  private queue: GoalToastItem[] = [];
  private leaving = false;
  private gap = false;
  private hover = false;
  private focus = false;
  private forced = false;
  private attended = true;
  private visible = true;
  private active = false;
  /** Quanto resta al toast in vista; si scala solo mentre il conto corre. */
  private remaining = GOAL_TOAST_MS;
  /** Quando è partito il tratto di conto in corso, o null se è fermo. */
  private runStart: number | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private gapTimer: ReturnType<typeof setTimeout> | null = null;
  private seen: Set<string> | null = null;
  private readonly clock = new GoalClock();
  private snapshot: GoalToastSnapshot = { current: null, leaving: false };
  private listeners = new Set<() => void>();

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): GoalToastSnapshot => this.snapshot;

  /** Il montaggio dell'hook: da qui i timer girano. StrictMode monta, smonta e rimonta senza perdere lo stato. */
  activate(): void {
    this.active = true;
    this.update();
  }

  deactivate(): void {
    this.settle();
    this.active = false;
    this.clearTimers();
  }

  /** Gli avvisi della query. Al primo caricamento quelli già presenti si segnano come visti, senza toast. */
  ingest(alerts: GoalAlert[] | undefined): void {
    if (!alerts) return;
    const now = Date.now();
    const serverNow = this.clock.observe(alerts, now);
    const known = this.seen;
    this.seen = new Set(alerts.map((goal) => goal.id));
    const fresh = known ? alerts.filter((goal) => !known.has(goal.id)) : [];
    if (fresh.length === 0) return;
    this.settle();
    const before = this.queue[0];
    // Il toast che sta uscendo non assorbe gol: il gol della sua partita diventa un toast nuovo in coda.
    this.queue = enqueueGoals(this.queue, fresh, serverNow, this.leaving);
    const head = this.queue[0];
    if (head && head !== before) {
      // Un toast nuovo, o uno che ha assorbito un altro gol della partita: riparte da capo.
      if (!before) this.startToast();
      else this.remaining = GOAL_TOAST_MS;
    }
    this.update();
  }

  setAttended(attended: boolean): void {
    if (attended === this.attended) return;
    this.settle();
    this.attended = attended;
    this.update();
  }

  setVisible(visible: boolean): void {
    if (visible === this.visible) return;
    this.settle();
    this.visible = visible;
    this.update();
  }

  pause(reason: PauseReason): void {
    this.setHold(reason, true);
  }

  resume(reason: PauseReason): void {
    this.setHold(reason, false);
  }

  /** Chiude subito il toast in vista, con l'animazione d'uscita intera, anche con il mouse sopra. */
  dismiss(): void {
    if (!this.current() || this.leaving) return;
    // Prima si chiude il conto del tratto in corso: non deve scalare i 180 ms dell'uscita.
    this.settle();
    this.remaining = GOAL_TOAST_EXIT_MS;
    this.forced = true;
    this.leaving = true;
    this.update();
  }

  private current(): GoalToastItem | null {
    return this.gap ? null : (this.queue[0] ?? null);
  }

  private setHold(reason: PauseReason, on: boolean): void {
    // Senza toast in vista non c'è niente da fermare: una pausa tardiva non deve restare per il prossimo.
    if (on && !this.current()) return;
    const key = reason === "hover" ? "hover" : "focus";
    if (this[key] === on) return;
    this.settle();
    this[key] = on;
    this.update();
  }

  /** Un toast comincia: conto da capo, nessuna pausa ereditata dal precedente (il suo nodo è sparito sotto il mouse). */
  private startToast(): void {
    this.remaining = GOAL_TOAST_MS;
    this.leaving = false;
    this.forced = false;
    this.hover = false;
    this.focus = false;
  }

  /** Scala dal tempo che resta quello consumato dal tratto in corso, e ferma i timer. */
  private settle(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.runStart !== null) {
      this.remaining = Math.max(0, this.remaining - (Date.now() - this.runStart));
      this.runStart = null;
    }
  }

  private clearTimers(): void {
    if (this.timer) clearTimeout(this.timer);
    if (this.gapTimer) clearTimeout(this.gapTimer);
    this.timer = null;
    this.gapTimer = null;
    this.runStart = null;
  }

  private running(): boolean {
    if (!this.current()) return false;
    const paused = this.hover || this.focus;
    return this.forced || this.leaving || (!paused && this.attended && this.visible);
  }

  /** Riallinea timer e snapshot allo stato. Si chiama dopo ogni cambio, a timer già fermi (settle). */
  private update(): void {
    if (this.active) {
      if (this.gap && !this.gapTimer) {
        this.gapTimer = setTimeout(() => {
          this.gapTimer = null;
          this.settle();
          this.gap = false;
          if (this.queue[0]) this.startToast();
          this.update();
        }, GOAL_TOAST_GAP_MS);
      }
      if (this.running() && this.timer === null) {
        this.runStart = Date.now();
        const delay = this.leaving ? this.remaining : Math.max(0, this.remaining - GOAL_TOAST_EXIT_MS);
        this.timer = setTimeout(this.onTimer, delay);
      }
    }
    const current = this.current();
    const leaving = this.leaving && !!current;
    if (this.snapshot.current !== current || this.snapshot.leaving !== leaving) {
      this.snapshot = { current, leaving };
      for (const listener of [...this.listeners]) listener();
    }
  }

  private onTimer = (): void => {
    this.timer = null;
    this.runStart = null;
    if (!this.leaving) {
      this.remaining = GOAL_TOAST_EXIT_MS;
      this.leaving = true;
      this.update();
      return;
    }
    // Il toast è uscito: via dalla coda. Pause e chiusura forzata non passano al prossimo.
    this.queue = this.queue.slice(1);
    this.leaving = false;
    this.forced = false;
    this.hover = false;
    this.focus = false;
    this.remaining = GOAL_TOAST_MS;
    this.gap = this.queue.length > 0;
    this.update();
  };
}
