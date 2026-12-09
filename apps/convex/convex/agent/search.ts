// Plain search logic: no AI and no database here, so it is easy to test.

export type CatalogPerfume = {
  name: string;
  slug: string;
  gender: "hombres" | "damas" | "unisex";
  tags: string[];
  description?: string;
  pricesByMl: Record<string, number>;
  inStock: boolean;
};

export type SearchFilters = {
  gender: CatalogPerfume["gender"] | null;
  tags: string[];
  keywords: string[];
};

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
        keywords.filter((k) => text.includes(k)).length;
      return { perfume, score };
    });

  const askedForSomething = tags.length > 0 || keywords.length > 0;

  return scored
    .filter((x) => !askedForSomething || x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_RESULTS)
    .map(({ perfume }) => ({
      // Only send the model what it needs: every extra word costs tokens.
      name: perfume.name,
      slug: perfume.slug,
      gender: perfume.gender,
      tags: perfume.tags,
      description: (perfume.description ?? "").slice(0, 300),
      pricesByMl: perfume.pricesByMl,
    }));
}