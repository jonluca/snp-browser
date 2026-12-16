import type { AnnotationSource } from "../types/annotations";

export type ReferenceCategory = "clinical" | "associations" | "genes" | "function" | "medication";

export const REFERENCE_CATEGORIES: Record<ReferenceCategory, string> = {
  clinical: "Clinical evidence",
  associations: "Traits & associations",
  genes: "Genes & diseases",
  function: "Variant context",
  medication: "Medication evidence",
};

export const REFERENCE_SOURCE_INFO: Record<AnnotationSource, { category: ReferenceCategory; use: string }> = {
  hpo: { category: "genes", use: "Find symptoms linked to genes and diseases." },
  clinvar: {
    category: "clinical",
    use: "See how labs classify variants and who reviewed them.",
  },
  clingen: { category: "genes", use: "See how strongly experts link a gene to a disease." },
  orphanet: {
    category: "genes",
    use: "Find genes linked to rare diseases.",
  },
  panelapp: { category: "genes", use: "See which genes experts include in testing panels." },
  uniprot: { category: "function", use: "Explore protein changes and related diseases." },
  opentargets: {
    category: "associations",
    use: "See which variants may explain a study finding.",
  },
  gwas: {
    category: "associations",
    use: "Find studies linking variants to traits or diseases.",
  },
  dbsnp: { category: "function", use: "Look up variant IDs and names across genome versions." },
  gnomad: { category: "function", use: "See how common a variant is in different groups." },
  ensembl: { category: "function", use: "Explore how a variant might affect genes and proteins." },
  clinpgx: { category: "medication", use: "Find studies on genes and medication response." },
  cpic: { category: "medication", use: "Read gene-based prescribing guidelines. Individual responses vary." },
};
