from io import BytesIO
import unittest
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit
import warnings

import numpy as np
from pyproj import Geod
import rasterio as rio
from rasterio.io import MemoryFile

import orthophoto as ortho


def png(pixels):
    bands, height, width = pixels.shape
    with MemoryFile() as mem:
        with mem.open(driver='PNG', width=width, height=height, count=bands, dtype='uint8') as out:
            out.write(pixels)
        return mem.read()


class OrthophotoTests(unittest.TestCase):
    def test_download_limit(self):
        with patch.object(ortho, 'urlopen', return_value=BytesIO(b'abcde')):
            with self.assertRaisesRegex(ValueError, 'Oversized'):
                ortho.download('https://example.invalid/', limit=4)

    def test_reject_symlinks_before_download(self):
        with patch.object(ortho, 'download') as fetch:
            for checks in ([True], [False, True], [False, False, True]):
                with patch.object(ortho.Path, 'is_symlink', side_effect=checks):
                    with self.assertRaisesRegex(ValueError, 'symlink'):
                        ortho.bake('lszh')
            fetch.assert_not_called()

    def test_four_km_geographic_footprints(self):
        earth = Geod(ellps='WGS84')
        for site, lon, lat in [('ksfo', -122.375, 37.619), ('lszh', 8.549, 47.458), ('aletsch', 8.126, 46.538)]:
            west, south, east, north = ortho.BOUNDS[site]
            self.assertLess(west, lon)
            self.assertLess(lon, east)
            self.assertLess(south, lat)
            self.assertLess(lat, north)
            for x, y in [(west, lat), (east, lat), (lon, south), (lon, north)]:
                self.assertAlmostEqual(earth.inv(lon, lat, x, y)[2], 2000, delta=.01)

    def test_naip_preserves_geographic_rectangle(self):
        url = urlsplit(ortho.source('ksfo'))
        self.assertEqual(url.hostname, 'imagery.nationalmap.gov')
        self.assertTrue(url.path.endswith('/USGSNAIPImagery/ImageServer/exportImage'))
        query = parse_qs(url.query)
        self.assertEqual(query['bbox'], ['-122.397653924,37.600980214,-122.352346076,37.637019731'])
        self.assertEqual(query['bboxSR'], ['4326'])
        self.assertEqual(query['imageSR'], ['4326'])
        self.assertEqual(query['adjustAspectRatio'], ['false'])
        self.assertEqual(query['size'], ['2048,2048'])

    def test_verify_returned_grid_and_origin(self):
        extent = dict(zip(('xmin', 'ymin', 'xmax', 'ymax'), ortho.BOUNDS['ksfo']))
        extent['spatialReference'] = {'wkid': 4326}
        url = ortho.USGS + 'directories/imagery_output/USGSNAIPImagery_ImageServer/image.png'
        meta = dict(extent=extent, width=2048, height=2048, href=url)
        self.assertEqual(ortho.naip_image(meta), url)
        for change in (dict(extent=dict(extent, ymin=37.598)),
                       dict(extent=dict(extent, spatialReference={'wkid': 3857})),
                       dict(width=1024), dict(href='https://example.invalid/image.png')):
            with self.assertRaises(ValueError):
                ortho.naip_image(meta | change)

    def test_swissimage_lon_first(self):
        url = urlsplit(ortho.source('lszh'))
        self.assertEqual(url.hostname, 'wms.geo.admin.ch')
        query = parse_qs(url.query)
        self.assertEqual(query['VERSION'], ['1.1.1'])
        self.assertEqual(query['SRS'], ['EPSG:4326'])
        self.assertEqual(query['LAYERS'], ['ch.swisstopo.swissimage-product'])
        self.assertEqual(query['BBOX'], ['8.522476081,47.440011088,8.575523919,47.475988856'])
        self.assertEqual(query['WIDTH'], ['2048'])
        self.assertEqual(query['HEIGHT'], ['2048'])

    @patch.object(ortho, 'SIZE', 2)
    def test_north_up_lossless_rgb_with_credit(self):
        rgba = np.arange(16, dtype='uint8').reshape(4, 2, 2)
        rgba[3] = 255
        with warnings.catch_warnings():
            warnings.simplefilter('ignore', rio.errors.NotGeoreferencedWarning)
            result = ortho.texture('lszh', png(rgba))
            with MemoryFile(result) as mem, mem.open() as image:
                np.testing.assert_array_equal(image.read(), rgba[:3])
        self.assertIn(b'Federal Office of Topography swisstopo', result)
        self.assertIn(ortho.bbox('lszh').encode(), result)

    @patch.object(ortho, 'SIZE', 2)
    def test_reject_service_errors_and_gaps(self):
        with warnings.catch_warnings():
            warnings.simplefilter('ignore', rio.errors.NotGeoreferencedWarning)
            gap = np.arange(16, dtype='uint8').reshape(4, 2, 2)
            gap[3] = [[255, 0], [255, 255]]
            for data in (b'<ServiceException/>', png(np.zeros((3, 1, 1), 'uint8')),
                         png(np.zeros((3, 2, 2), 'uint8')), png(gap)):
                with self.assertRaises(ValueError):
                    ortho.texture('lszh', data)

    def test_local_textures_if_baked(self):
        found = False
        for site in ortho.BOUNDS:
            path = ortho.ROOT/f'{site}.png'
            if not path.exists():
                continue
            found = True
            with self.subTest(site=site), warnings.catch_warnings():
                warnings.simplefilter('ignore', rio.errors.NotGeoreferencedWarning)
                with rio.open(path) as image:
                    self.assertEqual(image.driver, 'PNG')
                    self.assertEqual(image.shape, (2048, 2048))
                    self.assertEqual(image.dtypes, ('uint8',) * 3)
                    self.assertEqual(image.tags()['Copyright'], ortho.CREDITS[site])
                    self.assertEqual(image.tags()['Description'],
                                     f'{site.upper()} EPSG:4326 W,S,E,N {ortho.bbox(site)}')
                    self.assertEqual(image.dataset_mask().min(), 255)
                    for band in image.read():
                        self.assertGreater(np.ptp(band), 0)
        if not found:
            self.skipTest('No local orthophotos baked')


if __name__ == '__main__':
    unittest.main()
