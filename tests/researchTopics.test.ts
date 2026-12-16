import { expect, test } from "bun:test";
import {
  indexTopicCalls,
  researchTopics,
  topicMarkerIds,
  topicResults,
  topicSource,
} from "../src/utils/researchTopics";
import { selectPanelCalls } from "../src/hooks/usePanelCalls";
import type { UserGenotype } from "../src/types/snp";

const coffee = researchTopics.find((topic) => topic.id === "coffee")!;
const marker: UserGenotype = {
  rsid: "rs1260326",
  chromosome: "2",
  position: "27508073",
  genotype: "CT",
  strand: "plus",
  assembly: "GRCh38",
};

test("pinned topic pack counts association rows, studies, publications and distinct rsIDs separately", () => {
  expect(topicSource.sourceRelease).toEqual("Curated association file 2026-09-04");
  expect(topicSource.licenseUrl).toBe("https://www.ebi.ac.uk/about/terms-of-use/");
  expect(
    researchTopics.map(({ id, associations, studies, papers, markers }) => [
      id,
      associations,
      studies,
      papers,
      markers.length,
    ]),
  ).toEqual([
    ["chronotype", 581, 8, 5, 539],
    ["coffee", 210, 15, 13, 179],
    ["sleep", 565, 18, 11, 476],
    ["mosquito", 581, 4, 1, 456],
  ]);
  expect(topicMarkerIds.length).toEqual(1647);
  for (const topic of researchTopics) {
    const evidence = topic.markers.flatMap((m) => m.evidence);
    expect(evidence.some((row) => row.pmid === topic.pmid)).toBeTrue();
    expect(
      evidence.every(
        (row) =>
          /^GCST[0-9]+$/.test(row.study) && /^\d+$/.test(row.pmid) && row.p && row.paper && row.trait && row.sample,
      ),
    ).toBeTrue();
  }
});

test("file overlap uses explicit IDs only and preserves disagreements without deciding an effect allele", async () => {
  const subset = await selectPanelCalls(
    [marker, { ...marker, rsid: "RS01260326", genotype: "TC" }, { ...marker, rsid: "GRCh38:2:27508073:C:T" }],
    topicMarkerIds,
  );
  expect(subset).toHaveLength(2);
  const byId = indexTopicCalls(subset);
  expect(byId.size).toBe(1);
  expect(byId.get("rs1260326")).toBe(marker);
  expect(topicResults(coffee, byId, "", false)[0].rsid).toBe("rs1260326");
  const conflicting = indexTopicCalls([...subset, { ...marker, genotype: "CC" }, marker]);
  expect(conflicting.get("rs1260326")).toBeNull();
  expect(topicResults(coffee, conflicting, "", true).map((item) => item.rsid)).toEqual(["rs1260326"]);
  expect(topicResults(coffee, new Map(), "", true)).toEqual([]);
});

test("discovery by marker, gene, paper or study works without a file and retains all source rows", () => {
  const rows = topicResults(coffee, new Map(), " Rs1260326 ", false);
  expect(rows).toHaveLength(1);
  const row = rows[0];
  expect(row.evidence.length).toBeGreaterThan(1);
  expect(row.evidence.every((record) => !("alt" in record) && !("riskAllele" in record))).toBeTrue();
  for (const term of ["gckr", row.evidence[0].study, row.evidence[0].pmid, row.evidence[0].author]) {
    expect(topicResults(coffee, new Map(), term, false)).toContain(row);
  }
  expect(topicResults(coffee, new Map(), "mosquito", false)).toEqual([]);
});

test("the same marker and study can have multiple analyses, even with the same P value", () => {
  const topic = researchTopics.find((row) => row.id === "chronotype")!;
  const marker = topic.markers.find((row) => row.rsid === "rs35333999")!;
  const analyses = marker.evidence.filter((row) => row.study === "GCST003453");
  expect(analyses.map((row) => row.context)).toEqual(["", "(conditioned on rs11895698)"]);
  expect(new Set(analyses.map((row) => row.p)).size).toBe(1);
});
