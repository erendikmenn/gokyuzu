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
            grid = cp.target_grid(site, cp.SIZE)
            for dx, dy in [(-2000, -2000), (2000, 2000), (-2000, 2000), (0, 0)]:
                lng = lon + dx/(111319.49079327358*math.cos(math.radians(lat)))
                phi = lat - dy/111319.49079327358
                pixel = (1024 + dx*2048/4000, 1024 + dy*2048/4000)
                np.testing.assert_allclose(grid @ pixel, [lng, phi], atol=1e-12, rtol=0)
                e, n = project.transform(lng, phi)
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

    def test_reject_symlinks_before_writing(self):
        with patch.object(cp, 'render') as render, patch.object(Path, 'write_bytes') as write:
            for checks in ([True], [False, True], [False, False, True]):
                with patch.object(Path, 'is_symlink', side_effect=checks):
                    with self.assertRaisesRegex(ValueError, 'symlink'):
                        cp.bake([cp.centre('ist')])
            for checks in ([True], [False, True]):
                with patch.object(Path, 'is_symlink', side_effect=checks):
                    with self.assertRaisesRegex(ValueError, 'symlink'):
                        cp.save(cp.OUT/'ist.webp', b'')
            render.assert_not_called()
            write.assert_not_called()

    def test_missing_geometry_does_not_make_blank_overlay(self):
        with patch.object(cp, 'sources', return_value=([], [])), patch.object(cp, 'landmarks', return_value=[]):
            with self.assertRaisesRegex(ValueError, 'No city geometry'):
                cp.render(cp.centre('ist'), size=32)

    def test_road_park_sea_pier_and_roof_occlusion(self):
        data = np.array([[[64, 4, 0, 14, 160]], [[106, 255, 0, 200, 116]],
                         [[212, 244, 0, 100, 210]]], dtype=np.uint8)
        asphalt, grass, water, pier, paving = cp.street_color(data, np.zeros((1, 5)))[0]
        self.assertGreater(asphalt[3], 210)
        self.assertGreater(paving[0], asphalt[0])
        self.assertGreater(grass[1], grass[0])
        self.assertEqual(water[3], 0)
        self.assertGreater(pier[3], 200)
        top = np.zeros((1, 5, 4), np.uint8)
        top[0, 0] = [180, 120, 110, 255]
        result = cp.over_ground(top, data)
        np.testing.assert_array_equal(result[0, 0], top[0, 0])
        self.assertEqual(result[0, 2, 3], 0)
        np.testing.assert_array_equal(result, cp.over_ground(top, data))

    def test_coarse_street_tint_leaves_background_transparent(self):
        data = np.array([[[0, 12, 30, 0]], [[0, 0, 0, 29]]], np.uint8)
        empty, ambient, minor, main = cp.street_color(data, np.zeros((1, 4)))[0]
        self.assertEqual(empty[3], 0)
        self.assertEqual(ambient[3], 0)
        self.assertGreater(minor[3], 0)
        self.assertGreater(main[3], minor[3])
        self.assertLess(main[3], 128)

    @unittest.skipUnless(Path('assets/ist/landmarks/galata_bridge.glb').is_file(), 'local bridges')
    def test_galata_deck_geographic_alignment(self):
        site = cp.centre('ist')
        with patch.object(cp, 'sources', return_value=([], [])), patch.object(cp, 'daylight', return_value=None):
            pixels = cp.render(site, size=1024)
        x = int(512+(28.973185-site['lon'])*cp.METRES*math.cos(math.radians(site['lat']))*1024/4000)
        y = int(512+(site['lat']-41.020037)*cp.METRES*1024/4000)
        self.assertGreater(pixels[y, x, 3], 235)
        self.assertGreater(pixels[y, x, 0], 60)
        self.assertEqual(pixels[y, x+28, 3], 0)
        self.assertEqual(pixels[y, x-28, 3], 0)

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
