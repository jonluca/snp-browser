import { COMBINATIONS, COMBINATIONS_VERSION, type CombinationMarker } from "../data/markerCombinations";
import type { UserGenotype } from "../types/snp";
import { buildCsv } from "./csvExport";
import { createMarkerScanner, type MarkerCall } from "./markerCalls";

const markers = COMBINATIONS.flatMap((panel) => panel.markers);
const scan = createMarkerScanner(markers);
export const COMBINATION_IDS = markers.map(({ rsid }) => rsid);
export const COMBINATION_LOCI = markers.flatMap(({ chromosome, positions }) =>
  Object.entries(positions).map(([assembly, position]) => `${assembly}:${chromosome}:${position}`),
);

type Panel = (typeof COMBINATIONS)[number];
type MarkerRow = MarkerCall & { marker: CombinationMarker; copies?: number };

function describe(id: Panel["id"], rows: MarkerRow[]) {
  // A single independently supported lactase allele can be reported even if
  // other sites were not typed. Do not add doses across sites.
  if (id === "lactase" && rows.some((row) => row.copies)) {
    return "At least one verified marker is associated with continued lactase production into adulthood.";
  }
  if (rows.some((row) => row.status !== "matched")) {
    return "The file leaves gaps in this combination. Each verified marker is shown separately.";
  }
  switch (id) {
    case "bitter":
      if (rows.every((row) => row.copies === 2)) {
        return "Both copies match the PAV pattern at all three sites, associated with stronger PTC bitterness.";
      }
      if (rows.every((row) => row.copies === 0)) {
        return "Both copies match the AVI pattern at all three sites, associated with weaker PTC bitterness.";
      }
      if (rows.every((row) => row.copies)) {
        return "All three PAV markers are present. This checklist cannot tell whether they occur together on one chromosome.";
      }
      return "The three sites show a different pattern. At least one of the bases needed for PAV is absent.";
    case "lactase":
      return "None of these five alleles was found. Other variants can also support lactase production.";
    case "eyes": {
      const [herc2, oca2] = rows;
      if (oca2.copies) {
        return "The OCA2 modifier is present. It can change how the HERC2 marker relates to eye color, so a single-marker guess may miss part of the picture.";
      }
      if (herc2.copies === 1) return "Both HERC2 forms are present. These two markers leave eye color uncertain.";
      return `The HERC2 pattern is associated with ${herc2.copies === 2 ? "lighter" : "darker"} irises. The OCA2 modifier checked here is absent.`;
    }
  }
}

export function analyzeCombinations(calls: Iterable<UserGenotype>) {
  const byId = new Map(scan(calls).results.map((row) => [row.marker.rsid, row]));
  return COMBINATIONS.map((panel) => {
    const rows = panel.markers.map((marker) => {
      const row = byId.get(marker.rsid)!;
      const copies = row.genotype ? [...row.genotype].filter((base) => base === marker.target).length : undefined;
      return { ...row, copies };
    });
    return {
      panel,
      rows,
      verified: rows.filter((row) => row.status === "matched").length,
      summary: describe(panel.id, rows),
    };
  });
}

export function combinationCsv(results: ReturnType<typeof analyzeCombinations>) {
  const rows = results.flatMap(({ panel, rows, summary }) => rows.map((row) => ({ ...row, panel, summary })));
  return buildCsv(rows, [
    { header: "Combination", value: (row) => row.panel.title },
    { header: "rsID", value: (row) => row.marker.rsid },
    { header: "Feature", value: (row) => row.marker.feature },
    { header: "Status", value: (row) => row.status },
    { header: "Reason", value: (row) => row.reason },
    { header: "Forward genotype", value: (row) => row.genotype },
    { header: "Forward target", value: (row) => row.marker.target },
    { header: "Target copies", value: (row) => row.copies },
    { header: "Interpretation", value: (row) => row.summary },
    { header: "Evidence and limitations", value: (row) => row.panel.evidence },
    { header: "Sources", value: (row) => row.panel.sources.map(({ url }) => url).join(" ") },
    { header: "Panel version", value: () => COMBINATIONS_VERSION },
  ]);
}
