/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { beforeEach, describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import { emojiNamesIn, normalizeEmojiName, splitEmoji, suggestEmojiName } from "./emojiRules";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");
const errorCode = (e: unknown) => (e as { data?: { code?: string } }).data?.code;
const refused = (code: string) => (e: unknown) => errorCode(e) === code;
const page = { numItems: 20, cursor: null };

/** Alice e Bob in una chat diretta. */
async function setup() {
  const t = convexTest(schema, modules);
  const direct = await t.run(async (ctx) => {
    const profile = (name: string) => ctx.db.insert("profiles", { tokenIdentifier: `test|${name}`, name, email: `${name}@example.com`, avatarIndex: 0 });
    const alice = await profile("alice");
    const bob = await profile("bob");
    const now = Date.now();
    const direct = await ctx.db.insert("conversations", { kind: "direct", createdBy: alice, directKey: `${alice}_${bob}`, lastMessageAt: now });
    for (const profileId of [alice, bob]) await ctx.db.insert("members", { conversationId: direct, profileId, lastReadAt: now, lastMessageAt: now });
    return direct;
  });
  const store = (type = "image/gif", bytes = 10) => t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(bytes)], { type })));
  return { t, direct, store, alice: t.withIdentity({ tokenIdentifier: "test|alice" }), bob: t.withIdentity({ tokenIdentifier: "test|bob" }) };
}

beforeEach(() => {
  Object.assign(process.env, { R2_ACCOUNT_ID: "acct", R2_ACCESS_KEY_ID: "id", R2_SECRET_ACCESS_KEY: "secret", R2_BUCKET: "media" });
});

describe("regole dei nomi", () => {
  it("il nome è minuscolo, senza due punti, da 2 a 32 caratteri tra lettere, cifre e _", () => {
    expect(normalizeEmojiName(":Party_Parrot:")).toBe("party_parrot");
    expect(normalizeEmojiName("a")).toBeNull();
    expect(normalizeEmojiName("con spazio")).toBeNull();
    expect(normalizeEmojiName("x".repeat(33))).toBeNull();
    expect(suggestEmojiName("Pàrty Parrot!.gif")).toBe("party_parrot");
    expect(suggestEmojiName("😀.png")).toBe("emoji");
  });

  it("trova i comandi nel testo e lascia com'è chi non è un'emoji conosciuta", () => {
    expect(emojiNamesIn("ciao :Party: e :ok: :party:")).toEqual(["party", "ok"]);
    expect(splitEmoji("a :party: b :nope:", (n) => n === "party")).toEqual([
      { type: "text", text: "a " },
      { type: "emoji", name: "party", raw: ":party:" },
      { type: "text", text: " b :nope:" },
    ]);
  });
});

describe("il mio set", () => {
  it("aggiungo, rinomino e tolgo un'emoji", async () => {
    const { alice, store } = await setup();
    const id = await alice.mutation(api.customEmojis.create, { storageId: await store(), name: ":Party:" });
    expect(await alice.query(api.customEmojis.mine, {})).toMatchObject([{ id, name: "party" }]);

    await alice.mutation(api.customEmojis.rename, { emojiId: id, name: "festa" });
    expect((await alice.query(api.customEmojis.mine, {}))[0].name).toBe("festa");

    await alice.mutation(api.customEmojis.remove, { emojiId: id });
    expect(await alice.query(api.customEmojis.mine, {})).toEqual([]);
  });

  it("rifiuta nomi già usati, nomi non validi e file che non sono immagini", async () => {
    const { alice, store } = await setup();
    await alice.mutation(api.customEmojis.create, { storageId: await store(), name: "party" });
    await expect(alice.mutation(api.customEmojis.create, { storageId: await store(), name: "PARTY" })).rejects.toSatisfy(refused("emoji_name_taken"));
    await expect(alice.mutation(api.customEmojis.create, { storageId: await store(), name: "no way" })).rejects.toSatisfy(refused("invalid_emoji_name"));
    await expect(alice.mutation(api.customEmojis.create, { storageId: await store("video/mp4"), name: "video" })).rejects.toSatisfy(refused("invalid_image"));
  });

  it("un nome tolto dal set torna libero", async () => {
    const { alice, store } = await setup();
    const id = await alice.mutation(api.customEmojis.create, { storageId: await store(), name: "party" });
    await alice.mutation(api.customEmojis.remove, { emojiId: id });
    await alice.mutation(api.customEmojis.create, { storageId: await store(), name: "party" });
    expect(await alice.query(api.customEmojis.mine, {})).toHaveLength(1);
  });

  it("non posso rinominare o togliere le emoji di un altro", async () => {
    const { alice, bob, store } = await setup();
    const id = await alice.mutation(api.customEmojis.create, { storageId: await store(), name: "party" });
    await expect(bob.mutation(api.customEmojis.rename, { emojiId: id, name: "mia" })).rejects.toSatisfy(refused("emoji_not_found"));
    await expect(bob.mutation(api.customEmojis.remove, { emojiId: id })).rejects.toSatisfy(refused("emoji_not_found"));
  });
});

describe("emoji nei messaggi", () => {
  it("chi riceve vede l'emoji dell'autore anche se non ce l'ha, e la può copiare col nome che vuole", async () => {
    const { alice, bob, direct, store } = await setup();
    const id = await alice.mutation(api.customEmojis.create, { storageId: await store(), name: "party" });
    await alice.mutation(api.messages.send, { conversationId: direct, body: "evviva :party: :sconosciuta:" });

    const { page: messages } = await bob.query(api.messages.list, { conversationId: direct, paginationOpts: page });
    expect(messages[0].emojis).toMatchObject([{ id, name: "party" }]);
    expect(messages[0].emojis[0].url).toBeTruthy();

    const copyId = await bob.mutation(api.customEmojis.copy, { emojiId: id, name: "festa" });
    const bobs = await bob.query(api.customEmojis.mine, {});
    expect(bobs).toMatchObject([{ id: copyId, name: "festa", storageId: messages[0].emojis[0].storageId }]);
    await expect(bob.mutation(api.customEmojis.copy, { emojiId: id, name: "altra" })).rejects.toSatisfy(refused("emoji_already_owned"));
  });

  it("i messaggi già inviati restano uguali se l'autore rinomina o toglie l'emoji", async () => {
    const { alice, bob, direct, store } = await setup();
    const id = await alice.mutation(api.customEmojis.create, { storageId: await store(), name: "party" });
    await alice.mutation(api.messages.send, { conversationId: direct, body: ":party:" });
    await alice.mutation(api.customEmojis.rename, { emojiId: id, name: "festa" });
    await alice.mutation(api.customEmojis.remove, { emojiId: id });

    const { page: messages } = await bob.query(api.messages.list, { conversationId: direct, paginationOpts: page });
    expect(messages[0].emojis).toMatchObject([{ id, name: "party" }]);
    // Anche un'emoji tolta dal set si può ancora copiare da un messaggio.
    await bob.mutation(api.customEmojis.copy, { emojiId: id, name: "party" });
  });

  it("la modifica di un messaggio aggiorna le sue emoji", async () => {
    const { alice, direct, store } = await setup();
    await alice.mutation(api.customEmojis.create, { storageId: await store(), name: "party" });
    const messageId = await alice.mutation(api.messages.send, { conversationId: direct, body: "ciao" });
    await alice.mutation(api.messages.edit, { messageId, body: "ciao :party:" });
    const { page: messages } = await alice.query(api.messages.list, { conversationId: direct, paginationOpts: page });
    expect(messages[0].emojis.map((e) => e.name)).toEqual(["party"]);
  });

  it("si reagisce con un'emoji personalizzata, e gli altri possono aggiungersi alla stessa reazione", async () => {
    const { alice, bob, direct, store } = await setup();
    const id = await alice.mutation(api.customEmojis.create, { storageId: await store(), name: "party" });
    const messageId = await bob.mutation(api.messages.send, { conversationId: direct, body: "ho vinto" });
    await alice.mutation(api.reactions.toggle, { messageId, emoji: `custom:${id}` });
    await bob.mutation(api.reactions.toggle, { messageId, emoji: `custom:${id}` });

    const { page: messages } = await bob.query(api.messages.list, { conversationId: direct, paginationOpts: page });
    expect(messages[0].reactions).toMatchObject([{ emoji: `custom:${id}`, count: 2, mine: true, custom: { id, name: "party" } }]);
    await expect(alice.mutation(api.reactions.toggle, { messageId, emoji: "custom:nonesiste" })).rejects.toSatisfy(refused("invalid_emoji"));
  });
});
