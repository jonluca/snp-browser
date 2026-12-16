import { useEffect, useRef, useState } from "react";
import { BookOpenCheck, ChevronDown, FileText, GitCompareArrows, Map, Table2, type LucideIcon } from "lucide-react";
import { panels, type ResultView, type Explorer } from "../data/analysisViews";

type Props = {
  view: ResultView;
  onSelect: (view: ResultView) => void;
  hasReport: boolean;
};

type Destination = readonly [ResultView, string, LucideIcon, string];

function ViewMenu({
  view,
  onSelect,
  label,
  items,
}: Pick<Props, "view" | "onSelect"> & { label: string; items: readonly Destination[] }) {
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const active = items.some(([id]) => view === id);

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: Event) => {
      if (event.target instanceof Node && !wrapper.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  return (
    <div
      ref={wrapper}
      className="sm:relative"
      onKeyDown={(event) => {
        if (open && event.key === "Escape") close();
      }}
    >
      <button
        ref={trigger}
        type="button"
        className="nav-item max-sm:gap-1"
        aria-current={active ? "true" : undefined}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {label}
        <ChevronDown aria-hidden="true" className={`size-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="absolute inset-x-0 top-full z-30 max-h-[min(65dvh,32rem)] overflow-auto overscroll-contain rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl shadow-slate-900/10 sm:right-auto sm:w-[20rem]">
          {items.map(([id, title, Icon, hint]) => (
            <button
              key={id}
              type="button"
              aria-current={id === view ? "page" : undefined}
              className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm text-slate-900 hover:bg-slate-50 focus-visible:-outline-offset-2 aria-current:bg-brand-50"
              onClick={() => {
                close();
                onSelect(id);
              }}
            >
              <Icon aria-hidden="true" className="size-[18px] shrink-0 text-brand-600" />
              <span>
                <span className="block font-semibold">{title}</span>
                <span className="block text-[13px] leading-5 text-slate-600">{hint}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function AnalysisNavigation({ view, onSelect, hasReport }: Props) {
  const tools: Destination[] = [
    ["chromosomes", "Chromosomes", Map, "Find variants on a chromosome"],
    ["compare", "Compare files", GitCompareArrows, "See where two DNA files differ"],
    ["calls", "Imported calls", Table2, "Search the original file entries"],
  ];
  if (hasReport) tools.push(["report", "Source report", FileText, "Read the imported report"]);

  return (
    <nav aria-label="Analysis results" className="analysis-nav">
      <button
        type="button"
        className="nav-item"
        onClick={() => onSelect("suggestions")}
        aria-current={view === "suggestions" ? "page" : undefined}
      >
        Overview
      </button>
      <ViewMenu view={view} onSelect={onSelect} label="Explore" items={panels} />
      <button
        type="button"
        className="nav-item"
        onClick={() => onSelect("matches")}
        aria-current={view === "matches" ? "page" : undefined}
      >
        Matches
      </button>
      <ViewMenu view={view} onSelect={onSelect} label="Tools" items={tools} />
    </nav>
  );
}

/** Show each built-in dataset where users manage their other public sources. */
export function IncludedSources({ onSelect }: { onSelect?: (view: Explorer) => void }) {
  return (
    <section className="surface-panel mt-6 p-5 sm:p-6" aria-labelledby="included-sources-title">
      <h2
        id="included-sources-title"
        className="flex items-center gap-2 text-lg font-semibold tracking-tight text-slate-950"
      >
        <BookOpenCheck aria-hidden="true" className="size-5 text-brand-600" />
        Included with the app
      </h2>
      <p className="mt-2 text-sm leading-6 text-slate-600">
        These studies cover selected markers and work offline after you save the app.
      </p>
      <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {panels.map(([id, label, Icon, description]) => {
          const content = (
            <>
              <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-brand-600" />
              <span>
                <span className="block text-sm font-semibold">{label}</span>
                <span className="mt-0.5 block text-xs leading-5 text-slate-600">{description}</span>
              </span>
            </>
          );
          return (
            <li key={id}>
              {onSelect ? (
                <button
                  type="button"
                  className="flex h-full w-full cursor-pointer gap-3 rounded-xl bg-slate-50 p-3 text-left hover:bg-brand-50"
                  onClick={() => onSelect(id)}
                >
                  {content}
                </button>
              ) : (
                <div className="flex h-full gap-3 rounded-xl bg-slate-50 p-3">{content}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
