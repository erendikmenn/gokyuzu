"""Blender geometry regression checks for both A350 wing and tail meshes."""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path[:0] = [str(ROOT / 'blender/aircraft/a350'), str(ROOT / 'blender/common')]
sys.dont_write_bytecode = True
from foils import FIN, RUDDER, WING, build, point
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
    rudder = next(p for p in model.parts if p.name == 'ctl_rudder')
    axis = rudder.axis.normalized()
    for y in steps(*RUDDER, 30):
        hinge = point(FIN, 1, y, .685)
        assert (hinge-rudder.pivot).cross(axis).length < .0001
    assert max(y for _, y, _ in rudder.verts) < G.height-.2
    assert abs(max(y for _, y, _ in model.skin.verts)-G.height) < .00001


check_tip()
for lod in (False, True):
    model = Model(lod)
    build(model)
    if not lod:
        check_rudder(model)
    triangles = sum(len(f)-2 for p in model.parts for f in p.faces)
    print('PASS A350 foils', 'LOD' if lod else 'near', triangles, 'triangles')
