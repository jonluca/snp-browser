import { expect, test } from "bun:test";
import { decodeGTEx, expressionCall, expressionLoci, expressionPanel } from "../src/utils/expression";
import type { UserGenotype } from "../src/types/snp";
import gtexData from "../src/data/expression/gtex.json";
import catalogue from "../src/data/expression/eqtl.json";

const gtex = decodeGTEx(gtexData);
const marker = { rsid: "rs12740374", chromosome: "1", position: 109274968, position37: 109817590, ref: "G", alt: "T" };
const call: UserGenotype = {
  rsid: marker.rsid,
  chromosome: "1",
  position: "109817590",
  assembly: "GRCh37",
  genotype: "GT",
  strand: "plus",
};

test("expression evidence maps exact calls on both assemblies and known strands", () => {
  expect(expressionLoci(marker)).toEqual(["GRCh38:1:109274968", "GRCh37:1:109817590"]);
  const verified = { status: "verified", genotype: "GT" };
  expect(expressionCall(marker, [call])).toEqual(verified);
  expect(expressionCall(marker, [call, { ...call, strand: "minus", genotype: "AC", ref: "C", alt: "A" }])).toEqual(
    verified,
  );
  expect(
    expressionCall(marker, [
      {
        ...call,
        rsid: "GRCh38:1:109274968:G:T",
        position: "109274968",
        assembly: "GRCh38",
        genotype: "G|T",
        alleles: ["G", "T"],
        ref: "G",
        alt: "T",
      },
    ]),
  ).toEqual(verified);
  expect(expressionCall(marker, [{ ...call, genotype: "GG" }])).toEqual({ status: "verified", genotype: "GG" });
});

test("expression markers guard unknown identity, incorrect alleles, conflicting repeats and no-calls", () => {
  expect(expressionCall(marker, []).status).toBe("missing");
  const invalid: Partial<UserGenotype>[] = [
    { strand: "unknown" },
    { assembly: undefined },
    { chromosome: "2" },
    { position: "109274968" },
    { rsid: "rs1" },
    { ref: "C" },
    { genotype: "GG", alt: "T" },
    { genotype: "GG", alleles: ["G", "T"] },
    { genotype: "TC" },
    { genotype: "--" },
    { genotype: "G" },
    { genotype: "G/G", alleles: ["GG"] },
  ];
  for (const patch of invalid) expect(expressionCall(marker, [call, { ...call, ...patch }]).status).toBe("unresolved");
  expect(expressionCall(marker, [call, { ...call, genotype: "TT" }]).status).toBe("unresolved");
  expect(expressionCall({ ...marker, position37: undefined }, [call]).status).toBe("unresolved");
});

test("real expression sources agree on variant identity and preserve distinct study effects", () => {
  const p = expressionPanel([gtex, catalogue]);
  expect(p.ids).toContain(marker.rsid);
  expect(p.loci).toContain("GRCh37:1:109817590");
  const sort1 = gtex.rows.find((row) => row.rsid === marker.rsid && row.gene === "SORT1" && row.tissue === "Liver");
  expect(sort1?.beta).toBeCloseTo(1.2832918167, 7);
  expect(sort1?.alt).toBe("T");
  const monocyte = catalogue.rows.find((r) => r.rsid === marker.rsid && r.dataset === "QTD000021");
  expect(monocyte?.gene).toBe("PSRC1");
  expect(monocyte?.beta).toBeCloseTo(0.842422, 6);
  expect(monocyte?.alt).toBe("T");
  const keys = new Set<string>();
  for (const { key, row } of p.rows) {
    const id = [key, row.dataset, row.geneId, row.tissue].join(":");
    if (keys.has(id)) throw new Error("Duplicate expression result " + id);
    keys.add(id);
    if (!(
      /^[ACGT]$/.test(row.ref) &&
      /^[ACGT]$/.test(row.alt) &&
      row.ref !== row.alt &&
      Number.isFinite(row.beta) &&
      row.p > 0 &&
      row.p <= 1 &&
      row.position > 0 &&
      row.gene &&
      row.tissue
    ))
      throw new Error("Invalid expression result " + id);
  }
});
