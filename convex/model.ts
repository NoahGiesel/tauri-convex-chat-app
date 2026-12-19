import { ConvexError } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";

/**
 * Errori che l'utente può vedere: il server manda solo un codice, il client lo traduce
 * nella lingua scelta (chiavi `error.<code>` in src/i18n).
 */
export type ErrorCode =
  | "not_authenticated"
  | "not_member"
  | "invalid_invite"
  | "own_invite"
  | "invalid_name"
  | "bio_too_long"
  | "invalid_image"
  | "user_not_found"
  | "request_not_found"
  | "friendship_not_found"
  | "not_friends"
  | "group_name_length"
  | "group_size"
  | "group_not_friends"
  | "message_empty"
  | "invalid_gif"
  | "cannot_edit"
  | "cannot_delete"
  | "invalid_range"
  | "media_type"
  | "media_too_large"
  | "media_not_configured"
  | "invalid_media"
  | "too_many_attachments"
  | "invalid_layout"
  | "message_not_found"
  | "invalid_emoji"
  | "too_many_reactions"
  | "message_too_long"
  | "nothing_to_summarize"
  | "summary_not_configured"
  | "summary_failed"
  | "already_summarized"
  | "source_unreachable"
  | "usage_unavailable"
  | "video_too_long"
  | "not_group_owner"
  | "group_not_public"
  | "summary_unavailable"
  | "game_direct_only"
  | "game_in_progress"
  | "game_closed"
  | "quiz_invalid_topics"
  | "wordle_in_progress"
  | "wordle_short"
  | "wordle_not_a_word"
  | "wordle_run_over"
  | "geo_in_progress"
  | "geo_run_over"
  | "geo_bad_pin"
  | "cannot_pin"
  | "invalid_schedule_time"
  | "too_many_scheduled"
  | "already_pinned"
  | "too_many_pins"
  | "not_pin_owner"
  | "team_pins_direct_only"
  | "too_many_team_pins"
  | "team_already_pinned"
  | "unknown_team"
  | "match_not_in_schedule"
  | "too_many_match_opens"
  | "match_pins_direct_only"
  | "too_many_match_pins"
  | "match_already_pinned"
  | "unknown_match"
  | "match_covered_by_team_pin"
  | "invalid_emoji_name"
  | "emoji_name_taken"
  | "too_many_emojis"
  | "emoji_not_found"
  | "emoji_already_owned"
  | "invalid_emoji_look";

export const fail = (code: ErrorCode) => new ConvexError({ code });

/** Profilo dell'utente autenticato, o null. L'identità arriva sempre dal server, mai da un argomento. */
export async function getProfile(ctx: QueryCtx): Promise<Doc<"profiles"> | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  return await ctx.db
    .query("profiles")
    .withIndex("by_tokenIdentifier", (q) => q.eq("tokenIdentifier", identity.tokenIdentifier))
    .unique();
}

export async function requireProfile(ctx: QueryCtx): Promise<Doc<"profiles">> {
  const profile = await getProfile(ctx);
  if (!profile) throw fail("not_authenticated");
  return profile;
}

/** I soli campi di un profilo che gli altri utenti possono vedere (mai l'email). */
export const publicProfile = async (ctx: QueryCtx, p: Doc<"profiles">) => ({
  _id: p._id,
  name: p.name,
  avatarIndex: p.avatarIndex,
  avatarUrl: await avatarUrl(ctx, p),
  bio: p.bio ?? null,
});

/** "Ultimo accesso" di una persona: la sua riga in `presence`, o il vecchio campo del profilo se non ne ha ancora una. */
export async function lastSeenOf(ctx: QueryCtx, p: Doc<"profiles">): Promise<number | null> {
  const row = await ctx.db
    .query("presence")
    .withIndex("by_profileId", (q) => q.eq("profileId", p._id))
    .unique();
  return row?.lastSeenAt ?? p.lastSeenAt ?? null;
}

/** Scrive l'"ultimo accesso" in `presence`, mai nel profilo (vedi lo schema). */
export async function setLastSeen(ctx: MutationCtx, profileId: Id<"profiles">, lastSeenAt: number) {
  const row = await ctx.db
    .query("presence")
    .withIndex("by_profileId", (q) => q.eq("profileId", profileId))
    .unique();
  if (row) await ctx.db.patch("presence", row._id, { lastSeenAt });
  else await ctx.db.insert("presence", { profileId, lastSeenAt });
}

/** Indirizzo della foto profilo, o null se l'utente non ne ha caricata una. */
export async function avatarUrl(ctx: QueryCtx, p: Doc<"profiles">): Promise<string | null> {
  return p.avatarStorageId ? await ctx.storage.getUrl(p.avatarStorageId) : null;
}

/** Chiave stabile per una coppia di profili, indipendente dall'ordine. */
export const pairKey = (a: Id<"profiles">, b: Id<"profiles">): string => (a < b ? `${a}_${b}` : `${b}_${a}`);

export async function areFriends(ctx: QueryCtx, a: Id<"profiles">, b: Id<"profiles">): Promise<boolean> {
  const friendship = await ctx.db
    .query("friendships")
    .withIndex("by_pairKey", (q) => q.eq("pairKey", pairKey(a, b)))
    .unique();
  return friendship?.status === "accepted";
}

/** Verifica che il profilo sia membro della conversazione e restituisce la sua riga. */
export async function requireMember(
  ctx: QueryCtx,
  conversationId: Id<"conversations">,
  profileId: Id<"profiles">,
): Promise<Doc<"members">> {
  const member = await ctx.db
    .query("members")
    .withIndex("by_conversation_and_profile", (q) => q.eq("conversationId", conversationId).eq("profileId", profileId))
    .unique();
  if (!member) throw fail("not_member");
  return member;
}

/**
 * Vero se chi chiede è nella chat e la chat pinna quella squadra: la guardia delle query del drawer.
 * `null` e `false` si comportano allo stesso modo per il client: non c'è niente da mostrare.
 */
export async function canSeePinnedTeam(ctx: QueryCtx, conversationId: Id<"conversations">, teamId: string): Promise<boolean> {
  const me = await getProfile(ctx);
  if (!me) return false;
  const member = await ctx.db
    .query("members")
    .withIndex("by_conversation_and_profile", (q) => q.eq("conversationId", conversationId).eq("profileId", me._id))
    .unique();
  if (!member) return false;
  const pin = await ctx.db
    .query("teamPins")
    .withIndex("by_conversation_and_teamId", (q) => q.eq("conversationId", conversationId).eq("teamId", teamId))
    .first();
  return pin !== null;
}

/** Restituisce la chat diretta tra due profili, creandola se non esiste. */
export async function ensureDirectConversation(
  ctx: MutationCtx,
  a: Id<"profiles">,
  b: Id<"profiles">,
): Promise<Id<"conversations">> {
  const key = pairKey(a, b);
  const existing = await ctx.db
    .query("conversations")
    .withIndex("by_directKey", (q) => q.eq("directKey", key))
    .unique();
  if (existing) return existing._id;

  const now = Date.now();
  const conversationId = await ctx.db.insert("conversations", {
    kind: "direct",
    createdBy: a,
    directKey: key,
    lastMessageAt: now,
  });
  for (const profileId of [a, b]) {
    await ctx.db.insert("members", { conversationId, profileId, lastReadAt: now, lastMessageAt: now });
  }
  return conversationId;
}
