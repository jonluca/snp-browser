import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { decodeGnomadPanel } from "../src/data/gnomadPanel";
import gnomad from "../src/data/gnomadPanel.json";
import gtexData from "../src/data/expression/gtex.json";
import catalogue from "../src/data/expression/eqtl.json";
import { decodeGTEx, expressionCall } from "../src/utils/expression";
import { scanPopulations } from "../src/utils/populations";
import { FREQUENCY_BANDS, frequencyBand, rankPanel } from "../src/utils/rarity";
import { matchHistory, type HistoryPanel } from "../src/utils/clinVarHistory";
import { analyzeArchaicMarkers } from "../src/utils/archaicAnalysis";
import { createDemoFile } from "../src/data/demoGenome";
import { parseFileBlobWithDetection } from "../src/workers/fileParsing";
import { analyzeTraits } from "../src/utils/traitAnalysis";
import { analyzeHaplogroups } from "../src/utils/haplogroupAnalysis";
import { analyzeCombinations } from "../src/utils/markerCombinations";
import { researchTopics } from "../src/utils/researchTopics";
import { compareAadr } from "../src/utils/aadr";
import { ambiguousCallIds } from "../src/utils/callAmbiguity";

test("the example exercises real import, all trait cards, research topics and ancient comparisons", async () => {
  const parsed = await parseFileBlobWithDetection(createDemoFile(), () => undefined);
  expect(parsed.assembly).toBe("GRCh37");
  expect(parsed.errors).toEqual([]);
  const calls = parsed.genotypes;
  const ids = new Set(calls.map((row) => row.rsid));
  expect(ids.size).toBe(calls.length);
  expect(ambiguousCallIds(calls).size).toBe(0);
  expect(new Set(calls.map((row) => row.chromosome)).size).toBeGreaterThanOrEqual(22);
  const traits = analyzeTraits(calls);
  expect(traits.summary.matched).toBe(traits.summary.total);
  for (const panel of analyzeCombinations(calls)) expect(panel.verified).toBe(panel.rows.length);
  for (const result of analyzeHaplogroups(calls).results) expect(result.status).toBe("predicted");
  for (const topic of researchTopics) {
    expect(topic.markers.some((marker) => ids.has(marker.rsid))).toBe(true);
  }
  expect(compareAadr(calls, 0).filter((row) => row.status === "Same pair").length).toBeGreaterThan(0);
});

test("the example contains verified calls across the bundled public panels", async () => {
  const { genotypes: calls } = await parseFileBlobWithDetection(createDemoFile(), () => undefined);
  for (const region of analyzeArchaicMarkers(calls)) expect(region.comparable).toBe(region.markers.length);
  expect(scanPopulations(calls).results.filter((row) => row.status === "matched").length).toBeGreaterThan(5);
  for (const source of [decodeGTEx(gtexData), catalogue]) {
    const site = source.rows.find((row) => row.rsid === "rs12740374")!;
    expect(expressionCall(site, calls)).toMatchObject({ status: "verified", genotype: "GT" });
  }
  const panel = await decodeGnomadPanel(gnomad);
  const ranked = rankPanel(panel, calls);
  expect(new Set(ranked.map((row) => frequencyBand(row.frequency))).size).toBe(FREQUENCY_BANDS.length);
  const history: HistoryPanel[] = JSON.parse(
    gunzipSync(readFileSync(new URL("../src/data/clinvar-history.bin", import.meta.url))).toString(),
  );
  expect(
    matchHistory(history[0].records, calls).some((row) => row.rsid === "rs121965046" && row.status === "allele"),
  ).toBe(true);
});
