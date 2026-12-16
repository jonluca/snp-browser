import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { twMerge } from "tailwind-merge";

export function Details({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <details className={twMerge("[&[open]>summary>svg]:rotate-90 min-w-0 text-sm leading-6 text-slate-600", className)}>
      <summary className="flex cursor-pointer list-none items-center gap-1.5 py-2.5 font-medium text-brand-700 hover:text-brand-600 [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 transition-transform" />
        {label}
      </summary>
      <div className="min-w-0 pb-3">{children}</div>
    </details>
  );
}
