import { expose } from "comlink";
import type { UserGenotype } from "../types/snp";
import { compareFiles, type ComparisonFilter } from "../utils/fileComparison";
import { parseFileBlobWithDetection } from "./fileParsing";

// One worker per selected comparison. The owner terminates it on cancel,
// clear, replacement, and unmount. No second-file data goes in shared caches.
let first: UserGenotype[] = [];
let result: ReturnType<typeof compareFiles> | undefined;
const api = {
  append(chunk: UserGenotype[]) {
    for (const call of chunk) first.push(call);
  },
  async compare(file: File, progress: (message: string) => void) {
    progress("Reading the second file…");
    let last = 0;
    const parsed = await parseFileBlobWithDetection(file, (n, total) => {
      const now = performance.now();
      if (now - last < 150 || total <= 0) return;
      last = now;
      progress(`Reading the second file · ${Math.round((n * 100) / total)}%`);
    });
    if (!parsed.genotypes.length) {
      throw new Error(
        parsed.report
          ? "This report contains no imported genotype calls. Select a DNA export."
          : parsed.errors[0] || parsed.warnings?.[0] || "No genotype calls found. Choose a file with genotype data.",
      );
    }
    progress("Checking shared markers and comparing calls…");
    result = compareFiles(first, parsed.genotypes);
    first = [];
    return { ...result.summary, warnings: parsed.warnings ?? [], errors: parsed.errors.length };
  },
  page(filter: ComparisonFilter) {
    if (!result) throw new Error("Compare two exports before browsing their results.");
    return result.page(filter);
  },
};
export type CompareFilesApi = typeof api;
expose(api);
