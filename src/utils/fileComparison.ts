import type { UserGenotype } from "../types/snp";
import { analyzeTraits } from "./traitAnalysis";
import { normalizeAssembly, normalizeChromosome, normalizePosition, normalizeRsid } from "./variantIdentity";

export const COMPARISON_LABELS = {
  different: "Disagree",
  same: "Agree",
  first: "First only",
  second: "Second only",
  unresolved: "Unresolved",
};
type Status = keyof typeof COMPARISON_LABELS;
const statuses = Object.keys(COMPARISON_LABELS) as Status[];
export const PAGE_SIZE = 30;
export interface ComparisonFilter {
  status: Status | "all";
  search: string;
  offset: number;
}

const complement: Record<string, string> = { A: "T", T: "A", G: "C", C: "G" };

function locus(call: UserGenotype) {
  const assembly = normalizeAssembly(call.assembly);
  const chromosome = normalizeChromosome(call.chromosome);
  const position = normalizePosition(call.position);
  if (!assembly || !chromosome || !position) return;
  // One numeric key per locus keeps the comparison index compact. Reject
  // coordinates above 1 Gb, beyond the span of any human chromosome.
  if (position >= 1_000_000_000) return;
  const number = chromosome === "X" ? 23 : chromosome === "Y" ? 24 : chromosome === "MT" ? 25 : Number(chromosome);
  return ((assembly === "GRCh38" ? 25 : 0) + number) * 1_000_000_000 + position;
}

// Connect by rsID, provider i-number or exact supported locus. A
// conflicting repeat can bridge two groups, so keep all linked calls together.
// A marker with any conflicting identity is excluded from agreement counts.
function groupCalls(calls: UserGenotype[]) {
  const parent = new Int32Array(calls.length);
  const root = (i: number) => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  // Build one index at a time so whole-genome files don't require two live maps.
  const ids = new Map<string | number, number>();
  for (let i = 0; i < calls.length; i++) {
    const id =
      normalizeRsid(calls[i].rsid) ?? (/^i\d+$/i.test(calls[i].rsid) ? calls[i].rsid.toLowerCase() : undefined);
    const seen = id ? ids.get(id) : undefined;
    parent[i] = seen ?? i;
    if (id && seen === undefined) ids.set(id, i);
  }
  ids.clear();
  for (let i = 0; i < calls.length; i++) {
    const site = locus(calls[i]);
    if (!site) continue;
    const seen = ids.get(site);
    if (seen === undefined) ids.set(site, i);
    else {
      const a = root(seen);
      const b = root(i);
      parent[Math.max(a, b)] = Math.min(a, b);
    }
  }
  const next = new Int32Array(calls.length).fill(-1);
  for (let i = calls.length - 1; i >= 0; i--) {
    const head = root(i);
    if (head !== i) {
      next[i] = next[head];
      next[head] = i;
    }
  }
  return { parent, next };
}

export function comparisonGenotype(call: UserGenotype) {
  if (call.strand !== "plus" && call.strand !== "minus") return;
  const bases = call.genotype.toUpperCase();
  if (!/^[ACGT]{1,2}$/.test(bases) || call.alleles) return;
  const a = call.strand === "minus" ? complement[bases[0]] : bases[0];
  if (bases.length === 1) return a;
  const b = call.strand === "minus" ? complement[bases[1]] : bases[1];
  return a > b ? b + a : a + b;
}

type Decision = { status: Status; reason?: string };
function unresolved(reason: string): Decision {
  return { status: "unresolved", reason };
}

function decide(calls: UserGenotype[], next: Int32Array, head: number, boundary: number): Decision {
  const base = calls[head];
  const site = locus(base);
  let explicitId: string | undefined;
  let reference: string | undefined;
  let first: string | undefined;
  let second: string | undefined;
  for (let i = head; i !== -1; i = next[i]) {
    const call = calls[i];
    if (!normalizeAssembly(call.assembly)) return unresolved("A genome build was missing.");
    if (call.assembly !== base.assembly) return unresolved("The files or repeated calls use different builds.");
    const coordinate = i === head ? site : locus(call);
    if (!coordinate) return unresolved("A supported chromosome or position was missing.");
    if (coordinate !== site) return unresolved("The same marker ID has different coordinates.");
    if (normalizeChromosome(call.chromosome) === "MT" && call.mitochondrialReference === "unsupported")
      return unresolved("The mitochondrial reference is unsupported.");
    const id = normalizeRsid(call.rsid);
    if (id && explicitId && id !== explicitId) return unresolved("Different rsIDs share this position.");
    explicitId ??= id;
    if (call.strand !== "plus" && call.strand !== "minus") return unresolved("A strand was missing.");
    const genotype = comparisonGenotype(call);
    if (!genotype) return unresolved("Missing call or unsupported alleles. Only single-base SNPs are compared.");
    if (call.ref !== undefined) {
      const ref = call.ref.toUpperCase();
      if (!/^[ACGT]$/.test(ref)) return unresolved("The reference sequence is not a single base.");
      const oriented = call.strand === "minus" ? complement[ref] : ref;
      if (reference && oriented !== reference) return unresolved("The reference bases disagree.");
      reference = oriented;
    }
    const previous = i < boundary ? first : second;
    if (previous && genotype !== previous) return unresolved("Repeated calls within one file disagree.");
    if (i < boundary) first = genotype;
    else second = genotype;
  }
  if (!first) return { status: "second" };
  if (!second) return { status: "first" };
  if (first.length !== second.length) return unresolved("The two calls contain different numbers of alleles.");
  return { status: first === second ? "same" : "different" };
}

export function compareFiles(first: UserGenotype[], second: UserGenotype[]) {
  const firstTraits = analyzeTraits(first);
  const secondTraits = analyzeTraits(second);
  const addedTraits = secondTraits.results
    .filter(
      (trait) =>
        trait.status === "matched" && firstTraits.results.find((row) => row.id === trait.id)?.status !== "matched",
    )
    .map(({ title, rsid }) => ({ title, rsid }));
  const boundary = first.length;
  const calls = first.concat(second);
  const { parent, next } = groupCalls(calls);
  const counts = { same: 0, different: 0, first: 0, second: 0, unresolved: 0 };
  const codes = new Uint8Array(calls.length);
  let total = 0;
  for (let i = 0; i < calls.length; i++) {
    if (parent[i] !== i) continue;
    const { status } = decide(calls, next, i, boundary);
    counts[status]++;
    codes[i] = statuses.indexOf(status) + 1;
    total++;
  }

  function detail(head: number) {
    const left: UserGenotype[] = [];
    const right: UserGenotype[] = [];
    let leftCount = 0;
    let rightCount = 0;
    for (let i = head; i !== -1; i = next[i]) {
      // Bound message size even if a malformed file repeats one ID many times.
      if (i < boundary) {
        if (++leftCount <= 3) left.push(calls[i]);
      } else if (++rightCount <= 3) right.push(calls[i]);
    }
    return { head, left, right, leftCount, rightCount, ...decide(calls, next, head, boundary) };
  }
  function contains(head: number, term: string) {
    for (let i = head; i !== -1; i = next[i]) {
      const call = calls[i];
      if (call.rsid.toLowerCase().includes(term) || `${call.chromosome}:${call.position}`.toLowerCase().includes(term))
        return true;
    }
    return false;
  }
  // Keep result data in the dedicated worker. Only the visible page crosses to React.
  let lastFilter: string | undefined;
  const visible = new Uint32Array(total);
  let length = 0;
  function page({ status, search, offset }: ComparisonFilter) {
    const term = search.trim().toLowerCase();
    const key = status + ":" + term;
    if (key !== lastFilter) {
      length = 0;
      for (let i = 0; i < calls.length; i++) {
        if (!codes[i] || (status !== "all" && statuses[codes[i] - 1] !== status)) continue;
        if (!term || contains(i, term)) visible[length++] = i;
      }
      lastFilter = key;
    }
    return { total: length, rows: Array.from(visible.subarray(offset, Math.min(length, offset + PAGE_SIZE)), detail) };
  }
  return { summary: { counts, total, addedTraits, secondCount: second.length }, page };
}

export type ComparisonPage = ReturnType<ReturnType<typeof compareFiles>["page"]>;
