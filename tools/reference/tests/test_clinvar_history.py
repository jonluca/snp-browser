import io
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from clinvar_history import COLUMNS, changes, snapshot


def stream(**updates):
    fields = [COLUMNS.get(i, "-") for i in range(43)]
    rows = ["\t".join(fields)]
    for build in updates.pop("builds", ["GRCh37", "GRCh38"]):
        row = ["-"] * len(fields)
        values = {
            "#AlleleID": "4", "Type": "single nucleotide variant", "GeneSymbol": "EXAMPLE",
            "ClinicalSignificance": "Uncertain significance", "RS# (dbSNP)": "22",
            "RCVaccession": "RCV000000123", "PhenotypeIDS": "MedGen:123",
            "PhenotypeList": "Example condition", "OriginSimple": "germline",
            "Assembly": build, "ChromosomeAccession": "NC_000001.11" if build == "GRCh38" else "NC_000001.10",
            "Chromosome": "1", "ReviewStatus": "criteria provided, single submitter",
            "VariationID": "12", "PositionVCF": "110" if build == "GRCh38" else "120",
            "ReferenceAlleleVCF": "T", "AlternateAlleleVCF": "C",
        }
        for name, value in (values | updates).items():
            row[fields.index(name)] = value
        rows.append("\t".join(row))
    return snapshot(io.StringIO("\n".join(rows)))


class HistoryTest(unittest.TestCase):
    def test_require_actual_change_in_one_or_both_fields(self):
        self.assertEqual(list(changes(stream(), stream())), [])
        changed, = changes(stream(), stream(ClinicalSignificance="Likely benign"))
        self.assertEqual((changed["before"], changed["after"]), ("Uncertain significance", "Likely benign"))
        self.assertEqual((changed["position37"], changed["position38"]), (120, 110))
        review, = changes(stream(), stream(ReviewStatus="reviewed by expert panel"))
        self.assertEqual(review["reviewAfter"], "reviewed by expert panel")
        self.assertEqual(review["before"], review["after"])

    def test_filter_compound_condition_names_even_for_a_single_rcv(self):
        row = {"PhenotypeList": "One condition;Another condition"}
        self.assertEqual(list(changes(stream(**row), stream(**row, ClinicalSignificance="Benign"))), [])

    def test_condition_identity_coverage_and_placement_changes_are_not_reclassifications(self):
        for edit in [
            {"builds": []}, {"builds": ["GRCh37"]}, {"builds": ["GRCh38", "GRCh38"]},
            {"PhenotypeIDS": "MedGen:456"}, {"PhenotypeList": "not provided"}, {"PhenotypeList": "First;Second"},
            {"RCVaccession": "RCV000000999"}, {"RCVaccession": "RCV000000123|RCV000000999"},
            {"VariationID": "14"}, {"#AlleleID": "5"}, {"RS# (dbSNP)": "123"},
            {"PositionVCF": "99"}, {"ReferenceAlleleVCF": "G"}, {"AlternateAlleleVCF": "CT"},
            {"OriginSimple": "somatic"}, {"Oncogenicity": "Oncogenic"},
        ]:
            with self.subTest(edit=edit):
                before = stream()
                after = stream(ClinicalSignificance="Benign", **edit)
                self.assertEqual(list(changes(before, after)), [])
