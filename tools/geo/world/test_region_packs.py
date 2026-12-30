"""Network-free fixtures for the World v1 region delta builder."""
import contextlib
import gzip
import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from PIL import Image

import region_packs as rp
from test_airfield_aip import REVISION, cukurova


def picture(width=512):
    out = io.BytesIO()
    Image.new('RGB', (width, 512), (110, 143, 73)).save(out, format='WEBP')
    return out.getvalue()


class RegionPacks(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.cache = self.root / 'cache'
        self.cache.mkdir()
        self.index = self.root / 'base.json'
        self.out = self.root / 'delta'
        self.index.write_text('{}')

    def build(self, *opts):
        with contextlib.redirect_stdout(io.StringIO()):
            return rp.main(['--cache', str(self.cache), '--base', str(self.index),
                            '--out', str(self.out), *opts])

    def test_edge_wrapping_and_invalid_coordinate(self):
        at = rp.Site('area', 'Pacific', -18, 180)
        self.assertEqual((0, 2160), rp.centre(at, '20'))
        self.assertEqual({(0, 2159), (0, 2160), (7199, 2159), (7199, 2160)},
                         set(rp.window(at, '20', 1)))
        self.assertEqual((180, 179), rp.centre(rp.Site('area', 'Pole', -90, 0), 'dem'))
        with self.assertRaises(ValueError):
            rp.Site('area', 'bad', float('nan'), 0)
        for name in ('20-7200-10.webp', 'dem-1-180.gz', '4-5-1.gz'):
            with self.assertRaises(ValueError):
                rp.parse(name, [])

    def test_corridor_crosses_date_line_without_near_global_requests(self):
        route = self.root / 'route.csv'
        route.write_text('name,lat,lon\nWest,0,179.97\nEast,0,-179.97\n')
        report = self.build('--route', str(route), '--layers', '20')
        self.assertGreater(report['v1_centre_coverage']['corridor']['centres'], 2)
        self.assertEqual({'20': 4}, report['outstanding_by_layer'])
        self.assertEqual({'20': None}, report['estimated_missing_bytes_by_median'])
        paths = (self.out/'queue.csv').read_text().splitlines()[1:]
        self.assertEqual({'0', '7199'}, {row.split('/')[2] for row in paths})

    def test_great_circle_bows_north_and_rejects_ambiguous_routes(self):
        a = rp.Site('area', 'A', 60, -60)
        b = rp.Site('area', 'B', 60, 60)
        points = list(rp.corridor([a, b], ['4']))
        self.assertGreater(max(p.lat for p in points), 73)
        self.assertAlmostEqual(points[-1].lon, b.lon)
        self.assertEqual(1, len(list(rp.corridor([a, a], ['4']))))
        with self.assertRaisesRegex(ValueError, 'Antipodal'):
            list(rp.corridor([a, rp.Site('area', 'C', -60, 120)], ['4']))

    def test_native_footprints_and_neighbours_are_never_baked(self):
        boxes = rp.installed_boxes()
        for lat, lon in [(41.02, 28.97), (37.77, -122.42)]:
            site = rp.Site('city', 'city', lat, lon)
            self.assertFalse(rp.outside(site, boxes))
            self.assertFalse(rp.plan([site], rp.LAYERS, 0, {}, boxes))
            x, y = rp.centre(site, '20')
            self.assertIsNone(rp.parse(f'20-{x}-{y}.webp', boxes))
        border = rp.Site('airport', 'near', 41.15, 29.401)
        needs = rp.plan([border], ['20'], 4, {}, boxes)
        self.assertTrue(needs)
        self.assertTrue(all(int(k.split('/')[2]) >= 4188 for k in needs))

    def test_airports_keep_both_thresholds_and_skip_estimates(self):
        a = {'id': 'KTEST', 'lat': 10.5, 'lon': 3.5, 'type': 'large_airport',
             'country': 'XY', 'runways': [{'geometry': 'precise', 'aIdent': '09', 'bIdent': '27',
                 'a': {'lat': 10.5, 'lon': 3.48}, 'b': {'lat': 10.5, 'lon': 3.52}}]}
        b = dict(a, id='KNEW', runways=[{'geometry': 'estimated'}])
        payload = gzip.compress(json.dumps([a, b]).encode())
        raw = b'prefix'+payload
        digest = rp.sha(raw)[:24]
        path = self.root / (digest+'.bin')
        path.write_bytes(raw)
        index = {'a/tiles/x': [digest, 6, len(payload)], 'a/tiles/y': [digest, 6, len(payload)]}
        self.assertEqual(['KTEST', 'KTEST-09', 'KTEST-27'],
                         [s.name for _, s in rp.airport_sites(index, self.root, 'large')])
        path.write_bytes(raw+b'!')
        with self.assertRaisesRegex(ValueError, 'hash'):
            list(rp.airport_sites(index, self.root, 'all'))

    def test_airport_sites_read_only_this_revisions_normal_runways(self):
        payload = gzip.compress(json.dumps([cukurova()]).encode())
        digest = rp.sha(payload)[:24]
        (self.root / (digest + '.bin')).write_bytes(payload)

        def sites(revision):
            index = {f'/.cache/world-airports/{revision}/tiles/2843.json': [digest, 0, len(payload)]}
            return [s for _, s in rp.airport_sites(index, self.root, 'large')]

        self.assertEqual([], sites('a' * 64))
        self.assertEqual(['LTDB', 'LTDB-03R', 'LTDB-21L'], [s.name for s in sites(REVISION)])

    def test_shared_plan_filters_istanbul_sf_and_deduplicates_tiles(self):
        plan = self.root / 'all.json'
        plan.write_text(json.dumps([
            {'kind': 'town', 'name': 'İstanbul', 'lat': 41, 'lon': 29},
            {'kind': 'city', 'name': 'SF', 'lat': 37.78, 'lon': -122.4},
            {'kind': 'city', 'name': 'A', 'lat': 27.08, 'lon': -80.52},
            {'kind': 'airport', 'name': 'B', 'lat': 27.09, 'lon': -80.54},
        ]))
        with patch.object(rp, 'fetch', side_effect=AssertionError('Network access')):
            report = self.build('--city-plan', str(plan), '--layers', '20')
        self.assertEqual(1, report['outstanding'])
        self.assertEqual(1, report['v1_centre_coverage']['city']['centres'])
        self.assertEqual(1, report['v1_centre_coverage']['airport']['centres'])
        self.assertNotIn('town', report['v1_centre_coverage'])
        self.assertTrue((self.out/'queue.csv').read_text().strip().endswith('webp,2'))

    def test_range_bytes_caps_and_immutable_base(self):
        base = {'v1/4/720/360.webp': ['0'*24, 0, 1]}
        self.index.write_text(json.dumps(base))
        (self.cache/'4-720-360.webp').write_bytes(b'never read already packaged tiles')
        image = picture()
        dem = gzip.compress(b'\0\0' * 1200**2)
        (self.cache/'20-3600-1800.webp').write_bytes(image)
        (self.cache/'dem-180-90.gz').write_bytes(dem)
        (self.cache/'20-1-2.part').write_bytes(b'ignore interrupted downloads')
        report = self.build('--include-warmed')
        self.assertEqual(base, json.loads(self.index.read_bytes()))
        self.assertEqual(len(image)+len(dem), report['bytes'])
        ranges = json.loads((self.out/'pages.json').read_bytes())
        self.assertEqual(2, len(ranges))
        for k, (digest, offset, size) in ranges.items():
            data = (self.out/(digest+'.bin')).read_bytes()
            self.assertEqual(digest, rp.sha(data)[:24])
            self.assertEqual(dem if k.endswith('gz') else image, data[offset:offset+size])
        folder = self.root / 'capped'
        folder.mkdir()
        pages, total = rp.pack({'v1/20/3600/1800.webp': self.cache/'20-3600-1800.webp'}, folder, 1)
        self.assertEqual(({}, 0), (pages, total))

    def test_bad_payloads_are_never_published(self):
        for data in (gzip.compress(b'short'), gzip.compress(b'\x00\x7c'*1200**2)):
            with self.assertRaises(ValueError):
                rp.validate('v1/dem/0/0.gz', data)
        (self.cache/'20-1-1.webp').write_bytes(picture(128))
        with self.assertRaises(ValueError):
            self.build('--include-warmed')
        self.assertFalse(self.out.exists())

    def test_fetch_budget_respects_cache_hits_and_offset(self):
        points = self.root / 'points.csv'
        points.write_text('name,lat,lon\nZero,0,0\n')
        (self.cache/'4-720-360.webp').write_bytes(picture())
        with patch.object(rp, 'fetch', return_value={}) as fetch:
            report = self.build('--points', str(points), '--fetch', '1', '--offset', '1')
        fetch.assert_called_once_with(['v1/dem/180/90.gz'], self.cache, 3)
        self.assertEqual(3, report['outstanding'])
        self.assertEqual(1, report['v1_centre_coverage']['area']['new']['4'])


if __name__ == '__main__':
    unittest.main()
