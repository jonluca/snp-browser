"""Build the fixed eQTL Catalogue panel. Requires Python 3.10+, curl and DuckDB CLI.

Sources are public GRCh38 expression datasets only. No file from the app or
personal identifier is used to choose sites or construct download URLs.
"""

import hashlib
import json
import math
import shutil
import subprocess
import urllib.request
from pathlib import Path

if __package__:
    from . import gtex
else:
    import gtex

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / ".reference-cache/expression/eqtl"
OUTPUT = ROOT / "src/data/expression/eqtl.json"
FTP = "https://ftp.ebi.ac.uk/pub/databases/spot/eQTL/r8/susie"
PANEL = gtex.PANEL
# study_id, study_label, tissue_label, source SHA-256. All are bulk ge
# (gene expression), naive, in the eQTL Catalogue release 8 dataset metadata.
# https://github.com/eQTL-Catalogue/eQTL-Catalogue-resources/blob/master/data_tables/dataset_metadata_r8.tsv
DATASETS = {
    "QTD000021": ("QTS000002", "BLUEPRINT", "monocyte",
                  "8e4c0246b29b0428d032c4c6e5d837b087fc6a5eed7bf3989787555e7e4d29d1"),
    "QTD000026": ("QTS000002", "BLUEPRINT", "neutrophil",
                  "c7cfb9251e389748320548b5be2d97f6b1c032e299fd5f83dcca8e0a12c3f14c"),
    "QTD000075": ("QTS000008", "CommonMind", "brain (DLPFC)",
                  "9043db3bb94f2a5025928c58bc89176f56893920ea492d3e82571422745dd8b1"),
    "QTD000085": ("QTS000011", "FUSION", "muscle",
                  "385274cc091e1ef9e2db2d244dfa310e3006187eade02697e1e6253774941c8e"),
    "QTD000373": ("QTS000019", "Lepik_2017", "blood",
                  "410ab0ae163e6ec4c0d34bd9b9722d7f2786db5061a8db1e42526aab4d9b3413"),
    "QTD000544": ("QTS000029", "TwinsUK", "skin",
                  "69d4d1b18a530e92bae150225a7110693804f24f8871f50cf7cc8a8e57e1b353"),
}
# HGNC complete set, Ensembl gene ID to approved symbol, 16 Dec 2026.
# https://storage.googleapis.com/public-download-files/hgnc/tsv/tsv/hgnc_complete_set.txt
# SHA-256 40c6b8be5076a51627fad2ce94a7d3b454d02eeae29a235548b1d73834bca4ea
SYMBOLS = {
    "ENSG00000100024": "UPB1",
    "ENSG00000134222": "PSRC1",
    "ENSG00000134824": "FADS2",
    "ENSG00000134851": "TMEM165",
    "ENSG00000135744": "AGT",
    "ENSG00000137265": "IRF4",
    "ENSG00000140853": "NLRC5",
    "ENSG00000141013": "DRC4",
    "ENSG00000142233": "NTN5",
    "ENSG00000143126": "CELSR2",
    "ENSG00000149485": "FADS1",
    "ENSG00000176920": "FUT2",
    "ENSG00000179428": "IL6-AS1",
    "ENSG00000185324": "CDK10",
    "ENSG00000214413": "BBIP1",
    "ENSG00000248746": "ACTN3",
    "ENSG00000250105": "ACTN3-AS1",
    "ENSG00000254986": "DPP3",
}


def fetch(study_id, dataset, digest):
    path = CACHE / f"{dataset}.parquet"
    if not path.exists():
        url = f"{FTP}/{study_id}/{dataset}/{dataset}.credible_sets.parquet"
        tmp = path.with_suffix(".tmp")
        with urllib.request.urlopen(url, timeout=180) as response, tmp.open("wb") as out:
            shutil.copyfileobj(response, out)
        if hashlib.sha256(tmp.read_bytes()).hexdigest() != digest:
            raise ValueError(f"{url}: unexpected SHA-256")
        tmp.replace(path)
    elif hashlib.sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError(f"{path}: unexpected SHA-256")
    return path


def associations(path):
    # ALT is the effect allele. pvalue is nominal, not a fine-mapping
    # probability. A SNP can occur in several credible sets for the same
    # gene, so deduplicate only identical variant/gene/association records.
    # https://github.com/eQTL-Catalogue/eQTL-Catalogue-resources/blob/master/tabix/Columns.md
    ids = ", ".join(f"'{rsid}'" for rsid in PANEL)
    sql = f"""
        SELECT DISTINCT rsid, chromosome::VARCHAR AS chromosome, position, ref, alt,
                        gene_id AS geneId, beta, pvalue AS p
        FROM read_parquet('{path.name}')
        WHERE rsid IN ({ids}) AND pvalue > 0 AND pvalue < 5e-8
        ORDER BY rsid, geneId, chromosome, position, ref, alt
    """
    result = subprocess.check_output(["duckdb", "-json", "-c", sql], cwd=CACHE, text=True)
    return json.loads(result or "[]")


def main():
    CACHE.mkdir(exist_ok=True, parents=True)
    gtex.CACHE.mkdir(exist_ok=True, parents=True)
    d38, d37 = gtex.variations("GRCh38"), gtex.variations("GRCh37")
    markers = {vid: m for rsid in PANEL for vid, m in gtex.markers_for(rsid, d38, d37).items()}
    rows = []
    for dataset, (study_id, study, tissue, digest) in DATASETS.items():
        for row in associations(fetch(study_id, dataset, digest)):
            if not math.isfinite(row["beta"]) or not 0 < row["p"] < 5e-8:
                raise ValueError(f"Invalid effect in {dataset}: {row}")
            if {row["ref"], row["alt"]} - set("AGCT") or row["ref"] == row["alt"]:
                raise ValueError(f"Unexpected SNP in {dataset}: {row}")
            # Verify the Catalogue's GRCh38 allele against Ensembl. Only add a
            # GRCh37 position when the older assembly agrees on both alleles.
            vid = "chr{chromosome}_{position}_{ref}_{alt}_b38".format(**row)
            marker = markers.get(vid)
            if not marker or marker["rsid"] != row["rsid"]:
                raise ValueError(f"Marker identity mismatch: {row}")
            if "position37" in marker:
                row["position37"] = marker["position37"]
            rows.append(dict(row, gene=SYMBOLS[row["geneId"]], tissue=tissue, study=study, dataset=dataset))

    if len(rows) != 32 or len({r["rsid"] for r in rows}) != 20:
        raise ValueError("Panel changed. Review source coverage and provenance before rebuilding.")
    data = {
        "release": "eQTL Catalogue release 8",
        "coverage": f"Screened {len(PANEL)} markers across {len(DATASETS)} gene expression datasets. "
                    "Only variants in fine-mapped credible sets with nominal P < 5 × 10⁻⁸ are shown.",
        "attribution": "Adapted from the EMBL-EBI eQTL Catalogue, Kerimov et al. (2021, 2023), CC BY 4.0.",
        "url": "https://www.ebi.ac.uk/eqtl/Data_access/",
        "rows": rows,
    }
    print(len(rows), "associations for", len({r["rsid"] for r in rows}), "markers")
    OUTPUT.parent.mkdir(exist_ok=True, parents=True)
    OUTPUT.write_text(json.dumps(data, separators=(",", ":"), allow_nan=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
