"""Build the KC-135R in Blender and write raw GLBs (no textures; materials kc_a, kc_b).

    blender -b --factory-startup -P tools/assets/kc135/model.py -- <out dir> [--ao]
"""
import math
import os
import sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import A, B, Scene, MeshData, mk, join, mirror, frame, part         # noqa: E402
import bpy                                                                    # noqa: E402
import shape as K                                                             # noqa: E402
import exterior as E                                                          # noqa: E402
import gear as G                                                              # noqa: E402
import details as D                                                           # noqa: E402
import util                                                                   # noqa: E402  (blender/common)

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = argv[0]


def materials():
    out = []
    for n, rgb in (('kc_a', (.45, .48, .50, 1)), ('kc_b', (.45, .48, .50, 1))):
        m = bpy.data.materials.new(n)
        m.use_nodes = True
        b = m.node_tree.nodes['Principled BSDF']
        b.inputs['Base Color'].default_value = rgb
        b.inputs['Roughness'].default_value = .55
        m.use_backface_culling = True
        out.append(m)
    return out


def both(md):
    return join(md, mirror(md))


def hinge(o, d, up, side):
    """Node frame on a hinge given for the right side; the left one keeps x pointing to the right."""
    o, d, up = np.array(o), np.array(d), np.array(up)
    if side < 0:
        o[0] *= -1
        d = np.array([d[0], -d[1], -d[2]])
        up[0] *= -1
    return frame(o, d, up)


def near():
    util.reset_scene()
    sc = Scene(materials())
    skin, doors = E.fuselage()
    wing, stab, fin = E.wing_panel(), E.stab_panel(), E.fin_panel()
    parts = [skin, D.body_details(), D.director_housing()]
    b = [both(wing.build()), both(stab.build(close_root=True)), fin.build(), both(D.wing_details()), D.fin_cap()]
    for k, e in enumerate(K.ENGINES):
        b += [both(E.nacelle(e)), both(E.pylon(k, e))]
    lamps = {}
    for side, n in ((1, 'R'), (-1, 'L')):
        m, o = D.tip_lamp(side)
        b.append(m); lamps['nav_' + n] = o
    root = sc.node('kc135')
    sc.node('airframe', join(*parts, *b), parent='kc135')
    # control surfaces
    def surf(name, panel, a, b_, tuck=0.0, drop=0.0):
        m, o, d, up = panel.surface(a, b_, tuck)
        o = o - np.array([0, drop, 0])
        for side, n in ((1, 'R'), (-1, 'L')):
            sc.node(f'{name}_{n}', m if side > 0 else mirror(m), hinge(o, d, up, side), 'kc135')
    surf('flap_in', wing, *K.FLAP_IN['s'], tuck=.30, drop=.30)
    surf('flap_out', wing, *K.FLAP_OUT['s'], tuck=.26, drop=.26)
    surf('aileron_in', wing, *K.AIL_IN['s'])
    surf('aileron_out', wing, *K.AIL_OUT['s'])
    surf('elevator', stab, *K.ELEVATOR['s'])
    for name, k in (('spoiler_in', (0, 1)), ('spoiler_out', (2, 3))):
        ms = [wing.spoiler(*E.SPOILERS[i]) for i in k]
        m = join(*[x[0] for x in ms]); o = (ms[0][1] + ms[1][1]) / 2
        for side, n in ((1, 'R'), (-1, 'L')):
            sc.node(f'{name}_{n}', m if side > 0 else mirror(m), hinge(o, ms[0][2], ms[0][3], side), 'kc135')
    m, o, d, up = fin.surface(*K.RUDDER['y'])
    sc.node('rudder', m, frame(o, d, (1, 0, 0)), 'kc135')
    # fans, numbered from the left wing tip
    for i, (k, side) in enumerate(((1, -1), (0, -1), (0, 1), (1, 1))):
        m, c = E.fan(dict(K.ENGINES[k], x=side * K.ENGINES[k]['x']))
        sc.node(f'fan_{i + 1}', m, trans(c), 'kc135')
    # boom, built in its own frame and hung on the pivot
    P = trans(K.BOOM_PIVOT)
    sc.node('boom_yaw', None, P, 'kc135')
    sc.node('boom_pitch', None, P, 'boom_yaw')
    sc.node('boom_tube', at(E.boom_tube(), P), P, 'boom_pitch')
    for side, n in ((1, 'R'), (-1, 'L')):
        m, o, u, up = E.ruddevator(side)
        F = P @ frame(o, u * side, up)
        sc.node('ruddevator_' + n, at(m, P), F, 'boom_pitch')
    I = P @ trans((0, 0, K.BOOM_MOUTH))
    sc.node('boom_inner', at(E.boom_inner(), I), I, 'boom_pitch')
    sc.node('boom_tip', None, P @ trans((0, K.BOOM_TUBE[-1][3], K.BOOM_MOUTH - .10)), 'boom_inner')
    m, _ = D.director_lights()
    sc.node('director_lights', m, None, 'kc135')
    # gear
    for side, n in ((1, 'R'), (-1, 'L')):
        g = G.main_gear(side)
        sc.node('gear_main_' + n, g['leg'], trans(g['top']), 'kc135')
        sc.node('gear_main_brace_' + n, g['brace'], trans(g['brace_at']), 'gear_main_' + n)
        sc.node('gear_main_piston_' + n, g['piston'], trans(g['axle']), 'gear_main_' + n)
        for k, (w, c) in g['wheels'].items():
            sc.node(f'wheel_main_{n}_{k}', w, trans(c), 'gear_main_piston_' + n)
        sc.node('gear_bay_' + n, g['bay'], None, 'kc135')
        d = doors['main_' + n]
        e = d['P'][:, -1]
        sc.node('door_main_' + n, E.door_mesh(d), frame(e.mean(0), (0, 0, 1), (0, 1, 0)), 'kc135')
        d = doors['nose_' + n]
        e = d['P'][:, 0]
        k = 1 + int(np.argmin(np.abs(e[:, 2] + K.HALF - 5.02)))
        for tag, rows in (('', slice(0, k)), ('_aft', slice(k - 1, None))):
            e_ = e[rows]
            sc.node(f'door_nose_{n}{tag}', E.door_mesh(d, rows), frame(e_.mean(0), e_[0] - e_[-1], (0, 1, 0)), 'kc135')
    g = G.nose_gear()
    sc.node('gear_nose', g['leg'], trans(g['top']), 'kc135')
    sc.node('gear_nose_piston', g['piston'], frame(g['axle'], (1, 0, 0), -g['axis']), 'gear_nose')
    sc.node('wheel_nose', g['wheels'], trans(g['axle']), 'gear_nose_piston')
    lamps['taxi'] = g['lamp']
    for k, p in lamps.items():
        sc.node('lamp_' + k, None, trans(p), 'gear_nose' if k == 'taxi' else 'kc135')
    return sc


def trans(p):
    M = np.eye(4); M[:3, 3] = p
    return M


def at(md, M):
    m = md.copy(); m.transform(M)
    return m


def far():
    util.reset_scene()
    sc = Scene(materials())
    q = .25
    skin, _ = E.fuselage(q)
    wing, stab, fin = E.wing_panel(q), E.stab_panel(q), E.fin_panel(q)
    b = [both(wing.build()), both(stab.build()), fin.build()]
    for k, e in enumerate(K.ENGINES):
        b += [both(E.nacelle(e, q)), both(E.pylon(k, e, q))]
    sc.node('kc135_far')
    sc.node('far_airframe', join(skin, *b), None, 'kc135_far')
    P = trans(K.BOOM_PIVOT)
    sc.node('far_boom', at(join(E.boom_tube(q), E.ruddevator(1, q)[0], E.ruddevator(-1, q)[0]), P), P, 'kc135_far')
    I = P @ trans((0, 0, K.BOOM_MOUTH))
    sc.node('far_inner', at(E.boom_inner(q), I), I, 'far_boom')
    gearset = []
    for side in (1, -1):
        g = G.main_gear(side, q)
        x, y, z = g['axle']
        for dz in (-.71, .71):
            gearset.append(part('tube', (x - .65, y, z + dz), (x + .65, y, z + dz), .62, n=8, ref=(0, 1, 0), col='rubber'))
        gearset.append(part('tube', g['top'], g['axle'], .16, n=5, col='gloss'))
    g = G.nose_gear(q)
    x, y, z = g['axle']
    gearset += [part('tube', (x - .43, y, z), (x + .43, y, z), .48, n=8, ref=(0, 1, 0), col='rubber'), part('tube', g['top'], g['axle'], .10, n=5, col='gloss')]
    sc.node('far_gear', join(*gearset), None, 'kc135_far')
    return sc


def report(sc, name):
    total = 0
    for k, o in sc.nodes.items():
        if o.type == 'MESH':
            n = mk.tri_count([o]); total += n
            print(f'  {k:24s} {n:6d} tris {len(o.data.materials)} mat')
    print(name, total, 'triangles')


os.makedirs(OUT, exist_ok=True)
for name, fn in (('kc135', near), ('kc135_lod', far)):
    sc = fn()
    report(sc, name)
    util.export_glb(os.path.join(OUT, name + '_raw.glb'), draco=False)
    if name == 'kc135' and '--ao' in argv:
        import bake
        bake.occlusion(sc, OUT)
