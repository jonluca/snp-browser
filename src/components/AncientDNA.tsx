import { useState } from "react";
import { ArrowUpRight, Download } from "lucide-react";
import { usePanelCalls } from "../hooks/usePanelCalls";
import type { UserGenotype } from "../types/snp";
import { analyzeArchaicMarkers, ARCHAIC_IDS, ARCHAIC_LOCI, archaicCsv } from "../utils/archaicAnalysis";
import { downloadCsvFile } from "../utils/csvExport";
import { AadrPanel } from "./AadrPanel";

function regionSummary(shared: number, comparable: number) {
  if (comparable === 0) return "No comparable calls";
  if (comparable === 1) return shared ? "One shared base" : "One different site";
  return `Shared at ${shared} of ${comparable} comparable sites`;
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
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold tracking-tight text-slate-950">
            {comparable} of {ARCHAIC_IDS.length} sites comparable
          </h3>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-600">
            These regions show evidence of ancient interbreeding in population studies. Each comparison checks whether
            this file contains the highlighted base. Nearby sites can travel together, and the file may not show whether
            those bases sit on the same chromosome copy.
          </p>
        </div>
        <button
          type="button"
          className="secondary-button inline-flex items-center gap-2 text-xs"
          onClick={() => downloadCsvFile("archaic-markers.csv", archaicCsv(regions))}
        >
          <Download aria-hidden="true" className="size-4" /> Export markers
        </button>
      </div>
      {!comparable && (
        <p className="subtle-panel mb-4 p-4 text-sm leading-6 text-slate-700">
          Check whether these markers appear in the file with GRCh37 or GRCh38 coordinates and a declared strand. An
          unreported site tells us nothing about the bases you carry.
        </p>
      )}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {regions.map((region) => (
          <article key={region.name} className="surface-panel min-w-0 p-4 sm:p-5">
            <p className="section-label">
              {region.context} · Chr {region.markers[0].chromosome}
            </p>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xl font-semibold tracking-tight text-slate-950">{region.name}</h4>
              <span className="text-xs font-medium text-slate-600">
                {regionSummary(region.shared, region.comparable)}
              </span>
            </div>
            <p className="my-3 text-sm leading-6 text-slate-600">{region.description}</p>
            <table className="w-full text-left text-xs" aria-label={`${region.name} markers`}>
              <thead className="border-b border-slate-200 text-[11px] text-slate-500">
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
                    <th scope="row" className="py-3 font-mono text-[11px] font-normal text-slate-700 sm:text-xs">
                      {marker.rsid}
                    </th>
                    <td>
                      <span className="rounded bg-brand-50 px-1.5 py-1 font-mono font-semibold text-brand-700">
                        {marker.target}
                      </span>
                    </td>
                    <td className="font-mono font-semibold">{genotype ?? "—"}</td>
                    <td className={shared ? "text-right font-semibold text-brand-700" : "text-right text-slate-600"}>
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
            <a
              className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline"
              href={region.source}
              target="_blank"
              rel="noopener noreferrer"
            >
              {region.citation}
              <ArrowUpRight className="size-3.5" aria-hidden="true" />
            </a>
          </article>
        ))}
      </div>
      <p className="mt-4 text-xs leading-5 text-slate-500">
        All letters use the reference forward strand. “Shared” means at least one copy agrees. These markers cannot
        identify a complete inherited segment or indicate how well someone tolerates altitude.
      </p>
    </section>
  );
}

export function AncientDNA({ calls }: { calls: UserGenotype[] }) {
  const [samples, setSamples] = useState(false);
  return (
    <section aria-label="Ancient DNA">
      <h2 className="text-2xl font-semibold tracking-tight text-slate-950">Ancient DNA</h2>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
        Compare this file with sites studied in Neanderthals and Denisovans or explore published ancient genomes.
        Sharing a base cannot establish descent, personal ancestry percentages or a family relationship.
      </p>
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
