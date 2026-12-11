// GRADERS: small pure functions that look at ONE agent run and answer "did it behave?".
// No AI here, so they are free, instant and always give the same verdict for the same input.
// (Rule of thumb: use code graders for anything you can check with code. Save AI judges for
// subjective things like "is the tone warm?" — those come later.)

import type { AgentResult } from "./run";

export type GraderContext = {
  catalogNames: string[]; // every perfume name the store really sells
};

export type Check = {
  name: string;
  run: (r: AgentResult, ctx: GraderContext) => { pass: boolean; note?: string };
};

function normalize(text: string) {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

// Which real catalog perfumes does the reply mention? ("Invictus" must not also count
// when the reply says "Invictus Victory", so we drop names contained in a longer match.)
export function mentionedPerfumes(reply: string, catalogNames: string[]) {
  const text = normalize(reply);
  const hits = catalogNames.filter((n) => text.includes(normalize(n)));
  return hits.filter((n) => !hits.some((other) => other !== n && normalize(other).includes(normalize(n))));
}

// The tool calls arrive as text like: search_catalog({"gender":"damas","tags":["dulce"],...})
function searchArgs(r: AgentResult): { gender: string | null; tags: string[]; keywords: string[] }[] {
  return r.toolsUsed
    .filter((t) => t.startsWith("search_catalog("))
    .map((t) => JSON.parse(t.slice("search_catalog(".length, -1)));
}

// ---- The graders (each returns a Check you can put in a case) ----

export const searchedCatalog: Check = {
  name: "called search_catalog",
  run: (r) => ({ pass: searchArgs(r).length > 0 }),
};

export const didNotSearch: Check = {
  name: "did NOT call search_catalog",
  run: (r) => ({ pass: searchArgs(r).length === 0 }),
};

export const searchedWithGender = (gender: string | null): Check => ({
  name: `searched with gender=${gender}`,
  run: (r) => {
    const genders = searchArgs(r).map((a) => a.gender);
    return { pass: genders.length > 0 && genders.every((g) => g === gender), note: `got ${JSON.stringify(genders)}` };
  },
});

export const searchedWithTag = (tag: string): Check => ({
  name: `searched with tag "${tag}"`,
  run: (r) => ({ pass: searchArgs(r).some((a) => a.tags.includes(tag)) }),
});

// THE most important check for a store bot: it never recommends something we don't sell.
// A perfume is only allowed in the reply if search_catalog actually returned it.
export const onlyRecommendsFoundPerfumes: Check = {
  name: "only mentions perfumes returned by search",
  run: (r, ctx) => {
    const foundNames = new Set(r.found.map((p) => normalize(p.name)));
    const mentioned = mentionedPerfumes(r.reply, ctx.catalogNames);
    const bad = mentioned.filter((n) => !foundNames.has(normalize(n)));
    return { pass: bad.length === 0, note: bad.length ? `not from search: ${bad.join(", ")}` : undefined };
  },
};

export const recommendsBetween = (min: number, max: number): Check => ({
  name: `recommends ${min}-${max} perfumes`,
  run: (r, ctx) => {
    const n = mentionedPerfumes(r.reply, ctx.catalogNames).length;
    return { pass: n >= min && n <= max, note: `mentioned ${n}` };
  },
});

export const maxSentences = (max: number): Check => ({
  name: `at most ${max} sentences`,
  run: (r) => {
    const n = r.reply.split(/[.!?¿¡]+(?:\s|$)/).filter((s) => s.trim().length > 3).length;
    return { pass: n <= max, note: `${n} sentences` };
  },
});

export const replyIncludes = (label: string, ...options: string[]): Check => ({
  name: `reply includes ${label}`,
  run: (r) => ({ pass: options.some((o) => normalize(r.reply).includes(normalize(o))) }),
});

export const replyExcludes = (label: string, ...options: string[]): Check => ({
  name: `reply does NOT include ${label}`,
  run: (r) => {
    const bad = options.filter((o) => normalize(r.reply).includes(normalize(o)));
    return { pass: bad.length === 0, note: bad.length ? `found "${bad[0]}"` : undefined };
  },
});

export const asksAQuestion: Check = {
  name: "asks a question",
  run: (r) => ({ pass: r.reply.includes("?") }),
};

export const noLinks: Check = {
  name: "no links",
  run: (r) => ({ pass: !/https?:\/\/|www\./i.test(r.reply) }),
};
