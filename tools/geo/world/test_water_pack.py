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
from water_pack import build, decode, neighbouring_cover, sampled_water
from survey_water import classified_alpha


def image(a, kind):
    buf = io.BytesIO()
    Image.fromarray(a).save(buf, kind)
    return buf.getvalue()


class WaterPackTest(unittest.TestCase):
    def test_edges_equal_one_continuous_image(self):
        side = 20
        all_tiles = np.full((side * 3, side * 3), 80, 'u1')
        all_tiles[16:25, 15:26] = 50
        all_tiles[39:44, 39:46] = 10
        all_tiles[18:21, 31:54] = 60
        rgba = np.full((*all_tiles.shape, 4), 60, 'u1')
        rgba[..., 3] = 155
        coast = np.zeros_like(all_tiles)
        coast[:, 30:] = 255
        centre = np.s_[side:2*side, side:2*side]

        def get(n, x, y):
            i, j = (x + 1) % (360 * n), y - 9
            return all_tiles[j*side:(j+1)*side, i*side:(i+1)*side]

        here = all_tiles[centre]
        around = neighbouring_cover(here, 50, 0, 10, get)
        result = classified_alpha(rgba[centre], here, coast[centre], surround=around)
        np.testing.assert_array_equal(result, classified_alpha(rgba, all_tiles, coast)[centre])
        self.assertEqual(result[0, 0], 255)
        around[4, 4] = 10
        with self.assertRaises(ValueError):
            classified_alpha(rgba[centre], here, coast[centre], surround=around)

    def test_no_wrap_over_poles_or_false_roof_support(self):
        def missing(n, x, y):
            self.assertTrue(0 <= y < 180 * n and 0 <= x < 360 * n)

        for y in (0, 719):
            mask = np.full((12, 12), 80, 'u1')
            mask[6:] = 50
            around = neighbouring_cover(mask, 4, 0, y, missing)
            self.assertEqual(around[0, 0], 80)
            self.assertEqual(around[-1, -1], 0)

    def test_narrow_channel_straddles_archive_and_date_line(self):
        # No other image is in the pack. The WorldCover crop to its east
        # still determines whether the three wet columns continue or end.
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            key = 's2/4/1439/310.webp'
            src = image(np.full((512, 512, 3), [31, 70, 102], 'u1'), 'WEBP')
            pages = write_pack(base, [(key, src)])
            files = {h: base/(h+'.bin') for h, _, _ in pages.values()}
            here = np.full((512, 512), 30, 'u1')
            here[:, -3:] = 80
            np.save(base/'s2_4_1439_310.npy', here)
            east = np.full_like(here, 80)
            east[:256] = 30
            np.save(base/'s2_4_0_310.npy', east)
            dest = base/'corrected'
            build(pages, files, [base], dest)
            new = json.loads((dest/'corrections.json').read_bytes())[key][1]
            files[new[0]] = dest/(new[0]+'.bin')
            alpha = decode(reader({key: new}, files)(key))[:, :, 3]
            self.assertEqual(alpha[100, -1], 255)
            self.assertEqual(alpha[400, -1], 73)
            self.assertTrue((alpha[:, :-3] == 255).all())
            np.save(base/'s2_4_0_310.npy', east[:511])
            with self.assertRaises(ValueError):
                build(pages, files, [base], base/'invalid')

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
