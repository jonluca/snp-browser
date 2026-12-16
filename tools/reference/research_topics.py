"""Extract a small, reproducible topic index from the public GWAS Catalog pack."""

import gzip
import hashlib
import json
import re
import sqlite3
from contextlib import closing
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
CATALOG = ROOT / "public/references/manifest-v2.json"
OUTPUT = ROOT / "src/data/researchTopics.json"

# Exact source labels avoid inadvertently including comorbidities and combined traits.
TOPICS = {
    "chronotype": ["Chronotype", "Morning vs. evening chronotype"],
    "coffee": ["Coffee consumption", "Coffee consumption (cups per day)"],
    "sleep": ["Sleep duration", "Short sleep duration (<5 hours)", "Long sleep duration (>=10 hours)"],
    "mosquito": [
        "Mosquito bite size",
        "Itch intensity from mosquito bite",
        "Itch intensity from mosquito bite adjusted by bite size",
    ],
}


def read_rows(shard, labels):
    path = ROOT / "public" / shard["url"].lstrip("/")
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != shard["sha256"]:
        raise ValueError(f"Invalid compressed digest for {path}")
    raw = gzip.decompress(data)
    if hashlib.sha256(raw).hexdigest() != shard["compression"]["uncompressedSha256"]:
        raise ValueError(f"Invalid SQLite digest for {path}")
    with closing(sqlite3.connect(":memory:")) as db:
        db.deserialize(raw)
        del raw
        db.execute("PRAGMA query_only=ON")
        placeholders = ", ".join("?" for _ in labels)
        for (payload,) in db.execute(
            f"SELECT payload FROM annotations WHERE title IN ({placeholders})", tuple(labels)
        ):
            yield json.loads(payload)


def extract(pack):
    labels = {title: topic for topic, titles in TOPICS.items() for title in titles}
    studies = {}
    records = []
    for shard in pack["shards"]:
        for row in read_rows(shard, labels):
            fields = row["fields"]
            accession = fields["STUDY ACCESSION"]
            if (
                row["source"] != "gwas"
                or row["scope"] != "variant"
                or not re.fullmatch(r"rs[1-9][0-9]*", row["rsid"])
                or row["rsid"] != fields["SNPS"]
                or not re.fullmatch(r"GCST[0-9]+", accession)
                or not re.fullmatch(r"[0-9]+", fields["PUBMEDID"])
            ):
                raise ValueError(f"Review marker or study mapping in {row['id']}")
            study = {
                "topic": labels[row["title"]],
                "trait": row["title"],
                "pmid": fields["PUBMEDID"],
                "paper": fields["STUDY"],
                "author": fields["FIRST AUTHOR"],
                "date": fields["DATE"],
                "sample": fields["INITIAL SAMPLE SIZE"],
                "replication": fields["REPLICATION SAMPLE SIZE"],
            }
            if studies.setdefault(accession, study) != study:
                raise ValueError(f"Study {accession} has conflicting details")
            # Preserve reported P values as strings. Do not infer a strand, effect allele or direction.
            records.append({
                "rsid": row["rsid"],
                "study": accession,
                "gene": row.get("gene", ""),
                "p": fields["P-VALUE"],
                "context": fields.get("P-VALUE (TEXT)", ""),
            })
    missing = labels.keys() - {s["trait"] for s in studies.values()}
    if missing:
        raise ValueError(f"Expected GWAS Catalog trait labels missing: {sorted(missing)}")
    records.sort(key=lambda row: (int(row["rsid"][2:]), row["study"], row["gene"], row["p"], row["context"]))
    return {
        "source": {k: pack[k] for k in ("sourceRelease", "version", "homepage", "license", "licenseUrl", "attribution")},
        "studies": dict(sorted(studies.items())),
        "records": records,
    }


if __name__ == "__main__":
    pack = next(p for p in json.loads(CATALOG.read_text())["packs"] if p["id"] == "gwas")
    result = extract(pack)
    # One line per record keeps diffs small and the source readable.
    lines = [json.dumps(record, ensure_ascii=False, separators=(",", ":")) for record in result.pop("records")]
    header = json.dumps(result, ensure_ascii=False, indent=2).removesuffix("\n}")
    OUTPUT.write_text(header + ',\n  "records": [\n    ' + ",\n    ".join(lines) + "\n  ]\n}\n", encoding="utf-8")
    print(f"{len(lines)} rows from {len(result['studies'])} studies in {OUTPUT}")
