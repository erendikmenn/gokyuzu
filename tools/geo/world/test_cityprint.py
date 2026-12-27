import json
import math
from pathlib import Path
import unittest
from unittest.mock import patch
import warnings

import numpy as np
from pyproj import Transformer
import rasterio as rio

import cityprint as cp


class CityPrintTests(unittest.TestCase):
    def test_bounds_follow_wgs84_not_utm_north(self):
        project = Transformer.from_crs(4326, 32635, always_xy=True)
        for key in (*cp.DEFAULTS, 'van'):
            site = cp.centre(key)
            lat, lon = site['lat'], site['lon']
            (x, z), coeff = cp.frame(lat, lon)
            for dx, dy in [(-2000, -2000), (2000, 2000), (-2000, 2000), (0, 0)]:
                e, n = project.transform(lon + dx/(111319.49079327358*math.cos(math.radians(lat))),
                                         lat - dy/111319.49079327358)
                u = (e-665970.929-x)/1000
                v = (4543471.274-n-z)/1000
                xy = np.dot(coeff, [u, v, u*u, u*v, v*v])
                np.testing.assert_allclose(xy, [dx, dy], atol=.002, rtol=0)
        self.assertEqual((cp.SPAN, cp.SIZE), (4000, 2048))

    def test_custom_centre_and_rejected_paths(self):
        self.assertEqual(cp.centre('galata,41.025556,28.974167'),
                         dict(id='galata', lat=41.025556, lon=28.974167))
        for arg in ('../outside,41,29', 'abc,nan,29', 'invalid-city-id', '/abc,41,29'):
            with self.assertRaises(ValueError):
                cp.centre(arg)

    def test_webp_preserves_alpha(self):
        pixels = np.zeros((32, 32, 4), np.uint8)
        pixels[:, 10:20] = (20, 20, 30, 132)
        pixels[:, 20:] = (155, 128, 102, 248)
        with warnings.catch_warnings(), rio.io.MemoryFile(cp.webp(pixels)) as data:
            warnings.simplefilter('ignore', rio.errors.NotGeoreferencedWarning)
            with data.open() as src:
                self.assertEqual(src.driver, 'WEBP')
                np.testing.assert_array_equal(src.read(4), pixels[:, :, 3])

    def test_missing_geometry_does_not_make_blank_overlay(self):
        with patch.object(cp, 'sources', return_value=([], [])):
            with self.assertRaisesRegex(ValueError, 'No city geometry'):
                cp.render(cp.centre('ist'), size=32)

    def test_manifest_keeps_previous_centres_and_replaces_same_id(self):
        previous = [cp.centre('ank'), cp.centre('ist')]
        new = cp.centre('ist,41.02,28.97')
        writes = {}
        with patch.object(Path, 'mkdir'), patch.object(Path, 'exists', return_value=True), \
                patch.object(Path, 'read_text', return_value=json.dumps(previous)), \
                patch.object(cp, 'render', return_value=np.ones((16, 16, 4), np.uint8)), \
                patch.object(cp, 'save', side_effect=writes.__setitem__), \
                patch('builtins.print'):
            cp.bake([new])
        self.assertEqual(json.loads(writes[cp.OUT/'manifest.json']), [previous[0], new])
        self.assertIn(cp.OUT/'ist.webp', writes)

    @unittest.skipUnless(Path('assets/ist/city/l0/0_0.glb').is_file(), 'local İstanbul meshes')
    def test_real_roofs_trees_and_shadows(self):
        pixels = cp.render(cp.centre('ist'), size=512)
        alpha = pixels[:, :, 3]
        self.assertGreater((alpha >= 240).sum(), 1000)
        self.assertGreater(((alpha > 80) & (alpha < 160)).sum(), 1000)
        self.assertGreater((alpha == 0).sum(), 50000)
        self.assertTrue(np.any((pixels[:, :, 1] > pixels[:, :, 0]) & (alpha > 200)))


if __name__ == '__main__':
    unittest.main()
