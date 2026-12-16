import { useState } from "react";
import {
  ChartScatter,
  Check,
  ChevronDown,
  Dna,
  Download,
  ExternalLink,
  HardDrive,
  HeartPulse,
  LoaderCircle,
  Pill,
  ScanSearch,
  Search,
  Trash2,
} from "lucide-react";
import type { ReferencePackState } from "../types/annotations";
import { formatReferenceBytes, safeReferenceUrl } from "../utils/annotationPresentation";
import { REFERENCE_CATEGORIES, REFERENCE_SOURCE_INFO, type ReferenceCategory } from "../utils/referenceSourceInfo";

interface ReferenceLibraryProps {
  packs: ReferencePackState[];
  loading: boolean;
  error?: string | null;
  busy?: boolean;
  clearing?: boolean;
  cleared?: boolean;
  onDownload: (packId: string) => void;
  onRemove: (packId: string) => void;
  onToggle: (packId: string, enabled: boolean) => void;
  onRetry: () => void;
  onClear: () => void;
}

const CATEGORY_ICONS = {
  clinical: HeartPulse,
  associations: ChartScatter,
  genes: Dna,
  function: ScanSearch,
  medication: Pill,
};

function packBytes(state: ReferencePackState) {
  return state.totalBytes || state.pack.shards.reduce((total, shard) => total + shard.bytes, 0);
}

function PackRow({
  state,
  busy,
  onDownload,
  onRemove,
  onToggle,
}: {
  state: ReferencePackState;
  busy: boolean;
} & Pick<ReferenceLibraryProps, "onDownload" | "onRemove" | "onToggle">) {
  const { pack, status } = state;
  const bytes = packBytes(state);
  const downloaded = Math.max(0, Math.min(state.downloadedBytes, bytes || state.downloadedBytes));
  const homepage = safeReferenceUrl(pack.homepage);
  const licenseUrl = safeReferenceUrl(pack.licenseUrl);
  const sample = /\b(?:sample|demo|example|subset)\b/i.test(pack.coverage);
  const sourceInfo = REFERENCE_SOURCE_INFO[pack.source];
  const Icon = CATEGORY_ICONS[sourceInfo.category];

  return (
    <article className="grid gap-4 p-4 sm:grid-cols-[auto_minmax(0,1fr)] sm:p-6 lg:grid-cols-[auto_minmax(0,1fr)_10rem] lg:gap-x-5">
      <div className="hidden size-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600 sm:flex">
        <Icon aria-hidden="true" className="size-5" />
      </div>
      <div className="min-w-0 [overflow-wrap:anywhere]">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <h2 className="text-base font-semibold tracking-tight text-slate-950">{pack.name}</h2>
          <span className="tag">{REFERENCE_CATEGORIES[sourceInfo.category]}</span>
          {status === "ready" && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
              <Check aria-hidden="true" className="size-4" /> Saved
            </span>
          )}
        </div>
        <p className="mt-1.5 text-sm leading-6 text-slate-700">{sourceInfo.use}</p>
        <p className="mt-2 text-[13px] leading-5 text-slate-600">
          <span className="mr-1.5 font-semibold text-slate-800">{sample ? "Sample coverage" : "Coverage"}</span>
          {pack.coverage}
        </p>

        <details className="group mt-3 text-xs leading-5 text-slate-500">
          <summary className="flex w-fit cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 rounded-sm [&::-webkit-details-marker]:hidden">
            <span className="tabular-nums">{pack.recordCount.toLocaleString()} records</span>
            {pack.sourceRelease && <span className="border-l border-slate-200 pl-3">{pack.sourceRelease}</span>}
            <span className="inline-flex items-center gap-1 font-medium text-brand-700 group-hover:underline">
              Source and license
              <ChevronDown aria-hidden="true" className="size-3.5 transition-transform group-open:rotate-180" />
            </span>
          </summary>
          <div className="mt-3 space-y-2 rounded-lg bg-slate-50 p-4 text-slate-600">
            <p>{pack.description}</p>
            <p>{pack.attribution}</p>
            <p>
              Pack {pack.version} · Built {pack.builtAt}
            </p>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {homepage && (
                <a
                  href={homepage}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline"
                >
                  Source website <ExternalLink aria-hidden="true" className="size-3 shrink-0" />
                </a>
              )}
              {licenseUrl ? (
                <a
                  href={licenseUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline"
                >
                  {pack.license} <ExternalLink aria-hidden="true" className="size-3 shrink-0" />
                </a>
              ) : (
                <span>{pack.license}</span>
              )}
            </div>
          </div>
        </details>
        {status === "downloading" && (
          <div className="mt-4" role="status">
            <div className="mb-2 flex flex-wrap justify-between gap-2 text-xs text-slate-600">
              <span>Downloading…</span>
              <span className="tabular-nums">
                {formatReferenceBytes(downloaded)}
                {bytes > 0 ? ` / ${formatReferenceBytes(bytes)}` : ""}
              </span>
            </div>
            <progress
              aria-label={`Download progress for ${pack.name}`}
              max={bytes || 1}
              value={bytes ? downloaded : undefined}
              className="block h-1.5 w-full overflow-hidden rounded-full accent-brand-600 [&::-webkit-progress-bar]:bg-slate-100 [&::-webkit-progress-value]:bg-brand-600"
            />
          </div>
        )}
        {state.error && (
          <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-xs leading-5 text-red-800">
            {state.error}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:col-start-2 lg:col-start-auto lg:flex-col lg:pt-1">
        {status === "ready" ? (
          <>
            <label className="inline-flex cursor-pointer items-center gap-2 py-2 text-sm font-medium text-slate-700">
              <input
                type="checkbox"
                checked={state.enabled}
                disabled={busy}
                onChange={(event) => onToggle(pack.id, event.currentTarget.checked)}
                aria-label={`Use ${pack.name} in this browser`}
                className="size-4 rounded accent-brand-600 disabled:cursor-not-allowed"
              />
              Use in analysis
            </label>
            <button
              type="button"
              onClick={() => onRemove(pack.id)}
              disabled={busy}
              aria-label={`Remove ${pack.name} from this browser`}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-sm py-1 text-xs font-medium text-slate-600 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Trash2 aria-hidden="true" className="size-3.5" /> Remove
            </button>
          </>
        ) : status === "downloading" ? (
          <button
            type="button"
            onClick={() => onRemove(pack.id)}
            aria-label={`Cancel downloading ${pack.name}`}
            className="secondary-button"
          >
            Cancel download
          </button>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => onDownload(pack.id)}
            aria-label={`${status === "error" ? "Retry downloading" : "Download"} ${pack.name}`}
            className="secondary-button inline-flex items-center justify-center gap-2 text-brand-700 hover:border-brand-200 hover:bg-brand-50 lg:w-full"
          >
            <Download aria-hidden="true" className="size-4" />
            {status === "error" ? "Retry download" : "Download"}
          </button>
        )}
        {status !== "downloading" && (
          <span className="text-xs tabular-nums text-slate-500">{formatReferenceBytes(bytes)}</span>
        )}
      </div>
    </article>
  );
}

export function ReferenceLibrary({
  packs,
  loading,
  error,
  busy = false,
  clearing = false,
  cleared = false,
  onDownload,
  onRemove,
  onToggle,
  onRetry,
  onClear,
}: ReferenceLibraryProps) {
  const [category, setCategory] = useState<ReferenceCategory | "all">("all");
  const [search, setSearch] = useState("");
  const [smallOnly, setSmallOnly] = useState(false);
  const [savedOnly, setSavedOnly] = useState(false);
  const [showStorage, setShowStorage] = useState(false);
  const saved = packs.filter((state) => state.status === "ready");
  const savedBytes = saved.reduce((total, state) => total + packBytes(state), 0);
  const enabledCount = saved.filter((state) => state.enabled).length;
  const query = search.trim().toLowerCase();
  const visiblePacks = packs.filter((state) => {
    const sourceInfo = REFERENCE_SOURCE_INFO[state.pack.source];
    return (
      (category === "all" || category === sourceInfo.category) &&
      (!smallOnly || packBytes(state) <= 25 * 1024 * 1024) &&
      (!savedOnly || state.status === "ready") &&
      `${state.pack.name} ${state.pack.description} ${state.pack.coverage} ${sourceInfo.use}`
        .toLowerCase()
        .includes(query)
    );
  });

  return (
    <section className="min-w-0" aria-label="Reference library" aria-busy={loading}>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">Data sources</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
            Download public datasets to browse offline or match against your DNA on this device.
          </p>
        </div>
        <button
          type="button"
          className="secondary-button flex items-center gap-3 text-left"
          aria-expanded={showStorage}
          aria-controls="reference-storage"
          onClick={() => setShowStorage(!showStorage)}
        >
          <HardDrive aria-hidden="true" className="size-5 shrink-0 text-slate-500" />
          <span>
            Manage downloads
            {packs.length > 0 && (
              <span className="block text-xs font-normal text-slate-500">
                {saved.length} of {packs.length} saved · {enabledCount} enabled
              </span>
            )}
          </span>
          <ChevronDown
            aria-hidden="true"
            className={`size-4 shrink-0 text-slate-500 transition-transform ${showStorage ? "rotate-180" : ""}`}
          />
        </button>
      </div>
      <div
        id="reference-storage"
        hidden={!showStorage}
        className="surface-panel mb-5 flex flex-wrap items-center justify-between gap-4 p-5"
      >
        <div className="max-w-2xl text-sm leading-6 text-slate-600">
          <p className="font-semibold text-slate-900">{formatReferenceBytes(savedBytes)} in current downloads</p>
          <p id="reference-storage-description">
            Clearing downloads removes all reference packs, including older versions. SNPedia and your open analysis
            stay available.
          </p>
          {cleared && (
            <p role="status" className="mt-1 font-medium text-brand-700">
              Reference downloads cleared.
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onClear}
          disabled={loading || busy}
          aria-describedby="reference-storage-description"
          className="secondary-button text-red-700 hover:border-red-200 hover:bg-red-50"
        >
          {clearing ? "Clearing downloads…" : "Clear reference downloads"}
        </button>
      </div>
      {error && (
        <div role="alert" className="surface-panel mb-5 flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="min-w-0 flex-1 basis-72 text-sm leading-6 break-words text-slate-700">
            {!packs.length && (
              <p className="font-semibold text-slate-900">The optional reference catalog couldn’t load.</p>
            )}
            <p>
              {!packs.length && error === "Failed to fetch"
                ? "Check your connection and try again. You can still use the included datasets below."
                : error}
            </p>
          </div>
          <button type="button" onClick={onRetry} disabled={loading || busy} className="secondary-button">
            Retry loading library
          </button>
        </div>
      )}
      {loading && (
        <p role="status" className="mb-5 flex items-center gap-2 text-sm text-slate-500">
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> Loading reference library…
        </p>
      )}
      {!loading && !error && packs.length === 0 && (
        <div className="surface-panel p-8 text-center text-sm text-slate-500">
          No reference packs are available in the current library.
        </div>
      )}
      {packs.length > 0 && (
        <div className="surface-panel divide-y divide-slate-200">
          <div className="grid items-center gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_14rem] sm:p-5 lg:grid-cols-[minmax(0,1fr)_14rem_auto]">
            <label className="relative">
              <span className="sr-only">Find a source</span>
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-500"
              />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.currentTarget.value)}
                placeholder="Search sources and coverage"
                className="field-control pl-10"
              />
            </label>
            <select
              aria-label="Type of evidence"
              value={category}
              onChange={(event) => setCategory(event.currentTarget.value as ReferenceCategory | "all")}
              className="field-control"
            >
              <option value="all">All evidence</option>
              {Object.entries(REFERENCE_CATEGORIES).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-medium text-slate-700 sm:col-span-2 lg:col-span-1 lg:px-2">
              <label className="inline-flex cursor-pointer items-center gap-2 py-1">
                <input
                  type="checkbox"
                  checked={smallOnly}
                  onChange={(event) => setSmallOnly(event.currentTarget.checked)}
                  className="size-4 accent-brand-600"
                />
                25 MiB or less
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2 py-1">
                <input
                  type="checkbox"
                  checked={savedOnly}
                  onChange={(event) => setSavedOnly(event.currentTarget.checked)}
                  className="size-4 accent-brand-600"
                />
                Saved only
              </label>
            </div>
          </div>
          {visiblePacks.map((state) => (
            <PackRow
              key={state.pack.id}
              state={state}
              busy={busy}
              onDownload={onDownload}
              onRemove={onRemove}
              onToggle={onToggle}
            />
          ))}
          {!loading && visiblePacks.length === 0 && (
            <div className="p-8 text-center text-sm text-slate-500">
              No sources match these filters.{" "}
              <button
                type="button"
                className="cursor-pointer font-medium text-brand-700 underline"
                onClick={() => {
                  setSearch("");
                  setCategory("all");
                  setSmallOnly(false);
                  setSavedOnly(false);
                }}
              >
                Reset filters
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
