import { lazy, useState, useCallback, useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { twMerge } from "tailwind-merge";
import { useSNPMatcherWorker, proxy } from "./hooks/useSNPMatcherWorker";
import { BookOpen, Database, FilePlus2, FileText, FlaskConical, Upload } from "lucide-react";
import { getParser } from "./parsers";
import mark from "./assets/mark.svg";
import { StartAnalysis } from "./components/StartAnalysis";
import { AnalysisNavigation, IncludedSources } from "./components/AnalysisNavigation";
import { isExplorer, type ResultView } from "./data/analysisViews";
import { AnalysisPanel, FileComparison, ViewBoundary } from "./components/AnalysisPanel";
import { ImportedReportView } from "./components/ImportedReportView";
import { ReferenceLibrary } from "./components/ReferenceLibrary";
import { DNASuggestions } from "./components/DNASuggestions";
import { LocalWorkspaceStatus } from "./components/LocalWorkspaceStatus";
import { useReferenceLibrary } from "./hooks/useReferenceLibrary";
import type { ParseResult, MatchedSNP, MatchedGenoset } from "./types/snp";
import { DB_URL } from "./constants.ts";
import { useAnalysisProgress } from "./hooks/useAnalysisProgress";
import { ProcessingProgress } from "./components/ProcessingProgress";
import type { ImportProgress, MatchProgress } from "./types/progress";

const SNPBrowser = lazy(() => import("./components/SNPBrowser").then((m) => ({ default: m.SNPBrowser })));
const ResultsDisplay = lazy(() => import("./components/ResultsDisplay").then((m) => ({ default: m.ResultsDisplay })));
const ImportedCallsView = lazy(() =>
  import("./components/ImportedCallsView").then((m) => ({ default: m.ImportedCallsView })),
);

type AppMode = "upload" | "browse" | "references";

function App() {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<AppMode>("upload");
  const [isDbLoading, setIsDbLoading] = useState(true);
  const [dbLoadProgress, setDbLoadProgress] = useState(0);
  const [dbError, setDbError] = useState<Error | null>(null);
  const [dbStats, setDbStats] = useState<{ totalSNPs: number } | null>(null);

  const [fileName, setFileName] = useState<string | null>(null);
  const [isSample, setIsSample] = useState(false);
  const processingRef = useRef(false);
  const [parseResult, setParseResult] = useState<ParseResult | null>(null);
  const [detectedFormat, setDetectedFormat] = useState<string | null>(null);
  const [resultView, setResultView] = useState<ResultView>("suggestions");
  const [initialMatch, setInitialMatch] = useState<MatchedSNP>();
  const [compareOpened, setCompareOpened] = useState(false);
  const selectView = useCallback((view: ResultView, match?: MatchedSNP) => {
    if (view === "compare") setCompareOpened(true);
    setInitialMatch(match);
    setResultView(view);
  }, []);
  const [isParsing, setIsParsing] = useState(false);
  const [matches, setMatches] = useState<MatchedSNP[] | null>(null);
  const [genosets, setGenosets] = useState<MatchedGenoset[] | null>(null);
  const [isMatching, setIsMatching] = useState(false);
  const [matchError, setMatchError] = useState<Error | null>(null);
  const [analyzedReferenceRevision, setAnalyzedReferenceRevision] = useState(0);

  const {
    snapshot: analysisProgress,
    start: startProgress,
    update: updateProgress,
    finish: finishProgress,
  } = useAnalysisProgress();
  // Background database updates only belong to an analysis while it is waiting for the reference.
  const progressPhaseRef = useRef<"database" | "parse" | "matching" | null>(null);
  const dbLoadProgressRef = useRef(0);
  const dbLoadPromiseRef = useRef<Promise<void> | null>(null);

  const { api: workerApi, isReady: isWorkerReady, error: workerError } = useSNPMatcherWorker();
  const references = useReferenceLibrary(workerApi, mode === "references");

  // Load database when worker is ready
  useEffect(() => {
    if (!isWorkerReady || !workerApi) return;
    let isCurrent = true;

    async function loadDB() {
      if (!workerApi) return;

      try {
        setIsDbLoading(true);
        setDbError(null);

        // Load database in worker thread
        await workerApi.loadDatabase(
          DB_URL,
          proxy((progress: number) => {
            if (!isCurrent) return;
            const roundedProgress = Math.round(progress);
            if (dbLoadProgressRef.current !== roundedProgress) {
              dbLoadProgressRef.current = roundedProgress;
              setDbLoadProgress(roundedProgress);
            }
            if (progressPhaseRef.current !== "database") return;
            updateProgress({ stage: "database", current: roundedProgress, total: 100, unit: "percent" });
          }),
        );

        // Get database stats
        const stats = await workerApi.getDatabaseStats();
        if (!isCurrent) return;
        setDbStats(stats);

        setDbLoadProgress(100);
        setIsDbLoading(false);
      } catch (err) {
        console.error("Error loading database:", err);
        const databaseError = err instanceof Error ? err : new Error("Failed to load database");
        if (isCurrent) {
          setDbError(databaseError);
          setIsDbLoading(false);
        }
        throw databaseError;
      }
    }

    const loadPromise = loadDB();
    dbLoadPromiseRef.current = loadPromise;
    void loadPromise.catch(() => undefined);
    return () => {
      isCurrent = false;
    };
  }, [isWorkerReady, workerApi, updateProgress]);

  const onMatchProgress = useCallback(
    (progress: MatchProgress) => {
      if (progressPhaseRef.current === "matching") updateProgress(progress);
    },
    [updateProgress],
  );

  const onParsed = useCallback(
    async (result: ParseResult & { detectedFormat?: string }) => {
      setParseResult(result);
      setDetectedFormat(result.detectedFormat || null);
      setResultView(result.report && !result.genotypes.length ? "report" : "suggestions");
      if (!result.genotypes.length) {
        if (!result.report) {
          setMatchError(
            new Error(
              result.errors[0] ||
                result.warnings?.join(" ") ||
                (result.detectedFormat === "vcf"
                  ? "No supported genotype calls were found in this VCF/gVCF. Calls need an rsID, or an explicit GRCh37/GRCh38 build and valid coordinates. Reference blocks and symbolic alleles do not specify a concrete called sequence."
                  : "No valid genotype data found in file"),
            ),
          );
        }
        return;
      }

      setIsParsing(false);
      setIsMatching(true);
      progressPhaseRef.current = "database";
      updateProgress({ stage: "database", current: dbLoadProgressRef.current, total: 100, unit: "percent" });
      // Parsing can finish during the download. Let the worker continue even
      // when SNPedia is unavailable so independently cached packs still work.
      await dbLoadPromiseRef.current?.catch(() => undefined);
      progressPhaseRef.current = "matching";
      updateProgress({ stage: "matches" });
    },
    [updateProgress],
  );

  const handleFileSelect = useCallback(
    async (file: File, sample = false) => {
      if (!workerApi || processingRef.current) return;
      processingRef.current = true;
      setFileName(file.name);
      setIsSample(sample);
      setParseResult(null);
      setMatches(null);
      setGenosets(null);
      queryClient.removeQueries({ queryKey: ["matched-annotations"] });

      try {
        progressPhaseRef.current = "parse";
        setIsParsing(true);
        startProgress({ stage: "reading" });
        setMatchError(null);
        const result = await workerApi.analyzeFile(
          file,
          proxy((progress: ImportProgress) => {
            if (progressPhaseRef.current === "parse") updateProgress(progress);
          }),
          proxy(onParsed),
          proxy(onMatchProgress),
        );
        setMatches(result.matches);
        setGenosets(result.genosets);
        setAnalyzedReferenceRevision(references.revision);
      } catch (err) {
        console.error("Error processing file:", err);
        setMatchError(err instanceof Error ? err : new Error("Unknown error"));
      } finally {
        setIsParsing(false);
        setIsMatching(false);
        finishProgress();
        progressPhaseRef.current = null;
        processingRef.current = false;
      }
    },
    [
      workerApi,
      queryClient,
      startProgress,
      updateProgress,
      onParsed,
      onMatchProgress,
      references.revision,
      finishProgress,
    ],
  );

  const refreshAnalysis = async () => {
    if (!workerApi || !parseResult || processingRef.current || references.busy) return;
    processingRef.current = true;
    setIsMatching(true);
    setMatchError(null);
    progressPhaseRef.current = "matching";
    startProgress({ stage: "matches" });
    try {
      const result = await workerApi.matchSNPs(parseResult.genotypes, proxy(onMatchProgress));
      setMatches(result.matches);
      setGenosets(result.genosets);
      setAnalyzedReferenceRevision(references.revision);
    } catch (error) {
      setMatchError(error instanceof Error ? error : new Error("Could not update this analysis."));
    }
    progressPhaseRef.current = null;
    setIsMatching(false);
    processingRef.current = false;
    finishProgress();
  };

  const handleReset = useCallback(() => {
    finishProgress();
    queryClient.removeQueries({ queryKey: ["matched-annotations"] });
    setFileName(null);
    setIsSample(false);
    setParseResult(null);
    setDetectedFormat(null);
    setCompareOpened(false);
    setInitialMatch(undefined);
    setResultView("suggestions");
    setMatches(null);
    setGenosets(null);
    setMatchError(null);
    setMode("upload");
  }, [queryClient, finishProgress]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [mode, fileName, resultView]);

  // Determine app state
  const hasResults = Boolean(parseResult && (parseResult.genotypes.length || parseResult.report));
  const uploadError = mode === "upload" ? matchError : null;
  const error = workerError || uploadError || dbError;
  const isFileError = Boolean(uploadError && error === uploadError && error !== dbError);
  const hasError = Boolean(error);
  const isDatabaseReady = Boolean(dbStats) && !isDbLoading && !dbError;
  const isProcessing = isParsing || isMatching;
  const canUpload = Boolean(workerApi) && isWorkerReady && !isProcessing && !references.busy && !workerError;
  const isLandingView = mode === "upload" && !hasResults && !isProcessing;
  const databaseStatus = isDatabaseReady
    ? `${dbStats?.totalSNPs.toLocaleString()} SNPs ready`
    : isDbLoading && !dbError
      ? `Loading SNPs · ${dbLoadProgress}%`
      : "Database unavailable";

  return (
    <div className="min-h-screen">
      <a href="#main-content" className="skip-link">
        Skip to workspace
      </a>
      <header className="border-b border-slate-200 bg-white">
        <div className="app-header">
          <button
            type="button"
            onClick={() => setMode("upload")}
            disabled={isProcessing}
            className="flex shrink-0 cursor-pointer items-center gap-2 rounded-md text-slate-950 disabled:cursor-wait"
            aria-label="SNP Browser home"
          >
            <img src={mark} width="38" height="38" alt="" className="size-8 sm:size-[38px]" />
            <span className="text-[18px] font-[680] tracking-[-0.045em] sm:text-[21px]">SNP Browser</span>
          </button>
          <nav aria-label="Workspace view" className="workspace-nav">
            {(
              [
                ["upload", Upload, hasResults ? (isSample ? "Sample analysis" : "Your analysis") : "Analyze file"],
                ["browse", BookOpen, "Browse variants"],
                ["references", Database, "Data sources"],
              ] as const
            ).map(([view, Icon, label]) => (
              <button
                key={view}
                type="button"
                onClick={() => setMode(view)}
                disabled={isProcessing}
                aria-current={mode === view ? "page" : undefined}
                className="nav-item"
              >
                <Icon aria-hidden="true" className="hidden size-[17px] min-[500px]:block" />
                {label}
              </button>
            ))}
          </nav>
          <div className="flex items-center gap-1 sm:gap-4">
            <div
              className="flex items-center gap-2 text-[11px] font-medium whitespace-nowrap text-slate-600 tabular-nums sm:text-[13px]"
              role="status"
            >
              <span
                className={twMerge(
                  "size-2 shrink-0 rounded-full",
                  isDatabaseReady
                    ? "bg-emerald-500 ring-3 ring-emerald-50"
                    : dbError
                      ? "bg-red-500"
                      : "animate-pulse bg-amber-500",
                )}
              />
              <span className="max-[370px]:sr-only">{databaseStatus}</span>
              <span className="min-[370px]:hidden" aria-hidden="true">
                {isDatabaseReady ? "Ready" : dbError ? "Unavailable" : `${dbLoadProgress}%`}
              </span>
            </div>
            <span className="hidden h-5 w-px bg-slate-200 sm:block" />
            <LocalWorkspaceStatus referenceRevision={references.revision} />
          </div>
        </div>
      </header>

      <main
        id="main-content"
        className={twMerge("mx-auto max-w-[1272px] px-4 pb-8 sm:px-7 lg:px-9", !isLandingView && "pt-6 sm:pt-9")}
      >
        {hasError && (
          <div
            role="alert"
            className="my-5 flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div>
              <h2 className="text-sm font-semibold text-red-950">
                {isFileError ? "We couldn't read this file" : "The workspace could not finish loading"}
              </h2>
              <p className="mt-1 text-sm leading-6 text-red-800">{error?.message || "An unknown error occurred"}</p>
              {isFileError && (
                <p className="mt-1 text-sm text-red-700">Try another supported DNA export or report below.</p>
              )}
            </div>
            {!isFileError && (
              <button type="button" className="secondary-button shrink-0" onClick={() => window.location.reload()}>
                Reload workspace
              </button>
            )}
          </div>
        )}

        {mode === "browse" &&
          !isProcessing &&
          (workerApi && (isDatabaseReady || references.packs.some((pack) => pack.status === "ready")) ? (
            <ViewBoundary>
              <SNPBrowser
                workerApi={workerApi}
                snpediaReady={isDatabaseReady}
                referencePacks={references.packs}
                referenceRevision={references.revision}
                onManageReferences={() => setMode("references")}
              />
            </ViewBoundary>
          ) : !hasError ? (
            <section className="surface-panel px-6 py-20 text-center" aria-busy="true">
              <p className="section-label mb-3">Reference database</p>
              <h1 className="mb-3 text-2xl font-semibold tracking-tight text-slate-900">Preparing SNPedia data</h1>
              <p className="mb-7 text-sm text-slate-500">
                The reference downloads once for this session. You can start a file analysis while it loads.
              </p>
              <div className="mx-auto mb-4 h-1.5 w-full max-w-md overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-brand-500 transition-[width] duration-300"
                  style={{ width: `${dbLoadProgress}%` }}
                />
              </div>
              <p className="text-sm tabular-nums text-slate-500">{dbLoadProgress}% complete</p>
            </section>
          ) : null)}

        {mode === "references" && !isProcessing && (
          <ReferenceLibrary
            packs={references.packs}
            loading={references.loading}
            error={references.error}
            busy={references.busy}
            clearing={references.clearing}
            cleared={references.cleared}
            onDownload={references.download}
            onRemove={references.remove}
            onToggle={references.toggle}
            onRetry={references.retry}
            onClear={references.clear}
          />
        )}

        {mode === "references" && !isProcessing && (
          <IncludedSources
            onSelect={
              parseResult?.genotypes.length
                ? (view) => {
                    selectView(view);
                    setMode("upload");
                  }
                : undefined
            }
          />
        )}

        {isLandingView && (
          <StartAnalysis
            disabled={!canUpload}
            onFileSelect={handleFileSelect}
            onBrowse={() => setMode("browse")}
            onReferences={() => setMode("references")}
          />
        )}

        {isProcessing && analysisProgress && (
          <ProcessingProgress
            snapshot={analysisProgress}
            fileName={fileName}
            summariesReady={Boolean(parseResult?.traits && !isParsing)}
          />
        )}

        {mode === "upload" && isProcessing && !isParsing && parseResult?.traits && (
          <DNASuggestions
            analysis={parseResult.traits}
            haplogroups={parseResult.haplogroups}
            packs={references.packs}
            matching
            onReferences={() => setMode("references")}
            onMatches={() => selectView("matches")}
          />
        )}

        {mode === "upload" && hasResults && !isProcessing && (
          <>
            <div className="mb-4 flex items-center gap-3 sm:mb-5 sm:gap-4">
              <div className="hidden size-12 shrink-0 place-items-center rounded-xl border border-brand-100 bg-brand-50 text-brand-600 sm:grid">
                {isSample ? <FlaskConical aria-hidden="true" /> : <FileText aria-hidden="true" />}
              </div>
              <div className="min-w-0 flex-1">
                <h1
                  className="truncate text-xl font-semibold tracking-tight text-slate-950 sm:text-2xl"
                  title={fileName ?? undefined}
                >
                  {isSample ? "Sample analysis" : (fileName ?? "DNA analysis")}
                </h1>
                {parseResult && (
                  <p className="mt-1 text-[13px] text-slate-500">
                    {isSample && <span className="font-semibold text-brand-700">Synthetic data · </span>}
                    {parseResult.report?.format === "pdf"
                      ? `${parseResult.report.pages.length.toLocaleString()} report pages read`
                      : `${parseResult.genotypes.length.toLocaleString()} ${parseResult.genotypes.length === 1 ? "variant" : "variants"} read`}
                    {detectedFormat && !isSample && (
                      <> · {getParser(detectedFormat)?.metadata.name ?? detectedFormat.toUpperCase()}</>
                    )}
                    {parseResult.errors.length > 0 && (
                      <> · {parseResult.errors.length.toLocaleString()} parse warnings</>
                    )}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={handleReset}
                className="secondary-button inline-flex shrink-0 items-center gap-2"
              >
                <FilePlus2 aria-hidden="true" className="size-4" />
                <span className="hidden sm:inline">{isSample ? "Analyze your file" : "Analyze another file"}</span>
                <span className="sm:hidden">New file</span>
              </button>
            </div>
            {parseResult?.warnings?.length ? (
              <details className="mb-5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
                <summary className="cursor-pointer font-medium">Import notes ({parseResult.warnings.length})</summary>
                <ul className="mt-3 list-disc space-y-2 pl-5 text-xs leading-6">
                  {parseResult.warnings.map((warning, index) => (
                    <li key={index}>{warning}</li>
                  ))}
                </ul>
              </details>
            ) : null}
            {parseResult && parseResult.genotypes.length > 0 && (
              <AnalysisNavigation
                isSample={isSample}
                hasReport={Boolean(parseResult.report)}
                view={resultView}
                onSelect={selectView}
              />
            )}
            {parseResult && parseResult.genotypes.length > 0 && analyzedReferenceRevision !== references.revision && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-200 bg-brand-50 px-4 py-3">
                <p className="text-sm text-brand-800">
                  Your enabled reference datasets have changed. Update this analysis to include them.
                </p>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={references.busy}
                  onClick={() => void refreshAnalysis()}
                >
                  Update analysis
                </button>
              </div>
            )}
            {parseResult && (isExplorer(resultView) || resultView === "chromosomes") && (
              <AnalysisPanel
                view={resultView}
                calls={parseResult.genotypes}
                matches={matches ?? []}
                onMatch={(match) => selectView("matches", match)}
              />
            )}
            {resultView === "report" && parseResult?.report && <ImportedReportView report={parseResult.report} />}
            {resultView === "calls" && parseResult && (
              <ViewBoundary>
                <ImportedCallsView calls={parseResult.genotypes} />
              </ViewBoundary>
            )}
            {resultView === "suggestions" && parseResult?.traits && (
              <DNASuggestions
                analysis={parseResult.traits}
                haplogroups={parseResult.haplogroups}
                packs={references.packs}
                onReferences={() => setMode("references")}
                onMatches={() => selectView("matches")}
              />
            )}
            {resultView === "matches" && (
              <ViewBoundary>
                <ResultsDisplay
                  initialMatch={initialMatch}
                  matches={matches ?? []}
                  genosets={genosets ?? []}
                  workerApi={workerApi!}
                  referenceRevision={references.revision}
                />
              </ViewBoundary>
            )}
          </>
        )}
        {compareOpened && parseResult && (
          <div hidden={mode !== "upload" || isProcessing || resultView !== "compare"}>
            <FileComparison calls={parseResult.genotypes} fileName={fileName ?? "DNA file"} isDemo={isSample} />
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
