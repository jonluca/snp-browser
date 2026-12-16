"""Build a public single-tissue expression panel. No personal data is read."""
import datetime
import hashlib
import json
import math
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from subprocess import check_output
from urllib.parse import urlencode

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / ".reference-cache/expression/gtex"
OUTPUT = ROOT / "src/data/expression"
RELEASE = "gtex_v11"
PANEL = """rs12740374 rs2228145 rs16891982 rs12913832 rs1801133 rs4988235 rs1421085
rs9939609 rs2472297 rs1229984 rs671 rs429358 rs7412 rs1805007 rs6265 rs5751876
rs174546 rs174547 rs174548 rs174550 rs174556 rs174557 rs174560 rs1535 rs2231142 rs601338
rs1801131 rs7903146 rs1800497 rs16969968 rs1051730 rs10830963 rs1801282 rs1800795
rs4680 rs1805087 rs1815739 rs1042713 rs1800544 rs1800629 rs12255372 rs1801260
rs10455872 rs1800562 rs1799945 rs1800896 rs713598 rs10246939 rs1726866
rs2470893 rs1056836 rs12979860 rs1045642 rs6591536 rs776746 rs4149056
rs10423928 rs1049353 rs3782886 rs1137101 rs1137100 rs762551 rs12203592
rs1800407 rs1042602 rs1805008 rs3827760 rs17822931 rs8050136 rs7041
rs2282679 rs1544410 rs731236 rs1800012 rs1042522 rs4343 rs1333049
rs6716901 rs4986790 rs7901695 rs662799 rs1800588 rs780094 rs1260326
rs2479409 rs6511720 rs1800961 rs1042031 rs2854116 rs964184 rs328 rs708272
rs699 rs5186 rs4607103 rs2943641 rs1799983 rs9930506 rs17782313 rs7495174""".split()


def load(url):
    path = CACHE / (hashlib.sha256(url.encode()).hexdigest() + ".json")
    if not path.exists():
        raw = check_output(["curl", "--max-time", "120", "--retry", "3", "-fsSL", url])
        json.loads(raw)
        path.write_bytes(raw)
    return json.loads(path.read_bytes())


def variations(build):
    host = "grch37.rest.ensembl.org" if build == "GRCh37" else "rest.ensembl.org"
    path = CACHE / (host + "-vars.json")
    if not path.exists():
        raw = check_output(["curl", "--max-time", "120", "--retry", "3", "-fsSL",
                           "-H", "Content-Type: application/json", "-H", "Accept: application/json",
                           "-d", json.dumps({"ids": PANEL}), f"https://{host}/variation/human"])
        json.loads(raw)
        path.write_bytes(raw)
    data = json.loads(path.read_bytes())
    if set(data) != set(PANEL):
        raise ValueError(f"Incomplete or stale Ensembl {build} batch")
    return data


def placement(rsid, build, data):
    mappings = [m for m in data["mappings"] if (
        m["assembly_name"] == build and m["coord_system"] == "chromosome"
        and m["strand"] == 1 and m["start"] == m["end"]
        and m["seq_region_name"] in {str(i) for i in range(1, 23)}
    )]
    return mappings[0] if data["name"] == rsid and len(mappings) == 1 else None


def markers_for(rsid, d38, d37):
    grch38 = placement(rsid, "GRCh38", d38[rsid])
    grch37 = placement(rsid, "GRCh37", d37[rsid])
    if not grch38:
        return {}
    chrom, position = grch38["seq_region_name"], grch38["start"]
    ref, *alts = grch38["allele_string"].split("/")
    variants = {}
    for alt in alts:
        if ref == alt or ref not in list("ACGT") or alt not in list("ACGT"):
            continue
        marker = dict(rsid=rsid, chromosome=chrom, position=position, ref=ref, alt=alt)
        if (grch37 and grch37["seq_region_name"] == chrom
                and grch37["allele_string"].split("/")[0] == ref
                and alt in grch37["allele_string"].split("/")[1:]):
            marker["position37"] = grch37["start"]
        variants[f"chr{chrom}_{position}_{ref}_{alt}_b38"] = marker
    return variants


def gtex_rows(markers):
    endpoint = "https://gtexportal.org/api/v2/association/singleTissueEqtl?"
    keys = list(markers)
    rows = []
    dates = set()
    batches = [keys[offset:offset + 44] for offset in range(0, len(keys), 44)]
    urls = [endpoint + urlencode(dict(variantId=batch, datasetId=RELEASE, itemsPerPage=10000), doseq=True)
            for batch in batches]
    with ThreadPoolExecutor(max_workers=3) as pool:
        results = list(pool.map(load, urls))
    for url, batch, data in zip(urls, batches, results):
        cached = CACHE / (hashlib.sha256(url.encode()).hexdigest() + ".json")
        dates.add(datetime.datetime.fromtimestamp(cached.stat().st_mtime, datetime.timezone.utc).strftime("%m/%d/%y"))
        if data["paging_info"]["totalNumberOfItems"] != len(data["data"]):
            raise ValueError("Incomplete GTEx response")
        for hit in data["data"]:
            marker = markers[hit["variantId"]]
            if hit["variantId"] not in batch or hit["datasetId"] != RELEASE:
                raise ValueError("Unexpected GTEx result")
            if hit["snpId"] != marker["rsid"] or not hit.get("geneSymbol"):
                continue
            if not math.isfinite(hit["nes"]) or not 0 < hit["pValue"] <= 1:
                raise ValueError("Invalid summary statistic")
            rows.append(dict(**marker, gene=hit["geneSymbol"], geneId=hit["gencodeId"],
                             tissue=hit["tissueSiteDetailId"].replace("_", " "),
                             study="GTEx", dataset=RELEASE, beta=hit["nes"], p=hit["pValue"]))
    if not rows:
        raise ValueError("No matched GTEx variants")
    return sorted(rows, key=lambda x: (x["rsid"], x["geneId"], x["tissue"])), sorted(dates)


def encode(rows):
    # Encode repeated marker, gene and tissue metadata once. Preserve the full
    # reported effect and P value without rounding to display precision.
    markers, genes, tissues = {}, {}, {}
    values = []
    for row in rows:
        marker = tuple((k, row[k]) for k in ("rsid", "chromosome", "position", "position37", "ref", "alt") if k in row)
        gene = (row["gene"], row["geneId"])
        values.append([markers.setdefault(marker, len(markers)),
                       genes.setdefault(gene, len(genes)),
                       tissues.setdefault(row["tissue"], len(tissues)),
                       row["beta"], row["p"]])
    return dict(markers=[dict(m) for m in markers], genes=list(genes), tissues=list(tissues),
                associations=values, dataset=RELEASE)


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    OUTPUT.mkdir(parents=True, exist_ok=True)
    d38, d37 = variations("GRCh38"), variations("GRCh37")
    markers = {vid: m for rsid in PANEL for vid, m in markers_for(rsid, d38, d37).items()}
    rows, dates = gtex_rows(markers)
    if len(rows) != 4228 or len({r["rsid"] for r in rows}) != 90:
        raise ValueError("GTEx panel changed. Review source coverage and provenance before rebuilding.")
    dataset = dict(
        release="GTEx v11", url="https://gtexportal.org/home/datasets/",
        coverage=f"Significant single-tissue gene expression associations from a fixed selection of {len(PANEL)} "
                 "public SNPs. Only variants with matching Ensembl placements and GTEx IDs and named genes are shown.",
        attribution="The data used for the analyses described in this manuscript were obtained from: the GTEx Portal on "
                    + ", ".join(dates) + ". This snapshot does not reflect the most current or accurate data available "
                    "from the GTEx Portal.",
        **encode(rows),
    )
    (OUTPUT / "gtex.json").write_text(json.dumps(dataset, separators=(",", ":")) + "\n")
    print(len(rows), "associations for", len({r['rsid'] for r in rows}), "markers")


if __name__ == "__main__":
    main()
