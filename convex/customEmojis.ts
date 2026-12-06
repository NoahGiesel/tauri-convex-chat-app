import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { cleanLook, CUSTOM_REACTION_PREFIX, emojiNamesIn, EMOJI_TYPES, type EmojiLook, MAX_EMOJI_BYTES, MAX_EMOJI_PER_MESSAGE, MAX_EMOJI_PER_PROFILE, normalizeEmojiName } from "./emojiRules";
import { fail, getProfile, requireProfile } from "./model";
import { emojiLook } from "./schema";

/** Le emoji attive di un profilo, in ordine di nome. */
async function activeSet(ctx: QueryCtx, ownerId: Id<"profiles">): Promise<Doc<"customEmojis">[]> {
  return await ctx.db
    .query("customEmojis")
    .withIndex("by_ownerId_and_removedAt_and_name", (q) => q.eq("ownerId", ownerId).eq("removedAt", undefined))
    .take(MAX_EMOJI_PER_PROFILE);
}

async function activeByName(ctx: QueryCtx, ownerId: Id<"profiles">, name: string) {
  return await ctx.db
    .query("customEmojis")
    .withIndex("by_ownerId_and_removedAt_and_name", (q) => q.eq("ownerId", ownerId).eq("removedAt", undefined).eq("name", name))
    .first();
}

/** Il nome ripulito, se è valido e libero nel mio set (`except` = l'emoji che sto rinominando). */
async function freeName(ctx: QueryCtx, ownerId: Id<"profiles">, raw: string, except?: Id<"customEmojis">) {
  const name = normalizeEmojiName(raw);
  if (!name) throw fail("invalid_emoji_name");
  const taken = await activeByName(ctx, ownerId, name);
  if (taken && taken._id !== except) throw fail("emoji_name_taken");
  return name;
}

/** L'aspetto scelto, riportato nei limiti; rifiuta valori senza senso (non numeri, proporzioni nulle). */
function validLook(look: EmojiLook | undefined): EmojiLook | undefined {
  if (look === undefined) return undefined;
  const clean = cleanLook(look);
  if (!clean) throw fail("invalid_emoji_look");
  return clean;
}

async function checkRoom(ctx: QueryCtx, ownerId: Id<"profiles">) {
  if ((await activeSet(ctx, ownerId)).length >= MAX_EMOJI_PER_PROFILE) throw fail("too_many_emojis");
}

/** Ciò che il client riceve di un'emoji: `storageId` serve a riconoscere le copie dello stesso file. */
export async function emojiView(ctx: QueryCtx, e: Doc<"customEmojis">) {
  return { id: e._id, name: e.name, url: await ctx.storage.getUrl(e.storageId), storageId: e.storageId, look: e.look ?? null };
}
export type EmojiView = Awaited<ReturnType<typeof emojiView>>;

/** Il mio set di emoji. */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const me = await getProfile(ctx);
    if (!me) return [];
    return await Promise.all((await activeSet(ctx, me._id)).map((e) => emojiView(ctx, e)));
  },
});

/** Indirizzo temporaneo su cui il client carica l'immagine della nuova emoji. */
export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    const me = await requireProfile(ctx);
    await checkRoom(ctx, me._id);
    return await ctx.storage.generateUploadUrl();
  },
});

/** Aggiunge al mio set un'immagine appena caricata, col nome e l'aspetto (ritaglio, angoli, dimensione) scelti. */
export const create = mutation({
  args: { storageId: v.id("_storage"), name: v.string(), look: v.optional(emojiLook) },
  handler: async (ctx, args) => {
    const me = await requireProfile(ctx);
    const file = await ctx.db.system.get("_storage", args.storageId);
    if (!file || file.size > MAX_EMOJI_BYTES || !EMOJI_TYPES.includes(file.contentType ?? "")) {
      if (file) await ctx.storage.delete(args.storageId);
      throw fail("invalid_image");
    }
    // Il client controlla nome e spazio prima di caricare, quindi qui un rifiuto è raro.
    await checkRoom(ctx, me._id);
    const name = await freeName(ctx, me._id, args.name);
    return await ctx.db.insert("customEmojis", { ownerId: me._id, name, storageId: args.storageId, look: validLook(args.look) });
  },
});

async function myEmoji(ctx: MutationCtx, emojiId: Id<"customEmojis">) {
  const me = await requireProfile(ctx);
  const emoji = await ctx.db.get("customEmojis", emojiId);
  if (!emoji || emoji.ownerId !== me._id || emoji.removedAt !== undefined) throw fail("emoji_not_found");
  return { me, emoji };
}

/** Cambia il comando di una mia emoji. I messaggi già inviati restano come sono stati scritti. */
export const rename = mutation({
  args: { emojiId: v.id("customEmojis"), name: v.string() },
  handler: async (ctx, args) => {
    const { me, emoji } = await myEmoji(ctx, args.emojiId);
    const name = await freeName(ctx, me._id, args.name, emoji._id);
    if (name !== emoji.name) await ctx.db.patch("customEmojis", emoji._id, { name });
  },
});

/**
 * Cambia ritaglio, angoli e dimensione di una mia emoji. Si vede ovunque la si usi, anche nei messaggi già inviati;
 * le copie degli altri hanno il loro aspetto e non cambiano.
 */
export const restyle = mutation({
  args: { emojiId: v.id("customEmojis"), look: emojiLook },
  handler: async (ctx, args) => {
    const { emoji } = await myEmoji(ctx, args.emojiId);
    await ctx.db.patch("customEmojis", emoji._id, { look: validLook(args.look) });
  },
});

/** Toglie un'emoji dal mio set. Il file resta: lo usano i messaggi già inviati e le copie degli altri. */
export const remove = mutation({
  args: { emojiId: v.id("customEmojis") },
  handler: async (ctx, args) => {
    const { emoji } = await myEmoji(ctx, args.emojiId);
    await ctx.db.patch("customEmojis", emoji._id, { removedAt: Date.now() });
  },
});

/** Copia nel mio set l'emoji di un altro (vista in un messaggio o in una reazione), col nome che scelgo e col suo aspetto. */
export const copy = mutation({
  args: { emojiId: v.id("customEmojis"), name: v.string() },
  handler: async (ctx, args) => {
    const me = await requireProfile(ctx);
    const source = await ctx.db.get("customEmojis", args.emojiId);
    if (!source) throw fail("emoji_not_found");
    const set = await activeSet(ctx, me._id);
    if (set.some((e) => e.storageId === source.storageId)) throw fail("emoji_already_owned");
    if (set.length >= MAX_EMOJI_PER_PROFILE) throw fail("too_many_emojis");
    const name = await freeName(ctx, me._id, args.name);
    return await ctx.db.insert("customEmojis", { ownerId: me._id, name, storageId: source.storageId, look: source.look });
  },
});

/** Le emoji del mio set che il testo usa con `:nome:`, da salvare sul messaggio (assente se nessuna). */
export async function resolveEmojis(ctx: QueryCtx, authorId: Id<"profiles">, text: string): Promise<Doc<"messages">["emojis"]> {
  const found: { name: string; emojiId: Id<"customEmojis"> }[] = [];
  for (const name of emojiNamesIn(text)) {
    if (found.length >= MAX_EMOJI_PER_MESSAGE) break;
    const emoji = await activeByName(ctx, authorId, name);
    if (emoji) found.push({ name, emojiId: emoji._id });
  }
  return found.length > 0 ? found : undefined;
}

/** L'emoji di una reazione `custom:<id>`, o null se la reazione è un'emoji Unicode o l'id non esiste. */
export async function reactionEmoji(ctx: QueryCtx, reaction: string): Promise<Doc<"customEmojis"> | null> {
  if (!reaction.startsWith(CUSTOM_REACTION_PREFIX)) return null;
  const id = ctx.db.normalizeId("customEmojis", reaction.slice(CUSTOM_REACTION_PREFIX.length));
  return id ? await ctx.db.get("customEmojis", id) : null;
}
