import { v } from "convex/values";
import { internalQuery } from "../_generated/server";
import { searchPerfumes } from "./search";

// A tool has two halves.

// Half 1: the description the model reads to decide WHEN and HOW to call it.
// The model never sees our code, only this.
export const searchCatalogTool = {
  type: "function" as const,
  name: "search_catalog",
  description:
    "Busca perfumes disponibles en la tienda. Úsala siempre antes de recomendar un perfume: solo puedes recomendar perfumes que aparezcan en sus resultados.",
  parameters: {
    type: "object",
    properties: {
      gender: {
        type: ["string", "null"],
        enum: ["hombres", "damas", "unisex", null],
        description:
          "Para quién es el perfume. Solo si el cliente lo dijo claramente; si no, null. Si busca un perfume por nombre, SIEMPRE null.",
      },
      tags: {
        type: "array",
        items: {
          type: "string",
          enum: ["floral", "dulce", "citrico", "amaderado", "oriental"],
        },
        description: "Familias olfativas que le gustan al cliente.",
      },
      keywords: {
        type: "array",
        items: { type: "string" },
        description:
          "Notas, ocasiones o nombres en español, una palabra cada uno. Ej: vainilla, noche, oficina, sauvage.",
      },
      age: {
        type: ["number", "null"],
        description:
          "Edad en años de quien usará el perfume, SOLO si el cliente la dijo (ej. 34). Si no, null. Los resultados traen ageGroups: las edades para las que el perfume suele usarse.",
      },
    },
    required: ["gender", "tags", "keywords", "age"],
    additionalProperties: false,
  },
  strict: true,
};

// A built-in tool: OpenAI runs the search itself, so there is no code of ours behind it.
// We only choose WHERE it may look (trusted perfume sites) and how much text it may pull in.
export const webSearchTool = {
  type: "web_search" as const,
  filters: { allowed_domains: ["fragrantica.com", "parfumo.com", "basenotes.com", "disfragancias.com"] },
  search_context_size: "low" as const,
};

// Half 2: the code that actually runs when the model asks for it.
// internalQuery = only our backend can call it, not the public internet.
export const searchCatalog = internalQuery({
  args: {
    gender: v.union(
      v.literal("hombres"),
      v.literal("damas"),
      v.literal("unisex"),
      v.null(),
    ),
    tags: v.array(v.string()),
    keywords: v.array(v.string()),
    age: v.union(v.number(), v.null()),
    // Not part of the tool the model sees: run.ts adds it so ties are broken randomly.
    seed: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const perfumes = await ctx.db.query("perfumes").take(500);
    return searchPerfumes(perfumes, args);
  },
});