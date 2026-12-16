import { expect, test } from "bun:test";
import { selectPanelCalls } from "../src/hooks/usePanelCalls";
import type { UserGenotype } from "../src/types/snp";

const site: UserGenotype = { rsid: "rs432", genotype: "GG", chromosome: "2", position: "1000", assembly: "GRCh37" };

test("panel scans preserve duplicated and contradictory calls, including ID-less sites", async () => {
  const sameId = { ...site, rsid: "RS00432", genotype: "GC", position: "1900" };
  const sameLocation = { ...site, rsid: "GRCh37:2:1000:C:G", chromosome: "chr2" };
  const other = { ...site, rsid: "rs496" };
  const file = [
    site,
    sameId,
    sameLocation,
    other,
    { ...other, chromosome: "X" },
    { ...other, assembly: undefined },
    { ...other, assembly: "GRCh38" as const },
  ];
  expect(await selectPanelCalls(file, ["rs432"], ["GRCh37:2:1000"])).toEqual([site, sameId, sameLocation, other]);
  expect(await selectPanelCalls(file, ["rs432"])).toEqual([site, sameId]);
  expect(await selectPanelCalls(file, [])).toEqual([]);
});

test("abandoning an analysis cancels the panel scan", async () => {
  expect(await selectPanelCalls([site], [site.rsid], [], AbortSignal.abort())).toEqual([]);
});
