"""Rebuild the compact population panel. Requires pysam. Run from the project root."""

import collections
import concurrent.futures
import gzip
import hashlib
import json
import re
import urllib.request
from pathlib import Path

import pysam

CACHE = Path(".reference-cache/populations")
BASE = "https://ftp.1000genomes.ebi.ac.uk/vol1/ftp/release/20130502/"
PANEL = "integrated_call_samples_v3.20130502.ALL.panel"
OUT = Path("src/data/populations.json")
# One-based GRCh37 window centers. Only variants with a validated SNP record
# inside these public windows can enter the panel, independent of user data.
WINDOWS = {
    1: 11856378,
    2: 136608646,
    3: 50122995,
    4: 100239319,
    5: 33951693,
    6: 396321,
    7: 141673345,
    8: 41512841,
    9: 136149229,
    10: 114758349,
    11: 5227002,
    12: 112241766,
    13: 32914438,
    14: 94844947,
    15: 28365618,
    16: 48258198,
    17: 7579472,
    18: 57851097,
    19: 45411941,
    20: 44719589,
    21: 33039672,
    22: 19951271,
}
PREFERRED = {
    "rs4988235",
    "rs182549",
    "rs713598",
    "rs1726866",
    "rs10246939",
    "rs17822931",
    "rs12913832",
    "rs12203592",
    "rs671",
    "rs429358",
    "rs7412",
}


def extract(chrom):
    center = WINDOWS[chrom]
    data = CACHE / f"{chrom}-{center}.tsv.gz"
    if not data.exists():
        name = f"ALL.chr{chrom}.phase3_shapeit2_mvncall_integrated_v5b.20130502.genotypes.vcf.gz"
        index = CACHE / (name + ".tbi")
        if not index.exists():
            with urllib.request.urlopen(BASE + index.name, timeout=180) as stream:
                index.write_bytes(stream.read())
        with pysam.TabixFile(BASE + name, index=str(index)) as f:
            records = [
                f.header[-1],
                *f.fetch(str(chrom), center - 25001, center + 25000),
            ]
            if len(records) < 2:
                raise ValueError(f"No records returned for chr{chrom}")
            with gzip.open(data, "wt") as out:
                out.write("\n".join(records))
            print(chrom, len(records) - 1, flush=True)
    return data


def identifiers(chrom):
    """v5b VCF identifiers are missing. Require a unique RefSNP at this exact forward locus."""
    center = WINDOWS[chrom]
    path = CACHE / f"b37-{chrom}-{center}.json"
    if not path.exists():
        url = f"https://grch37.rest.ensembl.org/overlap/region/human/{chrom}:{center - 25000}-{center + 25000}?feature=variation"
        request = urllib.request.Request(
            url,
            headers={"Accept": "application/json", "Content-Type": "application/json"},
        )
        with urllib.request.urlopen(request, timeout=180) as response:
            path.write_text(json.dumps(json.load(response)))
    candidates = collections.defaultdict(set)
    for r in json.loads(path.read_text()):
        if (
            r.get("assembly_name") != "GRCh37"
            or r.get("source") != "dbSNP"
            or r["seq_region_name"] != str(chrom)
            or r["start"] != r["end"]
            or r["strand"] != 1
            or not re.fullmatch("rs[1-9][0-9]*", r["id"])
            or not r.get("alleles")
        ):
            continue
        ref, *alts = r["alleles"]
        for alt in alts:
            candidates[(r["start"], ref, alt)].add(r["id"])
    return {key: next(iter(ids)) for key, ids in candidates.items() if len(ids) == 1}


def panel():
    path = CACHE / PANEL
    if not path.exists():
        with urllib.request.urlopen(BASE + PANEL, timeout=180) as stream:
            path.write_bytes(stream.read())
    people = {}
    groups = collections.Counter()
    for line in path.read_text().splitlines()[1:]:
        subject, pop, group, _ = line.split()
        people[subject] = (pop, group)
        groups.update(["ALL", group, pop])
    if len(people) != 2504 or len(groups) != 32:
        raise ValueError("Unexpected sample panel")
    labels = sorted(groups, key=lambda x: (x != "ALL", groups[x] < 300, x))
    return people, [{"id": key, "an": groups[key] * 2} for key in labels]


def window(chrom, people, groups):
    mapping = identifiers(chrom)
    with gzip.open(extract(chrom), "rt") as stream:
        names = stream.readline().rstrip().split("\t")[9:]
        if len(names) != len(people) or set(names) != people.keys():
            raise ValueError("Mismatched phased sample set")
        # Bit i corresponds to one haplotype. Bitwise intersections count
        # copies, preserving phase and each chromosome's VCF sample order.
        masks = {g["id"]: 0 for g in groups}
        for i, name in enumerate(names):
            for key in ["ALL", *people[name]]:
                masks[key] |= 3 << (i * 2)
        rows = []
        for line in stream:
            fields = line.rstrip().split("\t")
            c, pos, _, ref, alt, _, filt, info, fmt = fields[:9]
            rsid = mapping.get((int(pos), ref, alt))
            if c != str(chrom) or not rsid:
                continue
            if (
                not re.fullmatch("[ACGT]{2}", ref + alt)
                or filt != "PASS"
                or fmt != "GT"
            ):
                continue
            if len(fields[9:]) != len(people) or not set(fields[9:]) <= {
                "0|0",
                "0|1",
                "1|0",
                "1|1",
            }:
                continue
            phased = "".join(fields[9:]).replace("|", "")
            bits = int(phased[::-1], 2)
            stats = dict(f.split("=", 1) for f in info.split(";") if "=" in f)
            if int(stats["AN"]) != len(phased) or int(stats["AC"]) != bits.bit_count():
                raise ValueError(f"VCF count mismatch for {rsid}")
            # Preserve the explicitly selected trait markers, plus the
            # closest common biallelic markers in every window.
            if (
                rsid not in PREFERRED
                and min(bits.bit_count(), len(phased) - bits.bit_count())
                < len(phased) * 0.05
            ):
                continue
            rows.append((rsid, int(pos), ref, alt, bits))
    rows.sort(key=lambda v: (v[0] not in PREFERRED, abs(v[1] - WINDOWS[chrom]), v[0]))
    rows = sorted(rows[:8], key=lambda v: v[1])
    samples = list(masks.values())

    def counts(alts):
        return [(mask & alts).bit_count() for mask in samples]

    markers = []
    for i, (rsid, pos, ref, alt, bits) in enumerate(rows):
        joint = {
            other: counts(bits & other_bits) for other, _, _, _, other_bits in rows[:i]
        }
        markers.append(
            {
                "rsid": rsid,
                "chromosome": str(chrom),
                "grch37": pos,
                "ref": ref,
                "alt": alt,
                "counts": counts(bits),
                "joint": joint,
            }
        )
    return markers


def placements(markers):
    # Include a second coordinate only on a unique, matching forward
    # primary-chromosome placement with identical REF and called ALT.
    ids = [m["rsid"] for m in markers]
    path = CACHE / (
        "grch38-" + hashlib.sha256(",".join(ids).encode()).hexdigest() + ".json"
    )
    if not path.exists():
        request = urllib.request.Request(
            "https://rest.ensembl.org/variation/human",
            data=json.dumps({"ids": ids}).encode(),
            headers={"Content-Type": "application/json", "Accept": "application/json"},
        )
        with urllib.request.urlopen(request, timeout=180) as response:
            mapping = json.load(response)
        path.write_text(json.dumps(mapping))
    mapping = json.loads(path.read_text())
    for marker in markers:
        record = mapping.get(marker["rsid"], {})
        if record.get("name") != marker["rsid"]:
            continue
        matches = [
            m
            for m in record["mappings"]
            if m["assembly_name"] == "GRCh38"
            and m["seq_region_name"] == marker["chromosome"]
            and m["strand"] == 1
            and m["start"] == m["end"]
        ]
        if len(matches) != 1:
            continue
        ref, *alts = matches[0]["allele_string"].split("/")
        if ref == marker["ref"] and marker["alt"] in alts:
            marker["grch38"] = matches[0]["start"]


if __name__ == "__main__":
    CACHE.mkdir(parents=True, exist_ok=True)
    people, groups = panel()
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
        windows = list(pool.map(lambda c: window(c, people, groups), WINDOWS))
    if any(len(rows) != 8 for rows in windows):
        raise ValueError("Incomplete chromosome panel")
    markers = [m for rows in windows for m in rows]
    if len({m["rsid"] for m in markers}) != len(markers):
        raise ValueError("Duplicate identifier")
    placements(markers)
    export = json.dumps({"groups": groups, "markers": markers}, separators=(",", ":"))
    OUT.write_text(export + "\n")
    print(
        len(markers),
        "markers;",
        sum("grch38" in m for m in markers),
        "GRCh38 placements",
    )
