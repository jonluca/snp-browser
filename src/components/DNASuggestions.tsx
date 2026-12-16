import {
  ArrowRight,
  BookOpenCheck,
  Landmark,
  Microscope,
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
import type { ResultView } from "../data/analysisViews";
import { ResultRow } from "./ResultRow";
import { Details } from "./Details";
import { HaplogroupSummary } from "./HaplogroupSummary";

const STATUS_LABELS = {
  matched: "Marker-based guess",
  missing: "Not in this file",
  unresolved: "Cannot interpret",
  conflicting: "Conflicting calls",
};

const TRAITS: Record<string, { icon: LucideIcon; color: string; name: string }> = {
  "lactase-persistence": { name: "Lactose digestion", icon: Milk, color: "bg-blue-50 text-blue-700" },
  "earwax-type": { name: "Earwax", icon: Ear, color: "bg-violet-50 text-violet-700" },
  "eye-pigmentation": { name: "Eye color", icon: Eye, color: "bg-cyan-50 text-cyan-700" },
  "ptc-bitterness": { name: "Bitter taste (PTC)", icon: Leaf, color: "bg-emerald-50 text-emerald-700" },
  freckling: { name: "Freckles", icon: Sun, color: "bg-amber-50 text-amber-700" },
  "alcohol-flushing": { name: "Flushing after alcohol", icon: Wine, color: "bg-rose-50 text-rose-700" },
  "floral-scent": { name: "Floral scents", icon: Flower2, color: "bg-fuchsia-50 text-fuchsia-700" },
  "asparagus-odor": { name: "Odor after asparagus", icon: Sprout, color: "bg-lime-50 text-lime-700" },
  "cilantro-soap": { name: "Cilantro taste", icon: Salad, color: "bg-green-50 text-green-700" },
  "hair-thickness": { name: "Hair thickness", icon: Scissors, color: "bg-orange-50 text-orange-700" },
  "hair-shape": { name: "Hair shape", icon: Waves, color: "bg-indigo-50 text-indigo-700" },
};

function TraitRow({ result }: { result: TraitResult }) {
  const prediction = result.status === "matched" ? result.prediction : undefined;
  const trait = TRAITS[result.id];
  return (
    <ResultRow
      title={trait?.name ?? result.title}
      icon={trait?.icon ?? Dna}
      color={trait?.color}
      result={prediction?.summary ?? STATUS_LABELS[result.status]}
    >
      <p>{prediction?.description ?? result.reason}</p>
      <div className="my-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
        <span className="font-medium text-slate-800">{result.gene}</span>
        <span className="font-mono">{result.rsid}</span>
        {result.genotype && (
          <span>
            Forward genotype <strong className="font-mono text-slate-800">{result.genotype}</strong>
          </span>
        )}
      </div>
      <Details label="Evidence and limitations">
        <p className="mb-2 text-slate-500">
          {result.category} · {result.title}
          {prediction && ` · ${prediction.label}`}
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
      </Details>
    </ResultRow>
  );
}

export function DNASuggestions({
  analysis,
  haplogroups,
  packs,
  onReferences,
  onSelect,
  matching = false,
}: {
  analysis: TraitAnalysis;
  haplogroups?: HaplogroupAnalysis;
  packs: ReferencePackState[];
  onReferences: () => void;
  onSelect: (view: ResultView) => void;
  matching?: boolean;
}) {
  const enabled = packs.filter((state) => state.status === "ready" && state.enabled);
  const estimates = analysis.results.filter((result) => result.status === "matched");
  const unavailable = analysis.results.filter((result) => result.status !== "matched");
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
    <section
      aria-label="DNA overview"
      className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(20rem,1fr)] lg:gap-6"
    >
      <div className="surface-panel min-w-0">
        <div className="px-4 pt-4 pb-3 sm:px-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xl font-semibold tracking-tight text-slate-950">Everyday traits</h2>
            <button type="button" className="export-link" aria-label="Export traits" onClick={exportSummary}>
              <Download className="size-4" aria-hidden="true" />
              Export
            </button>
          </div>
          {estimates.length ? (
            <p className="mt-1 text-sm leading-6 text-slate-600">
              Each estimate uses one DNA marker. Other genes and your environment matter too.
            </p>
          ) : (
            <p role="status" className="mt-1 text-sm leading-6 text-slate-600">
              This file doesn’t have enough usable data for a trait estimate.
            </p>
          )}
        </div>
        <div className="divide-y divide-slate-100 border-t border-slate-100">
          {estimates.map((result) => (
            <TraitRow key={result.id} result={result} />
          ))}
          {unavailable.length > 0 && (
            <Details className="px-4 py-1 sm:px-5" label={`Traits without estimates (${unavailable.length})`}>
              <div className="divide-y divide-slate-100">
                {unavailable.map((result) => (
                  <TraitRow key={result.id} result={result} />
                ))}
              </div>
            </Details>
          )}
        </div>
        <div className="border-t border-slate-100 px-4 py-3 text-[13px] leading-5 text-slate-500 sm:px-5">
          <p>These estimates can’t diagnose a condition or measure disease risk.</p>
          <Details label="How estimates work">
            <p>
              We could read {estimates.length} of {analysis.summary.total} trait markers in this file. Each result
              describes a link seen in studies. How well it applies to one person can vary.
            </p>
            <p className="mt-2">
              Rule set {analysis.rulesVersion} · Reviewed {analysis.reviewedAt}
            </p>
          </Details>
        </div>
      </div>
      <div className="grid min-w-0 gap-5">
        {haplogroups && <HaplogroupSummary analysis={haplogroups} />}
        <section className="surface-panel min-w-0 p-4 sm:p-5">
          <h2 className="mb-2 text-lg font-semibold tracking-tight text-slate-950">Explore more</h2>
          {(
            [
              ["topics", Microscope, "Coffee, sleep and mosquito bites"],
              ["ancient", Landmark, "Ancient DNA"],
              ["matches", BookOpenCheck, matching ? "Matching references…" : "Reference matches"],
            ] as const
          ).map(([view, Icon, title]) => (
            <button
              key={view}
              type="button"
              disabled={matching}
              onClick={() => onSelect(view)}
              className="group flex min-h-12 w-full cursor-pointer items-center gap-3 py-2 text-left text-sm font-medium text-slate-800 hover:text-brand-700 disabled:cursor-wait disabled:opacity-60"
            >
              <Icon aria-hidden="true" className="size-[18px] shrink-0 text-brand-600" />
              {title}
              <ArrowRight
                className="ml-auto size-4 shrink-0 text-slate-400 group-hover:text-brand-600"
                aria-hidden="true"
              />
            </button>
          ))}
          <div className="mt-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              disabled={matching}
              className="cursor-pointer text-sm font-medium text-brand-700 hover:underline disabled:cursor-wait"
              onClick={onReferences}
            >
              {enabled.length ? `Manage data sources (${enabled.length} enabled)` : "Add data sources"}
            </button>
          </div>
        </section>
      </div>
    </section>
  );
}
