import { describe, expect, test } from "bun:test";
import { COMBINATIONS, COMBINATIONS_VERSION } from "../src/data/markerCombinations";
import { TRAIT_RULES } from "../src/data/traitRules";
import { selectPanelCalls } from "../src/hooks/usePanelCalls";
import type { UserGenotype } from "../src/types/snp";
import {
  analyzeCombinations,
  combinationCsv,
  COMBINATION_IDS,
  COMBINATION_LOCI,
} from "../src/utils/markerCombinations";

function call(
  rsid: string,
  chromosome: string,
  position: number,
  genotype: string,
  extra: Partial<UserGenotype> = {},
): UserGenotype {
  return { rsid, chromosome, position: String(position), genotype, assembly: "GRCh37", strand: "plus", ...extra };
}

const bitter = (first: string, second: string, third: string) => [
  call("rs713598", "7", 141673345, first, { ref: "C" }),
  call("rs1726866", "7", 141672705, second, { ref: "G" }),
  call("rs10246939", "7", 141672604, third, { ref: "T" }),
];

describe("marker combinations", () => {
  test("matches only complete homozygous PAV and AVI patterns", () => {
    const [pav] = analyzeCombinations(bitter("GG", "GG", "CC"));
    expect(pav.rows.map((row) => row.copies)).toEqual([2, 2, 2]);
    expect(pav.summary).toContain("PAV pattern");
    expect(analyzeCombinations(bitter("CC", "AA", "TT"))[0].summary).toContain("AVI pattern");
    expect(analyzeCombinations(bitter("GG", "AA", "CC"))[0].summary).toContain("different pattern");
  });

  test("does not infer phase even when local calls carry phased separators", () => {
    const [mixed] = analyzeCombinations(bitter("C/G", "GA", "CT"));
    expect(mixed.summary).toContain("cannot tell");
    expect(mixed.rows.map((row) => row.copies)).toEqual([1, 1, 1]);
    const phased = bitter("C|G", "A|G", "T|C").map((row) => ({ ...row, phased: true }));
    expect(analyzeCombinations(phased)[0].summary).toBe(mixed.summary);
  });

  test("missing, unverified and conflicting rows suppress a joint pattern", () => {
    const [first, second] = bitter("GG", "GG", "CC");
    const [panel] = analyzeCombinations([
      first,
      { ...first, genotype: "CC" },
      second,
      { ...second, strand: "unknown" },
    ]);
    expect(panel.rows.map((row) => row.status)).toEqual(["conflicting", "unresolved", "missing"]);
    expect(panel.rows.every((row) => row.copies === undefined)).toBe(true);
    expect(panel.verified).toBe(0);
    expect(panel.summary).toContain("gaps");
  });

  test("the panel hook retains ID-less variants and repeated IDs with conflicting loci", async () => {
    const idless = call("GRCh38:7:141972804:T:C", "chr7", 141972804, "CT", { assembly: "GRCh38", ref: "T", alt: "C" });
    const selected = await selectPanelCalls(
      [...bitter("GG", "GG", "CC"), idless, call("RS0713598", "7", 1, "GG"), call("rs99", "7", 2, "GG")],
      COMBINATION_IDS,
      COMBINATION_LOCI,
    );
    expect(selected).toHaveLength(5);
    const [panel] = analyzeCombinations(selected);
    expect(panel.rows[0].issues).toContain("coordinate-conflict");
    expect(panel.rows[2].issues).toContain("discordant-calls");
    expect(analyzeCombinations([idless])[0].rows[2].copies).toBe(1);
  });

  test("each independent lactase allele works on the reverse strand, without imputing the others", () => {
    const examples: [string, number, string][] = [
      ["rs4988235", 136608646, "CT"],
      ["rs41525747", 136608643, "CG"],
      ["rs41380347", 136608651, "TG"],
      ["rs869051967", 136608745, "TG"],
      ["rs145946881", 136608746, "GC"],
    ];
    for (const [rsid, position, genotype] of examples) {
      const [, panel] = analyzeCombinations([call(rsid, "2", position, genotype, { strand: "minus" })]);
      expect(panel.verified).toBe(1);
      expect(panel.rows.find((row) => row.marker.rsid === rsid)?.copies).toBe(1);
      expect(panel.summary).toContain("At least one");
    }
  });

  test("the rare alternate base at rs145946881 is outside the evidence", () => {
    const [, panel] = analyzeCombinations([call("rs145946881", "2", 136608746, "CT")]);
    expect(panel.rows.at(-1)?.issues).toContain("unexpected-allele");
    expect(panel.summary).toContain("gaps");
  });

  test("a reference allele mislabeled as a called alternate blocks the marker", () => {
    const calls = bitter("GG", "GA", "CC");
    calls[1].alt = "A,G";
    const [panel] = analyzeCombinations(calls);
    expect(panel.rows[1].issues).toContain("allele-conflict");
    expect(panel.rows[1].copies).toBeUndefined();
  });

  test("an isolated HERC2 call or a different rsID cannot substitute for a verified OCA2 genotype", () => {
    const herc2 = call("rs12913832", "15", 28120472, "AG", { assembly: "GRCh38" });
    const modifier = call("rs1800407", "15", 27985172, "CT", { assembly: "GRCh38", ref: "C" });
    expect(analyzeCombinations([herc2, modifier])[2].summary).toContain("modifier is present");
    for (const overrides of [
      { rsid: "rs999" },
      { ref: "G" },
      { assembly: undefined },
      { strand: undefined },
      { genotype: "--" },
    ]) {
      const panel = analyzeCombinations([herc2, { ...modifier, ...overrides }])[2];
      expect(panel.verified).toBe(1);
      expect(panel.summary).toContain("gaps");
    }
  });

  test("panel definitions stay consistent with shared single markers and allele sets", () => {
    for (const row of COMBINATIONS.flatMap((panel) => panel.markers)) {
      expect(row.alleles).toContain(row.target);
      expect(row.alleles).toContain(row.ref);
      const shared = TRAIT_RULES.find((rule) => rule.rsid === row.rsid);
      if (shared) {
        expect(row.positions).toEqual(shared.positions);
        expect(row.ref).toBe(shared.ref);
        expect([...row.alleles].sort()).toEqual([...shared.alleles].sort());
      }
    }
  });

  test("export preserves uncertainty, source evidence, zero copies and checklist version", () => {
    const csv = combinationCsv(analyzeCombinations(bitter("CC", "AA", "TT")));
    expect(csv.split("\r\n")).toHaveLength(11);
    expect(csv).toContain(",CC,G,0,");
    expect(csv).toContain(",missing,");
    expect(csv).toContain("https://pubmed.ncbi.nlm.nih.gov/15723792/");
    expect(csv).toContain(COMBINATIONS_VERSION);
  });
});
