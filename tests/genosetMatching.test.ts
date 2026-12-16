import { expect, test } from "bun:test";
import initSqlJs from "sql.js";
import type { MatchedSNP } from "../src/types/snp";
import { matchGenosets } from "../src/workers/genosetMatching";

function match(id?: string, position = "100"): MatchedSNP {
  const rsid = id?.split("(")[0] ?? "rs9";
  return {
    rsid,
    chromosome: "1",
    position,
    genotype: "ag",
    snpData: { rsid, content: "" },
    genotypeData: id ? { id, snp_id: rsid, genotype: "ag", content: "" } : undefined,
    parsedData: { rsid, rawContent: "" },
  };
}

test("genosets retain full case-insensitive labels, source order and last call per exact ID", async () => {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  try {
    db.run("CREATE TABLE genosets (id TEXT, content TEXT, scraped_at TEXT)");
    const pages = [
      "{{Genoset|magnitude=2|summary=First}} [[RS1(A;G)]] rs1(a;g) [[i42(T;T)]]",
      "rs1(A;A) rs10(A;G) rs9(A;G)",
      "rs2_(DEL;ACT) UnUsUaL [[rs1(a;g)]]",
    ];
    pages.forEach((text, i) => db.run("INSERT INTO genosets VALUES (?, ?, NULL)", [`gs${i}`, text]));
    const calls = [
      match("i42(t;t)"),
      match("rs1(A;G)"),
      match("unusual"),
      match("rs2_(del;act)"),
      match("rs1(A;G)", "200"),
      match("RS1(a;g)"),
      match(),
    ];
    const progress: [number, number][] = [];
    const results = matchGenosets(db, calls, (current, total) => progress.push([current, total]));
    expect(results.map((result) => result.genoset.id)).toEqual(["gs0", "gs2"]);
    expect(results[0].matchedGenotypes).toEqual([calls[0], calls[4], calls[5]]);
    expect(results[1].matchedGenotypes).toEqual([calls[4], calls[2], calls[3], calls[5]]);
    expect(results[0].parsedData).toMatchObject({ summary: "First", magnitude: 2 });
    expect(progress.at(-1)).toEqual([3, 3]);
    expect(matchGenosets(db, [match()], () => {})).toEqual([]);
  } finally {
    db.close();
  }
});
