import type { UserGenotype } from "../types/snp";
import { callSignature } from "./callAmbiguity";
import {
  matchVariantAnnotation,
  normalizeAssembly,
  normalizeChromosome,
  normalizePosition,
  normalizeRsid,
} from "./variantIdentity";

export interface HistoryRecord {
  variationId: number;
  rsid: string;
  rcv: string;
  gene: string;
  condition: string;
  chromosome: string;
  position37: number;
  position38: number;
  ref: string;
  alt: string;
  before: string;
  after: string;
  reviewBefore: string;
  reviewAfter: string;
}

export interface HistoryResult extends HistoryRecord {
  call: UserGenotype;
  status: "allele" | "unresolved" | "locus";
  reason: string;
}

export interface HistoryPanel {
  from: string;
  to: string;
  records: HistoryRecord[];
}

export function historySites(records: HistoryRecord[]) {
  return {
    ids: records.map((record) => record.rsid),
    loci: records.flatMap((record) => [
      `GRCh37:${record.chromosome}:${record.position37}`,
      `GRCh38:${record.chromosome}:${record.position38}`,
    ]),
  };
}

function evaluate(record: HistoryRecord, call: UserGenotype, conflict: boolean): HistoryResult {
  const result = { ...record, call };
  const unresolved = (reason: string): HistoryResult => ({ ...result, status: "unresolved", reason });
  const assembly = normalizeAssembly(call.assembly);
  if (conflict) return unresolved("Calls at this location or variant ID disagree. No allele was assigned.");
  if (!assembly) return unresolved("The uploaded call does not specify a supported genome build.");
  const id = normalizeRsid(call.rsid);
  if (id && id !== record.rsid) return unresolved("The reported rsID differs from the archived variant.");
  if (!id && !call.ref) return unresolved("A reference allele is required when matching without an rsID.");
  const match = matchVariantAnnotation(call, {
    source: "clinvar",
    scope: "allele",
    id: String(record.variationId),
    rsid: record.rsid,
    title: record.condition,
    url: `https://www.ncbi.nlm.nih.gov/clinvar/variation/${record.variationId}/`,
    fields: {},
    chromosome: record.chromosome,
    assembly,
    position: assembly === "GRCh37" ? record.position37 : record.position38,
    ref: record.ref,
    alt: record.alt,
  });
  return {
    ...result,
    status: match.matchType === "gene" ? "unresolved" : match.matchType,
    reason: match.matchReason ?? "",
  };
}

/** Compare only the small, preselected set of candidates. One output per public variation. */
export function matchHistory(records: HistoryRecord[], calls: UserGenotype[]): HistoryResult[] {
  if (!calls.length) return [];
  const byKey = new Map<string, UserGenotype>();
  const conflicts = new Set<string>();
  function remember(key: string, call: UserGenotype) {
    const prior = byKey.get(key);
    if (!prior) byKey.set(key, call);
    else if (normalizeRsid(prior.rsid) !== normalizeRsid(call.rsid) || callSignature(prior) !== callSignature(call))
      conflicts.add(key);
  }
  for (const call of calls) {
    const id = normalizeRsid(call.rsid);
    if (id) remember(id, call);
    const build = normalizeAssembly(call.assembly);
    const chromosome = normalizeChromosome(call.chromosome);
    const position = normalizePosition(call.position);
    if (build && chromosome && position) remember(`${build}:${chromosome}:${position}`, call);
  }
  const results: HistoryResult[] = [];
  for (const record of records) {
    const at37 = `GRCh37:${record.chromosome}:${record.position37}`;
    const at38 = `GRCh38:${record.chromosome}:${record.position38}`;
    const withId = byKey.get(record.rsid);
    const atLocus = byKey.get(at37) ?? byKey.get(at38);
    const call = withId ?? atLocus;
    if (!call) continue;
    const conflict =
      conflicts.has(record.rsid) ||
      conflicts.has(at37) ||
      conflicts.has(at38) ||
      (byKey.has(at37) && byKey.has(at38)) ||
      Boolean(withId && atLocus && withId !== atLocus && callSignature(withId) !== callSignature(atLocus));
    results.push(evaluate(record, call, conflict));
  }
  return results;
}
