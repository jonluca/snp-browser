import { expect, test } from "bun:test";
import type { AnnotationEvidence } from "../src/types/annotations";
import { explainClinvarReview, formatAlleleFrequency, interpretEvidence } from "../src/utils/evidenceInterpretation";

function evidence(overrides: Partial<AnnotationEvidence> = {}): AnnotationEvidence {
  return {
    id: "fixture",
    source: "clinvar",
    scope: "allele",
    matchType: "locus",
    title: "Source title",
    url: "https://example.com",
    fields: {},
    ...overrides,
  };
}

test("frequency conversion counts allele copies and preserves very small nonzero values", () => {
  expect(formatAlleleFrequency("0.005")).toBe("0.5% · about 1 in 200 sampled alleles");
  expect(formatAlleleFrequency(1)).toBe("100% · all sampled alleles");
  expect(formatAlleleFrequency(0)).toBe("0% reported in this sample");
  expect(formatAlleleFrequency("1e-10")).toStartWith("1.00e-8%");
  expect(formatAlleleFrequency(Number.MIN_VALUE)).not.toContain("Infinity");
  for (const value of [undefined, "", " ", "0.1,0.2", "5%", "<0.001", "1e-400", -1, 1.01, NaN, Infinity]) {
    expect(formatAlleleFrequency(value)).toBeUndefined();
  }
});

test("frequency does not mix joint counts with overall frequency or infer people", () => {
  const result = interpretEvidence(
    evidence({ source: "gnomad", fields: { AF_joint: 0.005, AC: 99, AN: 100, AC_joint: 1, AN_joint: 200 } }),
  );
  expect(result.headline).toContain("0.5%");
  expect(result.detail).toContain("1 alternate copy among 200 measured alleles in the joint dataset");
  expect(result.detail).toContain("not a count of people");
  expect(result.explanation).toContain("rarity alone does not mean");
  const noMeasured = interpretEvidence(evidence({ source: "gnomad", fields: { AF: 0, AN: 0, AC: 0 } }));
  expect(noMeasured.headline).not.toContain("0%");
  expect(noMeasured.detail).toBeUndefined();
  expect(interpretEvidence(evidence({ source: "gnomad", fields: { AF: 0.1, AC: 11, AN: 10 } })).detail).toBeUndefined();
});

test("failed population quality filters remain prominent", () => {
  const result = interpretEvidence(evidence({ source: "gnomad", fields: { AF: 0.01, FILTER: "RF" } }));
  expect(result.evidence).toBe("Source quality flag: RF");
});

test("ClinVar review distinguishes expert review, agreement, conflicts, and missing criteria", () => {
  expect(explainClinvarReview("practice_guideline")).toStartWith("4 of 4");
  expect(explainClinvarReview("reviewed by expert panel")).toStartWith("3 of 4");
  expect(explainClinvarReview("criteria_provided,_multiple_submitters,_no_conflicts")).toStartWith("2 of 4");
  expect(explainClinvarReview("criteria provided, conflicting classifications")).toContain("Submitters disagree");
  expect(explainClinvarReview("criteria provided, single submitter")).toStartWith("1 of 4");
  expect(explainClinvarReview("no assertion criteria provided")).toStartWith("0 of 4");
  expect(explainClinvarReview("no classification for the individual variant")).toContain("only as part of");
  expect(explainClinvarReview("some expert panel wording")).toContain("unavailable");
  expect(explainClinvarReview(undefined)).toContain("unavailable");
});

test("ClinVar clinical interpretation is based on structured classification, never title or summary", () => {
  expect(interpretEvidence(evidence({ title: "Pathogenic", summary: "A dangerous condition" })).headline).toBe(
    "Clinical classification unavailable",
  );
  expect(interpretEvidence(evidence({ fields: { CLNSIG: "Pathogenic/Likely_pathogenic" } })).headline).toBe(
    "Potential clinical relevance",
  );
  expect(interpretEvidence(evidence({ fields: { CLNSIG: "Benign/Likely_benign" } })).headline).toContain(
    "Evidence against",
  );
  expect(interpretEvidence(evidence({ fields: { CLNSIG: "Uncertain_significance" } })).headline).toBe(
    "Health effect is uncertain",
  );
  expect(interpretEvidence(evidence({ fields: { CLNSIG: "Pathogenic/Benign" } })).headline).not.toBe(
    "Potential clinical relevance",
  );
  expect(interpretEvidence(evidence({ fields: { CLNSIG: "not pathogenic" } })).headline).not.toBe(
    "Potential clinical relevance",
  );
  expect(
    interpretEvidence(
      evidence({ fields: { CLNSIG: "Pathogenic" }, reviewStatus: "criteria provided, conflicting classifications" }),
    ).headline,
  ).toBe("Interpretations disagree");
});

test("clinical relevance stays separate from source allele applicability", () => {
  const source = evidence({ fields: { CLNSIG: "Pathogenic" } });
  expect(interpretEvidence(source).applicability).toContain("does not confirm");
  expect(interpretEvidence({ ...source, matchType: "allele" }).applicability).toContain("matches a called allele");
  expect(interpretEvidence({ ...source, matchType: "unresolved" }).applicability).toContain("unresolved");
  expect(interpretEvidence({ ...source, matchType: "gene" }).applicability).toContain("context for the gene");
});

test("source cards use the same conservative clinical gate as result priorities", () => {
  const conflict = interpretEvidence(evidence({ fields: { CLNSIG: "Pathogenic", CLNSIGCONF: "Benign(2)" } }));
  expect(conflict.headline).toBe("Interpretations disagree");
  const noIndividual = interpretEvidence(
    evidence({
      fields: { CLNSIG: "Pathogenic" },
      reviewStatus: "no classification for the individual variant",
    }),
  );
  expect(noIndividual.headline).toBe("No individual clinical classification established");
  const explicit = interpretEvidence(
    evidence({ fields: { GermlineClassification: "Uncertain significance", CLNSIG: "Pathogenic" } }),
  );
  expect(explicit.headline).toBe("Health effect is uncertain");
  const legacy = interpretEvidence(evidence({ fields: { ClinicalSignificance: "Pathogenic", CLNSIG: "Benign" } }));
  expect(legacy.headline).toContain("Evidence against");
});

test("GWAS never treats P-values or combined OR/beta as personal risk", () => {
  const result = interpretEvidence(evidence({ source: "gwas", fields: { "P-VALUE": "1e-12", "OR or BETA": "1.2" } }));
  expect(result.evidence).toContain("P = 1.00e-12");
  expect(result.explanation).toContain("not how large the effect is");
  expect(result.detail).toContain("combines odds ratios and beta");
  expect(interpretEvidence(evidence({ source: "gwas", fields: { "Odds ratio": 1.2 } })).detail).toContain(
    "not an absolute probability",
  );
  expect(interpretEvidence(evidence({ source: "gwas", fields: { "P-value": 0 } })).evidence).toContain(
    "exact precision unavailable",
  );
  for (const p of [-0.1, 1.1, "<1e-9", "", "1e-4,1e-7"]) {
    expect(interpretEvidence(evidence({ source: "gwas", fields: { "P-value": p } })).evidence).toContain("unavailable");
  }
});

test("gene-drug and computational context do not become personal recommendations", () => {
  const cpic = interpretEvidence(
    evidence({ source: "cpic", scope: "gene", matchType: "gene", fields: { cpiclevel: "A", provisional: "true" } }),
  );
  expect(cpic.evidence).toBe("CPIC source level A · provisional assessment");
  expect(cpic.explanation).toContain("may not establish");
  expect(cpic.detail).toContain("not a rating of your personal response");
  expect(interpretEvidence(evidence({ source: "ensembl", fields: { IMPACT: "HIGH" } })).explanation).toContain(
    "does not by itself prove",
  );
});

test("CPIC records without prescribing recommendations do not imply a guideline exists", () => {
  const result = interpretEvidence(
    evidence({
      source: "cpic",
      scope: "gene",
      matchType: "gene",
      gene: "APOE",
      fields: { cpiclevel: "D", drugname: "atorvastatin", guidelineurl: null, usedforrecommendation: "No" },
    }),
  );
  expect(result.evidence).toBe("CPIC source level D");
  expect(result.explanation).toContain("applicable prescribing guidance, if available");
  expect(result.explanation).not.toContain("its guideline");
  expect(result.detail).toContain("source marks this record as not used for recommendations");
  expect(interpretEvidence(evidence({ source: "cpic", fields: {} })).detail).not.toContain(
    "not used for recommendations",
  );
});

test("compound ClinVar classifications retain pathogenic significance and medication context", () => {
  const result = interpretEvidence(evidence({ fields: { CLNSIG: "Pathogenic;drug_response" } }));
  expect(result.headline).toBe("Potential clinical relevance");
  expect(result.explanation).toContain("also annotates drug response");
  expect(result.explanation).toContain("this record is not a diagnosis");
  expect(interpretEvidence(evidence({ fields: { CLNSIG: "drug_response" } })).headline).toBe(
    "May matter for a particular medication",
  );
  const uncertain = interpretEvidence(evidence({ fields: { CLNSIG: "Uncertain_significance;drug_response" } }));
  expect(uncertain.headline).toBe("Health effect is uncertain");
  const lowPenetrance = interpretEvidence(evidence({ fields: { CLNSIG: "Pathogenic,_low_penetrance" } }));
  expect(lowPenetrance.headline).toBe("Potential clinical relevance");
  expect(lowPenetrance.explanation).toContain("not mean all carriers develop the condition");
});
