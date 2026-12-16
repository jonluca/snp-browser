import { expect, test } from "bun:test";
import { proxy, wrap } from "comlink";
import { createDemoFile } from "../src/data/demoGenome";
import type { CompareFilesApi } from "../src/workers/compareFiles.worker";
import type { UserGenotype } from "../src/types/snp";
import { compareFiles, PAGE_SIZE } from "../src/utils/fileComparison";
import { parseFileBlobWithDetection } from "../src/workers/fileParsing";

function call(n: number, overrides: Partial<UserGenotype> = {}): UserGenotype {
  return {
    rsid: `rs${n}`,
    chromosome: "1",
    position: String(100 + n),
    genotype: "ag",
    assembly: "GRCh37",
    strand: "plus",
    ...overrides,
  };
}
const all = { status: "all", offset: 0, search: "" } as const;

test("dedicated comparison worker accepts batches, processes the second demo and serves filtered pages", async () => {
  const worker = new Worker(new URL("../src/workers/compareFiles.worker.ts", import.meta.url));
  try {
    const api = wrap<CompareFilesApi>(worker);
    const first = await parseFileBlobWithDetection(createDemoFile(), () => {});
    await api.append(first.genotypes.slice(0, 5));
    await api.append(first.genotypes.slice(5));
    const result = await api.compare(
      createDemoFile(true),
      proxy(() => {}),
    );
    expect(result.counts.same).toBeGreaterThan(0);
    expect(result.counts.first).toBeGreaterThan(0);
    expect(result.counts.second).toBeGreaterThan(0);
    const data = await api.page({ ...all, status: "different" });
    expect(data.total).toBeGreaterThan(0);
    expect(data.total).toEqual(result.counts.different);
    expect(data.rows.every((row) => row.status === "different")).toBe(true);
  } finally {
    worker.terminate();
  }
});

test("joins by supported site or ID, normalizes strand and ordering, counts only comparable calls", () => {
  const first = [call(1, { ref: "A" }), call(2), call(3), call(4), call(5)];
  const second = [
    call(1, { genotype: "CT", strand: "minus", ref: "T", rsid: "RS0001", position: "00101", chromosome: "chr01" }),
    call(2, { genotype: "ga", phased: true, rsid: "GRCh37:1:102:A:G", ref: "A" }),
    call(3, { genotype: "gg" }),
    call(5, { genotype: "--" }),
    call(6),
  ];
  const result = compareFiles(first, second);
  expect(result.summary.counts).toEqual({ same: 2, different: 1, first: 1, second: 1, unresolved: 1 });
  expect(result.summary.total).toBe(6);
  expect(result.page({ ...all, status: "different" }).rows[0].left[0]).toEqual(call(3));
  expect(result.page({ ...all, status: "same", search: "RS0001" }).total).toBe(1);
  expect(result.page({ ...all, search: "1:104" }).rows[0].status).toBe("first");
  expect(result.page({ ...all, search: "rs6" }).rows[0].status).toBe("second");
  expect(result.page(all).total).toBe(6);
  expect(second[0].genotype).toBe("CT");
});

test("rejects uncertain identity, sequence calls, no calls and incompatible ploidy", () => {
  const cases: Partial<UserGenotype>[] = [
    { strand: "unknown" },
    { strand: undefined },
    { assembly: undefined },
    { assembly: "GRCh38" },
    { chromosome: "23" },
    { position: "" },
    { position: "505" },
    { ref: "G" },
    { ref: "AG" },
    { genotype: "AG", alleles: ["AG"] },
    { genotype: "a/at", alleles: ["A", "AT"] },
    { genotype: "A" },
    { genotype: "--" },
    { genotype: "NN" },
    { genotype: "DI" },
    { genotype: "00" },
    { rsid: "rs3" },
  ];
  for (const bad of cases) {
    const result = compareFiles([call(2, { ref: "A" })], [call(2, bad)]);
    expect(result.summary.counts).toEqual({ same: 0, different: 0, first: 0, second: 0, unresolved: 1 });
    expect(result.page(all).rows[0].reason).toBeTruthy();
  }
});

test("unsupported mitochondrial references and unknown chromosomes stay unresolved", () => {
  const mt = call(1, { chromosome: "MT", genotype: "G" });
  const chr = call(2, { chromosome: "X", genotype: "T" });
  const result = compareFiles(
    [mt, chr],
    [
      { ...mt, chromosome: "chrM", mitochondrialReference: "unsupported" },
      { ...chr, chromosome: "chrX", genotype: "A", strand: "minus" },
    ],
  );
  expect(result.summary.counts.unresolved).toBe(1);
  expect(result.summary.counts.same).toBe(1);
});

test("duplicates count once and conflicting repeats cannot rescue a shared marker", () => {
  const result = compareFiles(
    [call(1), call(1, { genotype: "GA" }), call(2), call(2, { genotype: "aa" }), call(3), call(4)],
    [call(1), call(2), call(4, { position: "103" })],
  );
  expect(result.summary.counts).toEqual({ same: 1, different: 0, first: 0, second: 0, unresolved: 2 });
  const rows = result.page(all).rows;
  expect(rows[0].leftCount).toBe(2);
  expect(rows[1].reason).toContain("Repeated");
  expect(rows[2].leftCount).toBe(2);
  expect(rows[2].rightCount).toBe(1);
  expect(result.page({ ...all, search: "rs4" }).rows[0].head).toBe(rows[2].head);
});

test("keeps result pages bounded and updates search independently of the status filter", () => {
  const calls = Array.from({ length: PAGE_SIZE + 2 }, (_, i) => call(i + 1));
  const result = compareFiles(calls, Array(25).fill(call(1)));
  expect(result.page(all).rows).toHaveLength(PAGE_SIZE);
  expect(result.page(all).rows[0].right).toHaveLength(3);
  expect(result.page(all).rows[0].rightCount).toBe(25);
  expect(result.page({ ...all, offset: PAGE_SIZE }).rows).toHaveLength(2);
  expect(result.page({ ...all, status: "first", offset: PAGE_SIZE }).rows).toHaveLength(1);
  expect(result.page({ ...all, status: "same", search: "rs2" }).total).toBe(0);
  expect(result.page({ ...all, status: "same", search: "rs1" }).total).toBe(1);
});

test("reports independently matched extra traits without combining two exports", () => {
  const marker = call(4988235, { chromosome: "2", position: "136608646", genotype: "AG" });
  expect(compareFiles([call(1)], [marker]).summary.addedTraits).toContainEqual({
    rsid: "rs4988235",
    title: "Lactose digestion",
  });
  expect(compareFiles([marker], [marker]).summary.addedTraits).toEqual([]);
  expect(compareFiles([call(1)], [marker, { ...marker, genotype: "gg" }]).summary.addedTraits).toEqual([]);
});

test("compares actual raw and single-sample VCF parser outputs, including ID-less loci", async () => {
  const a = await parseFileBlobWithDetection(
    new File(
      ["# 23andMe synthetic export\n# plus strand build 37\nrs101\t1\t201\tAG\nrs102\t1\t202\tCT\n"],
      "first.txt",
    ),
    () => {},
  );
  const b = await parseFileBlobWithDetection(
    new File(
      [
        "##fileformat=VCFv4.2\n##reference=GRCh37\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tSAMPLE\n1\t201\t.\tA\tG\t.\tPASS\t.\tGT\t1|0\n1\t202\trs102\tC\tT\t.\tPASS\t.\tGT\t0/0\n",
      ],
      "second.vcf",
    ),
    () => {},
  );
  const result = compareFiles(a.genotypes, b.genotypes);
  expect(result.summary.counts.same).toBe(1);
  expect(result.summary.counts.different).toBe(1);
});
