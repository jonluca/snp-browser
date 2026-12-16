import { expose } from "comlink";
import initSqlJs, { type Database, type SqlJsStatic } from "sql.js";
import sqlWasmUrl from "sql.js/dist/sql-wasm-browser.wasm?url";
import type { UserGenotype, MatchedSNP, ParseResult, MatchedGenoset, SNPRecord } from "../types/snp";
import { parserRegistry } from "../parsers";
import { parseFileWithDetection, parseFileBlobWithDetection } from "./fileParsing";
import { matchGenosets } from "./genosetMatching";
import { matchSNPsInBatches } from "./snpMatching";
import { searchSNPs, type SNPSearchFilters } from "./snpSearch";
import { ReferenceStore } from "./referenceStore";
import { mergeReferenceMatches } from "./referenceMatching";
import type { ReferenceDownloadProgress } from "../types/annotations";
import type { ReferenceLocation } from "./referenceQueries";
import { analyzeTraits } from "../utils/traitAnalysis";
import { analyzeHaplogroups } from "../utils/haplogroupAnalysis";
import { buildSnpediaGeneHints } from "./snpediaGeneHints";
import type { ImportProgress, MatchProgress } from "../types/progress";

let sqlModulePromise: Promise<SqlJsStatic> | null = null;
function getSqlModule(): Promise<SqlJsStatic> {
  sqlModulePromise ??= initSqlJs({ locateFile: (file) => (file.endsWith(".wasm") ? sqlWasmUrl : file) });
  return sqlModulePromise;
}
const referenceStore = new ReferenceStore(async (bytes) => new (await getSqlModule()).Database(bytes));
let referenceInitialization: Promise<unknown> | undefined;

function importProgressReporter(onStatus?: (progress: ImportProgress) => void) {
  let previous: ImportProgress | undefined;
  let lastUpdate = 0;
  return (progress: ImportProgress) => {
    if (!onStatus) return;
    const now = performance.now();
    const changedStage = previous?.stage !== progress.stage || previous?.unit !== progress.unit;
    const changedCount = previous?.current !== progress.current || previous?.total !== progress.total;
    // gzip can report all compressed bytes read while decompression continues.
    // Send that count once, without flooding Comlink or treating it as completion.
    if (!changedStage && !changedCount) return;
    const reachedTotal = progress.total !== undefined && progress.current === progress.total;
    if (changedStage || previous?.total !== progress.total || reachedTotal || now - lastUpdate >= 100) {
      onStatus(progress);
      previous = progress;
      lastUpdate = now;
    }
  };
}

/**
 * Worker state - holds the loaded database
 */
let db: Database | null = null;
let snpsTableColumns = new Set<string>();

const DB_CACHE_NAME = "snp-browser-db-v1";
function loadTableColumns(database: Database, tableName: "snps"): Set<string> {
  const columns = new Set<string>();
  const stmt = database.prepare(`PRAGMA table_info(${tableName})`);

  while (stmt.step()) {
    const row = stmt.getAsObject();
    if (typeof row.name === "string") {
      columns.add(row.name);
    }
  }

  stmt.free();
  return columns;
}

async function readCachedDatabase(dbPath: string): Promise<Uint8Array | null> {
  if (!("caches" in globalThis)) {
    return null;
  }

  try {
    const cache = await caches.open(DB_CACHE_NAME);
    const cachedResponse = await cache.match(dbPath);
    if (!cachedResponse?.ok) {
      return null;
    }

    return new Uint8Array(await cachedResponse.arrayBuffer());
  } catch (error) {
    console.warn("Unable to read cached database:", error);
    return null;
  }
}

async function writeDatabaseCache(dbPath: string, dbBuffer: Uint8Array<ArrayBuffer>): Promise<void> {
  if (!("caches" in globalThis)) {
    return;
  }

  try {
    const cache = await caches.open(DB_CACHE_NAME);
    await cache.put(dbPath, new Response(dbBuffer, { headers: { "content-type": "application/vnd.sqlite3" } }));
  } catch (error) {
    console.warn("Unable to cache database:", error);
  }
}

async function fetchDatabase(dbPath: string, onProgress: (progress: number) => void): Promise<Uint8Array> {
  const cachedDatabase = await readCachedDatabase(dbPath);
  if (cachedDatabase) {
    onProgress(85);
    return cachedDatabase;
  }

  const response = await fetch(dbPath, {
    credentials: "omit",
  });
  if (!response.ok) {
    throw new Error(`Failed to load database: ${response.statusText}`);
  }

  const contentLength = response.headers.get("content-length");
  const total = contentLength ? parseInt(contentLength, 10) : 0;

  const reader = response.body?.getReader();
  if (!reader) {
    throw new Error("Response body is not readable");
  }

  const chunks: Uint8Array[] = [];
  let receivedLength = 0;
  let lastProgress = 30;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    chunks.push(value);
    receivedLength += value.length;

    if (total > 0) {
      // Progress from 30% to 80% during download.
      const downloadProgress = 30 + Math.min(50, Math.round((receivedLength / total) * 50));
      if (downloadProgress !== lastProgress) {
        onProgress(downloadProgress);
        lastProgress = downloadProgress;
      }
    }
  }

  onProgress(85);

  const dbBuffer = new Uint8Array(receivedLength);
  let position = 0;
  for (const chunk of chunks) {
    dbBuffer.set(chunk, position);
    position += chunk.length;
  }

  void writeDatabaseCache(dbPath, dbBuffer);

  return dbBuffer;
}

/**
 * Worker API exposed via Comlink
 */
const workerApi = {
  /**
   * Parses a DNA file with automatic format detection or specified parser
   *
   * @param fileContent - The raw file content
   * @param onProgress - Progress callback
   * @param parserId - Optional parser ID (e.g., '23andme', 'ancestry'). If not specified, format is auto-detected.
   */
  async parseFile(
    fileContent: string,
    onProgress: (current: number, total: number) => void = () => undefined,
    parserId?: string,
    onStatus?: (progress: ImportProgress) => void,
  ): Promise<ParseResult & { detectedFormat?: string }> {
    const report = importProgressReporter(onStatus);
    const result = await parseFileWithDetection(fileContent, onProgress, parserId, report);
    report({ stage: "summarizing" });
    result.traits = analyzeTraits(result.genotypes);
    result.haplogroups = analyzeHaplogroups(result.genotypes);
    report({ stage: "preparing" });
    return result;
  },

  /**
   * Parses a DNA file Blob. VCF/gVCF files are streamed in the worker so large files
   * do not need to be read into one main-thread string before parsing.
   */
  async parseFileBlob(
    file: File,
    onProgress: (current: number, total: number) => void = () => undefined,
    parserId?: string,
    onStatus?: (progress: ImportProgress) => void,
  ): Promise<ParseResult & { detectedFormat?: string }> {
    const report = importProgressReporter(onStatus);
    const result = await parseFileBlobWithDetection(file, onProgress, parserId, report);
    report({ stage: "summarizing" });
    result.traits = analyzeTraits(result.genotypes);
    result.haplogroups = analyzeHaplogroups(result.genotypes);
    report({ stage: "preparing" });
    return result;
  },

  // The UI can display summaries while matching. Keep the original calls in
  // this invocation so the UI never has to clone the upload back to the worker.
  async analyzeFile(
    file: File,
    onStatus: (progress: ImportProgress) => void,
    onParsed: (result: ParseResult & { detectedFormat?: string }) => Promise<void>,
    onMatchProgress: (progress: MatchProgress) => void,
  ): Promise<{ matches: MatchedSNP[]; genosets: MatchedGenoset[] }> {
    const result = await workerApi.parseFileBlob(file, undefined, undefined, onStatus);
    await onParsed(result);
    if (!result.genotypes.length) return { matches: [], genosets: [] };
    return workerApi.matchSNPs(result.genotypes, onMatchProgress);
  },

  /**
   * Get list of all available parsers
   */
  getAvailableParsers() {
    return parserRegistry.getAll().map((p) => ({
      id: p.metadata.id,
      name: p.metadata.name,
      description: p.metadata.description,
      fileExtensions: p.metadata.fileExtensions,
      providerUrl: p.metadata.providerUrl,
    }));
  },

  /**
   * Detect file format without parsing
   */
  detectFileFormat(fileContent: string) {
    const detection = parserRegistry.detectFormat(fileContent);
    return {
      detectedParser: detection.parser
        ? {
            id: detection.parser.metadata.id,
            name: detection.parser.metadata.name,
            confidence: detection.candidates[0]?.validation.confidence || 0,
          }
        : null,
      confident: detection.confident,
      allCandidates: detection.candidates.map((c) => ({
        id: c.parser.metadata.id,
        name: c.parser.metadata.name,
        confidence: c.validation.confidence,
        reason: c.validation.reason,
      })),
    };
  },

  /**
   * Loads the database from a URL
   */
  async loadDatabase(dbPath: string, onProgress: (progress: number) => void): Promise<void> {
    try {
      onProgress(0);

      // Initialize SQL.js
      onProgress(10);
      const SQL = await getSqlModule();

      onProgress(30);

      const dbBuffer = await fetchDatabase(dbPath, onProgress);

      onProgress(90);

      // Create database instance
      db = new SQL.Database(dbBuffer);
      snpsTableColumns = loadTableColumns(db, "snps");

      onProgress(100);
    } catch (error) {
      db = null;
      snpsTableColumns = new Set<string>();
      throw error;
    }
  },

  /**
   * Gets database statistics
   */
  getDatabaseStats(): { totalSNPs: number } {
    if (!db) {
      throw new Error("Database not loaded");
    }

    try {
      const result = db.exec("SELECT COUNT(*) as count FROM snps");
      if (result.length > 0 && result[0].values.length > 0) {
        return { totalSNPs: result[0].values[0][0] as number };
      }
    } catch (error) {
      console.error("Error getting database stats:", error);
    }
    return { totalSNPs: 0 };
  },

  // Keep matches in this worker until genosets are checked. Sending the whole
  // result once also preserves shared SNP objects inside the genoset results.
  async matchSNPs(
    genotypes: UserGenotype[],
    onProgress: (progress: MatchProgress) => void,
  ): Promise<{ matches: MatchedSNP[]; genosets: MatchedGenoset[] }> {
    await referenceInitialization?.catch(() => undefined);
    let lastPercent = -1;
    const report = (percent: number) => {
      const current = Math.floor(percent);
      if (current === lastPercent) return;
      lastPercent = current;
      onProgress({ stage: "matches", current, total: 100, unit: "percent" });
    };
    const snpediaMatches = db
      ? await matchSNPsInBatches(db, snpsTableColumns, genotypes, (current, total) =>
          report((70 * current) / Math.max(total, 1)),
        )
      : [];
    const { summaries } = await referenceStore.match(
      genotypes,
      (current, total) => report(70 + (30 * current) / Math.max(total, 1)),
      true,
      buildSnpediaGeneHints(snpediaMatches),
    );
    report(100);
    // Alias resolution can suppress conflicting genotype evidence. Only the
    // final merged results may contribute to a genoset.
    const matches = mergeReferenceMatches(genotypes, snpediaMatches, summaries);
    let genosets: MatchedGenoset[] = [];
    if (db) {
      onProgress({ stage: "genosets" });
      try {
        genosets = matchGenosets(db, matches, (current, total) =>
          onProgress({ stage: "genosets", current, total, unit: "genosets" }),
        );
      } catch (error) {
        // Older databases can lack a genosets table.
        console.error("Error matching genosets:", error);
      }
    }
    return { matches, genosets };
  },

  /**
   * Search/browse SNPs with filtering
   */
  async searchSNPs(filters: SNPSearchFilters): Promise<{ results: SNPRecord[]; total: number }> {
    if (filters.referencePackId) {
      const page = await referenceStore.search(filters.referencePackId, filters);
      const pack = referenceStore.getStates().find((state) => state.pack.id === filters.referencePackId)?.pack;
      return {
        total: page.total,
        results: page.annotations.map((annotation) => ({
          rsid:
            annotation.rsid ||
            (annotation.chromosome && annotation.position
              ? `${annotation.chromosome}:${annotation.position}${annotation.alt ? ` ${annotation.ref || "?"}>${annotation.alt}` : ""}`
              : annotation.gene || annotation.id),
          referenceKey: `${annotation.source}:${annotation.id}`,
          referenceSource: annotation.source,
          sourceUrl: annotation.url,
          content: annotation.summary || annotation.title,
          gene: annotation.gene,
          chromosome: annotation.chromosome,
          position: annotation.position?.toString(),
          annotations: [
            {
              ...annotation,
              fields: {
                ...annotation.fields,
                sourceVersion: pack?.version ?? "",
                referenceBuiltAt: pack?.builtAt ?? "",
                upstreamRelease: pack?.sourceRelease ?? null,
              },
              matchType: annotation.scope === "gene" ? ("gene" as const) : ("locus" as const),
              matchReason: "Reference evidence; no uploaded genotype is being interpreted here.",
            },
          ],
        })),
      };
    }
    if (!filters.referenceExport) referenceStore.cancelSearch();
    if (!db) throw new Error("Database not loaded. Call loadDatabase first.");
    return searchSNPs(db, snpsTableColumns, filters);
  },

  async initializeReferenceCatalog(manifestUrl: string) {
    const initialization = referenceStore.initialize(manifestUrl);
    referenceInitialization = initialization;
    return initialization;
  },
  getReferenceStates() {
    return referenceStore.getStates();
  },
  async downloadReferencePack(packId: string, onProgress: (progress: ReferenceDownloadProgress) => void) {
    return referenceStore.download(packId, onProgress);
  },
  async removeReferencePack(packId: string) {
    return referenceStore.remove(packId);
  },
  async clearReferencePacks() {
    return referenceStore.clear();
  },
  cancelReferenceSearch(searchId?: string) {
    referenceStore.cancelSearch(searchId);
  },
  async setReferenceEnabled(packId: string, enabled: boolean) {
    return referenceStore.setEnabled(packId, enabled);
  },
  async getReferenceAnnotations(rsid: string, location?: ReferenceLocation) {
    return referenceStore.lookup(rsid, location);
  },
  async getMatchedAnnotations(user: UserGenotype | MatchedSNP, ambiguous = false) {
    const { evidence } = await referenceStore.match([user], () => undefined, false, buildSnpediaGeneHints([user]));
    const entries = evidence.get(user.rsid.toLowerCase()) ?? [];
    return ambiguous
      ? entries.map((annotation) => ({
          ...annotation,
          matchType: "unresolved" as const,
          matchReason: "This file contains conflicting calls or coordinates for the same variant.",
        }))
      : entries;
  },
};

export type SNPMatcherWorkerApi = typeof workerApi;

// Expose the API to Comlink
expose(workerApi);
