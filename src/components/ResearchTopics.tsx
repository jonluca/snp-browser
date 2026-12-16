import { useMemo, useState } from "react";
import { usePanelCalls } from "../hooks/usePanelCalls";
import type { UserGenotype } from "../types/snp";
import {
  indexTopicCalls,
  researchTopics,
  topicMarkerIds,
  topicResults,
  topicSource,
  type ResearchTopic,
} from "../utils/researchTopics";

const PAGE_SIZE = 10;
type Marker = ResearchTopic["markers"][number];

function publicLink(href: string, label: string) {
  return (
    <a
      className="font-medium text-brand-700 underline underline-offset-2"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
    >
      {label} <span aria-hidden="true">↗</span>
    </a>
  );
}

function MarkerEvidence({ marker, call }: { marker: Marker; call?: UserGenotype | null }) {
  return (
    <details className="group">
      <summary className="flex cursor-pointer items-center gap-3 px-4 py-4 hover:bg-slate-50 sm:px-6 [&::-webkit-details-marker]:hidden">
        <span className="grid min-w-0 flex-1 items-center gap-x-3 gap-y-1 sm:grid-cols-[8rem_minmax(0,1fr)_6rem]">
          <span className="font-mono text-sm font-semibold text-slate-900">{marker.rsid}</span>
          <span className="break-words text-xs text-slate-600">{marker.genes || "Gene unavailable"}</span>
          <span className="text-xs text-slate-500">
            {marker.papers} {marker.papers === 1 ? "paper" : "papers"}
          </span>
        </span>
        <span className={call === undefined ? "tag" : "tag border-brand-100 bg-brand-50 text-brand-700"}>
          {call === undefined ? "ID absent" : "ID in file"}
        </span>
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          className="size-4 shrink-0 stroke-slate-500 group-open:rotate-180"
          fill="none"
          strokeWidth="1.75"
        >
          <path d="m5 7.5 5 5 5-5" />
        </svg>
      </summary>
      <div className="space-y-3 bg-slate-50 px-4 py-4 text-xs leading-5 text-slate-600 sm:px-6">
        {call === null ? (
          <p>Conflicting entries for this rsID. The count includes the ID once and no genotype is shown.</p>
        ) : call ? (
          <p className="[overflow-wrap:anywhere]">
            File entry <strong className="font-mono text-slate-800">{call.genotype || "No call"}</strong>
            {" · "}
            {call.assembly ?? "Build unknown"} · {call.strand ?? "unknown"} strand · As imported, without effect allele
            matching.
          </p>
        ) : null}
        {marker.evidence.map((row, index) => (
          <article key={index} className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-semibold text-slate-900">{row.trait}</h4>
              <span>
                <span className="font-mono">P = {row.p}</span> {row.context}
              </span>
            </div>
            <p className="mt-2">
              {row.author} et al. ({row.date.slice(0, 4)}) · {row.paper}
            </p>
            <p className="mt-1">Initial sample · {row.sample}</p>
            {row.replication !== "NA" && <p>Replication sample · {row.replication}</p>}
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1">
              {publicLink(`https://www.ebi.ac.uk/gwas/studies/${row.study}`, row.study)}
              {publicLink(`https://pubmed.ncbi.nlm.nih.gov/${row.pmid}/`, `PMID ${row.pmid}`)}
            </div>
          </article>
        ))}
      </div>
    </details>
  );
}

function TopicPanel({ topic, byId }: { topic: ResearchTopic; byId: ReturnType<typeof indexTopicCalls> }) {
  const [query, setQuery] = useState("");
  const [inFileOnly, setInFileOnly] = useState(false);
  const [page, setPage] = useState(0);
  const results = useMemo(() => topicResults(topic, byId, query, inFileOnly), [topic, byId, query, inFileOnly]);
  const pages = Math.ceil(results.length / PAGE_SIZE);
  const current = Math.min(page, Math.max(0, pages - 1));
  const start = current * PAGE_SIZE;
  const visible = results.slice(start, start + PAGE_SIZE);
  return (
    <section className="surface-panel mt-4 overflow-hidden" aria-label={topic.name}>
      <div className="p-4 sm:p-6">
        <p className="section-label">
          {topic.associations} associations · {topic.studies} studies · {topic.papers}{" "}
          {topic.papers === 1 ? "paper" : "papers"}
        </p>
        <h3 className="mt-2 text-xl font-semibold tracking-tight text-slate-950">{topic.question}</h3>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
          {topic.context} {publicLink(`https://pubmed.ncbi.nlm.nih.gov/${topic.pmid}/`, "Read the paper")}
        </p>
        <details className="mt-3 max-w-3xl text-xs leading-5 text-slate-600">
          <summary className="cursor-pointer font-semibold text-brand-700">How to read these results</summary>
          <p className="mt-2">
            Each row groups research by variant ID (rsID). File IDs appear first, then those with more publications. One
            paper can contain several studies with overlapping participants. Nearby markers can be inherited together.
            Counts measure coverage, never the strength or direction of a trait.
          </p>
          <p className="mt-2">
            An ID can appear even if the genotype is missing or conflicting. The catalog reports nearby or mapped genes,
            which may have no causal role. Studies may differ in population and methods. A P value describes statistical
            evidence in a study and cannot predict your outcome.
          </p>
        </details>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <input
            className="field-control min-w-0 sm:max-w-sm"
            aria-label="Search topic evidence"
            placeholder="Search rsID, gene, study or paper"
            type="search"
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(0);
            }}
          />
          <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={inFileOnly}
              className="size-4 accent-brand-700"
              onChange={(event) => {
                setInFileOnly(event.target.checked);
                setPage(0);
              }}
            />
            Only IDs in my file
          </label>
          <span role="status" className="ml-auto text-xs tabular-nums text-slate-500">
            {visible.length > 0 && `${start + 1}–${start + visible.length} of `}
            {results.length} {results.length === 1 ? "marker" : "markers"}
          </span>
        </div>
      </div>
      <div className="divide-y divide-slate-100 border-t border-slate-200">
        {visible.map((marker) => (
          <MarkerEvidence key={marker.rsid} marker={marker} call={byId.get(marker.rsid)} />
        ))}
        {!visible.length && (
          <div className="px-5 py-8 text-center text-sm text-slate-600">
            <p>
              {inFileOnly && !query.trim()
                ? "No IDs in your file overlap this topic."
                : "No markers match these filters."}
            </p>
            <button
              type="button"
              className="secondary-button mt-3"
              onClick={() => {
                setQuery("");
                setInFileOnly(false);
                setPage(0);
              }}
            >
              Show all markers
            </button>
          </div>
        )}
      </div>
      {pages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 p-4 sm:px-6">
          <button
            type="button"
            className="secondary-button"
            disabled={current === 0}
            onClick={() => setPage(current - 1)}
          >
            Previous
          </button>
          <span className="text-xs tabular-nums text-slate-600">
            Page {current + 1} of {pages}
          </span>
          <button
            type="button"
            className="secondary-button"
            disabled={current + 1 >= pages}
            onClick={() => setPage(current + 1)}
          >
            Next
          </button>
        </div>
      )}
    </section>
  );
}

export function ResearchTopics({ calls }: { calls: UserGenotype[] }) {
  const [topic, setTopic] = useState(researchTopics[0]);
  const subset = usePanelCalls(calls, topicMarkerIds);
  const byId = useMemo(() => subset && indexTopicCalls(subset), [subset]);
  return (
    <section aria-label="Research topics" className="min-w-0">
      <h2 className="text-2xl font-semibold tracking-tight text-slate-950">Research topics</h2>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
        Explore markers from genome-wide association studies. An ID in your file means researchers studied that
        location. We compare identifiers only, so these results cannot tell you whether you carry a reported effect
        allele.
      </p>
      {!byId ? (
        <p role="status" className="mt-4 text-sm text-slate-600">
          Checking marker coverage…
        </p>
      ) : (
        <>
          <div className="mt-5 grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
            {researchTopics.map((item) => {
              const count = item.markers.filter((marker) => byId.has(marker.rsid)).length;
              return (
                <button
                  key={item.id}
                  type="button"
                  className="surface-panel cursor-pointer p-3 text-left hover:border-brand-500 aria-pressed:border-brand-600 aria-pressed:bg-brand-50 sm:p-4"
                  aria-pressed={topic === item}
                  onClick={() => setTopic(item)}
                >
                  <span className="block text-sm font-semibold text-slate-900">{item.name}</span>
                  <span className="mt-2 block text-xs tabular-nums text-slate-600">
                    <strong className="text-lg text-brand-700">{count}</strong> of {item.markers.length} IDs in file
                  </span>
                </button>
              );
            })}
          </div>
          <TopicPanel key={topic.id} topic={topic} byId={byId} />
        </>
      )}
      <p className="mt-4 text-xs leading-5 text-slate-500">
        Selected associations from the {publicLink(topicSource.homepage, "NHGRI-EBI GWAS Catalog")} ·{" "}
        {topicSource.sourceRelease} · {publicLink(topicSource.licenseUrl, topicSource.license)}. The panel is included
        with the app and works independently of the optional full catalog.
      </p>
    </section>
  );
}
