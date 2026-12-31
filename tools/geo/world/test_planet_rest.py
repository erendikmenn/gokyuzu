"""Offline checks of the pieces that join a new region to planet53, and of whole runs."""
import contextlib
import gzip
import io
import json
from pathlib import Path
import shutil
import sys
import tempfile
import unittest
from unittest.mock import patch

try:
    from pmtiles.tile import tileid_to_zxy
    from pmtiles.writer import write
    import planet_packages as pp
    import planet_rest as rest
    import resident as rs
    import survey_index
    from test_planet_packages import layer
except ModuleNotFoundError as exc:
    if exc.name != 'pmtiles':
        raise
    rest = None


@unittest.skipUnless(rest, 'pmtiles is needed for offline atlas packaging')
class PlanetRest(unittest.TestCase):
    def test_regions_are_whole_squares_after_the_old_end(self):
        paris = pp.index_of(8299, 5636)
        box = (2, 48, 3, 49)
        self.assertEqual(rest.BLOCK, 256*256)
        runs = rest.region_blocks([box], [])
        self.assertTrue(any(a <= paris < b for a, b in runs))
        self.assertTrue(all(a % rest.BLOCK == b % rest.BLOCK == 0 for a, b in runs))
        # The old archive ends inside the square: keep only what follows.
        cut = rest.region_blocks([box], [(0, paris+1)])
        self.assertEqual(cut[0][0], paris+1)
        self.assertFalse(any(a <= paris < b for a, b in cut))

    def test_second_region_skips_the_first(self):
        first, both = (0, 40, 20, 56), (-12, 35, 45, 72)
        def cells(runs):
            return {k for a, b in runs for k in range(a//rest.BLOCK, b//rest.BLOCK)}
        a, b = cells(rest.region_blocks([first], [])), cells(rest.region_blocks([both], [], [first]))
        self.assertFalse(a & b)
        self.assertEqual(a | b, cells(rest.region_blocks([both], [])))

    def test_a_leaf_is_cut_at_the_edges_of_a_run(self):
        rows = [(0, 10, 7, 5), (12, 20, 12, 5), (20, 30, 17, 5)]
        self.assertEqual(list(rest.clipped(rows, [(5, 14), (25, 90), (90, 99)])),
                         [[(5, 10, 7, 5), (12, 14, 12, 5)], [(25, 30, 17, 5)]])
        self.assertEqual(list(rest.clipped(rows, [(10, 12), (12, 20)])), [[(12, 20, 12, 5)]])

    def test_ranges_join_over_small_gaps_only(self):
        rows = [(0, 1, 0, 100), (1, 2, 150, 50), (2, 3, 0, 100), (3, 4, 90000, 10)]
        self.assertEqual(rest.groups(rows), [[0, 200], [90000, 90010]])
        self.assertEqual(rest.groups([(0, 1, 0, 100), (1, 2, 100, 100)], limit=150), [[0, 100], [100, 200]])


def key(address):
    return 'osm/%d-%d' % tileid_to_zxy(pp.FIRST+address)[1:]


@unittest.skipUnless(rest, 'pmtiles is needed for offline atlas packaging')
class Runs(unittest.TestCase):
    """main() on a small planet. The old archive ends in the middle of z6 square 3500."""
    first = 3500

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.stage, self.source = self.root/'stage', self.root/'planet.pmtiles'
        (self.stage/'map').mkdir(parents=True)
        self.cut, tiles = self.first*rest.BLOCK+30, {}
        for k in range(self.first, self.first+5):
            for i in range(0, 60, 3):
                # An unknown field makes the bytes of each tile different.
                tiles[k*rest.BLOCK+i] = b'\x1a\x0c\x0a\x08building\x78'+bytes([2*i+k % 5])
            tiles[k*rest.BLOCK+1] = b''
            for i in range(-6, 6):   # One long row over the edge of the square.
                tiles[(k+1)*rest.BLOCK+i] = layer(b'water')
        with write(self.source) as out:
            for a in sorted(tiles):
                out.write_tile(pp.FIRST+a, gzip.compress(tiles[a]+layer(b'place'), mtime=0))
            out.finalize({'tile_type': pp.cp.TileType.MVT, 'tile_compression': pp.cp.Compression.GZIP}, {})
        self.tiles = {a: data for a, data in tiles.items() if data}
        sea = gzip.compress(layer(b'water'))
        old = pp.encode(self.stage, [(self.cut-30, self.cut, 0, len(sea))], lambda *_: sea, [])
        pp.finish(self.stage, [old], 'old')
        self.direct, self.survey = self.cut+3, (self.first+1)*rest.BLOCK-3
        name = pp.store(self.stage, survey_index.pack({key(self.survey): ['a'*24, 0, 9]}))
        self.index = {key(self.direct): ['c'*24, 0, 7],
                      'survey52': [name, 0, (self.stage/'map'/(name+'.bin')).stat().st_size]}
        self.publish(self.stage)

    def publish(self, out):
        """Join an output to the stage as CITY_PACKAGES.md says."""
        for f in (out/'map').glob('*.bin'):
            if out != self.stage:
                shutil.copy(f, self.stage/'map')
        self.index.update(json.loads((out/'planet.json').read_bytes()))
        (self.stage/'map.json').write_text(json.dumps(self.index))

    def run_tool(self, out, squares, *more, done=()):
        args = ['planet_rest.py', str(self.stage), str(self.root/out), '--source', str(self.source),
                '--pause', '0', *more]
        for name, ks in (('region', squares), ('done', done)):
            for k in ks:
                _, x, y = tileid_to_zxy(pp.FIRST+(self.first+k)*rest.BLOCK)
                w, s, e, n = pp.cp.tilebox(x | 128, y | 128)
                args.append(f'--{name}={w},{s},{e},{n}')
        with patch.object(sys, 'argv', args), contextlib.redirect_stdout(io.StringIO()), patch('time.sleep'):
            rest.main()
        return self.root/out

    def check(self, squares):
        """The joined archive serves the squares once, and nothing else."""
        planet = rs.record(self.stage, self.index['planet53'])
        near = {a: a for k in range(-1, 7) for i in range(-9, 70) for a in [(self.first+k)*rest.BLOCK+i]}
        want = {a for a in self.tiles if a >= self.cut and a//rest.BLOCK-self.first in squares}
        self.assertEqual(rs.planet_pages(self.stage, planet, near),
                         set(range(self.cut-30, self.cut)) | want-{self.direct, self.survey})

    def test_regions_join_in_one_output_and_after_publishing(self):
        self.run_tool('a', [0, 2])
        self.publish(self.run_tool('a', [3, 2], done=[0, 2]))
        self.check([0, 2, 3])
        # Square 1 lies before the end of the archive now.
        self.publish(self.run_tool('b', [1, 2, 4]))
        self.check([0, 1, 2, 3, 4])

    def test_every_tile_keeps_its_own_bytes(self):
        with patch.object(rest.groups, '__defaults__', (10, 200)):
            out = self.run_tool('a', [0, 1])
        self.publish(out)
        self.check([0, 1])
        blocks = b''.join(f.read_bytes() for f in (out/'map').glob('*.bin'))
        for a, data in self.tiles.items():
            if self.cut <= a < (self.first+2)*rest.BLOCK and a not in (self.direct, self.survey):
                self.assertIn(gzip.compress(data, compresslevel=3, mtime=0), blocks)

    def test_a_stopped_run_continues(self):
        whole = (self.run_tool('a', [0, 1])/'planet.json').read_bytes()
        read, asked = pp.cp.archive_read(str(self.source)), []

        def flaky(start, n):
            asked.append(start)
            if len(asked) == 8:
                raise KeyboardInterrupt
            return read(start, n)
        with patch.object(rest.groups, '__defaults__', (10, 200)):
            with patch.object(pp.cp, 'archive_read', return_value=flaky), self.assertRaises(KeyboardInterrupt):
                self.run_tool('b', [0, 1])
            self.assertFalse((self.root/'b/planet.json').exists())
            self.assertEqual((self.run_tool('b', [0, 1])/'planet.json').read_bytes(), whole)
        # Nothing is read twice, only the header.
        asked.clear()
        with patch.object(pp.cp, 'archive_read', return_value=flaky):
            self.run_tool('b', [0, 1])
        self.assertEqual(asked, [0])

    def test_errors_are_tried_again_but_a_refusal_stops(self):
        read = pp.cp.archive_read(str(self.source))

        def fetch(start, n):
            if start and errors:
                raise ValueError('Archive refused bytes 5-9, HTTP '+errors.pop())
            return read(start, n)
        with patch.object(pp.cp, 'archive_read', return_value=fetch):
            errors = ['503']*4
            self.run_tool('a', [0])
            self.assertEqual(errors, [])
            for errors, left in ((['503']*6, 1), (['503', '429'], 1), (['503', '404'], 1)):
                with self.assertRaises(ValueError):
                    self.run_tool('b', [0])
                self.assertEqual(len(errors), left)

    def test_wrong_order_stops_before_the_download(self):
        out = self.run_tool('a', [0, 2], '--plan')
        self.assertEqual(list((out/'leaves').iterdir()), [])
        self.run_tool('a', [0, 2], '--limit', '0')
        self.assertEqual(list((out/'leaves').iterdir()), [])
        self.run_tool('a', [0, 2], '--limit', '1')
        self.assertEqual(len(list((out/'leaves').iterdir())), 1)
        self.assertFalse((out/'planet.json').exists())
        with self.assertRaisesRegex(ValueError, 'Finish that region first'):
            self.run_tool('a', [3], done=[0, 2])
        self.run_tool('a', [0, 2])
        before = {p: p.read_bytes() for p in out.rglob('*') if p.is_file()}
        with self.assertRaisesRegex(ValueError, 'Pass its region as --done'):
            self.run_tool('a', [0, 1, 2])
        self.assertEqual({p: p.read_bytes() for p in out.rglob('*') if p.is_file()}, before)
        with self.assertRaisesRegex(ValueError, 'box is wrong'):
            self.run_tool('b', [-9])
        with self.assertRaisesRegex(ValueError, 'outside the stage'):
            self.run_tool('stage/new', [0])


if __name__ == '__main__':
    unittest.main()
