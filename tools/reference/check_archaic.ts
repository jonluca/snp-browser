/** Audit the fixed public panel against Ensembl. No personal calls are read or queried. */
import { readFile } from "node:fs/promises";
import { ARCHAIC_REGIONS } from "../../src/data/archaicMarkers";

interface Mapping {
  assembly_name: string;
  seq_region_name: string;
  start: number;
  end: number;
  strand: number;
  allele_string: string;
}

const directory = process.argv[2];
for (const region of ARCHAIC_REGIONS) {
  for (const marker of region.markers) {
    for (const build of ["GRCh37", "GRCh38"] as const) {
      const host = build === "GRCh37" ? "grch37.rest.ensembl.org" : "rest.ensembl.org";
      const url = `https://${host}/variation/human/${marker.rsid}?content-type=application/json`;
      const record = directory
        ? JSON.parse(await readFile(`${directory}/${marker.rsid}.${build}.json`, "utf8"))
        : await fetch(url).then((response) => {
            if (!response.ok) throw new Error(`${response.status} for ${url}`);
            return response.json();
          });
      const mapping = record.mappings.filter(
        (m: Mapping) =>
          m.assembly_name === build &&
          m.seq_region_name === marker.chromosome &&
          m.start === marker.positions[build] &&
          m.end === m.start &&
          m.strand === 1,
      );
      const alleles = mapping[0]?.allele_string.split("/");
      if (
        record.name !== marker.rsid ||
        mapping.length !== 1 ||
        alleles[0] !== marker.ref ||
        !marker.alleles.every((base) => alleles.includes(base)) ||
        !marker.alleles.includes(marker.target)
      ) {
        throw new Error(`Review ${marker.rsid} on ${build} against ${url}`);
      }
    }
    console.log(`${marker.rsid} verified on both assemblies`);
  }
}
