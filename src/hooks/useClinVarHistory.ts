import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import archiveUrl from "../data/clinvar-history.bin?url";
import type { UserGenotype } from "../types/snp";
import { historySites, matchHistory, type HistoryPanel } from "../utils/clinVarHistory";
import { usePanelCalls } from "./usePanelCalls";

const NO_CALLS: UserGenotype[] = [];
const NO_SITES: string[] = [];

async function loadPanel() {
  // One static public file per app version, included in the offline cache.
  const response = await fetch(archiveUrl, { credentials: "omit" });
  if (!response.ok || !response.body) throw new Error("Archive unavailable");
  const body = response.body.pipeThrough(new DecompressionStream("gzip"));
  const panels: HistoryPanel[] = await new Response(body).json();
  const periods = panels.map(({ from, to }) => `${from} to ${to}`);
  // Scan the file once for all intervals, even when changing dates.
  return { panels, periods, ...historySites(panels.flatMap((panel) => panel.records)) };
}

export function useClinVarHistory(calls: UserGenotype[], period: number) {
  // Only the public comparison is stored in the shared query cache.
  const { data, isError } = useQuery({ queryKey: ["clinvar-history", archiveUrl], queryFn: loadPanel });
  const selected = usePanelCalls(data ? calls : NO_CALLS, data?.ids ?? NO_SITES, data?.loci ?? NO_SITES);
  return useMemo(() => {
    if (isError) return { status: "error" } as const;
    if (!data || !selected) return { status: "loading" } as const;
    const panel = data.panels[period];
    return {
      status: "ready",
      periods: data.periods,
      from: panel.from,
      to: panel.to,
      total: panel.records.length,
      rows: matchHistory(panel.records, selected),
    } as const;
  }, [data, isError, selected, period]);
}
