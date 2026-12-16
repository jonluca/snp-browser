import { expect, test } from "bun:test";
import type { UserGenotype, MatchedSNP } from "../src/types/snp";
import { buildChromosomeIndex, moveRegion, regionRows, summarizeRegion } from "../src/utils/chromosomeMap";

const call = (position: number, overrides: Partial<UserGenotype> = {}): UserGenotype => ({
  rsid: "rs" + position,
  chromosome: "1",
  position: String(position),
  assembly: "GRCh37",
  strand: "plus",
  genotype: "AA",
  ...overrides,
});
const match = (user: UserGenotype): MatchedSNP => ({
  ...user,
  snpData: { rsid: user.rsid, content: "" },
  parsedData: { rsid: user.rsid, rawContent: "" },
});

test("separates builds, canonicalizes chromosome names and keeps unsupported entries accessible", async () => {
  const calls = [
    call(249250621),
    call(249250622),
    call(248956422, { assembly: "GRCh38", chromosome: "chr1" }),
    call(248956423, { assembly: "GRCh38" }),
    call(0),
    call(10, { chromosome: "chr1_KI270706v1_random" }),
    call(4, { chromosome: "chrM", mitochondrialReference: "unsupported" }),
    call(16569, { chromosome: "chrM", mitochondrialReference: "rCRS" }),
    call(25, { assembly: undefined, chromosome: "chrX" }),
    call(100, { assembly: undefined, chromosome: "X" }),
    call(30, { assembly: undefined, chromosome: "X" }),
    call(30, { assembly: undefined, chromosome: "Y" }),
    call(4294967297, { assembly: undefined }),
  ];
  const result = (await buildChromosomeIndex(calls, []))!;
  const old = result.assemblies.get("GRCh37")!;
  expect(old.tracks.get("1")?.indices).toEqual([0]);
  expect(old.tracks.get("MT")?.indices).toEqual([7]);
  const unplaced = old.tracks.get("Unplaced")!;
  expect(regionRows(result, unplaced, { start: 1, end: 0 }, "all")).toEqual([1, 4, 5, 6]);
  expect(result.assemblies.get("GRCh38")!.tracks.get("1")!.indices).toEqual([2]);
  expect(result.assemblies.get("GRCh38")!.tracks.get("Unplaced")!.indices).toEqual([3]);
  const unknown = result.assemblies.get("Unknown")!;
  expect(unknown.tracks.get("X")!.length).toBe(100);
  expect(unknown.tracks.get("X")!.indices).toEqual([8, 10, 9]);
  expect(unknown.tracks.get("Y")!.length).toBe(30);
  expect(unknown.tracks.get("Unplaced")!.indices).toEqual([12]);
  expect([...result.assemblies.values()].reduce((sum, item) => sum + item.total, 0)).toBe(calls.length);
});

test("maps exact user call identities, keeps separate records and counts a matching entry once", async () => {
  const user = call(11);
  const calls = [
    user,
    call(11, { strand: "minus" }),
    call(11, { genotype: "--" }),
    call(12, { rsid: user.rsid }),
    call(11, { assembly: "GRCh38" }),
    call(11, { alleles: ["A", "A"] }),
    call(11, { rsid: "RS11" }),
  ];
  const background = match(user);
  const review: MatchedSNP = {
    ...match(user),
    annotationSummary: {
      count: 1,
      alleleCount: 1,
      unresolvedCount: 0,
      sources: ["clinvar"],
      genes: [],
      interpretation: { clinvarPathogenic: 1 },
    },
  };
  const result = (await buildChromosomeIndex(calls, [background, review]))!;
  const track = result.assemblies.get("GRCh37")!.tracks.get("1")!;
  expect(result.findings.size).toBe(2);
  expect(result.findings.get(0)?.[0]).toBe(background);
  expect(result.findings.get(0)?.[1]).toBe(review);
  expect(track.matched).toBe(2);
  const region = { start: 11, end: 11 };
  expect(regionRows(result, track, region, "all")).toEqual([0, 1, 2, 5, 6]);
  expect(regionRows(result, track, region, "review")).toEqual([0, 6]);
  expect(regionRows(result, track, region, "matched")).toEqual([0, 6]);
  expect(regionRows(result, track, region, "context")).toEqual([]);
  expect(summarizeRegion(result, track, region, 10)).toEqual([{ start: 11, end: 11, count: 5, matched: 2, level: 4 }]);
});

test("buckets cover both endpoints exactly once, retain duplicates and leave the input order untouched", async () => {
  const calls = [12, 4, 5, 2, 8, 9, 13, 5].map((position) => call(position));
  const result = (await buildChromosomeIndex(calls, [match(calls[4])]))!;
  const track = result.assemblies.get("GRCh37")!.tracks.get("1")!;
  expect(calls[0].position).toBe("12");
  expect(summarizeRegion(result, track, { start: 3, end: 12 }, 3)).toEqual([
    { start: 3, end: 5, count: 3, matched: 0, level: 1 },
    { start: 6, end: 8, count: 1, matched: 1, level: 2 },
    { start: 9, end: 12, count: 2, matched: 0, level: 1 },
  ]);
  expect(regionRows(result, track, { start: 3, end: 12 }, "all")).toEqual([1, 2, 7, 4, 5, 0]);
  expect(regionRows(result, track, { start: 6, end: 7 }, "all")).toEqual([]);
  expect(track.bins.reduce((n, b) => n + b.count, 0)).toBe(calls.length);
});

test("pan and zoom stay inside the chromosome and preserve inclusive widths", () => {
  expect(moveRegion({ start: 1, end: 10 }, 95, "left")).toEqual({ start: 1, end: 10 });
  expect(moveRegion({ start: 81, end: 90 }, 95, "right")).toEqual({ start: 86, end: 95 });
  expect(moveRegion({ start: 5, end: 5 }, 95, "out")).toEqual({ start: 4, end: 7 });
  expect(moveRegion({ start: 1, end: 1 }, 95, "out")).toEqual({ start: 1, end: 4 });
  expect(moveRegion({ start: 95, end: 95 }, 95, "out")).toEqual({ start: 92, end: 95 });
  expect(moveRegion({ start: 12, end: 50 }, 95, "out")).toEqual({ start: 1, end: 95 });
});

test("indexing empty and canceled uploads doesn't publish stale positions", async () => {
  expect((await buildChromosomeIndex([], []))?.assemblies.size).toBe(0);
  const controller = new AbortController();
  const pending = buildChromosomeIndex([call(10)], [], controller.signal);
  controller.abort();
  expect(await pending).toBeNull();
});
