"""The coastal light field fits the unused margin, outside all three original cities."""
import json
import unittest

import numpy as np
from PIL import Image

from sector import TERRAIN
from common import OUT, local as project
from twilight import CELL, N, H, W, U, V, INSET, local


class LightingTest(unittest.TestCase):
    def test_rotated_coverage(self):
        for lon, lat in [(26.9954, 38.06755), (27.05558, 38.04991), (27.07307, 38.02531),
                         (27.0954, 38.01694), (27.12549, 38.01410), (27.186, 38.023)]:
            i, j = local(*project(lon, lat))
            self.assertTrue(.02*W < i < .98*W and .02*H < j < .98*H, (lon, lat))
        self.assertLessEqual(CELL*2, 32)

    @unittest.skipUnless((TERRAIN/'night_lights.json').exists(), 'Run twilight.py before testing the baked pair')
    def test_original_outside_and_mobile_parity(self):
        full = None
        for suffix, k in [('', 1), ('packs/night', 2)]:
            meta = json.loads((TERRAIN/suffix/'night_lights.json').read_text())
            self.assertEqual(meta.pop('coast'), INSET)
            self.assertEqual(meta, json.loads((OUT/'terrain'/suffix/'night_lights.json').read_text()))
            x, z, w, h = U//k, V//k, W//k, H//k
            old = np.asarray(Image.open(OUT/'terrain'/suffix/'night_lights.png').convert('RGB'))
            new = np.asarray(Image.open(TERRAIN/suffix/'night_lights.png').convert('RGB'))
            self.assertEqual(old.shape, (N//k, N//k, 3))
            outside = np.any(new != old, axis=2)
            outside[z:z+h, x:x+w] = False
            self.assertFalse(outside.any())
            patch = new[z:z+h, x:x+w]
            self.assertGreater(int(np.count_nonzero(patch[:, :, 0] > 190)), 300)
            if full is None:
                full = Image.fromarray(patch)
            else:
                np.testing.assert_array_equal(patch, np.asarray(full.resize((w, h), Image.Resampling.BOX)))


if __name__ == '__main__':
    unittest.main()
