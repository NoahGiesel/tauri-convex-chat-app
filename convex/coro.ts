import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalAction, internalMutation, internalQuery, mutation, query, type MutationCtx } from "./_generated/server";
import { CORO_COUNTDOWN_MS, CORO_GRACE_MS, CORO_REVEAL_MS, CORO_ROUNDS, cleanAnswer, parsePrompts, parseVerdicts, sameAnswer, verdictOf, type Verdict } from "./coroRules";
import { assertNoLiveGame } from "./liveGames";
import { fail, getProfile, requireMember, requireProfile } from "./model";
import { aiModel } from "./summaryPrompt";

const HISTORY_LIMIT = 50;
const STATS_LIMIT = 500;

/** Dopo la fine del tempo, il round si chiude e l'AI giudica le risposte. */
async function scheduleClose(ctx: MutationCtx, coroId: Id<"coroGames">, round: number, endsAt: number) {
  await ctx.scheduler.runAt(endsAt + CORO_GRACE_MS + 100, internal.coro.closeRound, { coroId, round });
}

/** `/coro`: sfida l'altra persona di una chat diretta a "Fuori dal coro". */
export const start = mutation({
  args: { conversationId: v.id("conversations") },
  handler: async (ctx, args) => {
    const me = await requireProfile(ctx);
    await requireMember(ctx, args.conversationId, me._id);
    const conversation = await ctx.db.get("conversations", args.conversationId);
    if (!conversation || conversation.kind !== "direct") throw fail("game_direct_only");

    const members = await ctx.db
      .query("members")
      .withIndex("by_conversation", (q) => q.eq("conversationId", args.conversationId))
      .take(5);
    const peer = members.find((m) => m.profileId !== me._id);
    if (!peer) throw fail("game_direct_only");
    await assertNoLiveGame(ctx, args.conversationId);

    const now = Date.now();
    const coroId = await ctx.db.insert("coroGames", {
      conversationId: args.conversationId,
      playerA: me._id,
      playerB: peer.profileId,
      status: "invite",
      prompts: [],
      rounds: [],
      scoreA: 0,
      scoreB: 0,
    });
    await ctx.db.insert("messages", { conversationId: args.conversationId, authorId: me._id, kind: "game", body: "coro", coroId });
    await ctx.db.patch("conversations", args.conversationId, { lastMessageAt: now });
    for (const m of members) {
      await ctx.db.patch("members", m._id, m.profileId === me._id ? { lastMessageAt: now, lastReadAt: now } : { lastMessageAt: now });
    }
    return coroId;
  },
});

/** Lo sfidato accetta o rifiuta; chi ha sfidato può ritirare la sfida finché non è accettata. */
export const respond = mutation({
  args: { coroId: v.id("coroGames"), action: v.union(v.literal("accept"), v.literal("decline"), v.literal("cancel")) },
  handler: async (ctx, args) => {
    const me = await requireProfile(ctx);
    const game = await ctx.db.get("coroGames", args.coroId);
    if (!game) throw fail("game_closed");
    await requireMember(ctx, game.conversationId, me._id);
    if (game.status !== "invite") throw fail("game_closed");

    if (args.action === "cancel") {
      if (game.playerA !== me._id) throw fail("not_member");
      await ctx.db.patch("coroGames", game._id, { status: "cancelled", finishedAt: Date.now() });
      return;
    }
    if (game.playerB !== me._id) throw fail("not_member");
    if (args.action === "decline") {
      await ctx.db.patch("coroGames", game._id, { status: "declined", finishedAt: Date.now() });
      return;
    }
    await ctx.db.patch("coroGames", game._id, { status: "generating" });
    await ctx.scheduler.runAfter(0, internal.coro.generate, { coroId: game._id });
  },
});

// ---------- l'AI: richieste e giudizi ----------

/** Una richiesta a OpenRouter che deve rispondere con un oggetto JSON; il testo della risposta, o null se non arriva. */
async function askJson(system: string, user: string, maxTokens: number, temperature: number): Promise<string | null> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) return null;
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "X-Title": "Friends Chat" },
    body: JSON.stringify({
      model: aiModel(),
      max_tokens: maxTokens,
      temperature,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
    signal: AbortSignal.timeout(30_000),
  }).catch(() => null);
  if (!res || !res.ok) {
    console.error("OpenRouter coro", res?.status, await res?.text().catch(() => ""));
    return null;
  }
  const data = (await res.json().catch(() => null)) as { choices?: { message?: { content?: string } }[] } | null;
  return data?.choices?.[0]?.message?.content ?? null;
}

const PROMPTS_SYSTEM = `You write the prompts for "Fuori dal coro", an Italian two-player party game.
Each prompt asks for ONE thing of a category with many valid answers, some obvious and some rare, e.g. "Un frutto", "Una città europea", "Un animale che vive in mare", "Un film di Natale", "Uno sport con la palla", "Una parola che inizia con Z".
Return ONLY a JSON object: {"prompts":["...","...","...","...","..."]}
Rules:
- Exactly ${CORO_ROUNDS} prompts, all different, from varied fields (food, geography, nature, cinema, music, sport, objects, words, history…).
- Each prompt is short (max 60 characters), written in Italian, starts with "Un", "Una", "Uno" or "Un'" and has at least 20 valid answers that an Italian adult could know.
- Keep it friendly and safe for everyone.
- No explanations, no markdown, no text outside the JSON.`;

const JUDGE_SYSTEM = `You are the judge of "Fuori dal coro", an Italian party game: each player answers an open prompt, and rarer valid answers score more.
For each answer in the list, in the same order, return {"valid":true|false,"rarity":1-100,"note":"..."}.
Return ONLY a JSON object: {"verdicts":[...]}
Rules:
- "valid": the answer really fits the prompt. Be lenient with typos, missing accents, singular/plural and Italian or English names of the same thing. An answer that does not fit, is made up, or is not a real answer is invalid.
- "rarity": imagine 100 Italian adults answering the same prompt. Give 1 to the answer almost all of them would give, around 50 to an answer a few of them would give, and 90-100 to a valid answer almost none of them would think of. For an invalid answer use 0.
- "note": max 12 words in Italian, friendly: why it is invalid, or a short comment on how common or rare it is.
- No explanations, no markdown, no text outside the JSON.`;

export const forGeneration = internalQuery({
  args: { coroId: v.id("coroGames") },
  handler: async (ctx, args) => {
    const game = await ctx.db.get("coroGames", args.coroId);
    return game?.status === "generating";
  },
});

export const setPrompts = internalMutation({
  args: { coroId: v.id("coroGames"), prompts: v.array(v.string()) },
  handler: async (ctx, args) => {
    const game = await ctx.db.get("coroGames", args.coroId);
    if (!game || game.status !== "generating") return;
    const endsAt = Date.now() + CORO_COUNTDOWN_MS;
    await ctx.db.patch("coroGames", game._id, { prompts: args.prompts, status: "playing", endsAt });
    await scheduleClose(ctx, game._id, 0, endsAt);
  },
});

export const markFailed = internalMutation({
  args: { coroId: v.id("coroGames") },
  handler: async (ctx, args) => {
    const game = await ctx.db.get("coroGames", args.coroId);
    if (game && game.status === "generating") await ctx.db.patch("coroGames", game._id, { status: "failed", finishedAt: Date.now() });
  },
});

/** Chiede al modello le richieste della partita e la fa partire. */
export const generate = internalAction({
  args: { coroId: v.id("coroGames") },
  handler: async (ctx, args) => {
    if (!(await ctx.runQuery(internal.coro.forGeneration, { coroId: args.coroId }))) return;
    let prompts: string[] | null = null;
    for (let attempt = 0; attempt < 2 && !prompts; attempt++) {
      const raw = await askJson(PROMPTS_SYSTEM, `Scrivi ${CORO_ROUNDS} richieste nuove e varie.`, 600, 1);
      prompts = raw ? parsePrompts(raw) : null;
    }
    if (!prompts) {
      await ctx.runMutation(internal.coro.markFailed, { coroId: args.coroId });
      return;
    }
    await ctx.runMutation(internal.coro.setPrompts, { coroId: args.coroId, prompts });
  },
});

/** Tempo finito: le risposte del round non si cambiano più e passano al giudice. */
export const closeRound = internalMutation({
  args: { coroId: v.id("coroGames"), round: v.number() },
  handler: async (ctx, args) => {
    const game = await ctx.db.get("coroGames", args.coroId);
    if (!game || game.status !== "playing" || game.rounds.length !== args.round || game.endsAt === undefined) return; // già chiuso
    await ctx.db.patch("coroGames", game._id, { endsAt: undefined, judging: true });
    await ctx.scheduler.runAfter(0, internal.coro.judge, { coroId: game._id, round: args.round });
  },
});

export const forJudging = internalQuery({
  args: { coroId: v.id("coroGames"), round: v.number() },
  handler: async (ctx, args) => {
    const game = await ctx.db.get("coroGames", args.coroId);
    if (!game || game.status !== "playing" || !game.judging || game.rounds.length !== args.round) return null;
    return { prompt: game.prompts[args.round], a: game.answerA ?? "", b: game.answerB ?? "" };
  },
});

/** Il giudice: valuta le risposte del round (la stessa risposta data da tutti e due vale uguale). */
export const judge = internalAction({
  args: { coroId: v.id("coroGames"), round: v.number() },
  handler: async (ctx, args) => {
    const input = await ctx.runQuery(internal.coro.forJudging, args);
    if (!input) return;
    const same = sameAnswer(input.a, input.b);
    // Solo le risposte da giudicare: niente per quelle vuote, una sola se sono uguali.
    const toJudge = [input.a, ...(same ? [] : [input.b])].filter((answer) => answer !== "");

    let judged: ReturnType<typeof parseVerdicts> = [];
    if (toJudge.length > 0) {
      judged = null;
      const user = `Richiesta: ${input.prompt}\nRisposte (${toJudge.length}):\n${toJudge.map((answer, i) => `${i + 1}. ${answer}`).join("\n")}`;
      for (let attempt = 0; attempt < 2 && !judged; attempt++) {
        const raw = await askJson(JUDGE_SYSTEM, user, 400, 0.2);
        judged = raw ? parseVerdicts(raw, toJudge.length) : null;
      }
    }
    if (!judged) {
      await ctx.runMutation(internal.coro.applyVerdicts, { ...args, verdicts: null });
      return;
    }
    const list = judged;
    const of = (answer: string) => {
      const i = answer === "" ? -1 : toJudge.findIndex((x) => x === answer || sameAnswer(x, answer));
      return verdictOf(answer, i >= 0 ? list[i] : null);
    };
    await ctx.runMutation(internal.coro.applyVerdicts, { ...args, verdicts: { a: of(input.a), b: of(input.b) } });
  },
});

const verdict = v.object({ answer: v.string(), valid: v.boolean(), points: v.number(), note: v.optional(v.string()) });

/** Segna il round giudicato, aggiorna il punteggio e passa alla richiesta dopo (o chiude la partita). `verdicts: null` = round nullo. */
export const applyVerdicts = internalMutation({
  args: { coroId: v.id("coroGames"), round: v.number(), verdicts: v.union(v.object({ a: verdict, b: verdict }), v.null()) },
  handler: async (ctx, args) => {
    const game = await ctx.db.get("coroGames", args.coroId);
    if (!game || game.status !== "playing" || !game.judging || game.rounds.length !== args.round) return;
    const voidOf = (answer: string | undefined): Verdict => ({ answer: answer ?? "", valid: false, points: 0 });
    const played = args.verdicts ? { ...args.verdicts } : { a: voidOf(game.answerA), b: voidOf(game.answerB), voided: true };
    const rounds = [...game.rounds, played];
    const scoreA = game.scoreA + played.a.points;
    const scoreB = game.scoreB + played.b.points;
    const base = { rounds, scoreA, scoreB, answerA: undefined, answerB: undefined, judging: undefined };

    if (rounds.length >= game.prompts.length) {
      await ctx.db.patch("coroGames", game._id, {
        ...base,
        status: "done",
        winnerId: scoreA === scoreB ? undefined : scoreA > scoreB ? game.playerA : game.playerB,
        finishedAt: Date.now(),
      });
      return;
    }
    const nextRoundAt = Date.now() + CORO_REVEAL_MS;
    await ctx.db.patch("coroGames", game._id, { ...base, nextRoundAt });
    await ctx.scheduler.runAt(nextRoundAt, internal.coro.beginRound, { coroId: game._id, round: rounds.length });
  },
});

/** Fa partire il tempo della richiesta successiva. */
export const beginRound = internalMutation({
  args: { coroId: v.id("coroGames"), round: v.number() },
  handler: async (ctx, args) => {
    const game = await ctx.db.get("coroGames", args.coroId);
    if (!game || game.status !== "playing" || game.rounds.length !== args.round || game.judging) return;
    const endsAt = Date.now() + CORO_COUNTDOWN_MS;
    await ctx.db.patch("coroGames", game._id, { endsAt, nextRoundAt: undefined });
    await scheduleClose(ctx, game._id, args.round, endsAt);
  },
});

// ---------- il gioco ----------

/** Scrive (o cambia) la risposta del round in corso, finché c'è tempo. Una risposta vuota la toglie. */
export const answer = mutation({
  args: { coroId: v.id("coroGames"), text: v.string() },
  handler: async (ctx, args) => {
    const me = await requireProfile(ctx);
    const game = await ctx.db.get("coroGames", args.coroId);
    if (!game) throw fail("game_closed");
    const side = game.playerA === me._id ? "a" : game.playerB === me._id ? "b" : null;
    if (!side) throw fail("not_member");
    if (game.status !== "playing" || game.endsAt === undefined || Date.now() > game.endsAt + CORO_GRACE_MS) throw fail("game_closed");
    const text = cleanAnswer(args.text) || undefined;
    await ctx.db.patch("coroGames", game._id, side === "a" ? { answerA: text } : { answerB: text });
  },
});

/** Stato della partita per chi la guarda. La risposta dell'avversario resta nascosta finché il round non è giudicato. */
export const get = query({
  args: { coroId: v.id("coroGames") },
  handler: async (ctx, args) => {
    const me = await getProfile(ctx);
    if (!me) return null;
    const game = await ctx.db.get("coroGames", args.coroId);
    if (!game) return null;
    const member = await ctx.db
      .query("members")
      .withIndex("by_conversation_and_profile", (q) => q.eq("conversationId", game.conversationId).eq("profileId", me._id))
      .unique();
    if (!member) return null;

    const [a, b] = await Promise.all([ctx.db.get("profiles", game.playerA), ctx.db.get("profiles", game.playerB)]);
    const mySide = game.playerA === me._id ? "a" : game.playerB === me._id ? "b" : null;
    const inRound = game.status === "playing" && (game.endsAt !== undefined || game.judging === true);
    return {
      _id: game._id,
      conversationId: game.conversationId,
      status: game.status,
      mySide,
      nameA: a?.name ?? "?",
      nameB: b?.name ?? "?",
      scoreA: game.scoreA,
      scoreB: game.scoreB,
      total: CORO_ROUNDS,
      roundNo: game.rounds.length + 1,
      current: inRound ? (game.prompts[game.rounds.length] ?? null) : null,
      judging: game.judging === true,
      rounds: game.rounds.map((r, i) => ({ prompt: game.prompts[i] ?? "", a: r.a, b: r.b, voided: r.voided === true })),
      endsAt: game.endsAt ?? null,
      nextRoundAt: game.nextRoundAt ?? null,
      myAnswer: mySide === "a" ? (game.answerA ?? null) : mySide === "b" ? (game.answerB ?? null) : null,
      opponentAnswered: mySide === "a" ? game.answerB !== undefined : mySide === "b" ? game.answerA !== undefined : false,
      winnerSide: game.winnerId ? (game.winnerId === game.playerA ? ("a" as const) : ("b" as const)) : null,
      serverNow: Date.now(),
    };
  },
});

/** Partite finite di una chat e statistiche (per la scheda "Giochi" di Media). */
export const history = query({
  args: { conversationId: v.id("conversations") },
  handler: async (ctx, args) => {
    const me = await getProfile(ctx);
    if (!me) return null;
    const member = await ctx.db
      .query("members")
      .withIndex("by_conversation_and_profile", (q) => q.eq("conversationId", args.conversationId).eq("profileId", me._id))
      .unique();
    if (!member) return null;

    const games = await ctx.db
      .query("coroGames")
      .withIndex("by_conversation", (q) => q.eq("conversationId", args.conversationId))
      .order("desc")
      .take(STATS_LIMIT);
    const done = games.filter((g) => g.status === "done");

    const names = new Map<Id<"profiles">, string>();
    const nameOf = async (id: Id<"profiles">) => {
      if (!names.has(id)) names.set(id, (await ctx.db.get("profiles", id))?.name ?? "?");
      return names.get(id)!;
    };
    const players = new Map<Id<"profiles">, { profileId: Id<"profiles">; name: string; wins: number; best: number }>();
    const entry = async (id: Id<"profiles">) => {
      if (!players.has(id)) players.set(id, { profileId: id, name: await nameOf(id), wins: 0, best: 0 });
      return players.get(id)!;
    };
    let draws = 0;
    for (const g of done) {
      const pa = await entry(g.playerA);
      const pb = await entry(g.playerB);
      pa.best = Math.max(pa.best, g.scoreA);
      pb.best = Math.max(pb.best, g.scoreB);
      if (g.winnerId) (await entry(g.winnerId)).wins += 1;
      else draws += 1;
    }

    const recent = await Promise.all(
      done.slice(0, HISTORY_LIMIT).map(async (g) => ({
        _id: g._id,
        finishedAt: g.finishedAt ?? g._creationTime,
        nameA: await nameOf(g.playerA),
        nameB: await nameOf(g.playerB),
        scoreA: g.scoreA,
        scoreB: g.scoreB,
        winnerSide: g.winnerId ? (g.winnerId === g.playerA ? ("a" as const) : ("b" as const)) : null,
      })),
    );
    return { total: done.length, draws, players: [...players.values()], recent };
  },
});
