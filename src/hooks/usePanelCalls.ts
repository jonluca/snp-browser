import { useEffect, useState } from "react";
import type { UserGenotype } from "../types/snp";
import { normalizeAssembly, normalizeChromosome, normalizePosition, normalizeRsid } from "../utils/variantIdentity";

const NO_LOCI: readonly string[] = [];

interface Selection {
  calls: UserGenotype[];
  ids: readonly string[];
  loci: readonly string[];
  rows: UserGenotype[];
}

const idKey = (id: string) => normalizeRsid(id) ?? id.trim().toLowerCase();

interface PanelIndex {
  loci: readonly string[];
  wanted: Set<string>;
  positions: Set<number>;
  sites: Set<string>;
}

// Reopening a view reuses the public index. Personal calls never enter this cache.
const indexes = new WeakMap<readonly string[], PanelIndex>();
const yieldToBrowser = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/**
 * Only select candidates here. Preserve all repeated IDs and calls at the
 * same site so the panel can check build, strand, bases and disagreements.
 * Index the small public panel, never the whole personal file. Yield between
 * slices rather than cloning a potentially multi-million-call file again.
 */
export async function selectPanelCalls(
  calls: UserGenotype[],
  ids: readonly string[],
  loci: readonly string[] = NO_LOCI,
  signal?: AbortSignal,
): Promise<UserGenotype[]> {
  if (!calls.length || signal?.aborted) return [];
  let start = performance.now();
  let index = indexes.get(ids);
  if (index?.loci !== loci) {
    index = { loci, wanted: new Set(), positions: new Set(), sites: new Set() };
    const count = Math.max(ids.length, loci.length);
    for (let i = 0; i < count; i++) {
      if (i < ids.length) index.wanted.add(idKey(ids[i]));
      if (i < loci.length) {
        const site = loci[i];
        index.sites.add(site);
        index.positions.add(Number(site.slice(site.lastIndexOf(":") + 1)));
      }
      if (i % 2048 === 0 && performance.now() - start >= 7) {
        await yieldToBrowser();
        if (signal?.aborted) return [];
        start = performance.now();
      }
    }
    indexes.set(ids, index);
  }
  const { wanted, positions, sites } = index;
  const results: UserGenotype[] = [];
  for (let i = 0; i < calls.length; i++) {
    if (i % 2048 === 0) {
      if (performance.now() - start >= 7) {
        await yieldToBrowser();
        start = performance.now();
      }
      if (signal?.aborted) return [];
    }
    const call = calls[i];
    if (wanted.has(idKey(call.rsid))) {
      results.push(call);
      continue;
    }
    if (!positions.size) continue;
    const position = normalizePosition(call.position);
    if (!position || !positions.has(position)) continue;
    const assembly = normalizeAssembly(call.assembly);
    const chromosome = normalizeChromosome(call.chromosome);
    if (assembly && chromosome && sites.has(`${assembly}:${chromosome}:${position}`)) results.push(call);
  }
  return results;
}

/** Pass stable, module-level panel lists. A null result means the scan is in progress. */
export function usePanelCalls(
  calls: UserGenotype[],
  ids: readonly string[],
  loci: readonly string[] = NO_LOCI,
): UserGenotype[] | null {
  const [selection, setSelection] = useState<Selection>();
  useEffect(() => {
    const controller = new AbortController();
    void selectPanelCalls(calls, ids, loci, controller.signal).then((rows) => {
      if (!controller.signal.aborted) setSelection({ calls, ids, loci, rows });
    });
    return () => controller.abort();
  }, [calls, ids, loci]);

  return selection?.calls === calls && selection.ids === ids && selection.loci === loci ? selection.rows : null;
}
