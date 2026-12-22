"""F-4E exterior assembly in Blender: every part of geom.py, gear.py and detail.py becomes a node of the GLB.

Every animated node has its origin on the hinge and its local +X along the rotation axis, rotation 0 = the pose of the GLB
(controls neutral, gear down at its static load, everything shut). Read by src/aircraft/f4/model.js:
  axis to the right: a positive angle moves the trailing edge DOWN; the rudder's axis points up: positive = edge to the right
  gear legs: positive = retract; doors, canopies, speedbrakes, hook, chute door, refuelling port: positive = open
"""
import math

import bpy  # noqa: F401
from mathutils import Vector

import bpyutil as U
import geom as G

STATIC = 'airframe'


def bl(p):
    return Vector(G.to_bl(p))


def place(name, md, M, o=None, ax=None, angle=40):
    """Mesh of one node; o, ax: hinge point and axis in the body frame."""
    ob = U.mesh_object(md, name, M, auto_angle=angle)
    if o is not None:
        v = Vector(G.vec_bl(ax))
        U.set_origin_basis(ob, bl(o), v, (0, 0, 1) if abs(v.z) < .9 else (0, -1, 0))
    return ob


def assemble(parts, nodes, points, M):
    """parts: name -> MD; nodes: name -> dict(o, ax, parent, angle, props...); points: name -> dict(o, parent)."""
    ob = {}
    for n, md in parts.items():
        d = dict(nodes.get(n, {}))
        ob[n] = place(n, md, M, d.pop('o', None), d.pop('ax', None), d.pop('angle', 40))
        d.pop('parent', None)
        U.set_prop(ob[n], **d)
    for n, d in nodes.items():
        if n not in ob:                                        # a hinge without a mesh of its own
            ob[n] = U.pivot_empty(n, bl(d['o']), Vector(G.vec_bl(d['ax'])))
    bpy.context.view_layer.update()
    for n, d in nodes.items():
        if d.get('parent'):
            U.parent_keep(ob[n], ob[d['parent']])
    for n, d in points.items():
        ob[n] = U.empty(n, bl(d['o']), size=.08)
        if d.get('parent'):
            U.parent_keep(ob[n], ob[d['parent']])
    bpy.context.view_layer.update()
    for n, d in nodes.items():                                  # jacks: where the other end lies, about the own axis
        if 'aim' in d:
            t = ob[n].matrix_world.inverted() @ ob[d['aim']].matrix_world.translation
            ob[n]['aim_rest'] = math.atan2(t.z, t.y)
    return ob


def collect():
    """All parts, nodes and points of the aircraft (body frame)."""
    import aircrew
    import detail
    import gear
    P = G.model()
    gp, nodes, wing, fwd = gear.build(P['wing_R'], P.pop('fuselage_fwd'))
    hull = G.MD(name='fuselage')                # one welded skin: the shading runs through the joins
    for md in (fwd, P.pop('fuselage'), P.pop('intake')):
        hull.add(md)
    dp, dn, points = detail.build(wing, hull)
    ap, eyes = aircrew.build()
    P.update(gp), P.update(dp), P.update(ap), nodes.update(dn), points.update(eyes)
    return P, nodes, points


FULL = {'ctl_flap_R': 30, 'ctl_flap_L': 30, 'ctl_aileron_R': 20, 'ctl_aileron_L': -1, 'ctl_stabilator_R': -12, 'ctl_stabilator_L': -12, 'ctl_rudder': 20}
PETAL = 5
POSES = {'up': dict(gear=0), 'half': dict(gear=.5), 'open': dict(gear=1, all=1), 'down': dict(gear=1)}


def smooth(a, b, x):
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def pose(ob, name='', gear=None, **k):
    """Put the assembled aircraft into a pose, with the same schedule as model.js (checks and pictures)."""
    from mathutils import Matrix, Quaternion
    k = {**POSES.get(name, {}), **k}
    if gear is not None:
        k['gear'] = gear
    g = k.get('gear', 1)
    swing = 1 - smooth(.18, .92, g)                             # 1 = in the well
    rest = {n: o.matrix_basis.copy() for n, o in ob.items()}

    def turn(n, a):
        ob[n].matrix_basis = rest[n] @ Quaternion((1, 0, 0), a).to_matrix().to_4x4()
    if not k.get('all') and 'chute' in ob:
        ob['chute'].hide_render = True
    for n, o in ob.items():
        if 'retract_angle' in o:
            turn(n, o['retract_angle'] * swing)
        elif 'fold_angle' in o:
            turn(n, o['fold_angle'] * swing)
        elif 'shrink' in o:
            d = o['shrink'] * swing - (o['extend'] if k.get('air') else 0) * (1 - swing)
            o.matrix_basis = Matrix.Translation((0, 0, d)) @ rest[n]
        elif 'sequence' in o:
            turn(n, o['open_angle'] * (smooth(0, .22, g) if o['sequence'] == 'early' else 1 - swing))
        elif n.startswith('ctl_aux'):
            turn(n, o['open_angle'] * smooth(0, .3, g))
        elif 'open_angle' in o and k.get('all'):
            turn(n, o['open_angle'])
        elif k.get('all') and n in FULL:
            turn(n, math.radians(FULL[n]))
        elif n.startswith('petal') and k.get('all'):
            turn(n, math.radians(PETAL))
        if 'link' in o:
            s = ob['slide_' + n.split('_', 1)[1][:-2]]
            d = s['shrink'] * swing
            L, h = abs(o['link']), o['half']
            a0, a1 = math.asin(h / L), math.asin((h - d / 2) / L)
            turn(n, (a1 - a0) * (1 if o['link'] > 0 else -1))
    bpy.context.view_layer.update()
    aims(ob, rest)


def aims(ob, rest):
    """The two halves of a jack point at each other."""
    from mathutils import Quaternion
    for n, o in ob.items():
        if 'aim' not in o:
            continue
        other = ob[o['aim']]
        here = lambda p, m=o.matrix_world.copy(): m.inverted() @ p
        t = here(other.matrix_world.translation)
        a = math.atan2(t.z, t.y)
        turned = rest[n] @ Quaternion((1, 0, 0), a - o['aim_rest']).to_matrix().to_4x4()
        o.matrix_basis = turned
    bpy.context.view_layer.update()
