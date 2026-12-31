"""Offline fixtures. No public service calls or game asset writes."""
import gzip
import hashlib
import json
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import city_plan
try:
    from pmtiles.writer import write
    import city_packages as cp
except ModuleNotFoundError as exc:
    if exc.name != 'pmtiles':
        raise
    cp = None


def layer(name):
    body = b'\x78\x02\x0a' + bytes([len(name)]) + name + b'\x28\x80\x20'
    return b'\x1a' + bytes([len(body)]) + body


class Plans(unittest.TestCase):
    def test_pilot_priority(self):
        sites = [dict(kind=k, name=i, country=c, radius=1)
                 for i, (k, c) in enumerate([('city','US'), ('city','GB'),
                                             ('airport','BR'), ('airport','TR')])]
        selection = city_plan.pilot_plan(sites, 1, 2)
        self.assertEqual([(p['name'],p['radius']) for p in selection], [(0,1),(2,0),(3,1)])
        self.assertEqual(sites[2]['radius'], 1)


@unittest.skipIf(cp is None, 'Install the optional PMTiles build dependency')
class CityPackages(unittest.TestCase):
    def test_antimeridian_and_existing_keys(self):
        east = dict(lat=0, lon=180)
        want = cp.requests_for([east, dict(lat=0,lon=-180)], {'osm/0-8192'}, [])
        self.assertEqual(len(want), 8)
        self.assertIn('osm/16383-8192', want.values())
        self.assertNotIn('osm/0-8192', want.values())
        for point in [dict(lat=86,lon=21), dict(lat=43,lon=181),
                      dict(lat=36,lon=-15,radius=99)]:
            with self.assertRaises(ValueError):
                cp.requests_for([point], {}, [])

    def test_original_cities_and_intersecting_edges_are_untouched(self):
        box = cp.native_bounds()
        for lat,lon in [(41.02,28.97), (37.62,-122.38), (41.37,29.40)]:
            self.assertFalse(cp.requests_for([dict(lat=lat,lon=lon,radius=0)], {}, box))

    def test_compact_preserves_game_layers_and_removes_only_others(self):
        fields = sorted(cp.LAYERS)
        raw = b''.join(layer(k) for k in fields)
        packed = cp.compact(gzip.compress(layer(b'poi')+raw+layer(b'place')))
        self.assertEqual(gzip.decompress(packed), raw)
        self.assertIsNone(cp.compact(gzip.compress(layer(b'place'))))
        for broken in [b'\x1a\x41', b'\x1a\xff', b'\x19', b'\x1a\x01\x0a']:
            with self.assertRaises(ValueError):
                cp.compact(gzip.compress(broken))

    def test_range_grouping_keeps_priority(self):
        offsets = {1:(100,200), 2:(300,400), 3:(300,400), 4:(710,200)}
        self.assertEqual(cp.coalesce([4,2,3,1], offsets, gap=4),
                         [[710,910,[4]], [100,700,[1,2,3]]])

    def test_delta_real_archive_repeat_and_offline_repack(self):
        with tempfile.TemporaryDirectory() as root:
            p = Path(root)
            existing = {'osm/8192-8192':['0'*24, 0, 11]}
            data = layer(b'building') + layer(b'aeroway')
            sites = [dict(lat=0.0, lon=0.0)]
            (p/'base.json').write_text(json.dumps(existing))
            (p/'plan.json').write_text(json.dumps(sites))
            ids = cp.requests_for(sites, existing, [])
            with write(p/'source.pmtiles') as writer:
                for tid in sorted(ids):
                    writer.write_tile(tid, gzip.compress(layer(b'poi')+data))
                writer.finalize({'tile_type':cp.TileType.MVT, 'tile_compression':cp.Compression.GZIP}, {})
            args = SimpleNamespace(source=str(p/'source.pmtiles'), base=p/'base.json',
                                   plan=p/'plan.json', output=p/'out', limit=2000, archive=None, cached=False, workers=1, cache=None)
            cp.build(args)
            pages = args.output/'pages.json'
            initial = pages.read_bytes()
            self.assertEqual(set(json.loads(initial)), set(ids.values()))
            for digest,start,n in json.loads(initial).values():
                raw = (args.output/(digest+'.bin')).read_bytes()
                self.assertEqual(hashlib.sha256(raw).hexdigest()[:24], digest)
                self.assertEqual(gzip.decompress(raw[start:start+n]), data)
            args.cached = True
            with patch.object(cp, 'archive_read', return_value=None):
                cp.build(args)
            self.assertEqual(pages.read_bytes(), initial)
            args.limit=0
            cp.build(args)
            self.assertEqual(json.loads(pages.read_bytes()), {})
            # The base folder itself is never an output, whatever the base is called.
            args.output = p
            with self.assertRaisesRegex(ValueError, 'Choose an output'):
                cp.build(args)
            (p/'elsewhere').mkdir()
            (p/'elsewhere/base.json').symlink_to(p/'base.json')
            args.base = p/'elsewhere/base.json'
            for output in (p, p/'elsewhere'):
                args.output = output
                with self.assertRaisesRegex(ValueError, 'Choose an output'):
                    cp.build(args)


if __name__ == '__main__':
    unittest.main()
