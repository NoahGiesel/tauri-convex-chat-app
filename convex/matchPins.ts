import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import { boardMatch } from "./footballDays";
import { recordMatch } from "./footballMatches";
import { fail, getProfile, requireMember, requireProfile } from "./model";
import { insertSystemLine, matchView, MAX_TEAM_PINS } from "./teamPins";

/** Partite pinnate al massimo in una chat, oltre ai Team pin (docs/MATCH-PINS-SPEC.md, Rules). */
export const MAX_MATCH_PINS = 5;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** Il pin resta almeno fino a 2 ore dopo il calcio d'inizio e al massimo fino a 36 ore dopo, qualunque ora mandi il client. */
const MIN_EXPIRY_MS = 2 * HOUR;
const MAX_EXPIRY_MS = 36 * HOUR;
/** Senza un'ora valida dal client, il pin sparisce 26 ore dopo il calcio d'inizio. */
const DEFAULT_EXPIRY_MS = 26 * HOUR;
/** Alla scadenza una partita non ancora chiusa e iniziata da meno di 6 ore (in ritardo, spostata) tiene il pin un'altra ora. */
const STILL_ON_MS = 6 * HOUR;
const RECHECK_MS = HOUR;

const isClosed = (m: { state: string; statusName: string }) => m.state === "post" || /POSTPONED|CANCEL/.test(m.statusName);

/** Il nome della partita nella riga di sistema: "Inter – Milan". */
const matchName = (m: { home: { name: string }; away: { name: string } }) => `${m.home.name} – ${m.away.name}`;

/** Toglie in silenzio i pin di partita scaduti di una chat: la scadenza programmata può non essere ancora passata. */
async function dropExpired(ctx: MutationCtx, conversationId: Id<"conversations">, now: number) {
  const pins = await ctx.db
    .query("matchPins")
    .withIndex("by_conversation", (q) => q.eq("conversationId", conversationId))
    .take(MAX_MATCH_PINS * 4);
  const kept = [];
  for (const pin of pins) {
    if (pin.expiresAt <= now) await ctx.db.delete("matchPins", pin._id);
    else kept.push(pin);
  }
  return kept;
}

/**
 * `/partite`: pinna una partita della lista del giorno in una chat diretta. Chiunque dei due può farlo.
 * `expiresAt` è l'ora in cui il client vuole che il pin sparisca (le 6 del mattino dopo, nell'ora locale).
 */
export const add = mutation({
  args: { conversationId: v.id("conversations"), league: v.string(), eventId: v.string(), expiresAt: v.number() },
  handler: async (ctx, args) => {
    const me = await requireProfile(ctx);
    const conversation = await ctx.db.get("conversations", args.conversationId);
    if (!conversation) throw fail("not_member");
    await requireMember(ctx, args.conversationId, me._id);
    if (conversation.kind !== "direct") throw fail("match_pins_direct_only");

    const found = await boardMatch(ctx, args.league, args.eventId);
    if (!found) throw fail("unknown_match");
    const { match } = found;
    const now = Date.now();

    const duplicate = await ctx.db
      .query("matchPins")
      .withIndex("by_conversation_and_eventId", (q) => q.eq("conversationId", args.conversationId).eq("eventId", args.eventId))
      .first();
    if (duplicate && duplicate.expiresAt > now) throw fail("match_already_pinned");
    // Una squadra pinnata della partita la mostra già nel suo chip.
    const teamPins = await ctx.db
      .query("teamPins")
      .withIndex("by_conversation", (q) => q.eq("conversationId", args.conversationId))
      .take(MAX_TEAM_PINS);
    if (teamPins.some((pin) => pin.teamId === match.home.teamId || pin.teamId === match.away.teamId)) {
      throw fail("match_covered_by_team_pin");
    }
    const pins = await dropExpired(ctx, args.conversationId, now);
    if (pins.length >= MAX_MATCH_PINS) throw fail("too_many_match_pins");

    const matchId = await recordMatch(ctx, match, found.fetchedAt);
    const valid = Number.isFinite(args.expiresAt) && args.expiresAt >= match.kickoff + MIN_EXPIRY_MS && args.expiresAt <= match.kickoff + MAX_EXPIRY_MS;
    const expiresAt = Math.max(valid ? args.expiresAt : match.kickoff + DEFAULT_EXPIRY_MS, now + MINUTE);
    const pinId = await ctx.db.insert("matchPins", {
      conversationId: args.conversationId,
      eventId: args.eventId,
      matchId,
      pinnedBy: me._id,
      pinnedAt: now,
      expiresAt,
    });
    await insertSystemLine(ctx, args.conversationId, { action: "pinned", profileId: me._id, teamName: matchName(match) });
    await ctx.scheduler.runAt(expiresAt, internal.matchPins.expire, { pinId });
    return pinId;
  },
});

/** Toglie una partita pinnata: può farlo chiunque dei due. */
export const remove = mutation({
  args: { pinId: v.id("matchPins") },
  handler: async (ctx, args) => {
    const me = await requireProfile(ctx);
    const pin = await ctx.db.get("matchPins", args.pinId);
    if (!pin) return null;
    await requireMember(ctx, pin.conversationId, me._id);
    const match = await ctx.db.get("footballMatches", pin.matchId);
    await ctx.db.delete("matchPins", pin._id);
    await insertSystemLine(ctx, pin.conversationId, { action: "unpinned", profileId: me._id, teamName: match ? matchName(match) : pin.eventId });
    return null;
  },
});

/**
 * La scadenza di un pin di partita: se ne va in silenzio, senza riga di sistema. Una partita ancora da chiudere
 * e iniziata da poco (in ritardo o spostata più avanti) lo tiene un'altra ora.
 */
export const expire = internalMutation({
  args: { pinId: v.id("matchPins") },
  handler: async (ctx, args) => {
    const pin = await ctx.db.get("matchPins", args.pinId);
    if (!pin) return null;
    const now = Date.now();
    const match = await ctx.db.get("footballMatches", pin.matchId);
    if (match && !isClosed(match) && match.kickoff > now - STILL_ON_MS) {
      const expiresAt = now + RECHECK_MS;
      await ctx.db.patch("matchPins", pin._id, { expiresAt });
      await ctx.scheduler.runAt(expiresAt, internal.matchPins.expire, args);
      return null;
    }
    await ctx.db.delete("matchPins", pin._id);
    return null;
  },
});

/** Le partite pinnate in una chat, nell'ordine in cui sono state aggiunte. */
export const list = query({
  args: { conversationId: v.id("conversations") },
  handler: async (ctx, args) => {
    const me = await getProfile(ctx);
    if (!me) return [];
    const member = await ctx.db
      .query("members")
      .withIndex("by_conversation_and_profile", (q) => q.eq("conversationId", args.conversationId).eq("profileId", me._id))
      .unique();
    if (!member) return [];
    const pins = await ctx.db
      .query("matchPins")
      .withIndex("by_conversation", (q) => q.eq("conversationId", args.conversationId))
      .take(MAX_MATCH_PINS * 4);
    const result = [];
    for (const pin of pins) {
      const match = await ctx.db.get("footballMatches", pin.matchId);
      if (!match) continue;
      result.push({ pinId: pin._id, pinnedAt: pin.pinnedAt, expiresAt: pin.expiresAt, match: matchView(match) });
    }
    return result;
  },
});
