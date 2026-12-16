import { BookOpenCheck } from "lucide-react";
import { panels, isExplorer, type ResultView, type Explorer } from "../data/analysisViews";

type Props = {
  view: ResultView;
  onSelect: (view: ResultView) => void;
  isSample: boolean;
  hasReport: boolean;
};

export function AnalysisNavigation({ view, onSelect, isSample, hasReport }: Props) {
  const exploring = isExplorer(view);
  const views: [ResultView, string][] = [
    ["suggestions", isSample ? "Sample traits" : "About you"],
    ["topics", "Explore DNA"],
    ["chromosomes", "Chromosomes"],
    ["compare", "Compare files"],
    ["matches", "Reference matches"],
    ["calls", "Imported calls"],
  ];
  if (hasReport) views.push(["report", "Source report"]);
  return (
    <>
      <nav aria-label="Analysis results" className="analysis-nav">
        {views.map(([id, label]) => (
          <button
            key={id}
            type="button"
            className="nav-item"
            onClick={() => onSelect(id)}
            aria-current={(id === "topics" ? exploring : view === id) ? "page" : undefined}
          >
            {label}
          </button>
        ))}
      </nav>
      {exploring && (
        <nav aria-label="Explore DNA" className="mb-5 -mt-1 flex flex-wrap gap-2">
          <label className="flex w-full items-center gap-3 sm:hidden">
            <span className="section-label shrink-0">Explore</span>
            <select
              className="field-control min-w-0"
              aria-label="Choose a DNA panel"
              value={view}
              onChange={(event) => onSelect(event.target.value as Explorer)}
            >
              {panels.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {panels.map(([id, label, Icon, description]) => (
            <button
              key={id}
              type="button"
              title={description}
              className="filter-chip hidden min-h-9 gap-2 sm:inline-flex"
              onClick={() => onSelect(id)}
              aria-pressed={view === id}
            >
              <Icon className="size-4" aria-hidden="true" />
              {label}
            </button>
          ))}
        </nav>
      )}
    </>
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
        These small, curated panels work offline once the app is saved. Each covers selected markers.{" "}
        {onSelect ? "Choose a panel to open your analysis." : "Open a DNA file or try the sample to explore them."}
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
