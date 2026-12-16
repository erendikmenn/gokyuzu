"""Tests for the private survey stage. No network or local assets required."""
import unittest
from types import SimpleNamespace

import shapely as sh

from sector import SIZE, X, Z, SURVEY, settings
from common import local, geographic, X0, Z0
from shoreline import marine_polygon


class SurveyTest(unittest.TestCase):
    def test_window_alignment(self):
        for axis in (X-X0, Z-Z0, SIZE):
            self.assertEqual(axis % 4096, 0)
        s, w, n, e = SURVEY
        for x in (X, X+SIZE):
            for z in (Z, Z+SIZE):
                lon, lat = geographic(x, z)
                self.assertTrue(s < lat < n and w < lon < e)
        for lon, lat in ((27.1059, 38.0105), (27.05558, 38.04991), (26.9954, 38.0675), (27.132, 38.25)):
            x, z = local(lon, lat)
            self.assertTrue(X < x < X+SIZE and Z < z < Z+SIZE)

    def test_join_clipped_coast_and_keep_island(self):
        coast = [sh.LineString([(-1, 8), (6, 8)]), sh.LineString([(6, 8), (11, 8)]),
                 sh.box(7, 8.5, 8, 9.5).boundary]
        bounds = sh.box(0, 0, 10, 10)
        water = marine_polygon(coast, bounds, sh.Point(1, 9))
        self.assertEqual(water.area, 19)
        self.assertFalse(water.intersects(sh.Point(7.5, 9)))
        with self.assertRaises(ValueError):
            marine_polygon(coast[1:], bounds, sh.Point(1, 9))

    def test_failed_job_restores_destination(self):
        job = SimpleNamespace(CACHE='base')
        with self.assertRaises(RuntimeError):
            with settings(job, CACHE='coast'):
                self.assertEqual(job.CACHE, 'coast')
                raise RuntimeError('cancelled')
        self.assertEqual(job.CACHE, 'base')


if __name__ == '__main__':
    unittest.main()
