import { useMemo, useState } from "react";
import { ExternalLink, History } from "lucide-react";
import { useClinVarHistory } from "../hooks/useClinVarHistory";
import type { UserGenotype } from "../types/snp";
import type { HistoryResult } from "../utils/clinVarHistory";

const GROUPS = [
  ["allele", "Allele matches"],
  ["unresolved", "Unresolved"],
  ["locus", "Other alleles"],
] as const;
const PAGE_SIZE = 10;

type Releases = { from: string; to: string };

function HistoryCard({ row, from, to }: Releases & { row: HistoryResult }) {
  const { call } = row;
  const classificationChanged = row.before !== row.after;
  const reviewChanged = row.reviewBefore !== row.reviewAfter;
  return (
    <article className="surface-panel min-w-0 p-4 [overflow-wrap:anywhere] sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex flex-wrap items-baseline gap-x-2 font-semibold text-slate-950">
          {row.gene}
          <span className="font-mono text-sm">{row.rsid}</span>
        </h3>
        <a
          className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline"
          href={`https://www.ncbi.nlm.nih.gov/clinvar/variation/${row.variationId}/`}
          target="_blank"
          rel="noopener noreferrer"
        >
          ClinVar {row.variationId} <ExternalLink className="size-3" aria-hidden="true" />
        </a>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs leading-5 text-slate-600">
        {row.status !== "unresolved" && (
          <span>
            Reported call <b className="font-mono">{call.genotype}</b>
            {call.strand === "minus" && " (minus strand)"}
          </span>
        )}
        <span>
          Reference{" "}
          {call.assembly === "GRCh37" || call.assembly === "GRCh38"
            ? `${call.assembly} · ${row.chromosome}:${call.assembly === "GRCh37" ? row.position37 : row.position38}`
            : `GRCh37 · ${row.chromosome}:${row.position37} / GRCh38 · ${row.chromosome}:${row.position38}`}
        </span>
        <span>
          ClinVar allele{" "}
          <b className="font-mono">
            {row.ref} → {row.alt}
          </b>
        </span>
      </div>
      {row.status === "allele" ? (
        <>
          <p className="mt-4 text-sm font-medium text-slate-900">
            {row.condition} <span className="text-xs font-normal text-slate-500">· {row.rcv}</span>
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {[
              [from, row.before, row.reviewBefore],
              [to, row.after, row.reviewAfter],
            ].map(([date, classification, review]) => (
              <div key={date} className={date === to ? "rounded-lg bg-brand-50 p-3" : "rounded-lg bg-slate-50 p-3"}>
                <time dateTime={date} className="text-xs font-medium text-slate-600">
                  {date}
                </time>
                <p className="mt-1 text-sm font-semibold text-slate-950">
                  <span className="sr-only">Classification </span>
                  {classification}
                </p>
                <p className="mt-1 text-xs leading-5 text-slate-600">
                  <span className="sr-only">Review status </span>
                  {review}
                </p>
              </div>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {classificationChanged && <span className="tag">Classification changed</span>}
            {reviewChanged && <span className="tag">Review status changed</span>}
          </div>
        </>
      ) : (
        <p className="mt-3 text-sm leading-6 text-slate-600">
          <strong>{row.status === "locus" ? "Different allele" : "Unresolved match"}. </strong>
          {row.reason}
        </p>
      )}
    </article>
  );
}

interface Comparison extends Releases {
  rows: HistoryResult[];
  total: number;
  periods: string[];
  period: number;
  setPeriod: (period: number) => void;
}

function HistoryList({ rows, total, from, to, periods, period, setPeriod }: Comparison) {
  const [group, setGroup] = useState<HistoryResult["status"]>("allele");
  const [query, setQuery] = useState("");
  const [change, setChange] = useState("all");
  const [page, setPage] = useState(0);
  const counts = useMemo(() => {
    const result = { allele: 0, unresolved: 0, locus: 0 };
    for (const row of rows) result[row.status]++;
    return result;
  }, [rows]);
  const term = query.toLowerCase().trim();
  const filtered = useMemo(
    () =>
      rows.filter((row) => {
        if (row.status !== group) return false;
        if (change === "classification" && row.before === row.after) return false;
        if (change === "review" && row.reviewBefore === row.reviewAfter) return false;
        return (
          !term ||
          [row.rsid, row.gene, row.rcv, String(row.variationId), group === "allele" ? row.condition : ""].some(
            (label) => label.toLowerCase().includes(term),
          )
        );
      }),
    [rows, group, change, term],
  );
  const last = Math.max(0, Math.ceil(filtered.length / PAGE_SIZE) - 1);
  const current = Math.min(page, last);
  const start = current * PAGE_SIZE;
  return (
    <section className="space-y-3" aria-label="ClinVar history">
      <header className="surface-panel p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-semibold tracking-tight text-slate-950 sm:text-2xl">ClinVar history</h2>
          <label className="flex flex-wrap items-center gap-2 text-xs font-medium text-brand-700">
            <History className="size-4" aria-hidden="true" />
            Releases
            <select
              className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-slate-800"
              value={period}
              onChange={(event) => {
                setPeriod(Number(event.target.value));
                setGroup("allele");
                setQuery("");
                setPage(0);
                setChange("all");
              }}
            >
              {periods.map((label, index) => (
                <option key={label} value={index}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Compare your file with {total.toLocaleString()} changes between two archived ClinVar releases. The
          classification describes a variant’s relationship to a condition. Review status indicates the level of review
          behind that classification.
        </p>
        <p className="mt-2 text-xs leading-5 text-slate-600">
          These snapshots may be outdated. Confirm findings with a qualified clinician before making medical decisions.
        </p>
        <details className="mt-2 text-xs leading-5 text-slate-600">
          <summary className="cursor-pointer font-semibold text-brand-700">Which records are included?</summary>
          <p className="mt-1">
            This comparison covers selected single-base germline variants with one named condition and a stable identity
            on GRCh37 and GRCh38. It excludes new or removed records. Changes that reverted before the second release
            are invisible here.
          </p>
          <a
            href="https://www.ncbi.nlm.nih.gov/clinvar/docs/downloads/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-brand-700 underline underline-offset-2"
          >
            NCBI ClinVar variant summaries
          </a>
        </details>
        {rows.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Match type">
            {GROUPS.map(([status, label]) => (
              <button
                type="button"
                className="filter-chip"
                key={status}
                aria-pressed={group === status}
                onClick={() => {
                  setGroup(status);
                  setQuery("");
                  setChange("all");
                  setPage(0);
                }}
              >
                {label} <span className="tabular-nums">{counts[status].toLocaleString()}</span>
              </button>
            ))}
          </div>
        )}
        {counts[group] > 0 && (
          <div className="mt-4 flex flex-wrap gap-3">
            <label className="min-w-0 flex-1 basis-56 text-xs font-medium text-slate-600">
              Search history
              <input
                type="search"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(0);
                }}
                className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-normal"
                placeholder={group === "allele" ? "Gene, variant ID, or condition" : "Gene or variant ID"}
              />
            </label>
            <label className="w-full text-xs font-medium text-slate-600 sm:w-56">
              Type of change
              <select
                value={change}
                onChange={(event) => {
                  setChange(event.target.value);
                  setPage(0);
                }}
                className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-normal"
              >
                <option value="all">All changes</option>
                <option value="classification">Classification changed</option>
                <option value="review">Review status changed</option>
              </select>
            </label>
          </div>
        )}
      </header>
      {filtered.length > 0 ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <p role="status" className="text-xs tabular-nums text-slate-600">
              Showing {start + 1}–{Math.min(start + PAGE_SIZE, filtered.length)} of {filtered.length.toLocaleString()}{" "}
              records
            </p>
            {last > 0 && (
              <div className="flex gap-2">
                <button
                  type="button"
                  className="secondary-button"
                  disabled={!current}
                  onClick={() => setPage(current - 1)}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={current === last}
                  onClick={() => setPage(current + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </div>
          {filtered.slice(start, start + PAGE_SIZE).map((row) => (
            <HistoryCard key={row.variationId} row={row} from={from} to={to} />
          ))}
        </>
      ) : (
        <p role="status" className="surface-panel px-4 py-10 text-center text-sm leading-6 text-slate-600">
          {counts[group]
            ? "No records match these filters."
            : group === "allele"
              ? "No changed records in this subset match a confirmed allele in your file. This cannot rule out a condition."
              : group === "unresolved"
                ? "No unresolved matches in this comparison."
                : "No other alleles found at matching locations."}
        </p>
      )}
    </section>
  );
}

export function ClinVarHistory({ calls }: { calls: UserGenotype[] }) {
  const [period, setPeriod] = useState(0);
  const history = useClinVarHistory(calls, period);
  if (history.status === "error") {
    return (
      <p className="surface-panel p-5 text-sm text-amber-900" role="alert">
        The archived ClinVar comparison could not be loaded.
      </p>
    );
  }
  if (history.status === "loading") {
    return (
      <p className="surface-panel p-5 text-sm text-slate-600" role="status">
        Checking archived ClinVar changes…
      </p>
    );
  }
  return <HistoryList {...history} period={period} setPeriod={setPeriod} />;
}
