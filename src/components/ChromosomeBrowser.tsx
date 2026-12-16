import { useEffect, useMemo, useRef, useState } from "react";
import type { MatchedSNP, UserGenotype } from "../types/snp";
import { ANNOTATION_SOURCE_NAMES } from "../utils/annotationPresentation";
import { getMatchInterpretation } from "../utils/findingInterpretation";
import { variantLabel } from "../utils/matchIdentity";
import { plainWikiText } from "../utils/variantPresentation";
import { Details } from "./Details";
import {
  buildChromosomeIndex,
  moveRegion,
  priorityLevel,
  regionRows,
  summarizeRegion,
  type ChromosomeIndex,
  type ChromosomeTrack,
  type Interval,
  type MapBuild,
  type MapFilter,
} from "../utils/chromosomeMap";

interface Props {
  calls: UserGenotype[];
  matches: MatchedSNP[];
  onMatch: (match: MatchedSNP) => void;
}
type MapProps = Omit<Props, "matches"> & { index: ChromosomeIndex };

const colors = ["bg-slate-100", "bg-slate-400", "bg-brand-500", "bg-sky-500", "bg-amber-500"];
const legend = ["No entries", "File only", "Background", "Research", "Professional review"];
const filters = {
  all: "All entries",
  matched: "With matches",
  review: "Professional review",
  research: "Research",
  context: "Background",
};
const pageSize = 8;
const entries = (count: number) => count.toLocaleString() + (count === 1 ? " entry" : " entries");

function TrackButton({ track, selected, choose }: { track: ChromosomeTrack; selected: boolean; choose: () => void }) {
  const name = track.name === "Unplaced" ? track.name : "Chromosome " + track.name;
  const count = track.indices.length.toLocaleString();
  const label = [name, entries(track.indices.length), track.matched.toLocaleString() + " with matches"].join(", ");
  return (
    <button
      type="button"
      onClick={choose}
      disabled={!track.indices.length}
      aria-pressed={selected}
      title={label}
      aria-label={label}
      className="flex w-full cursor-pointer items-center gap-1 rounded-md px-1 py-1.5 sm:gap-2 sm:px-2 text-xs hover:bg-slate-50 disabled:cursor-default disabled:text-slate-400 aria-pressed:bg-brand-50 aria-pressed:text-brand-700 aria-pressed:ring-1 aria-pressed:ring-brand-500"
    >
      <span className="min-w-5 text-left font-semibold">{track.name}</span>
      <span aria-hidden="true" className="flex h-3 flex-1 overflow-hidden rounded-full bg-slate-100">
        {track.bins.map((bin) => (
          <span key={bin.start} className={"flex-1 " + colors[bin.level]} />
        ))}
      </span>
      <span className="min-w-6 text-right tabular-nums sm:min-w-12">{count}</span>
    </button>
  );
}

function RegionForm({
  region,
  length,
  change,
}: {
  region: Interval;
  length: number;
  change: (region: Interval) => void;
}) {
  const [error, setError] = useState("");
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const start = Number(data.get("start"));
        const end = Number(data.get("end"));
        if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || start > end || end > length) {
          setError("Enter a range in order, between 1 and " + length.toLocaleString() + ".");
          return;
        }
        setError("");
        change({ start, end });
      }}
    >
      <div className="flex items-end gap-2">
        {(["start", "end"] as const).map((bound) => (
          <label key={bound} className="min-w-0 flex-1 text-xs font-medium text-slate-600">
            {bound === "start" ? "Start (bp)" : "End (bp)"}
            <input
              type="text"
              name={bound}
              required
              inputMode="numeric"
              pattern="[0-9]+"
              defaultValue={region[bound]}
              className="field-control mt-1 px-2 py-2 font-mono text-xs sm:text-sm"
            />
          </label>
        ))}
        <button type="submit" className="primary-button px-3 py-2">
          Go
        </button>
      </div>
      {error && (
        <p className="mt-2 text-xs text-amber-900" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

function RegionView({
  index,
  track,
  region,
  change,
}: Pick<MapProps, "index"> & { track: ChromosomeTrack; region: Interval; change: (region: Interval) => void }) {
  const bins = useMemo(() => summarizeRegion(index, track, region, 10), [index, track, region]);
  const peak = Math.max(0, ...bins.map((bin) => bin.count));
  const entire = region.start === 1 && region.end === track.length;
  const [hover, setHover] = useState<number>();
  const bin = hover !== undefined ? bins[hover] : undefined;
  return (
    <>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <p className="font-mono text-xs font-medium text-slate-700">
          {region.start.toLocaleString()}–{region.end.toLocaleString()} bp
        </p>
        {!entire && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Previous region"
              className="icon-button"
              disabled={region.start === 1}
              onClick={() => change(moveRegion(region, track.length, "left"))}
            >
              ←
            </button>
            <button
              type="button"
              className="secondary-button px-2 py-1.5 text-xs"
              onClick={() => change(moveRegion(region, track.length, "out"))}
            >
              Zoom out
            </button>
            <button
              type="button"
              className="secondary-button px-2 py-1.5 text-xs"
              onClick={() => change({ start: 1, end: track.length })}
            >
              Reset
            </button>
            <button
              type="button"
              aria-label="Next region"
              className="icon-button"
              disabled={region.end === track.length}
              onClick={() => change(moveRegion(region, track.length, "right"))}
            >
              →
            </button>
          </div>
        )}
      </div>
      <div
        className="mt-4 flex h-24 gap-0.5 border-b border-slate-200 sm:gap-1"
        role="group"
        aria-label="File entries per region"
      >
        {bins.map((b, i) => (
          <button
            key={b.start}
            type="button"
            className="flex h-full min-w-0 flex-1 cursor-zoom-in flex-col justify-end rounded-t-md bg-slate-50 hover:bg-slate-200 disabled:cursor-default"
            disabled={region.start === region.end || !b.count}
            aria-label={
              "Zoom to " +
              b.start.toLocaleString() +
              " through " +
              b.end.toLocaleString() +
              " bp, " +
              entries(b.count) +
              ", " +
              b.matched.toLocaleString() +
              " with matches, " +
              legend[b.level]
            }
            onClick={() => change({ start: b.start, end: b.end })}
            onPointerEnter={() => setHover(i)}
            onPointerLeave={() => setHover(undefined)}
            onFocus={() => setHover(i)}
            onBlur={() => setHover(undefined)}
          >
            <span
              className={"block w-full rounded-t-sm " + colors[b.level]}
              style={{ height: (b.count ? Math.max(5, (b.count / peak) * 100) : 0) + "%" }}
            />
          </button>
        ))}
      </div>
      <div className="mt-2 min-h-10 text-sm leading-5 text-slate-600">
        {bin ? (
          <>
            {bin.start.toLocaleString()}–{bin.end.toLocaleString()} bp · {entries(bin.count)} ·{" "}
            {bin.matched.toLocaleString()} with matches · {legend[bin.level]}
          </>
        ) : !peak ? (
          "No entries in this interval."
        ) : region.start === region.end ? (
          "Zoomed to a single base."
        ) : (
          `Select a bar to zoom in. The tallest contains ${entries(peak)}.`
        )}
      </div>
      <Details label="Go to an exact range">
        <RegionForm key={region.start + "-" + region.end} region={region} length={track.length} change={change} />
      </Details>
    </>
  );
}

function Finding({ match, onMatch }: { match: MatchedSNP; onMatch: Props["onMatch"] }) {
  const finding = getMatchInterpretation(match);
  const gene = plainWikiText(match.parsedData.geneSymbol ?? match.snpData.gene ?? "");
  const sources = new Set<string>();
  if (!match.snpData.referenceSource || match.snpData.referenceSource === "snpedia") sources.add("SNPedia");
  for (const key of match.annotationSummary?.sources ?? []) sources.add(ANNOTATION_SOURCE_NAMES[key]);
  for (const row of match.annotations ?? match.snpData.annotations ?? [])
    sources.add(ANNOTATION_SOURCE_NAMES[row.source]);
  return (
    <button
      type="button"
      className="mt-2 flex w-full cursor-pointer items-center justify-between gap-2 rounded-md bg-slate-50 px-3 py-2 text-left text-xs leading-5 hover:bg-brand-50"
      onClick={() => onMatch(match)}
      aria-label={[
        "View reference match for " + variantLabel(match),
        finding.label,
        finding.matchLabel,
        gene,
        ...sources,
      ]
        .filter(Boolean)
        .join(", ")}
    >
      <span className="min-w-0 break-words">
        <span className="flex items-center gap-2 font-semibold text-slate-800">
          <span className={"size-2 shrink-0 rounded-full " + colors[priorityLevel[finding.priority]]} />
          {finding.label}
        </span>
        <span className="text-slate-600">
          {finding.matchLabel}
          {gene && " · " + gene}
          {sources.size > 0 && " · " + [...sources].join(", ")}
        </span>
      </span>
      <span className="shrink-0 font-semibold text-brand-700">View →</span>
    </button>
  );
}

function EntryList({
  index,
  track,
  calls,
  onMatch,
  region,
  filter,
  setFilter,
}: MapProps & { track: ChromosomeTrack; region: Interval; filter: MapFilter; setFilter: (filter: MapFilter) => void }) {
  const [page, setPage] = useState(0);
  const rows = useMemo(() => regionRows(index, track, region, filter), [filter, index, track, region]);
  const first = page * pageSize;
  const end = Math.min(first + pageSize, rows.length);
  return (
    <div className="mt-2 border-t border-slate-200 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status" className="text-xs tabular-nums text-slate-600">
          {rows.length > pageSize ? (first + 1).toLocaleString() + "–" + end.toLocaleString() + " of " : ""}
          {entries(rows.length)}
        </p>
        <select
          className="field-control w-auto py-2 text-xs"
          aria-label="Filter chromosome entries"
          value={filter}
          onChange={(event) => {
            setFilter(event.target.value as MapFilter);
            setPage(0);
          }}
        >
          {Object.entries(filters).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <ol className="mt-2 divide-y divide-slate-100">
        {rows.slice(first, end).map((i) => {
          const call = calls[i];
          const noCall = !call.genotype || /[.?N0-]/i.test(call.genotype);
          return (
            <li key={i} className="py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <span className="break-all font-mono text-sm font-semibold text-slate-900">{variantLabel(call)}</span>
                <span className="break-all text-xs text-slate-500">
                  {track.length
                    ? index.positions[i].toLocaleString() + " bp"
                    : [call.chromosome, call.position].filter(Boolean).join(" · ") || "No coordinates"}
                </span>
                <span className="break-all font-mono text-xs font-semibold text-brand-700">
                  {noCall ? "No call" : call.genotype.toUpperCase()}
                </span>
              </div>
              {index.findings.get(i)?.map((match, j) => (
                <Finding key={j} match={match} onMatch={onMatch} />
              ))}
            </li>
          );
        })}
      </ol>
      {!rows.length && (
        <p className="py-8 text-center text-sm text-slate-500">
          No entries in this selection. Try a wider range or a different filter.
        </p>
      )}
      {rows.length > pageSize && (
        <div className="mt-3 flex items-center justify-between">
          <button type="button" className="secondary-button" disabled={page === 0} onClick={() => setPage(page - 1)}>
            Previous
          </button>
          <span className="text-xs text-slate-500">
            {(page + 1).toLocaleString()} / {Math.ceil(rows.length / pageSize).toLocaleString()}
          </span>
          <button
            type="button"
            className="secondary-button"
            disabled={end === rows.length}
            onClick={() => setPage(page + 1)}
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}

function MapView({ index, calls, onMatch }: MapProps) {
  const [build, setBuild] = useState<MapBuild>(
    () => Array.from(index.assemblies.values()).sort((a, b) => b.total - a.total)[0].build,
  );
  const [selection, setSelection] = useState<string>();
  const [filter, setFilter] = useState<MapFilter>("all");
  const [zoom, setZoom] = useState<Interval>();
  const detail = useRef<HTMLHeadingElement>(null);
  const assembly = index.assemblies.get(build)!;
  const tracks = [...assembly.tracks.values()].filter((track) => track.name !== "Unplaced" || track.indices.length);
  const selected = tracks.find((t) => t.name === selection) ?? tracks.find((t) => t.indices.length)!;
  const region = zoom ?? { start: 1, end: selected.length };
  return (
    <section className="surface-panel min-w-0" aria-label="Chromosome browser">
      <header className="border-b border-slate-200 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold tracking-tight text-slate-950">Chromosome browser</h2>
          {index.assemblies.size > 1 ? (
            <select
              aria-label="Genome build"
              className="field-control w-auto text-xs"
              value={build}
              onChange={(event) => {
                setBuild(event.target.value as MapBuild);
                setSelection(undefined);
                setZoom(undefined);
              }}
            >
              {[...index.assemblies.values()].map((a) => (
                <option key={a.build} value={a.build}>
                  {a.build} · {entries(a.total)}
                </option>
              ))}
            </select>
          ) : (
            <span className="tag">
              {build === "Unknown" ? "Unknown build" : build} · {entries(assembly.total)}
            </span>
          )}
        </div>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Choose a chromosome to see its entries. Colors suggest what to read first. They don’t measure risk.
          {build === "Unknown" && " Positions are unverified because the genome build is unknown."}
        </p>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-600">
          {legend.map((label, i) => (
            <span key={label} className="inline-flex items-center gap-1.5">
              <span className={"size-2.5 rounded-sm " + colors[i]} />
              {label}
            </span>
          ))}
        </div>
      </header>
      <div className="grid min-w-0 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="border-b border-slate-200 p-3 sm:p-5 lg:border-r lg:border-b-0">
          <div
            className="grid grid-cols-2 gap-x-2 gap-y-1 sm:grid-cols-3 lg:grid-cols-1"
            role="group"
            aria-label="Chromosomes"
          >
            {tracks.map((track) => (
              <TrackButton
                key={track.name}
                track={track}
                selected={track === selected}
                choose={() => {
                  setSelection(track.name);
                  setZoom(undefined);
                  if (window.matchMedia("(max-width:1023px)").matches) detail.current?.focus();
                }}
              />
            ))}
          </div>
          <Details label="How to read the map" className="mt-2">
            <p>
              Each strip runs from base 1 to{" "}
              {build === "Unknown" ? "the last position in your file" : "the end of the chromosome"}. Each color shows
              the highest reading priority in that region.
            </p>
            <p className="mt-2">
              Counts include repeats and missing genotypes. The file gives no sequence information for empty regions.
            </p>
          </Details>
        </div>
        <div className="min-w-0 p-4 sm:p-6">
          <h3 ref={detail} tabIndex={-1} className="scroll-mt-8 text-lg font-semibold tracking-tight text-slate-900">
            {selected.length ? "Chromosome " + selected.name : "Unplaced entries"}
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            {entries(selected.indices.length)} · {selected.matched.toLocaleString()} with reference matches
          </p>
          {selected.length ? (
            <RegionView key={build + selected.name} index={index} track={selected} region={region} change={setZoom} />
          ) : (
            <Details label="Why are these entries unplaced?">
              These entries have missing or out-of-range positions, an unsupported mitochondrial reference, or a
              location outside the standard chromosomes.
            </Details>
          )}
          <EntryList
            key={[build, selected.name, region.start, region.end].join("/")}
            index={index}
            calls={calls}
            track={selected}
            region={region}
            onMatch={onMatch}
            filter={filter}
            setFilter={setFilter}
          />
        </div>
      </div>
    </section>
  );
}

export function ChromosomeBrowser({ calls, matches, onMatch }: Props) {
  const [ready, setReady] = useState<{ calls: UserGenotype[]; matches: MatchedSNP[]; index: ChromosomeIndex | null }>();
  useEffect(() => {
    if (!calls.length) return;
    const controller = new AbortController();
    void buildChromosomeIndex(calls, matches, controller.signal).then(
      (index) => {
        if (index && !controller.signal.aborted) setReady({ calls, matches, index });
      },
      () => {
        if (!controller.signal.aborted) setReady({ calls, matches, index: null });
      },
    );
    return () => controller.abort();
  }, [calls, matches]);

  if (!calls.length) return <p className="surface-panel p-6">There are no imported entries to map.</p>;
  if (!ready || ready.calls !== calls || ready.matches !== matches)
    return (
      <p className="surface-panel p-6 text-sm" role="status">
        Mapping chromosome positions…
      </p>
    );
  if (!ready.index)
    return (
      <p className="surface-panel p-6 text-sm" role="alert">
        The chromosome map could not load. You can still browse the entries in Imported calls.
      </p>
    );
  return <MapView calls={calls} index={ready.index} onMatch={onMatch} />;
}
