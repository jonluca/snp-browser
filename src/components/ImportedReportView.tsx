import { useId, useState } from "react";
import type { ImportedReport } from "../types/snp";
import { Details } from "./Details";

export function ImportedReportView({ report }: { report: ImportedReport }) {
  const [query, setQuery] = useState("");
  const [pageIndex, setPageIndex] = useState(0);
  const searchId = useId();
  const needle = query.trim().toLocaleLowerCase();
  const pages = report.pages.filter((page) => !needle || page.text.toLocaleLowerCase().includes(needle));
  const currentIndex = Math.min(pageIndex, Math.max(0, pages.length - 1));
  const selectedPage = pages[currentIndex];
  const unit = report.format === "pdf" ? "Page" : "Section";

  return (
    <section className="surface-panel p-5 sm:p-7" aria-label="Imported source report">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 basis-80">
          <h2 className="break-words text-xl font-semibold tracking-tight text-slate-950">{report.title}</h2>
          <p className="mt-1 text-sm leading-6 text-slate-600">
            {report.format === "pdf"
              ? "Text from the original PDF. Images and charts are omitted."
              : "These are the original Promethease findings. They may be out of date."}
          </p>
        </div>
        <div className="w-full sm:w-72">
          <label htmlFor={searchId} className="mb-2 block text-xs font-medium text-slate-600">
            Search report text
          </label>
          <input
            id={searchId}
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPageIndex(0);
            }}
            className="field-control"
            placeholder="Find a word or phrase"
          />
        </div>
      </div>
      {report.notes.length > 0 && (
        <Details className="mt-3" label="What was imported?">
          <ul className="list-disc space-y-1 pl-5">
            {report.notes.map((note, index) => (
              <li key={index}>{note}</li>
            ))}
          </ul>
        </Details>
      )}
      {selectedPage ? (
        <>
          <div className="my-4 flex flex-wrap items-center justify-between gap-3">
            <p role="status" className="text-sm font-medium tabular-nums text-slate-700">
              {unit} {selectedPage.page.toLocaleString()} of {report.pages.length.toLocaleString()}
              {needle && ` · Result ${currentIndex + 1} of ${pages.length.toLocaleString()}`}
            </p>
            {pages.length > 1 && (
              <div className="flex gap-2">
                <button
                  type="button"
                  className="secondary-button"
                  disabled={currentIndex === 0}
                  onClick={() => setPageIndex(currentIndex - 1)}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={currentIndex >= pages.length - 1}
                  onClick={() => setPageIndex(currentIndex + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </div>
          <article className="border-t border-slate-200 pt-5">
            <div className="mx-auto max-w-prose whitespace-pre-wrap break-words text-base leading-7 text-slate-800">
              {selectedPage.text || "This page has no readable text."}
            </div>
          </article>
        </>
      ) : (
        <p role="status" className="py-10 text-center text-sm text-slate-600">
          No report text matches your search.
        </p>
      )}
    </section>
  );
}
