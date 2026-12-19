import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { internalAction, internalMutation, mutation, query, type QueryCtx } from "./_generated/server";
import { espnDays, fetchScoreboard, type ProviderMatch } from "./espn";
import { DAY_LEAGUES } from "./footballLeagues";
import { requireProfile } from "./model";
import schema from "./schema";
import { matchView } from "./teamPins";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** Un giorno locale dura al massimo 25 ore (cambio dell'ora legale): oltre è una richiesta sbagliata. */
const MAX_RANGE_MS = 25 * HOUR;
/** I tabelloni letti da meno di 3 minuti non si rileggono: la lista aperta li richiede ogni 3 minuti. */
const FRESH_MS = 3 * MINUTE;
/** Si chiedono solo i giorni vicini: da ieri a dopodomani, con un margine per i fusi orari. */
const PAST_LIMIT_MS = 2 * DAY;
const FUTURE_LIMIT_MS = 3 * DAY;
/** I tabelloni più vecchi di 3 giorni li toglie la pulizia giornaliera. */
const KEEP_MS = 3 * DAY;
const MAX_CLEANED = 500;

const boardMatchValidator = schema.tables.footballScoreboards.validator.fields.matches.element;

const rangeArgs = { from: v.number(), to: v.number() };

/** I giorni ESPN che coprono un giorno locale: due, a volte tre. */
export function espnDaysOf(from: number, to: number): string[] {
  const days = new Set<string>();
  for (let t = from; t < to; t += 6 * HOUR) for (const day of espnDays(t)) days.add(day);
  for (const day of espnDays(to - 1)) days.add(day);
  return [...days].sort();
}

function validRange(from: number, to: number): boolean {
  return Number.isFinite(from) && Number.isFinite(to) && to > from && to - from <= MAX_RANGE_MS;
}

async function board(ctx: QueryCtx, league: string, day: string): Promise<Doc<"footballScoreboards"> | null> {
  return await ctx.db
    .query("footballScoreboards")
    .withIndex("by_league_and_day", (q) => q.eq("league", league).eq("day", day))
    .unique();
}

/**
 * La lista di `/partite` per un giorno locale (`from` incluso, `to` escluso): le partite di ogni competizione,
 * nell'ordine di `DAY_LEAGUES` e del calcio d'inizio. Una partita già seguita (pinnata) usa la riga più fresca.
 * `pending` è vero finché un giorno non è mai stato letto ma la lettura è stata chiesta.
 */
export const list = query({
  args: rangeArgs,
  handler: async (ctx, args) => {
    if (!validRange(args.from, args.to)) return { groups: [], pending: false, fetchedAt: null };
    const days = espnDaysOf(args.from, args.to);
    let pending = false;
    let fetchedAt: number | null = null;
    for (const day of days) {
      const anyBoard = await ctx.db.query("footballScoreboards").withIndex("by_day", (q) => q.eq("day", day)).first();
      if (!anyBoard) {
        const request = await ctx.db.query("footballScoreboardRequests").withIndex("by_day", (q) => q.eq("day", day)).unique();
        if (request) pending = true;
      }
    }
    const groups = [];
    for (const { league, label } of DAY_LEAGUES) {
      const seen = new Set<string>();
      const matches = [];
      for (const day of days) {
        const row = await board(ctx, league, day);
        if (!row) continue;
        fetchedAt = fetchedAt === null ? row.fetchedAt : Math.min(fetchedAt, row.fetchedAt);
        for (const m of row.matches) {
          if (m.kickoff < args.from || m.kickoff >= args.to || seen.has(m.eventId)) continue;
          seen.add(m.eventId);
          const followed = await ctx.db
            .query("footballMatches")
            .withIndex("by_eventId", (q) => q.eq("eventId", m.eventId))
            .unique();
          matches.push(
            followed && followed.fetchedAt > row.fetchedAt
              ? matchView(followed)
              : matchView({ ...m, fetchedAt: row.fetchedAt }),
          );
        }
      }
      if (matches.length === 0) continue;
      matches.sort((a, b) => a.kickoff - b.kickoff || a.home.name.localeCompare(b.home.name));
      groups.push({ league, label, matches });
    }
    return { groups, pending, fetchedAt };
  },
});

/**
 * Chiede di rileggere i tabelloni di un giorno locale. Ogni giorno ESPN si rilegge al massimo ogni 3 minuti,
 * da chiunque arrivi la richiesta, e solo se è vicino a oggi.
 */
export const request = mutation({
  args: rangeArgs,
  handler: async (ctx, args) => {
    await requireProfile(ctx);
    if (!validRange(args.from, args.to)) return null;
    const now = Date.now();
    if (args.to < now - PAST_LIMIT_MS || args.from > now + FUTURE_LIMIT_MS) return null;
    for (const day of espnDaysOf(args.from, args.to)) {
      const existing = await ctx.db.query("footballScoreboardRequests").withIndex("by_day", (q) => q.eq("day", day)).unique();
      if (existing && now - existing.requestedAt < FRESH_MS) continue;
      if (existing) await ctx.db.patch("footballScoreboardRequests", existing._id, { requestedAt: now });
      else await ctx.db.insert("footballScoreboardRequests", { day, requestedAt: now });
      await ctx.scheduler.runAfter(0, internal.footballDays.fetchDay, { day });
    }
    return null;
  },
});

/** Legge da ESPN il tabellone di ogni competizione della lista per un giorno. Una competizione che fallisce resta com'era. */
export const fetchDay = internalAction({
  args: { day: v.string() },
  handler: async (ctx, args) => {
    const fetchedAt = Date.now();
    const results = await Promise.allSettled(DAY_LEAGUES.map(({ league }) => fetchScoreboard(league, args.day)));
    const boards: { league: string; matches: ProviderMatch[] }[] = [];
    results.forEach((result, i) => {
      const { league } = DAY_LEAGUES[i];
      if (result.status === "fulfilled") boards.push({ league, matches: result.value });
      else console.error(`Tabellone ${league} del ${args.day}:`, result.reason instanceof Error ? result.reason.message : result.reason);
    });
    await ctx.runMutation(internal.footballDays.saveDay, { day: args.day, boards, fetchedAt });
    return null;
  },
});

export const saveDay = internalMutation({
  args: {
    day: v.string(),
    boards: v.array(v.object({ league: v.string(), matches: v.array(boardMatchValidator) })),
    fetchedAt: v.number(),
  },
  handler: async (ctx, args) => {
    for (const { league, matches } of args.boards) {
      const existing = await board(ctx, league, args.day);
      if (existing && existing.fetchedAt > args.fetchedAt) continue;
      const row = { league, day: args.day, matches, fetchedAt: args.fetchedAt };
      if (existing) await ctx.db.replace("footballScoreboards", existing._id, row);
      else await ctx.db.insert("footballScoreboards", row);
    }
    return null;
  },
});

/** La partita `eventId` di una competizione nei tabelloni salvati degli ultimi giorni, con quando è stata letta. */
export async function boardMatch(
  ctx: QueryCtx,
  league: string,
  eventId: string,
): Promise<{ match: ProviderMatch; fetchedAt: number } | null> {
  const rows = await ctx.db
    .query("footballScoreboards")
    .withIndex("by_league_and_day", (q) => q.eq("league", league))
    .order("desc")
    .take(7);
  for (const row of rows) {
    const match = row.matches.find((m) => m.eventId === eventId);
    if (match) return { match, fetchedAt: row.fetchedAt };
  }
  return null;
}

/** Ogni giorno, con la pulizia delle partite: via i tabelloni e le richieste di più di 3 giorni fa. */
export const cleanup = internalMutation({
  args: {},
  handler: async (ctx) => {
    const before = Date.now() - KEEP_MS;
    let deleted = 0;
    for await (const row of ctx.db.query("footballScoreboards")) {
      if (deleted >= MAX_CLEANED) break;
      if (row.fetchedAt >= before) continue;
      await ctx.db.delete("footballScoreboards", row._id);
      deleted++;
    }
    for await (const row of ctx.db.query("footballScoreboardRequests")) {
      if (deleted >= MAX_CLEANED) break;
      if (row.requestedAt >= before) continue;
      await ctx.db.delete("footballScoreboardRequests", row._id);
      deleted++;
    }
    return null;
  },
});
