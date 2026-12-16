# Marker combinations

After opening a DNA file or the sample, select **Explore DNA → Marker combinations**. Each row identifies a specific genetic feature and counts how many times its highlighted base occurs in the two called bases at that site. A verified row can have zero copies. Each card reports how many sites could be interpreted. The CSV includes all sites, limitations, citations, and the rule version.

## Reading the checklists

- **PTC bitterness** checks the three TAS2R38 amino acids behind two common receptor forms. Only fully homozygous PAV and AVI patterns get a directional summary. Seeing all three PAV bases in a mixed set of calls cannot in general establish that they occur together. The checklist does not reconstruct haplotypes, even when individual calls have phase separators. [Bufe et al.](https://pubmed.ncbi.nlm.nih.gov/15723792/) studied receptor function and bitterness perception. [Hayes et al.](https://pubmed.ncbi.nlm.nih.gov/18209019/) discuss other contributors.
- **Lactase in adulthood** checks five independently supported regulatory alleles. One verified observation can be reported even when other sites are unavailable. The sites are not added into a score. [Tishkoff et al.](https://pubmed.ncbi.nlm.nih.gov/17159977/) studied distinct populations in Africa and Europe. [Liebert et al.](https://pubmed.ncbi.nlm.nih.gov/29063188/) describe all five variants using the opposite strand.
- **Iris pigmentation** pairs a HERC2 regulatory marker with an OCA2 modifier. Neither an exact color nor a probability is assigned. The studies of [Sturm et al.](https://pubmed.ncbi.nlm.nih.gov/18252222/) and [Andersen et al.](https://pmc.ncbi.nlm.nih.gov/articles/PMC4947861/) discuss how combinations of variants and their pairing can affect the association.

## Marker definitions

Coordinates are one-based. The reference and counted bases use the forward strand on both builds. The reference can itself be the counted base. Alleles outside those listed stay unresolved. The two rightmost columns refer to DNA bases, independently of the strand used by the original publication.

| Marker                                                      | Chromosome | GRCh37    | GRCh38    | REF / other studied allele | Counted |
| ----------------------------------------------------------- | ---------- | --------- | --------- | -------------------------- | ------- |
| [rs713598](https://www.ncbi.nlm.nih.gov/snp/rs713598)       | 7          | 141673345 | 141973545 | C / G                      | G       |
| [rs1726866](https://www.ncbi.nlm.nih.gov/snp/rs1726866)     | 7          | 141672705 | 141972905 | G / A                      | G       |
| [rs10246939](https://www.ncbi.nlm.nih.gov/snp/rs10246939)   | 7          | 141672604 | 141972804 | T / C                      | C       |
| [rs4988235](https://www.ncbi.nlm.nih.gov/snp/rs4988235)     | 2          | 136608646 | 135851076 | G / A                      | A       |
| [rs41525747](https://www.ncbi.nlm.nih.gov/snp/rs41525747)   | 2          | 136608643 | 135851073 | G / C                      | C       |
| [rs41380347](https://www.ncbi.nlm.nih.gov/snp/rs41380347)   | 2          | 136608651 | 135851081 | A / C                      | C       |
| [rs869051967](https://www.ncbi.nlm.nih.gov/snp/rs869051967) | 2          | 136608745 | 135851175 | A / C                      | C       |
| [rs145946881](https://www.ncbi.nlm.nih.gov/snp/rs145946881) | 2          | 136608746 | 135851176 | C / G                      | G       |
| [rs12913832](https://www.ncbi.nlm.nih.gov/snp/rs12913832)   | 15         | 28365618  | 28120472  | A / G                      | G       |
| [rs1800407](https://www.ncbi.nlm.nih.gov/snp/rs1800407)     | 15         | 28230318  | 27985172  | C / T                      | T       |

Reference checks used [UCSC hg19](https://hgdownload.soe.ucsc.edu/goldenPath/hg19/bigZips/), [UCSC hg38](https://hgdownload.soe.ucsc.edu/goldenPath/hg38/bigZips/), [Ensembl GRCh38 sequences for the lactase region](https://rest.ensembl.org/sequence/region/human/2:135851073..135851176:1?content-type=application/json) and [TAS2R38](https://rest.ensembl.org/sequence/region/human/7:141972804..141973545:1?content-type=application/json), ClinVar's GRCh38 variant file and [Ensembl's placement of rs869051967](https://rest.ensembl.org/variation/human/rs869051967?content-type=application/json). These public mappings are bundled. Opening the checklists never requests personal positions from external services.

## Matching rules

The checklists and single-marker cards share the validator in `src/utils/markerCalls.ts`. It requires a known build and strand, exact coordinates, a diploid single-base call, and agreement with any supplied reference or allele fields. An ID-less call can match by build and coordinates. A different explicit rsID is skipped. Opposite-strand calls are complemented. Discordant entries block the disputed marker. Marker combinations use hand-reviewed rules independently of SNPedia pages that mention a genotype.

Run `bun test tests/markerCombinations.test.ts tests/traitAnalysis.test.ts` after changing the rules.
