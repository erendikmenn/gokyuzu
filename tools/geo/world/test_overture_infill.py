"""Small, fully offline fixtures for the Overture supplement."""
import gzip
import json
from pathlib import Path
import tempfile
import unittest

try:
    import overture_infill as oi
except ModuleNotFoundError as exc:
    if exc.name not in ('numpy', 'orjson', 'mapbox_vector_tile', 'shapely'):
        raise
    oi = None


def square(x, y, w=20):
    return [(x, y), (x+w, y), (x+w, y+w), (x, y+w)]


@unittest.skipUnless(oi, 'Requires the offline build environment')
class Overture(unittest.TestCase):
    def feature(self, x, dataset, **more):
        q = 360/(oi.fi.N*oi.fi.EXTENT)
        ring = [[a*q, -b*q] for a, b in square(x, 100, 40)]
        source = dict(dataset=dataset, confidence=more.pop('confidence', None))
        return dict(type='Feature', geometry=dict(type='Polygon', coordinates=[ring+ring[:1]]),
                    properties=dict(sources=[source], **more))

    def test_only_new_and_sure_outlines(self):
        rows = [self.feature(100, 'OpenStreetMap', num_floors=3), self.feature(300, 'Google Open Buildings', confidence=.7),
                self.feature(500, 'Google Open Buildings', confidence=.6), self.feature(700, 'Microsoft ML Buildings'),
                self.feature(900, 'Microsoft ML Buildings', is_underground=True), self.feature(1100, 'Somebody else')]
        with tempfile.TemporaryDirectory() as d:
            f = Path(d)/'town.geojson'
            f.write_text(json.dumps(dict(features=rows)))
            records, storeys, stats = oi.outlines(f)
        self.assertEqual([r[0] for r in records['8192-8192']], [700, 750])
        self.assertEqual([s[2] for s in storeys], [3])
        self.assertEqual((stats['outlines'], stats['lowConfidence'], stats['other']), (2, 1, 3))

    def test_storeys_of_the_neighbours(self):
        near = [(0, 0, n) for n in (2, 3, 3, 4)*5]
        self.assertEqual(oi.usual(near, 0, 0), (3, 3))
        self.assertEqual(oi.usual(near+[(1, 0, 40)]*99, 0, 0), (3, 3), 'far towers do not count')
        self.assertEqual(oi.usual([(0, 0, 40)]*50, 0, 0), (5, 5), 'no tower from a guess')
        self.assertEqual(oi.usual([(0, 0, 9)]*3, 0, 0), (2, 3), 'too few to tell')
        self.assertEqual(oi.usual([(1, 0, 5)]*50, 0, 0), (2, 3), 'another town')
        self.assertEqual(oi.usual([(.1, 0, 4)]*50, 0, 0), (4, 4), 'the same town')

    def test_heights(self):
        got = {oi.height(square(i, 2*i), 200, (2, 5)) for i in range(200)}
        self.assertEqual(got, {7, 10, 13, 16})
        self.assertEqual({oi.height(square(i, 2*i), 25, (3, 5)) for i in range(200)}, {7}, 'no slender tower')
        self.assertEqual({oi.height(square(i, 2*i), 200, (3, 5), True) for i in range(200)}, {4})

    def test_thinning_keeps_the_largest_everywhere(self):
        records = [[700, 0, square(u+40*i, v, 8+2*i)] for u in (0, 2048) for v in (0, 2048) for i in range(4)]
        kept = oi.thin(records, 1, 8)
        self.assertEqual(len(kept), 8)
        self.assertEqual({(p[0][0]//2048, p[0][1]//2048) for _, _, p in kept}, {(0, 0), (0, 1), (1, 0), (1, 1)})
        self.assertTrue(all(p[1][0]-p[0][0] >= 12 for _, _, p in kept))
        self.assertEqual(oi.thin(records, 1, 16), records)

    def test_survey_stays_and_doubtful_lone_outlines_go(self):
        t = oi.fi.vt.tile()
        old = t.layers.add(name='building', version=2, extent=4096)
        oi.fi.encode(old, [[900, 15, square(500, 500, 40)]])
        old.features[0].id = 7
        raw = gzip.compress(t.SerializeToString())
        records = [[700, 0, square(550, 500, 40)], [700, 0, square(2000, 2000, 40)],
                   [800, 0, square(3000, 3000, 40)], [990, 0, square(510, 510, 40)]]
        out, stats = oi.supplement(raw, '8192-8192', records, (3, 3), 100)
        self.assertEqual((stats['added'], stats['doubtful'], stats['conflict']), (2, 1, 1))
        layer = oi.fi.vt.tile.FromString(gzip.decompress(out)).layers[0]
        self.assertEqual(layer.features[0], old.features[0])
        tags = [{layer.keys[f.tags[i]]: layer.values[f.tags[i+1]] for i in range(0, len(f.tags), 2)} for f in layer.features[1:]]
        self.assertEqual(sorted(t['render_height'].sint_value for t in tags), [4, 10])
        self.assertEqual({t['source'].string_value for t in tags}, {oi.CREDIT})
        # 40 x 40 units of 4096 x 4096 each; the map has one such square.
        share = 1600/4096**2
        self.assertAlmostEqual(stats['coverBefore'], share)
        self.assertAlmostEqual(stats['coverAdded'], 2*share)
        self.assertIsNotNone(oi.supplement(raw, '8192-8192', records, (3, 3), 100, 1.9*share)[0])
        out, stats = oi.supplement(raw, '8192-8192', records, (3, 3), 100, 2.1*share)
        self.assertIsNone(out)
        self.assertEqual((stats['added'], stats['littleGain']), (0, 2))
        # The map has more than ten times as much already.
        oi.fi.encode(old, [[900, 15, square(200, 3500, 180)]])
        full = gzip.compress(t.SerializeToString())
        self.assertEqual(oi.supplement(full, '8192-8192', records, (3, 3), 100, share)[1]['littleGain'], 2)
        self.assertEqual(oi.supplement(full, '8192-8192', records, (3, 3), 100)[1]['added'], 2)

    def test_grounds_of_monuments_stay_clear(self):
        q = 360/(oi.fi.N*oi.fi.EXTENT)
        at = lambda u, v, m: (u*q, -v*q, m)
        records = [[700, 0, square(1000, 1000, 40)], [700, 0, square(2000, 1000, 40)]]
        self.assertEqual(oi.outside(records, 8192, 8192, [at(1000, 1000, 50)], .6), records[1:])
        self.assertEqual(oi.outside(records, 8192, 8192, [at(1080, 1020, 23)], .6), records)
        self.assertEqual(oi.outside(records, 8192, 8192, [at(1080, 1020, 25)], .6), records[1:], 'touches it')
        self.assertEqual(oi.outside(records, 8192, 8192, [], .6), records)

    def test_build_reads_and_writes_the_right_tiles(self):
        """Two tiles in one block, towns that overlap, and every option."""
        def raw(x):
            t = oi.fi.vt.tile()
            oi.fi.encode(t.layers.add(name='building', version=2, extent=4096), [[900, 15, square(x, 3000, 40)]])
            return gzip.compress(t.SerializeToString())
        first, second = raw(3000), raw(3500)
        rows = {'osm/8192-8192': ['ab', 3, len(first)], 'osm/8193-8192': ['ab', 3+len(first), len(second)]}
        sure = dict(dataset='Google Open Buildings', confidence=.9)
        town = dict(features=[self.feature(x, **sure) for x in (300, 900, 4096+300)])
        hole = self.feature(1500, **sure)
        hole['geometry']['coordinates'] *= 2
        q = 360/(oi.fi.N*oi.fi.EXTENT)
        with tempfile.TemporaryDirectory() as d:
            d = Path(d)
            (d/'ab.bin').write_bytes(b'---'+first+second)
            (d/'a.geojson').write_text(json.dumps(town))
            (d/'b.geojson').write_text(json.dumps(dict(features=[*town['features'], hole])))

            def added(name, **more):
                oi.build(rows, [d], [d/'a.geojson', d/'b.geojson'], d/name, 100, **more)
                result = {}
                for key, (part, start, size) in json.loads((d/name/'pages.json').read_text()).items():
                    data = (d/name/(part+'.bin')).read_bytes()[start:start+size]
                    layer = oi.fi.vt.tile.FromString(gzip.decompress(data)).layers[0]
                    old = oi.fi.vt.tile.FromString(gzip.decompress(first if key == 'osm/8192-8192' else second)).layers[0]
                    self.assertEqual(layer.features[0], old.features[0], 'its own tile')
                    # Outlines of one height share a feature. 15 closes a ring.
                    result[key[4:]] = sum(list(f.geometry).count(15) for f in layer.features[1:])
                return result
            self.assertEqual(added('all'), {'8192-8192': 2, '8193-8192': 1})
            self.assertEqual(added('gain', gain=1.5*1600/4096**2), {'8192-8192': 2})
            self.assertEqual(added('clear', clear=[(320*q, -120*q, 30)]), {'8192-8192': 1, '8193-8192': 1})

    def test_parks_stay_green(self):
        t = oi.fi.vt.tile()
        cover = t.layers.add(name='landcover', version=2, extent=4096)
        oi.fi.encode(cover, [[900, 0, square(1000, 1000, 400)], [900, 9, square(2000, 1000, 400)]])
        cover.keys.append('subclass')
        for f, name in zip(cover.features, ('park', 'grass')):
            f.tags.extend([len(cover.keys)-1, len(cover.values)])
            cover.values.add(string_value=name)
        records = [[700, 0, square(u, 1100, 40)] for u in (1100, 1370, 1390, 2100)]
        self.assertEqual([r[2][0][0] for r in oi.parkless(t, records)], [1390, 2100], 'by its centre')
        raw = gzip.compress(t.SerializeToString())
        self.assertEqual(oi.supplement(raw, '8192-8192', [[900, *r[1:]] for r in records], (3, 3), 100)[1]['park'], 2)

    def test_a_tile_can_stay(self):
        rows = [self.feature(300, 'Google Open Buildings', confidence=.9)]
        with tempfile.TemporaryDirectory() as d:
            d = Path(d)
            (d/'town.geojson').write_text(json.dumps(dict(features=rows)))
            oi.build({}, [d], [d/'town.geojson'], d/'out', 100, skip={'8192-8192'})
            stats = json.loads((d/'out/source.json').read_text())
        self.assertEqual((stats['stats'].get('skipped'), stats['stats'].get('noTile'), stats['skip']), (1, None, ['8192-8192']))


if __name__ == '__main__':
    unittest.main()
