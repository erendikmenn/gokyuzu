import io
import unittest

import numpy as np
from PIL import Image

import glacier as gl


class GlacierTests(unittest.TestCase):
    def setUp(self):
        self.rgba = np.full((512, 512, 4), [61, 96, 132, 0], dtype=np.uint8)
        self.cover = np.full((512, 512), 80, dtype=np.uint8)
        self.height = np.full((512, 512), 3050, dtype=np.float32)

    def test_north_up_pixel_centre_sampling(self):
        y, x = np.indices((1200, 1200), dtype=np.float32)
        page = gl.grid(2*x + y, 4, 3, 1, 3)
        np.testing.assert_allclose(page, [
            [2248.5, 2448.5, 2648.5],
            [2348.5, 2548.5, 2748.5],
            [2448.5, 2648.5, 2848.5],
        ], atol=.001)
        edges = gl.grid(x, 20, 19, 0, 512)
        self.assertEqual(edges[0, -1], 1199)
        for args in [(20, 20, 1, 512), (0, 0, 0, 512), (4, 1, -1, 512)]:
            with self.assertRaises(ValueError):
                gl.grid(x, *args)

    def test_no_snow_no_change(self):
        # A high lake is still open water. An unclassified pixel cannot be
        # turned into terrain solely because the DEM is high.
        self.cover[0, :4] = [0, 60, 100, 90]
        for alt in [0, 2310, 4200]:
            self.height.fill(alt)
            result, stats = gl.recover(self.rgba, self.cover, self.height, 46, 4)
            np.testing.assert_array_equal(result, self.rgba)
            self.assertEqual(sum(stats.values()), 0)

    def test_ice_rock_water_and_resolved_observations(self):
        self.cover[135:160, 220:230] = 70
        self.cover[130:135, 220:230] = 60
        self.cover[131, 220:230] = 100
        self.rgba[139:147, 221:223] = [198, 205, 212, 255]
        self.rgba[148, 221] = [224, 222, 227, 245]
        self.height.fill(170)
        self.height[135, 221] = 160
        self.cover[143, 224:230] = [0, 10, 30, 50, 80, 90]
        before = self.rgba.copy()
        result, stats = gl.recover(self.rgba, self.cover, self.height, 46, 4)
        np.testing.assert_array_equal(before, self.rgba)
        revised = (result != before).any(axis=2)
        self.assertEqual(revised.sum(), stats['estimated'])
        self.assertEqual(stats['observed'], 0)
        self.assertTrue(np.all(result[revised, 3] == 255))
        self.assertTrue(np.all(result[revised, :3].min(axis=1) > 100))
        self.assertTrue(revised[135, 222])
        self.assertFalse(revised[135, 221])
        self.assertFalse(revised[self.rgba[:, :, 3] >= 245].any())
        self.assertFalse(revised[143, 224:230].any())
        self.assertFalse(revised[self.cover == 80].any())
        # North/south pixel pitch is ~54 m. Three rock rows border this snow.
        self.assertEqual(stats['rock'], 30)
        self.assertFalse(revised[131].any())
        self.assertTrue(revised[132, 220:230].all())
        np.testing.assert_array_equal(np.asarray(Image.open(io.BytesIO(gl.encode(result))).convert('RGBA')), result)
        repeated, counts = gl.recover(result, self.cover, self.height, 46, 4)
        np.testing.assert_array_equal(repeated, result)
        self.assertEqual(sum(counts.values()), 0)

    def test_previous_observation_before_estimate(self):
        self.cover[32, :4] = 70
        previous = np.zeros((4, 512, 512), dtype=np.float32)
        previous[:, 32, 0] = [3012, 3312, 3524, 4000]
        previous[:, 32, 1] = [450, 1200, 600, 125]  # dark water-like signal
        previous[:, 32, 4] = previous[:, 32, 0]  # outside snow
        self.rgba[32, 3] = [30, 39, 45, 255]
        sample, stats = gl.recover(self.rgba, self.cover, self.height, -45, 20, previous)
        self.assertEqual(stats, {'observed': 1, 'estimated': 2, 'rock': 0})
        np.testing.assert_array_equal(sample[32, 0, :3], gl.grade(previous[:3]*.0001)[32, 0])
        np.testing.assert_array_equal(sample[32, 3:], self.rgba[32, 3:])
        self.assertEqual(sample[32, 1, 3], 255)
        previous[3, 0, 0] = np.nan
        with self.assertRaises(ValueError):
            gl.recover(self.rgba, self.cover, self.height, -45, 20, previous)


if __name__ == '__main__':
    unittest.main()
