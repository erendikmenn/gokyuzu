"""Blender geometry regression checks for both A350 wing and tail meshes."""
import sys
from math import radians
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path[:0] = [str(ROOT / 'blender/aircraft/a350'), str(ROOT / 'blender/common')]
sys.dont_write_bytecode = True
from mathutils import Quaternion, Vector
from foils import BEAMS, FIN, RUDDER, TAIL, TRACKS, WING, build, point
from mesh import G, Model, SIDES, interp, steps


def check_tip():
    ribs = steps(29, G.span/2, 80)
    profile = [interp(WING, x) for x in ribs]
    for (le, te, h, _), (l, t, y, _) in zip(profile, profile[1:]):
        assert y > h and l > le and t > te and 0 < t-l < te-le
    assert (G.winglet-profile[-2][2])/(ribs[-1]-ribs[-2]) > 3
    for d, _ in SIDES:
        for x in (31.77, 32.08, 32.26):
            delta = point(WING, d, x, .3, 1)-point(WING, d, x, .3, -1)
            le, te, _, ratio = interp(WING, x)
            assert abs(delta.length/(te-le)-ratio) < .002
            assert -d*delta.x > delta.y > 0


def check_rudder(model):
    # Dorsal sweep progressively relaxes into the straight leading edge.
    nose = [point(FIN, 1, y, 0).z for y in steps(8.5, 10, 10)]
    rates = [b-a for a, b in zip(nose, nose[1:])]
    assert all(a > b > 0 for a, b in zip(rates, rates[1:]))
    rudder = next(p for p in model.parts if p.name == 'ctl_rudder')
    axis = rudder.axis.normalized()
    for y in steps(*RUDDER, 30):
        hinge = point(FIN, 1, y, .685)
        assert (hinge-rudder.pivot).cross(axis).length < .0001
    assert max(y for _, y, _ in rudder.verts) < G.height-.2
    assert abs(max(y for _, y, _ in model.skin.verts)-G.height) < .00001


def check_elevators(model):
    for d, label in SIDES:
        blade = next(p for p in model.parts if p.name == 'ctl_elevator_'+label)
        assert blade.parent is None and blade.axis.x > 0
        assert all(1.4 < x*d < 8.71 for x, _, _ in blade.verts)
        for x in steps(1.4, 8.71, 24):
            delta = point(TAIL, d, x, .706)-blade.pivot
            assert delta.cross(blade.axis.normalized()).length < .018
        tips = [d*x for x, _, z in model.skin.verts if abs(z-G.length) < .00001]
        assert abs(max(tips)-9.62) < .00001


def check_wing(model):
    assert abs(interp(WING, G.span/2)[1]-46.68) < .001
    chord = [te-le for le, te, _, _ in (interp(WING, x) for x in steps(2.25, 29, 60))]
    assert all(a > b for a, b in zip(chord, chord[1:]))
    # The fixed pylon crown must lie inside the wing at the handoff.
    le, te, _, _ = interp(WING, G.engineX)
    t = (G.engineFront+7.8-le)/(te-le)
    assert point(WING, 1, G.engineX, t, -1).y < 4.57 < point(WING, 1, G.engineX, t, 1).y
    for d, label in SIDES:
        parent = model.skin
        for i, x in enumerate(BEAMS[1:-1], 1):
            beam = next(p for p in model.parts if p.name == f'flex_{label}_{i}')
            assert beam.parent is parent and beam.pivot == point(WING, d, x, .43)
            parent = beam


def check_devices(model):
    parts = {p.name: p for p in model.parts}

    def swing(part, p, degrees):
        return part.pivot+Quaternion(part.axis.normalized(), radians(degrees)) @ (p-part.pivot)

    for d, label in SIDES:
        for k, (a, b) in enumerate(zip(BEAMS, BEAMS[1:-1])):
            beam = model.skin if k == 0 else parts[f'flex_{label}_{k}']
            slat = parts[f'ctl_slat_{label}_{k+1}']
            key = [f'flap_{label}_1', f'flap_{label}_2', 'flaperon_'+label, 'aileron_'+label][k]
            flap = parts['ctl_'+key]
            assert slat.parent is beam and flap.parent is beam
            x = (a+b)/2
            nose, edge = point(WING, d, x, 0), point(WING, d, x, 1)
            assert swing(slat, nose, -24).y < nose.y
            assert swing(flap, edge, 25).y < edge.y
            for j in (1, 2):
                blade = parts[f'ctl_spoiler_{label}_{2*k+j}']
                assert blade.parent is beam
                # Both end caps have a blunt trailing edge and swing upwards.
                caps = [face for face in blade.faces if len(face) > 6]
                assert len(caps) == 2
                for face in caps:
                    pts = [Vector(blade.verts[i]) for i in face]
                    top, bottom = sorted(pts, key=lambda v: (v.z, v.y), reverse=True)[:2]
                    assert .01 < (top-bottom).length < .03
                    assert swing(blade, top, -51).y > top.y+.2
        assert max(abs(v[0]) for v in parts['ctl_slat_'+label+'_1'].verts) < G.engineX-.55


def check_tracks(model):
    # Check actual moving vertices, including the stations out past the
    # clean trailing edge, rather than just checking the constant table.
    assert TRACKS == (7.86, 12.75, 17.02)
    for d, label in SIDES:
        for x in TRACKS:
            key = 'ctl_flap_'+label+('_1' if x < 10.5 else '_2')
            flap = next(p for p in model.parts if p.name == key)
            hinge = point(WING, d, x, .75, -1)
            te = point(WING, d, x, 1)
            pts = [Vector(p) for p in flap.verts if abs(p[0]-d*x) < .4]
            tip = max(pts, key=lambda v: v.z)
            assert .8 < tip.z-te.z < 1.4
            assert min(v.y for v in pts) < hinge.y-.38
            extended = flap.pivot+Quaternion(flap.axis.normalized(), radians(33)) @ (tip-flap.pivot)
            assert tip.y-extended.y > 1.2


check_tip()
for lod in (False, True):
    model = Model(lod)
    build(model)
    if not lod:
        check_wing(model)
        check_devices(model)
        check_tracks(model)
        check_rudder(model)
        check_elevators(model)
    triangles = sum(len(f)-2 for p in model.parts for f in p.faces)
    # Leave room for the rest of the exterior within check-paint.mjs.
    assert triangles <= (7300 if lod else 36900), triangles
    if lod:
        assert len(model.parts) == 1
    print('PASS A350 foils', 'LOD' if lod else 'near', triangles, 'triangles')
