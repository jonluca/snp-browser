import { useMemo, useState } from "react";
import gtexData from "../data/expression/gtex.json";
import catalogue from "../data/expression/eqtl.json";
import type { UserGenotype } from "../types/snp";
import { usePanelCalls } from "../hooks/usePanelCalls";
import { decodeGTEx, expressionCall, expressionPanel } from "../utils/expression";
import { buildCsv, downloadCsvFile } from "../utils/csvExport";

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
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="section-label">Gene expression</p>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight text-slate-950">
            Which tissues show a difference?
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
            An expression QTL links a genetic variant to the amount of RNA made from a gene in a specific tissue. These
            studies compare groups. Your DNA file cannot measure your own RNA levels.
          </p>
        </div>
        <div className="rounded-xl border border-brand-100 bg-brand-50 px-4 py-3 text-brand-800">
          <p className="text-xl font-semibold tabular-nums">
            {verified} of {panel.markers.size}
          </p>
          <p className="text-xs">panel markers verified in this file</p>
        </div>
      </div>
      <div className="my-4 grid gap-3 text-xs font-medium text-slate-600 sm:grid-cols-2 lg:grid-cols-4">
        <label>
          Find a gene, variant or study
          <input
            type="search"
            className="field-control mt-1"
            placeholder="e.g. SORT1 or rs12740374"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
          />
        </label>
        <label>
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
        <label>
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
        <label>
          Tissue or cell type
          <select
            className="field-control mt-1"
            value={tissue}
            onChange={(e) => {
              setTissue(e.target.value);
              setPage(0);
            }}
          >
            <option value="">All tissues</option>
            {panel.tissues
              .filter(
                (t) => !source || panel.rows.some((item) => item.source.release === source && item.row.tissue === t),
              )
              .map((t) => (
                <option key={t}>{t}</option>
              ))}
          </select>
        </label>
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-3 text-xs text-slate-600">
        <button
          type="button"
          className="filter-chip"
          aria-pressed={callFilter === "verified"}
          onClick={() => {
            setCallFilter(callFilter === "verified" ? "all" : "verified");
            setPage(0);
          }}
        >
          Verified calls only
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
          ALT present only
        </button>
        {(marker || tissue || source || search || callFilter !== "all") && (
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
        <p role="status">
          {rows.length
            ? `${start + 1}–${start + shown.length} of ${rows.length.toLocaleString()} associations`
            : "No associations"}
        </p>
        <button type="button" className="secondary-button ml-auto" disabled={!rows.length} onClick={exportRows}>
          Export CSV ↓
        </button>
      </div>
      <p className="mb-3 text-xs leading-5 text-slate-600">
        Verified calls appear first, including reference-only calls. Each effect compares the alternate allele with the
        reference allele in that study. A positive value indicates higher expression. A negative value indicates lower
        expression. Effect sizes use study-specific units and cannot be compared across sources.
      </p>
      <div className="surface-panel divide-y divide-slate-100">
        {!rows.length && (
          <p className="p-6 text-sm text-slate-600">
            No results for this selection. Try a different tissue or clear the filters to see the full public panel.
          </p>
        )}
        {shown.map(({ source, row, key, call }) => (
          <details key={[key, row.dataset, row.geneId, row.tissue].join(":")} className="group px-4 py-3">
            <summary className="cursor-pointer list-none">
              <span className="grid grid-cols-2 items-center gap-3 wrap-anywhere sm:grid-cols-[1fr_1.3fr_1fr_auto]">
                <span className="min-w-0">
                  <span className="block break-words text-sm font-semibold text-slate-900">{row.gene}</span>
                  <span className="text-xs text-slate-600">{row.tissue}</span>
                </span>
                <span className="text-xs text-slate-600">
                  <span className="block font-medium text-slate-800">
                    {row.rsid} · {row.ref} → {row.alt}
                  </span>
                  {call.status === "verified" ? (
                    <span className="font-medium text-brand-700">
                      File {call.genotype} · {call.genotype.includes(row.alt) ? "ALT present" : "REF only"}
                    </span>
                  ) : call.status === "missing" ? (
                    "No call in file"
                  ) : (
                    "Unresolved"
                  )}
                </span>
                <span className="text-xs text-slate-600">
                  <span className="block font-semibold text-slate-800">
                    {row.alt} · {row.beta > 0 ? "↑ Higher" : row.beta < 0 ? "↓ Lower" : "No difference"}
                  </span>
                  {row.study} · {source === gtex ? "NES" : "β"} {row.beta.toPrecision(3)}
                </span>
                <span className="text-right text-xs font-medium text-brand-700">
                  Evidence{" "}
                  <span className="inline-block group-open:rotate-180" aria-hidden="true">
                    ⌄
                  </span>
                </span>
              </span>
            </summary>
            <div className="mt-3 space-y-1 rounded-lg bg-slate-50 px-3 py-3 text-xs leading-5 text-slate-600">
              <p>
                {source === gtex ? "NES is the normalized effect size." : "β is the study’s estimated effect."} The
                estimate compares {row.alt} with {row.ref} in {row.tissue}.
              </p>
              <p>
                {source.release} · {row.dataset} · {row.geneId} · Nominal P = {row.p.toExponential(3)}
              </p>
              <p>
                GRCh38 {row.chromosome}:{row.position}
                {panel.markers.get(key)?.position37 &&
                  ` · GRCh37 ${row.chromosome}:${panel.markers.get(key)?.position37}`}{" "}
                · Forward strand
              </p>
              {call.status !== "verified" && <p>{call.reason}</p>}
              <p>
                Study estimates describe associations and may reflect another linked variant. Only selected markers and
                tissues are included.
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
      <div className="mt-5 space-y-2 text-xs leading-5 text-slate-600">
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
      </div>
    </section>
  );
}
