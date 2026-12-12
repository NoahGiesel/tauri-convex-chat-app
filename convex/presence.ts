import { v } from "convex/values";
import { query } from "./_generated/server";
import { MAX_CONVERSATIONS, MAX_GROUP_MEMBERS } from "./conversations";
import { getProfile, lastSeenOf } from "./model";

/*
 * Chi è online, in query piccole e separate. Il heartbeat le fa ripartire ogni 45 s per ogni persona online:
 * qui leggono solo membri, profili e `presence`, così la lista chat e l'intestazione (che leggono messaggi e altro)
 * non ripartono con loro.
 */

/** Per ogni mia chat, l'"ultimo accesso" degli altri membri (in una chat diretta è uno solo). */
export const ofConversations = query({
  args: {},
  returns: v.array(v.object({ conversationId: v.id("conversations"), lastSeen: v.array(v.number()) })),
  handler: async (ctx) => {
    const me = await getProfile(ctx);
    if (!me) return [];
    const memberships = await ctx.db
      .query("members")
      .withIndex("by_profile_and_lastMessageAt", (q) => q.eq("profileId", me._id))
      .order("desc")
      .take(MAX_CONVERSATIONS);
    return await Promise.all(
      memberships.map(async ({ conversationId }) => {
        const rows = await ctx.db
          .query("members")
          .withIndex("by_conversation", (q) => q.eq("conversationId", conversationId))
          .take(MAX_GROUP_MEMBERS);
        const lastSeen: number[] = [];
        for (const row of rows) {
          if (row.profileId === me._id) continue;
          const p = await ctx.db.get("profiles", row.profileId);
          const at = p ? await lastSeenOf(ctx, p) : null;
          if (at !== null) lastSeen.push(at);
        }
        return { conversationId, lastSeen };
      }),
    );
  },
});

/** L'"ultimo accesso" di ogni membro di una chat di cui faccio parte (vuoto altrimenti). */
export const ofConversation = query({
  args: { conversationId: v.id("conversations") },
  returns: v.array(v.object({ profileId: v.id("profiles"), lastSeenAt: v.union(v.number(), v.null()) })),
  handler: async (ctx, args) => {
    const me = await getProfile(ctx);
    if (!me) return [];
    const mine = await ctx.db
      .query("members")
      .withIndex("by_conversation_and_profile", (q) => q.eq("conversationId", args.conversationId).eq("profileId", me._id))
      .unique();
    if (!mine) return [];
    const rows = await ctx.db
      .query("members")
      .withIndex("by_conversation", (q) => q.eq("conversationId", args.conversationId))
      .take(MAX_GROUP_MEMBERS);
    const out = [];
    for (const row of rows) {
      const p = await ctx.db.get("profiles", row.profileId);
      if (p) out.push({ profileId: p._id, lastSeenAt: await lastSeenOf(ctx, p) });
    }
    return out;
  },
});
