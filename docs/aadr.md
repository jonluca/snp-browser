# Comparing a file with ancient individuals

Open **Ancient DNA** → **Ancient genomes** and select a reference individual. The table shows the two bases at each shared site, arranged alphabetically on the forward strand. Search by rsID, narrow results to comparable sites or a specific outcome, and switch individuals to inspect the same markers. The synthetic demo includes overlapping sites. The CSV contains all rows matching the current filter, with the selected sample ID, source study, and GRCh37 position.

The panel contains 2,241 GRCh37 sites. A second placement on GRCh38 is available for 2,221 of those sites. Twenty sites failed one or more checks and stay unresolved on GRCh38. The browser compares the original input with the selected build directly. It never lifts a personal file between assemblies. The table always identifies sites using AADR’s GRCh37 coordinates.

The two comparison counts use only resolved diploid SNP pairs. A missing ancient call is separate from a file with an unknown strand, no-call, incompatible allele, missing build, conflicting duplicate or mismatched location. Calls with an rsID must agree with both that ID and the exact chromosome and position. Sites without an rsID can match by explicit assembly and position. Sequence variants, mixed calls and haploid genotypes are excluded.

These are individual observations. Shared common genotypes are expected, including between unrelated people. Coverage, marker selection, ancient DNA damage, and genotype errors all affect the counts. They cannot determine ancestry proportions, genealogical relationships, or whether a shared allele entered a population through archaic introgression. The archaic individuals are separate from the ancient modern human choices.

## Reference panel

The data are a small extract from [Mallick and Reich, Allen Ancient DNA Resource, Harvard Dataverse V14, v66.p1, June 8 2026](https://dataverse.harvard.edu/dataset.xhtml?persistentId=doi:10.7910/DVN/FFIDCW&version=14.0), released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). See [Mallick et al., Scientific Data 11, 182 (2024)](https://doi.org/10.1038/s41597-024-03031-7) for processing and limitations. Dates are approximate AADR means in years before 1950. Countries describe the locations of the finds.

| AADR genetic ID | Find                      | Source study                                                             |
| --------------- | ------------------------- | ------------------------------------------------------------------------ |
| Loschbour.DG    | Luxembourg, Mesolithic    | [Lazaridis et al., Nature (2014)](https://doi.org/10.1038/nature13673)   |
| Stuttgart.DG    | Germany, Neolithic        | [Lazaridis et al., Nature (2014)](https://doi.org/10.1038/nature13673)   |
| Ust_Ishim.DG    | Russia, Upper Paleolithic | [Fu et al., Nature (2014)](https://doi.org/10.1038/nature13810)          |
| Vindija.DG      | Croatia, Neanderthal      | [Prüfer et al., Science (2017)](https://doi.org/10.1126/science.aao1887) |
| Denisova3.DG    | Russia, Denisovan         | [Meyer et al., Science (2012)](https://doi.org/10.1126/science.1224344)  |

Each selected record has the diploid shotgun label in the release metadata. No pseudo-haploid sample is presented as a diploid genome. The .snp row at index 0 and every 500th row thereafter, plus a fixed list of research sites, are eligible. Only autosomal biallelic single-base records with an rsID are retained. The panel does not represent genome-wide similarity.

## Regenerating the public data

Run `python3 tools/reference/aadr.py` from the repository root with Python 3.11 or newer. It downloads the public 1240K SNP, individual and annotation files, plus the header and five specific byte ranges of the transposed genotype matrix. Each asset and range is pinned by SHA-256. Files are cached under `.reference-cache/ancient/aadr/`. No user input is used. The browser receives only the selected records in the application bundle.

The TGENO file starts with a 48-byte header. Each row holds one individual, using two bits per marker, high bits first. Values 0, 1 and 2 count copies of the first listed allele. Code 3 means missing. See [ADMIXTOOLS transposed input](https://github.com/DReichLab/AdmixTools/blob/master/src/mcio.c) and [packed bit order](https://github.com/DReichLab/AdmixTools/blob/master/src/admutils.c). Run `bun test tests/aadr.test.ts` to verify the pinned panel, missing codes, known genotypes, strand handling, and conflicts.

## GRCh38 placements

The builder checks public AADR markers independently of the file a person opens. It requires all of the following before including a GRCh38 placement.

1. The public [Ensembl GRCh37 variation record](https://grch37.rest.ensembl.org/documentation/info/variation_post) must list an unambiguous forward SNP on the same autosome with the exact original rsID, position, reference and alternate bases.
2. Both [hg19 to hg38](https://hgdownload.soe.ucsc.edu/goldenPath/hg19/liftOver/) and [hg38 to hg19](https://hgdownload.soe.ucsc.edu/goldenPath/hg38/liftOver/) UCSC alignments must map the site uniquely back to itself on the same forward chromosome. Both directions must have 20 ungapped bases on either side.
3. The [hg38 reference sequence](https://hgdownload.soe.ucsc.edu/goldenPath/hg38/bigZips/) at the target position must explicitly agree with the original reference base. Unknown bases are excluded.

These projections use the original AADR variant identifiers. A SHA-256 digest pins the ordered positions, including exclusions. The script downloads about 800 MiB of additional public assets to verify the mappings. See the UCSC [chain format](https://genome.ucsc.edu/goldenPath/help/chain.html), [2bit format](https://genome.ucsc.edu/FAQ/FAQformat.html#format7) and [licensing terms](https://genome.ucsc.edu/store.html) before regenerating the panel. The app ships only the selected coordinates, alleles and sample metadata. It contains no reference genome or chain files.
