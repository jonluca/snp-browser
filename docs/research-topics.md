# Research topics

Select a topic to see how many of its published marker IDs appear in your imported calls. The search box accepts an rsID, gene, study accession, publication title, author or PubMed ID. Expand a row for the reported trait, study population, P value and links to the paper and catalog record. The list starts with markers in the file. Clear **Only markers in this file** to include every published marker in the topic.

| Topic and example paper                                                     | Distinct rsIDs | Associations | Study accessions | Papers |
| --------------------------------------------------------------------------- | -------------: | -----------: | ---------------: | -----: |
| [Morning and evening preference](https://pubmed.ncbi.nlm.nih.gov/30696823/) |            539 |          581 |                8 |      5 |
| [Coffee consumption](https://pubmed.ncbi.nlm.nih.gov/25288136/)             |            179 |          210 |               15 |     13 |
| [Sleep duration](https://pubmed.ncbi.nlm.nih.gov/30846698/)                 |            476 |          565 |               18 |     11 |
| [Mosquito bite size and itch](https://pubmed.ncbi.nlm.nih.gov/28199695/)    |            456 |          581 |                4 |      1 |

Across all topics there are 1,647 distinct rsIDs, 1,937 association records, 45 study accessions and 28 publications. Some overlap between topics. A study accession identifies an analysis in the catalog. Analyses can reuse participants, and markers can be inherited together. The panel preserves the association rows even when they come from a single paper or fall short of genome-wide significance. The text beside a P value can identify a specific subgroup or an adjustment for another marker. For instance, the catalog lists separate analyses for rs35333999 with and without adjustment for rs11895698.

## What counts as coverage

Only an explicit rsID in the retained calls counts. A file entry with a missing genotype still identifies a marker. Repeated entries count once. If records with the same ID disagree, the panel withholds the genotype. A build and strand are unnecessary for ID lookup because the panel never attempts to interpret an allele or calculate a personal score. A missing marker can reflect the format, chip coverage or parser exclusions.

The topic data ships with the app and works without the full GWAS Catalog download. Browsing and searching run on the device. Following a paper or study link opens a public record by its publication or study ID.

## Source and rebuild

The panel uses the [NHGRI-EBI GWAS Catalog](https://www.ebi.ac.uk/gwas/) curated associations dated 2026-09-04, distributed under [EMBL-EBI terms of use](https://www.ebi.ac.uk/about/terms-of-use/). The app converts selected records into a compact index and links each study and publication. The input is the local GWAS pack `public-2026-09-07-grouped-gzip-v2` identified in [the manifest](../public/references/manifest-v2.json). The [pack provenance](../public/references/gwas/public-2026-09-07-grouped-gzip-v2/provenance.json) records the original TSV digest and retrieval details.

With the verified public GWAS shards present under `public/references`, run these commands from the repository root using Python 3.11 or later with SQLite deserialization support.

```sh
python3 tools/reference/research_topics.py
bun test tests/researchTopics.test.ts
```

The [extractor](../tools/reference/research_topics.py) verifies both SHA-256 hashes for each SQLite shard. It matches ten exact trait labels, checks single-rsID mappings and study metadata, and writes [the bundled index](../src/data/researchTopics.json) in a deterministic order. It excludes reported risk alleles and effect sizes because the input has no harmonized allele mapping. During a release update, review changed labels, counts, example papers and source terms before accepting a replacement. See [the reference build guide](reference-data.md) for the full catalog workflow.
