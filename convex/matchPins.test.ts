/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { parseScoreboard } from "./espn";
import { espnFetchStub, loadFixture } from "./espnStub.test-helper";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

/** Fiorentina-Juventus (ita.1), in programma alle 19:45 UTC del giorno registrato. */
const FIO_JUV = "401875003";
/** Internazionale-Como (ita.1), in corso. */
const INT_COM = "401874808";
/** Manchester United-Aston Villa (eng.1), in corso. */
const MAN_AVL = "401879240";
const JUVENTUS = "111";
const ITA_EVENTS = ["401874810", "401875018", "401874800", INT_COM, FIO_JUV];

/** Il giorno in cui i tabelloni sono stati registrati (8 novembre 2026), come giorno UTC. */
const DAY = { from: Date.parse("2026-11-08T00:00Z"), to: Date.parse("2026-11-09T00:00Z") };
/** Le 6 del mattino dopo Fiorentina-Juventus. */
const EXPIRES = Date.parse("2026-11-09T06:00Z");

async function twoFriends() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const profile = (name: string) =>
      ctx.db.insert("profiles", { tokenIdentifier: `test|${name}`, name, email: `${name}@example.com`, avatarIndex: 0 });
    const alice = await profile("alice");
    const bob = await profile("bob");
    const carol = await profile("carol");
    const then = Date.now() - 60_000;
    const direct = await ctx.db.insert("conversations", { kind: "direct", createdBy: alice, directKey: `${alice}_${bob}`, lastMessageAt: then });
    const group = await ctx.db.insert("conversations", { kind: "group", name: "Weekend", createdBy: alice, lastMessageAt: then });
    for (const [conversationId, profileId] of [
      [direct, alice],
      [direct, bob],
      [group, alice],
      [group, bob],
      [group, carol],
    ] as const) {
      await ctx.db.insert("members", { conversationId, profileId, lastReadAt: then, lastMessageAt: then });
    }
    return { direct, group };
  });
  return {
    t,
    ...ids,
    alice: t.withIdentity({ tokenIdentifier: "test|alice" }),
    bob: t.withIdentity({ tokenIdentifier: "test|bob" }),
    carol: t.withIdentity({ tokenIdentifier: "test|carol" }),
  };
}

type Friends = Awaited<ReturnType<typeof twoFriends>>;

const errorCode = (e: unknown) => (e as { data?: { code?: string } }).data?.code;
const refused = (code: string) => (e: unknown) => errorCode(e) === code;

/** Apre la lista del giorno e aspetta che i tabelloni siano letti. */
async function loadDay(f: Friends) {
  await f.alice.mutation(api.footballDays.request, DAY);
  await f.t.finishAllScheduledFunctions(vi.runAllTimers);
}

const pin = (f: Friends, eventId: string, league = "ita.1", who = f.alice, conversationId = f.direct) =>
  who.mutation(api.matchPins.add, { conversationId, league, eventId, expiresAt: EXPIRES });

const systemLines = (f: Friends) =>
  f.t.run((ctx) =>
    ctx.db
      .query("messages")
      .withIndex("by_conversation_and_kind", (q) => q.eq("conversationId", f.direct).eq("kind", "system"))
      .collect(),
  );

let stub: ReturnType<typeof espnFetchStub>;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.parse("2026-11-08T18:00Z"));
  stub = espnFetchStub();
  vi.stubGlobal("fetch", stub.fetch);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("la lista delle partite del giorno", () => {
  it("dà le partite di ogni competizione letta, nell'ordine delle competizioni e del calcio d'inizio", async () => {
    const f = await twoFriends();
    await loadDay(f);
    const day = await f.alice.query(api.footballDays.list, DAY);
    expect(day.groups.map((g) => g.label)).toEqual(["Serie A", "Premier League", "LaLiga", "Bundesliga", "Ligue 1"]);
    expect(day.groups[0].matches.map((m) => m.eventId)).toEqual(ITA_EVENTS);
    expect(day.groups[0].matches.at(-1)).toMatchObject({ state: "pre", home: { name: "Fiorentina" }, away: { name: "Juventus" } });
  });

  it("una competizione che non risponde non blocca le altre", async () => {
    const f = await twoFriends();
    stub.reply("/site/v2/sports/soccer/eng.1/scoreboard", null, 500);
    await loadDay(f);
    const day = await f.alice.query(api.footballDays.list, DAY);
    expect(day.groups.map((g) => g.league)).not.toContain("eng.1");
    expect(day.groups.map((g) => g.league)).toContain("ita.1");
  });

  it("due aperture vicine leggono ESPN una volta sola", async () => {
    const f = await twoFriends();
    await loadDay(f);
    const calls = stub.calls.length;
    await f.bob.mutation(api.footballDays.request, DAY);
    await f.t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(stub.calls.length).toBe(calls);
  });

  it("non si chiede un giorno lontano", async () => {
    const f = await twoFriends();
    const far = { from: DAY.from + 10 * 86_400_000, to: DAY.to + 10 * 86_400_000 };
    await f.alice.mutation(api.footballDays.request, far);
    await f.t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(stub.calls).toEqual([]);
  });
});

describe("pinnare una partita", () => {
  it("la pinna per tutti e due, con una riga di sistema", async () => {
    const f = await twoFriends();
    await loadDay(f);
    await pin(f, FIO_JUV);
    for (const who of [f.alice, f.bob]) {
      expect(await who.query(api.matchPins.list, { conversationId: f.direct })).toMatchObject([
        { expiresAt: EXPIRES, match: { eventId: FIO_JUV, home: { name: "Fiorentina" }, away: { name: "Juventus" } } },
      ]);
    }
    const lines = await systemLines(f);
    expect(lines.map((l) => l.system)).toMatchObject([{ action: "pinned", teamName: "Fiorentina – Juventus" }]);
  });

  it("rifiuta un doppione, un gruppo, una partita sconosciuta e una partita già mostrata da una squadra pinnata", async () => {
    const f = await twoFriends();
    await loadDay(f);
    await pin(f, FIO_JUV);
    await expect(pin(f, FIO_JUV, "ita.1", f.bob)).rejects.toSatisfy(refused("match_already_pinned"));
    await expect(pin(f, INT_COM, "ita.1", f.alice, f.group)).rejects.toSatisfy(refused("match_pins_direct_only"));
    await expect(pin(f, "999", "ita.1")).rejects.toSatisfy(refused("unknown_match"));
    await expect(pin(f, INT_COM, "eng.1")).rejects.toSatisfy(refused("unknown_match"));
    await expect(pin(f, INT_COM, "ita.1", f.carol)).rejects.toSatisfy(refused("not_member"));

    await f.t.run(async (ctx) => {
      const alice = (await ctx.db.query("profiles").collect()).find((p) => p.name === "alice")!;
      await ctx.db.insert("teamPins", { conversationId: f.direct, teamId: JUVENTUS, pinnedBy: alice._id, pinnedAt: Date.now() });
    });
    await f.alice.mutation(api.matchPins.remove, { pinId: (await f.alice.query(api.matchPins.list, { conversationId: f.direct }))[0].pinId });
    await expect(pin(f, FIO_JUV)).rejects.toSatisfy(refused("match_covered_by_team_pin"));
  });

  it("al massimo 5 partite per chat", async () => {
    const f = await twoFriends();
    await loadDay(f);
    for (const eventId of ITA_EVENTS) await pin(f, eventId);
    await expect(pin(f, MAN_AVL, "eng.1")).rejects.toSatisfy(refused("too_many_match_pins"));
  });

  it("chiunque dei due la toglie, con una riga di sistema", async () => {
    const f = await twoFriends();
    await loadDay(f);
    const pinId = await pin(f, FIO_JUV);
    await f.bob.mutation(api.matchPins.remove, { pinId });
    expect(await f.alice.query(api.matchPins.list, { conversationId: f.direct })).toEqual([]);
    expect((await systemLines(f)).map((l) => l.system?.action)).toEqual(["pinned", "unpinned"]);
  });
});

describe("una partita pinnata", () => {
  it("si segue dal vivo anche senza squadre pinnate", async () => {
    const f = await twoFriends();
    await loadDay(f);
    await pin(f, INT_COM);
    const before = stub.calls.length;
    await f.t.mutation(internal.footballMatches.tick, {});
    await f.t.finishInProgressScheduledFunctions();
    vi.advanceTimersByTime(1);
    await f.t.finishInProgressScheduledFunctions();
    const polled = stub.calls.slice(before);
    expect(polled.some((c) => c.startsWith("/site/v2/sports/soccer/ita.1/scoreboard"))).toBe(true);
    expect(polled.some((c) => c.includes(`summary?event=${INT_COM}`))).toBe(true);
  });

  it("un gol arriva come toast alla chat che l'ha pinnata, e il drawer si apre", async () => {
    const f = await twoFriends();
    await loadDay(f);
    await pin(f, INT_COM);
    const live = parseScoreboard(loadFixture("scoreboard-ita.1-today"), "ita.1").find((m) => m.eventId === INT_COM)!;
    const was = live.score ?? { home: 0, away: 0 };
    await f.t.mutation(internal.footballMatches.applyPoll, {
      matches: [{ ...live, score: { home: was.home + 1, away: was.away } }],
      details: [],
      missing: [],
      fetchedAt: Date.now() + 1,
    });
    expect(await f.alice.query(api.teamPins.goalAlerts, { conversationId: f.direct })).toMatchObject([{ side: "home" }]);

    await f.t.mutation(internal.footballMatches.applyPoll, {
      matches: [],
      details: [{ eventId: INT_COM, details: { events: [], lineups: [], stats: [] } }],
      missing: [],
      fetchedAt: Date.now() + 2,
    });
    expect(await f.alice.query(api.footballMatches.details, { conversationId: f.direct, eventId: INT_COM })).toMatchObject({ events: [] });
    expect(await f.alice.query(api.footballMatches.details, { conversationId: f.group, eventId: INT_COM })).toBeNull();
  });

  it("sparisce da sola alla scadenza, senza riga di sistema", async () => {
    const f = await twoFriends();
    await loadDay(f);
    await pin(f, FIO_JUV);
    await f.t.run(async (ctx) => {
      const match = (await ctx.db.query("footballMatches").withIndex("by_eventId", (q) => q.eq("eventId", FIO_JUV)).unique())!;
      await ctx.db.patch("footballMatches", match._id, { state: "post", statusName: "STATUS_FULL_TIME" });
    });
    vi.setSystemTime(EXPIRES);
    await f.t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await f.alice.query(api.matchPins.list, { conversationId: f.direct })).toEqual([]);
    expect((await systemLines(f)).map((l) => l.system?.action)).toEqual(["pinned"]);
  });

  it("alla scadenza resta se la partita non è ancora finita", async () => {
    const f = await twoFriends();
    await loadDay(f);
    await pin(f, INT_COM);
    const id: Id<"matchPins"> = (await f.alice.query(api.matchPins.list, { conversationId: f.direct }))[0].pinId;
    await f.t.mutation(internal.matchPins.expire, { pinId: id });
    expect(await f.alice.query(api.matchPins.list, { conversationId: f.direct })).toHaveLength(1);
  });
});
