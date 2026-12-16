import type { Database } from "sql.js";
import type { GenosetRecord, MatchedGenoset, MatchedSNP } from "../types/snp";
import { extractSnpediaFields } from "../utils/snpediaFields";

interface Page {
  genoset: GenosetRecord;
  text: string;
  matchedGenotypes: MatchedSNP[];
}

export function matchGenosets(
  database: Database,
  matches: MatchedSNP[],
  onProgress: (current: number, total: number) => void,
): MatchedGenoset[] {
  // Keep the original order and last match for each exact genotype ID.
  const byId = new Map<string, MatchedSNP>();
  for (const match of matches) {
    if (match.genotypeData) byId.set(match.genotypeData.id, match);
  }

  const pages: Page[] = [];
  const byPrefix = new Map<string, Page[]>();
  const statement = database.prepare("SELECT id, content, scraped_at FROM genosets");
  try {
    while (statement.step()) {
      const genoset = statement.getAsObject() as unknown as GenosetRecord;
      const page: Page = { genoset, text: genoset.content.toLowerCase(), matchedGenotypes: [] };
      pages.push(page);
      // Index each article once, regardless of how often it mentions a variant.
      for (const prefix of new Set(page.text.match(/(?:rs|i)\d+_?\(/g))) {
        const candidates = byPrefix.get(prefix) ?? [];
        candidates.push(page);
        byPrefix.set(prefix, candidates);
      }
    }
  } finally {
    statement.free();
  }

  for (const [id, match] of byId) {
    const key = id.toLowerCase();
    const prefix = key.match(/^(?:rs|i)\d+_?\(/)?.[0];
    // Check the entire label, including long alleles. Unusual identifiers
    // retain the original case-insensitive substring search across all pages.
    for (const page of prefix ? (byPrefix.get(prefix) ?? []) : pages) {
      if (page.text.includes(key)) page.matchedGenotypes.push(match);
    }
  }

  const result: MatchedGenoset[] = [];
  pages.forEach(({ genoset, matchedGenotypes }, index) => {
    if (matchedGenotypes.length) {
      const { magnitude, repute, summary } = extractSnpediaFields(genoset.content);
      result.push({
        genoset,
        matchedGenotypes,
        parsedData: { id: genoset.id, rawContent: genoset.content, magnitude, repute, summary },
      });
    }
    if (index % 100 === 0 || index === pages.length - 1) onProgress(index + 1, pages.length);
  });
  return result;
}
