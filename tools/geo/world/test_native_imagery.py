import hashlib
import io
import tempfile
import unittest
from pathlib import Path
from PIL import Image
import numpy as np
import native_imagery as ni


class TestSurvey(unittest.TestCase):
    def test_pixels(self):
        land = np.full((4, 520, 520), 1000., np.float32)
        data = ni.encode(land, 20, 4)
        image = Image.open(io.BytesIO(data)).convert('RGBA')
        self.assertEqual(image.size, (512, 512))
        v = image.getpixel((64, 64))
        self.assertEqual(v[3], 255)
        np.testing.assert_allclose(v[:3], ni.grade(land[:3, :1, :1]*.0001)[0, 0], atol=3)
        self.assertIsNone(ni.encode(np.zeros_like(land), 20))

    def test_water_and_snow(self):
        sample = np.array([[250,430,400,130], [1900,1800,1600,2100],
                           [8900,9200,8600,6000], [90,115,57,1400], [0,0,0,0]], np.float32)
        np.testing.assert_array_equal(ni.land_alpha(sample.T), [0,255,255,255,0])

    def test_wrap_and_pack(self):
        tiles = set(ni.footprint(180, 0, 20, 1))
        self.assertEqual(len(tiles), 9)
        self.assertIn((20, 7199, 1800), tiles)
        self.assertIn((20, 0, 1800), tiles)
        homes = [dict(lon=1.448, lat=21.12)]*2
        self.assertFalse(ni.requests(homes, [(20, 0)], [(1, 21, 2, 22)], {}))
        edge = ni.requests(homes, [(1, 0)], [(1.2, 21.1, 1.7, 21.9)], {})
        self.assertEqual(len(edge[181,68]), 1)
        self.assertEqual(len(ni.requests(homes, [(20, 0)], [], {})[181, 68]), 1)
        with tempfile.TemporaryDirectory() as tmp:
            pages = ni.write_pack(Path(tmp), [('x', b'abc'), ('y', b'fghi')])
            h = hashlib.sha256(b'abcfghi').hexdigest()[:24]
            self.assertEqual(pages['y'], [h, 3, 4])
            self.assertEqual((Path(tmp)/(h+'.bin')).read_bytes(), b'abcfghi')


if __name__ == '__main__':
    unittest.main()
