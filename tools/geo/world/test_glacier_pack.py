import gzip
import io
import json
from pathlib import Path
import tempfile
import unittest

import numpy as np
from PIL import Image

import glacier
import glacier_pack
import native_dem
import native_imagery
import survey_index


class GlacierPackTests(unittest.TestCase):
    def test_both_height_formats(self):
        heights = np.full((1200, 1200), 2540., dtype=np.float32)
        heights[:20] = -83
        heights[800:, 451:] = 1100
        result = glacier_pack.height_page(native_dem.encode(heights), True)
        np.testing.assert_array_equal(result[30:-1:30, 33:-1:33], heights[30:-1:30, 33:-1:33])
        legacy = gzip.compress(heights.astype('<f2').tobytes())
        np.testing.assert_array_equal(glacier_pack.height_page(legacy, False), heights)
        for mode in (True, False):
            with self.assertRaises(ValueError):
                glacier_pack.height_page(gzip.compress(b'bad'), mode)

    def test_source_lock_and_only_modified_images(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root/'cover').mkdir()
            mask = np.full((512, 512), 80, dtype=np.uint8)
            mask[100:105, 260:267] = 70
            np.save(root/'cover/s2_4_752_173.npy', mask)
            src = np.full((512, 512, 4), [21, 37, 83, 0], dtype=np.uint8)
            src[101, 262] = [230, 231, 232, 255]
            name = 's2/4/752/173.webp'
            other = 's2/4/753/173.webp'
            h = np.full((1200, 1200), 3250., dtype=np.float32)
            rows = native_imagery.write_pack(root, [(name, glacier.encode(src)),
                (other, glacier.encode(src)), ('h52/188-43', native_dem.encode(h))])
            files = {k: str(root/(k+'.bin')) for k, _, _ in rows.values()}
            output = root/'out'
            stats = glacier_pack.build(rows, files, root, output)
            self.assertEqual(stats, {name: {'observed': 0, 'estimated': 34, 'rock': 0}})
            corrections = output/'corrections.json'
            before, after = json.loads(corrections.read_bytes())[name]
            self.assertEqual(rows[name], before)
            digest, start, size = after
            data = (output/(digest+'.bin')).read_bytes()[start:start+size]
            result = np.asarray(Image.open(io.BytesIO(data)).convert('RGBA'))
            np.testing.assert_array_equal(result[mask == 80], src[mask == 80])
            self.assertTrue(np.all(result[mask == 70, 3] == 255))
            self.assertEqual(result[101, 262].tolist(), src[101, 262].tolist())
            base = root/'base.json'
            base.write_text('{}')
            def build(**args):
                return survey_index.build(base, [root/'pages.json'], root/'combined', **args)
            info = build(ice=[corrections])
            self.assertEqual(info['repaired'], 1)
            self.assertEqual(info['improved'], 0)
            final = (root/'combined'/(info['digest']+'.bin')).read_bytes()
            self.assertEqual(final, survey_index.pack({**rows, name: after}))
            with self.assertRaises(ValueError):
                build(improvements=[corrections])
            with self.assertRaises(ValueError):
                build(ice=[corrections, corrections])
            corrections.write_text(json.dumps({name: [rows[other], after]}))
            with self.assertRaises(ValueError):
                build(ice=[corrections])
            corrections.write_text(json.dumps({'s2/4/754/173.webp': [None, after]}))
            with self.assertRaises(ValueError):
                build(ice=[corrections])


if __name__ == '__main__':
    unittest.main()
