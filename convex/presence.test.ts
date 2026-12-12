/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

/** Alice e Bob in una chat diretta, Alice, Bob e Carol in un gruppo; Dave fuori da tutto. */
async function setup() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const profile = (name: string, lastSeenAt?: number) =>
      ctx.db.insert("profiles", { tokenIdentifier: `test|${name}`, name, email: `${name}@example.com`, avatarIndex: 0, lastSeenAt });
    const alice = await profile("alice");
    const bob = await profile("bob");
    // Carol ha solo il vecchio campo del profilo, di prima della tabella `presence`.
    const carol = await profile("carol", 1_000);
    await profile("dave");
    const now = Date.now();
    const direct = await ctx.db.insert("conversations", { kind: "direct", createdBy: alice, directKey: `${alice}_${bob}`, lastMessageAt: now });
    const group = await ctx.db.insert("conversations", { kind: "group", name: "G", createdBy: alice, lastMessageAt: now });
    for (const [conversationId, profileId] of [
      [direct, alice],
      [direct, bob],
      [group, alice],
      [group, bob],
      [group, carol],
    ] as const) {
      await ctx.db.insert("members", { conversationId, profileId, lastReadAt: now, lastMessageAt: now });
    }
    return { alice, bob, carol, direct, group };
  });
  return {
    t,
    ...ids,
    alice: t.withIdentity({ tokenIdentifier: "test|alice" }),
    bob: t.withIdentity({ tokenIdentifier: "test|bob" }),
    dave: t.withIdentity({ tokenIdentifier: "test|dave" }),
    ids,
  };
}

describe("presence", () => {
  it("the heartbeat writes to presence and leaves the profile untouched", async () => {
    const { t, bob, ids } = await setup();
    const before = await t.run((ctx) => ctx.db.get("profiles", ids.bob));
    await bob.mutation(api.users.heartbeat, {});
    const after = await t.run((ctx) => ctx.db.get("profiles", ids.bob));
    expect(after).toEqual(before);
    const rows = await t.run((ctx) => ctx.db.query("presence").collect());
    expect(rows).toHaveLength(1);
    expect(rows[0].profileId).toBe(ids.bob);
  });

  it("a second heartbeat within 30 s writes nothing", async () => {
    const { t, bob } = await setup();
    await bob.mutation(api.users.heartbeat, {});
    const first = await t.run((ctx) => ctx.db.query("presence").first());
    await bob.mutation(api.users.heartbeat, {});
    const second = await t.run((ctx) => ctx.db.query("presence").first());
    expect(second).toEqual(first);
  });

  it("lists the other members' last seen per chat, with the profile's old field as fallback", async () => {
    const { alice, bob, direct, group } = await setup();
    await bob.mutation(api.users.heartbeat, {});
    const rows = await alice.query(api.presence.ofConversations, {});
    const byId = new Map(rows.map((r) => [r.conversationId, r.lastSeen]));
    expect(byId.get(direct)).toHaveLength(1);
    expect(byId.get(direct)![0]).toBeGreaterThan(1_000);
    expect(byId.get(group)!.sort((a, b) => a - b)).toEqual([1_000, byId.get(direct)![0]]);
  });

  it("gives each member's last seen to a member and nothing to an outsider", async () => {
    const { alice, bob, dave, group, ids } = await setup();
    await bob.mutation(api.users.heartbeat, {});
    const rows = await alice.query(api.presence.ofConversation, { conversationId: group });
    const byId = new Map(rows.map((r) => [r.profileId, r.lastSeenAt]));
    expect(byId.get(ids.alice)).toBeNull();
    expect(byId.get(ids.bob)).toBeGreaterThan(1_000);
    expect(byId.get(ids.carol)).toBe(1_000);
    expect(await dave.query(api.presence.ofConversation, { conversationId: group })).toEqual([]);
  });

  it("keeps an empty othersLastSeenAt in the chat list, so 0.1.46 apps do not crash", async () => {
    const { alice, group } = await setup();
    const row = (await alice.query(api.conversations.list, {}))!.find((c) => c._id === group)!;
    expect(row.othersLastSeenAt).toEqual([]);
  });

  it("going invisible shows the user offline at once, and the heartbeat stops", async () => {
    const { bob, alice, direct } = await setup();
    await bob.mutation(api.users.heartbeat, {});
    await bob.mutation(api.users.setInvisible, { invisible: true });
    const seen = async () => (await alice.query(api.presence.ofConversations, {})).find((r) => r.conversationId === direct)!.lastSeen[0];
    const hidden = await seen();
    expect(Date.now() - hidden).toBeGreaterThan(2 * 60_000);
    await bob.mutation(api.users.heartbeat, {});
    expect(await seen()).toBe(hidden);
  });
});
