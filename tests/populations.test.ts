import { expect, test } from "bun:test";
import {
  cohorts,
  linkageR2,
  linkedSites,
  populationNames,
  populationSites,
  scanPopulations,
} from "../src/utils/populations";
import type { UserGenotype } from "../src/types/snp";

const call: UserGenotype = {
  rsid: "rs4988235",
  assembly: "GRCh37",
  chromosome: "2",
  position: "136608646",
  strand: "plus",
  genotype: "AG",
};
const find = (...calls: UserGenotype[]) => scanPopulations(calls).results.find((row) => row.marker.rsid === call.rsid)!;

test("1000 Genomes panel independently reproduces the chr2 reference VCF allele counts", () => {
  const row = find(call);
  expect(row.genotype).toBe("AG");
  expect(row.marker.counts.slice(0, 6)).toEqual([808, 36, 150, 0, 511, 111]);
  expect(cohorts.slice(0, 6).map((g) => g.an)).toEqual([5008, 1322, 694, 1008, 1006, 978]);
  // Direct count of 1|x with 1|y plus x|1 with y|1 on the same phased chromosomes.
  expect(linkedSites(row.marker, 0).find((pair) => pair.other.rsid === "rs182549")?.both).toBe(807);
  expect(row.marker.alt).toBe("A");
  expect(row.marker.ref).toBe("G");
  expect(
    find({ ...call, rsid: "GRCh38:2:135851076:G:A", assembly: "GRCh38", position: "135851076", ref: "G", alt: "A" })
      .genotype,
  ).toBe("AG");
  expect(find({ ...call, strand: "minus", genotype: "TC" }).genotype).toBe("AG");
});

test("missing and incompatible calls leave public reference data separate", () => {
  expect(find().status).toBe("missing");
  for (const overrides of [
    { position: "1" },
    { assembly: "GRCh38" as const },
    { assembly: undefined },
    { strand: undefined },
    { genotype: "--" },
    { genotype: "AC" },
    { ref: "T" },
  ]) {
    expect(find({ ...call, ...overrides }).genotype).toBeUndefined();
  }
  expect(find(call, { ...call, genotype: "GG" }).status).toBe("conflicting");
});

test("phased r² distinguishes uncorrelated pairs, correlation in both directions, and undefined values", () => {
  expect(linkageR2(8, 4, 4, 2)).toBe(0);
  expect(linkageR2(8, 4, 4, 0)).toBe(1);
  expect(linkageR2(8, 4, 4, 4)).toBe(1);
  expect(linkageR2(8, 4, 4, 3)).toBe(0.25);
  expect(linkageR2(8, 0, 4, 0)).toBeUndefined();
  expect(linkageR2(8, 4, 8, 4)).toBeUndefined();
  expect(linkageR2(8, 3, 3, 4)).toBeUndefined();
  expect(linkageR2(8, 7, 7, 3)).toBeUndefined();
});

test("all aggregate counts reconcile and neighboring sites retain phase in both directions", () => {
  expect(cohorts.length).toBe(32);
  expect(populationSites.length).toBe(176);
  expect(populationSites.filter((site) => site.grch38)).toHaveLength(170);
  expect(new Set(populationSites.map((site) => site.chromosome)).size).toBe(22);
  expect(cohorts.every((group) => populationNames[group.id])).toBe(true);
  expect(new Set(populationSites.map((site) => site.rsid)).size).toBe(populationSites.length);
  for (const site of populationSites) {
    expect(linkedSites(site, 0)).toHaveLength(7);
    const ac = site.counts;
    expect(ac.length).toBe(cohorts.length);
    expect(ac.slice(1, 6).reduce((sum, n) => sum + n, 0)).toBe(ac[0]);
    expect(ac.slice(6).reduce((sum, n) => sum + n, 0)).toBe(ac[0]);
    expect(ac.every((n, i) => n >= 0 && n <= cohorts[i].an)).toBe(true);
    for (const [key, both] of Object.entries(site.joint)) {
      const other = populationSites.find((s) => s.rsid === key)!;
      expect(other.chromosome).toBe(site.chromosome);
      expect(both.length).toBe(cohorts.length);
      expect(
        both.every(
          (n, i) => n >= Math.max(0, ac[i] + other.counts[i] - cohorts[i].an) && n <= Math.min(ac[i], other.counts[i]),
        ),
      ).toBe(true);
    }
  }
  const marker = populationSites.find((s) => s.rsid === "rs713598")!;
  const peer = linkedSites(marker, 0).find((row) => row.other.rsid === "rs1726866")!;
  expect(peer.r2).toBeGreaterThan(0.5);
  expect(linkedSites(peer.other, 0).find((row) => row.other === marker)?.r2).toBe(peer.r2);
});
