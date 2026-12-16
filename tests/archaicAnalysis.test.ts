import { expect, test } from "bun:test";
import { ARCHAIC_REGIONS } from "../src/data/archaicMarkers";
import type { UserGenotype } from "../src/types/snp";
import { analyzeArchaicMarkers, ARCHAIC_IDS, ARCHAIC_LOCI, archaicCsv } from "../src/utils/archaicAnalysis";
import { selectPanelCalls } from "../src/hooks/usePanelCalls";

const base: UserGenotype = {
  rsid: "rs115321619",
  chromosome: "2",
  position: "46567916",
  genotype: "AG",
  assembly: "GRCh37",
  strand: "plus",
};

test("The panel compares ten sites on both builds with the forward study bases", () => {
  expect(ARCHAIC_IDS).toHaveLength(10);
  expect(new Set(ARCHAIC_LOCI).size).toBe(20);
  for (const assembly of ["GRCh37", "GRCh38"] as const) {
    const input = ARCHAIC_REGIONS.flatMap(({ markers }) =>
      markers.map(({ rsid, chromosome, positions, ref, alleles }) => ({
        rsid,
        chromosome,
        assembly,
        ref,
        position: String(positions[assembly]),
        genotype: alleles.join(""),
        strand: "plus" as const,
      })),
    );
    const panels = analyzeArchaicMarkers(input);
    expect(panels.map((p) => p.shared)).toEqual([5, 3, 1, 1]);
    expect(panels[0].rows.map(({ marker }) => marker.target).join("")).toBe("AGGAA");
    expect(panels[1].rows.map(({ marker }) => marker.target).join("")).toBe("CTG");
  }
});

test("Unresolved and missing calls stay out of each denominator. Ancestral reference G can match at OAS1.", () => {
  const panels = analyzeArchaicMarkers([
    { ...base, genotype: "GG" },
    { ...base, rsid: "rs73926263", position: "46568680", genotype: "--" },
    { ...base, rsid: "rs10774671", chromosome: "12", position: "113357193", genotype: "GG", ref: "G" },
  ]);
  expect(panels[0].comparable).toBe(1);
  expect(panels[0].shared).toBe(0);
  expect(panels[0].rows.map((r) => r.shared)).toEqual([false, undefined, undefined, undefined, undefined]);
  expect(panels[0].rows.map((r) => r.status)).toEqual(["matched", "unresolved", "missing", "missing", "missing"]);
  expect(panels[3].shared).toBe(1);
  expect(panels[1].comparable).toBe(0);
});

test("Strand normalization, exact positions and duplicate conflicts are checked before a comparison", () => {
  const reverse: UserGenotype = { ...base, genotype: "TC", strand: "minus", ref: "C" };
  const row = (...calls: UserGenotype[]) => analyzeArchaicMarkers(calls)[0].rows[0];
  expect(row(reverse, base)).toMatchObject({ shared: true, genotype: "AG" });
  expect(row(base, { ...base, genotype: "AA" }).status).toBe("conflicting");
  for (const patch of [
    { strand: "unknown" as const },
    { assembly: undefined },
    { chromosome: "1" },
    { position: "46567917" },
    { genotype: "AC" },
    { ref: "C" },
    { alleles: ["A", "A"] },
  ]) {
    expect(row({ ...base, ...patch }).shared).toBeUndefined();
  }
});

test("An ID-less exact VCF call can match, a different explicit rsID cannot", async () => {
  const input = [
    { ...base, rsid: "GRCh37:2:46567916:G:A", ref: "G", alt: "A", alleles: ["G", "A"] },
    { ...base, rsid: "rs1001", genotype: "GG" },
    { ...base, rsid: "rs2", position: "100" },
  ];
  const filtered = await selectPanelCalls(input, ARCHAIC_IDS, ARCHAIC_LOCI);
  expect(filtered.length).toBe(2);
  expect(analyzeArchaicMarkers(filtered)[0].rows[0]).toMatchObject({ shared: true, callCount: 1 });
});

test("Marker CSV keeps the source, limits, and unreported sites", () => {
  const csv = archaicCsv(analyzeArchaicMarkers([base]));
  expect(csv.split("\r\n")).toHaveLength(11);
  expect(csv).toContain("rs115321619,2,46567916,46340777,A,AG,Shared base");
  expect(csv).toContain("No inference of haplotype or ancestry.");
  expect(csv).toContain("https://pmc.ncbi.nlm.nih.gov/articles/PMC4796332/");
  expect(csv).toContain("missing,No call in file");
});

test("Independent Vindija calls agree with the shared chromosome 3 and ancestral OAS1 study bases", async () => {
  const { compareAadr } = await import("../src/utils/aadr");
  const { samples } = await import("../src/data/aadr.json");
  const vindija = samples.findIndex((sample) => sample.id === "Vindija.DG");
  const comparison = compareAadr(
    [
      { ...base, rsid: "rs10490770", chromosome: "3", position: "45864732", genotype: "CC" },
      { ...base, rsid: "rs10774671", chromosome: "12", position: "113357193", genotype: "GG" },
    ],
    vindija,
  );
  expect(comparison.map((row) => row.ancient)).toEqual(["CC", "GG"]);
  expect(comparison.every((row) => row.status === "Same pair")).toBeTrue();
});
