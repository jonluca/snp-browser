import { TRAIT_RULES, TRAIT_RULES_REVIEWED_AT, TRAIT_RULES_VERSION } from "../data/traitRules";
import type { UserGenotype } from "../types/snp";
import type { TraitAnalysis, TraitResult } from "../types/traits";
import { createMarkerScanner } from "./markerCalls";

const scanTraits = createMarkerScanner(TRAIT_RULES);

export function analyzeTraits(genotypes: Iterable<UserGenotype>): TraitAnalysis {
  const { analyzedCallCount, candidateCallCount, results: calls } = scanTraits(genotypes);
  const results: TraitResult[] = calls.map(({ marker: rule, ...call }) => ({
    id: rule.id,
    title: rule.title,
    category: rule.category,
    rsid: rule.rsid,
    gene: rule.gene,
    ...call,
    ...(call.genotype ? { prediction: rule.outcomes[call.genotype] } : {}),
    evidence: rule.evidence,
    limitations: rule.limitations,
    mappingUrl: rule.mappingUrl,
    mappingNote: rule.mappingNote,
  }));
  const summary: TraitAnalysis["summary"] = {
    total: results.length,
    matched: 0,
    missing: 0,
    conflicting: 0,
    unresolved: 0,
  };
  for (const result of results) summary[result.status]++;
  return {
    rulesVersion: TRAIT_RULES_VERSION,
    reviewedAt: TRAIT_RULES_REVIEWED_AT,
    analyzedCallCount,
    candidateCallCount,
    summary,
    results,
  };
}
