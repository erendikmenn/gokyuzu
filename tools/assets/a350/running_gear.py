"""Blender geometry checks for A350 wheels and their moving parents."""
import sys
from math import hypot
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path[:0] = [str(ROOT / 'blender/aircraft/a350'), str(ROOT / 'blender/common')]
sys.dont_write_bytecode = True
from mesh import G, Model, SIDES
import gear


def check_tires():
    for lod in (False, True):
        m = Model(lod)
        gear.build(m)
        parts = {p.name: p for p in m.parts}
        assert len(parts) == 1 if lod else sum(k.startswith('wheel_') for k in parts) == 5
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
                    assert abs((parts['contact_'+tag].pivot-wheel.pivot).length-radius) < 1e-5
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


check_tires()
print('PASS A350 ten tyres, groove depth, ground contacts and wheel parents')
