"""Blender geometry checks for A350 wheels and their moving parents."""
import sys
from math import cos, hypot, pi, radians, sin
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path[:0] = [str(ROOT / 'blender/aircraft/a350'), str(ROOT / 'blender/common')]
sys.dont_write_bytecode = True
from mesh import G, Model, SIDES, angles
from mathutils import Quaternion, Vector
from mathutils.bvhtree import BVHTree
import foils
import gear
import hull
import paint


def check_tires():
    for lod in (False, True):
        m = Model(lod)
        gear.build(m)
        parts = {p.name: p for p in m.parts}
        if lod:
            assert len(parts) == 1
        else:
            assert sum(k.startswith('wheel_') for k in parts) == 5
        count = 0
        for d in (0, -1, 1):
            key = 'nose' if not d else 'main_'+('R' if d > 0 else 'L')
            radius = G.mainRadius if d else G.noseRadius
            pair = G.mainPair if d else G.nosePair
            for suffix, offset in ([('_F', -.5), ('_A', .5)] if d else [('', 0)]):
                tag = key+suffix
                x = d*G.track/2
                z = G.nose+(G.wheelbase+offset*G.axleSpacing if d else 0)
                wheel = m.skin if lod else parts['wheel_'+tag]
                if not lod:
                    assert wheel.parent is parts['truck_'+key]
                    assert abs(wheel.pivot.y-radius) < 1e-5
                    delta = wheel.pivot-parts['contact_'+tag].pivot
                    assert hypot(delta.x, delta.z) < 1e-5 and abs(delta.y-radius) < 1e-5
                for sign, _ in SIDES:
                    cx = x+sign*pair/2
                    tread = [(a, b, hypot(b-radius, c-z), col)
                             for (a, b, c), col in zip(wheel.verts, wheel.colors)
                             if abs(a-cx) < .3 and abs(c-z) < .71 and col in (gear.TREAD, gear.GROOVE)]
                    assert abs(min(b for _, b, _, _ in tread)) < 1e-6
                    assert abs(max(r for _, _, r, _ in tread)-radius) < 1e-6
                    cuts = {a for a, _, r, col in tread if col == gear.GROOVE and r < .98*radius}
                    assert len(cuts) == (0 if lod else 4)
                    assert abs(sum(cuts)-len(cuts)*cx) < 1e-6
                    count += 1
        assert count == 10


def check_brakes():
    m = Model()
    gear.build(m)
    parts = {p.name: p for p in m.parts}
    light = parts['light_taxi']
    assert light.parent is parts['gear_nose']
    lamps = [p for p, c in zip(light.parent.verts, light.parent.colors) if c == gear.LENS]
    assert {round(x, 1) for x, _, _ in lamps} == {-.2, 0, .2}
    assert all(z > light.pivot.z for _, _, z in lamps)
    for part in m.parts:
        if not part.name.startswith('truck_main'):
            assert gear.DISC not in part.colors
            if gear.HOSE in part.colors:
                assert part.name.startswith('torque_main')
            continue
        tree = BVHTree.FromPolygons(part.verts, part.faces)
        hoses = [p for p, c in zip(part.verts, part.colors) if c == gear.HOSE]
        for d, _ in SIDES:
            for end in (-1, 1):
                z = part.pivot.z+end*G.axleSpacing/2
                cx = part.pivot.x+d*G.mainPair/2
                assert any(abs(x-cx) < .42 and abs(s-z) < .15 for x, _, s in hoses)
                # Each separator must be exposed at the top of the stack.
                for a in (-1.397, -1.242, -1.087):
                    x = cx+d*a*.53/2
                    hit, normal, index, _ = tree.ray_cast((x, 1.6, z), (0, -1, 0))
                    assert hit and normal.y > .9 and part.colors[part.faces[index][0]] == gear.DISC


def check_sweep(tree, pivot, d):
    # Enclose all tread phases with a circumscribed cylinder plus 25 mm.
    # Match gear.js: extend the oleo, pitch the truck, then fold the leg.
    pitch = Quaternion((1, 0, 0), radians(-9.3))
    offset = Vector((0, G.mainRadius-.32-pivot.y, 0))
    n = 24
    r = (G.mainRadius+.025)/cos(pi/n)
    faces = [tuple(range(n)), tuple(range(n, 2*n))]
    faces.extend((i, (i+1)%n, n+(i+1)%n, n+i) for i in range(n))
    for axle in (-1, 1):
        for side in (-1, 1):
            points = [offset+pitch @ Vector((side*G.mainPair/2+w, r*cos(t), axle*G.axleSpacing/2+r*sin(t)))
                      for w in (-.29, .29) for t in angles(n)]
            for degree in range(91):
                fold = Quaternion((0, 0, 1), radians(-d*degree))
                tire = BVHTree.FromPolygons([pivot+fold @ p for p in points], faces)
                hits = tree.overlap(tire)
                assert not hits, (d, axle, side, degree, hits[:3])


def check_main_wells():
    m = Model()
    for module in (hull, foils, gear):
        module.build(m)
    tree = BVHTree.FromPolygons(m.skin.verts, m.skin.faces)
    z = G.nose+G.wheelbase
    for d, label in SIDES:
        door = next(p for p in m.parts if p.name == 'gear_door_main_'+label)
        check_sweep(tree, next(p.pivot for p in m.parts if p.name == 'gear_main_'+label), d)
        closed = BVHTree.FromPolygons(door.verts, door.faces)
        assert (paint.MARK in door.colors) == paint.THY
        # The sloping roof must remain behind the painted wing fillet,
        # especially at the narrow aft corner of the well.
        for i in range(18):
            for j in range(12):
                origin = d*4.5, 4.23+.1*j, z-1.7+.2*i
                hit, _, index, _ = tree.ray_cast(origin, (-d, 0, 0))
                assert hit and m.skin.colors[m.skin.faces[index][0]] not in (gear.DARK, '161f29'), (origin, hit)
        for u in (.32, .86, 1.65, 2.49, 2.9):
            for end in (-1, 0, 1):
                origin = d*u, 0, z+end*G.axleSpacing/2
                hit, normal, _, _ = tree.ray_cast(origin, (0, 1, 0))
                assert hit and hit.y > (5.2 if u < 2.5 else 4) and normal.y < 0, (origin, hit)
                cover, _, _, _ = closed.ray_cast(origin, (0, 1, 0))
                assert cover and 1.9 < cover.y < 2.7, (origin, cover)


check_main_wells()
check_tires()
check_brakes()
print('PASS A350 ten tyres, groove depth, ground contacts, brakes and main well sweep')
