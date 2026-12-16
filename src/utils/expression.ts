import type { UserGenotype } from "../types/snp";
import { normalizeAssembly, normalizeChromosome, normalizePosition, normalizeRsid } from "./variantIdentity";

export interface ExpressionMarker {
  rsid: string;
  chromosome: string;
  position: number;
  position37?: number;
  ref: string;
  alt: string;
}

export interface ExpressionRow extends ExpressionMarker {
  gene: string;
  geneId: string;
  tissue: string;
  dataset: string;
  study: string;
  beta: number;
  p: number;
}

export interface ExpressionSource {
  release: string;
  coverage: string;
  attribution: string;
  url: string;
  rows: ExpressionRow[];
}

export function expressionLoci(marker: ExpressionMarker): string[] {
  const loci = [`GRCh38:${marker.chromosome}:${marker.position}`];
  if (marker.position37) loci.push(`GRCh37:${marker.chromosome}:${marker.position37}`);
  return loci;
}

type Coverage = { status: "missing" | "unresolved"; reason: string } | { status: "verified"; genotype: string };
const complement: Record<string, string> = { A: "T", T: "A", C: "G", G: "C" };

/** Validate each duplicate on its own declared assembly and strand. Only forward bases are compared. */
export function expressionCall(marker: ExpressionMarker, calls: UserGenotype[]): Coverage {
  const genotypes = new Set<string>();
  for (const call of calls) {
    const assembly = normalizeAssembly(call.assembly);
    const position = assembly === "GRCh37" ? marker.position37 : assembly === "GRCh38" ? marker.position : undefined;
    const sameLocus =
      !!position &&
      normalizeChromosome(call.chromosome) === marker.chromosome &&
      normalizePosition(call.position) === position;
    const id = normalizeRsid(call.rsid);
    if (id !== marker.rsid && !sameLocus) continue;
    if (!position || !sameLocus || (id && id !== marker.rsid)) {
      return { status: "unresolved", reason: "The genome build, marker ID or coordinates could not be confirmed." };
    }
    if (call.strand !== "plus" && call.strand !== "minus") {
      return { status: "unresolved", reason: "The strand is unknown." };
    }
    const orient = (s: string) => (call.strand === "minus" ? complement[s.toUpperCase()] : s.toUpperCase());
    const raw = call.genotype.trim().toUpperCase();
    const alleles = raw.replace(/[/|]/, "").split("");
    const forward = alleles.map(orient);
    if (
      !/^[ACGT][/|]?[ACGT]$/.test(raw) ||
      (call.alleles &&
        (call.alleles.length !== 2 ||
          call.alleles.some((a) => !/^[ACGT]$/i.test(a)) ||
          call.alleles.join("").toUpperCase().split("").sort().join("") !== [...alleles].sort().join(""))) ||
      (call.ref !== undefined && orient(call.ref) !== marker.ref) ||
      (call.alt !== undefined && (orient(call.alt) !== marker.alt || !forward.includes(marker.alt))) ||
      forward.some((a) => a !== marker.ref && a !== marker.alt)
    ) {
      return { status: "unresolved", reason: "An incomplete or incompatible call prevents allele matching." };
    }
    genotypes.add(forward.sort().join(""));
  }
  if (genotypes.size > 1) return { status: "unresolved", reason: "Duplicate records disagree." };
  const genotype = genotypes.values().next().value;
  return genotype
    ? { status: "verified", genotype }
    : { status: "missing", reason: "No call for this marker in the file." };
}

export function expressionPanel(sources: ExpressionSource[]) {
  const markers = new Map<string, ExpressionMarker>();
  const rows = sources.flatMap((source) =>
    source.rows.map((row) => {
      const key = [row.rsid, row.chromosome, row.position, row.ref, row.alt].join("-");
      if (!markers.has(key) || row.position37) markers.set(key, row);
      const search = [row.rsid, row.gene, row.geneId, row.study, row.tissue, row.dataset].join(" ").toLowerCase();
      return { source, row, key, search };
    }),
  );
  const ids = [...new Set(rows.map((item) => item.row.rsid))];
  return {
    markers,
    rows,
    ids,
    loci: [...markers.values()].flatMap(expressionLoci),
    tissues: [...new Set(rows.map((item) => item.row.tissue))].sort(),
  };
}

/** Restore the compact GTEx panel emitted by tools/expression/gtex.py. */
export function decodeGTEx(
  data: Omit<ExpressionSource, "rows"> & {
    dataset: string;
    markers: ExpressionMarker[];
    genes: string[][];
    tissues: string[];
    associations: number[][];
  },
): ExpressionSource {
  const { release, coverage, attribution, url, dataset, markers, genes, tissues, associations } = data;
  const rows = associations.map(([variant, geneIndex, tissue, beta, p]) => {
    const [gene, geneId] = genes[geneIndex];
    return { ...markers[variant], gene, geneId, tissue: tissues[tissue], study: "GTEx", dataset, beta, p };
  });
  return { release, coverage, attribution, url, rows };
}
