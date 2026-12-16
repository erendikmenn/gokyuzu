"""Checks against the private district bake, before any asset integration."""
import gzip
import json
import struct
import unittest
import shapely as sh

from sector import WORK, DELTA
from city_tiles import cover
from harbours import PORTS, fleet
from seafront import props
from shoreline import sea


class CityTest(unittest.TestCase):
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
