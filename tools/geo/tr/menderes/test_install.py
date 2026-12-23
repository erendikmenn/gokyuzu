"""Regression checks for overlaying scenery onto another regional bake."""
import struct
import unittest
import zlib

from install import (PIN_BYTES, combine_height, decode_pins, digest, encode, pack_group,
                     preserve_ancestors, tree_counts, unpack_group, update_rows)
from terrain_heightfiles import TILE_BYTES


class MergeTest(unittest.TestCase):
    def test_common_ancestor_from_new_airport(self):
        old, revised, child = [bytes([i])*PIN_BYTES for i in range(3)]
        a, b = (4, 2, 9), (11, 334, 1260)
        h = encode(dict(q=.1, tiles=[a, b]))
        data = zlib.compress(struct.pack('<I', len(h))+h+old+child)
        out = preserve_ancestors(data, {a: revised})
        self.assertEqual(decode_pins(out)[1], {a: revised, b: child})
        self.assertEqual(preserve_ancestors(out, {a: revised}), out)
        with self.assertRaises(ValueError):
            preserve_ancestors(data, {b: revised})

    def test_partial_height_group(self):
        a, b, c = [bytes([i])*TILE_BYTES for i in range(3)]
        previous = pack_group([(0, 0, a), (0, 1, b)])
        added = pack_group([(0, 0, c), (0, 1, a)])
        merged = combine_height(previous, added, [(0, 0)], {'0,0': digest(a)})
        self.assertEqual(unpack_group(merged), {(0, 0): c, (0, 1): b})
        with self.assertRaises(ValueError):
            combine_height(previous, added, [(0, 1)], {})

    def test_tree_counts_and_idempotent_records(self):
        buf = struct.pack('<4siiI', b'TRE1', -77, 154, 3)
        for species in (2, 8, 2):
            buf += struct.pack('<ffBBBB', 0, 0, species, 24, 52, 27)
        self.assertEqual(tree_counts(buf), {2: 2, 8: 1})
        city = {'i': -77, 'j': 141, 'n': 71}
        strip = {'i': -77, 'j': 154, 'n': 24}
        new = dict(strip, n=91)
        result = update_rows([city, strip], [new])
        self.assertEqual(result, [city, new])
        self.assertEqual(update_rows(result, [new]), result)


if __name__ == '__main__':
    unittest.main()
