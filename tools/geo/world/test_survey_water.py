"""Keep marine masks separate from the colours and geometry of the flight scene."""
import io
import unittest
from PIL import Image
import numpy as np
from survey_water import classified_alpha, replace_alpha


class WaterTest(unittest.TestCase):
    def setUp(self):
        self.cat = np.full((64, 64), 80, np.uint8)
        self.coast = np.full_like(self.cat, 255)
        self.pixels = np.full(self.cat.shape + (4,), (80, 86, 90, 255), np.uint8)

    def recover(self):
        return classified_alpha(self.pixels, self.cat, self.coast)

    def test_false_rectangle_ends_in_the_middle_of_water(self):
        self.pixels[:, 18:, 3] = 0
        self.pixels[:, :18, 3] = 228
        self.assertFalse(self.recover().any())
        # The other half of the rectangle could be in a different page.
        self.assertFalse(self.recover()[:, 0].any())
        self.coast.fill(0)
        self.assertFalse(self.recover().any(), 'also handle a well-supported inland lake')

    def test_protect_an_island_a_jetty_clouds_and_snow(self):
        a = self.pixels[:, :, 3]
        for i, code in enumerate((10, 20, 30, 40, 50, 60, 70, 90, 95, 100, 0)):
            self.cat[10:24, 2*i] = code
        a[18, 12] = 93
        self.cat[31, 22] = 60
        self.pixels[32, 22] = (0, 0, 0, 0)
        result = self.recover()
        stable = self.cat != 80
        np.testing.assert_array_equal(result[stable], a[stable])
        self.assertEqual(result[32, 22], 0)
        self.assertEqual(result[31, 22], 255)
        self.assertEqual(result[46, 55], 0)
        self.assertLess(result[31, 23], 255)
        self.assertGreater(result[31, 23], 0)

    def test_coarse_sea_alone_cannot_erase_dry_pixels(self):
        self.cat.fill(10)
        self.cat[:, 32] = 80
        np.testing.assert_array_equal(self.recover(), self.pixels[:, :, 3])

    def test_explicit_roof_shadow_needs_a_complete_urban_neighbourhood(self):
        self.cat[8:28, 30:57] = 50
        self.pixels[14:24, 30:53, 3] = 44
        self.pixels[20, 39] = 0
        self.pixels[20, 40] = (76, 115, 160, 60)
        self.pixels[20, 41] = (60, 63, 73, 44)
        result = self.recover()
        self.assertEqual(result[20, 41], 255)
        self.assertEqual(result[20, 39], 0)
        self.assertEqual(result[20, 40], 60)
        self.assertEqual(result[20, 30], 44)

    def test_no_recompression_or_colour_change(self):
        pixels = np.random.default_rng(7).integers(0, 256, self.pixels.shape, dtype='u1')
        for lossless in (False, True):
            for opaque in (False, True):
                base = pixels.copy()
                if opaque:
                    base[:, :, 3] = 255
                buf = io.BytesIO()
                Image.fromarray(base).save(buf, 'WEBP', lossless=lossless, exact=True)
                source = buf.getvalue()
                decoded = np.array(Image.open(io.BytesIO(source)).convert('RGBA'))
                self.assertEqual(replace_alpha(source, decoded[:, :, 3]), source)
                for value in (self.recover(), self.coast, pixels[:, :, 1]):
                    body = replace_alpha(source, value)
                    candidate = np.array(Image.open(io.BytesIO(body)).convert('RGBA'))
                    np.testing.assert_array_equal(candidate[:, :, :3], decoded[:, :, :3])
                    np.testing.assert_array_equal(candidate[:, :, 3], value)

    def test_reject_unregistered_or_invalid_inputs(self):
        for mask in (self.cat[:, 1:], self.cat.astype(np.float32), self.cat + 1):
            with self.assertRaises(ValueError):
                classified_alpha(self.pixels, mask, self.coast)
        with self.assertRaises(ValueError):
            replace_alpha(b'not webp', self.coast)


if __name__ == '__main__':
    unittest.main()
