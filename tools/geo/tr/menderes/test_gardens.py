"""Vegetation checks, including exact parity with the mobile selector."""
import json
import struct
import unittest

import numpy as np

from gardens import DATA_TYPE, WORK, DELTA, thin, encode
from relief import G


class GardenTest(unittest.TestCase):
    def test_stable_rotation_ties_and_half_up(self):
        a = np.zeros(7, DATA_TYPE)
        a['x'] = [-1950, -1950, -1950, -1590, -1590, -1590, -1100]
        a['z'] = 334010
        a['r'] = [8, 3, 3, 6, 4, 5, 7]
        a['c'] = np.arange(7)
        self.assertEqual(thin(a, -1, 167, .5)['c'].tolist(), [1, 2, 4, 5, 6])
        self.assertEqual(thin(a, -1, 167, .3)['c'].tolist(), [1, 4, 6])

    @unittest.skipUnless((WORK/'foliage.json').exists(), 'Run gardens.py for the live tree test')
    def test_tree_bytes_and_water(self):
        root = DELTA/'city'
        water = G.array('water')
        meta = json.loads((WORK/'foliage.json').read_text())
        for item in meta['tiles']:
            i, j, n = item['i'], item['j'], item['n']
            path = f'{i}_{j}.bin'
            data = (root/'trees'/path).read_bytes()
            self.assertEqual(struct.unpack_from('<4siiI', data), (b'TRE1', i, j, n))
            rows = np.frombuffer(data, DATA_TYPE, offset=16)
            self.assertEqual(len(rows), n)
            ix = np.floor((rows['x']-G.x)/G.dem).astype(int)
            iz = np.floor((rows['z']-G.z)/G.dem).astype(int)
            self.assertFalse(np.any(water[iz, ix]), path)
            for f in (30, 50):
                with self.subTest(cell=path, fraction=f):
                    target = (root/'packs'/f'trees_d{f}'/path).read_bytes()
                    self.assertEqual(target, encode(i, j, thin(rows, i, j, f/100)))


if __name__ == '__main__':
    unittest.main()
