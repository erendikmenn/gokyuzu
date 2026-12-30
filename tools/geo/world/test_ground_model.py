"""Offline tests for blending contiguous bare-earth pages over the globe."""
from pathlib import Path
import gzip
import hashlib
import tempfile
import unittest
from unittest.mock import patch

import numpy as np

import ground_model as gm


class GroundModel(unittest.TestCase):
    def test_filename_is_north_west_corner(self):
        self.assertEqual(gm.area(Path('USGS_1_n41w075.tif')), (105,49))
        self.assertEqual(gm.area(Path('N41W074.tif')), (106,49))
        self.assertEqual(gm.area(Path('s11e155.tif')), (335,101))
        for bad in ['n11e180', 's90e005', 'n91w122', 'usgs_3_n41w074', 'n9e0']:
            with self.assertRaises(ValueError):
                gm.area(Path(bad+'.tif'))

    def test_connected_edges_share_measurements_and_only_outer_edges_fade(self):
        terrain = np.full((40,40), 100, np.float32)
        low = terrain * .12
        with patch.object(gm, 'SIDE', 40):
            west, east = [(105,49),(106,49)]
            left, right = [gm.apply(low, terrain, p, {west,east}) for p in (west,east)]
        np.testing.assert_allclose(left[:,-1], right[:,0])
        np.testing.assert_allclose(left[20,-1], 12)
        np.testing.assert_allclose(left[20,0], 100)
        np.testing.assert_allclose(right[20,-1], 100)
        np.testing.assert_allclose(left[0,:], 100)
        np.testing.assert_allclose(right[-1,:], 100)
        self.assertTrue((np.diff(left[20,:])<=0).all())
        self.assertTrue((np.diff(right[20,:])>=0).all())
        np.testing.assert_allclose(terrain, 100)

    def test_invalid_samples_and_sea_are_preserved(self):
        base = np.full((40,40), 45, np.float32)
        base[20,20] = 0
        source = np.full_like(base, 8)
        source[19,18:23] = [np.nan,np.inf,-np.inf,-451,8901]
        with patch.object(gm, 'SIDE', 40):
            result = gm.apply(source, base, (106,49), set())
        np.testing.assert_allclose(result[19,18:23], 45)
        self.assertEqual(result[20,20],0)
        self.assertEqual(result[20,19],8)
        self.assertTrue(np.isfinite(result).all())

    def test_baseline_uses_the_verified_range_only(self):
        with tempfile.TemporaryDirectory() as dest, patch.object(gm, 'SIDE', 4):
            root = Path(dest)
            heights = np.arange(16,dtype='<f2').reshape((4,4))
            data = gzip.compress(heights.tobytes(), mtime=0)
            payload = b'before'+data+b'after'
            digest = hashlib.sha256(payload).hexdigest()[:24]
            block = root/(digest+'.bin')
            block.write_bytes(payload)
            row = [digest,6,len(data)]
            index = {'v1/dem/105/49.gz':row}
            np.testing.assert_array_equal(heights,gm.baseline(index,root,105,49))
            block.write_bytes(payload[:-1])
            with self.assertRaises(ValueError):
                gm.baseline(index,root,105,49)


if __name__ == '__main__':
    unittest.main()
