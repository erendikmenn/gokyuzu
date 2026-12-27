"""Run with Blender like exterior.py, with or without the local livery."""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path[:0] = [str(ROOT / 'blender/aircraft/a350'), str(ROOT / 'blender/common')]
sys.dont_write_bytecode = True
from mathutils import Vector
from mesh import Model, SIDES
import hull
import paint


def check_tulip(lod):
    m = Model(lod)
    hull.build(m)
    for d, _ in SIDES:
        points = [p for p, col in zip(m.skin.verts, m.skin.colors) if col == paint.SILVER and d*p[0] > 0]
        if not paint.THY:
            assert not points
            continue
        assert min(z for x, y, z in points) < 40
        assert max(y for x, y, z in points) > 8.2
        assert min(y for x, y, z in points) < 5
        assert all(abs(x-hull.side(d, z, y, .009)[0]) < 1e-6 for x, y, z in points)
        for tip in (50.54, 51.56, 52.6):
            assert any(abs(z-tip) < .001 and y > 7.6 for x, y, z in points)
    for part in m.parts:
        for face in part.faces:
            if part.colors[face[0]] != paint.SILVER:
                continue
            a, b, c = [Vector(part.verts[i]) for i in face[:3]]
            assert (b-a).cross(c-a).x*a.x > 0, (part.name, a, b, c)
    if paint.THY and not lod:
        aft = next(p for p in m.parts if p.name == 'door_AFT')
        assert paint.SILVER in aft.colors
        assert all(y <= aft.pivot.y for (x, y, z), col in zip(aft.verts, aft.colors) if col == paint.SILVER)


for lod in (False, True):
    check_tulip(lod)
print('PASS A350 fuselage paint')
