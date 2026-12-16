import type { Marker } from "../utils/markerCalls";

/** Public, curated, single-base comparisons. Positions are 1-based on the reference forward strand. */
interface ArchaicMarker extends Marker {
  target: string;
}

interface ArchaicRegion {
  name: string;
  context: string;
  description: string;
  citation: string;
  source: string;
  markers: ArchaicMarker[];
}

function site(
  rsid: string,
  chromosome: string,
  GRCh37: number,
  GRCh38: number,
  ref: string,
  alt: string,
  target = alt,
): ArchaicMarker {
  return { rsid, chromosome, positions: { GRCh37, GRCh38 }, ref, alleles: [ref, alt], target };
}

export const ARCHAIC_REGIONS: ArchaicRegion[] = [
  {
    name: "EPAS1",
    context: "Denisovan-like",
    description:
      "Researchers studying Himalayan populations traced a stretch of DNA near a gene involved in oxygen sensing to a Denisovan-like source. The five letters AGGAA describe the core sequence on one chromosome.",
    citation: "Hackinger et al. · 2016",
    source: "https://pmc.ncbi.nlm.nih.gov/articles/PMC4796332/",
    markers: [
      site("rs115321619", "2", 46567916, 46340777, "G", "A"),
      site("rs73926263", "2", 46568680, 46341541, "A", "G"),
      site("rs73926264", "2", 46569017, 46341878, "A", "G"),
      site("rs73926265", "2", 46569770, 46342631, "G", "A"),
      site("rs55981512", "2", 46570342, 46343203, "G", "A"),
    ],
  },
  {
    name: "3p21.31",
    context: "Neanderthal",
    description:
      "Three Neanderthal genomes from Vindija, Altai and Chagyrskaya share these bases. The sites sit close together on a stretch of chromosome 3 that researchers linked to Neanderthal gene flow.",
    citation: "Zeberg & Pääbo · 2020",
    source: "https://www.nature.com/articles/s41586-020-2818-3",
    markers: [
      site("rs10490770", "3", 45864732, 45823240, "T", "C"),
      site("rs13081482", "3", 45908116, 45866624, "A", "T"),
      site("rs35044562", "3", 45909024, 45867532, "A", "G"),
    ],
  },
  {
    name: "TBX15 / WARS2",
    context: "Denisovan-like",
    description:
      "Researchers used this marker to illustrate a stretch of DNA particularly close to the Denisovan sequence. Both the Denisovan and Altai Neanderthal genomes have A here, so that letter alone cannot distinguish the two.",
    citation: "Racimo et al. · 2017",
    source: "https://pmc.ncbi.nlm.nih.gov/articles/PMC5430617/",
    markers: [site("rs2298080", "1", 119570095, 119027472, "G", "A")],
  },
  {
    name: "OAS1",
    context: "Neanderthal",
    description:
      "A Neanderthal-associated stretch of DNA carries G at this site. This older base also occurs on other genetic backgrounds, including in Africa. Shared bases can predate contact between populations.",
    citation: "Sams et al. · 2016",
    source: "https://pmc.ncbi.nlm.nih.gov/articles/PMC5129249/",
    markers: [site("rs10774671", "12", 113357193, 112919388, "G", "A", "G")],
  },
];
