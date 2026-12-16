import { useDeferredValue, useId, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Virtuoso } from "react-virtuoso";
import type { UserGenotype } from "../types/snp";
import { variantLabel } from "../utils/matchIdentity";

export function ImportedCallsView({ calls }: { calls: UserGenotype[] }) {
  const [query, setQuery] = useState("");
  const [sequenceOnly, setSequenceOnly] = useState(false);
  const searchId = useId();
  const search = useDeferredValue(query.trim().toLowerCase());
  const filtered = useMemo(() => {
    if (!search && !sequenceOnly) return calls;
    return calls.filter((call) => {
      if (sequenceOnly && !call.alleles) return false;
      return (
        !search ||
        call.rsid.toLowerCase().includes(search) ||
        call.genotype.toLowerCase().includes(search) ||
        `${call.chromosome}:${call.position}`.toLowerCase().includes(search)
      );
    });
  }, [calls, search, sequenceOnly]);

  return (
    <section aria-label="Imported genotype calls">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-950 sm:text-2xl">Imported calls</h2>
          <p className="mt-1 text-sm leading-6 text-slate-600">
            Every retained call, including variants without a reference match.
          </p>
        </div>
        <p role="status" className="text-sm font-medium text-slate-600 tabular-nums">
          {filtered.length.toLocaleString()} of {calls.length.toLocaleString()} calls
        </p>
      </div>
      <div className="surface-panel overflow-hidden">
        <div className="flex flex-col gap-4 border-b border-slate-200 p-4 md:flex-row md:items-center md:justify-between md:gap-6">
          <div className="relative flex-1">
            <label htmlFor={searchId} className="sr-only">
              Search imported calls
            </label>
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-slate-500"
            />
            <input
              id={searchId}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Variant, location or genotype"
              title="Search by variant ID, chromosome:position, or genotype"
              className="field-control pl-11"
            />
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-[13px] font-medium text-slate-600">
            <input
              type="checkbox"
              className="size-4 shrink-0"
              checked={sequenceOnly}
              onChange={(event) => setSequenceOnly(event.target.checked)}
            />
            Insertions, deletions, and multi-base calls
          </label>
        </div>
        {filtered.length ? (
          <>
            <div
              aria-hidden="true"
              className="call-row hidden border-slate-200 bg-slate-50 text-xs font-medium text-slate-600 sm:grid"
            >
              <span>Variant ID</span>
              <span>Chromosome</span>
              <span>Position</span>
              <span>Genome build</span>
              <span>Genotype</span>
            </div>
            <Virtuoso
              style={{ height: "clamp(340px, calc(100dvh - 505px), 780px)" }}
              data={filtered}
              itemContent={(_, call) => (
                <article className="call-row grid text-[13px] text-slate-700 tabular-nums">
                  <h3 title={call.rsid} className="break-all font-mono text-sm font-semibold text-slate-900">
                    {variantLabel(call)}
                  </h3>
                  <span>
                    <span className="sm:sr-only">Chromosome </span>
                    {call.chromosome || "Unknown"}
                  </span>
                  <span>
                    <span className="sm:sr-only">Position </span>
                    {call.position || "Unknown"}
                  </span>
                  <span>
                    <span className="sm:sr-only">Build </span>
                    {call.assembly ?? "Not declared"}
                  </span>
                  <div className="max-sm:col-start-2 max-sm:row-span-4 max-sm:row-start-1">
                    <span className="sr-only">Genotype </span>
                    <span className="inline-block rounded-md bg-brand-50 px-2 py-1 font-mono text-sm font-semibold break-all text-brand-800">
                      {call.genotype.toUpperCase()}
                    </span>
                    {call.ref && (
                      <p className="mt-1.5 text-xs leading-5 break-all text-slate-500">
                        REF {call.ref}
                        {call.alt ? ` · Called ALT ${call.alt}` : " · Reference call"}
                      </p>
                    )}
                  </div>
                </article>
              )}
            />
          </>
        ) : (
          <div className="py-12 text-center text-sm text-slate-600">
            No imported calls match these filters.{" "}
            <button
              className="cursor-pointer font-medium text-brand-700 hover:underline"
              type="button"
              onClick={() => {
                setQuery("");
                setSequenceOnly(false);
              }}
            >
              Clear filters
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
