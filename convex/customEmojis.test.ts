/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { beforeEach, describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import { cleanLook, cropAspect, cropPlacement, defaultLook, emojiNamesIn, fitBox, moveCrop, normalizeEmojiName, resizeCrop, splitEmoji, squareCrop, suggestEmojiName, type EmojiLook } from "./emojiRules";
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

describe("aspetto: ritaglio, angoli, dimensione", () => {
  const close = (crop: EmojiLook["crop"], expected: EmojiLook["crop"]) => {
    for (const k of ["x", "y", "w", "h"] as const) expect(crop[k]).toBeCloseTo(expected[k], 6);
  };

  it("riporta l'aspetto nei limiti e rifiuta i valori senza senso", () => {
    expect(cleanLook({ crop: { x: 0.9, y: -1, w: 0.5, h: 2 }, aspect: 1, radius: 3, scale: 9 })).toEqual({
      crop: { x: 0.5, y: 0, w: 0.5, h: 1 },
      aspect: 1,
      radius: 0.5,
      scale: 2,
    });
    expect(cleanLook({ ...defaultLook(1), scale: 0.1 })?.scale).toBe(0.5);
    expect(cleanLook({ ...defaultLook(1), aspect: 0 })).toBeNull();
    expect(cleanLook({ ...defaultLook(1), radius: Number.NaN })).toBeNull();
  });

  it("adatta il riquadro alle proporzioni e sposta l'immagine per mostrare solo il ritaglio", () => {
    expect(fitBox(2, 4, 1.4)).toEqual({ w: 2.8, h: 1.4 });
    expect(fitBox(5, 4, 1.4)).toEqual({ w: 4, h: 0.8 });
    expect(fitBox(0.5, 18, 18)).toEqual({ w: 9, h: 18 });
    expect(cropPlacement({ x: 0.25, y: 0.5, w: 0.5, h: 0.25 })).toEqual({ width: 200, height: 400, left: -50, top: -200 });
  });

  it("sposta il ritaglio senza farlo uscire dall'immagine", () => {
    expect(moveCrop({ x: 0.5, y: 0.5, w: 0.4, h: 0.4 }, 0.5, -0.9)).toEqual({ x: 0.6, y: 0, w: 0.4, h: 0.4 });
  });

  it("ridimensiona da un angolo tenendo fermo quello opposto, anche quadrato in pixel", () => {
    // Immagine 200×100 (proporzioni 2): l'angolo in basso a destra si allarga fino al bordo, non oltre.
    close(resizeCrop({ x: 0, y: 0, w: 0.5, h: 0.5 }, "se", 0.9, 0.2, 2, false), { x: 0, y: 0, w: 1, h: 0.7 });
    // L'angolo in alto a sinistra: il riquadro non si capovolge e non scende sotto il minimo.
    close(resizeCrop({ x: 0.2, y: 0.2, w: 0.5, h: 0.5 }, "nw", 0.9, 0.9, 2, false, 0.1), { x: 0.6, y: 0.6, w: 0.1, h: 0.1 });
    // Quadrato: in pixel larghezza e altezza restano uguali (w in frazione è metà di h).
    const sq = resizeCrop({ x: 0, y: 0, w: 0.25, h: 0.5 }, "se", 0.1, 0.4, 2, true);
    expect(cropAspect(sq, 2)).toBeCloseTo(1, 6);
    close(sq, { x: 0, y: 0, w: 0.45, h: 0.9 });
  });

  it("il quadrato sta al centro del ritaglio", () => {
    const sq = squareCrop({ x: 0, y: 0, w: 1, h: 1 }, 2);
    close(sq, { x: 0.25, y: 0, w: 0.5, h: 1 });
    expect(cropAspect(sq, 2)).toBeCloseTo(1, 6);
  });

  it("salvo l'aspetto alla creazione, lo cambio dopo, e chi copia l'emoji lo copia", async () => {
    const { alice, bob, direct, store } = await setup();
    const look = { crop: { x: 0.1, y: 0.1, w: 0.5, h: 0.5 }, aspect: 1, radius: 0.25, scale: 1.5 };
    const id = await alice.mutation(api.customEmojis.create, { storageId: await store(), name: "party", look });
    expect((await alice.query(api.customEmojis.mine, {}))[0].look).toEqual(look);

    await alice.mutation(api.messages.send, { conversationId: direct, body: ":party:" });
    const copyId = await bob.mutation(api.customEmojis.copy, { emojiId: id, name: "festa" });
    expect((await bob.query(api.customEmojis.mine, {}))[0]).toMatchObject({ id: copyId, look });

    // Fuori dai limiti viene riportato dentro.
    await alice.mutation(api.customEmojis.restyle, { emojiId: id, look: { ...look, radius: 1, scale: 5 } });
    const restyled = { ...look, radius: 0.5, scale: 2 };
    expect((await alice.query(api.customEmojis.mine, {}))[0].look).toEqual(restyled);
    // Il messaggio mostra l'emoji com'è ora; la copia di Bob resta com'era.
    const { page: messages } = await bob.query(api.messages.list, { conversationId: direct, paginationOpts: page });
    expect(messages[0].emojis[0].look).toEqual(restyled);
    expect((await bob.query(api.customEmojis.mine, {}))[0].look).toEqual(look);

    await expect(alice.mutation(api.customEmojis.restyle, { emojiId: id, look: { ...look, aspect: -1 } })).rejects.toSatisfy(refused("invalid_emoji_look"));
    await expect(bob.mutation(api.customEmojis.restyle, { emojiId: id, look })).rejects.toSatisfy(refused("emoji_not_found"));
  });

  it("un'emoji senza aspetto si mostra intera", async () => {
    const { alice, store } = await setup();
    await alice.mutation(api.customEmojis.create, { storageId: await store(), name: "party" });
    expect((await alice.query(api.customEmojis.mine, {}))[0].look).toBeNull();
  });
});
