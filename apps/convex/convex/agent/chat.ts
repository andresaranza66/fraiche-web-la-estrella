import { v } from "convex/values";
import { internal } from "../_generated/api";
import { action } from "../_generated/server";
import { messagesValidator, runAgent } from "./run";

// Rules of the public door. Anyone on the internet can call this, so we check everything.
const MAX_USER_MESSAGES = 20; // per conversation
const MAX_USER_CHARS = 500;
const MAX_ASSISTANT_CHARS = 2000; // history comes from the browser, so even this is untrusted

// Words only: lowercase, no accents, no punctuation. "360° Perry Ellis" -> ["360", "perry", "ellis"]
function words(text: string) {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

// Written by hand because Convex can't infer it (the action calls functions whose types include itself).
export type ChatResult =
  | { status: "ok"; reply: string; perfumes: { name: string; slug: string }[] }
  | { status: "limited"; reason: "conversation" | "visitor" | "busy" }
  | { status: "invalid" }
  | { status: "error" };

type Gate =
  | { allowed: true; webSearchAllowed: boolean }
  | { allowed: false; reason: "busy" | "visitor" };

// `action` (not internalAction) = callable from the browser.
export const send = action({
  args: {
    visitorId: v.string(), // random id the browser keeps in localStorage
    messages: messagesValidator, // the whole conversation so far
  },
  handler: async (ctx, args): Promise<ChatResult> => {
    const { messages, visitorId } = args;
    const last = messages.at(-1);
    const userMessages = messages.filter((m) => m.role === "user");

    // 1. Is the request well formed? (cheap checks first, nothing paid yet)
    const tooLong = messages.some(
      (m) => m.content.length > (m.role === "user" ? MAX_USER_CHARS : MAX_ASSISTANT_CHARS),
    );
    if (
      visitorId.length < 8 ||
      visitorId.length > 64 ||
      !last ||
      last.role !== "user" ||
      !last.content.trim() ||
      tooLong
    ) {
      return { status: "invalid" };
    }

    // 2. Conversation limit.
    if (userMessages.length > MAX_USER_MESSAGES) {
      return { status: "limited", reason: "conversation" };
    }
    if (messages.length > MAX_USER_MESSAGES * 2 + 1) {
      return { status: "invalid" };
    }

    // 3. Daily limits per visitor and for the whole shop.
    const gate: Gate = await ctx.runMutation(internal.agent.limits.consume, { visitorId });
    if (!gate.allowed) {
      return { status: "limited", reason: gate.reason };
    }

    // 4. Only now do we pay for the model.
    try {
      const result = await runAgent(ctx, messages, { webSearch: gate.webSearchAllowed });

      // Show a link only for perfumes the agent actually mentioned in its answer.
      // (every word of the perfume's name must appear in the reply, in any order)
      const replyWords = new Set(words(result.reply));
      const seen = new Set<string>();
      const perfumes = result.found.filter((p) => {
        if (seen.has(p.slug) || !words(p.name).every((w) => replyWords.has(w))) return false;
        seen.add(p.slug);
        return true;
      });

      return { status: "ok", reply: result.reply, perfumes };
    } catch (e) {
      console.error("chat failed", e);
      return { status: "error" };
    }
  },
});
