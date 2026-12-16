import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { DNASuggestions } from "../src/components/DNASuggestions";
import { TRAIT_RULES } from "../src/data/traitRules";
import { analyzeTraits } from "../src/utils/traitAnalysis";
import { analyzeHaplogroups } from "../src/utils/haplogroupAnalysis";
import type { UserGenotype } from "../src/types/snp";

function renderOverview(calls: UserGenotype[]) {
  return renderToStaticMarkup(
    <DNASuggestions
      analysis={analyzeTraits(calls)}
      haplogroups={analyzeHaplogroups(calls)}
      packs={[]}
      onReferences={() => {}}
      onSelect={() => {}}
    />,
  );
}

const marker: UserGenotype = {
  rsid: "rs4988235",
  chromosome: "2",
  position: "136608646",
  assembly: "GRCh37",
  strand: "plus",
  genotype: "AG",
};

test("the first reading is short, with the marker and citations inside the expandable result", () => {
  const html = renderOverview([marker]);
  const trait = analyzeTraits([marker]).results.find((row) => row.rsid === marker.rsid)!;
  const firstSummary = html.slice(html.indexOf("<summary"), html.indexOf("</summary>"));
  expect(firstSummary).toContain("Lactose digestion");
  expect(firstSummary).toContain(trait.prediction!.summary);
  expect(firstSummary).not.toContain(marker.rsid);
  expect(firstSummary).not.toContain(trait.prediction!.description);
  expect(html).not.toMatch(/<details[^>]*\sopen[= >]/);
  const body = html.slice(html.indexOf("</summary>"), html.indexOf("</details>"));
  expect(body).toContain(marker.rsid);
  expect(body).toContain(trait.prediction!.description);
  expect(body).toContain("Evidence and limitations");
  expect(body).toContain(trait.evidence.citations[0].url);
  expect(body).toContain(trait.mappingUrl);
  expect(html).toContain("Family lines");
  expect(html).toContain("Export haplogroups");
  expect(html).toContain("Export traits");
});

test("unavailable results are grouped and explain why a trait was skipped", () => {
  for (const [calls, reason] of [
    [[], "Not in this file"],
    [[{ ...marker, strand: "unknown" }], "Cannot interpret"],
    [[marker, { ...marker, genotype: "GG" }], "Conflicting calls"],
  ] as const) {
    const html = renderOverview([...calls]);
    expect(html).toContain(`Traits without estimates (${TRAIT_RULES.length})`);
    expect(html.indexOf("Traits without estimates")).toBeLessThan(html.indexOf("Lactose digestion"));
    expect(html).toContain(reason);
    expect(html).not.toContain("Linked variant absent");
  }
});

test("every curated outcome has a short reading, including mixed and absent markers", () => {
  for (const rule of TRAIT_RULES) {
    for (const outcome of Object.values(rule.outcomes)) {
      expect(outcome.summary.trim().length).toBeGreaterThan(0);
      expect(outcome.summary.length).toBeLessThanOrEqual(45);
    }
  }
  const html = renderOverview([{ ...marker, genotype: "GG" }]);
  expect(html).toContain("Linked variant absent");
  expect(html).toContain("does not establish lactose intolerance");
});
