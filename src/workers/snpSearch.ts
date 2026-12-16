import type { Database } from "sql.js";
import type { SNPRecord } from "../types/snp";
import { ensureRsidIndex, prepareReferenceColumns, referenceCoordinates } from "./referenceColumns";

export type SNPSearchSort = "relevance" | "rsid-asc" | "rsid-desc";
export const MAX_REFERENCE_EXPORT_ROWS = 100_000;
export type ReferenceSearchMode = "variant" | "gene" | "all-fields";
export interface SNPSearchFilters {
  referenceSearchMode?: ReferenceSearchMode;
  referenceSearchId?: string;
  referenceExport?: boolean;
  referencePackId?: string;
  searchTerm?: string;
  chromosome?: string;
  gene?: string;
  clinicalSignificance?: string;
  disease?: string;
  sortBy?: SNPSearchSort;
  limit?: number;
  offset?: number;
}

const OPTIONAL_COLUMNS = ["gene", "gene_s", "clin_gene_name", "clin_sig", "clin_disease", "chromosome", "position"];

export function searchSNPs(
  database: Database,
  columns: Set<string>,
  filters: SNPSearchFilters,
): { results: SNPRecord[]; total: number } {
  const conditions: string[] = [];
  const params: (string | number)[] = [];
  const addLike = (candidates: string[], text: string) => {
    const available = candidates.filter((column) => columns.has(column));
    if (!available.length) return;
    conditions.push(`(${available.map((column) => `${column} LIKE ? ESCAPE '\\'`).join(" OR ")})`);
    // Search input is literal text; '%' and '_' must not turn into SQL wildcards.
    const term = `%${text.replace(/[\\%_]/g, "\\$&")}%`;
    params.push(...available.map(() => term));
  };
  const term = filters.searchTerm?.trim();
  if (term) addLike(["rsid", "gene", "gene_s", "content", "clin_disease", "clin_gene_name"], term);
  if (filters.gene?.trim()) {
    const genes = ["gene", "gene_s", "clin_gene_name"].filter((column) => columns.has(column));
    addLike(genes.length ? genes : ["content"], filters.gene.trim());
  }
  if (filters.clinicalSignificance)
    addLike(columns.has("clin_sig") ? ["clin_sig"] : ["content"], filters.clinicalSignificance);
  if (filters.disease?.trim())
    addLike(columns.has("clin_disease") ? ["clin_disease"] : ["content"], filters.disease.trim());
  if (filters.chromosome) {
    // Only a standalone chromosome filter needs every legacy article. When
    // narrowing a text search, parse just the rows that pass the text filters.
    if (!conditions.length && !columns.has("chromosome")) prepareReferenceColumns(database, columns);
    if (columns.has("chromosome")) {
      conditions.push("chromosome = ?");
    } else {
      database.create_function("article_chromosome", (content: unknown) =>
        typeof content === "string" ? referenceCoordinates(content).chromosome : null,
      );
      conditions.push("article_chromosome(content) = ?");
    }
    params.push(filters.chromosome);
  }
  const missingChromosome = !columns.has("chromosome");
  const missingPosition = !columns.has("position");
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  if (!where) ensureRsidIndex(database);
  const orderParams: string[] = [];
  let order = `rsid COLLATE NOCASE ${filters.sortBy === "rsid-desc" ? "DESC" : "ASC"}`;
  if ((!filters.sortBy || filters.sortBy === "relevance") && term) {
    order = `CASE WHEN rsid = ? COLLATE NOCASE THEN 0 WHEN rsid LIKE ? ESCAPE '\\' THEN 1 ELSE 2 END, ${order}`;
    orderParams.push(term, `${term.replace(/[\\%_]/g, "\\$&")}%`);
  }
  const selectColumns = [
    "rsid",
    "content",
    "scraped_at",
    ...OPTIONAL_COLUMNS.map((column) => (columns.has(column) ? column : `NULL AS ${column}`)),
  ];
  const limit = Math.max(0, Math.trunc(filters.limit ?? 50));
  const offset = Math.max(0, Math.trunc(filters.offset ?? 0));
  // Share one article scan between the count and the page. Materialize just
  // row IDs so even broad searches don't copy the full set of wiki articles.
  const select = selectColumns.join(", ");
  let query = `SELECT (SELECT COUNT(*) FROM snps) AS total, ${select} FROM snps`;
  if (where) {
    const withoutRowid = database.exec("SELECT wr FROM pragma_table_list('snps')")[0].values[0][0];
    query = withoutRowid
      ? `SELECT COUNT(*) OVER () AS total, ${select} FROM snps ${where}`
      : `WITH hits AS MATERIALIZED (SELECT rowid AS hit FROM snps ${where})
       SELECT (SELECT COUNT(*) FROM hits) AS total, ${select}
       FROM hits JOIN snps ON snps.rowid = hits.hit`;
  }
  const statement = database.prepare(`${query} ORDER BY ${order} LIMIT ? OFFSET ?`);
  let total = 0;
  const results: SNPRecord[] = [];
  try {
    statement.bind([...params, ...orderParams, limit, offset]);
    while (statement.step()) {
      const { total: count, ...row } = statement.getAsObject();
      total = Number(count);
      if ((missingChromosome || missingPosition) && typeof row.content === "string") {
        const coordinates = referenceCoordinates(row.content);
        if (missingChromosome) row.chromosome = coordinates.chromosome;
        if (missingPosition) row.position = coordinates.position;
      }
      results.push(row as unknown as SNPRecord);
    }
  } finally {
    statement.free();
  }
  // An empty page past the end (or a count-only request) has no row to carry the total.
  if (!results.length && (offset || !limit)) {
    total = Number(database.exec(`SELECT COUNT(*) FROM snps ${where}`, params)[0].values[0][0]);
  }
  return { results, total };
}
