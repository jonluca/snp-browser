import type { AnnotationEvidence } from "../types/annotations";
import { clinicalClassification } from "./findingInterpretation";

export interface EvidenceInterpretation {
  headline: string;
  explanation: string;
  evidence: string;
  applicability: string;
  detail?: string;
  learnMore?: { label: string; url: string };
}

function normalized(value: string): string {
  return value
    .toLowerCase()
    .replace(/[_\s]+/g, " ")
    .trim();
}

function field(annotation: AnnotationEvidence, ...names: string[]): string | number | undefined {
  for (const name of names) {
    const entry = Object.entries(annotation.fields).find(
      ([key]) => key.toLowerCase().replace(/[^a-z0-9]/g, "") === name,
    );
    if (entry && entry[1] !== null && String(entry[1]).trim() !== "") return entry[1];
  }
  return undefined;
}

/** Reject missing, compound, and non-finite source values instead of guessing. */
function numeric(value: string | number | undefined): number | undefined {
  if (value === undefined || String(value).trim() === "") return undefined;
  if (typeof value === "string" && !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim())) {
    return undefined;
  }
  const number = Number(value);
  // A tiny nonzero value can underflow to zero in JavaScript. Do not present it
  // as a true zero frequency or a source-reported zero P-value.
  if (number === 0 && typeof value === "string" && /[1-9]/.test(value.split(/e/i)[0])) return undefined;
  return Number.isFinite(number) ? number : undefined;
}

function numberText(value: number): string {
  return value.toLocaleString("en-US", { maximumSignificantDigits: 3 });
}

export function formatAlleleFrequency(value: string | number | undefined): string | undefined {
  const frequency = numeric(value);
  if (frequency === undefined || frequency < 0 || frequency > 1) return undefined;
  if (frequency === 0) return "0% reported in this sample";
  const percent = frequency * 100;
  const percentText = percent < 0.0001 ? percent.toExponential(2) : numberText(percent);
  const denominator = 1 / frequency;
  const copies = frequency === 1 ? "all sampled alleles" : `about 1 in ${numberText(denominator)} sampled alleles`;
  return `${percentText}% · ${Number.isFinite(denominator) ? copies : "very low reported frequency"}`;
}

/** ClinVar review measures the review process, not disease severity or test accuracy. */
export function explainClinvarReview(status: string | undefined): string {
  const review = normalized(status ?? "").replace(/,\s*/g, ", ");
  if (review === "practice guideline") return "4 of 4 review stars · Practice guideline classification";
  if (review === "reviewed by expert panel") return "3 of 4 review stars · Expert panel reviewed";
  if (review === "criteria provided, multiple submitters, no conflicts") {
    return "2 of 4 review stars · Multiple submitters with criteria agree";
  }
  if (review === "criteria provided, single submitter") {
    return "1 of 4 review stars · One submitter supplied classification criteria";
  }
  if (/^criteria provided, conflicting (classifications|interpretations)$/.test(review)) {
    return "1 of 4 review stars · Submitters disagree";
  }
  if (review === "no assertion criteria provided") return "0 of 4 review stars · Classification criteria not supplied";
  if (review === "no classification provided" || review === "no assertion provided") {
    return "0 of 4 review stars · No classification supplied";
  }
  if (
    review === "no classification for the individual variant" ||
    review === "no assertion for the individual variant"
  ) {
    return "0 of 4 review stars · Classified only as part of a genotype or haplotype";
  }
  return "Review strength unavailable from this record";
}

const APPLICABILITY: Record<AnnotationEvidence["matchType"], string> = {
  allele:
    "This source allele matches a called allele in the uploaded data. A match alone does not establish its health effect.",
  locus:
    "This is context for the variant location; it does not confirm that the source allele is present in your data.",
  gene: "This is context for the gene. A matching gene does not establish a relevant genotype or drug-response phenotype.",
  unresolved: "The source allele could not be matched confidently. Personal relevance is unresolved.",
};

function clinvarMeaning(annotation: AnnotationEvidence): Pick<EvidenceInterpretation, "headline" | "explanation"> {
  const assessment = clinicalClassification(annotation);
  const raw = assessment.raw;
  const classification = raw ?? "";
  const parts = classification.split(/\s*[/|;,]\s*/).filter(Boolean);
  if (assessment.conflicting) {
    return {
      headline: "Interpretations disagree",
      explanation:
        "The source reports conflicting classifications. The conditions, individual submissions, and review status matter before drawing a conclusion.",
    };
  }
  if (assessment.unclassified) {
    return {
      headline: "No individual clinical classification established",
      explanation:
        "The review status does not establish a classification for this individual variant. A classification for a larger genotype or haplotype cannot be applied to this allele alone.",
    };
  }
  if (assessment.pathogenic) {
    const drugContext = assessment.drugResponse
      ? " The source also annotates drug response; its medication-specific meaning needs separate review."
      : "";
    const penetranceContext = assessment.lowPenetrance
      ? " The source labels this low penetrance, so the classification does not mean all carriers develop the condition."
      : "";
    return {
      headline: "Potential clinical relevance",
      explanation: `The source classifies this allele as pathogenic or likely pathogenic for its listed condition. Relevance depends on the allele match, inheritance, and clinical context; this record is not a diagnosis.${drugContext}${penetranceContext}`,
    };
  }
  if (assessment.drugResponse && !assessment.uncertain) {
    return {
      headline: "May matter for a particular medication",
      explanation:
        "The source includes a drug-response classification. Relevance depends on the named medication, the required genotype, and clinical context; this does not establish a disease diagnosis.",
    };
  }
  if (parts.length > 0 && parts.every((part) => part === "benign" || part === "likely benign")) {
    return {
      headline: "Evidence against causing the listed condition",
      explanation:
        "Benign or likely benign means the source does not consider this allele disease-causing for the condition assessed. It does not assess every possible condition or effect.",
    };
  }
  if (assessment.uncertain) {
    return {
      headline: "Health effect is uncertain",
      explanation:
        "The available evidence is insufficient to classify this allele as disease-causing or benign. Uncertain significance is not a positive disease finding.",
    };
  }
  if (classification === "risk factor" || classification === "association") {
    return {
      headline: "Reported susceptibility association",
      explanation:
        "This classification describes an association with susceptibility. It does not supply an absolute personal risk or establish that the condition will develop.",
    };
  }
  return {
    headline: raw ? "Read the condition-specific classification" : "Clinical classification unavailable",
    explanation:
      "This record does not provide a single interpretable benign, uncertain, or pathogenic classification. Review the original classification and its condition below.",
  };
}

function frequencyMeaning(
  annotation: AnnotationEvidence,
): Pick<EvidenceInterpretation, "headline" | "evidence" | "detail"> {
  const overall = field(annotation, "af");
  const joint = overall === undefined;
  const value = overall ?? field(annotation, "afjoint");
  const frequency = formatAlleleFrequency(value);
  const count = numeric(field(annotation, joint ? "acjoint" : "ac"));
  const total = numeric(field(annotation, joint ? "anjoint" : "an"));
  const filter = String(field(annotation, "filter") ?? "").trim();
  const filtered = filter && filter.toUpperCase() !== "PASS" && filter !== ".";
  const validCounts =
    count !== undefined &&
    total !== undefined &&
    Number.isSafeInteger(count) &&
    Number.isSafeInteger(total) &&
    count >= 0 &&
    total > 0 &&
    count <= total;
  return {
    headline: frequency && total !== 0 ? frequency : "Population frequency needs source detail",
    evidence: filtered
      ? `Source quality flag: ${filter}`
      : "Population observation · frequency is not clinical evidence by itself",
    detail: validCounts
      ? `${count.toLocaleString("en-US")} alternate ${count === 1 ? "copy" : "copies"} among ${total.toLocaleString("en-US")} measured alleles${joint ? " in the joint dataset" : ""}. These are allele copies, not a count of people.`
      : undefined,
  };
}

function gwasEvidence(annotation: AnnotationEvidence): string {
  const p = numeric(field(annotation, "pvalue"));
  if (p === 0) return "Statistical association · P-value reported as 0 (exact precision unavailable)";
  if (p !== undefined && p > 0 && p <= 1)
    return `Statistical association · P = ${p < 0.001 ? p.toExponential(2) : numberText(p)}`;
  return "Statistical association · P-value unavailable or not a single valid value";
}

function gwasEffect(annotation: AnnotationEvidence): string | undefined {
  const odds = numeric(field(annotation, "oddsratio"));
  if (odds !== undefined && odds > 0) {
    return `Reported odds ratio: ${numberText(odds)}× the study's reference odds for its stated comparison. This is not an absolute probability.`;
  }
  if (field(annotation, "ororbeta") !== undefined) {
    return "The source combines odds ratios and beta values in one field. Check the confidence interval text and study units before interpreting the size or direction.";
  }
  if (field(annotation, "beta") !== undefined) {
    return "Beta is the reported change on the study's outcome scale. Its units and the effect allele are needed to interpret it.";
  }
  return undefined;
}

/** Explanations describe source evidence; they never infer a diagnosis or genotype. */
export function interpretEvidence(annotation: AnnotationEvidence): EvidenceInterpretation {
  const applicability = APPLICABILITY[annotation.matchType];
  if (annotation.source === "clinvar") {
    return {
      ...clinvarMeaning(annotation),
      evidence: explainClinvarReview(
        annotation.reviewStatus || String(field(annotation, "clnrevstat", "reviewstatus") ?? ""),
      ),
      applicability,
      learnMore: { label: "How ClinVar review works", url: "https://www.ncbi.nlm.nih.gov/clinvar/docs/review_status/" },
    };
  }
  if (annotation.source === "gnomad") {
    return {
      ...frequencyMeaning(annotation),
      explanation:
        "This shows how common the allele is in the sampled dataset. Frequencies vary by population and data quality; rarity alone does not mean an allele is harmful.",
      applicability,
    };
  }
  if (annotation.source === "gwas") {
    return {
      headline: "A study association, with a separate effect size",
      explanation:
        "The P-value describes statistical evidence for an association, not how large the effect is or your chance of a condition. Applicability depends on the study population and the reported allele.",
      evidence: gwasEvidence(annotation),
      applicability,
      detail: gwasEffect(annotation),
      learnMore: { label: "Understanding GWAS fields", url: "https://www.ebi.ac.uk/gwas/docs/faq" },
    };
  }
  if (annotation.source === "ensembl") {
    return {
      headline: "Where the variant falls and its predicted consequence",
      explanation:
        "Consequence terms describe a predicted effect on a particular transcript. Even a high-impact prediction does not by itself prove a health effect.",
      evidence: "Computational annotation · depends on transcript and reference release",
      applicability,
      learnMore: {
        label: "What consequence terms mean",
        url: "https://www.ensembl.org/info/genome/variation/prediction/predicted_data.html",
      },
    };
  }
  if (annotation.source === "cpic" || annotation.source === "clinpgx") {
    const level =
      field(annotation, annotation.source === "cpic" ? "cpiclevel" : "levelofevidence") ?? annotation.reviewStatus;
    const provisional = normalized(String(field(annotation, "provisional") ?? ""));
    const isProvisional = provisional === "true" || provisional === "1" || provisional === "yes";
    const usedForRecommendation = normalized(String(field(annotation, "usedforrecommendation") ?? ""));
    const recommendationNote = ["no", "false", "0"].includes(usedForRecommendation)
      ? "The source marks this record as not used for recommendations. "
      : "";
    return {
      headline: "May matter when the listed medication is used",
      explanation:
        "Relevance depends on the named drug, a validated genotype, and applicable prescribing guidance, if available. A single SNP or a gene match may not establish the needed allele combination (diplotype).",
      evidence: level
        ? `${annotation.source === "cpic" ? "CPIC" : "ClinPGx"} source level ${level}${isProvisional ? " · provisional assessment" : ""}`
        : "Drug-response evidence · source level not supplied",
      applicability,
      detail: `${recommendationNote}The evidence level belongs to this source's rating system; it is not a rating of your personal response or a dose recommendation.`,
      learnMore: {
        label: "Gene–drug evidence levels",
        url:
          annotation.source === "cpic"
            ? "https://www.clinpgx.org/page/cpicPrioritization"
            : "https://www.clinpgx.org/page/clinAnnLevels",
      },
    };
  }
  if (annotation.source === "dbsnp") {
    return {
      headline: "Identifies the variant",
      explanation:
        "dbSNP provides variant identity and genomic location. Having a reference identifier does not establish medical importance.",
      evidence: "Reference identity · no clinical classification inferred",
      applicability,
    };
  }
  return {
    headline: "Additional reference context",
    explanation:
      "Review this source's scope, supporting evidence and conditions below. Reference context alone does not establish a personal health effect.",
    evidence: "Source-specific evidence · no personal clinical classification inferred",
    applicability,
  };
}
