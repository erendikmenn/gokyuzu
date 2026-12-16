"""The shipped colour tiles must draw the same coast as the flight surface."""
import json
import unittest

from PIL import Image
import shapely as sh

from sector import TERRAIN, META, WORK
from common import SIZE, X0, Z0
from estates import MARKET
from shoreline import sea
from strands import PARK, axis, distance, strips, walks


@unittest.skipUnless((TERRAIN/'img').exists(), 'Run albedo.py for the optical checks')
class ImageryTest(unittest.TestCase):
    @unittest.skipUnless((WORK/'coast.jsonl.gz').exists(), 'Run survey.py for the shoreline checks')
    def test_walks_and_beach_fills(self):
        fill = sh.union_all([sh.Polygon(p) for p in strips()])
        self.assertLess(fill.intersection(sea()).area, 1.)
        for name, (path, width) in walks().items():
            self.assertGreater(path.distance(sea()), width*.5, name)
        for point in [(27.04587, 38.05034), (27.07307, 38.02531), (27.09539, 38.01694)]:
            t = axis(distance(*point))
            self.assertTrue(sh.contains_xy(fill, *t.at(0, -5)))
            self.assertTrue(sh.contains_xy(sea(), *t.at(0, 5)))
        centre = sh.Point(PARK.at(0, -36))
        self.assertLess(centre.distance(walks()['Gençlik'][0]), 1)

    def test_every_advertised_image(self):
        photos = json.loads(META.read_text())['photos']
        self.assertTrue(any(k[0] == 12 for k in photos))
        for level, i, j in photos:
            path = TERRAIN / f'img/{level}/{i}_{j}.webp'
            with Image.open(path) as img:
                self.assertEqual(img.size, (512, 512))
                self.assertEqual(img.format, 'WEBP')

    def test_market_aisle_and_access_lanes(self):
        def brightness(u, v):
            x, z = MARKET.at(u, v)
            side = SIZE >> 12
            i, dx = divmod(x-X0, side)
            j, dz = divmod(z-Z0, side)
            with Image.open(TERRAIN/f'img/12/{int(i)}_{int(j)}.webp') as img:
                rgb = img.getpixel((int(512*dx/side), int(512*dz/side)))
                return sum(rgb[:3])/3

        for k in range(15):
            u = 9+k*4.52
            aisle = brightness(u, 11.7)
            for v in (7.11, 16.11):
                difference = aisle-brightness(u, v)
                if k in (4, 12):
                    self.assertLess(abs(difference), 20)
                else:
                    self.assertGreater(difference, 30)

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
