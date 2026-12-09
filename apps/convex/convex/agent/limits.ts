import { v } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import { internalMutation, type MutationCtx } from "../_generated/server";

// Tune these two numbers to control your OpenAI bill.
// At ~2,000 tokens per message on gpt-5-nano, 1,000 messages/day is roughly a dollar at most.
export const VISITOR_MESSAGES_PER_DAY = 40;
export const GLOBAL_MESSAGES_PER_DAY = 1000;
// Web searches cost ~1 cent each, so they get their own budget: 100/day is about $1.
// When it runs out the agent still works, it just can't search the web.
export const WEB_SEARCHES_PER_DAY = 100;

// "Today" in Colombia (UTC-5), so the counters reset at local midnight.
function today() {
  return new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

async function getRow(ctx: MutationCtx, key: string) {
  return await ctx.db
    .query("chatLimits")
    .withIndex("by_key", (q) => q.eq("key", key))
    .unique();
}

async function increment(
  ctx: MutationCtx,
  key: string,
  day: string,
  row: Doc<"chatLimits"> | null,
  by = 1,
) {
  if (row) await ctx.db.patch(row._id, { count: row.count + by });
  else await ctx.db.insert("chatLimits", { key, day, count: by });
}

// Called once per customer message, BEFORE we pay OpenAI.
// A mutation is a transaction, so two simultaneous messages can't both squeeze under the limit.
export const consume = internalMutation({
  args: { visitorId: v.string() },
  handler: async (ctx, args) => {
    const day = today();
    const visitorKey = `v:${day}:${args.visitorId}`;
    const globalKey = `g:${day}`;

    const [visitorRow, globalRow, searchRow] = await Promise.all([
      getRow(ctx, visitorKey),
      getRow(ctx, globalKey),
      getRow(ctx, `s:${day}`),
    ]);

    if ((globalRow?.count ?? 0) >= GLOBAL_MESSAGES_PER_DAY) {
      return { allowed: false as const, reason: "busy" as const };
    }
    if ((visitorRow?.count ?? 0) >= VISITOR_MESSAGES_PER_DAY) {
      return { allowed: false as const, reason: "visitor" as const };
    }

    await increment(ctx, visitorKey, day, visitorRow);
    await increment(ctx, globalKey, day, globalRow);
    return {
      allowed: true as const,
      webSearchAllowed: (searchRow?.count ?? 0) < WEB_SEARCHES_PER_DAY,
    };
  },
});

// Called after a reply, with how many web searches OpenAI actually ran.
export const recordSearches = internalMutation({
  args: { count: v.number() },
  handler: async (ctx, args) => {
    if (args.count <= 0) return;
    const day = today();
    const key = `s:${day}`;
    await increment(ctx, key, day, await getRow(ctx, key), args.count);
  },
});

// Run daily by crons.ts so the table doesn't grow forever.
export const purgeOld = internalMutation({
  args: {},
  handler: async (ctx) => {
    const day = today();
    const old = await ctx.db.query("chatLimits").withIndex("by_day", (q) => q.lt("day", day)).take(2000);
    for (const row of old) await ctx.db.delete(row._id);
    return { deleted: old.length };
  },
});
