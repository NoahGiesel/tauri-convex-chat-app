import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GOAL_TOAST_GAP_MS, GoalToastController } from "./goal-toast-controller";
import { GOAL_TOAST_EXIT_MS, GOAL_TOAST_MS, type GoalAlert } from "./goal-toasts";

const alert = (id: string, eventId = id): GoalAlert =>
  ({
    id,
    createdAt: Date.now(),
    eventId,
    side: "home",
    teamName: "Inter",
    home: "INT",
    away: "MIL",
    score: { home: 1, away: 0 },
    minute: null,
    scorer: null,
    scorerKind: null,
  }) as GoalAlert;

function setup() {
  const c = new GoalToastController();
  c.activate();
  c.ingest([]); // primo caricamento: niente toast
  let list: GoalAlert[] = [];
  const push = (...goals: GoalAlert[]) => {
    list = [...list, ...goals];
    c.ingest(list);
  };
  const id = () => c.getSnapshot().current?.goal.id ?? null;
  return { c, push, id };
}

beforeEach(() => vi.useFakeTimers({ now: 1_000_000 }));
afterEach(() => vi.useRealTimers());

describe("GoalToastController", () => {
  it("il primo caricamento non mostra gli avvisi già presenti", () => {
    const c = new GoalToastController();
    c.activate();
    c.ingest([alert("a")]);
    expect(c.getSnapshot().current).toBeNull();
  });

  it("mostra, esce a GOAL_TOAST_MS - EXIT e sparisce a GOAL_TOAST_MS", () => {
    const { c, push, id } = setup();
    push(alert("a"));
    expect(id()).toBe("a");
    vi.advanceTimersByTime(GOAL_TOAST_MS - GOAL_TOAST_EXIT_MS);
    expect(c.getSnapshot().leaving).toBe(true);
    vi.advanceTimersByTime(GOAL_TOAST_EXIT_MS);
    expect(id()).toBeNull();
  });

  it("X col mouse sopra: il toast dopo scade da solo (la pausa non si trascina)", () => {
    const { c, push, id } = setup();
    push(alert("a"), alert("b"));
    c.pause("hover");
    c.dismiss();
    vi.advanceTimersByTime(GOAL_TOAST_EXIT_MS); // esce anche in pausa
    vi.advanceTimersByTime(GOAL_TOAST_GAP_MS);
    expect(id()).toBe("b");
    vi.advanceTimersByTime(GOAL_TOAST_MS);
    expect(id()).toBeNull();
  });

  it("pausa tardiva senza toast in vista (il nodo è già sparito) non resta", () => {
    const { c, push, id } = setup();
    c.pause("hover");
    push(alert("a"));
    vi.advanceTimersByTime(GOAL_TOAST_MS);
    expect(id()).toBeNull();
  });

  it("hover e focus sono separati: lasciare il mouse non riprende col focus dentro", () => {
    const { c, push, id } = setup();
    push(alert("a"));
    c.pause("hover");
    c.pause("focus");
    c.resume("hover");
    vi.advanceTimersByTime(GOAL_TOAST_MS * 2);
    expect(id()).toBe("a");
    c.resume("focus");
    vi.advanceTimersByTime(GOAL_TOAST_MS);
    expect(id()).toBeNull();
  });

  it("la pausa conserva il tempo che resta", () => {
    const { c, push, id } = setup();
    push(alert("a"));
    vi.advanceTimersByTime(4000);
    c.pause("hover");
    vi.advanceTimersByTime(60_000);
    expect(id()).toBe("a");
    c.resume("hover");
    vi.advanceTimersByTime(1999);
    expect(id()).toBe("a");
    vi.advanceTimersByTime(1);
    expect(id()).toBeNull();
  });

  it("hover durante l'uscita non ferma il toast", () => {
    const { c, push, id } = setup();
    push(alert("a"));
    vi.advanceTimersByTime(GOAL_TOAST_MS - GOAL_TOAST_EXIT_MS);
    expect(c.getSnapshot().leaving).toBe(true);
    c.pause("hover");
    vi.advanceTimersByTime(GOAL_TOAST_EXIT_MS);
    expect(id()).toBeNull();
  });

  it("dismiss mentre il conto corre tiene l'animazione d'uscita intera", () => {
    const { c, push, id } = setup();
    push(alert("a"));
    vi.advanceTimersByTime(3000);
    c.dismiss();
    expect(c.getSnapshot().leaving).toBe(true);
    vi.advanceTimersByTime(GOAL_TOAST_EXIT_MS - 1);
    expect(id()).toBe("a");
    vi.advanceTimersByTime(1);
    expect(id()).toBeNull();
  });

  it("un gol della stessa partita riavvia il conto del toast in vista", () => {
    const { c, push, id } = setup();
    push(alert("a", "e1"));
    vi.advanceTimersByTime(5000);
    push(alert("b", "e1"));
    expect(id()).toBe("b");
    expect(c.getSnapshot().current?.count).toBe(2);
    vi.advanceTimersByTime(5000);
    expect(id()).toBe("b");
    vi.advanceTimersByTime(1000);
    expect(id()).toBeNull();
  });

  it("un gol per il toast che sta uscendo si accoda come toast nuovo", () => {
    const { c, push, id } = setup();
    push(alert("a", "e1"));
    c.dismiss();
    push(alert("b", "e1"));
    expect(id()).toBe("a");
    expect(c.getSnapshot().leaving).toBe(true);
    vi.advanceTimersByTime(GOAL_TOAST_EXIT_MS + GOAL_TOAST_GAP_MS);
    expect(id()).toBe("b");
    expect(c.getSnapshot().leaving).toBe(false);
    expect(c.getSnapshot().current?.count).toBe(1);
  });

  it("finestra non a fuoco o pannello nascosto fermano il conto", () => {
    const { c, push, id } = setup();
    push(alert("a"));
    c.setAttended(false);
    vi.advanceTimersByTime(GOAL_TOAST_MS * 2);
    expect(id()).toBe("a");
    c.setAttended(true);
    c.setVisible(false);
    vi.advanceTimersByTime(GOAL_TOAST_MS * 2);
    expect(id()).toBe("a");
    c.setVisible(true);
    vi.advanceTimersByTime(GOAL_TOAST_MS);
    expect(id()).toBeNull();
  });

  it("notifica solo quando cambia lo snapshot", () => {
    const { c, push } = setup();
    const listener = vi.fn();
    c.subscribe(listener);
    push(alert("a"));
    expect(listener).toHaveBeenCalledTimes(1);
    c.pause("hover");
    c.resume("hover");
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("deactivate e activate (StrictMode) non perdono lo stato", () => {
    const { c, push, id } = setup();
    push(alert("a"));
    vi.advanceTimersByTime(2000);
    c.deactivate();
    vi.advanceTimersByTime(60_000);
    expect(id()).toBe("a");
    c.activate();
    vi.advanceTimersByTime(4000);
    expect(id()).toBeNull();
  });
});
