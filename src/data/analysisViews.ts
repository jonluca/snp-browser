import { Activity, Blend, History, Landmark, Microscope, Orbit, Users } from "lucide-react";

export const panels = [
  ["topics", "Research topics", Microscope, "Coffee, sleep and mosquito bites"],
  ["combinations", "Marker combinations", Blend, "Traits that involve several sites"],
  ["rarity", "Rarest variants", Orbit, "Allele frequencies in gnomAD"],
  ["populations", "Populations", Users, "1000 Genomes frequencies and linkage"],
  ["expression", "Gene expression", Activity, "Tissue studies from GTEx and the eQTL Catalogue"],
  ["ancient", "Ancient DNA", Landmark, "Archaic markers and ancient samples"],
  ["history", "ClinVar history", History, "Changes in classification and review"],
] as const;

export type Explorer = (typeof panels)[number][0];
export type ResultView = "suggestions" | "matches" | "calls" | "report" | "chromosomes" | "compare" | Explorer;

export function isExplorer(view: ResultView): view is Explorer {
  return panels.some(([id]) => id === view);
}
