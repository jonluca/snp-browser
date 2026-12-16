import { useEffect, useRef, useState } from "react";
import { useInfiniteQuery, useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Database,
  Dna,
  Download,
  ExternalLink,
  Info,
  Search,
  SearchX,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { twMerge } from "tailwind-merge";
import { Virtuoso } from "react-virtuoso";
import type { Remote } from "comlink";
import type { SNPRecord } from "../types/snp";
import type { SNPMatcherWorkerApi } from "../workers/snpMatcher.worker";
import { MAX_REFERENCE_EXPORT_ROWS, type ReferenceSearchMode, type SNPSearchSort } from "../workers/snpSearch";
import { buildCsv, downloadCsvFile, type CsvColumn } from "../utils/csvExport";
import { buildReferenceCsv } from "../utils/referenceCsvExport";
import { extractSnpediaFields } from "../utils/snpediaFields";
import { getVariantPresentation } from "../utils/variantPresentation";
import { WikiContent } from "./WikiContent";
import { AnnotationDetails } from "./AnnotationDetails";
import type { ReferencePackState } from "../types/annotations";
import { ANNOTATION_SOURCE_NAMES, safeReferenceUrl } from "../utils/annotationPresentation";

interface SNPBrowserProps {
  workerApi: Remote<SNPMatcherWorkerApi>;
  snpediaReady?: boolean;
  referencePacks: ReferencePackState[];
  referenceRevision: number;
  onManageReferences: () => void;
}
interface SNPBrowserExportRow {
  rsid: string;
  geneSymbol?: string;
  magnitude?: number;
  repute?: string;
  summary?: string;
  clinicalSignificance?: string;
  disease?: string;
  snpediaUrl: string;
  scrapedAt?: string;
}
const CHROMOSOMES = [
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "11",
  "12",
  "13",
  "14",
  "15",
  "16",
  "17",
  "18",
  "19",
  "20",
  "21",
  "22",
  "X",
  "Y",
  "MT",
];

const CLINICAL_SIGNIFICANCE_OPTIONS = [
  "Pathogenic",
  "Likely pathogenic",
  "Benign",
  "Likely benign",
  "Uncertain significance",
  "risk factor",
  "association",
];

const SNP_BROWSER_EXPORT_COLUMNS: CsvColumn<SNPBrowserExportRow>[] = [
  { header: "RSID", value: (snp) => snp.rsid },
  { header: "Gene Symbol", value: (snp) => snp.geneSymbol },
  { header: "Magnitude", value: (snp) => snp.magnitude },
  { header: "Repute", value: (snp) => snp.repute },
  { header: "Summary", value: (snp) => snp.summary },
  { header: "Clinical Significance", value: (snp) => snp.clinicalSignificance },
  { header: "Disease", value: (snp) => snp.disease },
  { header: "Source URL", value: (snp) => snp.snpediaUrl },
  { header: "Scraped At", value: (snp) => snp.scrapedAt },
];

const PAGE_SIZE = 100;

function toExportRow(snp: SNPRecord): SNPBrowserExportRow {
  const fields = extractSnpediaFields(snp.content, snp);
  return {
    rsid: snp.rsid,
    geneSymbol: fields.geneSymbol,
    magnitude: fields.magnitude,
    repute: fields.repute,
    summary: fields.summary || (snp.referenceSource ? snp.content : undefined),
    clinicalSignificance: fields.clinicalSignificance,
    disease: fields.disease,
    snpediaUrl:
      safeReferenceUrl(snp.sourceUrl) ||
      (snp.referenceSource ? "" : `https://www.snpedia.com/index.php/${encodeURIComponent(snp.rsid)}`),
    scrapedAt: snp.scraped_at,
  };
}

const EMPTY_FILTERS = { searchTerm: "", chromosome: "", gene: "", clinicalSignificance: "", disease: "" };
type Filters = typeof EMPTY_FILTERS;

function useDebouncedFilters(filters: Filters) {
  const [settled, setSettled] = useState(filters);
  useEffect(() => {
    const timeout = window.setTimeout(() => setSettled(filters), 180);
    return () => window.clearTimeout(timeout);
  }, [filters]);
  return settled;
}

const recordKey = (snp: SNPRecord) => snp.referenceKey || snp.rsid;

export function SNPBrowser({
  workerApi,
  snpediaReady = true,
  referencePacks,
  referenceRevision,
  onManageReferences,
}: SNPBrowserProps) {
  const [chosenPackId, setChosenPackId] = useState("");
  const selectedPack =
    referencePacks.find((state) => state.pack.id === chosenPackId && state.status === "ready") ??
    (!snpediaReady ? referencePacks.find((state) => state.status === "ready") : undefined);
  const referencePackId = selectedPack?.pack.id;
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const queryFilters = useDebouncedFilters(filters);
  const [sortBy, setSortBy] = useState<SNPSearchSort>("relevance");
  const [sourceSearchMode, setSourceSearchMode] = useState<ReferenceSearchMode>("variant");
  const referenceSearchMode = referencePackId ? sourceSearchMode : undefined;
  const [showFilters, setShowFilters] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const detailHeadingRef = useRef<HTMLHeadingElement>(null);
  const detailPaneRef = useRef<HTMLDivElement>(null);
  const isDebouncing = filters !== queryFilters;
  const {
    data,
    error: searchError,
    isPending,
    isFetching,
    isFetchingNextPage,
    isFetchNextPageError,
    hasNextPage,
    fetchNextPage,
    refetch,
  } = useInfiniteQuery({
    queryKey: ["snp-browser", queryFilters, sortBy, referencePackId, referenceSearchMode, referenceRevision],
    initialPageParam: 0,
    retry: false,
    queryFn: async ({ pageParam, signal }) => {
      const referenceSearchId = referencePackId ? crypto.randomUUID() : undefined;
      const cancel = () => {
        void workerApi.cancelReferenceSearch(referenceSearchId).catch(() => undefined);
      };
      if (referenceSearchId) signal.addEventListener("abort", cancel, { once: true });
      return workerApi
        .searchSNPs({
          ...queryFilters,
          referencePackId,
          referenceSearchMode,
          referenceSearchId,
          sortBy,
          limit: PAGE_SIZE,
          offset: pageParam,
        })
        .finally(() => signal.removeEventListener("abort", cancel));
    },
    getNextPageParam: (lastPage, pages) => {
      const loaded = pages.reduce((count, page) => count + page.results.length, 0);
      return lastPage.results.length > 0 && loaded < lastPage.total ? loaded : undefined;
    },
  });
  const results = isDebouncing ? [] : (data?.pages.flatMap((page) => page.results) ?? []);
  const total = isDebouncing ? 0 : (data?.pages[0]?.total ?? 0);
  const sourceExportTooLarge = Boolean(referencePackId && total > MAX_REFERENCE_EXPORT_ROWS);
  const isSearching = isPending || isDebouncing;
  const selectedSNP = results.find((snp) => recordKey(snp) === selectedId) ?? results[0] ?? null;
  const selectedSourceUrl = selectedSNP
    ? safeReferenceUrl(selectedSNP.sourceUrl) ||
      (!selectedSNP.referenceSource
        ? `https://www.snpedia.com/index.php/${encodeURIComponent(selectedSNP.rsid)}`
        : null)
    : null;
  const selectedFields = selectedSNP ? getVariantPresentation(selectedSNP) : null;
  const selectedAnnotation = selectedSNP?.annotations?.[0];
  const selectedLocation =
    selectedAnnotation?.assembly && selectedAnnotation.chromosome && selectedAnnotation.position
      ? {
          assembly: selectedAnnotation.assembly,
          chromosome: selectedAnnotation.chromosome,
          position: selectedAnnotation.position,
        }
      : undefined;
  const referenceDetails = useQuery({
    queryKey: ["reference-annotations", selectedSNP?.rsid, selectedLocation, referenceRevision],
    enabled: Boolean(
      selectedSNP &&
      (/^rs\d+$/i.test(selectedSNP.rsid) || selectedLocation) &&
      referencePacks.some((state) => state.enabled),
    ),
    queryFn: () => workerApi.getReferenceAnnotations(selectedSNP!.rsid, selectedLocation),
    retry: false,
  });
  const annotations = [
    ...new Map(
      [...(selectedSNP?.annotations ?? []), ...(referenceDetails.data ?? [])].map((annotation) => [
        `${annotation.source}:${annotation.id}`,
        annotation,
      ]),
    ).values(),
  ];
  const activeFilters = (Object.entries(filters) as [keyof Filters, string][]).filter(([, value]) => value.trim());
  const advancedFilters = activeFilters.filter(([key]) => key !== "searchTerm");
  const sourceName = selectedPack ? ANNOTATION_SOURCE_NAMES[selectedPack.pack.source] : "SNPedia";
  const {
    isPending: isExporting,
    error: exportError,
    mutate: exportResults,
    reset: resetExport,
  } = useMutation({
    mutationFn: async () => {
      if (referencePackId && total > MAX_REFERENCE_EXPORT_ROWS) {
        throw new Error("Source CSV exports support up to 100,000 records. Narrow the search before exporting.");
      }
      const { results: exportedSNPs, total: exportedTotal } = await workerApi.searchSNPs({
        ...queryFilters,
        referencePackId,
        referenceSearchMode,
        referenceExport: true,
        sortBy,
        limit: referencePackId ? Math.min(total, MAX_REFERENCE_EXPORT_ROWS) : total,
        offset: 0,
      });
      if (exportedSNPs.length !== exportedTotal)
        throw new Error("The export did not include every matching record. Retry the export.");
      const csv = referencePackId
        ? buildReferenceCsv(exportedSNPs, selectedPack?.pack)
        : buildCsv(exportedSNPs.map(toExportRow), SNP_BROWSER_EXPORT_COLUMNS);
      downloadCsvFile("snp-browser-results.csv", csv);
    },
  });

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        event.key !== "/" ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        target?.isContentEditable ||
        target?.closest("input, textarea, select, dialog, [role='dialog']")
      )
        return;
      event.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  useEffect(() => {
    if (detailOpen) {
      detailHeadingRef.current?.focus({ preventScroll: true });
      if (window.matchMedia("(max-width: 1023px)").matches) detailPaneRef.current?.scrollIntoView({ block: "nearest" });
    }
  }, [detailOpen, selectedId]);

  useEffect(() => {
    if (detailPaneRef.current) detailPaneRef.current.scrollTop = 0;
  }, [selectedSNP?.rsid, selectedSNP?.referenceKey]);

  const updateFilter = (key: keyof Filters, value: string) => {
    setFilters((current) => (current[key] === value ? current : { ...current, [key]: value }));
    setSelectedId(null);
    setDetailOpen(false);
    if (!isExporting) resetExport();
  };
  const clearFilters = () => {
    setFilters(EMPTY_FILTERS);
    setSelectedId(null);
    setDetailOpen(false);
    if (!isExporting) resetExport();
    searchRef.current?.focus();
  };
  const loadMore = () => {
    if (!isFetching && !isDebouncing && hasNextPage) void fetchNextPage({ cancelRefetch: false });
  };
  const backToList = () => {
    setDetailOpen(false);
    // Return focus to the selected virtualized row when it is still mounted.
    requestAnimationFrame(() => document.getElementById(`reference-${selectedId}`)?.focus({ preventScroll: true }));
  };
  const filterLabels: Record<keyof Filters, string> = {
    searchTerm: "Search",
    chromosome: "Chromosome",
    gene: "Gene",
    clinicalSignificance: "Clinical significance",
    disease: "Condition",
  };

  return (
    <section className="space-y-4" aria-label="Reference explorer">
      <div
        className={twMerge("grid grid-cols-[1fr_auto] items-center gap-x-2 gap-y-1", detailOpen && "hidden lg:grid")}
      >
        <h1 className="text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">Browse variants</h1>
        <button
          type="button"
          onClick={() => exportResults()}
          disabled={isSearching || isExporting || total === 0 || sourceExportTooLarge}
          aria-describedby={sourceExportTooLarge ? "reference-export-limit" : undefined}
          className="secondary-button inline-flex items-center justify-center gap-2 max-sm:size-10 max-sm:p-0 sm:row-span-2"
          title={isExporting ? "Exporting…" : "Export CSV"}
        >
          <Download aria-hidden="true" className="size-4" />
          <span className="max-sm:sr-only">{isExporting ? "Exporting…" : "Export CSV"}</span>
        </button>
        <p className="col-span-full text-sm leading-6 text-slate-600 sm:col-span-1">
          Explore public reference records without comparing your DNA.
        </p>
      </div>

      <div className={twMerge("space-y-3 pt-1", detailOpen && "hidden lg:block")}>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:grid-cols-[minmax(9rem,23%)_minmax(0,1fr)_auto] sm:gap-3">
          <div className="relative min-w-0">
            <Database
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-500"
            />
            <select
              aria-label="Reference dataset"
              className="field-control h-11 cursor-pointer appearance-none truncate pl-10 pr-8 font-medium"
              value={referencePackId ?? ""}
              onChange={(event) => {
                setChosenPackId(event.target.value);
                setSortBy("relevance");
                setSelectedId(null);
                setDetailOpen(false);
                if (!isExporting) resetExport();
              }}
            >
              <option value="" disabled={!snpediaReady}>
                SNPedia{!snpediaReady ? " (unavailable)" : ""}
              </option>
              {referencePacks.map((state) => (
                <option key={state.pack.id} value={state.pack.id} disabled={state.status !== "ready"}>
                  {state.pack.name}
                  {state.status !== "ready" ? " · download first" : ""}
                </option>
              ))}
            </select>
            <ChevronDown
              aria-hidden="true"
              className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-slate-500"
            />
          </div>
          <div className="relative col-span-full min-w-0 sm:col-span-1">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-slate-500"
            />
            <input
              ref={searchRef}
              type="search"
              aria-label="Search SNP database"
              aria-keyshortcuts="/"
              placeholder={
                !referencePackId
                  ? "Search by rsID, gene, or condition…"
                  : sourceSearchMode === "variant"
                    ? "Enter a variant ID…"
                    : sourceSearchMode === "gene"
                      ? "Enter a gene symbol…"
                      : "Search all source fields…"
              }
              value={filters.searchTerm}
              onChange={(event) => updateFilter("searchTerm", event.target.value)}
              className="field-control h-11 pl-11 pr-10 [&::-webkit-search-cancel-button]:hidden"
            />
            {filters.searchTerm ? (
              <button
                type="button"
                aria-label="Clear search"
                className="absolute right-1 top-1/2 grid size-9 -translate-y-1/2 cursor-pointer place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                onClick={() => {
                  updateFilter("searchTerm", "");
                  searchRef.current?.focus();
                }}
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            ) : (
              <kbd
                aria-hidden="true"
                className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-xs text-slate-500 sm:block"
              >
                /
              </kbd>
            )}
          </div>
          <button
            type="button"
            onClick={() => setShowFilters(!showFilters)}
            aria-expanded={showFilters}
            aria-controls={showFilters ? "reference-filters" : undefined}
            className={twMerge(
              "secondary-button col-start-2 row-start-1 inline-flex h-11 items-center gap-2 sm:col-start-3",
              (showFilters || advancedFilters.length > 0) && "border-brand-500 bg-brand-50 text-brand-700",
            )}
          >
            <SlidersHorizontal aria-hidden="true" className="size-4" />
            Filters
            {advancedFilters.length > 0 && (
              <span className="rounded bg-brand-100 px-1.5 text-xs">{advancedFilters.length}</span>
            )}
          </button>
        </div>
        {selectedPack && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
              Search within
              <select
                aria-label="Reference search mode"
                value={sourceSearchMode}
                onChange={(event) => {
                  setSourceSearchMode(event.target.value as ReferenceSearchMode);
                  setSelectedId(null);
                  setDetailOpen(false);
                  if (!isExporting) resetExport();
                }}
                className="field-control w-auto py-2 text-xs"
              >
                <option value="variant">Variant ID</option>
                <option value="gene">Gene</option>
                <option value="all-fields">All fields</option>
              </select>
            </label>
            <p className="text-xs leading-5 text-slate-500">
              {sourceSearchMode === "variant"
                ? "Enter a complete rsID, such as rs429358."
                : sourceSearchMode === "gene"
                  ? "Enter a complete gene symbol, such as APOE."
                  : "Searches every downloaded file in this dataset."}
            </p>
            <p className="w-full text-xs leading-5 text-slate-500">
              {selectedPack.pack.coverage} · Release {selectedPack.pack.version}
            </p>
          </div>
        )}
        {showFilters && (
          <div id="reference-filters" className="surface-panel grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="space-y-1.5 text-xs font-medium text-slate-600">
              Chromosome
              <select
                aria-label="Filter by chromosome"
                value={filters.chromosome}
                onChange={(e) => updateFilter("chromosome", e.target.value)}
                className="field-control"
              >
                <option value="">All chromosomes</option>
                {CHROMOSOMES.map((chr) => (
                  <option key={chr} value={chr}>
                    {chr}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1.5 text-xs font-medium text-slate-600">
              Gene
              <input
                aria-label="Filter by gene"
                placeholder="e.g. BRCA1"
                value={filters.gene}
                onChange={(e) => updateFilter("gene", e.target.value)}
                className="field-control"
              />
            </label>
            <label className="space-y-1.5 text-xs font-medium text-slate-600">
              Clinical significance
              <select
                aria-label="Filter by clinical significance"
                value={filters.clinicalSignificance}
                onChange={(e) => updateFilter("clinicalSignificance", e.target.value)}
                className="field-control"
              >
                <option value="">Any significance</option>
                {CLINICAL_SIGNIFICANCE_OPTIONS.map((sig) => (
                  <option key={sig} value={sig}>
                    {sig}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1.5 text-xs font-medium text-slate-600">
              Condition
              <input
                aria-label="Filter by condition"
                placeholder="e.g. diabetes"
                value={filters.disease}
                onChange={(e) => updateFilter("disease", e.target.value)}
                className="field-control"
              />
            </label>
          </div>
        )}
        <div className="flex min-h-7 flex-wrap items-center justify-between gap-x-5 gap-y-2 text-xs">
          {advancedFilters.length > 0 ? (
            <div className="flex min-w-0 flex-wrap items-center gap-2" aria-label="Active filters">
              {advancedFilters.map(([key, value]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => updateFilter(key, "")}
                  aria-label={`Remove ${filterLabels[key].toLowerCase()} filter: ${value}`}
                  className="filter-chip max-w-full"
                >
                  <span className="truncate">
                    {filterLabels[key]}: {value}
                  </span>
                  <X aria-hidden="true" className="size-3 shrink-0" />
                </button>
              ))}
              <button
                type="button"
                onClick={clearFilters}
                className="cursor-pointer px-1 py-1 text-xs font-medium text-slate-500 hover:text-brand-700"
              >
                Clear all
              </button>
            </div>
          ) : (
            !selectedPack &&
            !filters.searchTerm && (
              <div className="flex flex-wrap items-center gap-2 text-slate-500">
                Try
                {["rs429358", "HERC2", "rs4988235"].map((example) => (
                  <button
                    type="button"
                    key={example}
                    className="filter-chip px-2 py-1 font-mono"
                    onClick={() => {
                      updateFilter("searchTerm", example);
                      searchRef.current?.focus();
                    }}
                  >
                    {example}
                  </button>
                ))}
              </div>
            )
          )}
          <button
            type="button"
            onClick={onManageReferences}
            className="ml-auto inline-flex cursor-pointer items-center gap-1.5 py-1 font-medium text-brand-700 hover:underline"
          >
            Manage data sources <ArrowRight aria-hidden="true" className="size-3.5" />
          </button>
        </div>
        {sourceExportTooLarge && (
          <p id="reference-export-limit" className="text-xs leading-5 text-slate-600">
            Filter these results to {MAX_REFERENCE_EXPORT_ROWS.toLocaleString()} records or fewer to export a CSV.
          </p>
        )}
      </div>

      {(searchError || exportError) && !isDebouncing && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          <p>{(searchError || exportError)?.message}</p>
          {searchError && (
            <button
              type="button"
              onClick={() => void (isFetchNextPageError ? fetchNextPage({ cancelRefetch: false }) : refetch())}
              className="secondary-button"
              disabled={isFetching}
            >
              Retry search
            </button>
          )}
        </div>
      )}

      <div className="workspace-split surface-panel">
        <div className={twMerge("workspace-list flex-col", detailOpen ? "hidden lg:flex" : "flex")}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-4 py-2.5">
            <p aria-live="polite" className="text-[13px] font-semibold tabular-nums text-slate-800">
              {isSearching
                ? "Searching…"
                : `${total.toLocaleString()} ${referencePackId ? "record" : "variant"}${total !== 1 ? "s" : ""}`}
            </p>
            <div className="relative">
              <ArrowUpDown
                aria-hidden="true"
                className="pointer-events-none absolute left-0 top-1/2 size-3.5 -translate-y-1/2 text-slate-500"
              />
              <select
                aria-label="Sort reference results"
                value={sortBy}
                onChange={(e) => {
                  setSortBy(e.target.value as SNPSearchSort);
                  setSelectedId(null);
                  setDetailOpen(false);
                }}
                className="cursor-pointer appearance-none rounded-md bg-transparent py-1.5 pl-5 text-xs font-medium text-slate-600 hover:text-brand-700"
              >
                <option value="relevance">
                  {referencePackId && activeFilters.length === 0 ? "Source order" : "Best match"}
                </option>
                <option value="rsid-asc">RSID: A–Z</option>
                <option value="rsid-desc">RSID: Z–A</option>
              </select>
            </div>
          </div>
          <div className="min-h-0 flex-1" aria-busy={isSearching}>
            {isSearching ? (
              <div className="space-y-6 p-5" aria-label="Loading variants">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="animate-pulse space-y-3">
                    <div className="h-3 w-24 rounded bg-slate-200" />
                    <div className="h-2 w-full rounded bg-slate-100" />
                    <div className="h-2 w-2/3 rounded bg-slate-100" />
                  </div>
                ))}
              </div>
            ) : results.length === 0 ? (
              <div className="empty-state h-full px-6">
                <SearchX aria-hidden="true" className="mb-3 size-7 text-slate-400" />
                <h2 className="font-semibold text-slate-800">
                  {searchError ? "Search unavailable" : "No variants found"}
                </h2>
                <p className="mt-2 max-w-xs text-sm leading-6 text-slate-500">
                  {searchError
                    ? "Retry the search to load reference records."
                    : "Try a different rsID or remove a filter to broaden your search."}
                </p>
                {activeFilters.length > 0 && (
                  <button type="button" onClick={clearFilters} className="secondary-button mt-4">
                    Clear filters
                  </button>
                )}
              </div>
            ) : (
              <Virtuoso
                key={JSON.stringify([queryFilters, sortBy, referencePackId, referenceSearchMode])}
                style={{ height: "100%" }}
                data={results}
                computeItemKey={(_, snp) => recordKey(snp)}
                endReached={hasNextPage ? loadMore : undefined}
                itemContent={(_, snp) => {
                  const fields = getVariantPresentation(snp);
                  return (
                    <button
                      id={`reference-${recordKey(snp)}`}
                      type="button"
                      className="variant-row group"
                      aria-pressed={Boolean(selectedSNP && recordKey(selectedSNP) === recordKey(snp))}
                      onClick={() => {
                        setSelectedId(recordKey(snp));
                        setDetailOpen(true);
                      }}
                    >
                      <div className="mb-1.5 flex items-center gap-2">
                        <span className="min-w-0 font-mono text-[15px] font-semibold tracking-tight text-slate-900 [overflow-wrap:anywhere] group-aria-pressed:text-brand-700">
                          {snp.rsid}
                        </span>
                        {fields.geneSymbol && (
                          <span className="max-w-28 truncate rounded bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-700 group-aria-pressed:bg-brand-100 group-aria-pressed:text-brand-700">
                            {fields.geneSymbol}
                          </span>
                        )}
                        <span className="ml-auto inline-flex shrink-0 items-center gap-1.5 text-xs text-slate-500">
                          {snp.chromosome && `Chr ${snp.chromosome}`}
                          <ChevronRight aria-hidden="true" className="size-4 text-slate-400 lg:hidden" />
                        </span>
                      </div>
                      <p className="line-clamp-2 text-[13px] leading-5 text-slate-600 [overflow-wrap:anywhere]">
                        {fields.preview}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-2 empty:hidden">
                        {fields.clinicalSignificance && (
                          <span className="tag max-w-full whitespace-normal text-left">
                            Source classification · {fields.clinicalSignificance}
                          </span>
                        )}
                        {!snp.referenceSource && fields.magnitude !== undefined && (
                          <span className="text-[11px] font-medium text-slate-500">
                            SNPedia interest {fields.magnitude}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                }}
              />
            )}
          </div>
          {results.length > 0 && (
            <div className="flex min-h-10 items-center justify-between gap-2 border-t border-slate-200 px-4 py-2 text-xs text-slate-500">
              <span>{results.length.toLocaleString()} loaded</span>
              {isFetchingNextPage ? (
                <span role="status">Loading more…</span>
              ) : hasNextPage ? (
                <button
                  type="button"
                  onClick={loadMore}
                  className="inline-flex cursor-pointer items-center gap-1 font-medium text-brand-700 hover:underline"
                >
                  Load more <ChevronDown aria-hidden="true" className="size-3.5" />
                </button>
              ) : (
                <span>End of results</span>
              )}
            </div>
          )}
        </div>

        <div
          ref={detailPaneRef}
          className={twMerge("workspace-detail", detailOpen ? "block" : "hidden lg:block")}
          onKeyDown={(e) => {
            if (e.key === "Escape" && detailOpen) {
              e.preventDefault();
              backToList();
            }
          }}
        >
          {selectedSNP && selectedFields ? (
            <article className="p-5 [overflow-wrap:anywhere] sm:p-7">
              <button type="button" onClick={backToList} className="detail-back mb-5">
                <ArrowLeft aria-hidden="true" className="size-4" /> Back to variants
              </button>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
                  <h2
                    ref={detailHeadingRef}
                    tabIndex={-1}
                    className="font-mono text-2xl font-semibold tracking-tight text-slate-950 focus:outline-none sm:text-[28px]"
                  >
                    {selectedSNP.rsid}
                  </h2>
                  <span className="tag border-brand-100 bg-brand-50 text-xs text-brand-700">{sourceName}</span>
                </div>
                {selectedSourceUrl && (
                  <a
                    href={selectedSourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 py-1 text-[13px] font-medium text-brand-700 hover:underline"
                  >
                    View source <ExternalLink aria-hidden="true" className="size-3.5" />
                  </a>
                )}
              </div>
              {selectedFields.summary && (
                <p className="mt-3 text-base leading-7 text-slate-700">{selectedFields.summary}</p>
              )}
              <dl className="my-5 grid gap-x-6 gap-y-4 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="mb-1 text-xs text-slate-500">Gene</dt>
                  <dd className="font-medium text-slate-900">{selectedFields.geneSymbol || "Not recorded"}</dd>
                </div>
                {selectedSNP.chromosome && (
                  <div>
                    <dt className="mb-1 text-xs text-slate-500">
                      {selectedSNP.position ? "Chromosome · position" : "Chromosome"}
                    </dt>
                    <dd className="font-medium tabular-nums text-slate-900">
                      {selectedSNP.chromosome}
                      {selectedSNP.position ? ` · ${Number(selectedSNP.position).toLocaleString()}` : ""}
                    </dd>
                  </div>
                )}
                {!selectedSNP.referenceSource && (
                  <div className={selectedSNP.chromosome ? "sm:col-span-2" : undefined}>
                    <dt className="mb-1 text-xs text-slate-500">Source clinical classification</dt>
                    <dd className="font-medium text-slate-900">
                      {selectedFields.clinicalSignificance || "Not classified"}
                      <p className="mt-1 text-xs font-normal leading-5 text-slate-500">
                        {selectedFields.clinicalSignificance
                          ? "This classification applies only to the allele and condition in the source."
                          : "This entry alone cannot establish clinical relevance."}
                      </p>
                    </dd>
                  </div>
                )}
                {selectedFields.disease && (
                  <div className="sm:col-span-2">
                    <dt className="mb-1 text-xs text-slate-500">Associated condition</dt>
                    <dd className="leading-6 text-slate-800">{selectedFields.disease}</dd>
                  </div>
                )}
                {!selectedSNP.referenceSource && selectedFields.magnitude !== undefined && (
                  <div>
                    <dt className="mb-1 text-xs text-slate-500">SNPedia interest · magnitude</dt>
                    <dd className="font-medium text-slate-800">
                      {selectedFields.magnitude}
                      <p className="mt-1 text-xs font-normal leading-5 text-slate-500">
                        Higher values reflect greater editorial interest. Magnitude measures neither disease risk nor
                        evidence quality.
                      </p>
                    </dd>
                  </div>
                )}
                {!selectedSNP.referenceSource && selectedFields.repute && (
                  <div>
                    <dt className="mb-1 text-xs text-slate-500">SNPedia association · repute</dt>
                    <dd className="break-words font-medium text-slate-800">
                      {selectedFields.repute}
                      <p className="mt-1 text-xs font-normal leading-5 text-slate-500">
                        “Good” or “bad” reflects the source’s opinion of a reported effect. It can vary by genotype and
                        trait and has no diagnostic value on its own.
                      </p>
                    </dd>
                  </div>
                )}
              </dl>
              <details
                className="group mb-6 rounded-xl bg-brand-50 px-4 py-3.5 text-[13px] leading-5"
                aria-label="How to use this record"
              >
                <summary className="flex cursor-pointer list-none items-center gap-2.5 text-slate-700 [&::-webkit-details-marker]:hidden">
                  <Info aria-hidden="true" className="size-4 shrink-0 text-brand-600" />
                  <span>
                    <strong className="font-semibold text-slate-900">Reference only.</strong> Your genotype hasn’t been
                    compared here.
                  </span>
                  <ChevronDown
                    aria-hidden="true"
                    className="ml-auto size-4 shrink-0 text-brand-700 transition-transform group-open:rotate-180"
                  />
                </summary>
                <p className="mt-2 text-slate-600 sm:pl-6.5">
                  Relevance depends on the exact allele or genotype, the condition and the supporting evidence. Check
                  the source’s review status and evaluation date. For SNPedia, read the specific genotype page alongside
                  the general variant notes.
                </p>
              </details>
              {!selectedSNP.referenceSource && (
                <div>
                  <h3 className="mb-3 flex items-center gap-2 text-base font-semibold tracking-tight text-slate-950">
                    <BookOpen aria-hidden="true" className="size-[18px] text-slate-500" /> Reference notes
                  </h3>
                  <WikiContent content={selectedSNP.content} hideSummary={Boolean(selectedFields.summary)} />
                </div>
              )}
              <AnnotationDetails
                annotations={annotations}
                loading={referenceDetails.isFetching}
                error={referenceDetails.error?.message}
              />
              <p className="mt-4 border-t border-slate-100 pt-4 text-xs leading-5 text-slate-500">
                {sourceName}
                {selectedSNP.scraped_at && !Number.isNaN(Date.parse(selectedSNP.scraped_at))
                  ? ` · Retrieved ${new Date(selectedSNP.scraped_at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`
                  : ""}
              </p>
            </article>
          ) : (
            <div className="empty-state h-full px-8">
              <div className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
                <Dna aria-hidden="true" className="size-7" />
              </div>
              <h2 className="font-semibold text-slate-800">A closer look at each variant</h2>
              <p className="mt-2 max-w-xs text-center text-sm leading-6 text-slate-500">
                Choose a record to read its summary, gene information, and source notes.
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
