import { ResultRow } from "./ResultRow";
import { Details } from "./Details";
import { CircleDotDashed, Dna, Download } from "lucide-react";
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
  const estimate =
    result.status === "predicted"
      ? result.haplogroup && `Possible group ${result.haplogroup}`
      : STATUS_LABELS[result.status];
  return (
    <ResultRow
      title={paternal ? "Paternal line" : "Maternal line"}
      icon={paternal ? Dna : CircleDotDashed}
      result={estimate || "No estimate"}
    >
      <p className="font-medium text-slate-900">{paternal ? "Y-DNA" : "mtDNA"} haplogroup</p>
      <p>{result.reason}</p>
      <Details label="Markers and sources">
        <p>
          The file covers {result.observedMarkers} of {result.totalMarkers} markers. Coverage alone can’t tell us how
          reliable the estimate is.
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
      </Details>
    </ResultRow>
  );
}

export function HaplogroupSummary({ analysis }: { analysis: HaplogroupAnalysis }) {
  return (
    <section aria-label="Family lines" className="surface-panel min-w-0">
      <div className="px-4 pt-4 pb-3 sm:px-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold tracking-tight text-slate-950">Family lines</h2>
          <button
            type="button"
            className="export-link"
            aria-label="Export haplogroups"
            onClick={() => downloadCsvFile("haplogroups.csv", buildHaplogroupCsv(analysis))}
          >
            <Download className="size-4" aria-hidden="true" />
            Export
          </button>
        </div>
        <p className="mt-1 text-sm leading-6 text-slate-600">These two lines trace a small part of your ancestry.</p>
      </div>
      <div className="divide-y divide-slate-100 border-t border-slate-100">
        {analysis.results.map((result) => (
          <HaplogroupCard key={result.lineage} result={result} panelVersion={analysis.panelVersion} />
        ))}
      </div>
    </section>
  );
}
