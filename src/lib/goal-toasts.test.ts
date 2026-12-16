import { describe, expect, it } from "vitest";
import {
  chipForGoal,
  enqueueGoals,
  GOAL_ALERT_MAX_AGE_MS,
  GoalClock,
  goalAnnouncement,
  type GoalAlert,
  type GoalToastItem,
} from "./goal-toasts";
import type { TeamChip } from "./team-pins";

const NOW = 1_000_000;
const goal = (over: Partial<Omit<GoalAlert, "id">> & { id?: string } = {}): GoalAlert =>
  ({
    id: "g1",
    createdAt: NOW - 1000,
    eventId: "e1",
    side: "home",
    teamName: "Inter",
    home: "INT",
    away: "MIL",
    score: { home: 1, away: 0 },
    minute: null,
    scorer: null,
    scorerKind: null,
    ...over,
  }) as GoalAlert;
const item = (g: GoalAlert, count = 1): GoalToastItem => ({ key: g.eventId ?? `${g.home}-${g.away}`, goal: g, count });

describe("enqueueGoals", () => {
  it("scarta gli avvisi troppo vecchi", () => {
    const old = goal({ createdAt: NOW - GOAL_ALERT_MAX_AGE_MS - 1 });
    expect(enqueueGoals([], [old], NOW)).toEqual([]);
    expect(enqueueGoals([], [goal({ createdAt: NOW - GOAL_ALERT_MAX_AGE_MS })], NOW)).toHaveLength(1);
  });

  it("accoda in ordine", () => {
    const q = enqueueGoals([], [goal({ id: "a", eventId: "e1" }), goal({ id: "b", eventId: "e2" })], NOW);
    expect(q.map((i) => i.goal.id)).toEqual(["a", "b"]);
    expect(q.every((i) => i.count === 1)).toBe(true);
  });

  it("unisce lo stesso match tenendo la posizione, anche in testa", () => {
    const first = goal({ id: "a", eventId: "e1" });
    const other = goal({ id: "b", eventId: "e2" });
    const newer = goal({ id: "c", eventId: "e1", score: { home: 2, away: 0 } });
    const q = enqueueGoals([item(first), item(other)], [newer], NOW);
    expect(q.map((i) => i.goal.id)).toEqual(["c", "b"]);
    expect(q[0].count).toBe(2);
  });

  it("unisce per sigle quando manca eventId", () => {
    const a = goal({ id: "a", eventId: null });
    const b = goal({ id: "b", eventId: null, score: { home: 2, away: 0 } });
    const q = enqueueGoals([], [a, b], NOW);
    expect(q).toHaveLength(1);
    expect(q[0]).toMatchObject({ count: 2, goal: { id: "b" } });
  });

  it("taglia i più vecchi in attesa, mai quello in vista", () => {
    const q = enqueueGoals([], [1, 2, 3, 4, 5].map((n) => goal({ id: `g${n}`, eventId: `e${n}` })), NOW);
    expect(q.map((i) => i.goal.id)).toEqual(["g1", "g4", "g5"]);
  });

  it("non muta gli input", () => {
    const queue = [item(goal({ id: "a" }))];
    const snapshot = structuredClone(queue);
    const fresh = [goal({ id: "b" })];
    enqueueGoals(queue, fresh, NOW);
    expect(queue).toEqual(snapshot);
  });
});

describe("chipForGoal", () => {
  const chip = (eventId: string, home: string, away: string) =>
    ({ key: eventId, pins: [], match: { eventId, home: { abbreviation: home }, away: { abbreviation: away } } }) as unknown as TeamChip;
  const chips = [chip("e1", "INT", "MIL"), chip("e2", "JUV", "ROM")];

  it("trova per eventId", () => {
    expect(chipForGoal(chips, goal({ eventId: "e2" }))).toBe(chips[1]);
  });
  it("ripiega sulle sigle se manca eventId", () => {
    expect(chipForGoal(chips, goal({ eventId: null, home: "JUV", away: "ROM" }))).toBe(chips[1]);
  });
  it("null se non c'è", () => {
    expect(chipForGoal(chips, goal({ eventId: "zz" }))).toBeNull();
    expect(chipForGoal(chips, goal({ eventId: null, home: "X", away: "Y" }))).toBeNull();
  });
});

describe("goalAnnouncement", () => {
  const t = ((key: string, params?: Record<string, unknown>) => `${key}${params ? JSON.stringify(params) : ""}`) as never;

  it("solo la frase base senza minuto né marcatore", () => {
    expect(goalAnnouncement(goal(), t)).toBe(
      'teamPins.goalAnnounce{"team":"Inter","home":"INT","homeScore":1,"away":"MIL","awayScore":0}',
    );
  });
  it("aggiunge minuto e marcatore", () => {
    const out = goalAnnouncement(goal({ minute: "67'", scorer: "Lautaro" }), t);
    expect(out).toContain(` teamPins.goalAnnounceMinute{"minute":"67"} teamPins.goalAnnounceScorer{"scorer":"Lautaro"}`);
  });
  it("sceglie rigore e autogol", () => {
    expect(goalAnnouncement(goal({ scorer: "A", scorerKind: "penaltyGoal" }), t)).toContain("goalAnnouncePenalty");
    expect(goalAnnouncement(goal({ scorer: "A", scorerKind: "ownGoal" }), t)).toContain("goalAnnounceOwnGoal");
  });
});

describe("goalAnnouncement con la partita", () => {
  const t = ((key: string, params?: Record<string, unknown>) => `${key}${params ? JSON.stringify(params) : ""}`) as never;
  const match = { home: { name: "Inter" }, away: { name: "Milan" } } as never;

  it("usa i nomi delle squadre se c'è la partita, le sigle altrimenti", () => {
    expect(goalAnnouncement(goal(), t, match)).toContain('"home":"Inter"');
    expect(goalAnnouncement(goal(), t, match)).toContain('"away":"Milan"');
    expect(goalAnnouncement(goal(), t, null)).toContain('"home":"INT"');
  });
  it("toglie gli apostrofi dal minuto", () => {
    expect(goalAnnouncement(goal({ minute: "90'+3'" }), t)).toContain('"minute":"90+3"');
    expect(goalAnnouncement(goal({ minute: "45’" }), t)).toContain('"minute":"45"');
  });
});

describe("enqueueGoals con il toast in testa che esce", () => {
  it("accoda il gol della stessa partita invece di unirlo", () => {
    const head = item(goal({ id: "a", eventId: "e1" }));
    const newer = goal({ id: "b", eventId: "e1", score: { home: 2, away: 0 } });
    const q = enqueueGoals([head], [newer], NOW, true);
    expect(q.map((i) => [i.goal.id, i.count])).toEqual([["a", 1], ["b", 1]]);
  });
  it("un terzo gol si unisce a quello accodato, non a quello che esce", () => {
    const q = enqueueGoals([item(goal({ id: "a" })), item(goal({ id: "b" }))], [goal({ id: "c" })], NOW, true);
    expect(q.map((i) => [i.goal.id, i.count])).toEqual([["a", 1], ["c", 2]]);
  });
});

describe("GoalClock", () => {
  it("non risente dello skew dell'orologio del client", () => {
    const clock = new GoalClock();
    const skew = 10 * 60_000; // client avanti di 10 minuti
    const received = NOW + skew;
    const live = goal({ createdAt: NOW - 500 });
    const serverNow = clock.observe([live], received);
    expect(serverNow - live.createdAt).toBe(0);
    expect(enqueueGoals([], [live], serverNow)).toHaveLength(1);
  });
  it("scarta l'avviso in ritardo dopo una riconnessione, con lo stesso skew", () => {
    const clock = new GoalClock();
    const skew = -10 * 60_000; // client indietro
    clock.observe([goal({ id: "live", createdAt: NOW })], NOW + skew + 300);
    const late = goal({ id: "late", createdAt: NOW + 1000 });
    const serverNow = clock.observe([late], NOW + 1000 + GOAL_ALERT_MAX_AGE_MS + 5000 + skew + 300);
    expect(enqueueGoals([], [late], serverNow)).toEqual([]);
  });
});
