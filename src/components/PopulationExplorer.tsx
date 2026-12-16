import { useMemo, useState } from "react";
import type { UserGenotype } from "../types/snp";
import { usePanelCalls } from "../hooks/usePanelCalls";
import {
  cohorts,
  linkedSites,
  populationIds,
  populationLoci,
  populationNames,
  scanPopulations,
} from "../utils/populations";

const percent = (copies: number, total: number) =>
  ((100 * copies) / total).toLocaleString(undefined, { maximumFractionDigits: 2 }) + "%";
const callStatus = {
  matched: "Matched",
  conflicting: "Conflicting calls",
  unresolved: "Unresolved",
  missing: "Not in file",
};

export function PopulationExplorer({ calls }: { calls: UserGenotype[] }) {
  const selected = usePanelCalls(calls, populationIds, populationLoci);
  const results = useMemo(() => selected && scanPopulations(selected).results, [selected]);
  const [selectedId, setSelectedId] = useState("");
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState(0);
  const [showLocal, setShowLocal] = useState(false);
  const [referenceChoice, setReference] = useState<boolean>();
  if (!results)
    return (
      <p role="status" className="empty-state">
        Checking population markers…
      </p>
    );

  const verified = results.filter((row) => row.status === "matched");
  const ordered = [...verified, ...results.filter((row) => row.status !== "matched")];
  const term = search.trim().toLowerCase();
  const filtered = ordered.filter(({ marker }) => marker.rsid.includes(term) || "chr" + marker.chromosome === term);
  const active = filtered.find((row) => row.marker.rsid === selectedId) ?? filtered[0];
  const site = active?.marker;
  const cohort = cohorts[group];
  const related = site ? linkedSites(site, group) : [];
  const reference = referenceChoice ?? (site && active.genotype === site.ref.repeat(2));
  const allele = site && (reference ? site.ref : site.alt);
  const choose = (id: string) => {
    setSelectedId(id);
    setReference(undefined);
  };
  return (
    <section className="space-y-5" aria-label="Population frequencies">
      <div>
        <p className="section-label">1000 Genomes · Phase 3</p>
        <h2 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">How common is this allele?</h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
          Compare the frequency of each DNA letter across 26 study populations. See which nearby variants tend to travel
          together on the same chromosome. These comparisons cannot estimate your ancestry.
        </p>
      </div>
      <div className="surface-panel grid gap-4 p-5 md:grid-cols-[1fr_1fr_auto] md:items-end">
        <label className="block text-xs font-medium text-slate-600">
          Find a marker
          <input
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              choose("");
            }}
            placeholder="rs4988235 or chr2"
            className="field-control mt-2"
          />
        </label>
        <label className="min-w-0 text-xs font-medium text-slate-600">
          Marker · matched calls first
          <select
            value={site?.rsid ?? ""}
            disabled={!site}
            onChange={(event) => choose(event.target.value)}
            className="field-control mt-2"
          >
            {!site && <option value="">No results</option>}
            {filtered.map((row) => (
              <option key={row.marker.rsid} value={row.marker.rsid}>
                {row.marker.rsid} · {row.genotype ?? callStatus[row.status]}
              </option>
            ))}
          </select>
        </label>
        <div className="text-sm text-slate-600">
          <span className="block text-xl font-semibold tabular-nums text-brand-700">
            {verified.length} of {results.length}
          </span>
          markers matched
        </div>
      </div>
      {!verified.length && (
        <p className="text-sm text-slate-600">
          This file has no matches in the selected panel. You can still explore the public data below.
        </p>
      )}
      {!site ? (
        <div className="surface-panel px-6 py-12 text-center text-sm text-slate-600">
          No panel markers found.{" "}
          <button type="button" className="font-semibold text-brand-700 underline" onClick={() => setSearch("")}>
            Clear search
          </button>
        </div>
      ) : (
        <>
          <div className="grid items-start gap-4 xl:grid-cols-2">
            <article className="surface-panel min-w-0 p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-xl font-semibold text-slate-950">{site.rsid}</h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Chr {site.chromosome} · {site.grch37.toLocaleString()} (GRCh37)
                  </p>
                  {site.grch38 ? (
                    <p className="mt-1 text-xs text-slate-500">
                      Chr {site.chromosome} · {site.grch38.toLocaleString()} (GRCh38)
                    </p>
                  ) : (
                    <p className="mt-1 text-xs text-slate-500">GRCh37 only · reference base differs on GRCh38</p>
                  )}
                </div>
                <div className="rounded-lg bg-brand-50 px-3 py-2 text-right">
                  <p className="text-[11px] text-brand-700">Your forward call</p>
                  <strong className="text-base font-semibold text-brand-700">
                    {active.genotype ?? callStatus[active.status]}
                  </strong>
                </div>
              </div>
              {!active.genotype && <p className="mt-3 text-xs leading-5 text-slate-600">{active.reason}</p>}
              <div className="mt-5 flex flex-wrap gap-2">
                {site.alleles.map((base, i) => (
                  <button
                    type="button"
                    key={base}
                    className="filter-chip"
                    aria-pressed={allele === base}
                    onClick={() => setReference(i === 0)}
                  >
                    {base} · {i === 0 ? "Reference" : "Alternate"}
                  </button>
                ))}
              </div>
              <p className="mt-5 text-sm font-semibold text-slate-800">
                Frequency of {allele} across sampled chromosomes
              </p>
              <p className="mt-1 text-xs leading-5 text-slate-500">Select a group to compare linkage in that sample.</p>
              <div className="mt-3 space-y-1">
                {cohorts.map(({ id, an }, i) => {
                  if (i >= 6 && !showLocal) return null;
                  const count = reference ? an - site.counts[i] : site.counts[i];
                  return (
                    <button
                      key={id}
                      className="w-full cursor-pointer rounded-lg p-2 text-left text-xs text-slate-700 hover:bg-slate-50 aria-pressed:bg-brand-50"
                      type="button"
                      aria-pressed={group === i}
                      onClick={() => setGroup(i)}
                    >
                      <span className="flex items-end justify-between gap-2">
                        <span>
                          {populationNames[id]} {id !== "ALL" && <span className="text-slate-500">({id})</span>}
                        </span>
                        <span className="shrink-0 text-right tabular-nums">
                          <strong>{percent(count, an)}</strong> · {count}/{an}
                        </span>
                      </span>
                      <span className="mt-2 block h-2 overflow-hidden rounded-full bg-slate-100">
                        <span
                          className="block h-full rounded-full bg-brand-600"
                          style={{ width: (100 * count) / an + "%" }}
                        />
                      </span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                className="mt-3 cursor-pointer text-xs font-semibold text-brand-700"
                aria-expanded={showLocal}
                onClick={() => {
                  if (showLocal && group >= 6) setGroup(0);
                  setShowLocal(!showLocal);
                }}
              >
                {showLocal ? "Hide study populations" : "Show all 26 study populations"}
              </button>
            </article>
            <article className="surface-panel min-w-0 p-5 sm:p-6">
              <p className="section-label">Nearby markers</p>
              <h3 className="mt-2 text-xl font-semibold tracking-tight text-slate-950">Linkage with {site.rsid}</h3>
              <label className="mt-4 block text-xs font-medium text-slate-600">
                Reference sample for linkage
                <select
                  className="field-control mt-2"
                  value={group}
                  onChange={(e) => {
                    const i = Number(e.target.value);
                    setGroup(i);
                    if (i >= 6) setShowLocal(true);
                  }}
                >
                  {cohorts.map(({ id, an }, i) => (
                    <option key={id} value={i}>
                      {populationNames[id]} · {an / 2} people
                    </option>
                  ))}
                </select>
              </label>
              <p className="mt-4 text-xs leading-5 text-slate-600">
                A higher r² means the two sites are more correlated in these samples. The joint count shows chromosomes
                with {allele} here and the alternate allele at the neighboring site. Linkage cannot fill gaps in your
                file or determine which alleles you inherited together.
              </p>
              <div className="mt-4 grid grid-cols-[1fr_auto_auto] items-center gap-x-3 text-xs tabular-nums">
                <span className="pb-2 text-slate-500">Neighbor</span>
                <span className="pb-2 text-right text-slate-500">{allele} + neighbor ALT</span>
                <span className="pb-2 text-right text-slate-500">r²</span>
                {related.map(({ other, both, r2 }) => {
                  const call = results.find((row) => row.marker === other);
                  return (
                    <button
                      key={other.rsid}
                      type="button"
                      className="col-span-full grid cursor-pointer grid-cols-subgrid items-center border-t border-slate-100 py-3 text-left hover:bg-slate-50"
                      onClick={() => {
                        setSearch("");
                        choose(other.rsid);
                      }}
                    >
                      <span className="break-words font-semibold text-brand-700">
                        {other.rsid} →
                        <span className="mt-1 block font-normal text-slate-500">
                          ALT {other.alt} · {call?.genotype ?? callStatus[call?.status ?? "missing"]}
                        </span>
                      </span>
                      <span className="text-right text-slate-600">
                        {reference ? other.counts[group] - both : both}/{cohort.an}
                      </span>
                      <strong className="text-right">{r2 === undefined ? "—" : r2.toFixed(3)}</strong>
                    </button>
                  );
                })}
              </div>
              <p className="mt-3 text-xs leading-5 text-slate-500">
                A dash means one site has no variation in this group. Pooled correlations can differ from those in
                individual study populations.
              </p>
            </article>
          </div>
        </>
      )}
      <details className="surface-panel p-5 text-xs leading-5 text-slate-600">
        <summary className="cursor-pointer font-semibold text-brand-700">Coverage, methods and sources</summary>
        <p className="mt-3">
          This fixed panel covers selected sites in one small region on each autosome. Counts come from phased genotypes
          in 2,504 reference participants. Percentages describe allele copies within this sample. Sampling and group
          size limit comparisons across populations.
        </p>
        <p className="mt-2">
          The file must confirm the build, position, strand and bases. Ensembl provides matching GRCh38 positions for
          170 of the 176 markers. Allele frequencies always use the original GRCh37 cohort.
        </p>
        <a
          href="https://doi.org/10.1038/nature15393"
          rel="noopener noreferrer"
          target="_blank"
          className="mt-2 block text-brand-700 underline"
        >
          1000 Genomes Project Consortium (2015) ↗
        </a>
        <a
          href="https://www.internationalgenome.org/data-portal/data-collection/phase3"
          rel="noopener noreferrer"
          target="_blank"
          className="mt-1 block text-brand-700 underline"
        >
          IGSR Phase 3 data ↗
        </a>
      </details>
    </section>
  );
}
