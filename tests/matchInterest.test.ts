import { expect, test } from "bun:test";
import type { MatchedSNP } from "../src/types/snp";
import { getMatchInterest } from "../src/utils/matchInterest";

function match(genotypeMagnitude?: number | null): MatchedSNP {
  return {
    rsid: "rs123",
    chromosome: "1",
    position: "100",
    genotype: "ag",
    snpData: { rsid: "rs123", content: "{{Rsnum|magnitude=8}}" },
    genotypeData: { id: "rs123(A;G)", snp_id: "rs123", genotype: "ag", content: "{{Genotype|summary=Unrated trait}}" },
    parsedData: { rsid: "rs123", rawContent: "", magnitude: 8, genotypeMagnitude },
  };
}

test("an unrated genotype does not inherit the variant score in displays, sorting or export", () => {
  expect(getMatchInterest(match(null))).toEqual({ value: undefined, label: "Genotype interest" });
  expect(getMatchInterest(match())).toEqual({ value: undefined, label: "Genotype interest" });
  expect(getMatchInterest(match(0))).toEqual({ value: 0, label: "Genotype interest" });
});

test("legacy genotype records use only their own article magnitude", () => {
  const record = match();
  record.genotypeData!.content = "{{Genotype|magnitude=3.5}}";
  expect(getMatchInterest(record)).toEqual({ value: 3.5, label: "Genotype interest" });
});

test("an unmatched variant score is explicitly scoped to the general variant", () => {
  const record = match();
  delete record.genotypeData;
  expect(getMatchInterest(record)).toEqual({ value: 8, label: "Variant interest" });
});
