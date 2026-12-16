import type { GnomadPanelRecord } from "../utils/rarity";

export interface GnomadPanel {
  release: string;
  coverage: string;
  rows: string[];
}

/** Decode the fixed public panel in batches so a large panel keeps the UI responsive. */
export async function decodeGnomadPanel(panel: GnomadPanel) {
  const records: GnomadPanelRecord[] = [];
  let start = performance.now();
  for (const line of panel.rows) {
    const [rsid, chromosome, p37, p38, ref, alt, ac, an] = line.split(" ");
    records.push({
      rsid,
      chromosome,
      positions: p37 === "-" ? { GRCh38: Number(p38) } : { GRCh37: Number(p37), GRCh38: Number(p38) },
      ref,
      alt,
      ac: Number(ac),
      an: Number(an),
    });
    if (records.length % 2048 === 0 && performance.now() - start >= 7) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      start = performance.now();
    }
  }
  return records;
}
