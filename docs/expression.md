# Gene expression explorer

Open **Gene expression** and search for `SORT1`, then choose **Liver** to see a concrete example. GTEx measured a higher average level of SORT1 RNA in its liver samples per copy of the T allele at rs12740374 relative to G. That result describes the study population. A DNA file alone cannot tell you the amount of RNA in your liver.

The explorer combines two fixed public extracts screened against the same 100 autosomal SNPs. The combined panel contains 4,260 associations for 90 markers and 432 distinct unversioned Ensembl gene IDs. A single marker can appear in many tissues and genes. The two sources have different study designs, tissue labels, selection criteria and effect scales. No effects are pooled or summed. Absence can reflect panel selection, study coverage or filtering.

## Matching and privacy

Verified calls require a declared GRCh37 or GRCh38 build, matching chromosome and position, known strand and a complete diploid SNP genotype compatible with the study alleles. Where a file declares reference, alternate or explicit called alleles, these must agree. Conflicting duplicates, mismatched rsIDs and unsupported alleles remain unresolved. Exact coordinates also support ID-less VCF calls. The panel includes a GRCh37 position for 87 of the 90 markers, only where Ensembl reports the same forward REF and ALT. The app performs no coordinate conversion.

**Verified calls only** includes reference-only genotypes. **ALT present only** selects verified genotypes carrying the alternate allele. The effect direction always refers to ALT versus REF in study participants. A significant association can tag a nearby linked variant. The nominal P value is a study statistic, never a probability about the person who opened the file.

The lazy-loaded explorer reads the bundled public data locally. Filters, genotype comparisons and CSV export run in the browser. Downloaded CSVs include personal calls as well as source metadata. The application sends no search, allele or result to either source.

## GTEx v11

The data used for the analyses described in this manuscript were obtained from: the GTEx Portal on 12/16/26. This snapshot does not reflect the most current or accurate data available from the GTEx Portal. GTEx does not endorse this application.

The [GTEx Portal](https://gtexportal.org/home/datasets/) provided 4,228 significant single-tissue associations for 90 SNPs across 50 tissue labels. The [GTEx API](https://gtexportal.org/api/v2/redoc) request fixes the dataset to `gtex_v11` and uses the `association/singleTissueEqtl` endpoint. The builder retains named genes with the expected GRCh38 variant ID and rsID. The [GTEx normalized effect size](https://www.gtexportal.org/home/faq) is a regression slope for the ALT allele relative to REF. See the [GTEx terms](https://www.gtexportal.org/home/license).

## eQTL Catalogue release 8

The [EMBL-EBI eQTL Catalogue](https://www.ebi.ac.uk/eqtl/Data_access/) supplied 32 associations for 20 SNPs and 18 genes. This extract uses six gene expression datasets from [release 8 SuSiE credible sets](https://ftp.ebi.ac.uk/pub/databases/spot/eQTL/r8/susie/). It retains distinct SNP–gene associations with a nominal P value greater than zero and below 5 × 10⁻⁸. Membership in a credible set does not establish causality. The beta coefficient describes the ALT allele as documented in the [Catalogue column definitions](https://github.com/eQTL-Catalogue/eQTL-Catalogue-resources/blob/master/tabix/Columns.md).

| Dataset   | Study                                                   | Sample type                    |
| --------- | ------------------------------------------------------- | ------------------------------ |
| QTD000021 | [BLUEPRINT](https://pubmed.ncbi.nlm.nih.gov/27863251/)  | Monocytes                      |
| QTD000026 | [BLUEPRINT](https://pubmed.ncbi.nlm.nih.gov/27863251/)  | Neutrophils                    |
| QTD000075 | [CommonMind](https://pubmed.ncbi.nlm.nih.gov/31551426/) | Dorsolateral prefrontal cortex |
| QTD000085 | [FUSION](https://pubmed.ncbi.nlm.nih.gov/31076557/)     | Muscle                         |
| QTD000373 | [Lepik 2017](https://pubmed.ncbi.nlm.nih.gov/28922377/) | Blood                          |
| QTD000544 | [TwinsUK](https://pubmed.ncbi.nlm.nih.gov/25436857/)    | Skin                           |

Adapted under the [Catalogue license](https://www.ebi.ac.uk/eqtl/License/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), from Kerimov et al. [2021](https://doi.org/10.1038/s41588-021-00924-w) and [2023](https://doi.org/10.1371/journal.pgen.1010932). The builder selects and reformats the records, adds approved HGNC gene symbols and verifies their marker identities against [Ensembl](https://rest.ensembl.org/documentation/info/variation_post).

## Rebuild

The two JSON files under `src/data/expression` ship with the code. Rebuilding these public snapshots requires Python 3.10 or later, curl and the DuckDB CLI. Ordinary app builds do not require the upstream services.

```sh
python3 tools/expression/gtex.py
python3 tools/expression/eqtl.py
bun test tests/expression.test.ts
```

Both builders reuse public downloads under `.reference-cache/expression`. For a fresh retrieval, move that cache aside before running the commands. Review any changes to the pinned releases, coverage, licenses, source checksums and retrieval dates. GTEx stores each marker, gene and tissue once, with associations encoded as marker index, gene index, tissue index, normalized effect size and nominal P value. Tests cover allele direction against both sources, missing and contradictory calls, orientation and assembly handling.
