import type { AnnotationEvidence, AnnotationInterpretationSummary, AnnotationMatchSummary } from "../types/annotations";
import type { MatchedSNP } from "../types/snp";
import { extractMagnitude } from "./snpediaFields";
import { normalizeAssembly, normalizeChromosome, normalizePosition } from "./variantIdentity";

export type ReviewPriority = "review" | "research" | "context";

export interface FindingInterpretation {
  priority: ReviewPriority;
  label: string;
  reason: string;
  nextStep: string;
  evidenceLabel: string;
  evidenceDetail: string;
  matchLabel: string;
  limitations: string[];
  /** Lower numbers appear first. This is a reading order, not a medical severity score. */
  sortRank: number;
}

const normalizeKey = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
const normalizeValue = (value: string) => value.toLowerCase().replace(/_/g, " ").replace(/\s+/g, " ").trim();

function fieldValues(annotation: AnnotationEvidence, keys: string[]): string[] {
  return Object.entries(annotation.fields)
    .filter(([key, value]) => keys.includes(normalizeKey(key)) && typeof value === "string" && value.trim())
    .map(([, value]) => normalizeValue(String(value)));
}

export function clinicalClassification(annotation: AnnotationEvidence) {
  // Explicit germline fields take precedence over legacy/general classifications.
  // Titles, condition names, somatic impact and prediction text cannot establish pathogenicity.
  const germline = fieldValues(annotation, ["germlineclassification"]);
  const vcf = fieldValues(annotation, ["clnsig"]);
  const values = germline.length ? germline : vcf.length ? vcf : fieldValues(annotation, ["clinicalsignificance"]);
  const terms = values.flatMap((value) =>
    value
      .replace(/\b(pathogenic|likely pathogenic),\s*low penetrance\b/g, "$1 low penetrance")
      .split(/[/|,;]/)
      .map((term) => term.trim()),
  );
  const pathogenicTerms = [
    "pathogenic",
    "likely pathogenic",
    "pathogenic low penetrance",
    "likely pathogenic low penetrance",
  ];
  const pathogenic = terms.some((term) => pathogenicTerms.includes(term));
  const benign = terms.some((term) => ["benign", "likely benign", "not pathogenic", "non-pathogenic"].includes(term));
  const review = normalizeValue(
    annotation.reviewStatus || fieldValues(annotation, ["clnrevstat", "reviewstatus"])[0] || "",
  );
  const conflictValues = fieldValues(annotation, ["clnsigconf"]).filter(
    (value) => ![".", "-", "0", "none", "not provided", "na", "n/a"].includes(value),
  );
  const conflicting =
    values.some((value) => /\bconflict(?:ing|s)?\b/.test(value)) ||
    /\bconflict(?:ing|s)?\b/.test(review.replace(/\bno conflicts\b/g, "")) ||
    (pathogenic && benign) ||
    conflictValues.length > 0;
  const uncertain = values.some((value) => /\buncertain significance\b|\bvus\b/.test(value));
  const unclassified =
    /\bno (?:assertion|classification) provided\b|\bno (?:assertion|classification) for (?:the )?individual variant\b/.test(
      review,
    );
  // ClinVar appends non-ACMG/ClinGen annotations (e.g. "Pathogenic; drug response")
  // without treating them as classification conflicts. Only documented terms
  // can accompany a pathogenic assertion; unknown qualifiers remain context.
  // https://www.ncbi.nlm.nih.gov/clinvar/docs/clinsig/
  const companionTerms = ["drug response", "association", "protective", "affects", "other"];
  const supportedPathogenic =
    pathogenic && terms.every((term) => pathogenicTerms.includes(term) || companionTerms.includes(term));
  const reviewLevel: 0 | 1 | 2 | 3 | 4 =
    review === "practice guideline"
      ? 4
      : review === "reviewed by expert panel"
        ? 3
        : review.replace(/,\s*/g, ", ") === "criteria provided, multiple submitters, no conflicts"
          ? 2
          : review.replace(/,\s*/g, ", ") === "criteria provided, single submitter"
            ? 1
            : 0;
  return {
    raw: values.join("; ") || undefined,
    pathogenic: supportedPathogenic && !uncertain && !conflicting && !unclassified,
    drugResponse: terms.includes("drug response"),
    lowPenetrance: terms.some((term) => term.endsWith(" low penetrance")),
    benign,
    conflicting,
    uncertain,
    unclassified,
    reviewLevel,
  };
}

/** Called once per deduplicated reference record by the worker's summary-only path. */
export function addAnnotationInterpretation(summary: AnnotationMatchSummary, annotation: AnnotationEvidence): void {
  if (annotation.source !== "clinvar" && annotation.source !== "cpic" && annotation.source !== "clinpgx") return;
  const signals = (summary.interpretation ??= {});
  if ((annotation.source === "cpic" || annotation.source === "clinpgx") && annotation.matchType === "gene") {
    signals.geneDrugContext = true;
  }
  if (annotation.source !== "clinvar") return;
  const classification = clinicalClassification(annotation);
  if (annotation.matchType !== "allele" || annotation.scope !== "allele") {
    if (classification.pathogenic) signals.clinvarUnmatchedPathogenic = true;
    return;
  }
  if (classification.uncertain) signals.clinvarUncertain = true;
  if (classification.conflicting) signals.clinvarConflicting = true;
  if (classification.benign) signals.clinvarBenign = true;
  if (classification.unclassified) signals.clinvarUnclassified = true;
  if (classification.pathogenic) {
    if (classification.drugResponse) signals.clinvarDrugResponse = true;
    if (classification.lowPenetrance) signals.clinvarLowPenetrance = true;
    signals.clinvarPathogenic = (signals.clinvarPathogenic ?? 0) + 1;
    signals.clinvarReviewLevel = Math.min(signals.clinvarReviewLevel ?? 4, classification.reviewLevel) as
      0 | 1 | 2 | 3 | 4;
  }
}

function summarize(match: MatchedSNP): AnnotationMatchSummary | undefined {
  if (match.annotationSummary?.interpretation) return match.annotationSummary;
  const annotations = match.annotations ?? match.snpData.annotations;
  if (!annotations?.length) return match.annotationSummary;
  const summary: AnnotationMatchSummary = { sources: [], count: 0, alleleCount: 0, unresolvedCount: 0, genes: [] };
  const seen = new Set<string>();
  for (const annotation of annotations) {
    const key = `${annotation.source}:${annotation.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    summary.count++;
    if (!summary.sources.includes(annotation.source)) summary.sources.push(annotation.source);
    if (annotation.matchType === "allele") summary.alleleCount++;
    if (annotation.matchType === "unresolved") summary.unresolvedCount++;
    addAnnotationInterpretation(summary, annotation);
  }
  summary.ambiguous = match.annotationSummary?.ambiguous;
  return summary;
}

export function getMagnitudeMeaning(magnitude?: number): string {
  if (magnitude === undefined || !Number.isFinite(magnitude)) return "Not rated by SNPedia.";
  return magnitude >= 3
    ? "Higher editorial interest in SNPedia; this is not a measure of disease risk or severity."
    : "Lower editorial interest in SNPedia; this does not establish that a variant is harmless.";
}

function evidenceSupport(
  signals: AnnotationInterpretationSummary,
): Pick<FindingInterpretation, "evidenceLabel" | "evidenceDetail"> {
  const level = signals.clinvarReviewLevel ?? 0;
  const labels = [
    "ClinVar · limited review",
    "ClinVar · single submitter",
    "ClinVar · multiple submitters",
    "ClinVar · expert panel",
    "ClinVar · practice guideline",
  ];
  const detail = [
    "Review criteria are absent or not recognized in the loaded record. Check the original submission and its date.",
    "A single submitter supplied classification criteria. Independent agreement is not established by this status.",
    "Multiple submitters supplied criteria and agree on the classification in the loaded record.",
    "The loaded classification was reviewed by an expert panel.",
    "The loaded classification comes from a practice guideline.",
  ];
  return {
    evidenceLabel: labels[level],
    evidenceDetail: `${detail[level]}${(signals.clinvarPathogenic ?? 0) > 1 ? " The label reflects the least reviewed of the matched pathogenic records." : ""} Review status describes the classification, not your chance of developing a condition.`,
  };
}

export function getMatchInterpretation(match: MatchedSNP): FindingInterpretation {
  const summary = summarize(match);
  const signals = summary?.interpretation ?? {};
  const hasGenotype = Boolean(match.genotypeData);
  const magnitude = hasGenotype
    ? match.parsedData.genotypeMagnitude === undefined
      ? extractMagnitude(match.genotypeData!.content)
      : (match.parsedData.genotypeMagnitude ?? undefined)
    : undefined;
  const ambiguous = Boolean(match.ambiguous || summary?.ambiguous);
  const calledBasesKnown = match.alleles
    ? match.alleles.length > 0 && match.alleles.every((allele) => /^[ACGT]+$/i.test(allele))
    : /^[ACGT]{1,2}$/i.test(match.genotype);
  const identityKnown = Boolean(
    normalizeAssembly(match.assembly) &&
    normalizeChromosome(match.chromosome) &&
    normalizePosition(match.position) &&
    (match.strand === "plus" || match.strand === "minus") &&
    calledBasesKnown,
  );
  const conflicts = Boolean(signals.clinvarConflicting);
  const uncertain = Boolean(signals.clinvarUncertain);
  const matchLabel = ambiguous
    ? "Conflicting uploaded calls"
    : summary?.alleleCount
      ? "Called allele matched"
      : hasGenotype
        ? "SNPedia genotype matched"
        : summary?.unresolvedCount
          ? "Allele match unresolved"
          : "Variant context only";
  const limitations: string[] = [];
  if (ambiguous) limitations.push("Conflicting calls or coordinates prevent a reliable personal interpretation.");
  if (summary?.unresolvedCount)
    limitations.push(
      "Some reference records could not be matched to a called allele; check genome build, strand and coordinates.",
    );
  if (signals.geneDrugContext)
    limitations.push(
      "CPIC / ClinPGx gene evidence does not determine your drug-response phenotype or recommend a medication change.",
    );
  if (magnitude !== undefined)
    limitations.push(
      "SNPedia magnitude measures editorial interest, not clinical severity, certainty or absolute risk.",
    );
  const base: FindingInterpretation = {
    priority: "context",
    label: "Background context",
    reason: "The loaded evidence does not establish a clinically important finding for your called genotype.",
    nextStep:
      "Use the source details to learn about this variant. This result alone does not call for a health change.",
    evidenceLabel: summary?.sources.includes("clinvar")
      ? "ClinVar · context only"
      : hasGenotype
        ? "SNPedia · community evidence"
        : "Reference context",
    evidenceDetail: hasGenotype
      ? "A matching genotype article can describe traits and published associations; its rating is not a clinical assessment."
      : "A variant or gene reference alone does not measure your personal risk. Absence of a flag does not establish a negative clinical result.",
    matchLabel,
    limitations,
    sortRank: 2,
  };
  if (ambiguous)
    return {
      ...base,
      reason:
        "This upload contains conflicting calls or coordinates for this variant, so its importance cannot be assigned reliably.",
      nextStep: "Check the original file and conflicting calls before interpreting this variant.",
    };
  // Each record must independently pass the classification gate. A qualifying
  // finding is not erased by another condition's benign or unresolved record.
  if (signals.clinvarPathogenic && summary?.alleleCount && identityKnown)
    return {
      ...base,
      priority: "review",
      label: "Review with a professional",
      reason:
        "A called allele matches a ClinVar record classified as pathogenic or likely pathogenic. It may matter depending on the condition and inheritance pattern.",
      nextStep:
        "Discuss this record with a qualified clinician or genetic counselor. Confirm the call with clinical testing and review inheritance, symptoms and family history before acting.",
      ...evidenceSupport(signals),
      limitations: [
        ...limitations,
        "A pathogenic classification is not a diagnosis. One copy can indicate carrier status for a recessive condition; penetrance and personal context also matter.",
        ...(signals.clinvarDrugResponse
          ? [
              "The source also includes a drug-response annotation; that label alone does not determine medication choice or dose.",
            ]
          : []),
        ...(signals.clinvarLowPenetrance
          ? [
              "This source specifies low penetrance: some people carrying the allele do not develop the associated condition.",
            ]
          : []),
        ...(conflicts || uncertain || signals.clinvarBenign || signals.clinvarUnclassified
          ? [
              "Other loaded ClinVar records have benign, uncertain, conflicting or unclassified assessments. They may concern different conditions or allele combinations; review them alongside this finding.",
            ]
          : []),
      ],
      sortRank: 0,
    };
  if (conflicts || uncertain)
    return {
      ...base,
      priority: "research",
      label: "Needs clarification",
      reason: conflicts
        ? "A matched ClinVar record reports conflicting classifications. This evidence does not establish that this variant causes disease."
        : "ClinVar reports uncertain significance for a matched allele. Its effect on health is not established.",
      nextStep:
        "Read the condition-specific classifications and evaluation dates. Do not use uncertain or conflicting evidence alone to make health decisions.",
      evidenceLabel: conflicts ? "ClinVar · conflicting evidence" : "ClinVar · uncertain significance",
      evidenceDetail:
        "No independently classified pathogenic finding with a confirmed call supports professional-review priority here. The uncertain or conflicting records need condition-specific interpretation.",
      sortRank: 1,
    };
  if (signals.clinvarUnclassified)
    return {
      ...base,
      reason: "The matched ClinVar record does not provide an independent classification for this individual variant.",
      nextStep:
        "Check whether the source evaluates a haplotype or combined genotype; this single variant cannot establish that finding.",
      evidenceLabel: "ClinVar · no individual classification",
    };
  if (
    (signals.clinvarUnmatchedPathogenic && !signals.clinvarPathogenic) ||
    (signals.clinvarPathogenic && !identityKnown)
  )
    return {
      ...base,
      matchLabel: "Clinical allele not confirmed",
      reason:
        "ClinVar has a pathogenic classification at this location, but the classified allele has not been confirmed in your call.",
      nextStep:
        "Check whether the classified allele is present and whether genome build, coordinates and strand agree before drawing a personal conclusion.",
    };
  if (magnitude !== undefined && Number.isFinite(magnitude) && magnitude >= 3)
    return {
      ...base,
      priority: "research",
      label: "Worth exploring",
      reason: `SNPedia rates this genotype ${magnitude} for editorial interest. The article may be useful to explore, but the rating does not measure your health risk.`,
      nextStep:
        "Read the genotype article and its cited studies. Check the effect size, study population and replication before deciding whether it matters to you.",
      evidenceLabel: "SNPedia · community evidence",
      evidenceDetail:
        "This reading priority comes from the matched genotype article's magnitude. It does not establish clinical actionability or strength of evidence.",
      sortRank: 1,
    };
  if (signals.clinvarBenign)
    return {
      ...base,
      reason: "A matched ClinVar record classifies this allele as benign or likely benign for its assessed condition.",
      evidenceLabel: "ClinVar · benign classification",
      evidenceDetail:
        "This classification applies to the conditions assessed in those records; it is not a general all-clear for your health or other variants.",
    };
  if (signals.geneDrugContext)
    return {
      ...base,
      reason:
        "This variant links to a gene with medication guidance, but this match does not establish your medication response.",
      nextStep:
        "If a listed medication is relevant to you, review the gene guidance with your prescriber; a validated genotype or diplotype may be needed.",
      evidenceLabel: "Gene-level medication context",
    };
  return base;
}
