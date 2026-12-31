"""Offline fixtures for circular city plans and nested archive lookups."""
import gzip
import hashlib
import json
import math
from pathlib import Path
import struct
import tempfile
from types import SimpleNamespace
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
        # The nearest tiles come first, also across the antimeridian.
        lons = [s['lon'] for s in mp.plan([dict(name='t', lat=-16.69, lon=-179.98, km=12)], {})[:5]]
        self.assertTrue(any(v > 0 for v in lons) and any(v < 0 for v in lons))
        with self.assertRaises(ValueError):
            mp.plan([dict(name='a', lat=1, lon=1, km=1, airports=['XXXX'])], {})


    def test_slanted_runway_corridor_and_airport_circle(self):
        # Runway 04/22 at 50 N. North and east must both point the right way.
        north, east = math.cos(math.radians(40)), math.sin(math.radians(40))
        end = mp.offset(50, 10, 3*east, 3*north)
        field = dict(id='X1', icao='XAAA', lat=50, lon=10,
                     runways=[dict(a=dict(lat=50, lon=10), b=dict(lat=end[0], lon=end[1]))])
        sites = mp.plan([dict(name='a', lat=48, lon=10, km=1, airports=['XAAA'])], mp.by_code([field]))
        tiles = {cp.grid(s['lat'], s['lon']) for s in sites}
        for km in range(-20, 24):
            self.assertIn(cp.grid(*mp.offset(50, 10, km*east, km*north)), tiles, km)
        for km in (-12, 14):
            self.assertIn(cp.grid(*mp.offset(50, 10, km*east+2*north, km*north-2*east)), tiles)
            self.assertNotIn(cp.grid(*mp.offset(50, 10, km*east+8*north, km*north-8*east)), tiles)
            self.assertNotIn(cp.grid(*mp.offset(50, 10, -km*east, km*north)), tiles)
        self.assertIn(cp.grid(*mp.offset(50, 10, 4*north, -4*east)), tiles)

    def test_icao_wins_over_another_fields_id(self):
        a, b = dict(id='OIBH', icao='OIBX'), dict(id='IR-1', icao='OIBH')
        known = mp.by_code([a, b])
        self.assertIs(known['OIBH'], b)
        self.assertIs(known['OIBX'], a)
        self.assertIs(mp.by_code([dict(id='Z9')])['Z9'].get('icao'), None)

    def test_polar_circle_is_not_clipped(self):
        tiles = mp.around(78.2, 15.6, 100)
        x, y = cp.grid(78.2, 15.6)
        # Every row up to the circle's edge, compared with a full column scan.
        column = {j for j in range(y-600, y+600)
                  if abs(mp.centre(x, j)[0]-78.2)*111.195 <= 99.9}
        self.assertLessEqual(column, {b for a, b in tiles if a == x})
        for x, y in mp.around(84.9, 20, 20):
            self.assertLessEqual(mp.centre(x, y)[0], 84.95)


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
        for short in (b'IWS2', b''):
            with self.assertRaises(ValueError):
                rs.survey_pages(short)
            with self.assertRaises(ValueError):
                rs.planet_pages(None, short, {})
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            index, a = self.archive(root)
            name, _, size = index['planet53']
            with self.assertRaises(ValueError):
                rs.record(root, [name, 0, size+1])
            top = bytearray(rs.record(root, index['planet53']))
            struct.pack_into('<I', top, 12, struct.unpack_from('<I', top, 12)[0]+1)
            with self.assertRaises(ValueError):
                rs.planet_pages(root, bytes(top), {a-rs.FIRST: 'x'})

    def test_build_counts_every_kind_and_only_adds(self):
        from pmtiles.writer import write
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root/'archive').mkdir()
            index, a = self.archive(root/'archive')
            x, y = 8300, 5630
            near = {cp.zxy_to_tileid(14, x+i, y+j): f'osm/{x+i}-{y+j}' for i in range(-3, 4) for j in range(-3, 4)}
            planet = {t for t in near if t in (a, a+1, a+5)}
            self.assertTrue(planet)
            rest = [t for t in sorted(near) if t not in planet]
            direct, survey, empty, absent, new = rest[:5]
            row = pp.store(root/'archive', survey_index.pack({near[survey]: ['a'*24, 0, 9]}))
            index['survey52'] = [row, 0, (root/'archive/map'/(row+'.bin')).stat().st_size]
            index[near[direct]] = ['c'*24, 0, 7]
            base = root/'archive/map.json'
            base.write_text(json.dumps(index))
            asked = sorted(planet)+[direct, survey, empty, absent, new]
            sites = []
            for t in asked:
                lat, lon = mp.centre(*map(int, near[t][4:].split('-')))
                sites.append(dict(name='a', lat=lat, lon=lon, radius=0))
            (root/'plan.json').write_text(json.dumps(sites))
            with write(root/'source.pmtiles') as writer:
                for t in sorted(asked):
                    if t != absent:
                        writer.write_tile(t, gzip.compress(layer(b'poi' if t == empty else b'building')))
                writer.finalize({'tile_type': cp.TileType.MVT, 'tile_compression': cp.Compression.GZIP}, {})
            (root/'link').symlink_to(root/'archive')
            (root/'deep').symlink_to(root/'archive/map')
            args = SimpleNamespace(source=str(root/'source.pmtiles'), base=base, plan=root/'plan.json',
                                   output=root/'out', archive=root/'archive', limit=9000, cached=False,
                                   workers=1, cache=None)
            before, held = base.read_bytes(), set((root/'archive').rglob('*'))
            cp.build(args)
            pages = json.loads((root/'out/pages.json').read_bytes())
            self.assertEqual(set(pages), {near[new]})
            self.assertEqual(json.loads((root/'out/map.json').read_bytes()), {**index, **pages})
            report = json.loads((root/'out/coverage.json').read_bytes())
            self.assertEqual(report['base'], hashlib.sha256(before).hexdigest())
            self.assertEqual(report['areas']['a'], dict(tiles=len(asked), already=len(planet)+2, added=1,
                                                       absent=1, empty=1, skipped=0))
            args.limit = 0
            args.output = root/'none'
            cp.build(args)
            report = json.loads((root/'none/coverage.json').read_bytes())['areas']['a']
            self.assertEqual((report['added'], report['skipped']), (0, 2))
            for output in (root/'archive', root/'archive/map', root/'archive/new',
                           root/'archive/missing/..', root/'link/new', root/'deep/new'):
                args.output = output
                with self.assertRaises(ValueError):
                    cp.build(args)
            args.output = root/'late'
            for cache in (root/'archive', root/'archive/map/new', root/'link'):
                args.cache = cache
                with self.assertRaises(ValueError):
                    cp.build(args)
            args.cache = None
            # A mistyped archive stops before anything is written: its guard would see nothing.
            for archive, output in ((root/'archiv', root/'archive/x'), (root/'archive/map', root/'archive/x')):
                args.archive, args.output = archive, output
                with self.assertRaisesRegex(ValueError, 'no map folder'):
                    cp.build(args)
            # The output is made where it was checked, without the folders of the way there.
            args.archive, args.output = root/'archive', root/'archive/gone/../../way'
            cp.build(args)
            self.assertTrue((root/'way/map.json').is_file())
            self.assertEqual(set((root/'archive').rglob('*')), held)
            args.output, args.archive = root/'late', None
            with self.assertRaises(ValueError):
                cp.build(args)
            self.assertFalse((root/'late').exists())
            self.assertEqual(base.read_bytes(), before)


if __name__ == '__main__':
    unittest.main()
