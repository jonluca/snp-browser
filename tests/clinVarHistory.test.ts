import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import type { UserGenotype } from "../src/types/snp";
import { historySites, matchHistory, type HistoryPanel } from "../src/utils/clinVarHistory";
import { selectPanelCalls } from "../src/hooks/usePanelCalls";

const panels: HistoryPanel[] = JSON.parse(
  gunzipSync(readFileSync(new URL("../src/data/clinvar-history.bin", import.meta.url))).toString(),
);
const [panel] = panels;
const record = panel.records.find((row) => row.variationId === 160)!;
const call: UserGenotype = {
  rsid: "rs121965046",
  assembly: "GRCh37",
  chromosome: "10",
  position: "126092404",
  strand: "plus",
  genotype: "CT",
};

test("bundled ClinVar comparison preserves dates, stable keys and explicit changes", () => {
  expect(panels.map(({ from, to }) => [from, to])).toEqual([
    ["2025-12-04", "2026-12-03"],
    ["2026-09-03", "2026-12-03"],
    ["2025-12-04", "2026-09-03"],
  ]);
  expect(record).toMatchObject({
    rsid: call.rsid,
    rcv: "RCV000000183",
    chromosome: "10",
    position37: 126092404,
    position38: 124403835,
    ref: "T",
    alt: "C",
    before: "Pathogenic",
    after: "Uncertain significance",
    reviewBefore: "no assertion criteria provided",
    reviewAfter: "criteria provided, single submitter",
  });
  for (const panel of panels) {
    expect(new Set(panel.records.map((row) => row.variationId)).size).toBe(panel.records.length);
    expect(
      panel.records.every(
        (row) =>
          (row.before !== row.after || row.reviewBefore !== row.reviewAfter) &&
          !/[;|]/.test(row.condition) &&
          /^RCV\d+$/.test(row.rcv) &&
          /^rs\d+$/.test(row.rsid) &&
          row.position37 > 0 &&
          row.position38 > 0 &&
          row.ref !== row.alt &&
          /^[ACGT]{2}$/.test(row.ref + row.alt),
      ),
    ).toBe(true);
    expect(panel.records.some((row) => row.before === row.after)).toBe(true);
  }
});

test("changing endpoints only shows records that differ between those two releases", () => {
  expect(panels.map(({ records }) => records.length)).toEqual([5311, 1555, 4277]);
  const hits = panels.map(({ records }) => matchHistory(records, [call]).map((row) => row.variationId));
  expect(hits).toEqual([[160], [160], []]);
});

test("same forward allele matches across builds, reverse strand and an ID-less VCF", async () => {
  const { ids, loci } = historySites([record]);
  for (const edit of [
    {},
    { strand: "minus", genotype: "AG" },
    {
      rsid: "GRCh38:10:124403835:T:C",
      assembly: "GRCh38",
      chromosome: "chr10",
      position: "124403835",
      ref: "T",
      alt: "C",
    },
  ] as Partial<UserGenotype>[]) {
    const input = { ...call, ...edit };
    const selected = await selectPanelCalls([input, input], ids, loci);
    expect(matchHistory([record], selected).map((result) => result.status)).toEqual(["allele"]);
  }
});

test("uncertain identity and contradictory duplicates do not yield history matches", () => {
  for (const edit of [
    { strand: "unknown" },
    { position: "126092405" },
    { rsid: "rs99" },
    { assembly: undefined },
    { assembly: "GRCh38" },
    { ref: "A" },
    { genotype: "--" },
    { rsid: "i123" },
  ] as Partial<UserGenotype>[]) {
    expect(matchHistory([record], [{ ...call, ...edit }])[0].status).toBe("unresolved");
  }
  const different = { ...call, genotype: "TT" };
  expect(matchHistory([record], [different])[0].status).toBe("locus");
  for (const conflict of [different, { ...different, rsid: "rs99" }, { ...different, position: "123" }]) {
    expect(matchHistory([record], [call, conflict])[0].status).toBe("unresolved");
    expect(matchHistory([record], [conflict, call])[0].status).toBe("unresolved");
  }
  expect(matchHistory([record], [{ ...call, rsid: "rs100", position: "200" }])).toEqual([]);
});
