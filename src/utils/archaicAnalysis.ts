import { buildCsv } from "./csvExport";
import { ARCHAIC_REGIONS } from "../data/archaicMarkers";
import type { UserGenotype } from "../types/snp";
import { createMarkerScanner } from "./markerCalls";

const markers = ARCHAIC_REGIONS.flatMap((region) => region.markers);
export const ARCHAIC_IDS = markers.map((marker) => marker.rsid);
export const ARCHAIC_LOCI = markers.flatMap((marker) =>
  Object.entries(marker.positions).map(([build, pos]) => `${build}:${marker.chromosome}:${pos}`),
);
const scan = createMarkerScanner(markers);

/** Compare individual bases only. Linked variants do not provide independent evidence of inheritance. */
export function analyzeArchaicMarkers(calls: Iterable<UserGenotype>) {
  const results = new Map(scan(calls).results.map((row) => [row.marker, row]));
  return ARCHAIC_REGIONS.map((region) => {
    const rows = region.markers.map((marker) => {
      const result = results.get(marker)!;
      return { ...result, shared: result.genotype?.includes(marker.target) };
    });
    const comparable = rows.filter((row) => row.shared !== undefined).length;
    const shared = rows.filter((row) => row.shared).length;
    return { ...region, rows, comparable, shared };
  });
}

export function archaicCsv(regions: ReturnType<typeof analyzeArchaicMarkers>) {
  const rows = regions.flatMap(({ rows, name, context, source }) =>
    rows.map(({ marker, genotype, status, shared, reason }) => ({
      marker,
      genotype,
      status,
      shared,
      region: name,
      context,
      source,
      note: status === "missing" ? "No call in file" : reason,
    })),
  );
  return buildCsv(rows, [
    { header: "Region", value: (r) => r.region },
    { header: "Study context", value: (r) => r.context },
    { header: "Marker", value: (r) => r.marker.rsid },
    { header: "Chromosome", value: (r) => r.marker.chromosome },
    { header: "GRCh37", value: (r) => r.marker.positions.GRCh37 },
    { header: "GRCh38", value: (r) => r.marker.positions.GRCh38 },
    { header: "Study base", value: (r) => r.marker.target },
    { header: "File genotype (forward)", value: (r) => r.genotype },
    {
      header: "Comparison",
      value: (r) => (r.shared === undefined ? r.status : r.shared ? "Shared base" : "Different bases"),
    },
    { header: "Verification", value: (r) => r.note },
    { header: "Scope", value: () => "Single-site comparison only. No inference of haplotype or ancestry." },
    { header: "Source", value: (r) => r.source },
  ]);
}
