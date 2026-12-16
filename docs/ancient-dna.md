# Ancient DNA

After importing a DNA file or opening the synthetic sample, choose **Explore DNA → Ancient DNA**. Both views compare calls locally. They use different kinds of evidence.

- **Archaic markers** compares individual DNA letters with ten published markers in four regions associated with ancient gene flow. The marker CSV includes the source, comparison, file genotype, coordinates on both builds and verification notes.
- **Ancient genomes** compares pairs of letters with a selected ancient individual at a fixed panel of sites from the Allen Ancient DNA Resource. See [sample selection, provenance and regeneration](aadr.md).

## How to read the markers

A shared base means the verified call contains at least one copy of the specified base. A different call has neither copy. Only comparable markers enter the count for each region. Missing, unresolved and conflicting calls remain visible. The app accepts diploid SNPs at verified GRCh37 or GRCh38 coordinates with a known strand. ID-less calls can match at the exact coordinate. Explicit rsIDs, supplied reference bases and called alleles must agree with the marker.

The panels do not reconstruct haplotypes. Even several shared letters might be on different copies of a chromosome. Nearby variants can travel together, and common ancestry can also explain sharing. Neither view estimates a percentage of archaic ancestry, establishes a relationship with an ancient person or predicts a trait or health outcome.

## Archaic panel sources

| Region        | Selection and evidence                                                                                                                                                                                                                                                                                                                                            |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| EPAS1         | The five bases in the AGGAA core sequence studied by [Hackinger et al. (2016)](https://pmc.ncbi.nlm.nih.gov/articles/PMC4796332/). The [original study](https://www.nature.com/articles/nature13408) describes the Denisovan-like signal. See also [Wang et al. (2022), Supplementary Table 9](https://doi.org/10.1038/s41467-022-28827-2) for GRCh37 placements. |
| 3p21.31       | From [Zeberg and Pääbo (2020), Extended Data Table 1](https://www.nature.com/articles/s41586-020-2818-3), the three variants whose listed alternative bases agree across the Vindija, Altai and Chagyrskaya genomes.                                                                                                                                              |
| TBX15 / WARS2 | [Racimo et al. (2017), Figure 1](https://pmc.ncbi.nlm.nih.gov/articles/PMC5430617/) used rs2298080 to illustrate the distribution of an archaic allele in a Denisovan-like region. The letter A also occurs in the Altai Neanderthal sequence.                                                                                                                    |
| OAS1          | [Sams et al. (2016)](https://pmc.ncbi.nlm.nih.gov/articles/PMC5129249/) describe the ancestral G at rs10774671 on a Neanderthal-associated haplotype and other backgrounds. This illustrates the ambiguity of a shared base.                                                                                                                                      |

The hand-curated panel in `src/data/archaicMarkers.ts` uses forward, one-based [Ensembl variant placements](https://rest.ensembl.org/documentation/info/variation_id) checked on both builds. Only the alleles considered in these studies are included. Additional alleles in public databases cannot extend the evidence. The browser contains independent summaries and factual marker data, with direct links to the publications.

Run `bun tools/reference/check_archaic.ts` to verify all ten public marker IDs against the GRCh37 and GRCh38 Ensembl REST hosts. To check a saved snapshot offline, pass a directory of Ensembl responses named like `rs10490770.GRCh37.json` and `rs10490770.GRCh38.json`. This script never reads a user's file. Run `bun test tests/archaicAnalysis.test.ts tests/aadr.test.ts` for the matching and export tests.
