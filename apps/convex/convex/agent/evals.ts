// THE RUNNER. Run it from the terminal (inside apps/convex):
//
//   npx convex run agent/evals:run                         # every case, 3 trials each
//   npx convex run agent/evals:run '{"trials":5}'          # more trials = more reliable numbers
//   npx convex run agent/evals:run '{"only":"off-topic"}'  # one case while you iterate on the prompt
//
// It uses your REAL agent (same prompt, tools, model, catalog), only without the web-search tool
// so the runs cost almost nothing with gpt-5-nano.

import { v } from "convex/values";
import { internalAction, internalQuery } from "../_generated/server";
import { internal } from "../_generated/api";
import { EVAL_CASES } from "./evalCases";
import type { Check } from "./evalGraders";
import { runAgent, type AgentResult } from "./run";

export const catalogNames = internalQuery({
  args: {},
  handler: async (ctx) => {
    const perfumes = await ctx.db.query("perfumes").take(500);
    return perfumes.map((p) => p.name);
  },
});

type CheckResult = { check: string; pass: boolean; note?: string };
type Trial = { result: AgentResult | null; checks: CheckResult[]; error: string | null };

function grade(checks: Check[], result: AgentResult, names: string[]): CheckResult[] {
  return checks.map((c) => {
    const { pass, note } = c.run(result, { catalogNames: names });
    return { check: c.name, pass, note };
  });
}

export const run = internalAction({
  args: { trials: v.optional(v.number()), only: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const trials = args.trials ?? 3;
    const names: string[] = await ctx.runQuery(internal.agent.evals.catalogNames, {});
    const cases = EVAL_CASES.filter((c) => !args.only || c.id === args.only);

    // Why several trials? The model is random: the same question can pass once and fail the next
    // time. One run tells you almost nothing; a pass RATE over several runs does.
    const perCase = await Promise.all(
      cases.map(async (c) => {
        const trialResults: Trial[] = await Promise.all(
          Array.from({ length: trials }, async (): Promise<Trial> => {
            try {
              const result = await runAgent(ctx, c.messages, { webSearch: false });
              return { result, checks: grade(c.checks, result, names), error: null };
            } catch (e) {
              return { result: null, checks: [], error: e instanceof Error ? e.message : String(e) };
            }
          }),
        );
        return { c, trialResults };
      }),
    );

    // ---- Build a readable report ----
    const lines: string[] = [];
    let passedTrials = 0;
    let totalTrials = 0;

    for (const { c, trialResults } of perCase) {
      const passed = trialResults.filter((t) => !t.error && t.checks.every((k) => k.pass)).length;
      passedTrials += passed;
      totalTrials += trialResults.length;
      lines.push(`${passed === trialResults.length ? "PASS" : "FAIL"}  ${c.id}  ${passed}/${trialResults.length}`);

      // For failures, show WHAT failed and what the bot said, so you can decide: bot bug or bad check?
      const firstFailure = trialResults.find((t) => t.error || t.checks.some((k) => !k.pass));
      if (firstFailure) {
        if (firstFailure.error) lines.push(`      error: ${firstFailure.error}`);
        for (const k of firstFailure.checks.filter((k) => !k.pass)) {
          lines.push(`      x ${k.check}${k.note ? ` (${k.note})` : ""}`);
        }
        if (firstFailure.result) {
          lines.push(`      tools: ${firstFailure.result.toolsUsed.join(" | ") || "(none)"}`);
          lines.push(`      reply: ${firstFailure.result.reply.replace(/\s+/g, " ")}`);
        }
      }
    }
    lines.push("", `TOTAL ${passedTrials}/${totalTrials} trials fully passed (${Math.round((100 * passedTrials) / totalTrials)}%)`);

    console.log("\n" + lines.join("\n"));
    return lines.join("\n");
  },
});