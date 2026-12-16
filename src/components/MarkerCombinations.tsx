import { COMBINATIONS_VERSION } from "../data/markerCombinations";
import { usePanelCalls } from "../hooks/usePanelCalls";
import type { UserGenotype } from "../types/snp";
import { downloadCsvFile } from "../utils/csvExport";
import { analyzeCombinations, combinationCsv, COMBINATION_IDS, COMBINATION_LOCI } from "../utils/markerCombinations";
import { Details } from "./Details";

const labels = { missing: "Missing", unresolved: "Unresolved", conflicting: "Conflicting calls" };
const traits = { bitter: "Bitter taste", lactase: "Lactase in adulthood", eyes: "Eye color" };

export function MarkerCombinations({ calls }: { calls: UserGenotype[] }) {
  const candidates = usePanelCalls(calls, COMBINATION_IDS, COMBINATION_LOCI);
  if (candidates === null)
    return (
      <p role="status" className="text-sm text-slate-600">
        Checking marker combinations…
      </p>
    );
  const results = analyzeCombinations(candidates);

  return (
    <section aria-label="Marker combinations">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-950">Marker combinations</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
            These marker patterns can’t tell you how likely you are to have a trait.
          </p>
        </div>
        <button
          className="secondary-button"
          type="button"
          onClick={() => downloadCsvFile("marker-combinations.csv", combinationCsv(results))}
        >
          Export CSV
        </button>
      </div>
      <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
        {results.map(({ panel, rows, summary, verified }) => (
          <article key={panel.id} className="surface-panel min-w-0 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-lg font-semibold tracking-tight text-slate-950">{traits[panel.id]}</h3>
              <span className="text-sm font-medium tabular-nums text-brand-700">
                {verified} of {rows.length} verified
              </span>
            </div>
            <p className="mt-2 text-sm leading-6 text-slate-700">{summary}</p>
            <Details label="Markers and evidence" className="mt-3 -mb-2 border-t border-slate-100">
              <p className="font-medium text-slate-800">
                {panel.title} · {panel.gene}
              </p>
              <ul className="divide-y divide-slate-100">
                {rows.map(({ marker, status, genotype, copies, reason }) => (
                  <li key={marker.rsid} className="py-3 text-sm leading-5">
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <div>
                        <p className="font-medium text-slate-800">
                          <span className="mr-1.5 rounded bg-brand-50 px-1.5 py-0.5 font-mono font-semibold text-brand-700">
                            {marker.target}
                          </span>
                          {marker.feature}
                        </p>
                        <span className="font-mono text-slate-500">{marker.rsid}</span>
                      </div>
                      {status === "matched" ? (
                        <div className="text-right">
                          <p className="font-mono font-semibold tracking-widest">{genotype}</p>
                          <span className={copies ? "text-brand-700" : "text-slate-500"}>
                            {copies} {copies === 1 ? "copy" : "copies"}
                          </span>
                        </div>
                      ) : (
                        <span className="text-slate-600">{labels[status]}</span>
                      )}
                    </div>
                    {(status === "unresolved" || status === "conflicting") && (
                      <p className="mt-2 text-slate-600">{reason}</p>
                    )}
                  </li>
                ))}
              </ul>
              <p className="border-t border-slate-100 pt-3 text-slate-600">{panel.evidence}</p>
              {panel.sources.map(({ title, url }) => (
                <a
                  key={url}
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 block text-brand-700 underline underline-offset-2"
                >
                  {title} ↗
                </a>
              ))}
            </Details>
          </article>
        ))}
      </div>
      <Details label="How we count markers" className="mt-3 max-w-3xl">
        <p>
          Each verified marker shows how many copies of the highlighted base appear on the forward DNA strand. Missing
          or conflicting entries stay separate. You can still have a trait if a marker is missing from your file. These
          checks can’t tell which parent a marker came from.
        </p>
        <p className="mt-2">Panel version {COMBINATIONS_VERSION}</p>
      </Details>
    </section>
  );
}
