import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalAction, type ActionCtx } from "../_generated/server";
import { callModel, type ModelResponse } from "./openai";
import { SYSTEM_PROMPT } from "./prompt";
import { searchCatalogTool, webSearchTool } from "./tools";

// Safety net: the model may call tools, read results, call more tools... never forever.
const MAX_STEPS = 4;

export const messagesValidator = v.array(
  v.object({
    role: v.union(v.literal("user"), v.literal("assistant")),
    content: v.string(),
  }),
);

export type ChatMessage = { role: "user" | "assistant"; content: string };
export type FoundPerfume = { name: string; slug: string };
export type AgentResult = { reply: string; toolsUsed: string[]; found: FoundPerfume[] };

// Tool name (what the model says) -> our code. Add new tools here.
async function runTool(ctx: ActionCtx, name: string, rawArgs: string) {
  try {
    if (name === "search_catalog") {
      // Model output is untrusted text: Convex validates these args against tools.ts for us.
      const results = await ctx.runQuery(internal.agent.tools.searchCatalog, {
        ...JSON.parse(rawArgs),
        seed: Math.random(), // actions may use randomness; queries must stay deterministic
      });
      const perfumes: FoundPerfume[] = results.map((p) => ({ name: p.name, slug: p.slug }));
      return { output: results, perfumes };
    }
    return { output: { error: `Unknown tool: ${name}` }, perfumes: [] };
  } catch (e) {
    // Tell the model what went wrong so it can retry, instead of crashing the chat.
    return { output: { error: e instanceof Error ? e.message : "Tool failed" }, perfumes: [] };
  }
}

function textOf(response: ModelResponse) {
  return response.output
    .filter((item) => item.type === "message")
    .flatMap((item) => item.content ?? [])
    .map((part) => part.text ?? "")
    .join("")
    .trim();
}

// The agent itself. A plain function, so both the internal test action and the public chat can use it.
export async function runAgent(
  ctx: ActionCtx,
  messages: ChatMessage[],
  options: { webSearch: boolean },
): Promise<AgentResult> {
  // The web tool is only offered while today's search budget lasts.
  const TOOLS = options.webSearch ? [searchCatalogTool, webSearchTool] : [searchCatalogTool];
  let searches = 0;
  const countSearches = (r: ModelResponse) =>
    r.output.filter((item) => item.type === "web_search_call").length;

  let response = await callModel({
    instructions: SYSTEM_PROMPT,
    input: messages,
    tools: TOOLS,
  });
  searches += countSearches(response);
  const toolsUsed: string[] = [];
  const found: FoundPerfume[] = [];

  // THE AGENT LOOP: while the model asks for tools, run them and hand back the results.
  for (let step = 0; step < MAX_STEPS; step++) {
    const calls = response.output.filter((item) => item.type === "function_call");
    if (calls.length === 0) break;

    const results = [];
    for (const call of calls) {
      toolsUsed.push(`${call.name}(${call.arguments})`);
      const { output, perfumes } = await runTool(ctx, call.name ?? "", call.arguments ?? "{}");
      found.push(...perfumes);
      results.push({
        type: "function_call_output",
        call_id: call.call_id,
        output: JSON.stringify(output),
      });
    }

    response = await callModel({
      instructions: SYSTEM_PROMPT, // not remembered between calls, so we resend it
      previous_response_id: response.id, // OpenAI remembers the conversation so far
      input: results,
      tools: TOOLS,
    });
    searches += countSearches(response);
  }

  if (searches > 0) {
    toolsUsed.push(`web_search x${searches}`);
    await ctx.runMutation(internal.agent.limits.recordSearches, { count: searches });
  }

  const text = textOf(response);
  console.log("agent tokens:", response.usage?.total_tokens, "tools:", toolsUsed);

  return {
    reply: text || "Perdón, no pude responder eso. ¿Me lo cuentas de otra forma?",
    toolsUsed,
    found,
  };
}

// Internal door, handy for testing from the terminal: npx convex run agent/run:reply '{...}'
export const reply = internalAction({
  args: { messages: messagesValidator },
  handler: async (ctx, args) => {
    return await runAgent(ctx, args.messages, { webSearch: true });
  },
});