"""Verify that depth detail fits outside the active image at all quality tiers."""
import unittest

import numpy as np
from PIL import Image

from shoals import N, U, V, W, H, TERRAIN
from common import REGION, Z0, OUT


class ShoalTest(unittest.TestCase):
    def test_atlas_bounds(self):
        self.assertGreater(Z0+V*256, REGION['local']['maxZ'])
        self.assertLessEqual(U+W, N)
        self.assertLessEqual(V+H, N)

    @unittest.skipUnless((TERRAIN/'water_depth.png').exists(), 'Run shoals.py for the image checks')
    def test_unchanged_elsewhere(self):
        for size, limit in ((N, 90000), (2048, 41000), (1024, 14000)):
            name = 'water_depth.png' if size == N else f'packs/water_depth_{size}.png'
            src, dst = OUT/'terrain'/name, TERRAIN/name
            self.assertLess(dst.stat().st_size-src.stat().st_size, limit)
            with Image.open(src) as a, Image.open(dst) as b:
                self.assertEqual(a.size, b.size)
                s = N//size
                a, b = np.asarray(a), np.asarray(b)
                changed = np.any(a != b, axis=2)
                rows, cols = np.nonzero(changed)
                self.assertGreater(len(rows), 100)
                self.assertGreaterEqual(min(rows), V//s)
                self.assertGreaterEqual(min(cols), U//s)
                self.assertLess(max(rows), (V+H)//s)
                self.assertLess(max(cols), (U+W)//s)


if __name__ == '__main__':
    unittest.main()
