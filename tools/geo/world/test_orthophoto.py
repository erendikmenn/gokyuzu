import unittest
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit
import warnings

import numpy as np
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
            for data in (b'<ServiceException/>', png(np.zeros((3, 1, 1), 'uint8')),
                         png(np.zeros((3, 2, 2), 'uint8')), png(np.arange(16, dtype='uint8').reshape(4, 2, 2))):
                with self.assertRaises(ValueError):
                    ortho.texture('lszh', data)


if __name__ == '__main__':
    unittest.main()
