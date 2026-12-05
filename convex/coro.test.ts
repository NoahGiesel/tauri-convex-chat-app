/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { CORO_COUNTDOWN_MS, CORO_GRACE_MS, CORO_REVEAL_MS, CORO_ROUNDS } from "./coroRules";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const PROMPTS = ["Un frutto", "Una città europea", "Un animale marino", "Uno sport con la palla", "Un film di Natale"];
/** Il giudice finto: rarità delle risposte che conosce; le altre non valgono. */
const RARITY: Record<string, number> = { mela: 4, carambola: 91, banana: 8, lisbona: 55, roma: 12 };

/** Alice e Bob con una chat diretta; Carol con loro in un gruppo. */
async function twoFriends() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const profile = (name: string) =>
      ctx.db.insert("profiles", { tokenIdentifier: `test|${name}`, name, email: `${name}@example.com`, avatarIndex: 0 });
    const alice = await profile("alice");
    const bob = await profile("bob");
    const carol = await profile("carol");
    const now = Date.now();
    const direct = await ctx.db.insert("conversations", { kind: "direct", createdBy: alice, directKey: `${alice}_${bob}`, lastMessageAt: now });
    const group = await ctx.db.insert("conversations", { kind: "group", name: "Weekend", createdBy: alice, lastMessageAt: now });
    for (const [conversationId, profileId] of [
      [direct, alice],
      [direct, bob],
      [group, alice],
      [group, bob],
      [group, carol],
    ] as const) {
      await ctx.db.insert("members", { conversationId, profileId, lastReadAt: now, lastMessageAt: now });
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
const reply = (content: unknown) => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }), { status: 200 });

/** Il modello finto. Conta le risposte che gli si chiede di giudicare; `judgeDown` lo fa tacere sui giudizi. */
function fakeAi(options: { promptsDown?: boolean; judgeDown?: boolean } = {}) {
  const judged: string[][] = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as { messages: { role: string; content: string }[] };
    const user = body.messages[1].content;
    if (!user.startsWith("Richiesta:")) return options.promptsDown ? new Response("down", { status: 500 }) : reply({ prompts: PROMPTS });
    if (options.judgeDown) return new Response("down", { status: 500 });
    const answers = user
      .split("\n")
      .filter((line) => /^\d+\. /.test(line))
      .map((line) => line.replace(/^\d+\. /, ""));
    judged.push(answers);
    return reply({
      verdicts: answers.map((a) => {
        const rarity = RARITY[a.toLowerCase()];
        return rarity === undefined ? { valid: false, rarity: 0, note: "Non c'entra" } : { valid: true, rarity };
      }),
    });
  });
  return { judged };
}

/** Fa passare il tempo e lascia girare quello che era in programma (anche le azioni del modello). */
async function tick(f: Friends, ms: number) {
  vi.advanceTimersByTime(ms);
  await f.t.finishInProgressScheduledFunctions();
}

/** Alice sfida Bob, Bob accetta e l'AI scrive le richieste: la prima è aperta. */
async function playing(f: Friends) {
  const coroId = await f.alice.mutation(api.coro.start, { conversationId: f.direct });
  await f.bob.mutation(api.coro.respond, { coroId, action: "accept" });
  await tick(f, 1);
  return coroId;
}

/** Fine del tempo del round in corso, poi il giudizio. */
async function closeAndJudge(f: Friends) {
  await tick(f, CORO_COUNTDOWN_MS + CORO_GRACE_MS + 100);
  await tick(f, 1);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("OPENROUTER_API_KEY", "test-key");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("sfida", () => {
  it("parte in una chat diretta, con un messaggio che la mostra", async () => {
    const f = await twoFriends();
    const coroId = await f.alice.mutation(api.coro.start, { conversationId: f.direct });
    const message = await f.t.run((ctx) => ctx.db.query("messages").first());
    expect(message).toMatchObject({ kind: "game", body: "coro", coroId });
    expect(await f.bob.query(api.coro.get, { coroId })).toMatchObject({ status: "invite", mySide: "b", nameA: "alice" });
  });

  it("non si gioca nei gruppi", async () => {
    const f = await twoFriends();
    await expect(f.alice.mutation(api.coro.start, { conversationId: f.group })).rejects.toSatisfy((e) => errorCode(e) === "game_direct_only");
  });

  it("occupa la chat: niente altri giochi in diretta finché è aperta, e viceversa", async () => {
    const f = await twoFriends();
    const coroId = await f.alice.mutation(api.coro.start, { conversationId: f.direct });
    const busy = (e: unknown) => errorCode(e) === "game_in_progress";
    await expect(f.bob.mutation(api.coro.start, { conversationId: f.direct })).rejects.toSatisfy(busy);
    await expect(f.bob.mutation(api.quizzes.start, { conversationId: f.direct, size: 3, language: "it" })).rejects.toSatisfy(busy);
    await expect(f.bob.mutation(api.games.start, { conversationId: f.direct })).rejects.toSatisfy(busy);

    await f.alice.mutation(api.coro.respond, { coroId, action: "cancel" });
    await f.bob.mutation(api.games.start, { conversationId: f.direct });
    await expect(f.alice.mutation(api.coro.start, { conversationId: f.direct })).rejects.toSatisfy(busy);
  });

  it("solo lo sfidato accetta o rifiuta, solo chi ha sfidato la ritira", async () => {
    const f = await twoFriends();
    const coroId = await f.alice.mutation(api.coro.start, { conversationId: f.direct });
    await expect(f.alice.mutation(api.coro.respond, { coroId, action: "accept" })).rejects.toSatisfy((e) => errorCode(e) === "not_member");
    await expect(f.bob.mutation(api.coro.respond, { coroId, action: "cancel" })).rejects.toSatisfy((e) => errorCode(e) === "not_member");
    await f.bob.mutation(api.coro.respond, { coroId, action: "decline" });
    expect((await f.alice.query(api.coro.get, { coroId }))?.status).toBe("declined");
  });

  it("se l'AI non scrive le richieste, la partita fallisce", async () => {
    const f = await twoFriends();
    fakeAi({ promptsDown: true });
    const coroId = await playing(f);
    expect((await f.alice.query(api.coro.get, { coroId }))?.status).toBe("failed");
  });
});

describe("partita", () => {
  it("la risposta dell'altro resta segreta finché il round non è giudicato, poi la rarità diventa punti", async () => {
    const f = await twoFriends();
    fakeAi();
    const coroId = await playing(f);
    expect(await f.alice.query(api.coro.get, { coroId })).toMatchObject({ status: "playing", current: "Un frutto", roundNo: 1 });

    await f.alice.mutation(api.coro.answer, { coroId, text: "  Carambola " });
    await f.bob.mutation(api.coro.answer, { coroId, text: "mela" });
    const forAlice = await f.alice.query(api.coro.get, { coroId });
    expect(forAlice).toMatchObject({ myAnswer: "Carambola", opponentAnswered: true });
    expect(JSON.stringify(forAlice)).not.toContain("mela");

    await closeAndJudge(f);
    const after = await f.alice.query(api.coro.get, { coroId });
    expect(after).toMatchObject({ scoreA: 91, scoreB: 4, current: null, judging: false });
    expect(after?.rounds[0]).toMatchObject({ prompt: "Un frutto", a: { answer: "Carambola", valid: true, points: 91 }, b: { answer: "mela", points: 4 } });
  });

  it("si può cambiare la risposta finché c'è tempo, non dopo", async () => {
    const f = await twoFriends();
    fakeAi();
    const coroId = await playing(f);
    await f.alice.mutation(api.coro.answer, { coroId, text: "mela" });
    await f.alice.mutation(api.coro.answer, { coroId, text: "banana" });
    await tick(f, CORO_COUNTDOWN_MS + CORO_GRACE_MS + 1);
    await expect(f.alice.mutation(api.coro.answer, { coroId, text: "carambola" })).rejects.toSatisfy((e) => errorCode(e) === "game_closed");
    await tick(f, 200);
    await tick(f, 1);
    expect((await f.alice.query(api.coro.get, { coroId }))?.rounds[0].a).toMatchObject({ answer: "banana", points: 8 });
  });

  it("la stessa risposta si giudica una volta e vale uguale per tutti e due", async () => {
    const f = await twoFriends();
    const ai = fakeAi();
    const coroId = await playing(f);
    await f.alice.mutation(api.coro.answer, { coroId, text: "Lisbona" });
    await f.bob.mutation(api.coro.answer, { coroId, text: "lisbona!" });
    await closeAndJudge(f);
    expect(ai.judged).toEqual([["Lisbona"]]);
    expect(await f.bob.query(api.coro.get, { coroId })).toMatchObject({ scoreA: 55, scoreB: 55 });
  });

  it("una risposta che non c'entra o nessuna risposta non valgono niente", async () => {
    const f = await twoFriends();
    const ai = fakeAi();
    const coroId = await playing(f);
    await f.alice.mutation(api.coro.answer, { coroId, text: "sedia" });
    await closeAndJudge(f);
    expect(ai.judged).toEqual([["sedia"]]);
    const round = (await f.alice.query(api.coro.get, { coroId }))?.rounds[0];
    expect(round?.a).toMatchObject({ answer: "sedia", valid: false, points: 0, note: "Non c'entra" });
    expect(round?.b).toMatchObject({ answer: "", valid: false, points: 0 });
  });

  it("se il giudice non risponde, il round è nullo e la partita va avanti", async () => {
    const f = await twoFriends();
    fakeAi({ judgeDown: true });
    const coroId = await playing(f);
    await f.alice.mutation(api.coro.answer, { coroId, text: "mela" });
    await closeAndJudge(f);
    const game = await f.alice.query(api.coro.get, { coroId });
    expect(game).toMatchObject({ status: "playing", scoreA: 0, scoreB: 0 });
    expect(game?.rounds[0]).toMatchObject({ voided: true, a: { answer: "mela", points: 0 } });
    await tick(f, CORO_REVEAL_MS);
    expect(await f.alice.query(api.coro.get, { coroId })).toMatchObject({ current: "Una città europea", roundNo: 2 });
  });

  it("dopo l'ultima richiesta vince chi ha più punti, e la partita entra nello storico", async () => {
    const f = await twoFriends();
    fakeAi();
    const coroId = await playing(f);
    for (let round = 0; round < CORO_ROUNDS; round++) {
      await f.alice.mutation(api.coro.answer, { coroId, text: "roma" });
      await f.bob.mutation(api.coro.answer, { coroId, text: "lisbona" });
      await closeAndJudge(f);
      if (round < CORO_ROUNDS - 1) await tick(f, CORO_REVEAL_MS);
    }
    expect(await f.alice.query(api.coro.get, { coroId })).toMatchObject({ status: "done", scoreA: 60, scoreB: 275, winnerSide: "b" });

    const history = await f.alice.query(api.coro.history, { conversationId: f.direct });
    expect(history).toMatchObject({ total: 1, draws: 0, recent: [{ scoreA: 60, scoreB: 275, winnerSide: "b" }] });
    const bob = history?.players.find((p) => p.name === "bob");
    expect(bob).toMatchObject({ wins: 1, best: 275 });
  });

  it("chi non è della chat non vede la partita", async () => {
    const f = await twoFriends();
    const coroId = await f.alice.mutation(api.coro.start, { conversationId: f.direct });
    expect(await f.carol.query(api.coro.get, { coroId: coroId as Id<"coroGames"> })).toBeNull();
  });
});
