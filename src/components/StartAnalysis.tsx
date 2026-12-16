import { ArrowRight, BookOpen, Database, ShieldCheck } from "lucide-react";
import { FileUpload } from "./FileUpload";
import { Helix } from "./Helix";
import sample from "../data/sample.txt?raw";

interface StartAnalysisProps {
  disabled: boolean;
  onFileSelect: (file: File, sample?: boolean) => void;
  onBrowse: () => void;
  onReferences: () => void;
}

export function StartAnalysis({ disabled, onFileSelect, onBrowse, onReferences }: StartAnalysisProps) {
  return (
    <section className="mx-auto max-w-[1100px]">
      <div className="intro">
        <Helix />
        <div className="relative max-w-[510px] min-[580px]:w-[53%]">
          <h1 className="text-[clamp(2.125rem,4.5vw,3.5rem)] leading-[1.1] font-[650] tracking-[-0.045em] text-slate-950">
            Explore your DNA
          </h1>
          <p className="mt-4 max-w-[475px] text-base leading-relaxed text-balance text-slate-600 sm:text-[17px]">
            Discover traits, explore genetic variants, and see the research behind them.
          </p>
          <p className="mt-4 inline-flex items-center gap-2 text-[13px] font-medium text-emerald-800 sm:text-sm">
            <ShieldCheck className="size-[18px] shrink-0 text-emerald-600" aria-hidden="true" />
            Your DNA stays on this device
          </p>
        </div>
      </div>
      <FileUpload
        onFileSelect={onFileSelect}
        disabled={disabled}
        onTrySample={() => onFileSelect(new File([sample], "Synthetic sample.txt", { type: "text/plain" }), true)}
      />
      <section className="mt-7 sm:mt-[clamp(1.25rem,calc(12vh-72px),2.5rem)]">
        <h2 className="mb-3 text-lg font-semibold tracking-tight text-slate-950">Explore without a file</h2>
        <div className="grid gap-3 sm:grid-cols-2 sm:gap-5">
          <button type="button" className="shortcut group" onClick={onBrowse}>
            <span className="shortcut-icon bg-brand-50 text-brand-600">
              <BookOpen aria-hidden="true" className="size-[22px]" />
            </span>
            <span>
              <span className="block font-semibold tracking-tight text-slate-950">Browse variants</span>
              <span className="mt-1 block text-[13px] leading-5 text-slate-500">
                Search by rsID, gene, or condition.
              </span>
            </span>
            <ArrowRight
              aria-hidden="true"
              className="ml-auto size-5 shrink-0 text-slate-400 group-hover:text-brand-600"
            />
          </button>
          <button type="button" className="shortcut group" onClick={onReferences}>
            <span className="shortcut-icon bg-violet-50 text-violet-600">
              <Database aria-hidden="true" className="size-[22px]" />
            </span>
            <span>
              <span className="block font-semibold tracking-tight text-slate-950">Data sources</span>
              <span className="mt-1 block text-[13px] leading-5 text-slate-500">
                Download reference datasets for offline use.
              </span>
            </span>
            <ArrowRight
              aria-hidden="true"
              className="ml-auto size-5 shrink-0 text-slate-400 group-hover:text-brand-600"
            />
          </button>
        </div>
      </section>
    </section>
  );
}
