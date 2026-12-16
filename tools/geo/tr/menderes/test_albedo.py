"""The shipped colour tiles must draw the same coast as the flight surface."""
import json
import unittest

from PIL import Image

from sector import TERRAIN, META
from common import SIZE, X0, Z0


@unittest.skipUnless((TERRAIN/'img').exists(), 'Run albedo.py for the optical checks')
class ImageryTest(unittest.TestCase):
    def test_every_advertised_image(self):
        photos = json.loads(META.read_text())['photos']
        self.assertTrue(any(k[0] == 12 for k in photos))
        for level, i, j in photos:
            path = TERRAIN / f'img/{level}/{i}_{j}.webp'
            with Image.open(path) as img:
                self.assertEqual(img.size, (512, 512))
                self.assertEqual(img.format, 'WEBP')

    def test_harbour_alpha(self):
        for x, z, land in [(-156760, 336468, True), (-156724, 336516, False),
                           (-166377, 330137, False), (-166347, 330217, False)]:
            for level in (10, 11, 12):
                side = SIZE >> level
                i, u = divmod(x-X0, side)
                j, v = divmod(z-Z0, side)
                with Image.open(TERRAIN / f'img/{level}/{i}_{j}.webp') as img:
                    alpha = img.convert('RGBA').getpixel((u*512//side, v*512//side))[3]
                self.assertEqual(alpha > 128, land)


if __name__ == '__main__':
    unittest.main()
