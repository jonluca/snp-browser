import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Download, ExternalLink, MousePointerClick, Search, SearchX } from "lucide-react";
import { twMerge } from "tailwind-merge";
import { Virtuoso } from "react-virtuoso";
import type { MatchedGenoset } from "../types/snp";
import { buildCsv, downloadCsvFile, type CsvColumn } from "../utils/csvExport";
import { plainWikiText } from "../utils/variantPresentation";
import { Details } from "./Details";
import { WikiContent } from "./WikiContent";

interface GenosetDisplayProps {
  genosets: MatchedGenoset[];
}

const idCollator = new Intl.Collator(undefined, { numeric: true });
function genosetSummary(genoset: MatchedGenoset): string {
  const summary = plainWikiText(genoset.parsedData.summary ?? "");
  if (summary) return summary;
  const text = plainWikiText(genoset.genoset.content);
  return text.length > 260 ? `${text.slice(0, 260).replace(/\s+\S*$/, "")}…` : text;
}

function genotypeCount({ matchedGenotypes }: MatchedGenoset) {
  const count = matchedGenotypes.length;
  return `${count.toLocaleString()} ${count === 1 ? "genotype" : "genotypes"} from your file`;
}

const GENOSET_EXPORT_COLUMNS: CsvColumn<MatchedGenoset>[] = [
  { header: "Genoset ID", value: (genoset) => genoset.genoset.id },
  { header: "Magnitude", value: (genoset) => genoset.parsedData.magnitude },
  { header: "Repute", value: (genoset) => genoset.parsedData.repute },
  { header: "Summary", value: (genoset) => genoset.parsedData.summary },
  { header: "Referenced Genotype Count", value: (genoset) => genoset.matchedGenotypes.length },
  {
    header: "Referenced User Genotypes",
    value: (genoset) =>
      genoset.matchedGenotypes
        .map((match) => `${match.rsid.toUpperCase()}: ${match.genotype.toUpperCase()}`)
        .join("; "),
  },
  {
    header: "Genotype IDs",
    value: (genoset) =>
      genoset.matchedGenotypes.flatMap((match) => (match.genotypeData?.id ? [match.genotypeData.id] : [])).join("; "),
  },
  { header: "Association Status", value: () => "Related page; full genoset conditions not evaluated" },
  { header: "SNPedia URL", value: (genoset) => `https://www.snpedia.com/index.php/${genoset.genoset.id}` },
];

export function GenosetDisplay({ genosets }: GenosetDisplayProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [sortMode, setSortMode] = useState("magnitude");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const detailRef = useRef<HTMLHeadingElement>(null);
  const detailPaneRef = useRef<HTMLDivElement>(null);

  const filteredGenosets = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return genosets
      .filter(
        (genoset) =>
          !term ||
          [
            genoset.genoset.id,
            genoset.genoset.content,
            genoset.parsedData.summary,
            ...genoset.matchedGenotypes.map((match) => match.rsid),
          ].some((value) => value?.toLowerCase().includes(term)),
      )
      .sort((a, b) => {
        const byId = idCollator.compare(a.genoset.id, b.genoset.id);
        return sortMode === "id" ? byId : (b.parsedData.magnitude ?? -1) - (a.parsedData.magnitude ?? -1) || byId;
      });
  }, [genosets, searchTerm, sortMode]);

  const selectedGenoset = filteredGenosets.find((genoset) => genoset.genoset.id === selectedId);

  useEffect(() => {
    if (detailPaneRef.current) detailPaneRef.current.scrollTop = 0;
    if (selectedGenoset) {
      detailRef.current?.focus({ preventScroll: true });
      if (window.matchMedia("(max-width: 1023px)").matches) {
        detailPaneRef.current?.scrollIntoView({ block: "nearest" });
      }
    }
  }, [selectedGenoset]);

  const itemContent = (index: number) => {
    const genoset = filteredGenosets[index];
    const summary = genosetSummary(genoset);
    return (
      <button
        type="button"
        aria-pressed={selectedId === genoset.genoset.id}
        className="variant-row"
        onClick={() => setSelectedId(genoset.genoset.id)}
      >
        <span className="flex items-center gap-3">
          <span className="line-clamp-2 text-sm font-semibold leading-5 text-slate-900 [overflow-wrap:anywhere]">
            {summary || genoset.genoset.id}
          </span>
          <ArrowRight aria-hidden="true" className="ml-auto size-3.5 shrink-0 text-brand-600" />
        </span>
        <span className="mt-1.5 flex flex-wrap gap-x-3 text-xs leading-5 text-slate-600">
          {summary && <span className="font-mono">{genoset.genoset.id}</span>}
          <span>{genotypeCount(genoset)}</span>
        </span>
      </button>
    );
  };

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className={twMerge("space-y-4", selectedGenoset && "hidden lg:block")}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-slate-950 sm:text-2xl">Variant combinations</h2>
            <p className="mt-1 text-sm leading-6 text-slate-600">
              These SNPedia pages mention variants in your file.{" "}
              {!selectedGenoset && "We haven’t checked the full combinations, so these pages can’t confirm a trait."}
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              downloadCsvFile("snp-related-genosets.csv", buildCsv(filteredGenosets, GENOSET_EXPORT_COLUMNS))
            }
            disabled={filteredGenosets.length === 0}
            title="Export CSV"
            className="secondary-button inline-flex shrink-0 items-center justify-center gap-2 max-sm:size-10 max-sm:p-0"
          >
            <Download className="size-4" aria-hidden="true" />
            <span className="max-sm:sr-only">Export CSV</span>
          </button>
        </div>
        <div className="surface-panel flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search aria-hidden="true" className="pointer-events-none absolute top-3 left-3.5 size-5 text-slate-400" />
            <input
              ref={searchRef}
              type="search"
              aria-label="Search variant combinations"
              placeholder="Search by keyword or ID"
              value={searchTerm}
              onChange={(event) => {
                setSearchTerm(event.target.value);
                setSelectedId(null);
              }}
              className="field-control pl-11"
            />
          </div>
          <select
            aria-label="Sort variant combinations"
            value={sortMode}
            onChange={(event) => setSortMode(event.target.value)}
            className="field-control sm:w-52"
          >
            <option value="magnitude">SNPedia interest ↓</option>
            <option value="id">Genoset ID</option>
          </select>
          <p className="text-xs tabular-nums text-slate-600" aria-live="polite">
            {filteredGenosets.length.toLocaleString()} of {genosets.length.toLocaleString()} pages
          </p>
        </div>
      </div>

      <div className="workspace-split">
        <div className={twMerge("workspace-list flex flex-col overflow-hidden", selectedGenoset && "hidden lg:flex")}>
          {filteredGenosets.length > 0 ? (
            <Virtuoso
              style={{ height: "100%" }}
              totalCount={filteredGenosets.length}
              computeItemKey={(index) => filteredGenosets[index].genoset.id}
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
              <h3 className="font-semibold text-slate-800">No combinations found</h3>
              <p className="mt-2 max-w-64 text-sm leading-relaxed text-slate-500">
                {searchTerm.trim() ? "Try another keyword or ID." : "No pages mention the genotypes in your file."}
              </p>
              {searchTerm.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm("");
                    setSelectedId(null);
                    searchRef.current?.focus();
                  }}
                  className="secondary-button mt-5"
                >
                  Clear search
                </button>
              )}
            </div>
          )}
        </div>

        <div
          ref={detailPaneRef}
          className={twMerge("workspace-detail p-5 sm:p-7", !selectedGenoset && "hidden lg:block")}
        >
          {selectedGenoset ? (
            <article key={selectedGenoset.genoset.id}>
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
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3
                  ref={detailRef}
                  tabIndex={-1}
                  className="font-mono text-2xl font-semibold tracking-tight text-slate-950 outline-none [overflow-wrap:anywhere]"
                >
                  {selectedGenoset.genoset.id}
                </h3>
                <a
                  href={`https://www.snpedia.com/index.php/${encodeURIComponent(selectedGenoset.genoset.id)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-[13px] font-medium text-brand-700 hover:underline"
                >
                  Open SNPedia <ExternalLink className="size-3.5" aria-hidden="true" />
                </a>
              </div>
              <p className="my-4 rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-700">
                We haven’t checked the full combination. This page can’t confirm a trait.
              </p>
              <p className="mb-5 text-base leading-relaxed text-slate-800 [overflow-wrap:anywhere]">
                {genosetSummary(selectedGenoset) || "SNPedia has no summary for this combination."}
              </p>
              <Details label={genotypeCount(selectedGenoset)}>
                <div className="flex flex-wrap gap-2">
                  {selectedGenoset.matchedGenotypes.map((match) => (
                    <a
                      key={match.genotypeData?.id ?? match.rsid}
                      href={`https://www.snpedia.com/index.php/${encodeURIComponent(match.genotypeData?.id ?? match.rsid)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="flex min-w-0 items-center gap-2 rounded-lg border border-brand-100 bg-brand-50 px-3 py-2 text-sm text-brand-700 hover:bg-brand-100 [overflow-wrap:anywhere]"
                    >
                      <span className="font-mono font-medium">{match.rsid}</span>
                      <span className="font-semibold">{match.genotype.toUpperCase()}</span>
                      <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
                    </a>
                  ))}
                </div>
              </Details>
              {selectedGenoset.genoset.content && (
                <Details label="Research and required conditions">
                  <WikiContent content={selectedGenoset.genoset.content} hideSummary />
                </Details>
              )}
              <Details label="SNPedia ratings">
                <dl className="space-y-4 text-sm leading-6 text-slate-600">
                  <div>
                    <dt className="font-semibold text-slate-900">
                      Interest (magnitude) · {selectedGenoset.parsedData.magnitude ?? "Not rated"}
                    </dt>
                    <dd>
                      Higher scores reflect greater editorial interest. They don’t measure risk or evidence strength.
                    </dd>
                  </div>
                  <div>
                    <dt className="font-semibold text-slate-900">
                      Association (repute) · {plainWikiText(selectedGenoset.parsedData.repute ?? "") || "Not listed"}
                    </dt>
                    <dd>
                      “Good” and “bad” reflect SNPedia’s view of the effect. A missing label can mean mixed effects, a
                      neutral trait or limited review.
                    </dd>
                  </div>
                </dl>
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
              <h3 className="text-xl font-semibold tracking-tight text-slate-800">Select a combination</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                See which variants link your file to a SNPedia page.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
