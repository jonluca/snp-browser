import { buildCsv } from "./csvExport";
import { markers, samples, positions38 } from "../data/aadr.json";
import type { UserGenotype } from "../types/snp";
import { normalizeAssembly, normalizeChromosome, normalizePosition, normalizeRsid } from "./variantIdentity";

export const aadrIds = markers.map(([id]) => id);
const byId = new Map(aadrIds.map((rsid, index) => [rsid, index]));
const byLocus = new Map<string, number>();
// The source remains GRCh37. Build-time checks exclude uncertain placements.
markers.forEach(([, chrom, pos], index) => {
  byLocus.set(`GRCh37:${chrom}:${pos}`, index);
  const pos38 = positions38[index];
  if (pos38) byLocus.set(`GRCh38:${chrom}:${pos38}`, index);
});
export const aadrLoci = [...byLocus.keys()];
export const aadr38Count = aadrLoci.length - aadrIds.length;
const complement: Record<string, string> = { A: "T", T: "A", C: "G", G: "C" };

function forwardCall(call: UserGenotype, alleles: string) {
  if (call.strand !== "plus" && call.strand !== "minus") return;
  if (!/^[ACGT]{2}$/i.test(call.genotype)) return;
  if (
    call.alleles &&
    (call.alleles.length !== 2 ||
      call.alleles.some((base) => base.length !== 1) ||
      call.alleles.join("").toUpperCase() !== call.genotype.toUpperCase())
  )
    return;
  const orient = (base: string) => (call.strand === "plus" ? base : complement[base]);
  const bases = call.genotype.toUpperCase().split("").map(orient);
  if (call.ref !== undefined && orient(call.ref.toUpperCase()) !== alleles[0]) return;
  if (call.alt !== undefined && (orient(call.alt.toUpperCase()) !== alleles[1] || !bases.includes(alleles[1]))) return;
  if (!bases.every((base) => alleles.includes(base))) return;
  return bases.sort().join("");
}

/** A repeated ID or coordinate with incompatible information invalidates that site. */
export function compareAadr(calls: UserGenotype[], sampleIndex: number) {
  const selected = new Map<number, string | undefined>();
  for (const call of calls) {
    const id = normalizeRsid(call.rsid);
    const index = id ? byId.get(id) : undefined;
    const locus = byLocus.get(
      `${normalizeAssembly(call.assembly)}:${normalizeChromosome(call.chromosome)}:${normalizePosition(call.position)}`,
    );
    if (index !== locus && id) {
      if (index !== undefined) selected.set(index, undefined);
      if (locus !== undefined) selected.set(locus, undefined);
      continue;
    }
    if (locus === undefined) continue;
    const genotype = forwardCall(call, markers[locus][3]);
    selected.set(locus, !selected.has(locus) || genotype === selected.get(locus) ? genotype : undefined);
  }
  return Array.from(selected, ([index, genotype]) => {
    const [rsid, chromosome, position] = markers[index];
    const ancient = markers[index][sampleIndex + 4]?.split("").sort().join("");
    const status = !genotype
      ? "Unresolved"
      : !ancient
        ? "No ancient call"
        : genotype === ancient
          ? "Same pair"
          : "Different pair";
    return { rsid, chromosome, position, genotype, ancient, status };
  });
}

export function aadrCsv(rows: ReturnType<typeof compareAadr>, index: number) {
  return buildCsv(rows, [
    { header: "AADR V14 individual", value: () => samples[index].id },
    { header: "Study", value: () => samples[index].source },
    { header: "rsID", value: (row) => row.rsid },
    { header: "Chromosome", value: (row) => row.chromosome },
    { header: "AADR GRCh37 position", value: (row) => row.position },
    { header: "File pair (forward)", value: (row) => row.genotype },
    { header: "AADR pair (forward)", value: (row) => row.ancient },
    { header: "Comparison", value: (row) => row.status },
    { header: "Scope", value: () => "Shared genotypes cannot establish ancestry or relatedness." },
  ]);
}
