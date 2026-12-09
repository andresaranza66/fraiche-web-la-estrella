// The only file that talks to OpenAI. Change the provider or model here, nowhere else.
// We use plain fetch (no SDK) so you can see exactly what goes over the wire.

// Cheap model by default. Override without touching code: set OPENAI_MODEL in the Convex dashboard.
const DEFAULT_MODEL = "gpt-5-nano";

export type OutputItem = {
  type: string; // "message" | "function_call" | "reasoning"
  // when type === "function_call": the model is asking us to run a tool
  name?: string;
  arguments?: string; // JSON text written by the model
  call_id?: string;
  // when type === "message": the answer for the customer
  content?: { type: string; text?: string }[];
};

export type ModelResponse = {
  id: string;
  output: OutputItem[];
  usage?: { input_tokens: number; output_tokens: number; total_tokens: number };
};

export type ModelRequest = {
  instructions: string;
  input: unknown[];
  tools: unknown[];
  previous_response_id?: string;
};

export async function callModel(request: ModelRequest): Promise<ModelResponse> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("OPENAI_API_KEY is not set in the Convex environment variables");

  const res = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL ?? DEFAULT_MODEL,
      reasoning: { effort: "low" }, // less "thinking" = faster and cheaper chat replies
      max_output_tokens: 1500, // hard cap on what one reply can cost
      max_tool_calls: 2, // hard cap on web searches per model call (they cost ~1 cent each)
      ...request,
    }),
  });

  if (!res.ok) {
    // Log the detail for us, but don't leak it to customers.
    console.error("OpenAI error", res.status, await res.text());
    throw new Error(`OpenAI request failed (${res.status})`);
  }
  return (await res.json()) as ModelResponse;
}