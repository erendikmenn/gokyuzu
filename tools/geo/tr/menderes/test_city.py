"""Checks against the private district bake, before any asset integration."""
import gzip
import json
from math import floor, hypot
import struct
import unittest
import shapely as sh

from sector import WORK, DELTA
from city_tiles import cover
import genclik
from harbours import PORTS, fleet
import piers
import quarters
import resorts
from seafront import props
from shoreline import sea
from estates import surfaces, YALI
from features import catalogue
from surface import ROOF, STREET, SERVICE, ROAD, EXPRESS
import yali
from yali import TOWERS, TURRETS


class CityTest(unittest.TestCase):
    def test_pool_landings(self):
        water = sh.union_all([sh.Polygon(p) for kind, p in surfaces() if kind == 'pool'])
        for u, v, *_ in TOWERS+TURRETS:
            self.assertFalse(sh.contains_xy(water, *YALI.at(u, v)))
        for u, v in [(-31.6, 0), (-28.08, 0), (-24.56, 0), (-5, 15.3), (9, 15.3), (32, 15.67)]:
            self.assertTrue(sh.contains_xy(water, *YALI.at(u, v)))

    @unittest.skipUnless((WORK/'coast.jsonl.gz').exists(), 'Run survey.py for the pier checks')
    def test_jetty_shore_end_and_piles(self):
        for oid, poly in piers.sites().items():
            self.assertGreater(poly.intersection(sea()).area, poly.area*.86, oid)
            self.assertLess(poly.distance(piers.shoreline()), .56, oid)
            self.assertTrue(sea().contains(poly.representative_point()), oid)

    @unittest.skipUnless((WORK/'city.json').exists(), 'Run city_tiles.py to check the recreation area')
    def test_landmark_obstacles(self):
        for item in (*genclik.obstacles(), *piers.obstacles(), *resorts.obstacles(),
                     *yali.obstacles(), *quarters.obstacles()):
            x, z = item['a']
            i, j = floor(x/1000), floor(z/1000)
            data = gzip.decompress((DELTA/f'city/obst/{i}_{j}.bin.gz').read_bytes())
            count = struct.unpack_from('<I', data, 12)[0]
            cell = int((z-1000*j)/4)*250 + int((x-1000*i)/4)
            index = struct.unpack_from('<H', data, 24+count*12+cell*2)[0]
            self.assertGreater(index, 0)
            ax, az, height = struct.unpack_from('<fff', data, 24+(index-1)*12)
            # A 4 m cell can cover parts of two market awnings. The later
            # of two equal-height stands may own that shared cell.
            error = hypot(ax-x, az-z)
            if item['h'] == 3.23 and error > .05:
                self.assertAlmostEqual(error, 4.52, delta=.05)
            else:
                self.assertLess(error, .05)
            self.assertAlmostEqual(height, item['h'], delta=.05)

    @unittest.skipUnless((WORK/'cells.json').exists(), 'Run the city bake for Orta')
    def test_market_and_roadside_placements(self):
        stands = [sh.Polygon(r['p']) for r in quarters.obstacles()]
        self.assertEqual(len(stands), 28)
        blocked = [sh.Polygon(p) if k == ROOF else sh.LineString(p)
                   for k, p, _ in catalogue()[1] if k in (ROOF, STREET, SERVICE, ROAD, EXPRESS)]
        self.assertFalse(sh.STRtree(blocked).query(stands, predicate='intersects').size)
        near = {tuple(k) for k in json.loads((WORK/'cells.json').read_text())['near']}
        self.assertFalse(set(quarters.roadsides())-near)
        points = [sh.Point(v[1]) for row in quarters.roadsides().values() for v in row]
        self.assertGreater(len(points), 400)
        self.assertFalse(sh.intersects(sea(), points).any())
        for group in quarters.roadsides().values():
            for kind, p, heading, _ in group:
                if kind == 'lamp':
                    continue
                anchor, rise, du, dv = quarters.road_grade(p, heading, kind)
                self.assertLessEqual(abs(du), .15)
                self.assertLessEqual(abs(dv), .13)
                self.assertGreaterEqual(rise, 0.)
                self.assertLess(hypot(anchor[0]-p[0], anchor[1]-p[1]), 2.27)

    @unittest.skipUnless((WORK/'coast.jsonl.gz').exists(), 'Run survey.py before the harbour checks')
    def test_berths_are_open_water(self):
        for port in PORTS.values():
            boats = [b.footprint() for b in fleet(port)]
            self.assertGreater(len(boats), 25)
            self.assertTrue(sh.contains(sea(), boats).all())
            i, j = sh.STRtree(boats).query(boats, predicate='intersects')
            self.assertTrue((i == j).all(), 'two moorings overlap')

    def test_shared_wall_cells(self):
        wall = {'p': [(-19, 40), (-.9, 40), (-.9, 50), (-19, 50)]}
        self.assertEqual(set(cover(wall)), {(-1, 0), (0, 0)})
        wall['mq'] = {'m': [[-18, 2.4, 1.8, 30]]}
        self.assertIn((-1, -1), set(cover(wall)))

    @unittest.skipUnless((WORK/'cells.json').exists(), 'Run the city bake for the shore checks')
    def test_shore_furniture_stays_on_land(self):
        near = {tuple(k) for k in json.loads((WORK/'cells.json').read_text())['near']}
        self.assertFalse(set(props())-near)
        points = [sh.Point(p.origin) for objects in props().values() for p in objects]
        self.assertGreater(len(points), 1000)
        self.assertFalse(sh.intersects(sea(), points).any())
        i, j = sh.STRtree(points).query(points, predicate='dwithin', distance=3.09)
        self.assertTrue((i == j).all(), 'overlapping props')

    @unittest.skipUnless((WORK/'city.json').exists(), 'Run city_tiles.py to test the generated cells')
    def test_draw_count_and_placement(self):
        registry = json.loads((WORK/'city.json').read_text())
        for level, rows in registry['levels'].items():
            self.assertTrue(rows)
            for row in rows:
                data = (DELTA/f"city/l{level}/{row['i']}_{row['j']}.glb").read_bytes()
                signature, version, size, length = struct.unpack_from('<4sIII', data)
                self.assertEqual((signature, version, size), (b'glTF', 2, row['bytes']))
                meta = json.loads(data[20:20+length])
                self.assertIn('EXT_meshopt_compression', meta['extensionsRequired'])
                self.assertEqual(len(meta['meshes']), 1)
                parts = meta['meshes'][0]['primitives']
                self.assertEqual(len(parts), 1)
                self.assertEqual('TEXCOORD_1' in parts[0]['attributes'], level == '0')
                self.assertEqual(meta['accessors'][parts[0]['indices']]['count'], row['tris']*3)
                self.assertLess(row['tris'], {'0': 64000, '1': 24000, '2': 18000}[level])
        for key in registry['obstacles']:
            buf = gzip.decompress((DELTA/f'city/obst/{key}.bin.gz').read_bytes())
            magic, i, j, count, step, w, h = struct.unpack_from('<4siiIfHH', buf)
            self.assertEqual((magic, f'{i}_{j}', step, w, h), (b'OBS1', key, 4, 250, 250))
            self.assertEqual(len(buf), 24+count*12+2*w*h)


if __name__ == '__main__':
    unittest.main()
