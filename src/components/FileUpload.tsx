import { useState, useCallback, useRef, useId, type DragEvent, type ChangeEvent } from "react";
import { twMerge } from "tailwind-merge";
import { Dna, FileArchive, FileCode2, FileText, FlaskConical, FolderOpen } from "lucide-react";
import { getSupportedExtensions } from "../parsers";
import dnaFile from "../assets/dna-file.svg";

interface FileUploadProps {
  onFileSelect: (file: File) => void;
  onTrySample: () => void;
  disabled?: boolean;
}

const SUPPORTED_EXTENSIONS = Array.from(new Set([...getSupportedExtensions(), ".zip", ".pdf"])).join(",");
const FORMATS = [
  {
    icon: Dna,
    name: "DNA test exports (TXT, CSV)",
    detail: "23andMe, AncestryDNA, MyHeritage, FamilyTreeDNA, Color and Vitagene",
  },
  { icon: FileCode2, name: "Sequencing data", detail: "VCF and gVCF, including .gz files" },
  { icon: FileText, name: "Genetic reports", detail: "Promethease HTML or a PDF report" },
  { icon: FileArchive, name: "ZIP archives", detail: "Open a supported file without unzipping it" },
];

export function FileUpload({ onFileSelect, onTrySample, disabled = false }: FileUploadProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const dragDepthRef = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();

  const selectFiles = useCallback(
    (files: File[]) => {
      if (disabled || files.length === 0) return;
      if (files.length > 1) {
        setSelectionError("Choose one DNA file at a time. A ZIP archive can be selected as a single file.");
        return;
      }
      if (files[0].size === 0) {
        setSelectionError("This file is empty. Choose a DNA export that contains genotype data.");
        return;
      }
      setSelectionError(null);
      onFileSelect(files[0]);
    },
    [disabled, onFileSelect],
  );

  const handleDragEnter = useCallback(
    (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      if (disabled || !event.dataTransfer.types.includes("Files")) return;
      dragDepthRef.current += 1;
      setIsDragging(true);
    },
    [disabled],
  );

  const handleDragOver = useCallback(
    (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      event.dataTransfer.dropEffect = disabled ? "none" : "copy";
    },
    [disabled],
  );

  const handleDragLeave = useCallback((event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDragging(false);
  }, []);

  const handleDrop = useCallback(
    (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      event.stopPropagation();
      dragDepthRef.current = 0;
      setIsDragging(false);
      selectFiles(Array.from(event.dataTransfer.files));
    },
    [selectFiles],
  );

  const handleFileInput = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(event.currentTarget.files ?? []);
      // Reset the native input so the same file can be selected after a failed attempt.
      event.currentTarget.value = "";
      selectFiles(files);
    },
    [selectFiles],
  );

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="upload-panel"
    >
      <div
        className={twMerge(
          "drop-zone",
          isDragging && !disabled && "border-brand-500 bg-brand-100 ring-4 ring-brand-100",
        )}
      >
        <input
          ref={inputRef}
          type="file"
          id={inputId}
          accept={SUPPORTED_EXTENSIONS}
          onChange={handleFileInput}
          disabled={disabled}
          aria-label="Select a DNA data file"
          className="hidden"
        />
        <img src={dnaFile} draggable="false" width="126" height="100" alt="" className="mb-4 w-26 sm:w-30" />
        <h2 className="text-xl leading-tight font-semibold tracking-tight text-slate-950 sm:text-2xl">
          {isDragging && !disabled ? (
            "Drop to start your analysis"
          ) : (
            <>
              <span className="hidden sm:inline">Drag and drop your DNA file</span>
              <span className="sm:hidden">Open a DNA file</span>
            </>
          )}
        </h2>
        <p id={`${inputId}-description`} className="mt-2 text-sm text-slate-500 sm:text-[15px]">
          <span className="hidden sm:inline">or choose a file from your device</span>
          <span className="sm:hidden">Select an export or report to get started</span>
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={disabled}
            aria-describedby={`${inputId}-description`}
            className="primary-button inline-flex min-h-11 items-center justify-center gap-2 px-3 after:absolute after:inset-0 after:rounded-xl sm:px-5"
          >
            <FolderOpen aria-hidden="true" className="size-[18px]" />
            {disabled ? "Preparing…" : "Choose file"}
          </button>
          <button
            type="button"
            onClick={onTrySample}
            disabled={disabled}
            className="secondary-button relative inline-flex min-h-11 items-center justify-center gap-2 px-3 sm:px-5"
            title="Explore an example with synthetic data"
          >
            <FlaskConical aria-hidden="true" className="size-[17px]" />
            Try sample
          </button>
        </div>
        {selectionError && (
          <p role="alert" className="mt-4 max-w-sm rounded-lg bg-red-50 px-3 py-2 text-xs leading-5 text-red-700">
            {selectionError}
          </p>
        )}
      </div>
      <section aria-label="File compatibility" className="format-guide">
        <h2 className="mb-5 text-lg font-semibold tracking-tight text-slate-950">Supported files</h2>
        <ul>
          {FORMATS.map(({ icon: Icon, name, detail }) => (
            <li key={name} className="flex gap-3.5">
              <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-brand-600" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900">{name}</h3>
                <p className="mt-1 text-[13px] leading-5 text-slate-500">{detail}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
