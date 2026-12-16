import { useMemo, useState } from "react";
import type { UserGenotype } from "../types/snp";
import { samples } from "../data/aadr.json";
import { usePanelCalls } from "../hooks/usePanelCalls";
import { downloadCsvFile } from "../utils/csvExport";
import { aadrIds, aadrLoci, compareAadr, aadr38Count, aadrCsv } from "../utils/aadr";

const pageSize = 10;
export function AadrPanel({ calls }: { calls: UserGenotype[] }) {
  const subset = usePanelCalls(calls, aadrIds, aadrLoci);
  const [index, setIndex] = useState(0);
  const [filter, setFilter] = useState("");
  const [comparison, setComparison] = useState("All sites");
  const [page, setPage] = useState(0);
  const sample = samples[index];
  const rows = useMemo(() => compareAadr(subset ?? [], index), [subset, index]);
  const same = rows.filter((row) => row.status === "Same pair").length;
  const different = rows.filter((row) => row.status === "Different pair").length;
  const query = filter.trim().toLowerCase();
  const filtered = rows.filter((row) => {
    if (!row.rsid.includes(query)) return false;
    if (comparison === "Comparable sites") return row.status === "Same pair" || row.status === "Different pair";
    return comparison === "All sites" || comparison === row.status;
  });
  const offset = page * pageSize;
  return (
    <section aria-label="Ancient sample comparison" className="surface-panel min-w-0 p-4 sm:p-6">
      <p className="section-label">Allen Ancient DNA Resource</p>
      <h3 className="mt-1 text-lg font-semibold tracking-tight text-slate-950">Compare individual genomes</h3>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
        Compare pairs of DNA letters at {aadrIds.length.toLocaleString()} sites on GRCh37. A subset of{" "}
        {aadr38Count.toLocaleString()} sites also has verified GRCh38 placements. Common variants can be shared by
        unrelated people. These counts cannot establish ancestry, relatedness or inherited archaic segments.
      </p>
      <div className="my-4 flex flex-wrap items-end gap-3">
        <label className="min-w-0 flex-1 text-xs font-medium text-slate-600">
          Reference individual
          <select
            className="field-control mt-1"
            value={index}
            onChange={(event) => {
              setIndex(Number(event.target.value));
              setPage(0);
            }}
          >
            <optgroup label="Ancient modern humans">
              {samples.slice(0, 3).map((s, i) => (
                <option key={s.id} value={i}>
                  {s.name} · {s.country}
                </option>
              ))}
            </optgroup>
            <optgroup label="Archaic humans">
              {samples.slice(3).map((s, i) => (
                <option key={s.id} value={i + 3}>
                  {s.name} · {s.group}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        <div className="min-w-0 basis-full text-sm sm:flex-1">
          <p className="font-semibold">
            {sample.group} · {sample.country}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            ~{sample.yearsBP.toLocaleString()} years before 1950 ·{" "}
            <a href={sample.source} className="text-brand-700 underline" target="_blank" rel="noreferrer">
              Study of {sample.id}
            </a>
          </p>
        </div>
      </div>
      {!subset ? (
        <p role="status" className="text-sm">
          Checking overlap…
        </p>
      ) : rows.length === 0 ? (
        <p className="subtle-panel p-3 text-sm">No matching marker IDs or supported positions in this file.</p>
      ) : (
        <>
          <div className="subtle-panel flex flex-wrap gap-x-6 gap-y-1 p-3 text-sm" role="status">
            <span>
              <b>{same}</b> same pair
            </span>
            <span>
              <b>{different}</b> different pair
            </span>
            <span>
              <b>{rows.length - same - different}</b> unresolved or missing
            </span>
          </div>
          {rows.length - same - different > 0 && (
            <p className="mt-2 text-xs leading-5 text-slate-600">
              Comparison requires matching coordinates on a supported build, known strand and an unambiguous two-base
              SNP call. Missing ancient calls are excluded. The table lists the original GRCh37 sites.
            </p>
          )}
          <div className="mt-4 flex flex-wrap items-end gap-3">
            <label className="w-full text-xs font-semibold text-slate-600 sm:w-64">
              Filter overlapping sites by rsID
              <input
                className="field-control mt-1 max-w-xs block"
                type="search"
                value={filter}
                onChange={(event) => {
                  setFilter(event.target.value);
                  setPage(0);
                }}
              />
            </label>
            <label className="w-full text-xs font-semibold text-slate-600 sm:w-56">
              Comparison result
              <select
                className="field-control mt-1 block"
                value={comparison}
                onChange={(event) => {
                  setComparison(event.target.value);
                  setPage(0);
                }}
              >
                {["All sites", "Comparable sites", "Same pair", "Different pair", "No ancient call", "Unresolved"].map(
                  (name) => (
                    <option key={name}>{name}</option>
                  ),
                )}
              </select>
            </label>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full table-auto text-left text-xs sm:text-sm">
              <thead className="text-slate-500">
                <tr>
                  {["GRCh37 site", "File pair", sample.name, "Comparison"].map((text) => (
                    <th key={text} className="py-2 pr-3 font-medium">
                      {text}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.slice(offset, offset + pageSize).map((row) => (
                  <tr key={row.rsid} className="border-t border-slate-100">
                    <th scope="row" className="py-2 pr-2 font-medium">
                      {row.rsid}
                      <span className="block text-xs font-normal text-slate-500">
                        {row.chromosome}:{row.position}
                      </span>
                    </th>
                    <td className="pr-2 font-mono">{row.genotype || "—"}</td>
                    <td className="pr-2 font-mono">{row.ancient || "—"}</td>
                    <td>{row.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!filtered.length && <p className="py-4 text-sm text-slate-600">No overlapping sites match this search.</p>}
          {filtered.length > 0 && (
            <button
              type="button"
              className="my-2 secondary-button"
              onClick={() => downloadCsvFile("aadr-comparison.csv", aadrCsv(filtered, index))}
            >
              Export {filtered.length.toLocaleString()} {filtered.length === 1 ? "site" : "sites"}
            </button>
          )}
          {filtered.length > pageSize && (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="secondary-button" disabled={!page} onClick={() => setPage(page - 1)}>
                Previous sites
              </button>
              <span className="text-xs">
                {offset + 1}–{Math.min(offset + pageSize, filtered.length)} of {filtered.length}
              </span>
              <button
                type="button"
                className="secondary-button"
                disabled={offset + pageSize >= filtered.length}
                onClick={() => setPage(page + 1)}
              >
                Next sites
              </button>
            </div>
          )}
        </>
      )}
      <p className="mt-4 border-t border-slate-100 pt-3 text-xs leading-5 text-slate-500">
        Selected diploid calls, shown on the forward strand without phase. Ancient DNA damage and uneven coverage can
        affect calls. Each sample represents one individual. Sources include{" "}
        <a
          className="text-brand-700 underline"
          href="https://dataverse.harvard.edu/dataset.xhtml?persistentId=doi:10.7910/DVN/FFIDCW&version=14.0"
          target="_blank"
          rel="noreferrer"
        >
          Mallick &amp; Reich, AADR V14 (v66.p1, CC0)
        </a>{" "}
        and{" "}
        <a
          className="text-brand-700 underline"
          href="https://doi.org/10.1038/s41597-024-03031-7"
          target="_blank"
          rel="noreferrer"
        >
          Mallick et al. (2024)
        </a>
        .
      </p>
    </section>
  );
}
