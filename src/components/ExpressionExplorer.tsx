import { useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import gtexData from "../data/expression/gtex.json";
import catalogue from "../data/expression/eqtl.json";
import type { UserGenotype } from "../types/snp";
import { usePanelCalls } from "../hooks/usePanelCalls";
import { decodeGTEx, expressionCall, expressionPanel } from "../utils/expression";
import { buildCsv, downloadCsvFile } from "../utils/csvExport";
import { Details } from "./Details";

const gtex = decodeGTEx(gtexData);
const sources = [gtex, catalogue];
const panel = expressionPanel(sources);
const PAGE_SIZE = 12;
const linkStyle = "text-brand-700 underline underline-offset-2";

export function ExpressionExplorer({ calls }: { calls: UserGenotype[] }) {
  const subset = usePanelCalls(calls, panel.ids, panel.loci);
  const [search, setSearch] = useState("");
  const [source, setSource] = useState("");
  const [marker, setMarker] = useState("");
  const [tissue, setTissue] = useState("");
  const [callFilter, setCallFilter] = useState<"all" | "verified" | "alt">("all");
  const [page, setPage] = useState(0);

  const coverage = useMemo(() => {
    if (!subset) return null;
    return new Map([...panel.markers].map(([key, marker]) => [key, expressionCall(marker, subset)]));
  }, [subset]);
  if (!coverage)
    return (
      <p role="status" className="text-sm text-slate-600">
        Checking expression markers…
      </p>
    );
  const verified = [...coverage.values()].filter((item) => item.status === "verified").length;
  const term = search.trim().toLowerCase();
  const rows = panel.rows
    .filter((item) => {
      const call = coverage.get(item.key)!;
      return (
        callFilter === "all" ||
        (call.status === "verified" && (callFilter === "verified" || call.genotype.includes(item.row.alt)))
      );
    })
    .filter(
      (item) =>
        (!source || item.source.release === source) &&
        (!marker || item.key === marker) &&
        (!tissue || item.row.tissue === tissue) &&
        item.search.includes(term),
    )
    .map((item) => ({ ...item, call: coverage.get(item.key)! }));
  const priority = { verified: 0, unresolved: 1, missing: 2 };
  rows.sort(
    (a, b) =>
      priority[a.call.status] - priority[b.call.status] ||
      a.row.rsid.localeCompare(b.row.rsid) ||
      a.row.gene.localeCompare(b.row.gene) ||
      a.row.tissue.localeCompare(b.row.tissue),
  );
  const start = Math.min(page * PAGE_SIZE, Math.max(0, Math.floor((rows.length - 1) / PAGE_SIZE) * PAGE_SIZE));
  const shown = rows.slice(start, start + PAGE_SIZE);

  const filterCount = [marker, source, callFilter !== "all"].filter(Boolean).length;
  const exportRows = () =>
    downloadCsvFile(
      "expression-associations.csv",
      buildCsv(rows, [
        { header: "Variant", value: (r) => r.row.rsid },
        { header: "GRCh38 chromosome", value: (r) => r.row.chromosome },
        { header: "GRCh38 position", value: (r) => r.row.position },
        { header: "Reference", value: (r) => r.row.ref },
        { header: "Effect allele", value: (r) => r.row.alt },
        { header: "File status", value: (r) => r.call.status },
        { header: "File limitation", value: (r) => (r.call.status === "verified" ? undefined : r.call.reason) },
        { header: "Forward genotype", value: (r) => (r.call.status === "verified" ? r.call.genotype : undefined) },
        { header: "Gene", value: (r) => r.row.gene },
        { header: "Gene ID", value: (r) => r.row.geneId },
        { header: "Tissue", value: (r) => r.row.tissue },
        { header: "Study", value: (r) => r.row.study },
        { header: "Dataset", value: (r) => r.row.dataset },
        { header: "Source release", value: (r) => r.source.release },
        { header: "Study effect metric", value: (r) => (r.source === gtex ? "NES" : "beta") },
        { header: "Study effect per ALT allele", value: (r) => r.row.beta },
        { header: "Nominal P", value: (r) => r.row.p },
        { header: "Source URL", value: (r) => r.source.url },
        { header: "Attribution", value: (r) => r.source.attribution },
        { header: "Scope", value: (r) => r.source.coverage },
        { header: "Interpretation", value: () => "Study association only. Personal RNA levels cannot be inferred." },
      ]),
    );
  return (
    <section aria-label="Gene expression" className="min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-950">Gene expression</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
            Your DNA file can reveal markers linked to gene activity, but it can’t measure your RNA levels.
          </p>
        </div>
        <button type="button" className="secondary-button" disabled={!rows.length} onClick={exportRows}>
          Export CSV
        </button>
      </div>
      <p className="my-4 text-sm font-medium text-slate-700">
        <strong className="text-lg tabular-nums text-brand-700">
          {verified} of {panel.markers.size}
        </strong>{" "}
        markers verified in your file
      </p>
      <div className="grid gap-3 text-sm font-medium text-slate-600 sm:grid-cols-2">
        <input
          type="search"
          className="field-control"
          aria-label="Find a gene, variant or study"
          placeholder="Search by gene, variant or study"
          autoComplete="off"
          spellCheck={false}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(0);
          }}
        />
        <select
          className="field-control"
          aria-label="Tissue or cell type"
          value={tissue}
          onChange={(e) => {
            setTissue(e.target.value);
            setPage(0);
          }}
        >
          <option value="">All tissues and cell types</option>
          {panel.tissues
            .filter(
              (t) => !source || panel.rows.some((item) => item.source.release === source && item.row.tissue === t),
            )
            .map((t) => (
              <option key={t}>{t}</option>
            ))}
        </select>
      </div>
      <Details label={filterCount ? `More filters (${filterCount} active)` : "More filters"} className="mt-1">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="min-w-0">
            Marker in this file
            <select
              className="field-control mt-1"
              value={marker}
              onChange={(e) => {
                setMarker(e.target.value);
                setPage(0);
              }}
            >
              <option value="">All panel markers</option>
              {[...panel.markers].map(([key, entry]) => {
                const call = coverage.get(key)!;
                return call.status === "missing" ? null : (
                  <option key={key} value={key}>
                    {entry.rsid} · {call.status === "verified" ? call.genotype : "Unresolved"}
                  </option>
                );
              })}
            </select>
          </label>
          <label className="min-w-0">
            Source
            <select
              className="field-control mt-1"
              value={source}
              onChange={(e) => {
                setSource(e.target.value);
                setTissue("");
                setPage(0);
              }}
            >
              <option value="">All sources</option>
              {sources.map((s) => (
                <option key={s.release}>{s.release}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            className="filter-chip"
            aria-pressed={callFilter === "verified"}
            onClick={() => {
              setCallFilter(callFilter === "verified" ? "all" : "verified");
              setPage(0);
            }}
          >
            Verified markers only
          </button>
          <button
            type="button"
            className="filter-chip"
            aria-pressed={callFilter === "alt"}
            onClick={() => {
              setCallFilter(callFilter === "alt" ? "all" : "alt");
              setPage(0);
            }}
          >
            Alternate allele present
          </button>
        </div>
      </Details>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
        <p role="status">
          {rows.length
            ? `${start + 1}–${start + shown.length} of ${rows.length.toLocaleString()} ${rows.length === 1 ? "association" : "associations"}`
            : "No associations"}
        </p>
        {(filterCount > 0 || tissue || search) && (
          <button
            type="button"
            className="cursor-pointer font-medium text-brand-700 underline underline-offset-2"
            onClick={() => {
              setMarker("");
              setTissue("");
              setSource("");
              setSearch("");
              setCallFilter("all");
              setPage(0);
            }}
          >
            Clear filters
          </button>
        )}
      </div>
      <div className="surface-panel divide-y divide-slate-100">
        {!rows.length && <p className="p-6 text-sm text-slate-600">Try another tissue or clear the filters.</p>}
        {shown.map(({ source, row, key, call }) => (
          <details key={[key, row.dataset, row.geneId, row.tissue].join(":")} className="group">
            <summary className="flex cursor-pointer items-center gap-3 px-4 py-4 text-sm hover:bg-slate-50 sm:px-6 [&::-webkit-details-marker]:hidden">
              <span className="grid min-w-0 flex-1 grid-cols-2 items-center gap-3 wrap-anywhere text-slate-600 sm:grid-cols-[1.2fr_1fr_1fr]">
                <span>
                  <span className="block font-semibold text-slate-900">{row.gene}</span>
                  {row.tissue}
                </span>
                <span>
                  <span className="block font-mono text-slate-800">{row.rsid}</span>
                  {call.status === "verified" ? (
                    <span className="font-medium text-brand-700">In file · {call.genotype}</span>
                  ) : call.status === "missing" ? (
                    "Missing from file"
                  ) : (
                    "Unresolved"
                  )}
                </span>
                <span className="col-span-2 sm:col-span-1">
                  <span className="font-medium text-slate-800 sm:block">
                    {row.beta > 0 ? "Higher activity" : row.beta < 0 ? "Lower activity" : "No difference"} with{" "}
                    {row.alt}
                  </span>{" "}
                  in {row.study}
                </span>
              </span>
              <ChevronRight
                aria-hidden="true"
                className="size-4 shrink-0 text-slate-500 transition-transform group-open:rotate-90"
              />
            </summary>
            <div className="space-y-2 bg-slate-50 px-4 py-4 text-sm leading-6 wrap-anywhere text-slate-600 sm:px-6">
              <p>
                {call.status === "verified" ? (
                  <>
                    Your file contains{" "}
                    {call.genotype.includes(row.alt)
                      ? `the alternate allele (${row.alt})`
                      : `only the reference allele (${row.ref})`}{" "}
                    at this marker.
                  </>
                ) : (
                  call.reason
                )}
              </p>
              <p>
                In {row.tissue}, the study compared {row.alt} (ALT) with {row.ref} (REF).{" "}
                {source === gtex ? "Normalized effect size (NES)" : "Estimated effect (β)"} = {row.beta.toPrecision(3)}{" "}
                · Nominal P = {row.p.toExponential(3)}
              </p>
              <p>
                <a className={linkStyle} target="_blank" rel="noopener noreferrer" href={source.url}>
                  {source.release} ↗
                </a>{" "}
                · {row.dataset} · {row.geneId}
              </p>
              <p>
                GRCh38 {row.chromosome}:{row.position}
                {panel.markers.get(key)?.position37 &&
                  ` · GRCh37 ${row.chromosome}:${panel.markers.get(key)?.position37}`}{" "}
                · Forward strand
              </p>
            </div>
          </details>
        ))}
      </div>
      {rows.length > PAGE_SIZE && (
        <nav aria-label="Expression results" className="mt-3 flex items-center justify-end gap-2">
          <button
            type="button"
            className="secondary-button"
            disabled={start === 0}
            onClick={() => setPage(start / PAGE_SIZE - 1)}
          >
            Previous
          </button>
          <button
            type="button"
            className="secondary-button"
            disabled={start + shown.length >= rows.length}
            onClick={() => setPage(start / PAGE_SIZE + 1)}
          >
            Next
          </button>
        </nav>
      )}
      <Details label="Methods and sources" className="mt-3 max-w-3xl [&_p+p]:mt-3">
        <p>
          Gene expression describes how much RNA a gene makes in a tissue. When researchers link a DNA marker to a
          difference in expression, they call the marker an expression QTL (eQTL).
        </p>
        <p>
          Verified markers appear first, including those with only the reference allele (REF). Each study compares the
          alternate allele (ALT) with the reference allele. Positive estimates mean higher expression and negative
          estimates mean lower expression. Units differ across studies, so effect sizes aren’t directly comparable.
        </p>
        <p>
          Another nearby variant could explain an association. These sources cover selected markers and tissues only.
        </p>
        {sources.map((s) => (
          <p key={s.release}>
            <a className={linkStyle} target="_blank" rel="noopener noreferrer" href={s.url}>
              {s.release} ↗
            </a>{" "}
            · {s.coverage} {s.attribution}
          </p>
        ))}
        <p>
          <a
            className={linkStyle}
            target="_blank"
            rel="noopener noreferrer"
            href="https://www.gtexportal.org/home/license"
          >
            GTEx terms
          </a>{" "}
          ·{" "}
          <a className={linkStyle} target="_blank" rel="noopener noreferrer" href="https://www.ebi.ac.uk/eqtl/License/">
            eQTL Catalogue terms
          </a>{" "}
          ·{" "}
          <a
            className={linkStyle}
            target="_blank"
            rel="noopener noreferrer"
            href="https://creativecommons.org/licenses/by/4.0/"
          >
            CC BY 4.0
          </a>
        </p>
      </Details>
    </section>
  );
}
