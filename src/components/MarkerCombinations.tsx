import { COMBINATIONS_VERSION } from "../data/markerCombinations";
import { usePanelCalls } from "../hooks/usePanelCalls";
import type { UserGenotype } from "../types/snp";
import { downloadCsvFile } from "../utils/csvExport";
import { analyzeCombinations, combinationCsv, COMBINATION_IDS, COMBINATION_LOCI } from "../utils/markerCombinations";

const labels = { missing: "Missing", unresolved: "Unresolved", conflicting: "Conflicting calls" };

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
            See how several markers contribute to a trait. Each row counts copies of the highlighted base on the forward
            strand. Missing and conflicting calls stay separate.
          </p>
        </div>
        <button
          className="secondary-button text-xs"
          type="button"
          onClick={() => downloadCsvFile("marker-combinations.csv", combinationCsv(results))}
        >
          Export checklists
        </button>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {results.map(({ panel, rows, summary, verified }) => (
          <article key={panel.id} className="surface-panel flex min-w-0 flex-col p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="section-label">{panel.gene}</p>
              <span className="tag">
                {verified} of {rows.length} verified
              </span>
            </div>
            <h3 className="mt-4 text-xl font-semibold tracking-tight">{panel.title}</h3>
            <p className="mt-2 text-sm leading-6 text-slate-600">{summary}</p>
            <ul className="my-4 flex-1 divide-y divide-slate-100">
              {rows.map(({ marker, status, genotype, copies, reason }) => (
                <li key={marker.rsid} className="py-3 text-xs leading-5">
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
            <details className="border-t border-slate-100 pt-4 text-xs leading-5">
              <summary className="cursor-pointer font-semibold text-brand-700">Evidence & limitations</summary>
              <p className="mt-3 text-slate-600">{panel.evidence}</p>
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
            </details>
          </article>
        ))}
      </div>
      <p className="mt-4 text-xs leading-5 text-slate-500">
        These checklists do not estimate trait probabilities or assign markers to parental chromosomes. Panel{" "}
        {COMBINATIONS_VERSION}.
      </p>
    </section>
  );
}
