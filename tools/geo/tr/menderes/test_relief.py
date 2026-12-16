"""Deterministic terrain checks. The second class uses the local survey bake."""
import json
import unittest

import numpy as np

from sector import DELTA, SIZE, X, Z, WORK
from common import OUT, SIZE as ROOT_SIZE, X0, Z0, local
from pyramid import META, bounds, group_path, preserve_siblings
from relief import G, NORTH, IZM
from rasters import BASE
from terrain_heightfiles import pack_group, unpack_group, TILE_BYTES
from terrain import read_pins


class GroupTest(unittest.TestCase):
    def test_partial_group_preserves_data(self):
        a, b, c = (bytes([v])*TILE_BYTES for v in range(3))
        previous = pack_group([(0, 0, a), (1, 0, b)])
        replacement = pack_group([(1, 0, c), (0, 1, c)])
        joined = preserve_siblings(previous, replacement)
        self.assertEqual(unpack_group(joined), {(0, 0): a, (1, 0): c, (0, 1): c})


@unittest.skipUnless(META.exists(), 'Run relief.py and pyramid.py for the live terrain tests')
class ReliefTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.meta = json.loads(META.read_text())
        cls.h = G.array('height')
        cls.wet = G.array('water')

    def test_basin_breakwater_and_island(self):
        for x, z, wet in [(-156760, 336468, False), (-156724, 336516, True),
                          (-166376, 330136, True), (-166348, 330216, True),
                          (*local(27.0822, 38.0136), False), (*local(27.012, 38.018), True)]:
            i, j = G.coord(x, z, True)
            self.assertEqual(bool(self.wet[j, i]), wet)
            self.assertEqual(float(self.h[j, i]) == 0, wet)

    def test_exact_outer_vertices(self):
        for a, b, original, prefix in [(Z, IZM.z+IZM.size, IZM, ''),
                                        (IZM.z+IZM.size, Z+SIZE, BASE, 'aligned_')]:
            old = original.array(prefix+'height')
            for x in (X, X+SIZE):
                for z in range(a, b+1, original.dem):
                    self.assertEqual(self.h[G.coord(x, z, True)[::-1]], old[original.coord(x, z, True)[::-1]])
        i, j = IZM.coord(X, NORTH, True)
        old = IZM.array('height')[j, i:i+SIZE//IZM.dem+1]
        np.testing.assert_allclose(self.h[(NORTH-Z)//G.dem, ::IZM.dem//G.dem], old, atol=1e-5)

    def test_complete_children_and_local_changes(self):
        old = json.loads((OUT/'terrain/index.json').read_text())
        lookup = {tuple(r[:3]): r for r in old['nodes']}
        for r in self.meta['nodes']:
            _, z, _ = bounds(*r[:3])
            self.assertGreaterEqual(z, 307200)
            lookup[tuple(r[:3])] = r
        for level, i, j, kids, *_ in self.meta['nodes']:
            self.assertTrue(lookup[level-1, i//2, j//2][3])
            if kids:
                for dy in range(2):
                    for dx in range(2):
                        self.assertIn((level+1, 2*i+dx, 2*j+dy), lookup)
        for g in self.meta['groups']:
            self.assertTrue((DELTA/'terrain'/group_path(g)).is_file())

    @unittest.skipUnless((WORK/'pins.json').exists(), 'Run pins.py to check streamed placement groups')
    def test_local_pins_with_ancestors(self):
        groups = json.loads((WORK/'pins.json').read_text())
        self.assertGreater(len(groups), 10)
        old = json.loads((OUT/'terrain/packs/pins/index.json').read_text())
        for g in groups:
            self.assertLess(g['loadRadius'], 8000)
            self.assertTrue(g['cityOnly'])
            self.assertFalse(any(g['box'] == h.get('box') and h['key'] != g['key'] for h in old['groups']))
            head, body = read_pins(DELTA/'terrain/packs/pins'/g['file'])
            keys = {tuple(v) for v in head['tiles']}
            self.assertEqual(len(keys), g['tiles'])
            self.assertEqual(len(body), len(keys)*(67*67*2+562))
            for level, i, j in keys:
                if level > 4:
                    self.assertIn((level-1, i//2, j//2), keys)

    @unittest.skipUnless((WORK/'pins.json').exists(), 'Run pins.py for the rendered triangle check')
    def test_all_roofs_above_streamed_ground(self):
        # Decode both sources exactly as loadPinPack() and use the diagonal
        # split from terrain-sampler.js rather than a bilinear approximation.
        samples = {}
        for root, groups in [(WORK, json.loads((WORK/'pins.json').read_text())),
                             (OUT, json.loads((OUT/'terrain/packs/pins/index.json').read_text())['groups'])]:
            folder = (DELTA if root == WORK else root)/'terrain/packs/pins'
            for g in groups:
                x, z, size = g.get('box', (0, 0, 0))
                if z+size <= 307200 or z > 344064 or x+size < -172032 or x > -144000:
                    continue
                head, buf = read_pins(folder/g['file'])
                for k, key in enumerate(head['tiles']):
                    offset = k*(67*67*2+562)
                    r = np.frombuffer(buf, '<i2', 67*67, offset).reshape(67, 67)
                    tile = r.cumsum(0).cumsum(1)*head['q']
                    existing = samples.setdefault(tuple(key), tile)
                    np.testing.assert_array_equal(existing, tile)

        def height(x, z):
            for level in (12, 11, 10):
                side = ROOT_SIZE >> level
                i, u = divmod(x-X0, side)
                j, v = divmod(z-Z0, side)
                h = samples.get((level, i, j))
                if h is None:
                    continue
                a, u = divmod(64*u/side, 1)
                b, v = divmod(64*v/side, 1)
                a, b = int(a)+1, int(b)+1
                h00, h10 = h[b, a:a+2]
                h01, h11 = h[b+1, a:a+2]
                if v >= u:
                    return h00 + v*(h01-h00) + u*(h11-h01)
                return h00 + u*(h10-h00) + v*(h11-h10)
            self.fail(f'Missing the local sample under {(x, z)}')

        directory = WORK/'houses'
        for i, j in json.loads((directory/'index.json').read_text()):
            for b in json.loads((directory/f'{i}_{j}.json').read_text()):
                top = height(*b['a']) + b['h']
                self.assertGreater(top, max(height(*p) for p in b['p'])+.05, b['id'])


if __name__ == '__main__':
    unittest.main()
