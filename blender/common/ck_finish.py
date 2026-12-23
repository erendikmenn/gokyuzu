"""Finish of a baked cockpit: worn edges, paint grain, deep corners and a roughness / metal map (F-22, F-16).

The cockpits carry one colour texture on unique UVs. A flat colour per part makes them look like plastic; this module bakes what
tells painted aluminium from rubber and cloth, and ck_finish_comp.py (project venv) puts it together with the colour and the light:

  edges    convex edges within a few millimetres (Cycles ambient occlusion, looking inwards), where paint rubs off
  grain    fine and broad noise in object space, so that it runs on over the seams of the UV islands
  props    wear, roughness and metal of the paint under each texel, given by the caller (texture on another UV map, or a value)

    import ck_finish as F
    F.passes(objs, 'bake', CACHE, props=F.image_socket(props_png, 'art'))
    F.composite(CACHE, 'f22_cockpit.jpg', 'f22_cockpit_orm.png')

Everything here works in linear light with v = 0 in row 0, like Blender's own pixels.
"""
import json
import math
import os
import struct
import subprocess
import time

import bmesh
import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))


def cycles(samples):
    """Cycles on the graphics card, or on the processor with F22_DEVICE / CK_DEVICE=CPU."""
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = samples
    if 'CPU' in (os.environ.get('F22_DEVICE', '').upper(), os.environ.get('CK_DEVICE', '').upper()):
        sc.cycles.device = 'CPU'
        return
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'METAL'
    prefs.get_devices()
    for d in prefs.devices:
        d.use = True
    sc.cycles.device = 'GPU'


def soften(objs, angle=62, weld=1e-5):
    """Chamfers and curves shade as one with the faces beside them, only edges steeper than `angle` stay hard: big faces keep flat
    (normals weighted by area) and corners round off. Half the vertices in the file, too. Before the UV layout."""
    for o in objs:
        me = o.data
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=weld)
        bmesh.ops.dissolve_degenerate(bm, edges=bm.edges[:], dist=weld)
        for f in bm.faces:
            f.smooth = True
        for e in bm.edges:
            e.smooth = len(e.link_faces) != 2 or e.calc_face_angle(0.0) < math.radians(angle)
        bm.to_mesh(me)
        bm.free()
        w = o.modifiers.new('weighted', 'WEIGHTED_NORMAL')
        w.keep_sharp, w.mode, w.weight = True, 'FACE_AREA', 60
        with bpy.context.temp_override(object=o, active_object=o, selected_objects=[o]):
            bpy.ops.object.modifier_apply(modifier=w.name)


def _image(name, size):
    if name in bpy.data.images:
        bpy.data.images.remove(bpy.data.images[name])
    img = bpy.data.images.new(name, size, size, alpha=True, float_buffer=True)
    img.generated_color = (0, 0, 0, 0)
    img.colorspace_settings.name = 'Non-Color'
    return img


def pixels(img):
    size = img.size[0]
    a = np.empty(size * size * 4, np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(size, size, 4)


def bake_filled(name, need, read, **how):
    """Bakes, returns read()'s pixels. A GPU short of memory (other programs) leaves the target black without an exception: when less
    than the share `need` of it is filled, the processor does it again."""
    cy = bpy.context.scene.cycles
    device = cy.device
    for cy.device in (device, 'CPU'):
        bpy.ops.object.bake(margin=8, use_clear=True, **how)
        a = read()
        share = float((a[..., :3].sum(-1) > 0).mean())
        if share >= need:
            cy.device = device
            return a
        print(f'[finish] {name}: {share:.0%} filled, {need:.0%} expected', flush=True)
    raise RuntimeError(f'{name}: the bake stays empty')


def bake_image(img, objs, uv, need=0.9, **how):
    """bake_filled into img; expected is the share `need` of the area of UV layout `uv`."""
    area = 0.0
    for o in objs:
        at = np.empty(2 * len(o.data.loops), np.float32)
        o.data.uv_layers[uv].data.foreach_get('uv', at)
        at = at.reshape(-1, 2)
        first, count = (np.array([getattr(p, k) for p in o.data.polygons]) for k in ('loop_start', 'loop_total'))
        for n in np.unique(count):
            p = at[first[count == n][:, None] + np.arange(n)]
            q = np.roll(p, -1, axis=1)
            area += np.abs((p[..., 0] * q[..., 1] - q[..., 0] * p[..., 1]).sum(1)).sum() / 2
    return bake_filled(img.name, need * area, lambda: pixels(img), **how)


def emit_bake(objs, uv, size, build, samples=1, name='ck_emit'):
    """Bakes the colour socket `build(node_tree)` returns onto UV map `uv` of all objs; (size, size, 4) float32."""
    sc = bpy.context.scene
    sc.cycles.samples = samples
    img = _image(name, size)
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out, em = nt.nodes.new('ShaderNodeOutputMaterial'), nt.nodes.new('ShaderNodeEmission')
    nt.links.new(build(nt), em.inputs['Color'])
    nt.links.new(em.outputs[0], out.inputs['Surface'])
    tgt = nt.nodes.new('ShaderNodeTexImage')
    tgt.image = img
    nt.nodes.active = tgt
    before = {o.name: [s.material for s in o.material_slots] for o in objs}
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.data.uv_layers.active = o.data.uv_layers[uv]
        o.select_set(True)
        for s in o.material_slots:
            s.material = m
    bpy.context.view_layer.objects.active = objs[0]
    t0 = time.time()
    a = bake_image(img, objs, uv, type='EMIT')
    print(f'[finish] {name} {size} px in {time.time() - t0:.1f} s', flush=True)
    for o in objs:
        for s, old in zip(o.material_slots, before[o.name]):
            s.material = old
    bpy.data.images.remove(img)
    bpy.data.materials.remove(m)
    return a


def image_socket(path, uv, interpolation='Closest', data=True):
    """build() for emit_bake: a texture read through UV map `uv`; data: its numbers as they are, else colour (sRGB)."""
    def build(nt):
        img = bpy.data.images.load(path, check_existing=True)
        img.colorspace_settings.name = 'Non-Color' if data else 'sRGB'
        u, tx = nt.nodes.new('ShaderNodeUVMap'), nt.nodes.new('ShaderNodeTexImage')
        u.uv_map, tx.image, tx.interpolation = uv, img, interpolation
        nt.links.new(u.outputs['UV'], tx.inputs['Vector'])
        return tx.outputs['Color']
    return build


def _surface(nt, reach):
    """R: open side of convex edges, G: broad mottling, B: fine grain."""
    n, link = nt.nodes, nt.links
    ao = n.new('ShaderNodeAmbientOcclusion')
    ao.inside, ao.samples = True, 12
    ao.inputs['Distance'].default_value = reach
    at = n.new('ShaderNodeTexCoord')
    broad, fine = n.new('ShaderNodeTexNoise'), n.new('ShaderNodeTexNoise')
    for tx, scale, detail in ((broad, 34, 5), (fine, 620, 2)):
        tx.inputs['Scale'].default_value, tx.inputs['Detail'].default_value = scale, detail
        link.new(at.outputs['Object'], tx.inputs['Vector'])
    join = n.new('ShaderNodeCombineColor')
    link.new(ao.outputs['AO'], join.inputs[0])
    link.new(next(o for o in broad.outputs if o.name in ('Fac', 'Factor')), join.inputs[1])
    link.new(next(o for o in fine.outputs if o.name in ('Fac', 'Factor')), join.inputs[2])
    return join.outputs[0]


def passes(objs, uv, cache, props, size=4096, props_size=2048, reach=0.0032):
    """Writes ck_surface.npy and ck_props.npy next to the caller's ck_col.npy (colour) and ck_light.npy (light)."""
    os.makedirs(cache, exist_ok=True)
    np.save(os.path.join(cache, 'ck_surface.npy'), emit_bake(objs, uv, size, lambda nt: _surface(nt, reach), 6, 'ck_surface').astype(np.float16))
    np.save(os.path.join(cache, 'ck_props.npy'), emit_bake(objs, uv, props_size, props, 1, 'ck_props').astype(np.float16))


def interior_light(objs, uv, occluders=(), size=2048, samples=64):
    """Soft light of a sky dome in the cabin, darkened where parts touch; (size, size, 4) float32. Only objs and occluders cast
    shade: leave out the glass, the crew and the displays."""
    sc = bpy.context.scene
    world = bpy.data.worlds.new('ck_bake_sky')
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    out, sky, at, sep, ramp = (nt.nodes.new('ShaderNode' + k) for k in ('OutputWorld', 'Background', 'TexCoord', 'SeparateXYZ', 'MapRange'))
    for k, v in (('From Min', -0.3), ('From Max', 1.0), ('To Min', 0.15), ('To Max', 1.6)):
        ramp.inputs[k].default_value = v
    sky.inputs['Color'].default_value = (1, 1, 1, 1)
    nt.links.new(at.outputs['Generated'], sep.inputs[0])
    nt.links.new(sep.outputs['Z'], ramp.inputs['Value'])
    nt.links.new(ramp.outputs['Result'], sky.inputs['Strength'])
    nt.links.new(sky.outputs[0], out.inputs['Surface'])
    white = bpy.data.materials.new('ck_bake_white')
    white.use_nodes = True
    nt = white.node_tree
    p = nt.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value, p.inputs['Roughness'].default_value = (0.8, 0.8, 0.8, 1), 0.9
    tgt = nt.nodes.new('ShaderNodeTexImage')
    nt.nodes.active = tgt
    keep = set(objs) | set(occluders)
    hidden = [o for o in bpy.data.objects if o.type == 'MESH' and o not in keep and not o.hide_render]
    before = {o.name: [s.material for s in o.material_slots] for o in objs}
    old_world, sc.world = sc.world, world
    for o in hidden:
        o.hide_render = True
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.data.uv_layers.active = o.data.uv_layers[uv]
        o.select_set(True)
        for s in o.material_slots:
            s.material = white
    bpy.context.view_layer.objects.active = objs[0]
    t0 = time.time()
    tgt.image, sc.cycles.samples = _image('ck_light', size), samples
    light = bake_image(tgt.image, objs, uv, 0.6, type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'})
    # contact shade at the scale of switches and seams, apart from the broad light of the sky
    ao, em = nt.nodes.new('ShaderNodeAmbientOcclusion'), nt.nodes.new('ShaderNodeEmission')
    ao.inputs['Distance'].default_value, ao.samples = 0.115, 16
    nt.links.new(ao.outputs['AO'], em.inputs['Color'])
    nt.links.new(em.outputs[0], nt.nodes['Material Output'].inputs['Surface'])
    tgt.image, sc.cycles.samples = _image('ck_contact', size), 4
    light[..., :3] *= 0.45 + 0.55 * bake_image(tgt.image, objs, uv, 0.6, type='EMIT')[..., :1]
    print(f'[finish] cabin light {size} px in {time.time() - t0:.1f} s', flush=True)
    for o in hidden:
        o.hide_render = False
    sc.world = old_world
    for o in objs:
        for s, old in zip(o.material_slots, before[o.name]):
            s.material = old
    return light


def composite(cache, colour, orm, size=4096, orm_size=2048, **look):
    """numpy / PIL part in the project venv. look: see ck_finish_comp.LOOK."""
    r = subprocess.run([os.path.join(REPO, '.venv', 'bin', 'python'), os.path.join(HERE, 'ck_finish_comp.py'), cache, colour, orm,
                        str(size), str(orm_size), json.dumps(look)], capture_output=True, text=True)
    print(r.stdout[-2000:])
    if r.returncode:
        raise RuntimeError('cockpit finish failed\n' + r.stderr[-4000:])


def material(name, colour, orm, uv, phone=(0.82, 0.04)):
    """The one material of the baked cockpit. Phones do without the second map (tools/assets/lib/glb.mjs dropPhoneMaps)."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes['Principled BSDF']
    u = nt.nodes.new('ShaderNodeUVMap')
    u.uv_map = uv
    tx, data = nt.nodes.new('ShaderNodeTexImage'), nt.nodes.new('ShaderNodeTexImage')
    tx.image = bpy.data.images.load(colour, check_existing=False)
    data.image = bpy.data.images.load(orm, check_existing=False)
    data.image.colorspace_settings.name = 'Non-Color'
    split = nt.nodes.new('ShaderNodeSeparateColor')
    for t in (tx, data):
        nt.links.new(u.outputs['UV'], t.inputs['Vector'])
    nt.links.new(tx.outputs['Color'], p.inputs['Base Color'])
    nt.links.new(data.outputs['Color'], split.inputs[0])
    nt.links.new(split.outputs[1], p.inputs['Roughness'])
    nt.links.new(split.outputs[2], p.inputs['Metallic'])
    m.use_backface_culling = True                    # with a logarithmic depth buffer every layer is shaded, so the backs would cost as much as the fronts
    m['phone_rough'], m['phone_metal'] = phone
    m.diffuse_color = (0.1, 0.1, 0.1, 1)
    return m


QUANTIZATION = (13, 8, 12, 7)            # Draco bits: a cabin two metres long, one texel of a 4096 atlas


def export(root, path, phone_tris):
    """<name>.glb and _light/<name>.glb, the lighter geometry that tools/assets/textures.mjs gives the phone copy: without the loose
    pieces a phone cannot show (screws, pins) and with fewer triangles on the rest."""
    import util
    nodes = [root, *root.children_recursive]
    light = os.path.join(os.path.dirname(path), '_light', os.path.basename(path))
    os.makedirs(os.path.dirname(light), exist_ok=True)
    util.export_glb(path, objects=nodes, quantization=QUANTIZATION)
    finish_glb(path)
    big = [o for o in nodes if o.type == 'MESH' and len(o.data.polygons) > 60]
    count = lambda: sum(len(p.vertices) - 2 for o in big for p in o.data.polygons)
    full, before = {o.name: o.data for o in big}, count()
    for o in big:
        o.data = o.data.copy()
        if not o.data.materials[0].get('crew_kit'):
            _drop_specks(o.data)
    rest = count()
    for o in big:
        if o.name.startswith('crew_thigh'):          # the lines on the knee board would go
            continue
        d = o.modifiers.new('light', 'DECIMATE')
        d.ratio = min(1.0, phone_tris / rest)
        with bpy.context.temp_override(object=o, active_object=o, selected_objects=[o]):
            bpy.ops.object.modifier_apply(modifier=d.name)
    soften(big)
    print(f'[finish] phone copy: {before} -> {rest} -> {count()} triangles', flush=True)
    util.export_glb(light, objects=nodes, quantization=QUANTIZATION)
    finish_glb(light)
    for o in big:
        o.data = full[o.name]


def _drop_specks(me, size=0.013):
    bm = bmesh.new()
    bm.from_mesh(me)
    seen, gone = set(), []
    for v in bm.verts:
        if v in seen:
            continue
        seen.add(v)
        piece, todo = [v], [v]
        while todo:
            for e in todo.pop().link_edges:
                for w in e.verts:
                    if w not in seen:
                        seen.add(w)
                        piece.append(w)
                        todo.append(w)
        co = np.array([w.co for w in piece])
        if np.linalg.norm(np.ptp(co, axis=0)) < size:
            gone += piece
    bmesh.ops.delete(bm, geom=gone, context='VERTS')
    bm.to_mesh(me)
    bm.free()


def finish_glb(path, etc1s=('cockpit', 'cloth')):
    """What Blender's exporter cannot write: the phone copy's plain factors, and the codec of the grainy textures. Their noise
    fails the converter's PSNR gate without a visible difference, and UASTC would make the file four times larger."""
    b = open(path, 'rb').read()
    n = struct.unpack_from('<I', b, 12)[0]
    doc, rest = json.loads(b[20:20 + n]), b[20 + n:]
    for m in doc.get('materials', []):
        x = m.get('extras', {})
        if 'phone_rough' in x:
            m['extras'] = {'phone': {'roughnessFactor': x['phone_rough'], 'metallicFactor': x['phone_metal']}}
    for im in doc.get('images', []):
        if any(k in im.get('name', '') for k in etc1s):
            im.setdefault('extras', {})['colour'] = 'etc1s'
    s = json.dumps(doc, separators=(',', ':')).encode()
    s += b' ' * (-len(s) % 4)
    tmp = path + '.tmp'
    with open(tmp, 'wb') as f:
        f.write(struct.pack('<4sIII4s', b'glTF', 2, 20 + len(s) + len(rest), len(s), b'JSON') + s + rest)
    os.replace(tmp, path)
