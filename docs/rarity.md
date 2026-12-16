# Rarity explorer

Open **Explore → Rarest variants** after importing a file or choosing the synthetic sample. The summary highlights up to three of the rarest variants. Expand **Search, filter and export variants** for the full list. Each row shows a distinct alternate allele observed in the file, its build and forward reference position, the original genotype and strand, and the allele count and denominator from the selected gnomAD sample. Smaller frequencies sort first. An alternate allele can be common.

The included panel contains selected sites. Its release and coverage appear under **Coverage and ranking method**. To use an additional gnomAD pack, enable it in **Data sources** and update the analysis. The **Downloaded pack** option appears when the enabled pack supplies eligible matches. The two rankings stay separate because sample selection, coverage and filtering can change frequencies. The chromosome 22 exome pack, for example, excludes source alleles below 0.1%. See the [gnomAD v4.1 notes](https://gnomad.broadinstitute.org/news/2024-04-gnomad-v4-1/) and [reference pack guide](reference-data.md).

Select a frequency range or search by variant ID or chromosome and position. **Export filtered CSV** writes all matching rows across pages, including the sample label and unrounded frequency fraction. The CSV contains genetic data. The app performs matching and filtering locally and does not request specific variant URLs.

## How a row qualifies

- The file must declare a compatible build and strand. Exact chromosome, position and called alternate allele must agree. We check the reference allele when supplied. For an ID-less VCF call the exact site and alleles can establish a match. The included panel rejects conflicting explicit rsIDs.
- The panel ranks single-base variants. Downloaded packs can also supply exact forward sequence matches with explicit allele boundaries. No sequence alignment or coordinate conversion runs on personal calls.
- An alternate allele appears once per build, position, REF and ALT. Duplicate calls and homozygotes do not increase the counts. Conflicting records and unresolved calls stay out of the results.
- We use only passing sample records with positive integer alternate allele count (AC) and total allele number (AN), where AC ≤ AN. Frequency is AC divided by AN. A reported AF must agree within a relative tolerance of 0.00001 to accommodate rounded VCF values. Zero, missing or malformed counts provide no rank. [gnomAD explains why a zero denominator cannot establish frequency](https://gnomad.broadinstitute.org/news/changelog/).
- Counts describe sampled copies of the allele. They do not measure carrier prevalence, estimate disease risk or establish a cause. The frequency ranges are browsing filters. An allele absent from these results could be outside the panel, untested, unconfirmed, or missing eligible reference counts.
