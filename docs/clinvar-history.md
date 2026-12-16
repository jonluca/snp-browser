# ClinVar history

Reopen a DNA file, go to **Explore DNA → ClinVar history**, then select a release pair to see classification and review changes that overlap your calls. The dates apply to the public releases. The app does not remember when you last opened a file or store your previous findings.

The default view shows only matches to the archived alternate allele. A matching rsID on its own cannot establish a match. The allele check requires a known build, chromosome, exact position, supported strand, concordant calls and a compatible reference base when supplied. A coordinate-only VCF call also needs an explicit matching reference base. Unresolved calls and other alleles have separate views. All matching uses the same static public download, regardless of the variants in the file. The local browser cache can retain the public comparison for offline use.

## Coverage

Data come from the [NCBI ClinVar monthly archives](https://ftp.ncbi.nlm.nih.gov/pub/clinvar/tab_delimited/archive/). See the [ClinVar download guide](https://www.ncbi.nlm.nih.gov/clinvar/docs/downloads/) and [release calendar](https://www.ncbi.nlm.nih.gov/clinvar/docs/release_cycle/).

| Earlier release | Later release | Classification only | Review only |  Both | Total |
| --------------- | ------------- | ------------------: | ----------: | ----: | ----: |
| 2025-12-04      | 2026-12-03    |               1,146 |       2,559 | 1,606 | 5,311 |
| 2026-09-03      | 2026-12-03    |                 279 |         773 |   503 | 1,555 |
| 2025-12-04      | 2026-09-03    |                 979 |       2,001 | 1,297 | 4,277 |

These are differences between two snapshots of the variant-level germline summary. The comparison keeps SNVs with one RCV accession and one identified condition. It retains each listed germline classification and review status as supplied by ClinVar. Review status describes the evidence review process. A change can reflect new submissions or a wording update.

The builder requires both GRCh37 and GRCh38 placements on the main nuclear chromosomes, an rsID, and identical ClinVar variation ID, allele ID, rsID, RCV accession, condition name and identifiers, gene, chromosomal accessions, REF/ALT bases and per-build VCF coordinates across the two releases. It excludes new and removed records, ambiguous placements, somatic and oncogenic classifications, multi-condition records and missing or nonspecific condition names. A difference that reverted between snapshots will be invisible. Additional conditions, changed identifiers and records outside this subset can also prevent a match.

Archived findings may differ from the current [ClinVar record](https://www.ncbi.nlm.nih.gov/clinvar/). Open the linked record to check the latest submissions. An empty result cannot rule out a condition. Seek clinical confirmation before making medical decisions. See [ClinVar guidance on using the data](https://www.ncbi.nlm.nih.gov/clinvar/docs/maintenance_use/) and [NCBI usage policies](https://www.ncbi.nlm.nih.gov/home/about/policies/).

## Rebuilding

The checked-in public asset is a gzip-compressed JSON file. Its binary extension avoids HTTP servers treating the compressed payload as a transfer encoding. Vite includes it in the versioned offline app. A production build needs no upstream downloads.

To refresh the data with Python 3.11 or later, download the three public source files into the ignored cache and run the reproducible builder. The builder verifies SHA-256 fingerprints pinned in the script before reading the input. Expect about 1.3 GB of compressed input.

```sh
mkdir -p .reference-cache/history
for month in 2025-12 2026-09 2026-12; do
  file="variant_summary_${month}.txt.gz"
  curl --fail --location --retry 3 "https://ftp.ncbi.nlm.nih.gov/pub/clinvar/tab_delimited/archive/$file" \
    --output ".reference-cache/history/$file"
done
python3 tools/reference/clinvar_history.py
python3 -m unittest tools/reference/tests/test_clinvar_history.py
bun test tests/clinVarHistory.test.ts
```

To add another release, verify the publication date and checksum, update the archive list in the builder, then review the generated comparison counts and tests before distribution. Each interval compares its two endpoints independently.
