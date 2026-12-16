import { useState } from "react";
import {
  ArrowRight,
  ChevronDown,
  Dna,
  Download,
  Ear,
  Eye,
  Flower2,
  Leaf,
  Milk,
  Salad,
  Scissors,
  Sprout,
  Sun,
  Waves,
  Wine,
  type LucideIcon,
} from "lucide-react";
import type { TraitAnalysis, TraitResult } from "../types/traits";
import type { ReferencePackState } from "../types/annotations";
import type { HaplogroupAnalysis } from "../types/haplogroups";
import { buildCsv, downloadCsvFile } from "../utils/csvExport";
import { HaplogroupSummary } from "./HaplogroupSummary";

const STATUS_LABELS = {
  matched: "Marker-based guess",
  missing: "Not in this file",
  unresolved: "Cannot interpret",
  conflicting: "Conflicting calls",
};

const TRAIT_ICONS: Record<string, { icon: LucideIcon; color: string }> = {
  "lactase-persistence": { icon: Milk, color: "bg-blue-50 text-blue-700" },
  "earwax-type": { icon: Ear, color: "bg-violet-50 text-violet-700" },
  "eye-pigmentation": { icon: Eye, color: "bg-cyan-50 text-cyan-700" },
  "ptc-bitterness": { icon: Leaf, color: "bg-emerald-50 text-emerald-700" },
  freckling: { icon: Sun, color: "bg-amber-50 text-amber-700" },
  "alcohol-flushing": { icon: Wine, color: "bg-rose-50 text-rose-700" },
  "floral-scent": { icon: Flower2, color: "bg-fuchsia-50 text-fuchsia-700" },
  "asparagus-odor": { icon: Sprout, color: "bg-lime-50 text-lime-700" },
  "cilantro-soap": { icon: Salad, color: "bg-green-50 text-green-700" },
  "hair-thickness": { icon: Scissors, color: "bg-orange-50 text-orange-700" },
  "hair-shape": { icon: Waves, color: "bg-indigo-50 text-indigo-700" },
};

function TraitCard({ result }: { result: TraitResult }) {
  const prediction = result.status === "matched" ? result.prediction : undefined;
  const { icon: Icon, color } = TRAIT_ICONS[result.id] ?? { icon: Dna, color: "bg-brand-50 text-brand-700" };
  return (
    <article className="surface-panel flex min-w-0 flex-col">
      <div className="flex-1 p-5">
        <div className="flex items-center gap-3">
          <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${color}`}>
            <Icon className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="text-[15px] font-semibold leading-5 tracking-tight text-slate-950">{result.title}</h3>
            <p className="mt-1 text-xs text-slate-500">
              <span className="font-mono">{result.rsid}</span> · {result.gene}
            </p>
          </div>
          {result.genotype && (
            <span className="ml-auto rounded-md bg-slate-100 px-2 py-1 font-mono text-sm font-semibold text-slate-700">
              <span className="sr-only">Forward genotype </span>
              {result.genotype}
            </span>
          )}
        </div>
        <p className="mt-5 text-lg font-semibold leading-6 tracking-tight text-balance text-slate-950">
          {prediction?.label ?? STATUS_LABELS[result.status]}
        </p>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">{prediction?.description ?? result.reason}</p>
      </div>
      <details className="group mx-5 border-t border-slate-200 text-[13px] leading-5 open:pb-5">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 py-3 font-medium text-brand-700 hover:text-brand-600 [&::-webkit-details-marker]:hidden">
          <span>
            Evidence & limitations<span className="sr-only"> for {result.title}</span>
          </span>
          <ChevronDown aria-hidden="true" className="size-4 transition-transform group-open:rotate-180" />
        </summary>
        <p className="mb-2 text-xs text-slate-500">
          {result.category} · {STATUS_LABELS[result.status]}
        </p>
        <p className="font-semibold text-slate-800">{result.evidence.label}</p>
        <p className="mt-2 text-slate-600">{result.evidence.summary}</p>
        <p className="mt-3 text-slate-600">{result.evidence.population}</p>
        <ul className="mt-3 list-disc space-y-2 pl-4 text-slate-500">
          {result.limitations.map((limit) => (
            <li key={limit}>{limit}</li>
          ))}
        </ul>
        <p className="mt-3 text-slate-500">{result.mappingNote}</p>
        <div className="mt-3 space-y-2">
          {result.evidence.citations.map((citation) => (
            <a
              key={citation.url}
              href={citation.url}
              target="_blank"
              rel="noopener noreferrer"
              className="block break-words text-brand-700 underline underline-offset-2"
            >
              {citation.title} ({citation.year}) ↗
            </a>
          ))}
          <a
            href={result.mappingUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="block text-brand-700 underline underline-offset-2"
          >
            Reference allele mapping ↗
          </a>
        </div>
      </details>
    </article>
  );
}

export function DNASuggestions({
  analysis,
  haplogroups,
  packs,
  onReferences,
  onMatches,
  matching = false,
}: {
  analysis: TraitAnalysis;
  haplogroups?: HaplogroupAnalysis;
  packs: ReferencePackState[];
  onReferences: () => void;
  onMatches: () => void;
  matching?: boolean;
}) {
  const [onlyGuesses, setOnlyGuesses] = useState(false);
  const enabled = packs.filter((state) => state.status === "ready" && state.enabled);
  const results = onlyGuesses ? analysis.results.filter((result) => result.status === "matched") : analysis.results;
  const exportSummary = () =>
    downloadCsvFile(
      "dna-suggestions.csv",
      buildCsv(analysis.results, [
        { header: "Trait", value: (result) => result.title },
        { header: "Status", value: (result) => STATUS_LABELS[result.status] },
        { header: "Suggestion", value: (result) => result.prediction?.label },
        { header: "Explanation", value: (result) => result.prediction?.description ?? result.reason },
        { header: "rsID", value: (result) => result.rsid },
        { header: "Forward genotype", value: (result) => result.genotype },
        { header: "Evidence", value: (result) => result.evidence.summary },
        { header: "Population context", value: (result) => result.evidence.population },
        { header: "Limitations", value: (result) => result.limitations.join("; ") },
        { header: "Sources", value: (result) => result.evidence.citations.map((citation) => citation.url).join("; ") },
        { header: "Rule version", value: () => analysis.rulesVersion },
      ]),
    );
  return (
    <section aria-label="What your DNA suggests" className="min-w-0 pt-3">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-semibold tracking-tight text-slate-950">Everyday traits</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            <span className="font-medium text-slate-800">
              {analysis.summary.matched} of {analysis.summary.total} markers interpreted on this device.
            </span>{" "}
            Each estimate uses one marker. Other genes and your environment also shape these traits.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700">
            <input
              type="checkbox"
              className="size-4 cursor-pointer accent-brand-600"
              checked={onlyGuesses}
              onChange={(event) => setOnlyGuesses(event.currentTarget.checked)}
            />
            Estimates only
          </label>
          <button type="button" className="secondary-button inline-flex items-center gap-2" onClick={exportSummary}>
            <Download className="size-4" aria-hidden="true" />
            Export traits
          </button>
        </div>
      </div>
      {results.length ? (
        <div className="grid gap-4 has-[details[open]]:items-start sm:grid-cols-2 lg:grid-cols-3">
          {results.map((result) => (
            <TraitCard key={result.id} result={result} />
          ))}
        </div>
      ) : (
        <div className="surface-panel px-6 py-12 text-center text-sm leading-6 text-slate-600" role="status">
          No trait estimates are available for this file.{" "}
          <button
            type="button"
            className="cursor-pointer font-medium text-brand-700 hover:underline"
            onClick={() => setOnlyGuesses(false)}
          >
            Show all markers
          </button>
        </div>
      )}
      <p className="mt-4 text-xs leading-5 text-slate-500">
        These estimates cannot diagnose a condition or measure disease risk. Rule set {analysis.rulesVersion} · reviewed{" "}
        {analysis.reviewedAt}.
      </p>
      {haplogroups && <HaplogroupSummary analysis={haplogroups} />}
      <div className="surface-panel mt-8 grid gap-5 p-5 sm:p-6 lg:grid-cols-[1fr_auto] lg:items-center">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-slate-950">Research on your variants</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
            {enabled.length
              ? `${enabled.length} additional ${enabled.length === 1 ? "source is" : "sources are"} enabled. `
              : "Add clinical, gene–disease, population, and research datasets. "}
            Compare evidence and coverage across sources and check how each reported disease association relates to your
            call.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="secondary-button" disabled={matching} onClick={onReferences}>
            Manage data sources
          </button>
          <button
            type="button"
            className="primary-button inline-flex items-center gap-2"
            disabled={matching}
            onClick={onMatches}
          >
            {matching ? "Matching references…" : "View reference matches"}
            {!matching && <ArrowRight className="size-4" aria-hidden="true" />}
          </button>
        </div>
      </div>
    </section>
  );
}
