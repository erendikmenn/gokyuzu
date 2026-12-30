import unittest
import numpy as np
from surface import source, fetch, color


class SurfaceTests(unittest.TestCase):
    def test_degree_names(self):
        self.assertIn('/S34/ESA_WorldCover_10m_2021_v200_S34E151_', source(-34, 151))
        self.assertIn('/N00/ESA_WorldCover_10m_2021_v200_N00W180_', source(0, -180))

    def test_reject_before_io(self):
        for args in [(1, 360, 0), (4, 0, 720), (20, -1, 12), (5, 3, 4)]:
            with self.assertRaises(ValueError):
                fetch(*args)

    def test_water_and_green(self):
        sample = np.array([[0, 550], [0, 850], [0, 470], [0, 2300]], dtype=np.float32)
        rgb = color(sample.reshape(4, 1, 2))
        self.assertEqual(rgb.dtype, np.uint8)
        self.assertGreater(rgb[2, 0, 0], rgb[0, 0, 0])
        self.assertGreater(rgb[1, 0, 1], rgb[0, 0, 1])


if __name__ == '__main__':
    unittest.main()
