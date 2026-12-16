# Comparing two exports

Open one DNA export, switch to **Tools → Compare files**, and select a second export from the same person. You can also start with the synthetic sample and choose **Compare with second demo**. The second file runs through the ordinary importer, including ZIP detection, VCF quality filters and single-sample checks. A report without genotype calls cannot be compared.

Open **Search and compare individual markers** to filter the results into five groups.

- **Agree** and **Disagree** include single-base calls on the same declared build, chromosome and position. Both strands must be known. The browser complements minus-strand bases and ignores allele order, including phase. A haploid call cannot be compared with a diploid call.
- **First only** and **Second only** count supported SNPs with no linked call in the other import. An omitted or filtered marker does not establish a reference genotype. Exports on different builds can contain the same biological site under different names and positions.
- **Unresolved** covers missing calls, unknown metadata, different builds, ambiguous repeat calls, conflicting IDs or reference bases, unsupported mitochondrial references and sequence variants. The row explains the first blocking issue.

The browser links calls by normalized rsID, provider i-number or exact supported genomic location. This also links a VCF entry without an rsID to an unambiguous entry at the same site. Linked duplicates count once. Each row shows up to three retained entries per file and counts any further entries. Search by ID or chromosome and position scans every entry in each group.

The agreement denominator includes only the first two categories. Agreement cannot establish identity, relatedness or the accuracy of either export. No coordinate conversion or genotype merging occurs. The extra trait list compares the two independently evaluated sets of everyday trait cards. Open the second export separately to examine its results.

The comparison runs in a separate browser worker and keeps both input sets in memory while active. Only one page of results is sent to the interface at a time. Canceling, clearing the comparison or closing the analysis terminates that worker. No personal data enters reference downloads or persistent storage.
