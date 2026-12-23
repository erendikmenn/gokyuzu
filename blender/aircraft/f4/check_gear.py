"""Gear sweep check (headless Blender): nothing sticks out of the closed skin, no part runs through another on its way.

  Blender -b -P blender/aircraft/f4/check_gear.py
"""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, '..', '..', 'common')]
import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402
from mathutils.bvhtree import BVHTree  # noqa: E402
import util  # noqa: E402
import airframe as AF  # noqa: E402

util.reset_scene()
M = {}


class Mats(dict):
    def __missing__(self, k):
        self[k] = bpy.data.materials.new(k)
        return self[k]


ob = AF.assemble(*AF.collect(), Mats())
rest = {n: o.matrix_basis.copy() for n, o in ob.items()}
MOVE = [n for n, o in ob.items() if o.type == 'MESH' and n.startswith(('gear_nose', 'gear_main', 'slide_', 'wheel_', 'link_', 'brace_', 'rod_'))]
DOOR = [n for n, o in ob.items() if n.startswith('gear_door')]
SKIN = ['fuselage', 'wing_R', 'wing_L', 'gun_fairing', 'nose_scoop', 'inner_pylon_R', 'inner_pylon_L', 'pod', 'parts_2020', 'wing_tank_R', 'wing_tank_L', 'chaff_R', 'chaff_L']


def tree(names):
    v, f = [], []
    for n in names:
        if n not in ob:
            continue
        o, k = ob[n], len(v)
        v += [o.matrix_world @ q.co for q in o.data.vertices]
        f += [tuple(i + k for i in p.vertices) for p in o.data.polygons]
    return BVHTree.FromPolygons(v, f)


def at(g):
    for n, m in rest.items():
        ob[n].matrix_basis = m
    bpy.context.view_layer.update()
    AF.pose(ob, gear=g)


bad = 0
at(0)
shell = tree(SKIN + DOOR + [n for n in ob if n.startswith(('gear_main', 'slide_main'))])
for n in MOVE:
    out = []
    for q in ob[n].data.vertices:
        p = ob[n].matrix_world @ q.co
        hit = shell.ray_cast(p + Vector((0, 0, -.0005)), Vector((0, 0, -1)), 3)
        if hit[0] is None:
            up = shell.ray_cast(p, Vector((0, 0, 1)), 3)
            out.append((up[3] or 0, tuple(round(c, 3) for c in p)))
    if out and not n.startswith(('gear_main', 'slide_main')):
        bad += 1
        print(f'[sweep] stowed: {n} {len(out)} of {len(ob[n].data.vertices)} points outside, worst {max(out)}')
if '--where' in sys.argv:
    for n in ('wheel_main_R', 'slide_main_R', 'gear_main_R', 'gear_nose', 'link_nose_u', 'wheel_nose', 'gear_door_nose_fwd'):
        V = [ob[n].matrix_world @ q.co for q in ob[n].data.vertices]
        print('[sweep] box', n, [(round(min(v[i] for v in V), 3), round(max(v[i] for v in V), 3)) for i in range(3)])
skin = {n: tree([n]) for n in SKIN if n in ob}
for g in (0, .1, .2, .3, .4, .5, .6, .7, .8, .9, 1):
    at(g)
    T = {n: tree([n]) for n in MOVE + DOOR}
    fixed = lambda d, n: ob[d].parent in (ob[n], ob[n].parent) and 'open_angle' not in ob[d]      # a door bolted to this leg
    for n in MOVE + DOOR:
        for m, t in list(skin.items()) + [(d, T[d]) for d in DOOR if d != n and n in MOVE and n not in DOOR and not fixed(d, n)]:
            k = len(T[n].overlap(t))
            if k > 0:
                print(f'[sweep] g {g:.1f}: {n} x {m}: {k}')
print('[sweep] stowed parts outside:', bad)
