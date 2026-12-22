"""F-4E exterior skin: one 4096² UV atlas over everything that is not glass, lamp, lens, glow strip or parachute cloth.

Cycles bakes the body position, the normal, the surface class and the ambient occlusion of every texel into
assets/aircraft/f4/_bake/*.npy (not in git); textures.py (project venv) then paints the texels in the body frame, so paint,
rivets and marks run over seams and hinges without a break. Mirrored parts without marks (gear, wells, spoilers, brakes) and
the 48 feathers share the texels of one copy.
"""
import json
import math
import os
import time

import bpy
import numpy as np
from mathutils import Vector

import geom as G

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
CACHE = os.path.join(REPO, 'assets', 'aircraft', 'f4', '_bake')
TEX = os.path.join(REPO, 'assets', 'aircraft', 'f4', 'tex')

NAMES = ['skin', 'metal', 'dark', 'duct', 'fan', 'frame', 'nozzle', 'nozzle_in', 'black', 'tank', 'pod', 'pod_nose', 'tyre', 'strut', 'chrome', 'white', 'brake',
         'well', 'red', 'hook', 'liner', 'suit', 'vest', 'helmet', 'visor', 'mask', 'glove', 'boot', 'strap', 'seat', 'cushion', 'stripes', 'cockpit', 'console', 'glassdark']
CLASS = {n: round(.02 * (i + 1), 2) for i, n in enumerate(NAMES)}
POS_OFF, POS_SCALE = (6.5, 10.5, 2.5), (13.0, 21.0, 6.5)       # Blender metres -> 0..1
BAKE_SIZE = 4096
RECIPE = 'f4-5: smart 50, weights by part and by what is seen, islands of their own behind the splitter plates'

# shared texels: copy -> (source, mirrored)
PAIRS = ('gear_main', 'slide_main', 'wheel_main', 'link_main', 'brace_main', 'rod_main', 'gear_door_main', 'well_main', 'inner_pylon', 'chaff', 'ctl_aux_door',
         'ctl_speedbrake', 'ctl_spoiler', 'slat_fairings')


def shared(names):
    out = {}
    for n in names:
        if n.startswith(PAIRS) and '_L' in n:
            out[n] = (n.replace('_L', '_R'), True)
        elif n.startswith('petal_') and n != 'petal_2_00':
            out[n] = ('petal_2_00', False)
        elif n == 'nozzle_fix_1':
            out[n] = ('nozzle_fix_2', False)
        elif n == 'pilot_rear':
            out[n] = ('pilot', False)
    return out


def atlas_objects():
    return [o for o in bpy.data.objects if o.type == 'MESH' and any(s.material and s.material.name in CLASS for s in o.material_slots)]


def diverter(name, s, y, z, n):
    """Fuselage side between the splitter plate and the intake: seen by nobody. An island of its own, so that the sides in
    front of it and the shoulder above it keep their full density."""
    return name == 'fuselage' and 4.80 < s < 6.95 and z < 2.66 and abs(y) < .82 and abs(n.x) > .5


def weight(name, mat, s, y, z, n):
    """Relative texel density of a face; s, y, z body frame, n its Blender normal."""
    if name.startswith('pilot'):
        return 1.5 if mat in ('helmet', 'visor', 'mask') else 1.0
    if name.startswith('interior'):
        return .75
    w = {'duct': .35, 'fan': .6, 'nozzle_in': .55, 'dark': .5, 'liner': .5, 'well': .62, 'tyre': .8, 'cockpit': .7, 'glassdark': .5, 'nozzle': 1.25, 'white': 1.0}.get(mat, 1.0)
    if mat == 'skin' or mat == 'frame':
        if name == 'fuselage' or name in ('gun_fairing', 'gear_door_nose_fwd', 'gear_door_nose_R', 'windscreen', 'canopy', 'canopy_rear'):
            w = 1.45 if s < 5.0 else 1.2
            if n.z < -.75 and s > 5.5:
                w = .85
            if diverter(name, s, y, z, n):
                w = .45
        elif name in ('fin', 'ctl_rudder'):
            w = 1.5
        elif name.startswith(('wing', 'ctl_flap', 'ctl_aileron', 'ctl_slat')):
            w = 1.05 if n.z > 0 else .8
        elif name.startswith('ctl_stab'):
            w = .95
    if mat == 'tank':
        w = .8 if n.z > -.3 else .62
    if mat == 'metal' and name == 'fuselage':
        w = 1.2
    return w


PLAIN = {'skin', 'metal', 'tank', 'frame', 'duct', 'pod', 'pod_nose', 'dark', 'cockpit', 'black'}      # flat projection, 50 degrees

FRAMES = tuple(float(v) for v in os.environ.get('F4_FRAMES', '4.6,7.76,10.59,13.02').split(','))


def openness(objs):
    """Per object and face: share of 20 directions over the face that look at least 1.2 m far (0 = never seen)."""
    from mathutils.bvhtree import BVHTree
    V, F = [], []
    for o in [o for o in atlas_objects()]:
        k = len(V)
        V += [o.matrix_world @ v.co for v in o.data.vertices]
        F += [tuple(i + k for i in f.vertices) for f in o.data.polygons]
    T = BVHTree.FromPolygons(V, F)
    g = (1 + 5 ** .5) / 2
    dirs = [Vector((math.cos(2 * math.pi * i / g) * math.sqrt(1 - z * z), math.sin(2 * math.pi * i / g) * math.sqrt(1 - z * z), z)) for i, z in ((i, 1 - (2 * i + 1) / 40) for i in range(40))]
    out = {}
    for o in objs:
        R = o.matrix_world.to_3x3()
        r = np.zeros(len(o.data.polygons))
        for i, f in enumerate(o.data.polygons):
            n = (R @ f.normal).normalized()
            p = o.matrix_world @ f.center + n * .003
            free = tot = 0
            for d in dirs:
                if d.dot(n) > .12:
                    tot += 1
                    free += T.ray_cast(p, d, 1.2)[0] is None
            r[i] = free / max(tot, 1)
        out[o.name] = r
    return out


def unwrap(objs, margin=float(os.environ.get('F4_MARGIN', '.0009'))):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
        while len(o.data.uv_layers):
            o.data.uv_layers.remove(o.data.uv_layers[0])
        o.data.uv_layers.new(name='atlas')
    bpy.context.view_layer.objects.active = objs[0]
    for o in objs:                                              # small round parts: few, slightly stretched islands
        plain = np.array([m.name in PLAIN and not o.name.startswith(('pilot', 'gear', 'slide', 'wheel', 'link', 'well')) for m in o.data.materials])
        idx = np.empty(len(o.data.polygons), np.int32)
        o.data.polygons.foreach_get('material_index', idx)
        z = np.where(plain[idx], 1, 0)
        if o.name == 'fuselage':                                # long islands leave holes in the packing: seams at two frames
            s = np.array([G.from_bl(tuple(o.matrix_world @ f.center))[0] for f in o.data.polygons])
            z += np.where(z > 0, np.searchsorted(FRAMES, s), 0)
            R = o.matrix_world.to_3x3()
            behind = np.array([diverter(o.name, *G.from_bl(tuple(o.matrix_world @ f.center)), (R @ f.normal).normalized()) for f in o.data.polygons])
            z = np.where((z > 0) & behind, len(FRAMES) + 2, z)
        o.data.attributes.new('zone', 'INT', 'FACE').data.foreach_set('value', z.astype(np.int32))
    for flag, angle in ((0, 78),) + tuple((k + 1, 50) for k in range(len(FRAMES) + 2)):
        for o in objs:
            v = np.empty(len(o.data.polygons), np.int32)
            o.data.attributes['zone'].data.foreach_get('value', v)
            o.data.polygons.foreach_set('select', v == flag)
            o.data.vertices.foreach_set('select', np.zeros(len(o.data.vertices), bool))
            o.data.edges.foreach_set('select', np.zeros(len(o.data.edges), bool))
            o.data.update()
        bpy.context.scene.tool_settings.mesh_select_mode = (False, False, True)
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.uv.smart_project(angle_limit=math.radians(angle), island_margin=0.0, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
        bpy.ops.object.mode_set(mode='OBJECT')
    for o in objs:
        o.data.attributes.remove(o.data.attributes['zone'])
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode='OBJECT')
    seen = openness(objs)
    for o in objs:
        me = o.data
        uv = me.uv_layers['atlas'].data
        c = np.empty(len(uv) * 2, np.float32)
        uv.foreach_get('uv', c)
        c = c.reshape(-1, 2)
        # one density per island (split at a change of density would tear islands: use the island's mean instead)
        isl = islands(me, c)
        wf = np.empty(len(me.polygons))
        area = np.empty(len(me.polygons))
        R = o.matrix_world.to_3x3()
        for i, f in enumerate(me.polygons):
            p = o.matrix_world @ f.center
            b = G.from_bl(tuple(p))
            m = me.materials[f.material_index]
            wf[i] = weight(o.name, m.name if m else 'skin', *b, (R @ f.normal).normalized())
            area[i] = f.area + 1e-9
            q = (R @ f.normal).normalized()
            k = min(1, .3 + 3.5 * seen[o.name][i]) if seen[o.name][i] > 0 else .12
            wf[i] *= 1 if diverter(o.name, *b, q) else max(k, .92) if o.name == 'fuselage' and 4.3 < b[0] < 7.6 and abs(q.x) > .3 and m.name == 'skin' and seen[o.name][i] > 0 else k
        tot = np.bincount(isl, area)
        mean = np.bincount(isl, wf * area) / np.maximum(tot, 1e-12)
        ls = np.empty(len(me.polygons), np.int32)
        lt = np.empty(len(me.polygons), np.int32)
        me.polygons.foreach_get('loop_start', ls)
        me.polygons.foreach_get('loop_total', lt)
        k = np.repeat(mean[isl], lt)
        order = np.concatenate([np.arange(a, a + n) for a, n in zip(ls, lt)])
        c[order] *= k[:, None]
        uv.foreach_set('uv', c.ravel())
        me.update()
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(margin=margin, margin_method='FRACTION', rotate=True, rotate_method=os.environ.get('F4_ROT', 'ANY'), scale=True, shape_method=os.environ.get('F4_SHAPE', 'CONCAVE'))
    bpy.ops.object.mode_set(mode='OBJECT')
    ta = sum(f.area for o in objs for f in o.data.polygons)
    ua = 0.0
    for o in objs:
        c = np.empty(len(o.data.uv_layers['atlas'].data) * 2, np.float32)
        o.data.uv_layers['atlas'].data.foreach_get('uv', c)
        c = c.reshape(-1, 2)
        for f in o.data.polygons:
            q = c[f.loop_start:f.loop_start + f.loop_total]
            x, y = q[:, 0], q[:, 1]
            ua += abs(np.dot(x, np.roll(y, -1)) - np.dot(y, np.roll(x, -1))) / 2
    print(f'[f4] atlas: {ta:.1f} m², {ua * 100:.1f} % used, mean {BAKE_SIZE * math.sqrt(ua / ta):.0f} px/m')


def islands(me, c):
    """Island number of every polygon (faces joined where they share an edge with the same UVs)."""
    n = len(me.polygons)
    parent = list(range(n))

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a
    seen = {}
    for i, f in enumerate(me.polygons):
        L = list(f.loop_indices)
        for a, b in zip(L, L[1:] + L[:1]):
            va, vb = me.loops[a].vertex_index, me.loops[b].vertex_index
            ka = (va, round(float(c[a, 0]), 5), round(float(c[a, 1]), 5))
            kb = (vb, round(float(c[b, 0]), 5), round(float(c[b, 1]), 5))
            k = (ka, kb) if ka < kb else (kb, ka)
            if k in seen:
                ra, rb = find(i), find(seen[k])
                if ra != rb:
                    parent[ra] = rb
            else:
                seen[k] = i
    r = np.array([find(i) for i in range(n)])
    return np.unique(r, return_inverse=True)[1]


def copy_uv(dst, src, mirror):
    """UVs of a shared part from its source: same faces, matched corner by corner."""
    a, b = src.data, dst.data
    if len(a.polygons) != len(b.polygons):
        raise RuntimeError(f'{dst.name} and {src.name} differ: {len(b.polygons)} / {len(a.polygons)} faces')
    ua = a.uv_layers['atlas'].data
    lay = b.uv_layers.get('atlas') or b.uv_layers.new(name='atlas')
    ub = lay.data
    if not mirror:
        for fa, fb in zip(a.polygons, b.polygons):
            for i, j in zip(fa.loop_indices, fb.loop_indices):
                ub[j].uv = ua[i].uv
        return
    A = [src.matrix_world @ v.co for v in a.vertices]
    B = [dst.matrix_world @ v.co for v in b.vertices]
    for fa, fb in zip(a.polygons, b.polygons):
        la = list(fa.loop_indices)
        for j in fb.loop_indices:
            p = B[b.loops[j].vertex_index]
            q = Vector((-p.x, p.y, p.z))
            i = min(la, key=lambda i: (A[a.loops[i].vertex_index] - q).length_squared)
            ub[j].uv = ua[i].uv


def topology(objs):
    import hashlib
    h = hashlib.sha256((RECIPE + json.dumps(CLASS)).encode())
    for o in sorted(objs, key=lambda o: o.name):
        h.update(o.name.encode())
        h.update(' '.join(s.material.name for s in o.material_slots).encode())
        h.update(np.round(np.asarray(o.matrix_world, np.float32), 4).tobytes())
        for data, attr, w, t in ((o.data.vertices, 'co', 3, np.float32), (o.data.loops, 'vertex_index', 1, np.int32), (o.data.polygons, 'loop_total', 1, np.int32),
                                 (o.data.polygons, 'material_index', 1, np.int32)):
            v = np.empty(len(data) * w, t)
            data.foreach_get(attr, v)
            h.update((np.round(v, 5) if t is np.float32 else v).tobytes())
    return h.hexdigest()


def _emit(name, build, img):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out, em = nt.nodes.new('ShaderNodeOutputMaterial'), nt.nodes.new('ShaderNodeEmission')
    nt.links.new(em.outputs[0], out.inputs['Surface'])
    build(nt, em)
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = img
    nt.nodes.active = t
    return m


def _image(name, size):
    img = bpy.data.images.new(name, size, size, alpha=True, float_buffer=True)
    img.colorspace_settings.name = 'Non-Color'
    img.generated_color = (0, 0, 0, 0)
    return img


def bake(objs, size=BAKE_SIZE, ao_size=2048, ao_samples=64):
    """Position, normal, class and occlusion of the unique parts."""
    os.makedirs(CACHE, exist_ok=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'METAL'
    prefs.get_devices()
    for d in prefs.devices:
        d.use = True
    sc.cycles.device = 'GPU'
    sc.render.bake.target = 'IMAGE_TEXTURES'
    if sc.world is None:
        sc.world = bpy.data.worlds.new('bakeworld')
    sc.world.light_settings.distance = 1.0
    # one joined copy: the baker works through the whole image once per object
    for o in objs:
        me, R = o.data, o.matrix_world.to_3x3()
        n = np.empty(len(me.loops) * 3, np.float32)
        me.corner_normals.foreach_get('vector', n)
        n = n.reshape(-1, 3) @ np.array(R, np.float32).T
        me.color_attributes.new('wnrm', 'FLOAT_COLOR', 'CORNER').data.foreach_set('color', np.c_[n * .5 + .5, np.ones(len(n))].astype(np.float32).ravel())
    json.dump([o.name for o in objs], open(os.path.join(CACHE, 'parts.json'), 'w'))
    for k, o in enumerate(objs):
        o.data.color_attributes.new('part', 'FLOAT_COLOR', 'CORNER').data.foreach_set('color', np.full(len(o.data.loops) * 4, (k + 1) / 256, np.float32))
    copies = []
    for o in objs:
        c = bpy.data.objects.new('bk_' + o.name, o.data.copy())
        c.data.transform(o.matrix_world)
        sc.collection.objects.link(c)
        copies.append(c)
        for n in ('wnrm', 'part'):
            o.data.color_attributes.remove(o.data.color_attributes[n])
        o.hide_render = True
    bpy.ops.object.select_all(action='DESELECT')
    for c in copies:
        c.select_set(True)
    bpy.context.view_layer.objects.active = copies[0]
    bpy.ops.object.join()
    one = bpy.context.view_layer.objects.active
    orig = [s.material for s in one.material_slots]

    def assign(fn):
        for i, slot in enumerate(one.material_slots):
            slot.material = fn(orig[i])

    def run(name, img, typ, samples, margin=8):
        t0 = time.time()
        sc.cycles.samples = samples
        sc.render.bake.margin_type = 'EXTEND'
        bpy.ops.object.bake(type=typ, margin=margin, use_clear=True)
        a = np.empty(img.size[0] * img.size[1] * 4, np.float32)
        img.pixels.foreach_get(a)
        a = a.reshape(img.size[1], img.size[0], 4)
        if name == 'cls':
            a = np.where(a[..., 3] > .5, np.round(a[..., 0] / .02), 0).astype(np.uint8)
        elif name == 'part':
            a = np.round(a[..., 0] * 256).astype(np.uint8)
        elif name == 'ao':
            a = a[..., 0].astype(np.float16)
        elif name == 'nrm':
            a = a[..., :3].astype(np.float16)
        else:
            a = a[..., :3]
        np.save(os.path.join(CACHE, name + '.npy'), a)
        print(f'[f4] bake {name}: {time.time() - t0:.1f} s')

    img = _image('bk_pos', size)

    def pos(nt, em):
        g, a, m = nt.nodes.new('ShaderNodeNewGeometry'), nt.nodes.new('ShaderNodeVectorMath'), nt.nodes.new('ShaderNodeVectorMath')
        a.operation, m.operation = 'ADD', 'DIVIDE'
        a.inputs[1].default_value, m.inputs[1].default_value = POS_OFF, POS_SCALE
        nt.links.new(g.outputs['Position'], a.inputs[0])
        nt.links.new(a.outputs[0], m.inputs[0])
        nt.links.new(m.outputs[0], em.inputs['Color'])
    mp = _emit('bk_pos', pos, img)
    assign(lambda _: mp)
    run('pos', img, 'EMIT', 1)

    for name, attr in (('nrm', 'wnrm'), ('part', 'part')):
        img = _image('bk_' + name, size)

        def corner(nt, em, attr=attr):
            a = nt.nodes.new('ShaderNodeAttribute')
            a.attribute_name = attr
            nt.links.new(a.outputs['Color'], em.inputs['Color'])
        mc = _emit('bk_' + name, corner, img)
        assign(lambda _, mc=mc: mc)
        run(name, img, 'EMIT', 1)

    img = _image('bk_cls', size)
    M = {n: _emit('bk_c_' + n, lambda nt, em, c=c: em.inputs['Color'].__setattr__('default_value', (c, c, c, 1)), img) for n, c in CLASS.items()}
    assign(lambda m: M.get(m.name, M['dark']))
    run('cls', img, 'EMIT', 1)

    hide = [o for o in bpy.data.objects if o.type == 'MESH' and (o.name.endswith('_glass') or o.name in ('chute', 'strips'))]
    for o in hide:
        o.hide_render = True
    img = _image('bk_ao', ao_size)
    ma = _emit('bk_ao', lambda nt, em: None, img)
    assign(lambda _: ma)
    run('ao', img, 'AO', ao_samples, 4)
    for o in hide + objs:
        o.hide_render = False
    bpy.data.objects.remove(one)


def ensure(force=False):
    """UVs (and bakes) that fit the present geometry; new ones only if it changed."""
    every = atlas_objects()
    dup = {k: v for k, v in shared([o.name for o in every]).items()}
    objs = [o for o in every if o.name not in dup]
    sig, stamp = topology(objs), os.path.join(CACHE, 'topology.txt')
    path = os.path.join(CACHE, 'atlas_uv.npz')
    if not force and os.path.exists(stamp) and open(stamp).read() == sig:
        with np.load(path) as Z:
            for o in objs:
                lay = o.data.uv_layers.get('atlas') or o.data.uv_layers.new(name='atlas')
                lay.data.foreach_set('uv', Z[o.name])
                o.data.update()
        fresh = False
    else:
        t = time.time()
        os.makedirs(CACHE, exist_ok=True)
        unwrap(objs)
        print(f'[f4] unwrap {time.time() - t:.1f} s')
        fresh = True
    for n, (src, mir) in dup.items():
        copy_uv(bpy.data.objects[n], bpy.data.objects[src], mir)
    if fresh:
        bake(objs)
        maps = {}
        for o in objs:
            v = np.empty(len(o.data.loops) * 2, np.float32)
            o.data.uv_layers['atlas'].data.foreach_get('uv', v)
            maps[o.name] = v
        np.savez_compressed(path, **maps)
        open(stamp, 'w').write(sig)
    return every


def material(name='skin', suffix='', lod=False):
    """glTF material on UV map 'atlas': colour, roughness/metal with occlusion, normal; lod: colour only."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = True
    nt = m.node_tree
    p = nt.nodes['Principled BSDF']
    uv = nt.nodes.new('ShaderNodeUVMap')
    uv.uv_map = 'atlas'

    def img(file, data):
        n = nt.nodes.new('ShaderNodeTexImage')
        n.image = bpy.data.images.load(os.path.join(TEX, file), check_existing=True)
        if data:
            n.image.colorspace_settings.name = 'Non-Color'
        nt.links.new(uv.outputs['UV'], n.inputs['Vector'])
        return n
    nt.links.new(img(f'f4_color{suffix}{"_lod" if lod else ""}.jpg', False).outputs['Color'], p.inputs['Base Color'])
    if lod:
        p.inputs['Roughness'].default_value, p.inputs['Metallic'].default_value = .42, 0
        return m
    orm = img('f4_orm.png', True)
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(orm.outputs['Color'], sep.inputs['Color'])
    nt.links.new(sep.outputs['Green'], p.inputs['Roughness'])
    nt.links.new(sep.outputs['Blue'], p.inputs['Metallic'])
    g = bpy.data.node_groups.get('glTF Material Output')
    if g is None:
        g = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
        g.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    gn = nt.nodes.new('ShaderNodeGroup')
    gn.node_tree = g
    nt.links.new(sep.outputs['Red'], gn.inputs['Occlusion'])
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nm.uv_map = 'atlas'
    nt.links.new(img('f4_normal.png', True).outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], p.inputs['Normal'])
    return m


def apply(objs, mat):
    """Every slot of the atlas becomes the one skin material; lamps, lenses and glass keep theirs."""
    name = mat.name.split('.')[0]
    for o in objs:
        me = o.data
        mats = [s.material for s in o.material_slots]
        new = [mat] + [m for m in mats if m.name not in CLASS]
        remap = np.array([0 if m.name in CLASS else new.index(m) for m in mats], np.int32)
        idx = np.empty(len(me.polygons), np.int32)
        me.polygons.foreach_get('material_index', idx)
        me.materials.clear()
        for m in new:
            me.materials.append(m)
        me.polygons.foreach_set('material_index', remap[idx])
        me.update()
    old = bpy.data.materials.get(name)                          # a class has the same name; the game looks for the skin
    if old and old != mat:
        old.name = 'class_' + name
        mat.name = name
