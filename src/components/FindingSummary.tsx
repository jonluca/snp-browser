import type { FindingInterpretation, ReviewPriority } from "../utils/findingInterpretation";
import { Details } from "./Details";

const PRIORITY_STYLES: Record<ReviewPriority, string> = {
  review: "border-amber-200 bg-amber-50 text-amber-900",
  research: "border-sky-200 bg-sky-50 text-sky-900",
  context: "border-slate-200 bg-slate-50 text-slate-600",
};

export function ReviewBadge({ finding }: { finding: FindingInterpretation }) {
  return (
    <span
      className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-medium ${PRIORITY_STYLES[finding.priority]}`}
    >
      {finding.label}
    </span>
  );
}

export function FindingSummary({ finding }: { finding: FindingInterpretation }) {
  return (
    <section aria-label="Finding significance">
      <div className="my-5 max-w-prose space-y-2">
        <ReviewBadge finding={finding} />
        <p className="text-sm leading-6 text-slate-800">{finding.reason}</p>
        {finding.priority === "review" && (
          <p className="text-sm font-medium leading-6 text-amber-900">
            This match alone can’t diagnose a condition. Ask a clinician or genetic counselor to confirm it before
            acting.
          </p>
        )}
      </div>
      <Details label="Evidence and limitations" className="border-t border-slate-200">
        <div className="max-w-prose space-y-3 text-sm leading-6 text-slate-600">
          <div>
            <p className="font-semibold text-slate-900">{finding.matchLabel}</p>
            <p>{finding.evidenceLabel}</p>
            <p className="mt-1">{finding.evidenceDetail}</p>
          </div>
          {finding.limitations.length > 0 && (
            <ul className="list-disc space-y-1 pl-5">
              {finding.limitations.map((limitation) => (
                <li key={limitation}>{limitation}</li>
              ))}
            </ul>
          )}
          <div>
            <p className="font-semibold text-slate-900">Next step</p>
            <p>{finding.nextStep}</p>
          </div>
        </div>
      </Details>
    </section>
  );
}

export function ReviewGuide() {
  return (
    <Details label="How to read matches" className="[&>summary]:w-fit [&>summary]:py-0">
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        <div>
          <p className="font-semibold text-slate-900">Reading order</p>
          <p className="mt-1">
            Priority helps you choose what to read first. It can’t predict disease risk, severity or urgency. SNPedia
            rates how interesting an article is. “Good” and “bad” describe the source’s view of an effect.
          </p>
        </div>
        <div>
          <p className="font-semibold text-slate-900">What matched?</p>
          <p className="mt-1">
            An allele is one version of a DNA sequence. An allele match means a source describes a version in your file.
            It can’t verify test accuracy. A gene or location alone may describe a different version.
          </p>
          <a
            className="mt-1 inline-block text-brand-700 underline underline-offset-2"
            href="https://www.ncbi.nlm.nih.gov/clinvar/docs/review_status/"
            target="_blank"
            rel="noreferrer"
          >
            How ClinVar reviews classifications ↗
          </a>
        </div>
        <div>
          <p className="font-semibold text-slate-900">Limits of the evidence</p>
          <p className="mt-1">
            A rare variant, a predicted effect or uncertain evidence alone can’t establish that a variant causes
            disease. Missing results can’t rule it out. Coverage depends on your file and enabled sources.
          </p>
        </div>
        <div>
          <p className="font-semibold text-slate-900">Health decisions</p>
          <p className="mt-1">
            Inheritance, other variants, family history and symptoms can all matter. Check with a clinician before
            changing medication based on a match.
          </p>
        </div>
      </div>
    </Details>
  );
}
