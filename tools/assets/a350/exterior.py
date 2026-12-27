"""Pre-export exterior checks. Run with Blender as for build.py."""
import os
import sys
from math import cos, hypot, sin
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path[:0] = [str(ROOT / 'blender/aircraft/a350'), str(ROOT / 'blender/common')]
sys.dont_write_bytecode = True
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mesh import G, Model, Part, SIDES, WHITE, angles, steps, interp
import foils
import gear
import hull
import paint
import trent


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


def check_nose():
    profile = [hull.section(s) for s in steps(0, 9.09, 180)]
    for (r, y, h), (rr, yy, hh) in zip(profile, profile[1:]):
        assert r < rr and y+h < yy+hh and y-h > yy-hh, (r, rr, y+h, yy+hh, y-h, yy-hh)
    for v in steps(0, 1, 20):
        assert hull.windshield(1, 0, v, .018) == hull.windshield(-1, 0, v, .018)
    m = Model()
    hull.visor(m)
    glass = next(p for p in m.parts if p.name == 'glazing')
    components = {}
    for face in glass.faces:
        group = set(face).union(*(components.get(i, ()) for i in face))
        for i in group:
            components[i] = group
    assert len(set(map(id, components.values()))) == 6
    for x, y, z in glass.verts:
        r, mid, h = hull.section(z)
        assert abs(x) > .04 and 6.16 < y < 7.42 and 2.4 < z < 5.5
        assert abs((x/(r+.035))**2+((y-mid)/(h+.035))**2-1) < 1e-6


def visible_rim(m):
    # Project rays at the centre of the white rim from both sides. Checking
    # analytic foil points alone misses occlusion by large, flat LOD faces.
    vertices, faces, colors = [], [], []
    for part in m.parts:
        for f in part.faces:
            if max(part.verts[i][1] for i in f) < 8.48:
                continue
            faces.append(tuple(range(len(vertices), len(vertices)+len(f))))
            vertices.extend(part.verts[i] for i in f)
            colors.append(part.colors[f[0]])
    tree = BVHTree.FromPolygons(vertices, faces)
    for d, _ in SIDES:
        for a in angles(128):
            y, z = 11.82+3.13*sin(a), 59.55+3.13*cos(a)
            le, te, _, _ = interp(foils.FIN, y)
            if abs((z-le)/(te-le)-.6855) < .006:
                continue
            _, _, i, _ = tree.ray_cast((2*d, y, z), (-d, 0, 0))
            assert i is not None and colors[i] == WHITE, (m.lod, d, y, z)


def check_fin():
    assert paint.THY == (os.getenv('IRTIFA_A350_THY') == '1' and paint.brand.enabled())
    for lod in [False, True]:
        # Check each band at both ends of every interval of constant topology.
        bands = list(paint.roundel(0, 0, 1, lod))
        levels = sorted({y for pair in bands for y, _, _ in pair})
        for lo, hi in zip(levels, levels[1:]):
            if hi-lo < 1e-8:
                continue
            for y in (lo, hi):
                spans = []
                for (a, l, r), (b, ll, rr) in bands:
                    if a <= lo and hi <= b:
                        t = (y-a)/(b-a)
                        spans.append((l+t*(ll-l), r+t*(rr-r)))
                spans.sort()
                assert all(left >= right-1e-6 for (_, right), (left, _) in zip(spans, spans[1:])), (lo, hi, y, spans)
        m = Model(lod)
        foils.build(m)
        assert any(paint.RED in p.colors for p in m.parts) == paint.THY
        if paint.THY:
            visible_rim(m)
        if not lod:
            for d, label in SIDES:
                tip = next(p for p in m.parts if p.name == 'flex_'+label+'_4')
                for light in ('light_strobe_', 'light_nav_'):
                    assert next(p for p in m.parts if p.name == light+label).parent is tip
                assert abs(max(d*x for x, y, z in tip.verts)-G.span/2) < 1e-5
                assert (paint.RED in tip.colors) == paint.THY
        for d, _ in SIDES:
            m = Model(lod)
            rudder = Part('rudder')
            foils.fin_mark(m, rudder, d)
            for part in (m.skin, rudder):
                assert part.faces and len(part.colors) == len(part.verts)
                for x, y, z in part.verts:
                    le, te, _, _ = interp(foils.FIN, y)
                    t = (z-le)/(te-le)
                    assert t <= .68501 if part is m.skin else t >= .68599
                    assert abs(x-foils.point(foils.FIN, 1, y, t, d).x-d*.009) < 1e-5
                    assert (z-59.55)**2+(y-11.82)**2 < 3.25**2


def check_titles():
    for lod in (False, True):
        m = Model(lod)
        hull.build(m)
        skin = m.skin
        assert (paint.NAVY in skin.colors) == paint.THY
        if not paint.THY:
            continue
        for d, _ in SIDES:
            title = [(x, y, z) for (x, y, z), color in zip(skin.verts, skin.colors)
                     if color == paint.NAVY and d*x > 0 and z < 32]
            assert min(z for _, _, z in title) > G.passenger[0][0]+.57
            assert max(z for _, _, z in title) > 28
            assert all(abs(z-G.passenger[1][0]) > .57 for _, _, z in title)
            assert 9.7 < min(z for _, _, z in title) < 10
            assert all(abs(x-hull.side(d, z, y)[0]-d*.012) < 1e-6 for x, y, z in title)
            assert any(d*x > 0 and color == paint.RED and 30 < z < 32
                       for (x, y, z), color in zip(skin.verts, skin.colors))
        if not lod:
            for key, d, z, h, w, height in G.cargo[1:]:
                door = next(p for p in m.parts if p.name == 'door_'+key)
                marked = [p for p, col in zip(door.verts, door.colors) if col == 'b5bec9']
                assert marked and all(abs(s-z) <= w/2+1e-6 and h <= y <= h+height for x, y, s in marked)


def check_fans():
    m = Model()
    trent.build(m)
    for i in (1, 2):
        fan = next(p for p in m.parts if p.name == 'fan_'+str(i))
        radii = [hypot(x-fan.pivot.x, y-fan.pivot.y) for x, y, _ in fan.verts]
        assert abs(max(radii)-118*.0254/2) < 1e-5
        edges = [r for r, col in zip(radii, fan.colors) if col == 'adb8c4']
        assert sum(r > 1.49 for r in edges) == 2*22
        sleeve = next(p for p in m.parts if p.name == 'reverser_'+str(i))
        assert min(y for _, y, _ in sleeve.verts) >= G.engineClearance
        assert (paint.NAVY in m.skin.colors) == paint.THY


def check_doors():
    nose = Part('gear_nose')
    gear.nose_fittings(nose, G.nose)
    assert (paint.NAVY in nose.colors) == paint.THY
    assert all(abs(x) < .72 and z > G.nose-.54 and y > 1.6 for x, y, z in nose.verts)
    for z, h in G.passenger:
        frames = hull.door_frames(z, 1.14, False)
        assert frames == sorted(set(frames))
        assert abs(frames[0]-z+.57) < 1e-6 and abs(frames[-1]-z-.57) < 1e-6
        corners = [hull.inset_at(s, frames[0], frames[-1], False) for s in frames]
        assert all(abs(a-b) < 1e-6 for a, b in zip(corners, reversed(corners)))
        assert corners[len(frames)//2] == 0 and .15 < corners[0] < .18
    assert min(row[1] for row in foils.TAIL) > G.passenger[-1][0]+.57


check_windows()
check_nose()
check_fin()
check_titles()
check_fans()
check_doors()
print('PASS A350 exterior geometry')
