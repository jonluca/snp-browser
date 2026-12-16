import type { MatchedSNP } from "../types/snp";
import { extractMagnitude } from "./snpediaFields";

/** An unrated genotype must not inherit the general variant article's score. */
export function getMatchInterest(match: MatchedSNP): { value: number | undefined; label: string } {
  if (!match.genotypeData) return { value: match.parsedData.magnitude, label: "Variant interest" };
  return {
    value:
      match.parsedData.genotypeMagnitude === undefined
        ? extractMagnitude(match.genotypeData.content)
        : (match.parsedData.genotypeMagnitude ?? undefined),
    label: "Genotype interest",
  };
}
