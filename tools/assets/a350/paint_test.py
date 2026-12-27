"""Run with Blender like exterior.py, with or without the local livery."""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path[:0] = [str(ROOT / 'blender/aircraft/a350'), str(ROOT / 'blender/common')]
sys.dont_write_bytecode = True
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mesh import INK, WHITE, Model, SIDES
import gear
import hull
import paint


def check_visibility(m):
    # Include the actual skin, glazing and moving panels in the ray tests.
    if not m.lod:
        gear.build(m)
    vertices, faces, colors = [], [], []
    for part in m.parts:
        base = len(vertices)
        vertices.extend(part.verts)
        for face in part.faces:
            faces.append(tuple(base+i for i in face))
            colors.append(part.colors[face[0]])
    tree = BVHTree.FromPolygons(vertices, faces)
    if not m.lod:
        # Check the middle of each underside stroke against the full
        # closed gear covers, not just the nominal belly loft.
        count = 0
        for face, color in zip(faces, colors):
            if color != paint.MARK or vertices[face[0]][1] > 3:
                continue
            x, y, z = sum((Vector(vertices[i]) for i in face), Vector())/len(face)
            _, _, index, _ = tree.ray_cast((x, 0, z), (0, 1, 0))
            assert index is not None and colors[index] == color, (x, y, z)
            count += 1
        assert count > 100
    for d, _ in SIDES:
        def visible(z, y):
            _, _, index, _ = tree.ray_cast((d*5, y, z), (-d, 0, 0))
            assert index is not None
            return colors[index]
        # Flag hoist towards the cockpit, star aft of the crescent.
        for u, color in [(.3, WHITE), (.55, paint.RED), (.895, WHITE), (1.3, paint.RED)]:
            assert visible(31.28+.54*(u-.75), 6.92) == color, (d, u)
        for z in hull.cabin_stations():
            assert visible(z, 6.18+.004*(z-7)) == INK
        for z, y in [(50.38, 8.18), (51.38, 8.16), (52.2, 7.52), (48, 4.97)]:
            assert visible(z, y) == paint.SILVER, (m.lod, d, z, y)
        for y in (5.54, 6.81):
            assert visible(48.6, y) == WHITE, (m.lod, d, y)


def check_marks(m):
    assert paint.REGISTRATION == ('TC-LGA' if paint.THY else 'TC-IRF')
    for d, _ in SIDES:
        marks = [(z, y) for (x, y, z), col in zip(m.skin.verts, m.skin.colors)
                 if col == paint.MARK and x*d > 0]
        if not paint.THY or m.lod:
            assert not marks
            continue
        for left, right, bottom, top in [(4.86, 5.62, 5.6, 5.68), (51, 53.34, 5.07, 5.26),
                                         (55.76, 57.34, 7.03, 7.32)]:
            points = [(z, y) for z, y in marks if left < z < right]
            assert points and all(bottom < y < top for z, y in points)
            assert max(z for z, _ in points)-min(z for z, _ in points) > .95*(right-left)


def check_paint(lod):
    m = Model(lod)
    hull.build(m)
    check_marks(m)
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
    if paint.THY:
        check_visibility(m)
    if paint.THY and not lod:
        aft = next(p for p in m.parts if p.name == 'door_AFT')
        assert paint.SILVER in aft.colors
        assert all(y <= aft.pivot.y for (x, y, z), col in zip(aft.verts, aft.colors) if col == paint.SILVER)


for lod in (False, True):
    check_paint(lod)
print('PASS A350 fuselage paint')
