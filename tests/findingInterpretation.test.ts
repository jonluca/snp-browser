import { expect, test } from "bun:test";
import type { AnnotationEvidence, AnnotationMatchSummary } from "../src/types/annotations";
import type { MatchedSNP } from "../src/types/snp";
import {
  addAnnotationInterpretation,
  clinicalClassification,
  getMagnitudeMeaning,
  getMatchInterpretation,
} from "../src/utils/findingInterpretation";

function annotation(overrides: Partial<AnnotationEvidence> = {}): AnnotationEvidence {
  return {
    id: "one",
    source: "clinvar",
    rsid: "rs123",
    assembly: "GRCh38",
    chromosome: "1",
    position: 100,
    ref: "A",
    alt: "G",
    scope: "allele",
    title: "Synthetic classification",
    url: "https://www.ncbi.nlm.nih.gov/clinvar/",
    fields: { CLNSIG: "Pathogenic" },
    matchType: "allele",
    reviewStatus: "reviewed by expert panel",
    ...overrides,
  };
}

function match(annotations: AnnotationEvidence[] = [], overrides: Partial<MatchedSNP> = {}): MatchedSNP {
  return {
    rsid: "rs123",
    assembly: "GRCh38",
    chromosome: "1",
    position: "100",
    genotype: "AG",
    strand: "plus",
    snpData: { rsid: "rs123", content: "" },
    parsedData: { rsid: "rs123", rawContent: "" },
    annotations,
    ...overrides,
  };
}

function summary(annotations: AnnotationEvidence[]): AnnotationMatchSummary {
  const result: AnnotationMatchSummary = { sources: [], count: 0, alleleCount: 0, unresolvedCount: 0, genes: [] };
  for (const row of annotations) {
    if (!result.sources.includes(row.source)) result.sources.push(row.source);
    result.count++;
    if (row.matchType === "allele") result.alleleCount++;
    if (row.matchType === "unresolved") result.unresolvedCount++;
    addAnnotationInterpretation(result, row);
  }
  return result;
}

test("called pathogenic and likely pathogenic alleles prompt conditional professional review", () => {
  for (const classification of ["Pathogenic", "Likely_pathogenic", "Pathogenic/Likely pathogenic"]) {
    const result = getMatchInterpretation(match([annotation({ fields: { CLNSIG: classification } })]));
    expect(result.priority).toBe("review");
    expect(result.sortRank).toBe(0);
    expect(result.evidenceLabel).toBe("ClinVar · expert panel");
    expect(result.nextStep).toContain("clinical testing");
    expect(result.nextStep).toContain("inheritance");
    expect(result.limitations.join(" ")).toContain("not a diagnosis");
  }
});

test("classification is taken from germline fields, never free text, somatic impact or predictions", () => {
  for (const fields of [
    {},
    { summary: "Pathogenic" },
    { OncogenicityClassification: "Pathogenic" },
    { SomaticClinicalImpact: "Pathogenic" },
    { ClinicalSignificance: "Pathogenic", GermlineClassification: "Uncertain significance" },
    { CLNSIG: "Pathogenic", GermlineClassification: "Benign" },
  ]) {
    expect(
      getMatchInterpretation(match([annotation({ fields, title: "Pathogenic", summary: "Pathogenic" })])).priority,
    ).not.toBe("review");
  }
  expect(
    getMatchInterpretation(match([annotation({ fields: { ClinicalSignificance: "Likely pathogenic" } })])).priority,
  ).toBe("review");
});

test("benign, negated and qualified terms cannot produce pathogenic substring false positives", () => {
  for (const classification of [
    "Benign",
    "Likely benign",
    "Not pathogenic",
    "Non-pathogenic",
    "Not likely pathogenic",
    "Pathogenicity not established",
    "Likely pathogenicity",
    "Pathogenic; unknown classification",
    "Pathogenic/Benign",
  ]) {
    expect(getMatchInterpretation(match([annotation({ fields: { CLNSIG: classification } })])).priority).not.toBe(
      "review",
    );
  }
});

test("independent pathogenic findings remain visible alongside other conditions and haplotypes in any record order", () => {
  const pathogenic = annotation({ fields: { CLNSIG: "Pathogenic", CLNDN: "Condition A" } });
  for (const overrides of [
    { fields: { CLNSIG: "Uncertain_significance", CLNDN: "Condition B" } },
    { fields: { CLNSIG: "Conflicting_classifications_of_pathogenicity", CLNDN: "Condition B" } },
    { fields: { CLNSIG: "Pathogenic/Uncertain significance", CLNDN: "Condition B" } },
    { fields: { CLNSIG: "Benign", CLNDN: "Condition B" } },
    {
      fields: { CLNSIG: "Pathogenic", CLNDN: "Haplotype condition B" },
      reviewStatus: "no classification for the individual variant",
    },
  ]) {
    const other = annotation({ id: "other", ...overrides });
    for (const records of [
      [pathogenic, other],
      [other, pathogenic],
    ]) {
      const result = getMatchInterpretation(match(records));
      expect(result.priority).toBe("review");
      expect(result.label).toBe("Review with a professional");
      expect(result.sortRank).toBe(0);
      expect(result.evidenceLabel).toBe("ClinVar · expert panel");
      expect(result.limitations.join(" ")).toContain("different conditions or allele combinations");
      expect(result.reason).not.toContain("classifications disagree");
      expect(summary(records).interpretation?.clinvarPathogenic).toBe(1);
      expect(getMatchInterpretation(match([], { annotationSummary: summary(records) }))).toEqual(result);
    }
  }
});

test("uncertain or conflicting records alone need clarification without creating an independent pathogenic finding", () => {
  for (const classification of [
    "Uncertain significance",
    "Conflicting classifications of pathogenicity",
    "Pathogenic/Uncertain significance",
    "Pathogenic/Benign",
  ]) {
    const record = annotation({ fields: { CLNSIG: classification } });
    const result = getMatchInterpretation(match([record]));
    expect(result.priority).toBe("research");
    expect(result.label).toBe("Needs clarification");
    expect(summary([record]).interpretation?.clinvarPathogenic).toBeUndefined();
  }
});

test("documented ClinVar companion annotations preserve the pathogenic classification with relevant context", () => {
  for (const classification of [
    "Pathogenic; drug response",
    "Likely_pathogenic;_drug_response",
    "Pathogenic; association",
    "Pathogenic; protective",
    "Pathogenic; affects",
    "Pathogenic; other",
    "Pathogenic, low penetrance",
    "Likely pathogenic, low penetrance; drug response",
  ]) {
    const record = annotation({ fields: { CLNSIG: classification } });
    const result = getMatchInterpretation(match([record]));
    expect(result.priority).toBe("review");
    expect(summary([record]).interpretation?.clinvarPathogenic).toBe(1);
    expect(getMatchInterpretation(match([], { annotationSummary: summary([record]) }))).toEqual(result);
    if (/drug[_ ]response/.test(classification))
      expect(result.limitations.join(" ")).toContain("medication choice or dose");
    if (classification.includes("low penetrance"))
      expect(result.limitations.join(" ")).toContain("some people carrying the allele do not develop");
  }
  for (const classification of [
    "drug response",
    "association; other",
    "Pathogenic; drug response; Uncertain significance",
    "Pathogenic; drug response; Benign",
    "Not pathogenic; drug response",
  ]) {
    expect(getMatchInterpretation(match([annotation({ fields: { CLNSIG: classification } })])).priority).not.toBe(
      "review",
    );
  }
});

test("VCF conflict fields and conflicting review status override a pathogenic label", () => {
  for (const overrides of [
    { fields: { CLNSIG: "Pathogenic", CLNSIGCONF: "Benign(1)|Uncertain_significance(2)" } },
    { reviewStatus: "criteria provided, conflicting classifications" },
    { reviewStatus: "criteria provided, conflicting interpretations" },
  ]) {
    const result = getMatchInterpretation(match([annotation(overrides)]));
    expect(result.priority).toBe("research");
    expect(result.evidenceLabel).toBe("ClinVar · conflicting evidence");
  }
  expect(
    getMatchInterpretation(match([annotation({ fields: { CLNSIG: "Pathogenic", CLNSIGCONF: "." } })])).priority,
  ).toBe("review");
});

test("a haplotype-only or unclassified record is not relabeled as a variant of uncertain significance", () => {
  for (const reviewStatus of [
    "no classification for the individual variant",
    "no assertion for the individual variant",
    "no classification provided",
    "no assertion provided",
  ]) {
    const result = getMatchInterpretation(match([annotation({ reviewStatus })]));
    expect(result.priority).toBe("context");
    expect(result.evidenceLabel).toBe("ClinVar · no individual classification");
    expect(result.reason).not.toContain("uncertain significance");
  }
});

test("locus, gene, unresolved and non-ClinVar records cannot create a clinical priority", () => {
  for (const overrides of [
    { matchType: "locus" as const },
    { matchType: "unresolved" as const },
    { matchType: "gene" as const, scope: "gene" as const },
    { scope: "variant" as const },
    { source: "gnomad" as const },
    { source: "ensembl" as const },
  ])
    expect(getMatchInterpretation(match([annotation(overrides)])).priority).toBe("context");

  const result = getMatchInterpretation(
    match([annotation({ matchType: "locus" }), annotation({ id: "gnomad", source: "gnomad" })]),
  );
  expect(result.reason).toContain("has not been confirmed");
  expect(result.matchLabel).toBe("Clinical allele not confirmed");
});

test("conflicting upload identity and missing build or strand block even an existing clinical summary", () => {
  const annotations = [annotation()];
  const compact = summary(annotations);
  for (const change of [
    { annotationSummary: { ...compact, ambiguous: true } },
    { assembly: undefined },
    { strand: "unknown" as const },
    { chromosome: "" },
    { position: "" },
    { genotype: "NN" },
    { genotype: "" },
    { alleles: ["A", "N"] },
  ]) {
    expect(getMatchInterpretation(match([], { annotationSummary: compact, ...change })).priority).toBe("context");
  }
});

test("compact worker signals and full annotations produce the same interpretation", () => {
  for (const annotations of [
    [annotation()],
    [annotation(), annotation({ id: "uncertain", fields: { CLNSIG: "Uncertain significance" } })],
    [annotation({ matchType: "unresolved" })],
    [annotation({ source: "cpic", scope: "gene", matchType: "gene", reviewStatus: "A" })],
  ]) {
    expect(getMatchInterpretation(match([], { annotationSummary: summary(annotations) }))).toEqual(
      getMatchInterpretation(match(annotations)),
    );
  }
});

test("summary size is bounded and review labels use the least reviewed pathogenic record", () => {
  const records = Array.from({ length: 250 }, (_, index) =>
    annotation({
      id: `row${index}`,
      title: "Private large source text".repeat(500),
      fields: { CLNSIG: "Pathogenic", extra: "Long article".repeat(500) },
    }),
  );
  records.push(annotation({ id: "limited", reviewStatus: "no assertion criteria provided" }));
  const compact = summary(records);
  expect(JSON.stringify(compact.interpretation).length).toBeLessThan(150);
  expect(compact.interpretation?.clinvarPathogenic).toBe(251);
  const result = getMatchInterpretation(match([], { annotationSummary: compact }));
  expect(result.priority).toBe("review");
  expect(result.evidenceLabel).toBe("ClinVar · limited review");
  expect(result.evidenceDetail).toContain("least reviewed");
});

test("source review levels distinguish consensus from conflicting or unfamiliar compound statuses", () => {
  for (const [reviewStatus, reviewLevel] of [
    ["practice guideline", 4],
    ["reviewed by expert panel", 3],
    ["criteria_provided,_multiple_submitters,_no_conflicts", 2],
    ["criteria provided, single submitter", 1],
    ["unknown: criteria provided, single submitter", 0],
    ["no assertion criteria provided", 0],
  ] as const)
    expect(clinicalClassification(annotation({ reviewStatus })).reviewLevel).toBe(reviewLevel);
});

test("genotype editorial interest can prioritize reading but never assigns clinical importance", () => {
  const genotypeData = {
    id: "rs123(A;G)",
    snp_id: "rs123",
    genotype: "AG",
    content: "{{Genotype|magnitude=4.5|repute=Bad}}",
  };
  const result = getMatchInterpretation(match([], { genotypeData }));
  expect(result.priority).toBe("research");
  expect(result.sortRank).toBe(1);
  expect(result.reason).toContain("4.5");
  expect(result.reason).toContain("editorial interest");
  expect(result.evidenceDetail).toContain("does not establish clinical actionability");
  expect(
    getMatchInterpretation(match([], { genotypeData, annotationSummary: { ...summary([]), ambiguous: true } }))
      .priority,
  ).toBe("context");
});

test("variant magnitude fallback, repute, missing magnitude and nonfinite magnitude cannot set personal priority", () => {
  const parsedData = { rsid: "rs123", rawContent: "", magnitude: 9, repute: "Bad" };
  const genotypeData = {
    id: "rs123(A;G)",
    snp_id: "rs123",
    genotype: "AG",
    content: "{{Genotype|summary=No magnitude}}",
  };
  expect(getMatchInterpretation(match([], { parsedData })).priority).toBe("context");
  expect(getMatchInterpretation(match([], { parsedData, genotypeData })).priority).toBe("context");
  expect(
    getMatchInterpretation(match([], { parsedData: { ...parsedData, genotypeMagnitude: null }, genotypeData }))
      .priority,
  ).toBe("context");
  expect(
    getMatchInterpretation(
      match([], { parsedData: { ...parsedData, genotypeMagnitude: Number.POSITIVE_INFINITY }, genotypeData }),
    ).priority,
  ).toBe("context");
  expect(getMagnitudeMeaning(Number.NaN)).toBe("Not rated by SNPedia.");
  expect(getMagnitudeMeaning(1)).toContain("does not establish");
  expect(getMagnitudeMeaning(4)).toContain("not a measure of disease risk");
});

test("gene-level medication guidance remains context and does not infer a phenotype", () => {
  const result = getMatchInterpretation(
    match([
      annotation({
        source: "cpic",
        scope: "gene",
        matchType: "gene",
        reviewStatus: "A",
        fields: { cpiclevel: "A", usedforrecommendation: "true" },
      }),
    ]),
  );
  expect(result.priority).toBe("context");
  expect(result.reason).toContain("does not establish your medication response");
  expect(result.limitations.join(" ")).toContain("does not determine your drug-response phenotype");
});
