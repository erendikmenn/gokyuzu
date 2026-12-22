"""Geographic checks for the offline raster bake. The first three run without the cache."""
import unittest

import numpy as np
from scipy.ndimage import map_coordinates

from common import E0, N0, local, geographic
from rasters import BASE, INSETS, FIELDS, Grid, grade_airport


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
            if field['icao'] not in ('LTAC', 'LTBJ', 'LTBL'):          # (the later fields have cells of their own: cells.py)
                continue
            x, z = field['center']['x'], field['center']['z']
            self.assertTrue(any(g.contains(x-8500, z-8500, 17000) for g in INSETS))

    def test_cut(self):
        """What the ways to a runway along x take away: woods and roofs all along, a ridge only right before it."""
        def ground(icao, *bumps):
            g = Grid('test', -8192, -4096, 16384, 8, 8)
            at = np.arange(2049)*8.-8192
            x, z = at[None], (np.arange(1025)*8.-4096)[:, None]
            h = np.full((1025, 2049), 100, 'float32')
            for d, height, wide in bumps:                              # (east of the runway's end, across the way)
                h += height*np.clip(1-np.abs(x-1000-d)/wide, 0, 1)
            before = h.copy()
            ends = [dict(ident='06', x=-1000, z=0, elevation=100), dict(ident='24', x=1000, z=0, elevation=100)]
            grade_airport(g, h, dict(icao=icao, center=dict(x=0, z=0), elevation=100, runways=[dict(length=2000, width=45, ends=ends)]))
            return lambda d, side=0: (float(h[(side+4096)//8, (d+9192)//8]), float(before[(side+4096)//8, (d+9192)//8])), h
        at, _ = ground('XXXX', (2200, 40, 900), (2200, 20, 60), (3600, 150, 400))
        self.assertAlmostEqual(at(2200)[0], 100+2150*.021, delta=1)      # woods on a rise 2.2 km out: gone
        self.assertGreater(at(2200)[1], 159)
        self.assertAlmostEqual(*at(3600), delta=1)                       # a ridge 3.6 km out stays as high as it is
        self.assertAlmostEqual(*at(3600, 1600), delta=.01)               # and nothing changes beside the way
        walls = []
        for icao in ('XXXX', 'LTBV'):
            at, h = ground(icao, (900, 90, 350))                         # (a slope of 0.26 by itself)
            self.assertLess(at(900)[0], 165)                             # one of 190 m right before the runway is cut
            walls.append(np.hypot(*np.gradient(h[:, 1200:1500], 8)).max())
        self.assertGreater(walls[0], .5)
        self.assertLess(walls[1], .35)                                   # (rasters.RIDGE: sides like a valley)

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
