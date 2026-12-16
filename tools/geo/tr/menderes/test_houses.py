"""Geometry regressions shared between the roof, imagery and collision bakes."""
import unittest

import numpy as np
import shapely as sh

from houses import duplicate_mask, RECORDS, records, legacy
from shoreline import sea
from estates import FRAMES, plan
from features import catalogue


class FootprintTest(unittest.TestCase):
    def test_priority_and_road_suppression(self):
        shapes = np.array([sh.box(0, 0, 10, 10), sh.box(5, 2, 11, 12), sh.box(10, 0, 16, 8),
                           sh.box(20, 0, 25, 10), sh.box(40, 0, 45, 7)])
        mask = duplicate_mask(shapes, [sh.box(39, 0, 44, 10)], [sh.box(21, -1, 24, 10)],
                              np.array([False, True, True, True, True]))
        self.assertEqual(mask.tolist(), [False, True, False, True, True])

    @unittest.skipUnless((RECORDS/'index.json').exists(), 'Run houses.py for the local land checks')
    def test_land_and_civic_roofs(self):
        old = {r['id'] for tile in legacy().values() for r in tile}
        items = [r for _, tile in records() for r in tile]
        self.assertGreater(len(items), 14000)
        self.assertFalse(any(r['id'] in old for r in items))
        self.assertFalse(sh.intersects(sea(), [sh.Polygon(r['p']) for r in items]).any())
        halls = {r['site']: r for r in items if 'site' in r}
        for k in ('orta', 'cukur', 'cumhuriyet'):
            self.assertEqual(halls[k]['roof']['t'], 'hip')
            self.assertEqual(len(halls[k]['mq']['m']), 1)
        for k in ('gumuldur', 'yesevi'):
            self.assertGreater(halls[k]['mq']['d'][-1], 2)

    @unittest.skipUnless((RECORDS/'index.json').exists(), 'Run houses.py for the resort layout')
    def test_courtyards_remain_open(self):
        buildings = {r['id']: sh.Polygon(r['p']) for _, tile in records() for r in tile}
        for oid, site in FRAMES.items():
            self.assertNotIn(f'w{oid}', buildings)
            for i, _ in enumerate(plan(site)):
                self.assertIn(f'w{oid}:{i}', buildings)
        pools = [sh.Polygon(p).buffer(0) for k, p, _ in catalogue()[1] if k == 'pool']
        shapes = np.array(list(buildings.values()))
        i, j = sh.STRtree(pools).query(shapes, predicate='intersects')
        self.assertFalse(np.any(sh.area(sh.intersection(shapes[i], np.asarray(pools)[j])) > 1.))


if __name__ == '__main__':
    unittest.main()
