import { ChevronDown, CircleDotDashed, Dna, Download } from "lucide-react";
import { HAPLOGROUP_SOURCES } from "../data/haplogroupMarkers";
import type { HaplogroupAnalysis, HaplogroupResult } from "../types/haplogroups";
import { downloadCsvFile } from "../utils/csvExport";
import { buildHaplogroupCsv, HAPLOGROUP_LIMITATIONS } from "../utils/haplogroupExport";

const STATUS_LABELS = {
  insufficient: "Not enough markers",
  conflicting: "Conflicting markers",
  unavailable: "Unavailable",
};

function HaplogroupCard({ result, panelVersion }: { result: HaplogroupResult; panelVersion: string }) {
  const paternal = result.lineage === "Y";
  const title = paternal ? "Y-DNA haplogroup" : "mtDNA haplogroup";

  return (
    <article className="surface-panel flex min-w-0 flex-col">
      <div className="flex-1 p-5">
        <div className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
            {paternal ? (
              <Dna className="size-5" aria-hidden="true" />
            ) : (
              <CircleDotDashed className="size-5" aria-hidden="true" />
            )}
          </span>
          <div>
            <h3 className="text-[15px] font-semibold leading-5 tracking-tight text-slate-950">{title}</h3>
            <p className="mt-1 text-xs text-slate-500">Direct {paternal ? "paternal" : "maternal"} line</p>
          </div>
        </div>
        <p className="mt-5 text-lg font-semibold leading-6 tracking-tight text-slate-950">
          {result.status === "predicted" ? (result.haplogroup ?? "No estimate") : STATUS_LABELS[result.status]}
        </p>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">{result.reason}</p>
      </div>
      <details className="group mx-5 border-t border-slate-200 text-[13px] leading-5 open:pb-5">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 py-3 font-medium text-brand-700 hover:text-brand-600 [&::-webkit-details-marker]:hidden">
          <span>
            Evidence & limitations<span className="sr-only"> for {title}</span>
          </span>
          <ChevronDown aria-hidden="true" className="size-4 transition-transform group-open:rotate-180" />
        </summary>
        <p className="text-slate-600">
          This file has interpretable calls for{" "}
          <span className="font-medium text-slate-800">
            {result.observedMarkers} of {result.totalMarkers} panel markers
          </span>
          . This count measures coverage. It does not indicate confidence in a result.
        </p>
        {result.supportingMarkers.length ? (
          <div className="mt-3">
            <p className="font-semibold text-slate-800">Supporting markers</p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {result.supportingMarkers.map(({ marker, genotype }) => (
                <li
                  key={marker}
                  className="rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-slate-700"
                >
                  {marker}: {genotype}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="mt-3 text-slate-500">No supporting markers for a haplogroup estimate.</p>
        )}
        {result.issues.length > 0 && (
          <div className="mt-3">
            <p className="font-semibold text-slate-800">Issues in this file</p>
            <ul className="mt-2 list-disc space-y-2 pl-4 text-slate-600">
              {result.issues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          </div>
        )}
        <ul className="mt-3 list-disc space-y-2 pl-4 text-slate-500">
          {HAPLOGROUP_LIMITATIONS.map((limitation) => (
            <li key={limitation}>{limitation}</li>
          ))}
        </ul>
        <p className="mt-3 text-slate-500">Panel version {panelVersion}</p>
        <div className="mt-3 space-y-2">
          {HAPLOGROUP_SOURCES.map((source) => (
            <a
              key={source.url}
              href={source.url}
              target="_blank"
              rel="noopener noreferrer"
              className="block break-words text-brand-700 underline underline-offset-2"
            >
              {source.title} ↗
            </a>
          ))}
        </div>
      </details>
    </article>
  );
}

export function HaplogroupSummary({ analysis }: { analysis: HaplogroupAnalysis }) {
  return (
    <section aria-label="Your haplogroups" className="mt-8 min-w-0">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-semibold tracking-tight text-slate-950">Haplogroups</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            A small set of markers can help estimate two direct family lines. These cover only part of your ancestry.
            DNA chip files may have too few markers for an estimate.
          </p>
        </div>
        <button
          type="button"
          className="secondary-button inline-flex items-center gap-2"
          onClick={() => downloadCsvFile("haplogroups.csv", buildHaplogroupCsv(analysis))}
        >
          <Download className="size-4" aria-hidden="true" />
          Export haplogroups
        </button>
      </div>
      <div className="grid gap-4 has-[details[open]]:items-start sm:grid-cols-2">
        {analysis.results.map((result) => (
          <HaplogroupCard key={result.lineage} result={result} panelVersion={analysis.panelVersion} />
        ))}
      </div>
    </section>
  );
}
