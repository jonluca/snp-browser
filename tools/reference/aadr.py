"""Build the AADR V14 ancient comparison panel with independently checked GRCh38 placements.

Only public, pinned files are used. The ~7 GB TGENO matrix stays on Dataverse;
we request and pin one complete packed row per individual.
"""
from bisect import bisect_left
from collections import defaultdict
import gzip
import struct
import shutil
import hashlib
import json
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / ".reference-cache/ancient/aadr"
OUT = ROOT / "src/data/aadr.json"
BASE = "https://dataverse.harvard.edu/api/access/datafile/"
MATRIX_SIZE = 7_117_276_654
# Sample name, label, lineage, SHA-256 for the exact packed sample row.
SAMPLES = [
    ("Loschbour.DG", "Loschbour", "Mesolithic human", "25593430d04b2b7ef4b2c6da8e8b285ec6aca2465a2f239cd5110cb3df153def"),
    ("Stuttgart.DG", "Stuttgart", "Neolithic human", "c37e54bc32bb3d4380b000543492543334704373b6976aaf2214fd1cc1efbca1"),
    ("Ust_Ishim.DG", "Ust’-Ishim", "Upper Paleolithic human", "a650c10d07bd2ae1f6d0baa718ab91c4b97b1f92d97ffb8de1faf5f9818269d7"),
    ("Vindija.DG", "Vindija", "Neanderthal", "09f19c5b27a90e55ed5341ca6432f6e613622f65be7c48fc07c8f138bebc5adb"),
    ("Denisova3.DG", "Denisova 3", "Denisovan", "a0651e96b064b922c4968d6052d6700147fa2a192d4def171c8ac2b5422888c0"),
]
# Additional fixed research and trait markers. These are independent of user input.
EXTRA = set("""rs3094315 rs4988235 rs12203592 rs713598 rs671 rs12913832 rs17822931
rs12740374 rs11803731 rs4481887 rs1260326 rs3827760 rs10490770 rs13107325
rs1726866 rs10246939 rs72921001 rs6591536 rs10774671 rs1800407 rs1421085
rs1426654 rs16891982 rs1815739 rs115321619 rs73926263 rs73926264 rs73926265
rs55981512 rs13081482 rs35044562 rs41525747 rs41380347 rs145946881""".split())


def read(name, identifier, digest, byte_range=None):
    path = CACHE / name
    if not path.exists():
        headers = {}
        if byte_range:
            start, end = byte_range
            headers["Range"] = f"bytes={start}-{end}"
        with urlopen(Request(BASE + str(identifier), headers=headers), timeout=180) as res:
            if byte_range and res.headers.get("Content-Range") != f"bytes {start}-{end}/{MATRIX_SIZE}":
                raise ValueError(f"Unexpected range for {name}")
            content = res.read()
        if hashlib.sha256(content).hexdigest() != digest:
            raise ValueError(f"Download integrity error for {name}")
        path.write_bytes(content)
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError(f"Cached data integrity error for {name}")
    return data


def public_variants(host, markers):
    """Batch public AADR IDs independently of any personal file."""
    variants = {}
    for offset in range(0, len(markers), 150):
        ids = [row[0] for row in markers[offset:offset + 150]]
        path = CACHE / f"{host}-{offset}.json"
        if not path.exists():
            request = Request(f"https://{host}.ensembl.org/variation/homo_sapiens",
                              headers={"Content-Type": "application/json", "Accept": "application/json"},
                              data=json.dumps({"ids": ids}).encode())
            with urlopen(request, timeout=120) as response:
                data = json.load(response)
            path.write_text(json.dumps(data))
        records = json.loads(path.read_text())
        # Redirected or merged IDs must not relabel an AADR marker.
        variants.update({rsid: records[rsid] for rsid in ids if rsid in records})
    return variants


def placement(rows, build, marker):
    rsid, chrom, _, alleles = marker[:4]
    variant = rows.get(rsid, {})
    if variant.get("name") != rsid or variant.get("var_class") != "SNP":
        return None
    matches = [m for m in variant["mappings"]
               if m["assembly_name"] == build and m["coord_system"] == "chromosome"
               and m["seq_region_name"].isdigit()]
    if len(matches) != 1:
        return None
    m = matches[0]
    bases = m["allele_string"].split("/")
    if (m["seq_region_name"] != chrom or m["strand"] != 1 or m["start"] != m["end"]
            or bases[0] != alleles[0] or alleles[1] not in bases[1:]):
        return None
    return m["start"]


def ucsc_asset(filename, remote, digest):
    """Pin public coordinate checks. Neither sequences nor chains enter the app bundle."""
    path = CACHE / filename
    if not path.exists():
        partial = path.with_suffix(path.suffix + ".part")
        with urlopen("https://hgdownload.soe.ucsc.edu/goldenPath/" + remote, timeout=180) as src, partial.open("wb") as out:
            shutil.copyfileobj(src, out)
        partial.replace(path)
    with path.open("rb") as source:
        if hashlib.file_digest(source, "sha256").hexdigest() != digest:
            raise ValueError(f"Invalid UCSC asset {filename}")
    return path


def aligned_sites(path, sites):
    """Chain coordinates are zero-based. Retain unique, forward, same-chromosome, ungapped +/-20 bp."""
    by_chrom = defaultdict(set)
    for chrom, pos in sites:
        by_chrom[chrom].add(pos)
    sorted_sites = {chrom: sorted(positions) for chrom, positions in by_chrom.items()}
    result = {}
    with gzip.open(path, "rt") as chain:
        for line in chain:
            fields = line.split()
            if not fields:
                continue
            if fields[0] == "chain":
                chrom, start, other = fields[2], int(fields[5]), int(fields[10])
                forward = fields[4] == fields[9] == "+" and chrom == fields[7]
                targets = sorted_sites.get(chrom, [])
                continue
            size = int(fields[0])
            for pos in targets[bisect_left(targets, start):bisect_left(targets, start + size)]:
                key = (chrom, pos)
                offset = pos - start
                if key in result or not forward or offset < 20 or offset + 20 >= size:
                    result[key] = None
                else:
                    result[key] = (chrom, other + offset)
            if len(fields) == 3:
                start += size + int(fields[1])
                other += size + int(fields[2])
    return {key: value for key, value in result.items() if value is not None}


def hg38_reference(path, sites):
    """Read only requested bases from the pinned little-endian UCSC 2bit v0 file."""
    bases = {}
    with path.open("rb") as source:
        def read_u32():
            return struct.unpack("<I", source.read(4))[0]

        magic, version, n_sequences, reserved = struct.unpack("<4I", source.read(16))
        if magic != 0x1A412743 or version or reserved:
            raise ValueError("Unexpected 2bit format")
        offsets = {}
        for _ in range(n_sequences):
            chrom = source.read(source.read(1)[0]).decode("ascii")
            offsets[chrom] = read_u32()
        for chrom in {c for c, _ in sites}:
            source.seek(offsets[chrom])
            length, count = read_u32(), read_u32()
            starts = struct.unpack(f"<{count}I", source.read(4 * count))
            sizes = struct.unpack(f"<{count}I", source.read(4 * count))
            source.seek(8 * read_u32() + 4, 1)  # Skip soft-mask arrays and reserved word.
            data_start = source.tell()
            for c, pos in sites:
                if c != chrom or not 0 <= pos < length:
                    continue
                if any(start <= pos < start + size for start, size in zip(starts, sizes)):
                    continue
                source.seek(data_start + pos // 4)
                bases[c, pos] = "TCAG"[(source.read(1)[0] >> (6 - 2 * (pos % 4))) & 3]
    return bases


def grch38_positions(markers):
    hg19 = public_variants("grch37.rest", markers)
    forward = ucsc_asset("chain.gz", "hg19/liftOver/hg19ToHg38.over.chain.gz",
                         "3830230bea2d5850e61b088edb25ec667eeb08df555a53ec3ac25c2a3542302d")
    reverse = ucsc_asset("reverse.gz", "hg38/liftOver/hg38ToHg19.over.chain.gz",
                         "14a712e8e147d9fc8e9d87d51977b46f6f8ddb93efbe5d0843d86b6205f587b1")
    reference = ucsc_asset("hg38.2bit", "hg38/bigZips/hg38.2bit",
                           "1f67aaa17a77b327738fe750ab37430a85dddf73c7d9189385ad1839259acec0")
    original = [("chr" + row[1], int(row[2]) - 1) for row in markers]
    lifted = aligned_sites(forward, original)
    restored = aligned_sites(reverse, lifted.values())
    bases = hg38_reference(reference, lifted.values())
    positions = []
    for src, row in zip(original, markers):
        dest = lifted.get(src)
        if (restored.get(dest) == src and bases.get(dest) == row[3][0]
                and placement(hg19, "GRCh37", row) == int(row[2])):
            positions.append(dest[1] + 1)
        else:
            positions.append(None)
    if len({(m[1], p) for m, p in zip(markers, positions) if p}) != sum(bool(p) for p in positions):
        raise ValueError("Ambiguous GRCh38 placement")
    # Pin the normalized output of the live Ensembl lookup. A changed
    # variant record must not silently alter the published comparison set.
    digest = hashlib.sha256(json.dumps(positions, separators=(",", ":")).encode()).hexdigest()
    if digest != "4683f9a357ac6acf917b4db29247186029c15048eed2a3e642d10e15f03b0693":
        raise ValueError(f"Review changed GRCh38 placements: {digest}")
    return positions


def build():
    CACHE.mkdir(parents=True, exist_ok=True)
    ind = read("ind", 13994513, "c7500f8d337a42833d034800f989e1c6419855a6427769cc74de9d0a8bf76f98")
    anno = read("anno", 13994515, "4a8e15d0b8d5a8bd6c929ccab7ff83a17091dc91b5e0d8015d9896dd9a5f7f7a")
    read("snp", 13994514, "1189e253b82058822fddabc4966c1448dea70373a96c40106e720bedd93b55bf")
    header = read("geno", 13994829, "a916142b8aa229026f8bcb2e440df55c61b3caf58050469755c2d27b6d9e74ff", (0, 131071))
    if header[:48].rstrip(b"\x00").split() != [b"TGENO", b"23089", b"1233013", b"5b63c3d2", b"5ccb0c38"]:
        raise ValueError("Expected the AADR V14 transposed genotype matrix")
    sample_ids = [line.split()[0] for line in ind.decode().splitlines()]
    metadata = anno.decode().splitlines()[1:]
    stride = (1233013 + 3) // 4
    rows, samples, markers = [], [], []
    for sample, name, group, digest in SAMPLES:
        index = sample_ids.index(sample)
        info = metadata[index].split("\t")
        if info[0] != sample or info[21] != "Shotgun.diploid" or not info[7].startswith("https://doi.org/"):
            raise ValueError(f"Invalid sample metadata for {sample}")
        start = 48 + stride * index
        rows.append(read(str(index + 1), 13994829, digest, (start, start + stride - 1)))
        samples.append(dict(id=sample, name=name, group=group, country=info[16], yearsBP=int(info[10]), source=info[7]))

    # Ordered as in .snp. In TGENO, the high pair holds the first locus,
    # codes 0..2 count copies of the first listed allele and 3 means missing.
    with (CACHE / "snp").open() as snps:
        for i, line in enumerate(snps):
            rsid, chrom, _, pos, a, b = line.split()
            if i % 500 and rsid not in EXTRA:
                continue
            if not (rsid.startswith("rs") and rsid[2:].isdigit() and 1 <= int(chrom) <= 22):
                continue
            if a == b or not {a, b}.issubset("ACGT"):
                continue
            codes = [(row[i // 4] >> (6 - (i % 4) * 2)) & 3 for row in rows]
            calls = [(b+b, a+b, a+a, "")[code] for code in codes]
            markers.append([rsid, chrom, pos, a+b, *calls])
    if len(markers) != len({m[0] for m in markers}) or len(markers) != len({(m[1],m[2]) for m in markers}):
        raise ValueError("Repeated marker detected")
    document = {"samples": samples, "markers": markers, "positions38": grch38_positions(markers)}
    OUT.write_text(json.dumps(document, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Wrote {len(markers)} autosomal SNPs for {len(samples)} samples.")


if __name__ == "__main__":
    build()
