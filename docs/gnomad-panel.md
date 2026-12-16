# Allele frequencies in the rarity explorer

The bundled panel covers **61,407 alternate SNP alleles at 60,024 sites** in 83 selected regions across chromosomes 1–22, X and Y. It includes 46,521 alternate alleles with a global frequency below 0.1% in this sample. All records have a GRCh38 placement and 61,353 have a matching GRCh37 placement. These regions cover about 1.36 million bases in total. Most of the genome, mitochondrial DNA, structural variants and indels are outside this panel. An empty result tells you nothing about the frequency of alleles outside its coverage.

Frequencies use the [Genome Aggregation Database (gnomAD) v4.1.1](https://gnomad.broadinstitute.org/news/2026-03-gnomad-v4-1-1/) whole-genome sample. The population allele count (AC) divided by the allele number (AN) measures the fraction of counted chromosome copies carrying a particular alternate allele. One person's DNA can contribute more than one copy. The ranking describes that sample, and frequency alone establishes neither ancestry nor clinical significance. The optional chromosome 22 **exome** reference remains a separate sample.

## Public input and selection

- [Panel anchors](../tools/reference/gnomad_panel.tsv) select one 16,384-base tabix window per row. The list includes public markers used by the app's everyday traits and research topics and windows with clusters of SNPedia identifiers. This deliberately favors areas with existing context. An anchor selects a region and can itself be absent from the filtered data.
- The [gnomAD genome sites files](https://gnomad.broadinstitute.org/downloads) supply the forward reference and alternate bases, rsID, chromosome, GRCh38 position, AC and AN. We retain single-base substitutions with `FILTER=PASS`, an explicit rsID, at least five alternate copies and at least 1,000 counted alleles. The thresholds limit panel size and omit extremely sparse observations. The builder verifies AC/AN against the release's rounded AF. Multiple alternate alleles at one site remain distinct.
- [NCBI dbSNP](https://www.ncbi.nlm.nih.gov/snp/docs/RefSNP_about/) supplies GRCh37 coordinates via the [GCF_000001405.25 VCF](https://ftp.ncbi.nlm.nih.gov/snp/latest_release/VCF/) dated January 15, 2025. Each `search37` is a public search hint around the corresponding location. Only a single matching location in the three searched GRCh37 windows on the same primary chromosome, with the same rsID, REF and ALT, qualifies. If the source disagrees or lacks that allele, the row remains GRCh38 only. The browser never converts a personal coordinate between builds.
- The app reads a fixed, lazy-loaded [public extract](../src/data/gnomadPanel.json). Personal files and variant identifiers never enter a server request. Rows store space-separated rsID, chromosome, one-based GRCh37 position (or `-`), one-based GRCh38 position, REF, ALT, AC and AN. The app decompresses no individual source VCF and runs no upstream variant queries.

## Rebuild or expand

Run from the repository root with Python 3.10+ and curl. The first build uses HTTP byte ranges, about 370 MB of public compressed VCF slices plus indexes, cached under `.reference-cache/gnomad`. The builder reads the public GRCh38 genome release and dbSNP GRCh37 index, checks its pinned dbSNP index SHA-256, and verifies BGZF block integrity. The checked-in JSON is sufficient for a normal app build.

```sh
python3 tools/reference/gnomad_panel.py
python3 -m unittest tools.reference.tests.test_gnomad_panel
bun test tests/rarity.test.ts
```

To add regions, expand the public list with one row per distinct GRCh38 window and run the generator with `--anchors PATH` and `--output PATH` for review. Use a fresh `--cache PATH` when upgrading upstream releases and review any change to the pinned NCBI index before updating it. Use only public anchors, since the build-time requests reveal which intervals are fetched. For larger independently downloaded datasets, the [reference pack builder](reference-data.md) accepts full per-chromosome gnomAD sites VCFs.

The public extract has SHA-256 `01baa9fca105066adac314fd5b6a4e52a4763a7d51c969cdb1d6500ee8384612`.

## Credits

Thanks to gnomAD, the Broad Institute and all contributing studies. The panel uses the [CC0 primary frequency data](https://github.com/broadinstitute/gnomad-browser/blob/main/browser/about/policies/terms.md) and excludes third-party functional predictions. Thanks to NCBI and dbSNP contributors for public placements. See the [NCBI molecular data policy](https://www.ncbi.nlm.nih.gov/home/about/policies/).
