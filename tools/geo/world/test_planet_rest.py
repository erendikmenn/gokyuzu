"""Offline checks of the pieces that join a new region to planet53."""
import unittest

try:
    import planet_packages as pp
    import planet_rest as rest
except ModuleNotFoundError as exc:
    if exc.name != 'pmtiles':
        raise
    rest = None


@unittest.skipUnless(rest, 'pmtiles is needed for offline atlas packaging')
class PlanetRest(unittest.TestCase):
    def test_regions_are_whole_squares_after_the_old_end(self):
        paris = pp.index_of(8299, 5636)
        box = (2, 48, 3, 49)
        runs = rest.region_blocks([box], 0)
        self.assertTrue(any(a <= paris < b for a, b in runs))
        self.assertTrue(all(a % rest.BLOCK == b % rest.BLOCK == 0 for a, b in runs))
        # The old archive ends inside the square: keep only what follows.
        cut = rest.region_blocks([box], paris+1)
        self.assertEqual(cut[0][0], paris+1)
        self.assertFalse(any(a <= paris < b for a, b in cut))

    def test_second_region_skips_the_first(self):
        first, both = (0, 40, 20, 56), (-12, 35, 45, 72)
        def cells(runs):
            return {k for a, b in runs for k in range(a//rest.BLOCK, b//rest.BLOCK)}
        a, b = cells(rest.region_blocks([first], 0)), cells(rest.region_blocks([both], 0, [first]))
        self.assertFalse(a & b)
        self.assertEqual(a | b, cells(rest.region_blocks([both], 0)))

    def test_a_leaf_is_cut_at_the_edges_of_a_run(self):
        rows = [(0, 10, 7, 5), (12, 20, 12, 5), (20, 30, 17, 5)]
        self.assertEqual(list(rest.clipped(rows, [(5, 14), (25, 90), (90, 99)])),
                         [[(5, 10, 7, 5), (12, 14, 12, 5)], [(25, 30, 17, 5)]])

    def test_ranges_join_over_small_gaps_only(self):
        rows = [(0, 1, 0, 100), (1, 2, 150, 50), (2, 3, 0, 100), (3, 4, 90000, 10)]
        self.assertEqual(rest.groups(rows), [[0, 200], [90000, 90010]])
        self.assertEqual(rest.groups([(0, 1, 0, 100), (1, 2, 100, 100)], limit=150), [[0, 100], [100, 200]])


if __name__ == '__main__':
    unittest.main()
