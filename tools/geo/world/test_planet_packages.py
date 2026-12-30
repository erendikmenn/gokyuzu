"""Tiny offline PMTiles and interval fixtures for the World archive."""
import gzip
import hashlib
import json
from pathlib import Path
import struct
import tempfile
import unittest
from unittest.mock import patch

try:
    from pmtiles.writer import write
    import planet_packages as pp
except ModuleNotFoundError as exc:
    if exc.name != 'pmtiles':
        raise
    pp = None


def layer(name):
    body = b'\x78\x02\x0a' + bytes([len(name)]) + name + b'\x28\x80\x20'
    return b'\x1a' + bytes([len(body)]) + body


@unittest.skipUnless(pp, 'pmtiles is needed for offline atlas packaging')
class Planet(unittest.TestCase):
    def test_native_cells_break_shared_runs_without_losing_edges(self):
        self.assertEqual(list(pp.without_native([(0, 12, 9, 7)], [0, 2, 3, 5, 11])),
                         [(1, 2, 9, 7), (4, 5, 9, 7), (6, 11, 9, 7)])
        cells = pp.reserved()
        self.assertEqual(cells, sorted(set(cells)))
        for x, y in [(9494,6120), (9530,6153), (2614,6327), (2633,6345)]:
            self.assertIn(pp.index_of(x, y), cells)
        for x, y in [(9493,6120), (9531,6153), (2614,6326), (2633,6346)]:
            self.assertNotIn(pp.index_of(x, y), cells)

    def test_bad_offsets_overlap_and_empty_runs_are_rejected(self):
        for row in [(1, 1, 0, 1), (0, 1, -1, 1), (0, 1, 1, 0), (0, pp.COUNT+1, 0, 1)]:
            with self.assertRaises(ValueError):
                list(pp.without_native([row], []))
        with self.assertRaises(ValueError):
            list(pp.without_native([(0, 5, 0, 1), (4, 6, 0, 1)], []))
        with self.assertRaises(ValueError):
            pp.encode(None, [(0, 1, 0, 2)], lambda a,b: b'x', [])

    def test_real_archive_filters_labels_keeps_runs_and_idempotent_ranges(self):
        with tempfile.TemporaryDirectory() as dest:
            root = Path(dest)
            (root/'map').mkdir()
            (root/'directory').mkdir()
            f = root/'test.pmtiles'
            first = layer(b'building') + layer(b'waterway')
            last = layer(b'transportation')
            with write(f) as out:
                for i, data in [(0,first), (1,first), (2,first), (3,first), (4,b''),
                                (6,last), (pp.COUNT-1,first)]:
                    out.write_tile(pp.FIRST+i, gzip.compress(data+layer(b'place'),mtime=0))
                out.finalize({'tile_type':pp.cp.TileType.MVT, 'tile_compression':pp.cp.Compression.GZIP}, {})
            raw = f.read_bytes()
            read = lambda off, size: raw[off:off+size]
            header, directory = pp.cp.directory(read, root/'directory')
            def build():
                with patch.object(pp, 'PART', 8):
                    rows = [pp.encode(root, group, read, [1])
                            for group in pp.directory_rows(header, directory)]
                return pp.finish(root, rows, f.name)
            stats = build()
            self.assertEqual((stats['addresses'], stats['unique'], stats['ranges']), (5, 2, 4))
            manifest = (root/'planet.json').read_bytes()
            files = set((root/'map').iterdir())
            self.assertEqual(stats, build())
            self.assertEqual(set((root/'map').iterdir()), files)
            self.assertEqual(manifest, (root/'planet.json').read_bytes())
            def block(h):
                payload = (root/'map'/(h+'.bin')).read_bytes()
                self.assertEqual(hashlib.sha256(payload).hexdigest()[:24], h)
                return payload
            directory = gzip.decompress(block(json.loads(manifest)['planet53'][0]))
            tag, leaves, low, high, size, key = struct.unpack('<4sIIII12s', directory)
            self.assertEqual((tag, leaves, low, high), (b'P53D', 1, 0, pp.COUNT))
            data = block(key.hex())
            self.assertEqual(size, len(data))
            leaf = gzip.decompress(data)
            self.assertEqual(struct.unpack_from('<4sII', leaf), (b'P53L', 4, 2))
            parts = [block(leaf[i:i+12].hex()) for i in (12,24)]
            fields = struct.unpack_from('<20I', leaf, 36)
            results, end = {}, 0
            for i in range(4):
                start = end + fields[i]
                end = start + fields[4+i]
                page, offset, length = fields[8+i::4]
                value = gzip.decompress(parts[page][offset:offset+length])
                results[start, end] = value
            self.assertEqual(results, {(0,1):first,(2,4):first,(6,7):last,(pp.COUNT-1,pp.COUNT):first})


if __name__ == '__main__':
    unittest.main()
