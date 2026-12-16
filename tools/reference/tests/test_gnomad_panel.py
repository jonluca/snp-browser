import gzip
import json
from pathlib import Path
import struct
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from gnomad_panel import CHROMOSOMES, MIN_AC, MIN_AN, ROOT, combine, frequencies, read_index, unpack_blocks


def bgzf(data):
    # Add the standard FEXTRA field to a gzip block.
    block = gzip.compress(data)
    return (block[:3] + b"\x04" + block[4:10] + b"\x06\0BC\x02\0"
            + struct.pack("<H", len(block) + 7) + block[10:])


class GnomadPanelTest(unittest.TestCase):
    def test_tabix_offsets_and_block_integrity(self):
        first = bgzf(b"partial\n1\t")
        data = first + bgzf(b"row\nnext")
        begin, end = 8, (len(first) << 16) + 4
        index = (b"TBI\x01" + struct.pack("<8i", 1, 2, 1, 2, 0, 35, 0, 5) + b"chr1\0"
                 + struct.pack("<iiQQ", 0, 2, begin, end))
        offsets = read_index(gzip.compress(index))
        self.assertEqual(b"".join(unpack_blocks(data, *offsets["chr1"])), b"1\trow\n")
        with self.assertRaises(ValueError):
            list(unpack_blocks(data[:10], begin, end))
        with self.assertRaises(gzip.BadGzipFile):
            list(unpack_blocks(data[:-8] + bytes(8), begin, end))

    def test_snp_counts_are_global_and_require_pass(self):
        valid = (20, "rs42", "C", "T", b"PASS", b"AC_XX=1;AC=10;AN=2500;AF=0.004;AN_XX=333")
        rows = [valid, (*valid[:4], b"AS_VQSR", valid[5]), (*valid[:3], "TA", *valid[4:]),
                (*valid[:5], b"AC=2;AN=1000;AF=0.002"), (*valid[:5], b"AC=6;AN=500;AF=0.012")]
        self.assertEqual(list(frequencies(rows)), [(20, "rs42", "C", "T", 10, 2500)])
        for bad in [b"AC=10;AN=2500;AF=0.04", b"AC=12;AN=0;AF=0", b"AC=2501;AN=2500;AF=1"]:
            with self.assertRaises(ValueError):
                list(frequencies([(*valid[:5], bad)]))

    def test_grch37_requires_unique_concordant_position(self):
        genome = [(123, "rs90", "G", "C", b"PASS", b"AC=5;AN=1000;AF=0.005")]
        expected = "rs90 1 145 123 G C 5 1000"
        site = (145, "rs90", "G", "T,C")
        self.assertEqual(list(combine("1", genome, [site])), [expected])
        for candidates in [[], [(145, "rs91", "G", "C")], [(145, "rs90", "A", "C")],
                           [(145, "rs90", "G", "T")], [site, (148, "rs90", "G", "C")]]:
            self.assertEqual(list(combine("1", genome, candidates)), [expected.replace("145", "-")])

    def test_bundled_genome_release(self):
        data = json.loads((ROOT / "src/data/gnomadPanel.json").read_text())
        chromosomes = set()
        seen = set()
        for line in data["rows"]:
            rsid, chrom, p37, p38, ref, alt, ac, an = line.split()
            self.assertRegex(rsid, r"^rs[1-9]\d*$")
            self.assertTrue(int(p38) > 0 and (p37 == "-" or int(p37) > 0))
            self.assertTrue(ref != alt and ref in set("ACGT") and alt in set("ACGT"))
            self.assertTrue(MIN_AC <= int(ac) <= int(an) and int(an) >= MIN_AN)
            identity = (chrom, p38, ref, alt)
            self.assertNotIn(identity, seen)
            seen.add(identity)
            chromosomes.add(chrom)
        self.assertEqual(chromosomes, set(CHROMOSOMES))
        self.assertIn("rs429358 19 45411941 44908684 T C 23933 152092", data["rows"])
        self.assertIn("rs4988235 2 136608646 135851076 G A 60356 152102", data["rows"])


if __name__ == "__main__":
    unittest.main()
