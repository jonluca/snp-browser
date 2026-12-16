import type { GenomeAssembly, VariantAnnotation } from "../types/annotations";
import type { MatchedSNP, UserGenotype } from "../types/snp";
import { ambiguousUsers, indexUser, type IndexedUsers } from "./callAmbiguity";
import { buildCsv } from "./csvExport";
import {
  matchVariantAnnotation,
  normalizeAssembly,
  normalizeChromosome,
  normalizePosition,
  normalizeRsid,
} from "./variantIdentity";

/** A PASS alternate allele and its global AC/AN, with confirmed forward loci only. */
export interface GnomadPanelRecord {
  rsid: string;
  chromosome: string;
  positions: Partial<Record<GenomeAssembly, number>>;
  ref: string;
  alt: string;
  ac: number;
  an: number;
}

export interface RarityRow extends Omit<GnomadPanelRecord, "positions"> {
  assembly: GenomeAssembly;
  position: number;
  genotype: string;
  strand: "plus" | "minus";
  frequency: number;
}

export const FREQUENCY_BANDS = [
  { label: "Below 0.1%", upper: 0.001 },
  { label: "0.1% to <1%", upper: 0.01 },
  { label: "1% to <5%", upper: 0.05 },
  { label: "5% or more", upper: Infinity },
];

export function frequencyBand(value: number) {
  return FREQUENCY_BANDS.findIndex((band) => value < band.upper);
}

const ASSEMBLIES = ["GRCh37", "GRCh38"] as const;

export function panelKeys(panel: readonly GnomadPanelRecord[]) {
  const ids: string[] = [];
  const loci: string[] = [];
  for (const row of panel) {
    if (row.rsid) ids.push(row.rsid);
    for (const assembly of ASSEMBLIES) {
      const position = row.positions[assembly];
      if (position) loci.push(`${assembly}:${row.chromosome}:${position}`);
    }
  }
  return { ids, loci };
}

function positiveCount(value: unknown): number | undefined {
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d+$/.test(value))) return;
  const count = Number(value);
  return Number.isSafeInteger(count) && count > 0 ? count : undefined;
}

/** The full precision fraction comes from integer AC/AN. Ignore only normal VCF rounding of AF. */
function agreesWithFrequency(value: unknown, fraction: number): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value !== "number" && (typeof value !== "string" || !/^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value)))
    return false;
  const af = Number(value);
  return af > 0 && af <= 1 && Math.abs(af - fraction) <= fraction * 0.00001;
}

const COMPLEMENTS: Record<string, string> = { A: "T", C: "G", G: "C", T: "A" };

type Ranked = Map<string, RarityRow | null>;

/** Require every explicitly supplied allele field to agree with the call. */
function consistentAlleles(call: UserGenotype, ref: string, alt: string) {
  if (ref === alt || !/^[ACGT]+$/.test(ref) || !/^[ACGT]+$/.test(alt)) return false;
  const bases = call.alleles?.map((base) => base.toUpperCase()) ?? call.genotype.toUpperCase().split("");
  if (!bases.length || bases.length > 2 || bases.some((base) => !/^[ACGT]+$/.test(base))) return false;
  if (call.alleles && call.genotype.toUpperCase().split(/[/|]/).sort().join("/") !== [...bases].sort().join("/"))
    return false;
  if (call.alt !== undefined) {
    const alts = call.alt.toUpperCase().split(",");
    const calledRef = call.ref?.toUpperCase();
    if (alts.some((base) => base === calledRef || !bases.includes(base))) return false;
    if (calledRef && bases.some((base) => base !== calledRef && !alts.includes(base))) return false;
  }
  if (call.alleles) return true; // Exact REF and sequences are checked by matchVariantAnnotation.
  if (ref.length !== 1 || alt.length !== 1) return false;
  return bases.every((base) => {
    const forward = call.strand === "minus" ? COMPLEMENTS[base] : base;
    return forward === ref || forward === alt;
  });
}

function addObservation(
  rows: Ranked,
  call: UserGenotype,
  annotation: VariantAnnotation,
  ac: number | undefined,
  an: number | undefined,
) {
  const { assembly, chromosome, position, ref, alt } = annotation;
  if (
    !assembly ||
    !chromosome ||
    !position ||
    (chromosome === "MT" && call.mitochondrialReference === "unsupported") ||
    !ref ||
    !alt ||
    !ac ||
    !an ||
    ac > an ||
    !agreesWithFrequency(annotation.fields.AF, ac / an) ||
    (call.strand !== "plus" && call.strand !== "minus") ||
    !consistentAlleles(call, ref, alt) ||
    matchVariantAnnotation(call, annotation).matchType !== "allele"
  )
    return;

  // Do not double count homozygotes, duplicated input lines, or aliases.
  // Suppress contradictory frequencies instead of choosing the lowest one.
  const key = `${assembly}:${chromosome}:${position}:${ref}:${alt}`;
  const previous = rows.get(key);
  if (previous !== undefined) {
    if (previous && (previous.ac !== ac || previous.an !== an)) rows.set(key, null);
    return;
  }
  rows.set(key, {
    rsid: normalizeRsid(annotation.rsid) ?? normalizeRsid(call.rsid) ?? "",
    assembly,
    chromosome,
    position,
    ref,
    alt,
    ac,
    an,
    frequency: ac / an,
    genotype: call.genotype.toUpperCase(),
    strand: call.strand,
  });
}

function sorted(rows: Ranked) {
  return [...rows.values()]
    .filter((row): row is RarityRow => !!row)
    .sort((a, b) => a.frequency - b.frequency || b.an - a.an || a.rsid.localeCompare(b.rsid));
}

/** Input calls have been subset by ID *or* exact locus, preserving conflicts. */
export function rankPanel(
  panel: readonly GnomadPanelRecord[],
  calls: UserGenotype[],
  blocked: ReadonlySet<string> = new Set(),
) {
  const rows: Ranked = new Map();
  const byId = new Map<string, IndexedUsers>();
  const byLocus = new Map<string, IndexedUsers>();
  for (const call of calls) {
    indexUser(byId, normalizeRsid(call.rsid) ?? call.rsid.trim().toLowerCase(), call);
    const assembly = normalizeAssembly(call.assembly);
    const chromosome = normalizeChromosome(call.chromosome);
    const position = normalizePosition(call.position);
    if (assembly && chromosome && position) indexUser(byLocus, `${assembly}:${chromosome}:${position}`, call);
  }
  if (!byLocus.size) return [];
  const conflicts = ambiguousUsers(byId, byLocus);
  const excluded = (call: UserGenotype, marker: GnomadPanelRecord) => {
    const id = call.rsid.toLowerCase();
    const rsid = normalizeRsid(id);
    return conflicts.has(id) || blocked.has(id) || (rsid && marker.rsid && rsid !== marker.rsid);
  };
  for (const marker of panel) {
    for (const assembly of ASSEMBLIES) {
      const position = marker.positions[assembly];
      if (!position) continue;
      const group = byLocus.get(`${assembly}:${marker.chromosome}:${position}`);
      if (!group) continue;
      // Even otherwise concordant calls can contain inconsistent explicit ALTs.
      if (
        Array.isArray(group) &&
        group.some((item) => excluded(item, marker) || !consistentAlleles(item, marker.ref, marker.alt))
      )
        continue;
      const call = Array.isArray(group) ? group[0] : group;
      if (excluded(call, marker)) continue;
      addObservation(
        rows,
        call,
        {
          id: marker.rsid,
          source: "gnomad",
          scope: "allele",
          title: "",
          url: "",
          fields: {},
          assembly,
          position,
          chromosome: marker.chromosome,
          ref: marker.ref,
          alt: marker.alt,
          rsid: marker.rsid,
        },
        positiveCount(marker.ac),
        positiveCount(marker.an),
      );
    }
  }
  return sorted(rows);
}

/** Enabled gnomAD packs come from the worker's exact-allele summaries, never article text. */
export function downloadedFrequencies(matches: MatchedSNP[]) {
  const rows: Ranked = new Map();
  const blocked = new Set<string>();
  let release: string | undefined;
  for (const match of matches) {
    if (match.ambiguous || match.annotationSummary?.ambiguous) {
      blocked.add(match.rsid.toLowerCase());
      continue;
    }
    for (const annotation of match.annotationSummary?.frequencies ?? []) {
      if (annotation.source !== "gnomad" || annotation.scope !== "allele") continue;
      const { FILTER, AC, AN, upstreamRelease, sourceVersion } = annotation.fields;
      if (FILTER !== "PASS") continue;
      // Only one gnomAD pack can be enabled at a time.
      release ??= String(upstreamRelease || sourceVersion || "Downloaded pack");
      addObservation(rows, match, annotation, positiveCount(AC), positiveCount(AN));
    }
  }
  return { rows: sorted(rows), release, blocked };
}

export function rarityCsv(rows: RarityRow[], release: string) {
  return buildCsv(rows, [
    { header: "gnomAD sample", value: () => release },
    { header: "Variant", value: (row) => row.rsid },
    { header: "Build", value: (row) => row.assembly },
    { header: "Chromosome", value: (row) => row.chromosome },
    { header: "Position", value: (row) => row.position },
    { header: "Imported genotype", value: (row) => row.genotype },
    { header: "Imported strand", value: (row) => row.strand },
    { header: "Forward REF", value: (row) => row.ref },
    { header: "Forward ALT", value: (row) => row.alt },
    { header: "Alternate allele count", value: (row) => row.ac },
    { header: "Total allele number", value: (row) => row.an },
    { header: "Alternate allele frequency", value: (row) => row.frequency },
  ]);
}
