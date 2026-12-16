import type { Marker } from "../utils/markerCalls";

export interface CombinationMarker extends Marker {
  /** A forward-strand base and the particular feature it marks in this panel. */
  target: string;
  feature: string;
}

interface Combination {
  id: "bitter" | "lactase" | "eyes";
  gene: string;
  title: string;
  markers: readonly CombinationMarker[];
  evidence: string;
  sources: { title: string; url: string }[];
}

export const COMBINATIONS_VERSION = "2026-12-16.1";

// All positions are one-based. The target can be the reference (rs1726866).
// Features using transcript nomenclature are paired with the forward genomic base.
function marker(
  rsid: string,
  chromosome: string,
  GRCh37: number,
  GRCh38: number,
  ref: string,
  alt: string,
  target: string,
  feature: string,
): CombinationMarker {
  return { rsid, chromosome, positions: { GRCh37, GRCh38 }, ref, alleles: [ref, alt], target, feature };
}

export const COMBINATIONS: readonly Combination[] = [
  {
    id: "bitter",
    gene: "TAS2R38",
    title: "Bitterness of PTC",
    markers: [
      marker("rs713598", "7", 141673345, 141973545, "C", "G", "G", "Proline at 49"),
      marker("rs1726866", "7", 141672705, 141972905, "G", "A", "G", "Alanine at 262"),
      marker("rs10246939", "7", 141672604, 141972804, "T", "C", "C", "Valine at 296"),
    ],
    evidence:
      "The initials of the three amino acids spell PAV. Together on the same chromosome, they form a receptor that responds more strongly to the bitter compound PTC than the common AVI form. Other combinations exist, and this receptor alone cannot explain every bitter taste.",
    sources: [
      { title: "Receptor function and taste tests", url: "https://pubmed.ncbi.nlm.nih.gov/15723792/" },
      { title: "Differences beyond TAS2R38", url: "https://pubmed.ncbi.nlm.nih.gov/18209019/" },
    ],
  },
  {
    id: "lactase",
    gene: "MCM6 / LCT",
    title: "Lactase in adulthood",
    markers: [
      marker("rs4988235", "2", 136608646, 135851076, "G", "A", "A", "−13910*T"),
      marker("rs41525747", "2", 136608643, 135851073, "G", "C", "C", "−13907*G"),
      marker("rs41380347", "2", 136608651, 135851081, "A", "C", "C", "−13915*G"),
      marker("rs869051967", "2", 136608745, 135851175, "A", "C", "C", "−14009*G"),
      marker("rs145946881", "2", 136608746, 135851176, "C", "G", "G", "−14010*C"),
    ],
    evidence:
      "Each listed allele has been associated with continued lactase production after childhood. Their frequencies vary across Europe, Africa and the Middle East. The traditional labels use the opposite DNA strand. This panel cannot determine digestive symptoms or rule out other variants.",
    sources: [
      { title: "Lactase persistence in Africa and Europe", url: "https://pubmed.ncbi.nlm.nih.gov/17159977/" },
      { title: "Global distribution of five variants", url: "https://pubmed.ncbi.nlm.nih.gov/29063188/" },
    ],
  },
  {
    id: "eyes",
    gene: "HERC2 / OCA2",
    title: "Iris pigmentation",
    markers: [
      marker("rs12913832", "15", 28365618, 28120472, "A", "G", "G", "HERC2 regulatory allele"),
      marker("rs1800407", "15", 28230318, 27985172, "C", "T", "T", "OCA2 Gln419"),
    ],
    evidence:
      "In European studies, two copies of the HERC2 G allele were associated with lighter irises. The OCA2 variant can modify this pattern, and which chromosome carries each allele may matter. Many other genes influence eye color.",
    sources: [
      { title: "HERC2 and the OCA2 modifier", url: "https://pubmed.ncbi.nlm.nih.gov/18252222/" },
      { title: "OCA2 variants and their pairing", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC4947861/" },
    ],
  },
];
