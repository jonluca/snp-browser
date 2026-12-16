import { useMemo, useState } from "react";
import { Details } from "./Details";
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
  const countInGroup = (i: number) => (reference ? cohorts[i].an - site.counts[i] : site.counts[i]);

  return (
    <section className="surface-panel min-w-0 p-4 sm:p-6" aria-label="Population frequencies">
      <h2 className="text-2xl font-semibold tracking-tight text-slate-950">Population frequencies</h2>
      {site && (
        <div className="mt-2 max-w-3xl space-y-1 text-sm leading-6 text-slate-600" role="status">
          <p>
            {active.genotype ? (
              <>
                Your file shows <strong className="text-slate-900">{active.genotype}</strong> at{" "}
                <strong className="text-slate-900">{site.rsid}</strong>.{" "}
              </>
            ) : (
              <>
                <strong className="text-slate-900">{site.rsid}</strong> · {callStatus[active.status]}. Showing public
                data.{" "}
              </>
            )}
            The letter <strong className="text-slate-900">{allele}</strong> appears on{" "}
            <strong className="text-brand-700">{percent(countInGroup(group), cohort.an)}</strong> of sampled chromosomes{" "}
            {group === 0 ? "across all groups" : `in this study group (${cohort.id})`}.
          </p>
          {active.status !== "matched" && active.status !== "missing" && <p>{active.reason}</p>}
          <p>These 1000 Genomes samples cannot establish your ancestry.</p>
        </div>
      )}
      <div className="my-4 grid gap-3 sm:grid-cols-2 sm:items-end">
        <label className="min-w-0 text-sm font-medium text-slate-700">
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
        <label className="min-w-0 text-sm font-medium text-slate-700">
          Marker · {verified.length} of {results.length} matched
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
      </div>
      {!site ? (
        <div className="subtle-panel px-4 py-6 text-center text-sm text-slate-600">
          No panel markers found.{" "}
          <button type="button" className="font-semibold text-brand-700 underline" onClick={() => setSearch("")}>
            Clear search
          </button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {site.alleles.map((base, i) => (
              <button
                type="button"
                key={base}
                className="filter-chip text-sm"
                aria-pressed={allele === base}
                onClick={() => setReference(i === 0)}
              >
                {base} · {i === 0 ? "Reference" : "Alternate"}
              </button>
            ))}
          </div>
          <p className="mt-5 text-sm font-semibold text-slate-800">Frequency of {allele} by study group</p>
          <div className="mt-3 space-y-1">
            {cohorts.map(({ id, an }, i) => {
              if (i >= 6 && !showLocal) return null;
              const count = countInGroup(i);
              return (
                <button
                  key={id}
                  className="w-full cursor-pointer rounded-lg p-2 text-left text-sm text-slate-700 hover:bg-slate-50 aria-pressed:bg-brand-50"
                  type="button"
                  aria-pressed={group === i}
                  onClick={() => setGroup(i)}
                >
                  <span className="flex flex-wrap items-end justify-between gap-x-2 gap-y-1">
                    <span>
                      {populationNames[id]} {id !== "ALL" && <span className="text-slate-500">({id})</span>}
                    </span>
                    <span className="shrink-0 text-right tabular-nums">
                      <span className="text-slate-500">
                        {count.toLocaleString()}/{an.toLocaleString()}
                      </span>{" "}
                      <strong className="inline-block w-18">{percent(count, an)}</strong>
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
            className="my-3 cursor-pointer text-sm font-semibold text-brand-700"
            aria-expanded={showLocal}
            onClick={() => {
              if (showLocal && group >= 6) setGroup(0);
              setShowLocal(!showLocal);
            }}
          >
            {showLocal ? "Hide study populations" : "Show all 26 study populations"}
          </button>

          <Details className="border-t border-slate-200" label={`Compare nearby markers with ${site.rsid}`}>
            <label className="block max-w-md text-sm font-medium text-slate-600">
              Study group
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
            <p className="mt-4 text-sm leading-6 text-slate-600">
              A higher r² means a stronger correlation in this group. Counts show chromosomes with {allele} here and the
              alternate letter (ALT) at the nearby site. Linkage cannot fill gaps in your file or tell which letters you
              inherited together.
            </p>
            <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-2 text-sm tabular-nums">
              <span className="pb-2 text-slate-500">Neighbor</span>
              <span className="pb-2 text-right text-slate-500">{allele} + ALT</span>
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
            <p className="mt-3 text-sm leading-6 text-slate-500">
              A dash means one site has no variation in this group. Pooled correlations can differ from those in
              individual study populations.
            </p>
          </Details>
        </>
      )}
      <Details label="Coverage, positions and sources">
        {site && (
          <p className="mb-2">
            <strong>{site.rsid}</strong> · Chromosome {site.chromosome} · {site.grch37.toLocaleString()} (GRCh37)
            {site.grch38
              ? ` · ${site.grch38.toLocaleString()} (GRCh38)`
              : " · GRCh37 only, the reference base differs on GRCh38"}
          </p>
        )}
        <p>
          This fixed panel covers selected sites in one small region on each autosome. Counts come from phased genotypes
          in 2,504 reference participants in 1000 Genomes Phase 3. Percentages describe allele copies within this
          sample. Sampling and group size limit comparisons across populations.
        </p>
        <p className="mt-2">
          We show letters on the forward strand. We verify the build, position, strand and bases. Ensembl provides
          matching GRCh38 positions for 170 of the 176 markers. Allele frequencies always use the original GRCh37
          cohort.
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
      </Details>
    </section>
  );
}
