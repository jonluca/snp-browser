import { useState } from "react";
import { ArrowUpRight, Download } from "lucide-react";
import { usePanelCalls } from "../hooks/usePanelCalls";
import type { UserGenotype } from "../types/snp";
import { analyzeArchaicMarkers, ARCHAIC_IDS, ARCHAIC_LOCI, archaicCsv } from "../utils/archaicAnalysis";
import { downloadCsvFile } from "../utils/csvExport";
import { AadrPanel } from "./AadrPanel";
import { Details } from "./Details";

function regionSummary(shared: number, comparable: number) {
  if (comparable === 0) return "No sites to compare";
  if (comparable === 1) return shared ? "One site with a shared letter" : "One site with different letters";
  if (shared === 0) return `No shared letters across ${comparable} sites`;
  return `${shared} of ${comparable} sites with a shared letter`;
}

const unknownLabels = { missing: "Missing", unresolved: "Unresolved", conflicting: "Conflicting" };

function ArchaicMarkers({ calls }: { calls: UserGenotype[] }) {
  const candidates = usePanelCalls(calls, ARCHAIC_IDS, ARCHAIC_LOCI);
  if (candidates === null)
    return (
      <p role="status" className="text-sm text-slate-600">
        Comparing archaic markers…
      </p>
    );
  const regions = analyzeArchaicMarkers(candidates);
  const comparable = regions.reduce((total, region) => total + region.comparable, 0);
  return (
    <section aria-label="Archaic markers">
      <h3 className="text-xl font-semibold tracking-tight text-slate-950">
        {comparable
          ? `We could compare ${comparable} of ${ARCHAIC_IDS.length} sites in your file`
          : "No sites to compare in your file"}
      </h3>
      <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-600">
        {comparable
          ? "A shared letter at a site studied in Neanderthals or Denisovans cannot establish ancestry or relatedness."
          : "These sites need a position on GRCh37 or GRCh38 and a known strand. Missing data leaves the result unknown."}
      </p>
      <div className="my-4 grid items-start gap-4 lg:grid-cols-2">
        {regions.map((region) => (
          <article key={region.name} className="surface-panel min-w-0 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-lg font-semibold tracking-tight text-slate-950">{region.name}</h4>
              <span className="text-sm text-slate-600">{region.context}</span>
            </div>
            <p className="mt-1 mb-3 text-sm text-slate-700">
              {regionSummary(region.shared, region.comparable)}
              {region.comparable > 0 && region.comparable < region.rows.length && (
                <> · {region.rows.length - region.comparable} unknown</>
              )}
            </p>
            <Details label={`${region.name} markers and study`}>
              <p className="mb-3">
                Chromosome {region.markers[0].chromosome} · {region.description}
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm" aria-label={`${region.name} markers`}>
                  <thead className="border-b border-slate-200 text-slate-600">
                    <tr>
                      <th scope="col" className="pb-2 font-normal">
                        Marker
                      </th>
                      <th scope="col" className="pb-2 font-normal">
                        Study base
                      </th>
                      <th scope="col" className="pb-2 font-normal">
                        File
                      </th>
                      <th scope="col" className="pb-2 text-right font-normal">
                        Result
                      </th>
                    </tr>
                  </thead>
                  {region.rows.map(({ marker, shared, status, genotype, reason }) => (
                    <tbody key={marker.rsid} className="border-b border-slate-100 last:border-none">
                      <tr>
                        <th scope="row" className="py-3 pr-2 font-mono font-normal text-slate-700">
                          {marker.rsid}
                        </th>
                        <td>
                          <span className="rounded bg-brand-50 px-1.5 py-1 font-mono font-semibold text-brand-700">
                            {marker.target}
                          </span>
                        </td>
                        <td className="pr-2 font-mono font-semibold">{genotype ?? "—"}</td>
                        <td
                          className={shared ? "text-right font-semibold text-brand-700" : "text-right text-slate-600"}
                        >
                          {status === "matched" ? (shared ? "Shared" : "Different") : unknownLabels[status]}
                        </td>
                      </tr>
                      {(status === "conflicting" || status === "unresolved") && (
                        <tr>
                          <td colSpan={4} className="pb-2 leading-5 text-amber-800">
                            {reason}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  ))}
                </table>
              </div>
              <a
                className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline"
                href={region.source}
                target="_blank"
                rel="noopener noreferrer"
              >
                {region.citation}
                <ArrowUpRight className="size-3.5" aria-hidden="true" />
              </a>
            </Details>
          </article>
        ))}
      </div>
      <Details label="What does a shared letter mean?">
        <p>
          At least one copy in your file matches the study letter on the forward strand. Nearby sites can travel
          together, and your file may not show which letters occur on the same chromosome copy.
        </p>
        <p className="mt-2">
          These sites alone cannot identify an inherited segment, estimate ancestry percentages or predict altitude
          tolerance.
        </p>
      </Details>
      <button
        type="button"
        className="secondary-button mt-3 inline-flex items-center gap-2"
        onClick={() => downloadCsvFile("archaic-markers.csv", archaicCsv(regions))}
      >
        <Download aria-hidden="true" className="size-4" /> Export markers
      </button>
    </section>
  );
}

export function AncientDNA({ calls }: { calls: UserGenotype[] }) {
  const [samples, setSamples] = useState(false);
  return (
    <section aria-label="Ancient DNA">
      <h2 className="text-2xl font-semibold tracking-tight text-slate-950">Ancient DNA</h2>
      <div
        className="my-5 flex w-fit flex-wrap gap-1 rounded-xl bg-slate-100 p-1"
        role="group"
        aria-label="Comparison type"
      >
        {(["Archaic markers", "Ancient genomes"] as const).map((label, index) => (
          <button
            key={label}
            type="button"
            aria-pressed={samples === Boolean(index)}
            onClick={() => setSamples(Boolean(index))}
            className="cursor-pointer rounded-lg px-3 py-2 text-sm font-medium text-slate-600 aria-pressed:bg-white aria-pressed:text-brand-700 aria-pressed:shadow-xs"
          >
            {label}
          </button>
        ))}
      </div>
      {samples ? <AadrPanel calls={calls} /> : <ArchaicMarkers calls={calls} />}
    </section>
  );
}
