import { v } from "convex/values";
import { paginationOptsValidator } from "convex/server";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import { emojiView, reactionEmoji, resolveEmojis, type EmojiView } from "./customEmojis";
import { avatarUrl, fail, getProfile, requireMember, requireProfile } from "./model";
import { MAX_REACTIONS_PER_MESSAGE } from "./reactions";
import { internal } from "./_generated/api";
import { carriesLinks, extractLinks } from "./linkRules";
import { classifyMedia } from "./mediaRules";
import { signedReadUrl } from "./r2";
import { askState, blocksNewSummary, summaryState } from "./summaryRules";

const MAX_BODY = 4000; // didascalie degli allegati
const MAX_TEXT = 50_000; // messaggi di testo (anche molto lunghi, da riassumere)
const SUMMARIZABLE_MIN_LENGTH = 10_000;
const MAX_MEMBERS = 50;
const MAX_GIF_URL = 500;
const MAX_REPLY_PREVIEW = 140;
/** Un messaggio si programma da un minuto a un anno nel futuro, al massimo 50 per chat e persona. */
const MIN_SCHEDULE_MS = 60 * 1000;
const MAX_SCHEDULE_MS = 365 * 24 * 60 * 60 * 1000;
const MAX_SCHEDULED = 50;

const textStyle = v.union(v.literal("me"), v.literal("code"), v.literal("pre"), v.literal("spoiler"), v.literal("quote"));

/** Si risponde solo a un messaggio della stessa chat (non alle righe di sistema). */
async function checkReply(ctx: MutationCtx, conversationId: Id<"conversations">, replyTo: Id<"messages"> | undefined) {
  if (replyTo === undefined) return undefined;
  const original = await ctx.db.get("messages", replyTo);
  if (!original || original.conversationId !== conversationId || original.kind === "system") throw fail("message_not_found");
  return replyTo;
}

/** Testo di un messaggio, ripulito e controllato. */
function checkText(raw: string) {
  const body = raw.trim();
  if (body.length === 0) throw fail("message_empty");
  if (body.length > MAX_TEXT) throw fail("message_too_long");
  return body;
}

/** Salva il messaggio e aggiorna ordinamento e non letti di ogni membro. */
async function postMessage(
  ctx: MutationCtx,
  me: Doc<"profiles">,
  conversationId: Id<"conversations">,
  kind: "text" | "gif" | "media",
  body: string,
  style?: Doc<"messages">["style"],
  media?: Doc<"messages">["media"],
  attachments?: Doc<"messages">["attachments"],
  gifQuery?: string,
  replyTo?: Id<"messages">,
) {
  const now = Date.now();
  const messageId = await ctx.db.insert("messages", {
    conversationId,
    authorId: me._id,
    kind,
    body,
    style,
    media,
    attachments,
    gifQuery,
    replyTo,
    hasLink: carriesLinks(kind, style, body) ? true : undefined,
    emojis: kind === "gif" ? undefined : await resolveEmojis(ctx, me._id, body),
  });
  await ctx.db.patch("conversations", conversationId, { lastMessageAt: now });

  // Aggiorna l'ordinamento della lista chat di ogni membro; per chi scrive il messaggio è già letto.
  const members = await ctx.db
    .query("members")
    .withIndex("by_conversation", (q) => q.eq("conversationId", conversationId))
    .take(MAX_MEMBERS);
  for (const m of members) {
    await ctx.db.patch("members", m._id, m.profileId === me._id ? { lastMessageAt: now, lastReadAt: now } : { lastMessageAt: now });
  }
  return messageId;
}

/** Solo indirizzi https su un sottodominio di giphy.com: nessun altro sito può farsi caricare dai client degli amici. */
function isGiphyUrl(raw: string): boolean {
  if (raw.length > MAX_GIF_URL) return false;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && url.hostname.endsWith(".giphy.com");
  } catch {
    return false;
  }
}

/** Messaggi di una conversazione, dal più recente, paginati (infinite scroll verso l'alto). */
export const list = query({
  args: { conversationId: v.id("conversations"), paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const me = await getProfile(ctx);
    const empty = { page: [], isDone: true, continueCursor: "" };
    if (!me) return empty;

    const member = await ctx.db
      .query("members")
      .withIndex("by_conversation_and_profile", (q) => q.eq("conversationId", args.conversationId).eq("profileId", me._id))
      .unique();
    if (!member) return empty;

    const result = await ctx.db
      .query("messages")
      .withIndex("by_conversation", (q) => q.eq("conversationId", args.conversationId))
      .order("desc")
      .paginate(args.paginationOpts);

    const authors = new Map<Id<"profiles">, { name: string; avatarIndex: number; avatarUrl: string | null } | null>();
    const names = new Map<Id<"profiles">, string>();
    const emojiViews = new Map<string, EmojiView | null>();
    const viewOf = async (id: Id<"customEmojis">) => {
      if (!emojiViews.has(id)) {
        const e = await ctx.db.get("customEmojis", id);
        emojiViews.set(id, e ? await emojiView(ctx, e) : null);
      }
      return emojiViews.get(id) ?? null;
    };
    const nameOf = async (id: Id<"profiles">) => {
      if (!names.has(id)) names.set(id, (await ctx.db.get("profiles", id))?.name ?? "?");
      return names.get(id)!;
    };
    const page = [];
    for (const message of result.page) {
      let author = null;
      if (message.authorId) {
        if (!authors.has(message.authorId)) {
          const p = await ctx.db.get("profiles", message.authorId);
          authors.set(message.authorId, p ? { name: p.name, avatarIndex: p.avatarIndex, avatarUrl: await avatarUrl(ctx, p) } : null);
        }
        author = authors.get(message.authorId) ?? null;
      }
      // Reazioni raggruppate per emoji, nell'ordine in cui sono comparse.
      const grouped = new Map<string, { emoji: string; count: number; mine: boolean; names: string[]; custom: EmojiView | null }>();
      const reactionRows = await ctx.db
        .query("reactions")
        .withIndex("by_message", (q) => q.eq("messageId", message._id))
        .take(MAX_REACTIONS_PER_MESSAGE);
      for (const r of reactionRows) {
        let g = grouped.get(r.emoji);
        if (!g) {
          const custom = await reactionEmoji(ctx, r.emoji);
          g = { emoji: r.emoji, count: 0, mine: false, names: [], custom: custom ? await viewOf(custom._id) : null };
        }
        g.count += 1;
        g.mine ||= r.profileId === me._id;
        if (g.names.length < 10) g.names.push(await nameOf(r.profileId));
        grouped.set(r.emoji, g);
      }

      // Per i riassunti: cosa è stato trascritto (il link, oppure l'inizio del testo lungo).
      let summarySource: string | null = null;
      if (message.summaryOf) {
        const original = await ctx.db.get("messages", message.summaryOf);
        if (original) summarySource = extractLinks(original.body)[0] ?? original.body.slice(0, 120);
      }
      // Link o testo molto lungo: si può chiedere un riassunto (una sola volta per messaggio).
      const summarizable =
        message.kind === "text" && message.style !== "random" && message.style !== "flip" && (message.hasLink === true || message.body.length >= SUMMARIZABLE_MIN_LENGTH);
      // La risposta mostra sopra di sé chi ha scritto il messaggio citato e il suo inizio.
      let replyTo = null;
      if (message.replyTo) {
        const original = await ctx.db.get("messages", message.replyTo);
        replyTo = original
          ? {
              id: original._id,
              deleted: false,
              authorName: original.authorId ? await nameOf(original.authorId) : null, // null = AI
              kind: original.kind,
              style: original.style ?? null,
              body: (original.kind === "media" && !original.attachments ? "" : original.body).slice(0, MAX_REPLY_PREVIEW),
              attachment: original.attachments?.[0]?.type ?? original.media?.type ?? null,
            }
          : { id: message.replyTo, deleted: true, authorName: null, kind: null, style: null, body: "", attachment: null };
      }
      const nowMs = Date.now();
      const summarized = summarizable
        ? blocksNewSummary(await ctx.db.query("messages").withIndex("by_summaryOf", (q) => q.eq("summaryOf", message._id)).order("desc").first(), nowMs)
        : false;

      page.push({
        _id: message._id,
        _creationTime: message._creationTime,
        kind: message.kind,
        // Nei messaggi con allegati `body` è la didascalia; in quelli vecchi (un solo file) era il nome del file.
        body: message.kind === "media" && !message.attachments ? "" : message.body,
        authorId: message.authorId ?? null,
        authorName: author?.name ?? (message.kind === "ai" ? "AI" : "Utente rimosso"),
        authorAvatarIndex: author?.avatarIndex ?? 0,
        authorAvatarUrl: author?.avatarUrl ?? null,
        mine: message.authorId === me._id,
        reactions: [...grouped.values()],
        /** Le emoji personalizzate del testo, col nome con cui sono scritte (`:nome:`). */
        emojis: (
          await Promise.all(
            (message.emojis ?? []).map(async ({ name, emojiId }) => {
              const view = await viewOf(emojiId);
              return view ? { ...view, name } : null;
            }),
          )
        ).filter((e) => e !== null),
        editedAt: message.editedAt ?? null,
        style: message.style ?? null,
        gifQuery: message.gifQuery ?? null,
        summarizable,
        gameId: message.gameId ?? null,
        quizId: message.quizId ?? null,
        wordleDuelId: message.wordleDuelId ?? null,
        geoDuelId: message.geoDuelId ?? null,
        replyTo,
        coroId: message.coroId ?? null,
        /** Per le righe di sistema: chi, cosa e quale squadra; il client le scrive nella sua lingua. */
        system: !message.system
          ? null
          : message.system.action === "goal"
            ? message.system
            : { action: message.system.action, name: await nameOf(message.system.profileId), teamName: message.system.teamName },
        summarized,
        summaryBlocked: message.summaryBlocked ?? null,
        summaryOf: message.summaryOf ?? null,
        summarySource,
        summaryStatus: message.summaryOf ? summaryState(message, nowMs) : null,
        askStatus: message.askOf ? askState(message, nowMs) : null,
        askCommand: message.askOf ? (message.askCommand ?? ("ask" as const)) : null,
        attachments: await Promise.all(
          (message.attachments ?? (message.media ? [{ ...message.media, name: message.body }] : [])).map(async (a) => ({
            url: await signedReadUrl(a.key, a.type === "file" ? { name: a.name, inline: a.mime === "application/pdf" } : undefined),
            type: a.type,
            size: a.size,
            name: a.name,
          })),
        ),
      });
    }
    return { ...result, page };
  },
});

/** Invia un messaggio di testo. */
export const send = mutation({
  args: {
    conversationId: v.id("conversations"),
    body: v.string(),
    /** Formato scelto con un comando: /me, /code, /pre, /spoiler, /quote. */
    style: v.optional(textStyle),
    /** Il messaggio a cui si risponde. */
    replyTo: v.optional(v.id("messages")),
  },
  handler: async (ctx, args) => {
    const me = await requireProfile(ctx);
    await requireMember(ctx, args.conversationId, me._id);
    const body = checkText(args.body);
    const replyTo = await checkReply(ctx, args.conversationId, args.replyTo);
    return await postMessage(ctx, me, args.conversationId, "text", body, args.style, undefined, undefined, undefined, replyTo);
  },
});

/** Invia una GIF scelta da GIPHY. */
export const sendGif = mutation({
  args: { conversationId: v.id("conversations"), url: v.string(), query: v.optional(v.string()), replyTo: v.optional(v.id("messages")) },
  handler: async (ctx, args) => {
    const me = await requireProfile(ctx);
    await requireMember(ctx, args.conversationId, me._id);
    if (!isGiphyUrl(args.url)) throw fail("invalid_gif");
    const query = args.query?.trim().slice(0, 100) || undefined;
    const replyTo = await checkReply(ctx, args.conversationId, args.replyTo);
    return await postMessage(ctx, me, args.conversationId, "gif", args.url, undefined, undefined, undefined, query, replyTo);
  },
});

/** L'autore modifica il testo di un proprio messaggio; resta il segno "(modificato)". */
export const edit = mutation({
  args: { messageId: v.id("messages"), body: v.string() },
  handler: async (ctx, args) => {
    const me = await requireProfile(ctx);
    const message = await ctx.db.get("messages", args.messageId);
    if (!message) throw fail("message_not_found");
    await requireMember(ctx, message.conversationId, me._id);
    // I risultati di /random e /flip non si modificano.
    if (message.kind !== "text" || message.authorId !== me._id || message.style === "random" || message.style === "flip") {
      throw fail("cannot_edit");
    }

    const body = checkText(args.body);
    if (body === message.body) return;

    await ctx.db.patch("messages", message._id, {
      body,
      editedAt: Date.now(),
      hasLink: carriesLinks(message.kind, message.style, body) ? true : undefined,
      emojis: await resolveEmojis(ctx, me._id, body),
    });
  },
});

/** L'autore elimina del tutto un proprio messaggio (testo o GIF), reazioni comprese. */
export const remove = mutation({
  args: { messageId: v.id("messages") },
  handler: async (ctx, args) => {
    const me = await requireProfile(ctx);
    const message = await ctx.db.get("messages", args.messageId);
    if (!message) return; // già eliminato (anche da un altro dispositivo)
    await requireMember(ctx, message.conversationId, me._id);
    if (message.kind === "ai" || message.kind === "game" || message.authorId !== me._id) throw fail("cannot_delete");

    for (;;) {
      const batch = await ctx.db
        .query("reactions")
        .withIndex("by_message", (q) => q.eq("messageId", message._id))
        .take(256);
      if (batch.length === 0) break;
      for (const r of batch) await ctx.db.delete("reactions", r._id);
    }
    const pin = await ctx.db
      .query("pins")
      .withIndex("by_message", (q) => q.eq("messageId", message._id))
      .unique();
    if (pin) await ctx.db.delete("pins", pin._id);
    await ctx.db.delete("messages", message._id);
    for (const a of message.attachments ?? (message.media ? [message.media] : [])) {
      await ctx.scheduler.runAfter(0, internal.media.deleteObject, { key: a.key });
    }
  },
});

const MAX_RANDOM = 1_000_000_000;

/** `/random`: estrae un numero a caso tra min e max (il sorteggio lo fa il server, così nessuno può truccarlo). */
export const roll = mutation({
  args: { conversationId: v.id("conversations"), min: v.number(), max: v.number() },
  handler: async (ctx, args) => {
    const me = await requireProfile(ctx);
    await requireMember(ctx, args.conversationId, me._id);
    const { min, max } = args;
    if (!Number.isInteger(min) || !Number.isInteger(max) || min > max || Math.abs(min) > MAX_RANDOM || Math.abs(max) > MAX_RANDOM) {
      throw fail("invalid_range");
    }
    const n = min + Math.floor(Math.random() * (max - min + 1));
    return await postMessage(ctx, me, args.conversationId, "text", `${n}|${min}|${max}`, "random");
  },
});

/** `/flip`: lancia una moneta. */
export const flip = mutation({
  args: { conversationId: v.id("conversations") },
  handler: async (ctx, args) => {
    const me = await requireProfile(ctx);
    await requireMember(ctx, args.conversationId, me._id);
    const side = Math.random() < 0.5 ? "heads" : "tails";
    return await postMessage(ctx, me, args.conversationId, "text", side, "flip");
  },
});

const MAX_ATTACHMENTS = 10;

/** Registra un messaggio con fino a 10 allegati già caricati su R2 (vedi `media.createUpload`) e una didascalia facoltativa. */
export const sendAttachments = mutation({
  args: {
    conversationId: v.id("conversations"),
    body: v.string(),
    files: v.array(v.object({ key: v.string(), mime: v.string(), size: v.number(), name: v.string() })),
    replyTo: v.optional(v.id("messages")),
  },
  handler: async (ctx, args) => {
    const me = await requireProfile(ctx);
    await requireMember(ctx, args.conversationId, me._id);
    if (args.files.length === 0) throw fail("invalid_media");
    if (args.files.length > MAX_ATTACHMENTS) throw fail("too_many_attachments");
    const caption = args.body.trim();
    if (caption.length > MAX_BODY) throw fail("message_too_long");

    const attachments = args.files.map((f) => {
      const check = classifyMedia(f.mime, f.size);
      if (!check.ok) throw fail(check.reason);
      // La chiave deve essere quella generata per questa chat, con l'estensione giusta.
      if (!f.key.startsWith(`${args.conversationId}/`) || !/^[A-Za-z0-9]+\/[0-9a-f-]{36}\.[a-z0-9]{2,4}$/.test(f.key) || !f.key.endsWith(`.${check.ext}`)) {
        throw fail("invalid_media");
      }
      return { key: f.key, type: check.type, mime: f.mime, size: f.size, name: f.name.trim().slice(0, 120) || "file" };
    });
    if (new Set(attachments.map((a) => a.key)).size !== attachments.length) throw fail("invalid_media");
    const replyTo = await checkReply(ctx, args.conversationId, args.replyTo);
    return await postMessage(ctx, me, args.conversationId, "media", caption, undefined, undefined, attachments, undefined, replyTo);
  },
});

/** L'ora di un messaggio programmato: da un minuto a un anno da adesso. */
function checkSendAt(sendAt: number) {
  const now = Date.now();
  if (!Number.isFinite(sendAt) || sendAt < now + MIN_SCHEDULE_MS || sendAt > now + MAX_SCHEDULE_MS) throw fail("invalid_schedule_time");
  return sendAt;
}

/** Un mio messaggio programmato, o l'errore se non c'è più (già partito o annullato) o non è mio. */
async function myScheduled(ctx: MutationCtx, id: Id<"scheduledMessages">) {
  const me = await requireProfile(ctx);
  const row = await ctx.db.get("scheduledMessages", id);
  if (!row || row.authorId !== me._id) throw fail("message_not_found");
  return row;
}

/** Invia il messaggio programmato e toglie la riga, se chi l'ha scritto è ancora nella chat. */
async function deliver(ctx: MutationCtx, row: Doc<"scheduledMessages">) {
  await ctx.db.delete("scheduledMessages", row._id);
  const me = await ctx.db.get("profiles", row.authorId);
  const conversation = await ctx.db.get("conversations", row.conversationId);
  const member = await ctx.db
    .query("members")
    .withIndex("by_conversation_and_profile", (q) => q.eq("conversationId", row.conversationId).eq("profileId", row.authorId))
    .unique();
  if (!me || !conversation || !member) return null;
  // Se il messaggio citato è stato eliminato nel frattempo, parte comunque, senza citazione.
  const original = row.replyTo ? await ctx.db.get("messages", row.replyTo) : null;
  return await postMessage(ctx, me, row.conversationId, "text", row.body, row.style, undefined, undefined, undefined, original ? row.replyTo : undefined);
}

/** Programma un messaggio di testo: parte da solo all'ora scelta (`sendAt`, in millisecondi). */
export const schedule = mutation({
  args: {
    conversationId: v.id("conversations"),
    body: v.string(),
    style: v.optional(textStyle),
    replyTo: v.optional(v.id("messages")),
    sendAt: v.number(),
  },
  handler: async (ctx, args) => {
    const me = await requireProfile(ctx);
    await requireMember(ctx, args.conversationId, me._id);
    const body = checkText(args.body);
    const replyTo = await checkReply(ctx, args.conversationId, args.replyTo);
    checkSendAt(args.sendAt);
    const queued = await ctx.db
      .query("scheduledMessages")
      .withIndex("by_conversation_and_author_and_sendAt", (q) => q.eq("conversationId", args.conversationId).eq("authorId", me._id))
      .take(MAX_SCHEDULED);
    if (queued.length >= MAX_SCHEDULED) throw fail("too_many_scheduled");

    const id = await ctx.db.insert("scheduledMessages", {
      conversationId: args.conversationId,
      authorId: me._id,
      body,
      style: args.style,
      replyTo,
      sendAt: args.sendAt,
    });
    const jobId = await ctx.scheduler.runAt(args.sendAt, internal.messages.deliverScheduled, { id });
    await ctx.db.patch("scheduledMessages", id, { jobId });
    return id;
  },
});

/** I miei messaggi programmati in questa chat, dal primo che partirà. */
export const listScheduled = query({
  args: { conversationId: v.id("conversations") },
  handler: async (ctx, args) => {
    const me = await getProfile(ctx);
    if (!me) return [];
    const rows = await ctx.db
      .query("scheduledMessages")
      .withIndex("by_conversation_and_author_and_sendAt", (q) => q.eq("conversationId", args.conversationId).eq("authorId", me._id))
      .take(MAX_SCHEDULED);
    const page = [];
    for (const r of rows) {
      // Per una risposta: a chi risponde, così nella lista si capisce.
      const original = r.replyTo ? await ctx.db.get("messages", r.replyTo) : null;
      const replyToName = original ? (original.authorId ? ((await ctx.db.get("profiles", original.authorId))?.name ?? "?") : "AI") : null;
      page.push({ _id: r._id, body: r.body, style: r.style ?? null, sendAt: r.sendAt, replyToName });
    }
    return page;
  },
});

/** Cambia il testo e/o l'ora di un mio messaggio programmato. */
export const updateScheduled = mutation({
  args: { id: v.id("scheduledMessages"), body: v.optional(v.string()), sendAt: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const row = await myScheduled(ctx, args.id);
    const body = args.body === undefined ? row.body : checkText(args.body);
    if (args.sendAt === undefined || args.sendAt === row.sendAt) {
      await ctx.db.patch("scheduledMessages", row._id, { body });
      return;
    }
    const sendAt = checkSendAt(args.sendAt);
    if (row.jobId) await ctx.scheduler.cancel(row.jobId);
    const jobId = await ctx.scheduler.runAt(sendAt, internal.messages.deliverScheduled, { id: row._id });
    await ctx.db.patch("scheduledMessages", row._id, { body, sendAt, jobId });
  },
});

/** Invia subito un mio messaggio programmato, senza aspettare l'ora. */
export const sendScheduledNow = mutation({
  args: { id: v.id("scheduledMessages") },
  handler: async (ctx, args) => {
    const row = await myScheduled(ctx, args.id);
    await requireMember(ctx, row.conversationId, row.authorId);
    if (row.jobId) await ctx.scheduler.cancel(row.jobId);
    return await deliver(ctx, row);
  },
});

/** Annulla un mio messaggio programmato prima che parta. */
export const cancelScheduled = mutation({
  args: { id: v.id("scheduledMessages") },
  handler: async (ctx, args) => {
    const me = await requireProfile(ctx);
    const row = await ctx.db.get("scheduledMessages", args.id);
    if (!row) return; // già partito o annullato
    if (row.authorId !== me._id) throw fail("message_not_found");
    if (row.jobId) await ctx.scheduler.cancel(row.jobId);
    await ctx.db.delete("scheduledMessages", row._id);
  },
});

/** All'ora scelta: invia il messaggio programmato, se chi l'ha scritto è ancora nella chat. */
export const deliverScheduled = internalMutation({
  args: { id: v.id("scheduledMessages") },
  handler: async (ctx, args): Promise<null> => {
    const row = await ctx.db.get("scheduledMessages", args.id);
    if (row) await deliver(ctx, row);
    return null;
  },
});
