import { useEffect, useRef, useState } from "react";
import { proxy, wrap, type Remote } from "comlink";
import type { UserGenotype } from "../types/snp";
import { getSupportedExtensions } from "../parsers";
import { createDemoFile } from "../data/demoGenome";
import {
  COMPARISON_LABELS,
  PAGE_SIZE,
  comparisonGenotype,
  type ComparisonFilter,
  type ComparisonPage,
} from "../utils/fileComparison";
import type { CompareFilesApi } from "../workers/compareFiles.worker";
import { Details } from "./Details";
import ComparisonWorker from "../workers/compareFiles.worker?worker";

type Summary = Awaited<ReturnType<CompareFilesApi["compare"]>>;
type Results = { summary: Summary; api: Remote<CompareFilesApi> };

export function CompareFiles({
  calls,
  fileName,
  isDemo,
}: {
  calls: UserGenotype[];
  fileName: string;
  isDemo?: boolean;
}) {
  const [second, setSecond] = useState<File | null>(null);
  const input = useRef<HTMLInputElement>(null);
  return (
    <section aria-label="Compare DNA files" className="surface-panel overflow-hidden">
      <header className="p-5 sm:p-6">
        <h2 className="text-xl font-semibold tracking-tight text-slate-950">Compare two DNA files</h2>
        {second ? (
          <p className="mt-1 text-sm text-slate-600 [overflow-wrap:anywhere]">
            {fileName} and {second.name}
          </p>
        ) : (
          <>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              See what a second test from the same person adds. Both files stay separate on this device.
            </p>
            <div className="mt-4">
              {isDemo ? (
                <button type="button" className="primary-button" onClick={() => setSecond(createDemoFile(true))}>
                  Compare with second demo
                </button>
              ) : (
                <>
                  <input
                    type="file"
                    className="hidden"
                    aria-label="Second DNA file"
                    ref={input}
                    accept={[...getSupportedExtensions(), ".zip"].join(",")}
                    onChange={(event) => {
                      const file = event.currentTarget.files?.[0];
                      event.currentTarget.value = "";
                      if (file) setSecond(file);
                    }}
                  />
                  <button type="button" className="primary-button" onClick={() => input.current?.click()}>
                    Choose a second file
                  </button>
                </>
              )}
              <p className="mt-2 text-sm leading-5 text-slate-600">
                {isDemo
                  ? "To compare your own files, start by opening your first DNA export."
                  : "Raw DNA, single-sample VCF, Promethease HTML or ZIP."}
              </p>
            </div>
          </>
        )}
      </header>
      {second && <Comparison calls={calls} file={second} onClear={() => setSecond(null)} />}
      <Details className="border-t border-slate-200 px-5 sm:px-6" label="How are markers compared?">
        <p>
          We compare single-base calls at the same position on the same genome build. Both files must specify the strand
          and report the same number of alleles. We read both on the forward strand and ignore allele order.
        </p>
        <p className="mt-2">
          Repeated markers count once. Agreement excludes unresolved markers and markers found in only one file. A
          missing or filtered call cannot establish a reference genotype.
        </p>
      </Details>
    </section>
  );
}

function Comparison({ calls, file, onClear }: { calls: UserGenotype[]; file: File; onClear: () => void }) {
  const [results, setResults] = useState<Results>();
  const [progress, setProgress] = useState("Preparing comparison…");
  const [error, setError] = useState("");
  useEffect(() => {
    let stopped = false;
    let worker: Worker | undefined;
    function fail(err: unknown) {
      if (stopped) return;
      stopped = true;
      worker?.terminate();
      setError(err instanceof Error ? err.message : "Could not compare these files. Try another export.");
    }
    async function start() {
      if (!file.size) throw new Error("This file is empty. Choose a DNA export that contains genotype data.");
      worker = new ComparisonWorker();
      worker.onerror = fail;
      const api = wrap<CompareFilesApi>(worker);
      // Chunk structured-clone work and await each message so the main thread
      // remains responsive and cancellation stops copying large files promptly.
      const size = 8192;
      for (let i = 0; i < calls.length; i += size) {
        await api.append(calls.slice(i, i + size));
        if (stopped) return;
        setProgress(`Preparing first file · ${Math.round((Math.min(i + size, calls.length) * 100) / calls.length)}%`);
      }
      const summary = await api.compare(
        file,
        proxy((message: string) => {
          if (!stopped) setProgress(message);
        }),
      );
      if (!stopped) setResults({ summary, api });
    }
    void start().catch(fail);
    return () => {
      stopped = true;
      worker?.terminate();
    };
  }, [calls, file]);
  const counts = results?.summary.counts;
  const comparable = counts ? counts.different + counts.same : 0;
  return (
    <div className="border-t border-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6">
        {error ? (
          <p role="alert" className="min-w-0 break-words text-sm text-red-700">
            {error}
          </p>
        ) : counts ? (
          <p className="text-lg font-semibold text-slate-900" role="status">
            {comparable
              ? `Both files agree on ${counts.same.toLocaleString()} of ${comparable.toLocaleString()} comparable ${comparable === 1 ? "marker" : "markers"}`
              : "No comparable markers"}
          </p>
        ) : (
          <p className="text-sm text-slate-600" role="status">
            {progress}
          </p>
        )}
        <button type="button" className="secondary-button" onClick={onClear}>
          {error ? "Choose another file" : results ? "Clear comparison" : "Cancel comparison"}
        </button>
      </div>
      {results && !error && <ComparisonResults {...results} firstCount={calls.length} />}
    </div>
  );
}

function ComparisonResults({ api, summary, firstCount }: Results & { firstCount: number }) {
  const { counts, addedTraits, warnings, errors } = summary;
  return (
    <div className="px-5 pb-3 sm:px-6">
      <p className="text-sm leading-6 text-slate-700">
        {counts.different.toLocaleString()} {counts.different === 1 ? "difference" : "differences"} ·{" "}
        {counts.first.toLocaleString()} only in the first file · {counts.second.toLocaleString()} only in the second ·{" "}
        {counts.unresolved.toLocaleString()} unresolved
      </p>
      <p className="mt-1 text-sm text-slate-600">This comparison cannot verify identity or relatedness.</p>
      {errors > 0 && (
        <p className="mt-2 text-sm text-amber-900">
          {errors.toLocaleString()} {errors === 1 ? "parse error" : "parse errors"} in the second file.
        </p>
      )}
      {warnings.length > 0 && (
        <Details label={`Second file import notes (${warnings.length})`}>
          {warnings.map((warning, i) => (
            <p key={i}>{warning}</p>
          ))}
        </Details>
      )}
      {addedTraits.length > 0 && (
        <Details
          className="mt-3 rounded-lg bg-brand-50 px-3"
          label={`${addedTraits.length} more ${addedTraits.length === 1 ? "trait" : "traits"} in the second file`}
        >
          <ul className="mb-2">
            {addedTraits.map((t) => (
              <li key={t.title}>
                {t.title} · {t.rsid}
              </li>
            ))}
          </ul>
          <p>Open the second file separately to see the evidence for each trait.</p>
        </Details>
      )}
      <Details className="mt-2" label="Search and compare individual markers">
        <p>
          First file · {firstCount.toLocaleString()} {firstCount === 1 ? "call" : "calls"}
        </p>
        <p>
          Second file · {summary.secondCount.toLocaleString()} {summary.secondCount === 1 ? "call" : "calls"}
        </p>
        <MarkerList api={api} summary={summary} />
      </Details>
    </div>
  );
}

function MarkerList({ api, summary }: Results) {
  const { counts } = summary;
  const [filter, setFilter] = useState<ComparisonFilter>({ status: "all", search: "", offset: 0 });
  const [page, setPage] = useState<{ filter: ComparisonFilter; data?: ComparisonPage }>();
  useEffect(() => {
    let active = true;
    const timer = setTimeout(
      () => {
        api.page(filter).then(
          (data) => {
            if (active) setPage({ filter, data });
          },
          () => {
            if (active) setPage({ filter });
          },
        );
      },
      filter.search ? 160 : 0,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [api, filter]);
  const current = page?.filter === filter ? page : undefined;
  const data = current?.data;
  const offset = filter.offset;
  return (
    <>
      <div className="pb-4">
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Filter comparison">
          {(["all", "different", "same", "first", "second", "unresolved"] as const).map((status) => (
            <button
              type="button"
              className="filter-chip"
              key={status}
              aria-pressed={filter.status === status}
              onClick={() => setFilter({ ...filter, status, offset: 0 })}
            >
              {status === "all" ? "All" : COMPARISON_LABELS[status]}{" "}
              <span className="tabular-nums">
                {(status === "all" ? summary.total : counts[status]).toLocaleString()}
              </span>
            </button>
          ))}
        </div>
        <label className="mt-4 block max-w-sm text-xs font-medium text-slate-700">
          Search this comparison
          <input
            type="search"
            className="field-control mt-1"
            placeholder="Variant ID or chromosome:position"
            value={filter.search}
            onChange={(event) => setFilter({ ...filter, search: event.currentTarget.value, offset: 0 })}
          />
        </label>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs tabular-nums text-slate-600" role="status">
            {!current
              ? "Searching…"
              : !data
                ? "Could not display results. Clear the comparison and try again."
                : data.total
                  ? `${(offset + 1).toLocaleString()}–${(offset + data.rows.length).toLocaleString()} of ${data.total.toLocaleString()} markers`
                  : "No markers match these filters."}
          </span>
          <div className="flex gap-2">
            <button
              className="secondary-button"
              type="button"
              disabled={!data || offset === 0}
              onClick={() => setFilter({ ...filter, offset: offset - PAGE_SIZE })}
            >
              Previous
            </button>
            <button
              className="secondary-button"
              type="button"
              disabled={!data || offset + PAGE_SIZE >= data.total}
              onClick={() => setFilter({ ...filter, offset: offset + PAGE_SIZE })}
            >
              Next
            </button>
          </div>
        </div>
      </div>
      {data?.rows.map((row) => (
        <article
          key={row.head}
          className="grid grid-cols-2 gap-3 border-t border-slate-100 py-4 text-sm sm:grid-cols-3"
        >
          <div className="col-span-2 sm:col-span-1">
            <h3
              className={row.status === "different" ? "font-semibold text-orange-800" : "font-semibold text-brand-700"}
            >
              {COMPARISON_LABELS[row.status]}
            </h3>
            {row.reason && <p className="mt-1 leading-5 text-slate-600">{row.reason}</p>}
          </div>
          <FileCalls title="First" calls={row.left} count={row.leftCount} />
          <FileCalls title="Second" calls={row.right} count={row.rightCount} />
        </article>
      ))}
    </>
  );
}

function FileCalls({ title, calls, count }: { title: string; calls: UserGenotype[]; count: number }) {
  return (
    <div className="min-w-0">
      <p className="mb-1 text-slate-500">{title}</p>
      {!count && <p>No linked call</p>}
      {calls.map((call, i) => (
        <div key={i} className="mb-1 break-all leading-5">
          <p className="font-mono text-slate-900">
            {call.rsid} · <strong>{call.genotype.toUpperCase()}</strong>
          </p>
          <p className="text-slate-500">
            {call.assembly ?? "Unknown build"} · {call.chromosome || "?"}:{call.position || "?"} ·{" "}
            {call.strand ?? "unknown"} strand
            {call.ref && ` · REF ${call.ref}`}
            {call.strand === "minus" && comparisonGenotype(call) && ` · Forward ${comparisonGenotype(call)}`}
          </p>
        </div>
      ))}
      {count > calls.length && <p>+ {(count - calls.length).toLocaleString()} more calls</p>}
    </div>
  );
}
