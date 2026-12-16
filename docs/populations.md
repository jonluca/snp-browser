# 1000 Genomes population explorer

Open a DNA file or the synthetic sample, then choose the population explorer. Look up an rsID such as `rs4988235` or a chromosome such as `chr2`. Toggle between the reference and alternate bases to compare their frequencies. Select a reference group to compare neighboring sites in that sample. All analysis runs locally and works without an account. No personal markers are sent to a reference service.

## What the numbers mean

The fixed panel includes 176 variants in 22 regions, eight markers per autosome. It provides examples of common variants and linkage, with **no claim of genome-wide coverage**. Each bar describes the fraction of sampled chromosome copies carrying that allele. The counts use 2,504 people in 26 study populations. The five broader groups and pooled summary reuse those same individuals. Sample sizes and the study design limit generalization. The population labels describe reference samples and cannot identify the ancestry of someone using the app.

The linkage table reports observed counts for the selected allele and each neighbor’s alternate allele on the same reference chromosome. Switching from alternate to reference changes the joint count and preserves the squared correlation. With N phased chromosomes, alternate counts A and B, and joint count C, the displayed squared correlation is

```text
r² = (N C - A B)² / [A (N - A) B (N - B)]
```

The app leaves r² undefined when either site is fixed. A high r² can reflect correlation in either direction. It can differ between studies or groups, especially with small samples. A pooled estimate can also reflect population structure. No missing calls are imputed. The app makes no inference about an individual's haplotypes.

Markers use the same conservative build, coordinate, orientation, diploid allele and duplicate checks as the everyday trait cards. An absent, unresolved or conflicting call leaves all public counts available. The source data always use GRCh37 genotypes. An additional 170 GRCh38 placements support matching without converting uploaded coordinates. Six chromosome 9 sites have a different GRCh38 reference base and remain GRCh37-only.

## Sources and reuse

- [The 1000 Genomes Project Consortium, Nature 526, 68–74 (2015)](https://doi.org/10.1038/nature15393) and the [International Genome Sample Resource at EMBL-EBI](https://www.internationalgenome.org/data-portal/data-collection/phase3). The [IGSR data reuse policy](https://www.internationalgenome.org/category/data-reuse/) describes Phase 3 availability and citation. These are aggregate counts derived from [phased reference genotypes](https://internationalgenome.org/faq/are-the-variant-calls-in-igsr-phased/). Do not attempt to identify participants.
- [Phase 3 release directory](https://ftp.1000genomes.ebi.ac.uk/vol1/ftp/release/20130502/). The builder reads the autosomal v5b genotype VCFs, their Tabix indexes and the integrated v3 sample panel.
- [Ensembl](https://www.ensembl.org/info/about/legal/disclaimer.html) supplies dbSNP identifiers and placements via the [GRCh37 region overlap service](https://grch37.rest.ensembl.org/documentation/info/overlap_region) and the [GRCh38 variation service](https://rest.ensembl.org/documentation/info/variation_post). The output includes rsIDs, positions and allele identifiers only from these lookups.

## Rebuilding

The published extract is `src/data/populations.json`. It contains group sizes, allele counts and pairwise joint counts with one entry per pair. It contains no individual sample data. The browser loads these public summaries with the population explorer. Building the application does not require Python or reference downloads.

To refresh from the repository root with Python 3.12 and uv, run

```sh
uv run --python 3.12 --with pysam==0.24.1 tools/build_populations.py
bun test tests/populations.test.ts
```

The script caches public inputs in `.reference-cache/populations`, excluded from Git. A new empty cache requests fresh inputs. Future Ensembl releases can change placements. Review changes to the generated file before publishing.

The script queries a fixed ±25 kb window on each autosome. It requires a PASS biallelic SNP, complete phased diploid genotypes, matching VCF allele totals and a unique dbSNP identifier at that exact GRCh37 position with matching forward REF and ALT. Each window includes predefined markers when eligible, then the nearest common SNPs with a pooled minor allele frequency of at least 5%. The builder counts alleles and intersections of phased haplotypes within each sample group. It retains GRCh38 positions only for a matching rsID with one forward placement on the same primary chromosome and matching alleles.
