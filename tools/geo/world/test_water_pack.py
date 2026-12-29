"""WorldCover corrections are registered and safe to overlay on the immutable catalogue."""
import io
import json
from pathlib import Path
import tempfile
import unittest

import numpy as np
from PIL import Image

from survey_index import build as build_index, enhance, pack
from survey_pack import reader, write_pack
from water_pack import build, decode, sampled_water


def image(a, kind):
    buf = io.BytesIO()
    Image.fromarray(a).save(buf, kind)
    return buf.getvalue()


class WaterPackTest(unittest.TestCase):
    def test_water_grid_at_seams_and_last_tile(self):
        tile = np.arange(1202**2).reshape(1202, 1202)
        for n in (1, 4, 20, 50):
            # First and last sample on opposite sides of a five-degree boundary.
            page = sampled_water(tile, n, 360*n - 1, 0)
            self.assertEqual(page[0, -1], tile[1, 1200])
            self.assertEqual(page[-1, 0], tile[1+int(240/n*(511.5/512)), 1+int(1200-240/n*(511.5/512))])
            page = sampled_water(tile, n, 0, 180*n - 1)
            self.assertEqual(page[-1, 0], tile[1200, 1])
            self.assertEqual(page[0, -1], tile[1+int(1200-240/n*(511.5/512)), 1+int(240/n*(511.5/512))])
        self.assertFalse(sampled_water(None, 50, 0, 0).any())
        self.assertTrue((sampled_water(np.array([[255]], 'u1'), 50, 0, 0) == 255).all())
        with self.assertRaises(ValueError):
            sampled_water(tile[:-1], 20, 3, 3)

    def test_real_pack_roundtrip_missing_and_untouched(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            wet = 's2/4/856/250.webp'
            dry = 's2/4/855/250.webp'
            absent = 's2/4/854/250.webp'
            coarse = np.full((1, 1, 4), 255, 'u1')
            source = image(np.full((512, 512, 3), [32, 90, 108], 'u1'), 'WEBP')
            pages = write_pack(base, [(wet, source), (dry, source), (absent, source),
                                     ('water42/42-12', image(coarse, 'PNG'))])
            files = {h: base/(h+'.bin') for h, _, _ in pages.values()}
            mask = np.full((512, 512), 80, 'u1')
            mask[230:260, 250:288] = 50
            np.save(base/'s2_4_856_250.npy', mask)
            np.save(base/'s2_4_855_250.npy', np.full_like(mask, 30))
            changes = base/'out'/'corrections.json'
            notes = build(pages, files, [base], changes.parent)
            self.assertEqual(list(notes), [wet])
            original, new = json.loads(changes.read_bytes())[wet]
            self.assertEqual(pages[wet], original)
            self.assertEqual(notes[wet]['built'], 0)
            self.assertGreater(notes[wet]['water'], 250000)
            def remember(path, key, row):
                files[row[0]] = path.parent/(row[0]+'.bin')

            active = pages.copy()
            self.assertEqual(enhance(active, {}, [changes], remember, 's2/'), 1)
            with self.assertRaisesRegex(ValueError, 'Stale'):
                enhance(active, {}, [changes], remember, 's2/')
            (base/'boot.json').write_text('{}')
            s2 = {k:v for k,v in pages.items() if k.startswith('s2/')}
            (base/'s2.json').write_text(json.dumps(s2))
            result = build_index(base/'boot.json', [base/'s2.json'], base/'world', coast=[changes])
            self.assertEqual(result['coast'], 1)
            self.assertEqual((base/'world'/(result['digest']+'.bin')).read_bytes(), pack({**s2, wet:new}))
            self.assertEqual(active[wet], new)
            read = reader(active, files)
            self.assertEqual(read(absent), source)
            self.assertEqual(read(dry), source)
            result = decode(read(wet))
            np.testing.assert_array_equal(result[:, :, :3], decode(source)[:, :, :3])
            self.assertTrue((result[mask == 50, 3] == 255).all())
            self.assertEqual(result[15, 240, 3], 0)
            damaged = active.copy()
            damaged[wet] = [new[0], True, 100]
            with self.assertRaisesRegex(ValueError, 'Bad range'):
                reader(damaged, files)(wet)
            files[new[0]].write_bytes(b'wrong bytes')
            with self.assertRaisesRegex(ValueError, 'Damaged'):
                reader(active, files)(wet)


if __name__ == '__main__':
    unittest.main()
