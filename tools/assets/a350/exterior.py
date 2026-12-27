"""Pre-export exterior checks. Run with Blender as for build.py."""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path[:0] = [str(ROOT / 'blender/aircraft/a350'), str(ROOT / 'blender/common')]
sys.dont_write_bytecode = True
from mathutils import Vector
from mesh import G, Part, SIDES
import hull


def check_windows():
    stations = list(hull.cabin_stations())
    assert len(stations) == len(set(stations)) == 66
    assert all(b-a > .63 for a, b in zip(stations, stations[1:]))
    assert all(abs(s-z) > 1 for s in stations for z, _ in G.passenger)
    for d, _ in SIDES:
        for n in (8, 16):
            p = Part('window')
            hull.pane(p, d, stations[0], 6.18, .153, .214, n)
            assert len(p.colors) == len(p.verts)
            assert len(p.faces) == len(p.smooth) == (n if n == 8 else 3*n)
            for f in p.faces:
                a, b, c = (Vector(p.verts[i]) for i in f[:3])
                assert (b-a).cross(c-a).x*d > 0, 'inward pane or seal'


check_windows()
print('PASS A350 exterior geometry')
