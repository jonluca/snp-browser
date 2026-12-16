import { describe, expect, test } from "bun:test";
import { markers, samples, positions38 } from "../src/data/aadr.json";
import type { UserGenotype } from "../src/types/snp";
import { aadrIds, aadrLoci, compareAadr, aadrCsv, aadr38Count } from "../src/utils/aadr";

const first: UserGenotype = {
  rsid: "rs3094315",
  chromosome: "1",
  position: "752566",
  assembly: "GRCh37",
  genotype: "GA",
  strand: "plus",
};

describe("Allen Ancient DNA Resource", () => {
  test("sample order, exact V14 diploid calls and missing code survive the extraction", () => {
    expect(samples.map((s) => s.id)).toEqual([
      "Loschbour.DG",
      "Stuttgart.DG",
      "Ust_Ishim.DG",
      "Vindija.DG",
      "Denisova3.DG",
    ]);
    expect(new Set(aadrIds).size).toBe(2241);
    expect(new Set(aadrLoci).size).toBe(2241 + aadr38Count);
    expect(markers[0]).toEqual(["rs3094315", "1", "752566", "GA", "GA", "AA", "GG", "", "GA"]);
    expect(markers.find((m) => m[0] === "rs12913832")).toEqual([
      "rs12913832",
      "15",
      "28365618",
      "AG",
      "GG",
      "AA",
      "AA",
      "AA",
      "AA",
    ]);
    expect(
      markers.every(
        (row) =>
          row.length === 9 &&
          row.slice(4).every((gt) => !gt || (gt.length === 2 && gt.split("").every((c) => row[3].includes(c)))),
      ),
    ).toBe(true);
  });
  test("exact overlap, different genotype, and missing ancient calls stay distinct", () => {
    expect(compareAadr([first], 0)[0].status).toBe("Same pair");
    expect(compareAadr([first], 1)[0].status).toBe("Different pair");
    expect(compareAadr([first], 3)[0].status).toBe("No ancient call");
    expect(compareAadr([], 0)).toEqual([]);
  });
  test("aligns reverse strand, sorts bases and deduplicates equivalent calls", () => {
    const reverse = { ...first, strand: "minus" as const, genotype: "TC" };
    expect(compareAadr([first, reverse], 0).map((s) => s.status)).toEqual(["Same pair"]);
    expect(compareAadr([{ ...first, rsid: "GRCh37:1:752566:G:A", ref: "G", alt: "A" }], 0)[0].status).toBe("Same pair");
  });
  test("only a verified GRCh38 placement permits comparison", () => {
    const call: UserGenotype = {
      ...first,
      rsid: "rs12913832",
      chromosome: "15",
      position: "28120472",
      assembly: "GRCh38",
      genotype: "GG",
    };
    expect(aadr38Count).toBe(2221);
    expect(positions38.length).toBe(markers.length);
    expect(compareAadr([{ ...first, assembly: "GRCh38", position: "817186" }], 0)[0].status).toBe("Same pair");
    expect(
      compareAadr(
        [{ ...first, rsid: "rs201740699", chromosome: "8", position: "100288380", assembly: "GRCh38", genotype: "GG" }],
        0,
      )[0].status,
    ).toBe("Unresolved");
    expect(compareAadr([call], 0)[0].status).toBe("Same pair");
    expect(compareAadr([{ ...call, position: "28365618" }], 0)[0].status).toBe("Unresolved");
    expect(aadrCsv(compareAadr([call], 0), 0)).toContain("rs12913832,15,28365618,GG,GG,Same pair");
  });

  test("one conflict removes a site from both comparison counts, in any order", () => {
    for (const conflict of [
      { position: "2" },
      { rsid: "rs999999999" },
      { genotype: "GG" },
      { assembly: "GRCh38" as const },
    ]) {
      for (const calls of [
        [first, { ...first, ...conflict }],
        [{ ...first, ...conflict }, first],
      ]) {
        expect(compareAadr(calls, 0).map((x) => x.status)).toEqual(["Unresolved"]);
      }
    }
  });
  test("refuses to guess with missing or incompatible calls, orientation, coordinates and builds", () => {
    for (const change of [
      { assembly: undefined },
      { strand: undefined },
      { genotype: "--" },
      { genotype: "G" },
      { genotype: "GT" },
      { alleles: ["GA", "A"] },
      { alt: "G" },
      { ref: "C" },
      { chromosome: "2" },
    ])
      expect(compareAadr([{ ...first, ...change }], 0)[0].status).toBe("Unresolved");
  });
});
