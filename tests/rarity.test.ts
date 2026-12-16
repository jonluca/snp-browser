import { expect, test } from "bun:test";
import { decodeGnomadPanel } from "../src/data/gnomadPanel";
import sourcePanel from "../src/data/gnomadPanel.json";
import { selectPanelCalls } from "../src/hooks/usePanelCalls";
import type { MatchedSNP, UserGenotype } from "../src/types/snp";
import type { VariantAnnotation } from "../src/types/annotations";
import {
  downloadedFrequencies,
  frequencyBand,
  panelKeys,
  rankPanel,
  rarityCsv,
  type GnomadPanelRecord,
} from "../src/utils/rarity";

const marker: GnomadPanelRecord = {
  rsid: "rs123",
  chromosome: "19",
  positions: { GRCh37: 101, GRCh38: 102 },
  ref: "C",
  alt: "A",
  ac: 2,
  an: 30000,
};
const call: UserGenotype = {
  rsid: "rs123",
  chromosome: "19",
  position: "101",
  genotype: "AC",
  assembly: "GRCh37",
  strand: "plus",
};

function pack(fields: VariantAnnotation["fields"] = {}, extra: Partial<VariantAnnotation> = {}): VariantAnnotation {
  return {
    source: "gnomad",
    id: "freq1",
    scope: "allele",
    title: "Frequency",
    url: "",
    rsid: "rs123",
    chromosome: "19",
    position: 101,
    assembly: "GRCh37",
    ref: "C",
    alt: "A",
    fields: { AC: "2", AN: "30000", FILTER: "PASS", upstreamRelease: "4.1.1 exomes", ...fields },
    ...extra,
  };
}
function matched(frequencies: VariantAnnotation[], user: Partial<UserGenotype> = {}): MatchedSNP {
  return {
    ...call,
    ...user,
    snpData: { rsid: call.rsid, content: "" },
    parsedData: { rsid: call.rsid, rawContent: "" },
    annotationSummary: {
      sources: ["gnomad"],
      alleleCount: frequencies.length,
      count: frequencies.length,
      unresolvedCount: 0,
      genes: [],
      frequencies,
    },
  };
}

test("panel ranks distinct alternate alleles by AC/AN with either build and known reverse orientation", () => {
  const rarer = { ...marker, positions: { GRCh38: 205 }, rsid: "rs55", ac: 3, an: 100000 };
  const rows = rankPanel(
    [marker, rarer],
    [
      { ...call, genotype: "TG", strand: "minus", ref: "G", alt: "T" },
      { ...call, rsid: "RS055", position: "205", assembly: "GRCh38", genotype: "AA" },
    ],
  );
  expect(rows.map((row) => row.rsid)).toEqual(["rs55", "rs123"]);
  expect(rows[0]).toMatchObject({ position: 205, genotype: "AA", frequency: 3 / 100000 });
  expect(rows[1]).toMatchObject({
    position: 101,
    genotype: "TG",
    strand: "minus",
    ref: "C",
    alt: "A",
    frequency: 2 / 30000,
  });
});

test("panel supports an ID-less build-matched VCF and screens conflicts at either ID or coordinate", async () => {
  const vcf = { ...call, rsid: "GRCh37:19:101:C:A", ref: "C", alt: "A" };
  const { ids, loci } = panelKeys([marker]);
  expect(loci).toEqual(["GRCh37:19:101", "GRCh38:19:102"]);
  const calls = await selectPanelCalls([vcf, { ...call, rsid: "rs22", position: "999" }], ids, loci);
  expect(rankPanel([marker], calls)).toHaveLength(1);
  expect(rankPanel([marker], [call, { ...call, alt: "T" }])).toHaveLength(0);
  expect(rankPanel([marker], [call, vcf])).toHaveLength(0); // inconsistent REF metadata
  expect(rankPanel([marker], [call, { ...call, position: "111" }])).toHaveLength(0);
  expect(rankPanel([marker], [call, { ...call, rsid: "rs22", genotype: "AA" }])).toHaveLength(0);
  expect(rankPanel([marker], [call, { ...call, genotype: "--" }])).toHaveLength(0);
  expect(rankPanel([marker], [call], new Set(["rs123"]))).toHaveLength(0);
  expect(rankPanel([marker, marker], [call, { ...call, genotype: "CA" }])).toHaveLength(1);
  expect(rankPanel([marker, { ...marker, ac: 1 }], [call])).toHaveLength(0);
});

test("unknown, unsupported or conflicting allele details are never treated as rare observations", () => {
  const bad: Partial<UserGenotype>[] = [
    { assembly: undefined },
    { strand: "unknown" },
    { chromosome: "X" },
    { position: "102" },
    { rsid: "rs124" },
    { genotype: "CC" },
    { genotype: "--" },
    { genotype: "A." },
    { genotype: "AG" },
    { genotype: "AAC" },
    { ref: "G" },
    { alt: "T" },
    { ref: "C", alt: "C" },
    { alleles: ["A", "A"] },
    { genotype: "AC/AC", alleles: ["AC", "AC"] },
  ];
  for (const row of bad) expect(rankPanel([marker], [{ ...call, ...row }])).toHaveLength(0);
  expect(rankPanel([{ ...marker, positions: { GRCh38: 101 } }], [call])).toHaveLength(0);
});

test("pack ranking requires exact allele, quality PASS and consistent positive integer counts", () => {
  const ok = matched([pack({ AF: "6.66667e-5" })]);
  const result = downloadedFrequencies([ok, ok]);
  expect(result.release).toBe("4.1.1 exomes");
  expect(result.rows).toHaveLength(1);
  expect(result.rows[0]).toMatchObject({ ac: 2, an: 30000, frequency: 2 / 30000 });
  expect(downloadedFrequencies([matched([pack(), pack({ AC: "1" })])]).rows).toHaveLength(0);
  for (const bad of [
    { FILTER: "." },
    { FILTER: "LowQual" },
    { FILTER: null },
    { AC: null },
    { AC: 0 },
    { AC: "3.4" },
    { AC: "-4" },
    { AC: "3,6" },
    { AN: "" },
    { AN: 1 },
    { AN: 0 },
    { AN: Number.MAX_SAFE_INTEGER + 1 },
    { AC: NaN },
    { AF: "0" },
    { AF: "1e300" },
    { AF: "0.03" },
    { AF: "0.000066666,0.01" },
  ])
    expect(downloadedFrequencies([matched([pack(bad)])]).rows).toHaveLength(0);
  for (const bad of [
    { ...ok, ambiguous: true },
    { ...ok, annotationSummary: { ...ok.annotationSummary!, ambiguous: true } },
    matched([pack({}, { scope: "variant" })]),
    matched([pack({}, { source: "gwas" })]),
    matched([pack({}, { position: 102 })]),
    matched([pack({}, { alt: "G" })]),
    matched([pack()], { genotype: "CC" }),
  ])
    expect(downloadedFrequencies([bad]).rows).toHaveLength(0);
});

test("explicit sequence calls need identical REF, ALT and allele boundaries in downloaded frequencies", () => {
  const row = pack({}, { ref: "CT", alt: "C" });
  const user = { genotype: "ct/c", ref: "CT", alt: "C", alleles: ["CT", "C"] };
  expect(downloadedFrequencies([matched([row], user)]).rows).toHaveLength(1);
  for (const extra of [{ alleles: ["C", "T"] }, { ref: "CTT" }, { strand: "minus" as const }, { genotype: "C/C" }])
    expect(downloadedFrequencies([matched([row], { ...user, ...extra })]).rows).toHaveLength(0);
});

test("bands use exact frequencies and CSV preserves sample, strand and counts", () => {
  expect([0.0009999, 0.001, 0.009999, 0.01, 0.049999, 0.05, 1].map(frequencyBand)).toEqual([0, 1, 1, 2, 2, 3, 3]);
  const csv = rarityCsv(rankPanel([marker], [call]), "=example");
  expect(csv).toContain("'=example,rs123,GRCh37,19,101,AC,plus,C,A,2,30000,");
});

test("released panel and consumer agree on one synthetic call per chromosome", async () => {
  const sample = new Map<string, GnomadPanelRecord>();
  const GNOMAD_PANEL = await decodeGnomadPanel(sourcePanel);
  for (const site of GNOMAD_PANEL) {
    if (!sample.has(site.chromosome)) sample.set(site.chromosome, site);
  }
  expect(sample.size).toBeGreaterThan(0);
  const synthetic: UserGenotype[] = [...sample.values()].map((site) => ({
    assembly: "GRCh38",
    chromosome: site.chromosome,
    position: String(site.positions.GRCh38),
    rsid: site.rsid,
    ref: site.ref,
    alt: site.alt,
    genotype: site.chromosome === "Y" ? site.alt : site.ref + site.alt,
    strand: "plus",
  }));
  const { ids, loci } = panelKeys(GNOMAD_PANEL);
  const selected = await selectPanelCalls(synthetic, ids, loci);
  const rows = rankPanel(GNOMAD_PANEL, selected);
  expect(rows.length).toBe(sample.size);
  for (const row of rows) {
    const site = sample.get(row.chromosome)!;
    expect(row.frequency).toBe(site.ac / site.an);
    expect(row.alt).toBe(site.alt);
  }
});
