# Chromosome browser

After importing a file, choose a chromosome to see entries in position order. Each strip spans one chromosome independently. The number at its right is the count of imported rows, including duplicates and any retained no-calls. A blank interval means the file has no entries there. No reference genotype or sequencing coverage can be inferred from a gap.

Choose a bar to zoom in, use the arrows to pan, or open **Go to an exact range** to enter a one-based start and end in base pairs. Both endpoints are included. Each bar represents a coordinate interval and its height reflects the number of file entries relative to the largest count in view. Focusing a populated bar reveals its range and counts. The same navigation is available from the keyboard. **Reset** restores the entire chromosome.

Colors show the highest reading priority in each interval using the same rules as **Matches**. They represent review order only. The list filter works on each entry's highest priority, leaving the chart and chromosome totals unchanged. An entry can have several linked records without increasing the entry count. Choose **View** for the specific reference record, evidence, and limitations. The map reuses the current analysis, so update it after changing enabled sources.

## Coordinates

- GRCh37, GRCh38, and unidentified builds are kept separate. If the file contains multiple builds, the selector opens on the build with the most rows.
- Nuclear chromosome lengths follow the [GRC chromosome tables](https://www.ncbi.nlm.nih.gov/grc/human/data?asm=GRCh38.p14) and UCSC's [hg19](https://hgdownload.soe.ucsc.edu/goldenPath/hg19/bigZips/hg19.chrom.sizes) and [hg38](https://hgdownload.soe.ucsc.edu/goldenPath/hg38/bigZips/hg38.chrom.sizes) primary sequences. The mitochondrial scale uses the 16,569 bases of [rCRS NC_012920](https://fr.mitomap.org/foswiki/bin/view/MITOMAP/MitoSeqs). Explicitly unsupported mitochondrial references are kept off that scale.
- Unknown builds use the last reported position for each chromosome. These coordinates are unverified. The app makes no cross-build conversions.
- **Unplaced** retains file order for records with unsupported contigs, missing or invalid positions, coordinates above the known chromosome length, values outside the positive 32-bit unsigned range, or unsupported mitochondrial references. Sequence calls are plotted at their supplied start position only.

The index stores file row numbers, positions, and reading priorities locally. Matching uses the full declared call identity and mitochondrial reference. Range queries use binary search over the sorted row numbers. This view makes no network requests or persistent copies of personal data.
