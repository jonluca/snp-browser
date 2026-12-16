import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import type { MatchedSNP, UserGenotype } from "../types/snp";
import { useSuspenseQuery } from "@tanstack/react-query";
import { decodeGnomadPanel, type GnomadPanel } from "../data/gnomadPanel";
import panelUrl from "../data/gnomadPanel.json?url";
import { usePanelCalls } from "../hooks/usePanelCalls";
import { downloadCsvFile } from "../utils/csvExport";
import {
  FREQUENCY_BANDS,
  downloadedFrequencies,
  frequencyBand,
  panelKeys,
  rankPanel,
  rarityCsv,
  type RarityRow,
} from "../utils/rarity";

// This URL is part of the integrity-checked offline app. Only the public
// panel enters the query cache, independently of the file being analyzed.
async function loadGnomadPanel() {
  const response = await fetch(panelUrl, { credentials: "omit" });
  if (!response.ok) throw new Error("The included gnomAD panel is unavailable.");
  const data: GnomadPanel = await response.json();
  const records = await decodeGnomadPanel(data);
  return { records, release: data.release, coverage: data.coverage, ...panelKeys(records) };
}

const PAGE_SIZE = 20;
const percent = new Intl.NumberFormat("en-US", { style: "percent", maximumSignificantDigits: 5 });

function FrequencyResults({ rows, release }: { rows: RarityRow[]; release: string }) {
  const [band, setBand] = useState<number>();
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const counts = useMemo(() => {
    const totals = FREQUENCY_BANDS.map(() => 0);
    for (const row of rows) totals[frequencyBand(row.frequency)]++;
    return totals;
  }, [rows]);
  const term = query.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      rows.filter(
        (row) =>
          (band === undefined || band === frequencyBand(row.frequency)) &&
          (!term || row.rsid.includes(term) || `${row.chromosome}:${row.position}`.toLowerCase().includes(term)),
      ),
    [rows, band, term],
  );
  const last = Math.max(0, Math.ceil(filtered.length / PAGE_SIZE) - 1);
  const first = Math.min(page, last) * PAGE_SIZE;

  if (!rows.length) {
    return (
      <div className="subtle-panel px-5 py-8 text-center">
        <h3 className="font-semibold text-slate-900">No confirmed alternate alleles to rank</h3>
        <p className="mx-auto mt-2 max-w-2xl text-sm leading-6 text-slate-600">
          This panel covers selected sites. Check whether your file includes the genome build, position and strand. We
          skip conflicting entries, reference-only calls and missing counts. An unlisted allele has no frequency
          estimate here.
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900">Alternate alleles by frequency</h3>
        <button
          type="button"
          className="filter-chip"
          aria-pressed={band === undefined}
          onClick={() => {
            setBand(undefined);
            setPage(0);
          }}
        >
          All frequencies · {rows.length.toLocaleString()}
        </button>
      </div>
      <div
        className="grid grid-cols-2 gap-2 sm:grid-cols-4"
        role="group"
        aria-label="Filter by sample allele frequency"
      >
        {FREQUENCY_BANDS.map(({ label }, index) => (
          <button
            key={label}
            type="button"
            className="cursor-pointer rounded-lg border border-slate-200 p-3 text-left hover:bg-slate-50 aria-pressed:border-brand-600 aria-pressed:bg-brand-50"
            aria-pressed={band === index}
            onClick={() => {
              setBand(band === index ? undefined : index);
              setPage(0);
            }}
          >
            <span className="block text-xs text-slate-600">{label}</span>
            <span className="mt-1 block text-xl font-semibold tabular-nums text-slate-900">
              {counts[index].toLocaleString()}
            </span>
            <span aria-hidden="true" className="mt-2 block h-1.5 overflow-hidden rounded-full bg-slate-100">
              <span
                className="block h-full rounded-full bg-brand-500"
                style={{ width: `${(100 * counts[index]) / rows.length}%` }}
              />
            </span>
          </button>
        ))}
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <input
          type="search"
          className="field-control sm:max-w-xs"
          aria-label="Find ranked alleles by rsID or chromosome and position"
          placeholder="Search rsID or chromosome:position"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setPage(0);
          }}
        />
        <button
          type="button"
          className="secondary-button inline-flex items-center gap-2"
          disabled={!filtered.length}
          onClick={() => downloadCsvFile("allele-frequencies.csv", rarityCsv(filtered, release))}
        >
          <Download className="size-4" aria-hidden="true" /> Export filtered CSV
        </button>
      </div>
      <p className="mt-4 mb-2 text-xs text-slate-500" role="status">
        {filtered.length
          ? `${(first + 1).toLocaleString()}–${Math.min(first + PAGE_SIZE, filtered.length).toLocaleString()} of ${filtered.length.toLocaleString()} · Lowest frequency first`
          : "No alleles match these filters."}
      </p>
      <ol start={first + 1} className="divide-y divide-slate-100 border-y border-slate-200">
        {filtered.slice(first, first + PAGE_SIZE).map((row) => (
          <li
            key={`${row.assembly}:${row.chromosome}:${row.position}:${row.ref}:${row.alt}`}
            className="grid min-w-0 gap-3 py-4 text-sm sm:grid-cols-3 sm:items-center"
          >
            <div className="min-w-0">
              <p className="break-all font-mono font-semibold text-slate-900">{row.rsid || "No rsID"}</p>
              <p className="mt-1 text-xs text-slate-500">
                {row.assembly} · {row.chromosome}:{row.position}
              </p>
            </div>
            <div className="min-w-0 break-all">
              <p className="font-mono text-slate-600">
                {row.ref} → <strong className="text-brand-700">{row.alt}</strong>
              </p>
              <p className="mt-1 text-xs text-slate-500">
                File call {row.genotype} · {row.strand} strand
              </p>
            </div>
            <div className="min-w-0 tabular-nums sm:text-right">
              <strong className="text-base font-semibold text-brand-700">
                {row.frequency < 1 && row.frequency > 0.99999 ? ">99.999%" : percent.format(row.frequency)}
              </strong>
              <p className="mt-1 text-xs text-slate-500">
                {row.ac.toLocaleString()} of {row.an.toLocaleString()} alleles
              </p>
              {row.frequency < 0.05 && (
                <p className="mt-1 text-xs text-slate-500">
                  About 1 in {Math.round(row.an / row.ac).toLocaleString()} sampled alleles
                </p>
              )}
            </div>
          </li>
        ))}
      </ol>
      {last > 0 && (
        <div className="mt-4 flex items-center justify-between gap-2">
          <button
            type="button"
            className="secondary-button"
            disabled={first === 0}
            onClick={() => setPage(first / PAGE_SIZE - 1)}
          >
            Previous
          </button>
          <span className="text-xs text-slate-500">
            {first / PAGE_SIZE + 1} / {last + 1}
          </span>
          <button
            type="button"
            className="secondary-button"
            disabled={first === last * PAGE_SIZE}
            onClick={() => setPage(first / PAGE_SIZE + 1)}
          >
            Next
          </button>
        </div>
      )}
    </>
  );
}

export function RarityExplorer({ calls, matches }: { calls: UserGenotype[]; matches: MatchedSNP[] }) {
  const { data } = useSuspenseQuery({ queryKey: ["gnomad-panel", panelUrl], queryFn: loadGnomadPanel });
  const candidates = usePanelCalls(calls, data.ids, data.loci);
  const downloaded = useMemo(() => downloadedFrequencies(matches), [matches]);
  const panel = useMemo(
    () => candidates && rankPanel(data.records, candidates, downloaded.blocked),
    [candidates, downloaded, data.records],
  );
  const [sample, setSample] = useState<"panel" | "downloaded">();
  const useDownloaded = !!downloaded.rows.length && (sample === "downloaded" || (!sample && panel?.length === 0));
  const rows = useDownloaded ? downloaded.rows : panel;
  const release = useDownloaded ? downloaded.release! : data.release;
  return (
    <section aria-label="Rarity explorer" className="surface-panel min-w-0 p-4 sm:p-6">
      <h2 className="text-xl font-semibold tracking-tight text-slate-950">How common are these alleles?</h2>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
        See how often each alternate allele in your file appears in the selected gnomAD sample. Frequencies count copies
        of an allele. They vary across populations and cannot establish health effects.
      </p>
      {downloaded.rows.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Choose gnomAD sample">
          <button
            className="filter-chip"
            type="button"
            aria-pressed={!useDownloaded}
            onClick={() => setSample("panel")}
          >
            Included panel
          </button>
          <button
            className="filter-chip"
            type="button"
            aria-pressed={useDownloaded}
            onClick={() => setSample("downloaded")}
          >
            Downloaded pack
          </button>
        </div>
      )}
      <div className="mt-3 mb-5 text-xs leading-5 text-slate-500">
        <p>
          <strong className="font-semibold text-slate-700">
            {/^gnomad\b/i.test(release) ? release : `gnomAD · ${release}`}
          </strong>
        </p>
        <p>
          {useDownloaded
            ? "Confirmed matches in your enabled gnomAD pack. See Data sources for the pack’s exact coverage."
            : data.coverage}
        </p>
        {!useDownloaded && candidates && (
          <p className="mt-1">
            The panel overlaps {candidates.length.toLocaleString()} of {calls.length.toLocaleString()} file entries by
            ID or position. Only confirmed alternate alleles appear below.
          </p>
        )}
        <details className="mt-2">
          <summary className="cursor-pointer font-medium text-brand-700">How the ranking works</summary>
          <p className="mt-1 max-w-3xl">
            The arrow shows the reference and alternate alleles on the forward strand. We check the build, position,
            strand and called bases, counting each distinct alternate allele once, even with two copies. We rank only
            passing records with positive alternate and total allele counts. Small samples give less precise estimates.
            Missing data and reference-only calls stay out of the ranking.
          </p>
        </details>
      </div>
      {rows ? (
        <FrequencyResults key={useDownloaded ? "downloaded" : "panel"} rows={rows} release={release} />
      ) : (
        <p className="py-6 text-sm text-slate-500" role="status">
          Checking calls against the frequency panel…
        </p>
      )}
    </section>
  );
}
