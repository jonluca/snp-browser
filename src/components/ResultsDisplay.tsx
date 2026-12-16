import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Download, ExternalLink, MousePointerClick, Search, SearchX } from "lucide-react";
import { twMerge } from "tailwind-merge";
import { Virtuoso } from "react-virtuoso";
import type { MatchedSNP, MatchedGenoset } from "../types/snp";
import { buildCsv, downloadCsvFile, type CsvColumn } from "../utils/csvExport";
import { getVariantPresentation, plainWikiText } from "../utils/variantPresentation";
import { WikiContent } from "./WikiContent";
import { Details } from "./Details";
import { GenosetDisplay } from "./GenosetDisplay";
import { AnnotationDetails } from "./AnnotationDetails";
import { useQuery } from "@tanstack/react-query";
import type { Remote } from "comlink";
import type { SNPMatcherWorkerApi } from "../workers/snpMatcher.worker";
import { ANNOTATION_SOURCE_NAMES } from "../utils/annotationPresentation";
import { countMatchVariants, createMatchRows, userCallIdentity, variantLabel } from "../utils/matchIdentity";
import {
  getMatchInterpretation,
  type FindingInterpretation,
  type ReviewPriority,
} from "../utils/findingInterpretation";
import { FindingSummary, ReviewBadge, ReviewGuide } from "./FindingSummary";
import { getMatchInterest } from "../utils/matchInterest";
import { extractSnpediaFields } from "../utils/snpediaFields";

type ViewMode = "snps" | "genosets";
type SortMode = "priority" | "magnitude" | "rsid";
const REVIEW_GROUPS: { priority: ReviewPriority; title: string; description: string; color: string }[] = [
  {
    priority: "review",
    title: "For review",
    description: "Matched findings to discuss",
    color: "bg-amber-400",
  },
  {
    priority: "research",
    title: "Research",
    description: "Research interest or uncertainty",
    color: "bg-sky-400",
  },
  {
    priority: "context",
    title: "Background",
    description: "Limited or general information",
    color: "bg-slate-400",
  },
];

interface ResultsDisplayProps {
  initialMatch?: MatchedSNP;
  matches: MatchedSNP[];
  genosets: MatchedGenoset[];
  workerApi: Remote<SNPMatcherWorkerApi>;
  referenceRevision: number;
}

const parsedValue = (value: unknown) => (value === null || value === undefined ? "" : String(value));
const rsidCollator = new Intl.Collator(undefined, { numeric: true });

function presentMatch(match: MatchedSNP) {
  const { geneSymbol, summary } = match.parsedData;
  const sourceSummary = plainWikiText(summary ?? "");
  const fallback = geneSymbol == null || !sourceSummary ? getVariantPresentation(match.snpData) : undefined;
  return {
    gene: plainWikiText(geneSymbol ?? fallback?.geneSymbol ?? ""),
    sourceSummary,
    preview: match.snpData.referenceSource
      ? match.annotationSummary?.sources.map((source) => ANNOTATION_SOURCE_NAMES[source]).join(" · ")
      : sourceSummary || fallback?.preview,
  };
}

function matchRepute(match: MatchedSNP) {
  const repute = match.genotypeData ? extractSnpediaFields(match.genotypeData.content).repute : match.parsedData.repute;
  return plainWikiText(repute ?? "");
}

interface MatchRow {
  key: string;
  match: MatchedSNP;
  finding: FindingInterpretation;
  interest: ReturnType<typeof getMatchInterest>;
}

const SNP_EXPORT_COLUMNS: CsvColumn<MatchRow>[] = [
  { header: "RSID", value: ({ match }) => match.rsid },
  { header: "Review Priority", value: ({ finding }) => finding.label },
  { header: "Why It Matters", value: ({ finding }) => finding.reason },
  { header: "Match Applicability", value: ({ finding }) => finding.matchLabel },
  { header: "Evidence Support", value: ({ finding }) => finding.evidenceLabel },
  { header: "Evidence Context", value: ({ finding }) => finding.evidenceDetail },
  { header: "Suggested Next Step", value: ({ finding }) => finding.nextStep },
  { header: "Interpretation Limits", value: ({ finding }) => finding.limitations.join("; ") },
  { header: "Gene Symbol", value: ({ match }) => match.parsedData.geneSymbol },
  { header: "User Genotype", value: ({ match }) => match.genotype },
  { header: "Called Alleles", value: ({ match }) => (match.alleles ? JSON.stringify(match.alleles) : undefined) },
  { header: "User REF", value: ({ match }) => match.ref },
  { header: "Called ALT", value: ({ match }) => match.alt },
  { header: "User Strand", value: ({ match }) => match.strand },
  { header: "Phased", value: ({ match }) => match.phased },
  { header: "Chromosome", value: ({ match }) => match.chromosome },
  { header: "Position", value: ({ match }) => match.position },
  { header: "SNPedia Genotype", value: ({ match }) => match.genotypeData?.genotype },
  { header: "Genotype ID", value: ({ match }) => match.genotypeData?.id },
  { header: "Magnitude", value: ({ interest }) => interest.value },
  { header: "Magnitude Scope", value: ({ interest }) => interest.label },
  { header: "Repute", value: ({ match }) => matchRepute(match) },
  { header: "Summary", value: ({ match }) => parsedValue(match.parsedData.summary) },
  { header: "Orientation", value: ({ match }) => parsedValue(match.parsedData.orientation) },
  { header: "Stabilized Orientation", value: ({ match }) => parsedValue(match.parsedData.stabilizedOrientation) },
  {
    header: "SNPedia URL",
    value: ({ match }) =>
      match.snpData.referenceSource ? "" : `https://www.snpedia.com/index.php/${encodeURIComponent(match.rsid)}`,
  },
  { header: "Genome Build", value: ({ match }) => match.assembly },
  {
    header: "Reference Sources",
    value: ({ match }) => match.annotationSummary?.sources.map((source) => ANNOTATION_SOURCE_NAMES[source]).join("; "),
  },
  { header: "Reference Annotations", value: ({ match }) => match.annotationSummary?.count },
  { header: "Confirmed Allele Matches", value: ({ match }) => match.annotationSummary?.alleleCount },
  { header: "Unresolved Matches", value: ({ match }) => match.annotationSummary?.unresolvedCount },
];

const hasAlleleAnnotation = (match: MatchedSNP) =>
  !match.ambiguous &&
  !match.annotationSummary?.ambiguous &&
  Boolean(match.genotypeData || match.annotationSummary?.alleleCount);

export function ResultsDisplay({ matches, genosets, workerApi, referenceRevision, initialMatch }: ResultsDisplayProps) {
  const [viewMode, setViewMode] = useState<ViewMode>("snps");
  const [searchTerm, setSearchTerm] = useState("");
  const [onlyWithGenotype, setOnlyWithGenotype] = useState(false);
  const [sortMode, setSortMode] = useState<SortMode>("priority");
  const [reviewFilter, setReviewFilter] = useState<ReviewPriority | "all">("all");
  const searchRef = useRef<HTMLInputElement>(null);
  const detailRef = useRef<HTMLHeadingElement>(null);
  const detailPaneRef = useRef<HTMLDivElement>(null);
  const matchRows = useMemo<MatchRow[]>(
    () =>
      createMatchRows(matches).map((row) => ({
        ...row,
        finding: getMatchInterpretation(row.match),
        interest: getMatchInterest(row.match),
      })),
    [matches],
  );
  const [selectedId, setSelectedId] = useState<string | null>(() =>
    initialMatch ? (matchRows.find((row) => row.match === initialMatch)?.key ?? null) : null,
  );
  const reviewCounts = useMemo(() => {
    const counts: Record<ReviewPriority, number> = { review: 0, research: 0, context: 0 };
    for (const row of matchRows) counts[row.finding.priority]++;
    return counts;
  }, [matchRows]);
  const variantCount = useMemo(() => countMatchVariants(matches), [matches]);
  const annotatedCount = useMemo(() => countMatchVariants(matches, hasAlleleAnnotation), [matches]);

  const sortedRows = useMemo(() => {
    return [...matchRows].sort((a, b) => {
      if (sortMode === "priority" && a.finding.sortRank !== b.finding.sortRank) {
        return a.finding.sortRank - b.finding.sortRank;
      }
      if (sortMode !== "rsid") {
        const byInterest = (b.interest.value ?? -1) - (a.interest.value ?? -1);
        if (byInterest) return byInterest;
      }
      return rsidCollator.compare(a.match.rsid, b.match.rsid);
    });
  }, [matchRows, sortMode]);

  const term = searchTerm.trim().toLowerCase();
  const filteredRows = useMemo(() => {
    if (!term && !onlyWithGenotype && reviewFilter === "all") return sortedRows;
    const includesTerm = (value?: string) => value?.toLowerCase().includes(term);
    return sortedRows.filter(({ match, finding }) => {
      if (reviewFilter !== "all" && finding.priority !== reviewFilter) return false;
      if (onlyWithGenotype && !hasAlleleAnnotation(match)) return false;
      return (
        !term ||
        includesTerm(match.rsid) ||
        includesTerm(match.genotype) ||
        includesTerm(match.parsedData.geneSymbol) ||
        includesTerm(match.parsedData.summary) ||
        includesTerm(match.snpData.content) ||
        includesTerm(match.genotypeData?.content) ||
        includesTerm(match.annotationSummary?.sources.join(" ")) ||
        includesTerm(finding.label) ||
        includesTerm(finding.reason) ||
        includesTerm(finding.evidenceLabel)
      );
    });
  }, [sortedRows, term, onlyWithGenotype, reviewFilter]);

  const selectedRow = selectedId === null ? undefined : filteredRows.find((row) => row.key === selectedId);
  const selectedSNP = selectedRow?.match;
  const selectedPresentation = selectedSNP ? presentMatch(selectedSNP) : undefined;
  // The parsed summary may come from the general article. Only feature text from a matched genotype.
  const genotypeSummary = selectedSNP?.genotypeData
    ? plainWikiText(extractSnpediaFields(selectedSNP.genotypeData.content).summary ?? "")
    : "";
  const showSummary = Boolean(genotypeSummary && genotypeSummary.length <= 180);
  const annotationDetails = useQuery({
    queryKey: [
      "matched-annotations",
      selectedSNP ? userCallIdentity(selectedSNP) : null,
      referenceRevision,
      Boolean(selectedSNP?.ambiguous || selectedSNP?.annotationSummary?.ambiguous),
    ],
    enabled: Boolean(selectedSNP?.annotationSummary?.count),
    queryFn: () =>
      workerApi.getMatchedAnnotations(
        selectedSNP!,
        Boolean(selectedSNP?.ambiguous || selectedSNP?.annotationSummary?.ambiguous),
      ),
    retry: false,
  });

  useEffect(() => {
    if (detailPaneRef.current) detailPaneRef.current.scrollTop = 0;
    if (selectedSNP) {
      detailRef.current?.focus({ preventScroll: true });
      detailPaneRef.current?.scrollIntoView({ block: "nearest" });
    }
  }, [selectedSNP]);

  const clearFilters = () => {
    setSearchTerm("");
    setOnlyWithGenotype(false);
    setReviewFilter("all");
    setSelectedId(null);
    searchRef.current?.focus();
  };

  const itemContent = (index: number) => {
    const { match, key, finding } = filteredRows[index];
    const presentation = presentMatch(match);

    return (
      <button
        type="button"
        aria-pressed={selectedId === key}
        className="variant-row"
        onClick={() => setSelectedId(key)}
      >
        <span className="flex items-center gap-3">
          <span
            className="min-w-0 font-mono text-sm font-semibold text-slate-900 [overflow-wrap:anywhere]"
            title={match.rsid}
          >
            {variantLabel(match)}
          </span>
          {presentation.gene && (
            <span className="truncate text-sm font-medium text-slate-600">{presentation.gene}</span>
          )}
          <span
            className="ml-auto max-w-[40%] shrink-0 truncate font-mono text-sm text-slate-600"
            title={match.genotype.toUpperCase()}
          >
            <span className="sr-only">Genotype </span>
            {match.genotype.toUpperCase()}
          </span>
          <ArrowRight aria-hidden="true" className="size-3.5 shrink-0 text-brand-600" />
        </span>
        {match.genotypeData && <span className="sr-only">SNPedia record {match.genotypeData.id}</span>}
        {presentation.preview && (
          <span className="mt-1.5 line-clamp-2 text-sm leading-5 text-slate-700 [overflow-wrap:anywhere]">
            {presentation.preview}
          </span>
        )}
        <span className="mt-2 flex flex-wrap items-center gap-2">
          {hasAlleleAnnotation(match) || finding.priority !== "context" ? (
            <ReviewBadge finding={finding} />
          ) : (
            <span className="tag">{finding.matchLabel}</span>
          )}
        </span>
      </button>
    );
  };

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {genosets.length > 0 && (
        <div
          className="inline-flex max-w-full flex-wrap self-start gap-1 rounded-xl border border-slate-200 bg-white p-1"
          role="group"
          aria-label="Result type"
        >
          <button
            type="button"
            aria-pressed={viewMode === "snps"}
            onClick={() => setViewMode("snps")}
            className={twMerge(
              "cursor-pointer rounded-lg px-3 py-2 text-sm font-semibold transition-colors",
              viewMode === "snps" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-50",
            )}
          >
            Variants <span className="ml-1 text-xs opacity-65">{variantCount.toLocaleString()}</span>
          </button>
          <button
            type="button"
            aria-pressed={viewMode === "genosets"}
            onClick={() => setViewMode("genosets")}
            className={twMerge(
              "cursor-pointer rounded-lg px-3 py-2 text-sm font-semibold transition-colors",
              viewMode === "genosets" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-50",
            )}
          >
            Combinations <span className="ml-1 text-xs opacity-65">{genosets.length.toLocaleString()}</span>
          </button>
        </div>
      )}

      {viewMode === "snps" || genosets.length === 0 ? (
        <>
          <div className={twMerge("space-y-4", selectedSNP && "hidden lg:block")}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold tracking-tight text-slate-950 sm:text-2xl">Reference matches</h2>
                <p className="mt-1 text-sm leading-6 text-slate-600">
                  {variantCount === 0
                    ? "No variants matched your sources."
                    : `${annotatedCount.toLocaleString()} of ${variantCount.toLocaleString()} ${variantCount === 1 ? "variant matches" : "variants match"} by allele or genotype.`}{" "}
                  A match alone can’t diagnose a condition.
                </p>
              </div>
              <button
                type="button"
                onClick={() => downloadCsvFile("snp-matches.csv", buildCsv(filteredRows, SNP_EXPORT_COLUMNS))}
                disabled={filteredRows.length === 0}
                title="Export CSV"
                className="secondary-button inline-flex shrink-0 items-center justify-center gap-2 max-sm:size-10 max-sm:p-0"
              >
                <Download className="size-4" aria-hidden="true" />
                <span className="max-sm:sr-only">Export CSV</span>
              </button>
            </div>
            <div className="surface-panel space-y-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <select
                  className="field-control w-auto max-w-full py-2 sm:hidden"
                  aria-label="Filter by review priority"
                  value={reviewFilter}
                  onChange={(event) => {
                    setReviewFilter(event.target.value as ReviewPriority | "all");
                    setSelectedId(null);
                  }}
                >
                  <option value="all">All ({matchRows.length.toLocaleString()})</option>
                  {REVIEW_GROUPS.map((group) => (
                    <option key={group.priority} value={group.priority}>
                      {group.title} ({reviewCounts[group.priority].toLocaleString()})
                    </option>
                  ))}
                </select>
                <div
                  className="hidden flex-wrap items-center gap-2 sm:flex"
                  role="group"
                  aria-label="Filter by review priority"
                >
                  <button
                    type="button"
                    aria-pressed={reviewFilter === "all"}
                    onClick={() => {
                      setReviewFilter("all");
                      setSelectedId(null);
                    }}
                    className="filter-chip"
                  >
                    All <span className="tabular-nums">{matchRows.length.toLocaleString()}</span>
                  </button>
                  {REVIEW_GROUPS.map((group) => (
                    <button
                      type="button"
                      key={group.priority}
                      aria-pressed={reviewFilter === group.priority}
                      title={group.description}
                      onClick={() => {
                        setReviewFilter(reviewFilter === group.priority ? "all" : group.priority);
                        setSelectedId(null);
                      }}
                      className="filter-chip"
                    >
                      <span className={`size-2 rounded-full ${group.color}`} aria-hidden="true" />
                      {group.title}
                      <span className="tabular-nums">{reviewCounts[group.priority].toLocaleString()}</span>
                    </button>
                  ))}
                </div>
                <span aria-live="polite" className="text-sm tabular-nums text-slate-600">
                  {filteredRows.length !== matchRows.length && (
                    <>
                      {filteredRows.length.toLocaleString()} {filteredRows.length === 1 ? "record" : "records"}
                    </>
                  )}
                </span>
              </div>
              <div className="grid items-center gap-3 sm:grid-cols-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_auto_auto]">
                <div className="relative">
                  <Search
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-slate-500"
                  />
                  <input
                    ref={searchRef}
                    type="search"
                    aria-label="Search matching variants"
                    placeholder="Search by gene, ID or keyword"
                    value={searchTerm}
                    onChange={(event) => {
                      setSearchTerm(event.target.value);
                      setSelectedId(null);
                    }}
                    className="field-control pl-11"
                  />
                </div>
                <select
                  aria-label="Sort matching variants"
                  value={sortMode}
                  onChange={(event) => setSortMode(event.target.value as SortMode)}
                  className="field-control sm:w-52"
                >
                  <option value="priority">Review priority</option>
                  <option value="magnitude">SNPedia interest ↓</option>
                  <option value="rsid">Variant ID</option>
                </select>
                <label className="flex cursor-pointer items-center gap-2 text-[13px] font-medium text-slate-600 sm:col-span-2 lg:col-span-1 lg:pl-2">
                  <input
                    type="checkbox"
                    checked={onlyWithGenotype}
                    onChange={(event) => {
                      setOnlyWithGenotype(event.target.checked);
                      setSelectedId(null);
                    }}
                    className="size-4 rounded border-slate-300 accent-brand-600"
                  />
                  Allele or genotype matches only
                </label>
              </div>
              <ReviewGuide />
            </div>
          </div>

          <div className="workspace-split">
            <div className={twMerge("workspace-list flex flex-col overflow-hidden", selectedSNP && "hidden lg:flex")}>
              {filteredRows.length > 0 ? (
                <Virtuoso
                  style={{ height: "100%" }}
                  totalCount={filteredRows.length}
                  initialTopMostItemIndex={
                    initialMatch
                      ? Math.max(
                          0,
                          filteredRows.findIndex((row) => row.match === initialMatch),
                        )
                      : 0
                  }
                  computeItemKey={(index) => filteredRows[index].key}
                  itemContent={itemContent}
                />
              ) : (
                <div className="flex h-full flex-col items-center justify-center px-5 text-center">
                  <span
                    aria-hidden="true"
                    className="mb-4 grid size-12 place-items-center rounded-2xl bg-slate-50 text-xl text-slate-400"
                  >
                    <SearchX className="size-5" />
                  </span>
                  <h3 className="font-semibold text-slate-800">
                    {matches.length ? "No variants in this view" : "No variant matches found"}
                  </h3>
                  <p className="mt-2 max-w-64 text-sm leading-relaxed text-slate-500">
                    {matches.length
                      ? "Try a different search or clear the filters."
                      : "None of the enabled sources matched this file. An empty list can’t rule out a condition."}
                  </p>
                  {matches.length > 0 && (
                    <button type="button" onClick={clearFilters} className="secondary-button mt-5">
                      Clear filters
                    </button>
                  )}
                </div>
              )}
            </div>

            <div
              ref={detailPaneRef}
              className={twMerge("workspace-detail p-5 sm:p-7", !selectedSNP && "hidden lg:block")}
            >
              {selectedSNP && selectedRow && selectedPresentation ? (
                <article key={selectedRow.key}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedId(null);
                      requestAnimationFrame(() => searchRef.current?.focus());
                    }}
                    className="detail-back"
                  >
                    <ArrowLeft className="size-4" aria-hidden="true" /> Back to results
                  </button>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 max-w-full">
                      <h3
                        ref={detailRef}
                        tabIndex={-1}
                        title={selectedSNP.rsid}
                        className="font-mono text-2xl font-semibold tracking-tight text-slate-950 outline-none [overflow-wrap:anywhere]"
                      >
                        {variantLabel(selectedSNP)}
                      </h3>
                    </div>
                    {!selectedSNP.snpData.referenceSource && (
                      <a
                        href={`https://www.snpedia.com/index.php/${encodeURIComponent(selectedSNP.rsid)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 text-[13px] font-medium text-brand-700 hover:underline"
                      >
                        Open SNPedia <ExternalLink className="size-3.5" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm text-slate-600 [overflow-wrap:anywhere]">
                    <p>
                      Your genotype{" "}
                      <span className="font-mono font-semibold text-slate-900">
                        {selectedSNP.genotype.toUpperCase()}
                      </span>
                    </p>
                    {selectedPresentation.gene && (
                      <p>
                        Gene <span className="font-semibold text-slate-900">{selectedPresentation.gene}</span>
                      </p>
                    )}
                  </div>
                  {showSummary && (
                    <p className="mt-4 max-w-prose text-base font-medium leading-6 text-slate-900 [overflow-wrap:anywhere]">
                      <span className="text-sm font-normal text-slate-600">SNPedia · </span>
                      {genotypeSummary}
                    </p>
                  )}
                  <FindingSummary finding={selectedRow.finding} />
                  {selectedSNP.annotationSummary?.count ? (
                    <AnnotationDetails
                      annotations={annotationDetails.data ?? []}
                      loading={annotationDetails.isFetching}
                      error={annotationDetails.error?.message}
                    />
                  ) : null}
                  {selectedSNP.genotypeData?.content && (
                    <Details label="SNPedia genotype notes">
                      <p className="mb-3 text-sm text-slate-600">SNPedia record {selectedSNP.genotypeData.id}</p>
                      {!showSummary && genotypeSummary && (
                        <p className="mb-3 [overflow-wrap:anywhere]">{genotypeSummary}</p>
                      )}
                      <WikiContent content={selectedSNP.genotypeData.content} hideSummary />
                    </Details>
                  )}
                  {selectedSNP.snpData.content && (
                    <Details label="General variant research">
                      {!selectedSNP.genotypeData && (
                        <p className="mb-3 text-sm text-slate-600">
                          This SNPedia page describes the variant in general. It may not apply to your genotype.
                        </p>
                      )}
                      {!genotypeSummary && selectedPresentation.sourceSummary && (
                        <p className="mb-3 [overflow-wrap:anywhere]">{selectedPresentation.sourceSummary}</p>
                      )}
                      <WikiContent content={selectedSNP.snpData.content} hideSummary={!genotypeSummary} />
                    </Details>
                  )}
                  <Details label="Variant details">
                    {selectedSNP.snpData.referenceSource && selectedPresentation.sourceSummary && (
                      <p className="mb-3">{selectedPresentation.sourceSummary}</p>
                    )}
                    <dl className="grid gap-x-5 gap-y-3 text-sm [overflow-wrap:anywhere] sm:grid-cols-2">
                      {variantLabel(selectedSNP) !== selectedSNP.rsid && (
                        <div className="sm:col-span-2">
                          <dt>Full variant ID</dt>
                          <dd className="font-mono text-slate-900">{selectedSNP.rsid}</dd>
                        </div>
                      )}
                      <div>
                        <dt>Chromosome · position</dt>
                        <dd className="font-medium text-slate-900">
                          {selectedSNP.chromosome} · {selectedSNP.position}
                        </dd>
                      </div>
                      <div>
                        <dt>Genome build</dt>
                        <dd className="font-medium text-slate-900">{selectedSNP.assembly || "Not declared"}</dd>
                      </div>
                      {!selectedSNP.snpData.referenceSource && (
                        <>
                          <div>
                            <dt>{selectedRow.interest.label}</dt>
                            <dd className="font-medium text-slate-900">{selectedRow.interest.value ?? "Not rated"}</dd>
                          </div>
                          <div>
                            <dt>SNPedia repute</dt>
                            <dd className="font-medium capitalize text-slate-900">
                              {matchRepute(selectedSNP) || "Not listed"}
                            </dd>
                          </div>
                        </>
                      )}
                    </dl>
                    {!selectedSNP.snpData.referenceSource && (
                      <p className="mt-3">
                        SNPedia rates editorial interest. The rating can’t tell you your health risk.
                      </p>
                    )}
                  </Details>
                </article>
              ) : (
                <div className="flex h-full flex-col items-center justify-center px-6 text-center">
                  <div
                    aria-hidden="true"
                    className="mb-5 grid size-14 place-items-center rounded-2xl border border-brand-100 bg-brand-50 text-2xl text-brand-600"
                  >
                    <MousePointerClick />
                  </div>
                  <h3 className="text-xl font-semibold tracking-tight text-slate-800">Choose a variant</h3>
                  <p className="mt-2 max-w-xs text-sm leading-6 text-slate-600">
                    See what matched and explore the sources.
                  </p>
                </div>
              )}
            </div>
          </div>
        </>
      ) : (
        <GenosetDisplay genosets={genosets} />
      )}
    </div>
  );
}
