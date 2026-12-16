import type { GenomeAssembly } from "../types/annotations";
import type { MatchedSNP, UserGenotype } from "../types/snp";
import { getMatchInterpretation, type ReviewPriority } from "./findingInterpretation";
import { userCallIdentity } from "./matchIdentity";
import { normalizeAssembly, normalizeChromosome, normalizePosition } from "./variantIdentity";

// Level 0 is an empty interval and 1 marks a file entry with no matching record.
export const priorityLevel: Record<ReviewPriority, number> = { context: 2, research: 3, review: 4 };

function identity(call: UserGenotype) {
  return userCallIdentity(call) + (call.mitochondrialReference ?? "");
}

const names = [...Array.from({ length: 22 }, (_, i) => String(i + 1)), "X", "Y", "MT"];

// GRC primary chromosome lengths in bp and mitochondrial rCRS (NC_012920.1).
// https://www.ncbi.nlm.nih.gov/grc/human/data?asm=GRCh37.p13
// https://www.ncbi.nlm.nih.gov/grc/human/data?asm=GRCh38.p14
const lengths = {
  GRCh37: [
    249250621, 243199373, 198022430, 191154276, 180915260, 171115067, 159138663, 146364022, 141213431, 135534747,
    135006516, 133851895, 115169878, 107349540, 102531392, 90354753, 81195210, 78077248, 59128983, 63025520, 48129895,
    51304566, 155270560, 59373566, 16569,
  ],
  GRCh38: [
    248956422, 242193529, 198295559, 190214555, 181538259, 170805979, 159345973, 145138636, 138394717, 133797422,
    135086622, 133275309, 114364328, 107043718, 101991189, 90338345, 83257441, 80373285, 58617616, 64444167, 46709983,
    50818468, 156040895, 57227415, 16569,
  ],
};

export type MapBuild = GenomeAssembly | "Unknown";
export type Interval = { start: number; end: number };

export interface ChromosomeTrack {
  name: string;
  length: number;
  indices: number[];
  matched: number;
  bins: Bin[];
}

interface AssemblyMap {
  build: MapBuild;
  total: number;
  tracks: Map<string, ChromosomeTrack>;
}

export interface ChromosomeIndex {
  assemblies: Map<MapBuild, AssemblyMap>;
  positions: Uint32Array;
  findings: Map<number, MatchedSNP[]>;
  levels: Uint8Array;
}

function newAssembly(build: MapBuild): AssemblyMap {
  const tracks = new Map<string, ChromosomeTrack>();
  names.forEach((name, i) => {
    tracks.set(name, { name, length: build === "Unknown" ? 0 : lengths[build][i], indices: [], matched: 0, bins: [] });
  });
  tracks.set("Unplaced", { name: "Unplaced", length: 0, indices: [], matched: 0, bins: [] });
  return { build, total: 0, tracks };
}

const nextTurn = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

// Index file rows rather than cloning the file into another worker. Cooperatively
// yield during scans, including when there are many annotations per chromosome.
export async function buildChromosomeIndex(
  calls: UserGenotype[],
  matches: MatchedSNP[],
  signal?: AbortSignal,
): Promise<ChromosomeIndex | null> {
  if (signal?.aborted) return null;
  const assemblies = new Map<MapBuild, AssemblyMap>();
  const positions = new Uint32Array(calls.length);
  const levels = new Uint8Array(calls.length);
  const findings = new Map<number, MatchedSNP[]>();
  const ids = new Set<string>();
  const byIdentity = new Map<string, { rows: MatchedSNP[]; level: number }>();
  for (let i = 0; i < matches.length; i++) {
    if (i % 3000 === 0) {
      await nextTurn();
      if (signal?.aborted) return null;
    }
    const match = matches[i];
    ids.add(match.rsid.toLowerCase());
    const key = identity(match);
    const level = priorityLevel[getMatchInterpretation(match).priority];
    const group = byIdentity.get(key);
    if (group) {
      group.rows.push(match);
      group.level = Math.max(group.level, level);
    } else byIdentity.set(key, { rows: [match], level });
  }
  const unsorted = new Set<ChromosomeTrack>();
  for (let i = 0; i < calls.length; i++) {
    if (i % 20000 === 0) {
      await nextTurn();
      if (signal?.aborted) return null;
    }
    const call = calls[i];
    const build = normalizeAssembly(call.assembly) ?? "Unknown";
    let assembly = assemblies.get(build);
    if (!assembly) {
      assembly = newAssembly(build);
      assemblies.set(build, assembly);
    }
    assembly.total++;
    const chromosome = normalizeChromosome(call.chromosome);
    const position = normalizePosition(call.position);
    let track = chromosome ? assembly.tracks.get(chromosome) : undefined;
    if (
      !track ||
      !position ||
      position > 0xffffffff ||
      (build !== "Unknown" && position > track.length) ||
      (chromosome === "MT" && call.mitochondrialReference === "unsupported")
    ) {
      track = assembly.tracks.get("Unplaced")!;
    } else {
      if (build === "Unknown") track.length = Math.max(track.length, position);
      if (track.indices.length && position < positions[track.indices[track.indices.length - 1]]) unsorted.add(track);
      positions[i] = position;
    }
    track.indices.push(i);
    const group = ids.has(call.rsid.toLowerCase()) && byIdentity.get(identity(call));
    if (group) {
      track.matched++;
      findings.set(i, group.rows);
      levels[i] = group.level;
    } else levels[i] = 1;
  }
  const index = { assemblies, positions, findings, levels };
  for (const assembly of assemblies.values()) {
    for (const track of assembly.tracks.values()) {
      if (!track.length || !track.indices.length) continue;
      if (unsorted.has(track) || track.indices.length > 100000) {
        await nextTurn();
        if (signal?.aborted) return null;
        if (unsorted.has(track)) track.indices.sort((a, b) => positions[a] - positions[b]);
      }
      track.bins = summarizeRegion(index, track, { start: 1, end: track.length }, 64);
    }
  }
  return index;
}

interface Bin extends Interval {
  count: number;
  matched: number;
  level: number;
}

function lowerBound(index: ChromosomeIndex, track: ChromosomeTrack, position: number) {
  let lo = 0;
  let hi = track.indices.length;
  while (lo < hi) {
    const mid = lo + Math.floor((hi - lo) / 2);
    if (index.positions[track.indices[mid]] < position) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function summarizeRegion(
  index: ChromosomeIndex,
  track: ChromosomeTrack,
  { start, end }: Interval,
  limit: number,
): Bin[] {
  const span = end - start + 1;
  const n = Math.min(span, limit);
  let cursor = lowerBound(index, track, start);
  return Array.from({ length: n }, (_, i) => {
    const left = start + Math.floor((i * span) / n);
    const right = start + Math.floor(((i + 1) * span) / n) - 1;
    const first = cursor;
    let matched = 0;
    let level = 0;
    while (cursor < track.indices.length && index.positions[track.indices[cursor]] <= right) {
      const rowLevel = index.levels[track.indices[cursor++]];
      if (rowLevel > 1) matched++;
      if (rowLevel > level) level = rowLevel;
    }
    return { start: left, end: right, count: cursor - first, matched, level };
  });
}

export type MapFilter = "all" | "matched" | ReviewPriority;
export function regionRows(index: ChromosomeIndex, track: ChromosomeTrack, region: Interval, filter: MapFilter) {
  const start = track.length ? lowerBound(index, track, region.start) : 0;
  const end = track.length ? lowerBound(index, track, region.end + 1) : track.indices.length;
  if (filter === "all" && start === 0 && end === track.indices.length) return track.indices;
  const rows: number[] = [];
  for (let i = start; i < end; i++) {
    const row = track.indices[i];
    const level = index.levels[row];
    if (filter === "all" || (filter === "matched" ? level >= 2 : level === priorityLevel[filter])) rows.push(row);
  }
  return rows;
}

export function moveRegion(region: Interval, length: number, action: "left" | "right" | "out"): Interval {
  const width = region.end - region.start + 1;
  const newWidth = action === "out" ? Math.min(width * 4, length) : width;
  const offset = action === "out" ? -Math.floor((newWidth - width) / 2) : action === "left" ? -width : width;
  const start = Math.max(1, Math.min(length - newWidth + 1, region.start + offset));
  return { start, end: start + newWidth - 1 };
}
