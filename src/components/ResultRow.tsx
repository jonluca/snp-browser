import type { ReactNode } from "react";
import { ChevronDown, type LucideIcon } from "lucide-react";

/** Keep the same reading order in the main list and in narrow side panels. */
export function ResultRow({
  icon: Icon,
  color = "bg-brand-50 text-brand-700",
  title,
  result,
  children,
}: {
  icon: LucideIcon;
  color?: string;
  title: string;
  result: string;
  children: ReactNode;
}) {
  return (
    <details className="@container group/row min-w-0">
      <summary className="flex cursor-pointer list-none items-center gap-3 rounded-lg px-4 py-3 hover:bg-slate-50 focus-visible:-outline-offset-2 @lg:px-5 [&::-webkit-details-marker]:hidden">
        <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${color}`}>
          <Icon className="size-[18px]" aria-hidden="true" />
        </span>
        <span className="grid min-w-0 flex-1 items-center gap-x-3 gap-y-0.5 text-sm leading-5 @lg:grid-cols-[40%_1fr] @lg:text-[15px]">
          <span className="font-semibold text-slate-950">{title}</span>
          <span className="text-slate-600">{result}</span>
        </span>
        <ChevronDown
          className="size-4 shrink-0 text-slate-500 transition-transform group-open/row:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <div className="px-4 pb-2 text-sm leading-6 text-slate-600 @lg:pr-10 @lg:pl-[68px]">{children}</div>
    </details>
  );
}
