import { Activity, Blend, History, Landmark, Microscope, Orbit, Users } from "lucide-react";

export const panels = [
  ["topics", "Research topics", Microscope, "Coffee, sleep and mosquito bites"],
  ["combinations", "Marker combinations", Blend, "Traits linked to several DNA markers"],
  ["rarity", "Rarest variants", Orbit, "How rare are these variants?"],
  ["populations", "Populations", Users, "Compare across groups of people"],
  ["expression", "Gene expression", Activity, "How gene activity varies by tissue"],
  ["ancient", "Ancient DNA", Landmark, "Explore markers from ancient samples"],
  ["history", "ClinVar history", History, "How variant ratings have changed"],
] as const;

export type Explorer = (typeof panels)[number][0];
export type ResultView = "suggestions" | "matches" | "calls" | "report" | "chromosomes" | "compare" | Explorer;

export function isExplorer(view: ResultView): view is Explorer {
  return panels.some(([id]) => id === view);
}
