import type { Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { fail } from "./model";

/** Stati in cui un quiz occupa ancora la chat (non se ne può iniziare un altro gioco). */
export const ACTIVE_QUIZ = new Set<string>(["setup", "invite", "generating", "playing"]);
/** Stati in cui una partita a "Fuori dal coro" occupa ancora la chat. */
export const ACTIVE_CORO = new Set<string>(["invite", "generating", "playing"]);

/**
 * Sasso-carta-forbici, quiz e "Fuori dal coro" si giocano in diretta nella chat: uno alla volta.
 * Lancia `game_in_progress` se uno di questi è ancora aperto. (Il Wordle Duel ha una regola sua.)
 */
export async function assertNoLiveGame(ctx: QueryCtx, conversationId: Id<"conversations">) {
  const games = await ctx.db.query("games").withIndex("by_conversation", (q) => q.eq("conversationId", conversationId)).order("desc").take(5);
  const quizzes = await ctx.db.query("quizzes").withIndex("by_conversation", (q) => q.eq("conversationId", conversationId)).order("desc").take(5);
  const coro = await ctx.db.query("coroGames").withIndex("by_conversation", (q) => q.eq("conversationId", conversationId)).order("desc").take(5);
  if (
    games.some((g) => g.status === "invite" || g.status === "playing") ||
    quizzes.some((z) => ACTIVE_QUIZ.has(z.status)) ||
    coro.some((c) => ACTIVE_CORO.has(c.status))
  ) {
    throw fail("game_in_progress");
  }
}
