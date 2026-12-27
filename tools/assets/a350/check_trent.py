"""Check both XWB installations in Blender before Draco quantization."""
import sys
from math import cos, hypot, sin
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path[:0] = [str(ROOT / 'blender/aircraft/a350'), str(ROOT / 'blender/common')]
sys.dont_write_bytecode = True
from mathutils.bvhtree import BVHTree
from mesh import G, Model, steps
import trent


def check_rotor(fan):
    # Cast from every stripe vertex towards the underlying spinner. A stripe
    # based on an unrelated quadratic can float clear of the tip or disappear.
    faces = [f for f in fan.faces if fan.colors[f[0]] == trent.SPINNER]
    tree = BVHTree.FromPolygons(fan.verts, faces)
    stripe = [p for p, c in zip(fan.verts, fan.colors) if c == trent.SPIRAL]
    assert len(stripe) > 100
    for p in stripe:
        _, _, _, distance = tree.ray_cast(p, (0, 0, 1))
        assert distance is not None and 0 < distance < .009, (p, distance)
    radii = [hypot(x-fan.pivot.x, y-fan.pivot.y) for x, y, z in stripe]
    assert min(radii) < .03 and max(radii) > .33


def check_cascade(alloy, sleeve):
    # Radial sightlines between support rails should strike the translating
    # skin when stowed and all eight fixed louvres at full reverse.
    n = len(alloy.verts)
    faces = alloy.faces+[tuple(n+i for i in face) for face in sleeve.faces]
    colors = alloy.colors+sleeve.colors
    for travel in (0, .62):
        verts = alloy.verts+[(x, y, z+travel) for x, y, z in sleeve.verts]
        tree = BVHTree.FromPolygons(verts, faces)
        for side in (-1, 1):
            dx, dy = side*cos(.062), sin(.062)
            for s in steps(2.981, 3.507, 7):
                start = (sleeve.pivot.x+2.2*dx, sleeve.pivot.y+2.2*dy, G.engineFront+s-.011)
                _, _, i, _ = tree.ray_cast(start, (-dx, -dy, 0))
                assert i is not None
                if travel:
                    assert colors[faces[i][0]] == trent.CASCADE
                else:
                    assert i >= len(alloy.faces)


m = Model()
trent.build(m)
parts = {p.name: p for p in m.parts}
for i in (1, 2):
    check_rotor(parts['fan_'+str(i)])
    check_cascade(parts['engine_alloy'], parts['reverser_'+str(i)])
    assert min(y for x, y, z in parts['reverser_'+str(i)].verts) >= G.engineClearance
print('PASS A350 spinner clearance and cascade exposure at both sleeve stops')
