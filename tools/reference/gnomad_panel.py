"""Build the public, bounded gnomAD frequency panel. No user genotypes as input."""
from __future__ import annotations

import argparse
import csv
import gzip
import hashlib
import json
import math
import re
import struct
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
GNOMAD = ("https://storage.googleapis.com/gcp-public-data--gnomad/release/4.1.1/"
          "vcf/genomes/gnomad.genomes.v4.1.1.sites.chr{}.vcf.bgz")
DBSNP = "https://ftp.ncbi.nlm.nih.gov/snp/latest_release/VCF/GCF_000001405.25.gz"
# The NCBI URL is mutable. Refuse to use byte offsets from a different release.
DBSNP_TBI_SHA256 = "c253d6c11ead922ab805dc2f1225e1e826db09c67b6cbc419b2559349a83deb1"
CHROMOSOMES = [str(i) for i in range(1, 23)] + ["X", "Y"]
WINDOW = 1 << 14
MAX_BLOCK = 1 << 16
MIN_AC = 5
MIN_AN = 1000


def read_index(raw):
    """Read virtual offsets for each 16,384 bp window of a Tabix VCF."""
    data = gzip.decompress(raw)
    if data[:4] != b"TBI\x01":
        raise ValueError("Expected a tabix index")
    count, preset, _, _, _, _, _, size = struct.unpack_from("<8i", data, 4)
    names = data[36:36 + size].decode().rstrip("\0").split("\0")
    if preset != 2 or count != len(names):
        raise ValueError("Expected the VCF tabix preset")
    pos = 36 + size
    result = {}
    for name in names:
        bins, = struct.unpack_from("<i", data, pos)
        pos += 4
        for _ in range(bins):
            _, chunks = struct.unpack_from("<Ii", data, pos)
            pos += 8 + 16 * chunks
        length, = struct.unpack_from("<i", data, pos)
        pos += 4
        result[name] = struct.unpack_from(f"<{length}Q", data, pos)
        pos += 8 * length
    return result


def fetch(url, path, bounds=None):
    """Cache public inputs only, checking the complete length of ranged reads."""
    path.parent.mkdir(parents=True, exist_ok=True)
    size = bounds[1] - bounds[0] + 1 if bounds else None
    if size is not None and not 0 < size <= 64 * 1024 * 1024:
        raise ValueError(f"Unexpected range for {path}: {bounds}")
    if not path.exists() or (size is not None and path.stat().st_size != size):
        temporary = path.with_suffix(".part")
        args = ["curl", "-fsSL", "--retry", "3", "--max-time", "180", "--output", str(temporary)]
        if bounds:
            args += ["--range", f"{bounds[0]}-{bounds[1]}", "--max-filesize", str(size)]
        status = subprocess.check_output([*args, "--write-out", "%{http_code}", url], text=True)
        if bounds and (status != "206" or temporary.stat().st_size != size):
            raise ValueError(f"Range unsupported or truncated: {path}")
        temporary.replace(path)
    return path.read_bytes()


def unpack_blocks(raw, start, stop):
    """Slice BGZF blocks at tabix virtual offsets, checking gzip CRCs."""
    end_block = (stop >> 16) - (start >> 16)
    if start >= stop or end_block >= len(raw):
        raise ValueError("Invalid BGZF bounds")
    offset = 0
    while True:
        if raw[offset:offset + 4] != b"\x1f\x8b\x08\x04" or raw[offset + 12:offset + 16] != b"BC\x02\x00":
            raise ValueError("Expected a BGZF block")
        length = struct.unpack_from("<H", raw, offset + 16)[0] + 1
        block = gzip.decompress(raw[offset:offset + length])
        left = (start & 65535) if offset == 0 else 0
        right = (stop & 65535) if offset == end_block else len(block)
        if not 0 <= left <= right <= len(block):
            raise ValueError("Invalid offset within a block")
        yield block[left:right]
        if offset == end_block:
            break
        offset += length
        if offset > end_block:
            raise ValueError("Invalid BGZF end position")


def sites(url, path, index, first, last, name):
    if first < 0 or last >= len(index):
        raise ValueError(f"Window too close to the edge of {name}")
    start, stop = index[first], index[last]
    raw = fetch(url, path, (start >> 16, (stop >> 16) + MAX_BLOCK - 1))
    text = b"".join(unpack_blocks(raw, start, stop))
    if not text.endswith(b"\n"):
        raise ValueError("Incomplete data")
    for line in text.splitlines():
        chrom, pos, marker, ref, alt, _, status, info = line.split(b"\t", 7)
        if chrom.decode() != name:
            raise ValueError(f"Unexpected contig: {chrom!r}")
        if first * WINDOW < int(pos) <= last * WINDOW and re.fullmatch(rb"rs[1-9][0-9]*", marker):
            yield int(pos), marker.decode(), ref.decode(), alt.decode(), status, info


def frequencies(rows):
    for pos, marker, ref, alt, status, info in rows:
        if status != b"PASS" or ref == alt or not re.fullmatch("[ACGT]", ref) or not re.fullmatch("[ACGT]", alt):
            continue
        # The release normally leads with these three global fields. Avoid
        # scanning several KB of population and transcript data per record.
        values = dict(item.split(b"=", 1) for item in info.split(b";", 3)[:3] if b"=" in item)
        if not {b"AC", b"AN", b"AF"} <= values.keys():
            values = dict(re.findall(rb"(?:^|;)(AC|AN|AF)=([^;]+)", info))
        ac, an, af = int(values[b"AC"]), int(values[b"AN"]), float(values[b"AF"])
        if not 0 < ac <= an or not math.isclose(ac / an, af, rel_tol=1e-5):
            raise ValueError(f"Invalid counts or inconsistent frequency for {marker}")
        if ac >= MIN_AC and an >= MIN_AN:
            yield pos, marker, ref, alt, ac, an


def combine(chrom, genome_rows, dbsnp_rows):
    # A nearby search coordinate selects the public interval only. Never assign
    # GRCh37 from a coordinate translation or an rsID alone.
    positions = {}
    for pos, marker, ref, alts, *_ in dbsnp_rows:
        for alt in alts.split(","):
            positions.setdefault((marker, ref, alt), set()).add(pos)
    for pos, marker, ref, alt, ac, an in frequencies(genome_rows):
        candidates = positions.get((marker, ref, alt), set())
        p37 = next(iter(candidates)) if len(candidates) == 1 else "-"
        yield f"{marker} {chrom} {p37} {pos} {ref} {alt} {ac} {an}"


def prepare(anchors, cache, jobs):
    windows = {}
    with anchors.open() as handle:
        for row in csv.DictReader(handle, delimiter="\t"):
            chrom = row["chromosome"]
            if chrom not in CHROMOSOMES or not re.fullmatch(r"rs[1-9]\d*", row["marker"]):
                raise ValueError(f"Invalid public marker: {row}")
            key = (chrom, (int(row["anchor38"]) - 1) // WINDOW)
            if key in windows:
                raise ValueError(f"Duplicate GRCh38 window: {key}")
            windows[key] = (int(row["search37"]) - 1) // WINDOW
    dbsnp_index = fetch(DBSNP + ".tbi", cache / "indexes/37.tbi")
    if hashlib.sha256(dbsnp_index).hexdigest() != DBSNP_TBI_SHA256:
        raise ValueError("dbSNP index changed, review upstream release before proceeding")
    dbsnp = read_index(dbsnp_index)
    names = {chrom: next(s for s in dbsnp if s.startswith(f"NC_{k:06d}."))
             for k, chrom in enumerate(CHROMOSOMES, 1)}

    def index(chrom):
        raw = fetch(GNOMAD.format(chrom) + ".tbi", cache / f"indexes/{chrom}.tbi")
        return chrom, read_index(raw)["chr" + chrom]

    def select(window):
        chrom, k = window
        j = windows[window]
        name = names[chrom]
        v38 = sites(GNOMAD.format(chrom), cache / f"slices/38-{chrom}-{k}", indexes[chrom], k, k + 1, "chr" + chrom)
        v37 = sites(DBSNP, cache / f"slices/37-{chrom}-{k}-{j}", dbsnp[name], j - 1, j + 2, name)
        return list(combine(chrom, v38, v37))

    with ThreadPoolExecutor(max_workers=jobs) as pool:
        indexes = dict(pool.map(index, {chrom for chrom, _ in windows}))
        rows = [row for subset in pool.map(select, windows) for row in subset]
    if not rows or len(set(rows)) != len(rows):
        raise ValueError("Empty or duplicate panel data")
    chromosomes = {line.split()[1] for line in rows}
    if chromosomes != set(indexes):
        raise ValueError("Some selected chromosomes have no qualifying records")
    builds = sum(line.split()[2] != "-" for line in rows)
    scope = "1–22, X and Y" if len(chromosomes) == 24 else ", ".join(c for c in CHROMOSOMES if c in chromosomes)
    regions = "region" if len(windows) == 1 else "regions"
    sequences = "chromosome" if len(chromosomes) == 1 else "chromosomes"
    return {
        "release": "gnomAD v4.1.1 genomes",
        "coverage": (f"{len(rows):,} PASS SNP alleles in {len(windows)} selected {regions} on {sequences} {scope}. "
                     f"At least {MIN_AC} alternate copies and {MIN_AN:,} alleles counted per site. "
                     f"All have GRCh38 positions and {builds:,} also have GRCh37 positions. "
                     "Most of the genome falls outside these regions."),
        "rows": rows,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--anchors", type=Path, default=Path(__file__).with_suffix(".tsv"))
    parser.add_argument("--cache", type=Path, default=ROOT / ".reference-cache/gnomad")
    parser.add_argument("--output", type=Path, default=ROOT / "src/data/gnomadPanel.json")
    parser.add_argument("--jobs", type=int, default=3)
    args = parser.parse_args()
    panel = prepare(args.anchors, args.cache, args.jobs)
    args.output.write_text(json.dumps(panel, ensure_ascii=False, indent=2) + "\n")
    print(panel["coverage"])


if __name__ == "__main__":
    main()
