import type { FindingInterpretation, ReviewPriority } from "../utils/findingInterpretation";

const PRIORITY_STYLES: Record<ReviewPriority, string> = {
  review: "border-amber-200 bg-amber-50 text-amber-900",
  research: "border-sky-200 bg-sky-50 text-sky-900",
  context: "border-slate-200 bg-slate-50 text-slate-600",
};

export function ReviewBadge({ finding }: { finding: FindingInterpretation }) {
  return (
    <span
      className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold ${PRIORITY_STYLES[finding.priority]}`}
    >
      {finding.label}
    </span>
  );
}

export function FindingSummary({ finding }: { finding: FindingInterpretation }) {
  return (
    <section aria-label="Finding significance" className="my-5 overflow-hidden rounded-xl border border-slate-200">
      <div className={`border-b px-4 py-4 ${PRIORITY_STYLES[finding.priority]}`}>
        <p className="text-[10px] font-semibold uppercase tracking-wider">How much attention does this need?</p>
        <h4 className="mt-1 text-base font-semibold">{finding.label}</h4>
        <p className="mt-2 text-sm leading-6">{finding.reason}</p>
      </div>
      <dl className="grid gap-4 bg-white p-4 sm:grid-cols-2">
        <div>
          <dt className="text-[11px] font-medium text-slate-500">Does the evidence match your call?</dt>
          <dd className="mt-1 text-sm font-semibold text-slate-900">{finding.matchLabel}</dd>
        </div>
        <div>
          <dt className="text-[11px] font-medium text-slate-500">What supports it?</dt>
          <dd className="mt-1 text-sm font-semibold text-slate-900">{finding.evidenceLabel}</dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="sr-only">Evidence context</dt>
          <dd className="text-xs leading-5 text-slate-600">{finding.evidenceDetail}</dd>
        </div>
      </dl>
      <div className="border-t border-slate-100 bg-slate-50 px-4 py-4">
        <p className="text-xs font-semibold text-slate-900">A useful next step</p>
        <p className="mt-1 text-sm leading-6 text-slate-700">{finding.nextStep}</p>
        {finding.limitations.length > 0 && (
          <ul className="mt-3 list-disc space-y-1 pl-4 text-xs leading-5 text-slate-500">
            {finding.limitations.map((limitation) => (
              <li key={limitation}>{limitation}</li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

export function ReviewGuide() {
  return (
    <details className="text-xs leading-5 text-slate-600 open:w-full">
      <summary className="cursor-pointer font-medium text-brand-700 hover:underline">How to read these results</summary>
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        <div>
          <p className="font-semibold text-slate-900">Attention is different from risk</p>
          <p className="mt-1">
            The review order helps you decide what to read first. It does not calculate disease likelihood, severity, or
            urgency. SNPedia magnitude measures editorial interest; “good” and “bad” describe the source’s reported
            association. Untested or unannotated variants are outside this view.
          </p>
        </div>
        <div>
          <p className="font-semibold text-slate-900">Check the match and the evidence</p>
          <p className="mt-1">
            A matching allele connects a reference to your call; it does not validate the DNA test. A gene or variant
            reference alone may not describe your genotype. ClinVar review status describes the review behind a
            classification.
          </p>
          <a
            className="mt-1 inline-block text-brand-700 underline underline-offset-2"
            href="https://www.ncbi.nlm.nih.gov/clinvar/docs/review_status/"
            target="_blank"
            rel="noreferrer"
          >
            Understanding ClinVar review status ↗
          </a>
        </div>
        <div>
          <p className="font-semibold text-slate-900">Unknown means unknown</p>
          <p className="mt-1">
            Conflicting or uncertain findings cannot establish a harmful effect. A rare variant or a predicted
            consequence alone does not show that it causes disease.
          </p>
        </div>
        <div>
          <p className="font-semibold text-slate-900">Your context matters</p>
          <p className="mt-1">
            Clinical interpretation can depend on inheritance, other variants, family history, and symptoms. Medication
            findings may need a complete genotype and professional interpretation before they can guide treatment.
          </p>
        </div>
      </div>
    </details>
  );
}
