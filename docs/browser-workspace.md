# Browser DNA workspace

All personal DNA parsing, reference matching, trait suggestions, browsing, and CSV export run on the user's device. Python tools prepare public reference assets before publication; they never run a personal analysis service. The browser only requests public app files, catalog URLs, and versioned reference shards. It does not put personal variants into upstream requests.

## Try a sample

Choose **Try sample** on the start page. The sample is a fictional GRCh37 export with deliberately chosen genotypes. It uses real public marker locations, including sites in the [AADR panel](aadr.md). Its allele pairs were chosen for demonstrations independently of the reference individuals. The sample is processed through the same importer and matching code as a local file. It is unsuitable for estimating typical carrier frequencies or testing the accuracy of predictions.

- In **Explore**, choose **Research topics**, open **Coffee**, and look for `rs1260326`. Expand the marker to see the study design and sample.
- Open **Tools → Chromosomes**, select a region and filter to **With matches**. Opening a result takes you to its exact reference entry. See the [map guide](chromosomes.md) for details.
- In **Tools → Compare files**, choose **Compare with second demo**. The second synthetic export changes one genotype, omits one marker and adds two others. Open the same view with a personal file to [compare two exports locally](compare-files.md). Clearing the comparison removes the second file. Starting over clears both files.
- Use **Data sources → Included with the app** for shortcuts to the research panels. The **Explore** menu switches between panels on desktop and mobile.

## Overview

The default panel presents [11 everyday traits](trait-markers.md). It covers lactose digestion, earwax type, eye pigmentation, bitter taste, freckling, alcohol flushing, floral scent sensitivity, asparagus odor detection, cilantro taste, hair thickness and hair shape. Open a row to see the explanation and genotype. Expand **Evidence and limitations** for the studies, populations and allele mapping. **Traits without estimates** groups the missing, conflicting and unresolved markers. Suggestions become available after parsing while reference matching continues.

The rules require a known genome build, matching chromosome/position, explicit strand orientation, and compatible alleles. Missing markers, unresolved orientation, no-calls, and conflicting duplicates do not produce a guess. These are single-marker associations, not ancestry estimates, diagnoses, or personal risk scores. Rule versions and evidence travel with the local CSV export.

**Family lines** shows direct paternal and maternal estimates when the file supports them. Open either line to inspect the markers. The trait and family line exports include all results, even when rows are closed.

**Matches** lists reference records. Choose a variant for the summary and open its evidence or source notes for more detail. Under **Tools**, choose **Imported calls** to search individual file entries or **Source report** for an imported report. A report without genotype data opens directly.

## Explore

These views use fixed public extracts that ship with the application. Each panel explains its inclusion criteria. A missing entry can mean the file lacked a marker, the panel omitted it, or the available data could not establish its identity.

| View                                          | What you can explore                                                                                                                                                                                                |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Research topics](research-topics.md)         | 1,937 published associations for body clock, sleep duration, coffee and mosquito bites. An rsID overlap shows that a site was studied. Effect alleles remain unverified.                                            |
| [Marker combinations](marker-combinations.md) | Three checklists for bitterness, pigmentation and lactase persistence. Each lists missing or uncertain markers and explains what remains unknown without phase.                                                     |
| [Rarest variants](rarity.md)                  | Alternate allele frequencies across [83 selected gnomAD regions](gnomad-panel.md) on chromosomes 1–22, X and Y. The panel covers a small fraction of the genome. Downloaded gnomAD matches have a separate ranking. |
| [Populations](populations.md)                 | Compare 176 selected markers across 26 reference populations and explore how often neighboring alleles occur together.                                                                                              |
| [Gene expression](expression.md)              | Tissue-level research from GTEx and the eQTL Catalogue. The studies cannot measure your individual RNA levels.                                                                                                      |
| [Ancient DNA](ancient-dna.md)                 | Inspect ten published archaic markers or compare sites with five [ancient reference individuals](aadr.md). Shared alleles do not determine ancestry or kinship.                                                     |
| [ClinVar history](clinvar-history.md)         | Compare December 2025, September 2026 and December 2026 classifications and review status for selected single-condition records. The dates refer to public releases. No personal history needs to be saved.         |

## Optional public data

The current catalog is `https://static.snpbrowser.com/references/manifest-v2.json`. The original catalog remains available for older clients. Existing shard cache entries are reused and original source preferences are used when no v2 preferences exist.

Alongside SNPedia and the original seven packs (ClinVar, GWAS Catalog, dbSNP, gnomAD, Ensembl, ClinPGx, and CPIC), five additions provide 102,829 annotation records in 36,977,883 compressed bytes:

| Addition     | Records | Download bytes | Interpretation                                                                   |
| ------------ | ------: | -------------: | -------------------------------------------------------------------------------- |
| ClinGen      |   3,670 |        902,355 | Curated gene–disease validity                                                    |
| Orphanet     |   8,503 |      1,926,102 | Rare-disease gene relationships, preserving relationship types                   |
| UniProt      |  70,891 |     10,660,858 | rsID-linked protein variant context, not an inferred protein allele match        |
| Open Targets |   3,667 |        844,113 | Selected FinnGen credible sets for Alzheimer's, Parkinson's, and Crohn's disease |
| HPO          |  16,098 |     22,644,455 | Gene–disease clinical features, including explicitly excluded features           |

Open Targets coverage is a clearly named subset; the credible-set probability is not a person's disease probability. Gene-only evidence is labeled as gene context and never promoted to an allele-specific finding. PanelApp has an import adapter but no distributed pack while access and redistribution remain unresolved.

The library shows coverage, source releases, licenses, and download sizes before download. Search and evidence-type filters, plus a packs-under-25-MiB filter, help control storage. Downloads are optional and can be disabled, removed, or canceled. New source choices can be applied to an open analysis without reopening the file.

See [curated sources](curated-references.md), [Open Targets](open-targets-reference.md), and [HPO](phenotype-reference.md) for provenance and build commands. Source license and attribution files are published alongside the immutable data shards. `tools/reference/publish.py` verifies assets and the preserved baseline before publishing the new catalog last.

## Offline and privacy

Production builds save integrity-verified public app files with a service worker. After the first successful online load, the app and downloaded references can be reopened offline. The development server does not install this worker. A new app version waits until all old tabs close, so an update cannot reload an open DNA analysis.

Personal DNA, reports, suggestions, and match details remain in tab memory. Reloading or closing the tab clears them; reopen the file to analyze again. Browser storage contains public app files, public reference data, and source preferences. Open **Workspace settings** using the gear in the header to check offline availability, view storage usage, and request persistent storage. The browser may decline the request. Offline use requires saving the app and wanted sources first.
