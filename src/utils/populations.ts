import data from "../data/populations.json";
import { createMarkerScanner } from "./markerCalls";

interface Site {
  rsid: string;
  chromosome: string;
  grch37: number;
  grch38?: number;
  ref: string;
  alt: string;
  counts: number[];
  joint: Record<string, number[]>;
}

export const populationNames: Record<string, string> = {
  ALL: "All reference samples",
  AFR: "African",
  AMR: "Admixed American",
  EAS: "East Asian",
  EUR: "European",
  SAS: "South Asian",
  ACB: "African Caribbeans in Barbados",
  ASW: "Americans of African ancestry in the southwest US",
  BEB: "Bengali in Bangladesh",
  CDX: "Chinese Dai in Xishuangbanna",
  CEU: "Utah residents with Northern and Western European ancestry",
  CHB: "Han Chinese in Beijing",
  CHS: "Southern Han Chinese",
  CLM: "Colombians in Medellín",
  ESN: "Esan in Nigeria",
  FIN: "Finnish in Finland",
  GBR: "British in England and Scotland",
  GIH: "Gujarati Indian in Houston",
  GWD: "Gambian in Western Divisions",
  IBS: "Iberian populations in Spain",
  ITU: "Indian Telugu in the UK",
  JPT: "Japanese in Tokyo",
  KHV: "Kinh in Ho Chi Minh City",
  LWK: "Luhya in Webuye, Kenya",
  MSL: "Mende in Sierra Leone",
  MXL: "Mexican ancestry in Los Angeles",
  PEL: "Peruvians in Lima",
  PJL: "Punjabi in Lahore",
  PUR: "Puerto Ricans in Puerto Rico",
  STU: "Sri Lankan Tamil in the UK",
  TSI: "Toscani in Italy",
  YRI: "Yoruba in Ibadan, Nigeria",
};

export const cohorts = data.groups;
export const populationSites = (data.markers as Site[]).map((site) => ({
  ...site,
  alleles: [site.ref, site.alt],
  positions: { GRCh37: site.grch37, GRCh38: site.grch38 ?? 0 },
}));
export const populationIds = populationSites.map((site) => site.rsid);
export const populationLoci = populationSites.flatMap((site) =>
  Object.entries(site.positions)
    .filter(([, pos]) => pos > 0)
    .map(([build, pos]) => [build, site.chromosome, pos].join(":")),
);
export const scanPopulations = createMarkerScanner(populationSites);

/** Squared correlation of alleles across phased reference chromosomes. */
export function linkageR2(n: number, a: number, b: number, both: number): number | undefined {
  if (a <= 0 || b <= 0 || a >= n || b >= n || both < Math.max(0, a + b - n) || both > Math.min(a, b)) return;
  return (n * both - a * b) ** 2 / (a * (n - a) * b * (n - b));
}

export function linkedSites(site: Site, group: number) {
  return populationSites
    .flatMap((other) => {
      const counts = site.joint[other.rsid] ?? other.joint[site.rsid];
      if (!counts) return [];
      const both = counts[group];
      const r2 = linkageR2(cohorts[group].an, site.counts[group], other.counts[group], both);
      return [{ other, both, r2 }];
    })
    .sort((a, b) => (b.r2 ?? -1) - (a.r2 ?? -1));
}
