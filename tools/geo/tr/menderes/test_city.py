"""Checks against the private district bake, before any asset integration."""
import gzip
import json
import struct
import unittest

from sector import WORK, DELTA
from city_tiles import cover


class CityTest(unittest.TestCase):
    def test_shared_wall_cells(self):
        wall = {'p': [(-19, 40), (-.9, 40), (-.9, 50), (-19, 50)]}
        self.assertEqual(set(cover(wall)), {(-1, 0), (0, 0)})
        wall['mq'] = {'m': [[-18, 2.4, 1.8, 30]]}
        self.assertIn((-1, -1), set(cover(wall)))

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
