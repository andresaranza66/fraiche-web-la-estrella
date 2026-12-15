// Plain search logic: no AI and no database here, so it is easy to test.

export type CatalogPerfume = {
  name: string;
  slug: string;
  gender: "hombres" | "damas" | "unisex";
  tags: string[];
  ageGroups?: string[];
  description?: string;
  pricesByMl: Record<string, number>;
  inStock: boolean;
};

export type SearchFilters = {
  gender: CatalogPerfume["gender"] | null;
  tags: string[];
  keywords: string[];
  age?: number | null; // customer's age in years, if they said it
  seed?: number; // if given, perfumes with the same score come out in a random order (same seed = same order)
};

// Small deterministic random generator, so a query stays reproducible for a given seed.
function seededRandom(seed: number) {
  let a = Math.floor(seed * 2 ** 32) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(items: T[], seed: number) {
  const rand = seededRandom(seed);
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

// Same bands as perfumes.ageGroups in the schema.
export function ageToGroup(age: number) {
  if (age < 20) return "menos-20";
  if (age < 30) return "20-29";
  if (age < 40) return "30-39";
  if (age < 50) return "40-49";
  if (age < 60) return "50-59";
  return "60+";
}

const MAX_RESULTS = 6;

// "Cítrico" and "citrico" must match each other.
function normalize(text: string) {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

export function searchPerfumes(perfumes: CatalogPerfume[], filters: SearchFilters) {
  const tags = filters.tags.map(normalize).filter(Boolean);
  const keywords = filters.keywords.map(normalize).filter(Boolean);
  const ageGroup = filters.age != null ? ageToGroup(filters.age) : null;

  const scored = perfumes
    // Hard rules: never suggest something we can't sell or the wrong line.
    .filter((p) => p.inStock)
    .filter(
      (p) => !filters.gender || p.gender === filters.gender || p.gender === "unisex",
    )
    // Soft preferences: each match adds points.
    .map((perfume) => {
      const perfumeTags = perfume.tags.map(normalize);
      const text = normalize(`${perfume.name} ${perfume.description ?? ""}`);
      const score =
        2 * tags.filter((t) => perfumeTags.includes(t)).length +
        keywords.filter((k) => text.includes(k)).length +
        (ageGroup && perfume.ageGroups?.includes(ageGroup) ? 2 : 0);
      return { perfume, score };
    });

  const askedForSomething = tags.length > 0 || keywords.length > 0 || ageGroup !== null;

  // Strict pass: only perfumes that match something the customer asked for.
  // If that finds nothing (e.g. the model sent a keyword that matches no perfume), don't return an
  // empty list: fall back to everything that passed the hard rules (stock + gender), best score first.
  const matches = scored.filter((x) => !askedForSomething || x.score > 0);
  const pool = matches.length > 0 ? matches : scored;

  // Shuffle first, then sort by score: the sort is stable, so ties keep the random order
  // and the same few perfumes don't win every time.
  return (filters.seed === undefined ? pool : shuffled(pool, filters.seed))
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_RESULTS)
    .map(({ perfume }) => ({
      // Only send the model what it needs: every extra word costs tokens.
      name: perfume.name,
      slug: perfume.slug,
      gender: perfume.gender,
      tags: perfume.tags,
      ageGroups: perfume.ageGroups ?? [],
      description: (perfume.description ?? "").slice(0, 300),
      pricesByMl: perfume.pricesByMl,
    }));
}