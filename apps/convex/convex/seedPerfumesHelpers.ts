import { internalMutation, internalQuery } from "./_generated/server";
import { v } from "convex/values";

const genderValidator = v.union(
  v.literal("hombres"),
  v.literal("damas"),
  v.literal("unisex"),
);

export const listIds = internalQuery({
  args: { limit: v.number() },
  handler: async (ctx, args) => {
    const docs = await ctx.db.query("perfumes").take(args.limit);
    return docs.map((d) => ({ _id: d._id }));
  },
});

export const deleteOne = internalMutation({
  args: { id: v.id("perfumes") },
  handler: async (ctx, args) => {
    await ctx.db.delete(args.id);
    return null;
  },
});

export const getBySlugInternal = internalQuery({
  args: { slug: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("perfumes")
      .withIndex("by_slug", (q) => q.eq("slug", args.slug))
      .unique();
  },
});

export const insertOne = internalMutation({
  args: {
    name: v.string(),
    slug: v.string(),
    gender: genderValidator,
    tags: v.array(v.string()),
    description: v.optional(v.string()),
    price: v.number(),
    pricesByMl: v.record(v.string(), v.number()),
    sizesMl: v.array(v.number()),
    inStock: v.boolean(),
    imageFileName: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    return await ctx.db.insert("perfumes", {
      name: args.name,
      slug: args.slug,
      gender: args.gender,
      tags: args.tags,
      description: args.description,
      price: args.price,
      pricesByMl: args.pricesByMl,
      sizesMl: args.sizesMl,
      inStock: args.inStock,
      imageFileName: args.imageFileName,
      imageId: undefined,
      imageUrl: undefined,
      createdAt: now,
      updatedAt: now,
      // The search bar reads this field; without it the perfume never shows up in search.
      searchText: [args.name, ...args.tags, args.description ?? ""].join(" ").toLowerCase(),
    });
  },
});

// Fills searchText only for perfumes that are missing it (safe to run any time).
// npx convex run seedPerfumesHelpers:backfillMissingSearchText
export const backfillMissingSearchText = internalMutation({
  args: {},
  handler: async (ctx) => {
    const perfumes = await ctx.db.query("perfumes").take(1000);
    const fixed: string[] = [];
    for (const p of perfumes) {
      if (p.searchText) continue;
      const searchText = [p.name, ...(p.tags ?? []), p.description ?? ""].join(" ").toLowerCase();
      await ctx.db.patch(p._id, { searchText });
      fixed.push(p.name);
    }
    return { fixed };
  },
});


// Bulk-set age groups from the terminal (by _id, because some slugs are shared):
// npx convex run seedPerfumesHelpers:setAgeGroups '{"items":[{"id":"...","ageGroups":["30-39"]}]}'
export const setAgeGroups = internalMutation({
  args: { items: v.array(v.object({ id: v.id("perfumes"), ageGroups: v.array(v.string()) })) },
  handler: async (ctx, args) => {
    for (const item of args.items) await ctx.db.patch(item.id, { ageGroups: item.ageGroups });
    return { updated: args.items.length };
  },
});

// Rename a slug from the terminal; refuses if another perfume already uses it.
// npx convex run seedPerfumesHelpers:setSlug '{"id":"...","slug":"new-slug"}'
export const setSlug = internalMutation({
  args: { id: v.id("perfumes"), slug: v.string() },
  handler: async (ctx, args) => {
    const taken = await ctx.db.query("perfumes").withIndex("by_slug", (q) => q.eq("slug", args.slug)).first();
    if (taken && taken._id !== args.id) throw new Error(`Slug "${args.slug}" is already used`);
    await ctx.db.patch(args.id, { slug: args.slug });
    return args.slug;
  },
});
