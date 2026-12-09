"""Run with GEO_REGION=ist .venv/bin/python tools/geo/test_fsm_exclusions.py."""
import json
import math
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from shapely.geometry import Point

import city_paths


def test_fsm_exclusions():
    layout = Path(city_paths.ROOT) / 'blender/landmarks_ist/layout.json'
    fsm = json.loads(layout.read_text())['bridges']['fsm']
    h, origin = fsm['heading'], fsm['origin']

    def point(x, s):
        return Point(origin['x'] + x*math.cos(h) + s*math.sin(h),
                     origin['z'] + x*math.sin(h) - s*math.cos(h))

    with TemporaryDirectory() as tmp:
        root = Path(tmp)
        # Loading city_ist also reads the city's facade atlas.
        (root / 'atlas').mkdir()
        (root / 'atlas/atlas.json').write_text('{"layers":[]}')
        with patch.object(city_paths, 'OUT', tmp):
            import city_ist
        directory = root / 'assets/ist/landmarks'
        directory.mkdir(parents=True)
        # Published indexes before the bridge kind was recorded are still in circulation.
        bridge = dict(id='fsm', origin=origin, heading=h, bounds=dict(min=[-30, 40, -800], max=[30, 166, 800]))
        building = dict(id='building', origin=dict(x=50000, z=50000), bounds=dict(min=[-3, 0, -3], max=[3, 15, 3]))
        (directory / 'index.json').write_text(json.dumps(dict(landmarks=[bridge, building])))
        with patch.object(city_ist, 'ROOT', tmp):
            _, polygons, have_zones = city_ist.load_landmark_exclusions()

        def excluded(p):
            return any(poly.covers(p) for poly in polygons)

        assert have_zones
        assert not excluded(point(0, -700)), 'open hillside at FSM station -700'
        assert excluded(point(22.5, -775)) and excluded(point(0, 545)), 'anchorage and tower'
        assert excluded(Point(50000, 50000)), 'ordinary landmark bounds'


if __name__ == '__main__':
    test_fsm_exclusions()
