"""Build the bundled ClinVar history panel from public variant_summary archives.

Inputs and output are fixed public data. See docs/clinvar-history.md for provenance.
"""

import gzip
import hashlib
import itertools
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / ".reference-cache" / "history"
OUTPUT = ROOT / "src" / "data" / "clinvar-history.bin"
ARCHIVES = {
    "2025-12-04": "a9c19e813dbffa6cfecaf3ff2ce552f55aed113a2168ef84138f46be2efcbfd5",
    "2026-09-03": "186ad2838a138f0bc7a79b1b7b6dde5533b105175d293e1131652889529804c9",
    "2026-12-03": "7d914c8f4bb038110e3a3f79ae6771459a0c4df5b457f72a484fd16cc0cbf647",
}
CHROMS = {str(i) for i in range(1, 23)} | {"X", "Y"}
BASES = set("ACGT")

# Check each consumed column against its name. Keep variant-level germline
# fields separate from the somatic and oncogenicity aggregates.
COLUMNS = {
    0: "#AlleleID", 1: "Type", 4: "GeneSymbol", 6: "ClinicalSignificance",
    9: "RS# (dbSNP)", 11: "RCVaccession", 12: "PhenotypeIDS", 13: "PhenotypeList",
    15: "OriginSimple", 16: "Assembly", 17: "ChromosomeAccession", 18: "Chromosome",
    24: "ReviewStatus", 30: "VariationID", 31: "PositionVCF", 32: "ReferenceAlleleVCF",
    33: "AlternateAlleleVCF", 34: "SomaticClinicalImpact", 37: "Oncogenicity",
}


def eligible_rows(stream):
    header = next(stream).rstrip("\n").split("\t")
    if any(header[index] != name for index, name in COLUMNS.items()):
        raise ValueError("Unrecognized ClinVar variant_summary header")
    for line in stream:
        row = line.rstrip("\n").split("\t")
        if (row[1] != "single nucleotide variant" or row[15] != "germline"
                or row[34] != "-" or row[37] != "-" or row[18] not in CHROMS
                or row[32] not in BASES or row[33] not in BASES or row[32] == row[33]
                or row[16] not in ("GRCh37", "GRCh38") or not row[17].startswith("NC_")
                or not row[31].isdigit() or int(row[31]) < 1
                or not row[9].isdigit() or int(row[9]) < 1
                or row[6] in {"", "-", "not provided"} or row[24] in {"", "-"}
                or row[13].lower() in {"", "-", "not provided", "not specified"}
                or "|" in row[13] or "|" in row[12] or row[12] in {"", "-"}
                or not re.fullmatch(r"RCV\d+", row[11])):
            continue
        yield row


def entries(stream):
    """Require one placement on each assembly and identical evidence on both."""
    seen = set()
    for key, group in itertools.groupby(eligible_rows(stream), key=lambda row: row[30]):
        variation = int(key)
        if variation in seen:
            raise ValueError(f"Non-contiguous ClinVar variation {variation}")
        seen.add(variation)
        pair = list(group)
        if len(pair) != 2 or pair[0][16] == pair[1][16]:
            continue
        a, b = sorted(pair, key=lambda row: row[16])
        if any(a[i] != b[i] for i in (0, 4, 6, 9, 11, 12, 13, 18, 24, 32, 33)):
            continue
        # Keep exact identity including disease IDs/name, not just a matching
        # label or rsID. Collapse the first release's key to one string.
        identity = "\t".join((a[0], a[4], a[9], a[11], a[12], a[13], a[17], b[17],
                              a[18], a[31], b[31], a[32], a[33]))
        yield variation, identity, a[6], a[24]


def snapshot(stream):
    return {key: (identity, cl, rev) for key, identity, cl, rev in entries(stream)}


def changes(previous, current):
    for key, (identity, after, review_after) in current.items():
        before_row = previous.get(key)
        if not before_row:
            continue
        prior, before, review_before = before_row
        if prior != identity or (before, review_before) == (after, review_after):
            continue
        _, gene, rs, rcv, _, condition, _, _, chromosome, p37, p38, ref, alt = identity.split("\t")
        # Some single RCV records bundle multiple condition names together.
        if ";" in condition:
            continue
        yield dict(variationId=key, gene=gene, rsid=f"rs{rs}", rcv=rcv, condition=condition,
                   chromosome=chromosome, position37=int(p37), position38=int(p38),
                   ref=ref, alt=alt, before=before, after=after,
                   reviewBefore=review_before, reviewAfter=review_after)


def archive(date):
    path = CACHE / f"variant_summary_{date[:7]}.txt.gz"
    with path.open("rb") as source:
        digest = hashlib.file_digest(source, "sha256").hexdigest()
    if digest != ARCHIVES[date]:
        raise ValueError(f"Unexpected checksum for {path.name}")
    print(path.name, digest, flush=True)
    return gzip.open(path, "rt", encoding="utf-8")


def main():
    snapshots = {}
    for date in ARCHIVES:
        with archive(date) as source:
            snapshots[date] = snapshot(source)

    panels = []
    for first, last in itertools.combinations(sorted(snapshots), 2):
        rows = sorted(changes(snapshots[first], snapshots[last]), key=lambda r: r["variationId"])
        if not rows:
            raise ValueError("No changed records")
        print(first, last, len(rows), "changes")
        panels.append({"from": first, "to": last, "records": rows})

    # Default to the widest available interval.
    panels.sort(key=lambda interval: interval["to"], reverse=True)
    payload = json.dumps(panels, ensure_ascii=False, separators=(",", ":")).encode()
    compressed = gzip.compress(payload, compresslevel=6, mtime=0)
    print(len(compressed), "compressed bytes")
    OUTPUT.write_bytes(compressed)


if __name__ == "__main__":
    main()
