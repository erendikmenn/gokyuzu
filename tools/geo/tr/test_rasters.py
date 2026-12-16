"""Geographic checks for the offline raster bake. The first two run without the cache."""
import unittest

import numpy as np
from scipy.ndimage import map_coordinates

from common import E0, N0, local, geographic
from rasters import BASE, INSETS, FIELDS


class RasterChecks(unittest.TestCase):
    def test_alignment(self):
        for g in (BASE, *INSETS):
            self.assertEqual(g.transform(True) @ (.5, .5), (g.x+E0, N0-g.z))
            self.assertEqual(g.transform(False) @ (0, 0), (g.x+E0, N0-g.z))
            self.assertEqual((g.x-BASE.x) % 4096, 0)
            self.assertEqual((g.z-BASE.z) % 4096, 0)

    def test_city_coverage(self):
        for g, c in zip(INSETS, [(32.849, 39.925), (27.144, 38.430)]):
            x, z = local(*c)
            self.assertTrue(g.contains(x-15500, z-15500, 31000))
            np.testing.assert_allclose(geographic(x, z), c, atol=1e-7, rtol=0)
        for field in FIELDS:
            x, z = field['center']['x'], field['center']['z']
            self.assertTrue(any(g.contains(x-8500, z-8500, 17000) for g in INSETS))

    @unittest.skipUnless(INSETS[-1].path('water').exists(), 'Run rasters.py first')
    def test_airport_grade(self):
        for field in FIELDS:
            cx, cz = field['center']['x'], field['center']['z']
            grid = next(g for g in INSETS if g.contains(cx, cz, 0))
            dem, sea = grid.array('height'), grid.array('water')
            for x0, z0, x1, z1 in field.get('platforms', ()):
                i, j = grid.coord(cx+x0, cz+z0, True)
                u, v = grid.coord(cx+x1, cz+z1, True)
                np.testing.assert_allclose(dem[j+1:v, i+1:u], field['elevation'], atol=.001)
                self.assertFalse(sea[j+1:v, i+1:u].any())
            for strip in field['runways']:
                a, b = strip['ends']
                x = np.linspace(a['x'], b['x'], 128)
                z = np.linspace(a['z'], b['z'], 128)
                ramp = np.linspace(a['elevation'], b['elevation'], 128)
                for offset in [-20, 0, 20]:
                    sx = x - offset*(b['z']-a['z'])/strip['length']
                    sz = z + offset*(b['x']-a['x'])/strip['length']
                    at = [(sz-grid.z)/grid.dem, (sx-grid.x)/grid.dem]
                    self.assertFalse(map_coordinates(sea, at, order=0).any())
                    np.testing.assert_allclose(map_coordinates(dem, at, order=1), ramp, atol=.025, rtol=0)

    @unittest.skipUnless(INSETS[-1].path('water').exists(), 'Run rasters.py first')
    def test_water_alignment(self):
        for g, lon, lat, water in [(BASE, 28.5, 40.7, True), (BASE, 30.5, 39.8, False),
                                   (INSETS[1], 27.104, 38.445, True), (INSETS[1], 27.1287, 38.4189, False)]:
            x, z = local(lon, lat)
            i, j = g.coord(x, z, height=True)
            self.assertEqual(g.array('water')[j, i], water)
            if water:
                self.assertAlmostEqual(g.array('height')[j, i], 0, delta=.08)
            i, j = g.coord(x, z)
            self.assertEqual(g.array('rgb')[j, i, 3] == 0, water)


if __name__ == '__main__':
    unittest.main()
