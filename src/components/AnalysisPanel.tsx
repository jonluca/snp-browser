import { Component, lazy, Suspense, type ReactNode } from "react";
import type { MatchedSNP, UserGenotype } from "../types/snp";
import type { Explorer } from "../data/analysisViews";

const ResearchTopics = lazy(() => import("./ResearchTopics").then((m) => ({ default: m.ResearchTopics })));
const MarkerCombinations = lazy(() => import("./MarkerCombinations").then((m) => ({ default: m.MarkerCombinations })));
const RarityExplorer = lazy(() => import("./RarityExplorer").then((m) => ({ default: m.RarityExplorer })));
const PopulationExplorer = lazy(() => import("./PopulationExplorer").then((m) => ({ default: m.PopulationExplorer })));
const ExpressionExplorer = lazy(() => import("./ExpressionExplorer").then((m) => ({ default: m.ExpressionExplorer })));
const AncientDNA = lazy(() => import("./AncientDNA").then((m) => ({ default: m.AncientDNA })));
const ClinVarHistory = lazy(() => import("./ClinVarHistory").then((m) => ({ default: m.ClinVarHistory })));
const ChromosomeBrowser = lazy(() => import("./ChromosomeBrowser").then((m) => ({ default: m.ChromosomeBrowser })));
const CompareFiles = lazy(() => import("./CompareFiles").then((m) => ({ default: m.CompareFiles })));

// Failure to load a public asset should leave the open file and other views available.
export class ViewBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed)
      return (
        <div className="surface-panel p-6 text-sm" role="alert">
          <p className="font-semibold">This view could not open.</p>
          <p className="mt-2 text-slate-600">
            You can return to the other views. If you’re offline, reconnect and save any open analysis before reloading.
          </p>
        </div>
      );
    return (
      <Suspense
        fallback={
          <p className="p-6 text-sm text-slate-600" role="status">
            Opening view…
          </p>
        }
      >
        {this.props.children}
      </Suspense>
    );
  }
}

interface Props {
  view: Explorer | "chromosomes";
  calls: UserGenotype[];
  matches: MatchedSNP[];
  onMatch: (match: MatchedSNP) => void;
}

export function AnalysisPanel({ view, calls, matches, onMatch }: Props) {
  const content = () => {
    switch (view) {
      case "topics":
        return <ResearchTopics calls={calls} />;
      case "combinations":
        return <MarkerCombinations calls={calls} />;
      case "rarity":
        return <RarityExplorer calls={calls} matches={matches} />;
      case "populations":
        return <PopulationExplorer calls={calls} />;
      case "expression":
        return <ExpressionExplorer calls={calls} />;
      case "ancient":
        return <AncientDNA calls={calls} />;
      case "history":
        return <ClinVarHistory calls={calls} />;
      case "chromosomes":
        return <ChromosomeBrowser calls={calls} matches={matches} onMatch={onMatch} />;
    }
  };
  return <ViewBoundary key={view}>{content()}</ViewBoundary>;
}

export function FileComparison({
  calls,
  fileName,
  isDemo,
}: {
  calls: UserGenotype[];
  fileName: string;
  isDemo: boolean;
}) {
  return (
    <ViewBoundary>
      <CompareFiles calls={calls} fileName={fileName} isDemo={isDemo} />
    </ViewBoundary>
  );
}
