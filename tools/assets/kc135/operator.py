"""Boom operator's station (station.py) as a raw GLB, and its light.

    blender -b --factory-startup -P tools/assets/kc135/operator.py -- <dir>            kc135_operator_raw.glb
    blender -b --factory-startup -P tools/assets/kc135/operator.py -- <dir> --light    op_day.npy, op_night.npy (needs op_base.png)
"""
import math
import os
import sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Scene, Shell, MeshData, frame                                 # noqa: E402
import bpy                                                                    # noqa: E402
import station as S                                                           # noqa: E402
import util                                                                   # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = argv[0]
M = S.to_model()
R, T = M[:3, :3], M[:3, 3]


def model(p):
    return np.asarray(p, float) @ R.T + T


def scene():
    util.reset_scene()
    mats = []
    for n in ('kc_op', 'kc_glass'):
        m = bpy.data.materials.new(n); m.use_nodes = True; m.use_backface_culling = True
        mats.append(m)
    sc = Scene(mats)
    sc.node('operator')
    shells = {}
    for p in S.build():
        s = shells.setdefault(p.node, Shell())
        s.quads(s.verts(model(p.P)), p.uv(), 0, flip=p.flip, skip=p.skip, flat=not p.smooth)
    for name, s in shells.items():
        F = None
        if name in S.NODES:
            o = model(S.NODES[name])
            up = -S.C_DOWN if name.startswith(('needle', 'lit')) else np.array([0, 1.0, 0])
            F = frame(o, R @ [1, 0, 0], R @ up)
        sc.node(name, s.mesh(), F, 'operator', sharp=40)
    P, f, uv = S.glass()
    g = MeshData()
    g.v = model(P); g.f = [t[::-1] for t in f]; g.uv = [tuple(uv[i] * [1, 1]) for t in f for i in t[::-1]]; g.mi = [1] * len(f); g.sharp = [False] * len(f)
    a, b, c = (g.v[i] for i in g.f[0])
    if np.cross(b - a, c - a) @ (T - a) < 0:
        g.f = [t[::-1] for t in g.f]; g.uv = [tuple(uv[i]) for t in g.f for i in t]
    sc.node('glass', g, None, 'operator')
    return sc


def light(sc):
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'METAL'; prefs.get_devices()
    for d in prefs.devices:
        d.use = True
    s.cycles.device = 'GPU'; s.cycles.samples = 400; s.cycles.max_bounces = 6; s.cycles.diffuse_bounces = 5
    nt = sc.mats[0].node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = .9; bsdf.inputs['Specular IOR Level'].default_value = .1
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = bpy.data.images.load(os.path.join(OUT, 'op_base.png'))
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    target = nt.nodes.new('ShaderNodeTexImage')
    img = bpy.data.images.new('light', S.N, S.N, alpha=False, float_buffer=True); img.colorspace_settings.name = 'Non-Color'
    target.image = img; nt.nodes.active = target
    # the rest of the pod behind him keeps the daylight out
    big = S.lift(S.outline([(-1.15, .66), (1.15, .66), (1.15, -.60), (-1.15, -.60)], S.C, soft=5), .30)
    back = big.copy(); back[:, 2] = 1.1
    room = Shell()
    I = room.verts(model(np.stack([big, back])))
    room.quads(I, np.zeros(I.shape + (2,)), 0)
    c = room.verts(model(np.array([[0, 0, 1.1]])))[0]
    for j in range(I.shape[1] - 1):
        room.face([I[1, j], I[1, j + 1], c], [(0, 0)] * 3, 0)
    dark = bpy.data.materials.new('room'); dark.use_nodes = True
    dark.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.16, .16, .15, 1)
    sc.mats.append(dark)
    m = room.mesh(); m.mi = [2] * len(m.f)
    sc.node('room', m)
    for k in ('glass',):
        sc.nodes[k].hide_render = True
    for k in sc.nodes:
        if k.startswith('lit_'):
            sc.nodes[k].hide_render = True
    # sky above, darker ground below
    w = bpy.data.worlds.new('sky'); s.world = w; w.use_nodes = True
    n, l = w.node_tree.nodes, w.node_tree.links
    co, sep, mp = n.new('ShaderNodeTexCoord'), n.new('ShaderNodeSeparateXYZ'), n.new('ShaderNodeMapRange')
    l.new(co.outputs['Generated'], sep.inputs[0]); l.new(sep.outputs['Z'], mp.inputs['Value'])
    mp.inputs['From Min'].default_value, mp.inputs['From Max'].default_value = -.35, .10
    mp.inputs['To Min'].default_value, mp.inputs['To Max'].default_value = .55, 1.0
    bg = n['Background']; l.new(mp.outputs['Result'], bg.inputs['Strength']); bg.inputs['Color'].default_value = (1, 1, 1, 1)

    bpy.ops.object.select_all(action='DESELECT')
    objs = [o for k, o in sc.nodes.items() if o.type == 'MESH' and k not in ('room', 'glass') and not k.startswith('lit_')]
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]

    def bake(name):
        bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=5, margin_type='EXTEND', use_clear=True)
        a = np.empty(S.N * S.N * 4, np.float32); img.pixels.foreach_get(a)
        np.save(os.path.join(OUT, name), a.reshape(S.N, S.N, 4)[::-1, :, :3].astype(np.float16))
    bake('op_day.npy')
    # night: the small flood lamp at the window's corner and one over his shoulder
    mp.inputs['To Min'].default_value = mp.inputs['To Max'].default_value = 0
    for p, aim, e, size in (((-.398, .276, -.570), (.10, -.25, -.55), 1.6, 2.3), ((.30, .30, .10), (.0, -.20, -.60), 1.1, 1.5)):
        L = bpy.data.lights.new('l', 'SPOT'); L.energy = e; L.spot_size = size; L.spot_blend = 1; L.shadow_soft_size = .012
        o = bpy.data.objects.new('l', L); s.collection.objects.link(o)
        a, b = model(p), model(aim)
        from mathutils import Vector
        g2b = lambda v: Vector((v[0], -v[2], v[1]))                           # noqa: E731
        o.location = g2b(a); o.rotation_euler = (g2b(b) - g2b(a)).to_track_quat('-Z', 'Y').to_euler()
    bake('op_night.npy')


sc = scene()
if '--light' in argv:
    light(sc)
else:
    util.export_glb(os.path.join(OUT, 'kc135_operator_raw.glb'), draco=False)
