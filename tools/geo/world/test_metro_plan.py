"""Offline fixtures for circular city plans and nested archive lookups."""
import gzip
import json
import math
from pathlib import Path
import struct
import tempfile
import unittest

try:
    import city_packages as cp
    import metro_plan as mp
    import planet_packages as pp
    import resident as rs
    import survey_index
except ModuleNotFoundError as exc:
    if exc.name != 'pmtiles':
        raise
    cp = None


def layer(name):
    body = b'\x78\x02\x0a' + bytes([len(name)]) + name + b'\x28\x80\x20'
    return b'\x1a' + bytes([len(body)]) + body


@unittest.skipIf(cp is None, 'Install the optional PMTiles build dependency')
class Plans(unittest.TestCase):
    def test_circle_is_round_and_wraps(self):
        tiles = mp.around(48.8566, 2.3522, 30)
        self.assertIn(cp.grid(48.8566, 2.3522), tiles)
        for x, y in tiles:
            lat, lon = mp.centre(x, y)
            km = math.hypot((lat-48.8566)*111.195, (lon-2.3522)*111.195*math.cos(math.radians(48.8566)))
            self.assertLess(km, 30.5)
        square = (max(x for x, _ in tiles)-min(x for x, _ in tiles)+1)**2
        self.assertAlmostEqual(len(tiles)/square, math.pi/4, delta=.03)
        self.assertEqual(mp.around(10, 20, 0), {cp.grid(10, 20)})
        self.assertEqual({x for x, _ in mp.around(0, 180, 4)}, {16382, 16383, 0, 1})

    def test_finals_follow_the_runway(self):
        field = dict(lat=0, lon=10, runways=[dict(a=dict(lat=0, lon=10), b=dict(lat=0, lon=10.03)),
                                            dict(name='no ends')])
        tiles = mp.approaches(field)
        self.assertIn(cp.grid(0, 10-19/111.195), tiles)
        self.assertIn(cp.grid(0, 10.03+19/111.195), tiles)
        self.assertNotIn(cp.grid(12/111.195, 10), tiles)

    def test_shared_tiles_belong_to_the_first_area(self):
        areas = [dict(name='a', lat=10, lon=10, km=5), dict(name='b', lat=10, lon=10.03, km=5)]
        sites = mp.plan(areas, {})
        keys = list(cp.requests_for(sites, {}, []).values())
        self.assertEqual(len(keys), len(sites))
        self.assertEqual({s['name'] for s in sites}, {'a', 'b'})
        with self.assertRaises(ValueError):
            mp.plan([dict(name='a', lat=1, lon=1, km=1, airports=['XXXX'])], {})


@unittest.skipIf(cp is None, 'Install the optional PMTiles build dependency')
class Resident(unittest.TestCase):
    def archive(self, root):
        (root/'map').mkdir()
        a = pp.index_of(8300, 5630)
        payload = gzip.compress(layer(b'building'))
        entries = [(a, a+2, 0, len(payload)), (a+5, a+6, 0, len(payload))]
        leaf = pp.encode(root, entries, lambda off, n: payload, [])
        pp.finish(root, [leaf], 'fixture')
        survey = pp.store(root, survey_index.pack({'osm/100-200': ['a'*24, 0, 9], 's2/20/1/2.webp': ['a'*24, 9, 9]}))
        size = (root/'map'/(survey+'.bin')).stat().st_size
        index = {'osm/7-8': ['b'*24, 0, 5], 'survey52': [survey, 0, size],
                 **json.loads((root/'planet.json').read_bytes())}
        return index, a+rs.FIRST

    def test_direct_survey_and_planet_rows_are_found(self):
        with tempfile.TemporaryDirectory() as tmp:
            index, a = self.archive(Path(tmp))
            wanted = {1: 'osm/7-8', 2: 'osm/100-200', 3: 'osm/1-2',
                      **{a+i: f'planet{i}' for i in range(-1, 8)}}
            self.assertEqual(rs.resident(index, Path(tmp), wanted),
                             {'osm/7-8', 'osm/100-200', 'planet0', 'planet1', 'planet5'})
            with self.assertRaises(ValueError):
                rs.resident(index, None, wanted)
            self.assertEqual(rs.resident({'osm/7-8': []}, None, wanted), {'osm/7-8'})

    def test_damaged_indexes_are_refused(self):
        with self.assertRaises(ValueError):
            rs.survey_pages(struct.pack('<4sII', b'IWS2', 3, 1))
        with self.assertRaises(ValueError):
            rs.planet_pages(None, b'P53D'+struct.pack('<I', 2), {})


if __name__ == '__main__':
    unittest.main()
