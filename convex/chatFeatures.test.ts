/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import { MUTED_FOREVER } from "./conversations";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const errorCode = (e: unknown) => (e as { data?: { code?: string } }).data?.code;
const refused = (code: string) => (e: unknown) => errorCode(e) === code;
const MINUTE = 60_000;

/** Alice e Bob in una chat diretta; Carol in un'altra chat con Alice. */
async function setup() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const profile = (name: string) => ctx.db.insert("profiles", { tokenIdentifier: `test|${name}`, name, email: `${name}@example.com`, avatarIndex: 0 });
    const alice = await profile("alice");
    const bob = await profile("bob");
    const carol = await profile("carol");
    const then = Date.now() - MINUTE;
    const direct = await ctx.db.insert("conversations", { kind: "direct", createdBy: alice, directKey: `${alice}_${bob}`, lastMessageAt: then });
    const other = await ctx.db.insert("conversations", { kind: "direct", createdBy: alice, directKey: `${alice}_${carol}`, lastMessageAt: then });
    for (const [conversationId, profileId] of [
      [direct, alice],
      [direct, bob],
      [other, alice],
      [other, carol],
    ] as const) {
      await ctx.db.insert("members", { conversationId, profileId, lastReadAt: then, lastMessageAt: then });
    }
    return { direct, other };
  });
  return {
    t,
    ...ids,
    alice: t.withIdentity({ tokenIdentifier: "test|alice" }),
    bob: t.withIdentity({ tokenIdentifier: "test|bob" }),
    carol: t.withIdentity({ tokenIdentifier: "test|carol" }),
  };
}

const page = { numItems: 20, cursor: null };

beforeEach(() => {
  Object.assign(process.env, { R2_ACCOUNT_ID: "acct", R2_ACCESS_KEY_ID: "id", R2_SECRET_ACCESS_KEY: "secret", R2_BUCKET: "media" });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("risposte", () => {
  it("la risposta mostra chi ha scritto il messaggio citato e il suo inizio", async () => {
    const { alice, bob, direct } = await setup();
    const original = await alice.mutation(api.messages.send, { conversationId: direct, body: "Ci vediamo alle 8?" });
    await bob.mutation(api.messages.send, { conversationId: direct, body: "Sì!", replyTo: original });

    const { page: messages } = await alice.query(api.messages.list, { conversationId: direct, paginationOpts: page });
    expect(messages[0].replyTo).toMatchObject({ id: original, deleted: false, authorName: "alice", kind: "text", body: "Ci vediamo alle 8?" });
    expect(messages[1].replyTo).toBeNull();
  });

  it("se il messaggio citato viene eliminato la risposta lo dice", async () => {
    const { alice, bob, direct } = await setup();
    const original = await alice.mutation(api.messages.send, { conversationId: direct, body: "oops" });
    await bob.mutation(api.messages.send, { conversationId: direct, body: "cosa?", replyTo: original });
    await alice.mutation(api.messages.remove, { messageId: original });

    const { page: messages } = await bob.query(api.messages.list, { conversationId: direct, paginationOpts: page });
    expect(messages[0].replyTo).toMatchObject({ id: original, deleted: true });
  });

  it("non si risponde a un messaggio di un'altra chat", async () => {
    const { alice, direct, other } = await setup();
    const elsewhere = await alice.mutation(api.messages.send, { conversationId: other, body: "solo per Carol" });
    await expect(alice.mutation(api.messages.send, { conversationId: direct, body: "ciao", replyTo: elsewhere })).rejects.toSatisfy(refused("message_not_found"));
  });
});

describe("documenti allegati", () => {
  it("un PDF diventa un allegato di tipo file con il suo nome", async () => {
    const { alice, direct } = await setup();
    await alice.mutation(api.messages.sendAttachments, {
      conversationId: direct,
      body: "il contratto",
      files: [{ key: `${direct}/0b6f1c1e-1f8e-4f3a-9a52-3c1d2e4f5a6b.pdf`, mime: "application/pdf", size: 120_000, name: "Contratto.pdf" }],
    });
    const { page: messages } = await alice.query(api.messages.list, { conversationId: direct, paginationOpts: page });
    expect(messages[0].attachments).toMatchObject([{ type: "file", name: "Contratto.pdf", size: 120_000 }]);
    expect(decodeURIComponent(messages[0].attachments[0].url)).toContain("Contratto.pdf");
  });

  it("i documenti non compaiono nella griglia di foto e video", async () => {
    const { alice, direct } = await setup();
    await alice.mutation(api.messages.sendAttachments, {
      conversationId: direct,
      body: "",
      files: [{ key: `${direct}/0b6f1c1e-1f8e-4f3a-9a52-3c1d2e4f5a6b.zip`, mime: "application/zip", size: 1000, name: "foto.zip" }],
    });
    const { page: media } = await alice.query(api.library.media, { conversationId: direct, paginationOpts: page });
    expect(media[0].attachments).toEqual([]);
  });

  it("un eseguibile non si può allegare", async () => {
    const { alice, direct } = await setup();
    await expect(
      alice.mutation(api.messages.sendAttachments, {
        conversationId: direct,
        body: "",
        files: [{ key: `${direct}/0b6f1c1e-1f8e-4f3a-9a52-3c1d2e4f5a6b.exe`, mime: "application/x-msdownload", size: 1000, name: "virus.exe" }],
      }),
    ).rejects.toSatisfy(refused("media_type"));
  });
});

describe("chat silenziata", () => {
  it("si silenzia per un'ora o per sempre, e si riattiva", async () => {
    const { alice, direct } = await setup();
    const muted = async () => (await alice.query(api.conversations.list, {}))!.find((c) => c._id === direct)!.mutedUntil;

    expect(await muted()).toBeNull();
    const before = Date.now();
    await alice.mutation(api.conversations.setMute, { conversationId: direct, duration: "1h" });
    expect(await muted()).toBeGreaterThanOrEqual(before + 60 * MINUTE);
    await alice.mutation(api.conversations.setMute, { conversationId: direct, duration: "forever" });
    expect(await muted()).toBe(MUTED_FOREVER);
    await alice.mutation(api.conversations.setMute, { conversationId: direct, duration: "off" });
    expect(await muted()).toBeNull();
  });

  it("silenziare vale solo per chi lo fa, e solo nelle proprie chat", async () => {
    const { alice, bob, carol, direct } = await setup();
    await alice.mutation(api.conversations.setMute, { conversationId: direct, duration: "8h" });
    expect((await bob.query(api.conversations.list, {}))!.find((c) => c._id === direct)!.mutedUntil).toBeNull();
    await expect(carol.mutation(api.conversations.setMute, { conversationId: direct, duration: "8h" })).rejects.toSatisfy(refused("not_member"));
  });
});

describe("messaggi programmati", () => {
  it("parte da solo all'ora scelta e sparisce dalla lista dei programmati", async () => {
    vi.useFakeTimers();
    const { t, alice, bob, direct } = await setup();
    const original = await bob.mutation(api.messages.send, { conversationId: direct, body: "domani?" });
    await alice.mutation(api.messages.schedule, { conversationId: direct, body: "Buongiorno!", replyTo: original, sendAt: Date.now() + 10 * MINUTE });

    expect(await alice.query(api.messages.listScheduled, { conversationId: direct })).toMatchObject([{ body: "Buongiorno!" }]);
    expect(await bob.query(api.messages.listScheduled, { conversationId: direct })).toEqual([]);
    expect((await bob.query(api.messages.list, { conversationId: direct, paginationOpts: page })).page).toHaveLength(1);

    vi.advanceTimersByTime(10 * MINUTE);
    await t.finishInProgressScheduledFunctions();

    const { page: messages } = await bob.query(api.messages.list, { conversationId: direct, paginationOpts: page });
    expect(messages[0]).toMatchObject({ body: "Buongiorno!", authorName: "alice", replyTo: { id: original } });
    expect(await alice.query(api.messages.listScheduled, { conversationId: direct })).toEqual([]);
  });

  it("annullato prima dell'ora non parte", async () => {
    vi.useFakeTimers();
    const { t, alice, bob, direct } = await setup();
    const id = await alice.mutation(api.messages.schedule, { conversationId: direct, body: "ops", sendAt: Date.now() + 5 * MINUTE });
    await expect(bob.mutation(api.messages.cancelScheduled, { id })).rejects.toSatisfy(refused("message_not_found"));
    await alice.mutation(api.messages.cancelScheduled, { id });

    vi.advanceTimersByTime(5 * MINUTE);
    await t.finishInProgressScheduledFunctions();
    expect((await bob.query(api.messages.list, { conversationId: direct, paginationOpts: page })).page).toEqual([]);
  });

  it("si cambiano testo e ora: parte all'ora nuova con il testo nuovo, non a quella vecchia", async () => {
    vi.useFakeTimers();
    const { t, alice, bob, direct } = await setup();
    const id = await alice.mutation(api.messages.schedule, { conversationId: direct, body: "prima", sendAt: Date.now() + 5 * MINUTE });
    await alice.mutation(api.messages.updateScheduled, { id, body: "dopo", sendAt: Date.now() + 30 * MINUTE });
    await expect(bob.mutation(api.messages.updateScheduled, { id, body: "di Bob" })).rejects.toSatisfy(refused("message_not_found"));
    await expect(alice.mutation(api.messages.updateScheduled, { id, sendAt: Date.now() })).rejects.toSatisfy(refused("invalid_schedule_time"));

    vi.advanceTimersByTime(5 * MINUTE);
    await t.finishInProgressScheduledFunctions();
    expect((await bob.query(api.messages.list, { conversationId: direct, paginationOpts: page })).page).toEqual([]);
    expect(await alice.query(api.messages.listScheduled, { conversationId: direct })).toMatchObject([{ body: "dopo" }]);

    vi.advanceTimersByTime(25 * MINUTE);
    await t.finishInProgressScheduledFunctions();
    const { page: messages } = await bob.query(api.messages.list, { conversationId: direct, paginationOpts: page });
    expect(messages.map((m) => m.body)).toEqual(["dopo"]);
  });

  it("si manda subito, una volta sola", async () => {
    vi.useFakeTimers();
    const { t, alice, bob, direct } = await setup();
    const id = await alice.mutation(api.messages.schedule, { conversationId: direct, body: "adesso!", sendAt: Date.now() + 60 * MINUTE });
    await expect(bob.mutation(api.messages.sendScheduledNow, { id })).rejects.toSatisfy(refused("message_not_found"));
    await alice.mutation(api.messages.sendScheduledNow, { id });
    expect(await alice.query(api.messages.listScheduled, { conversationId: direct })).toEqual([]);

    vi.advanceTimersByTime(60 * MINUTE);
    await t.finishInProgressScheduledFunctions();
    const { page: messages } = await bob.query(api.messages.list, { conversationId: direct, paginationOpts: page });
    expect(messages.map((m) => m.body)).toEqual(["adesso!"]);
  });

  it("l'ora deve essere tra un minuto e un anno da adesso", async () => {
    const { alice, direct } = await setup();
    await expect(alice.mutation(api.messages.schedule, { conversationId: direct, body: "ora", sendAt: Date.now() })).rejects.toSatisfy(refused("invalid_schedule_time"));
    await expect(
      alice.mutation(api.messages.schedule, { conversationId: direct, body: "tardi", sendAt: Date.now() + 400 * 24 * 60 * MINUTE }),
    ).rejects.toSatisfy(refused("invalid_schedule_time"));
  });

  it("solo un membro della chat può programmarci un messaggio", async () => {
    const { carol, direct } = await setup();
    await expect(carol.mutation(api.messages.schedule, { conversationId: direct, body: "ciao", sendAt: Date.now() + 5 * MINUTE })).rejects.toSatisfy(refused("not_member"));
  });
});
