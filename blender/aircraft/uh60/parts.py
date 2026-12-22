"""One texture atlas and one material, 'parts', for all the hardware that is not painted skin: rotor heads, landing gear,
wheels, antenna bases, sensors, exhaust interiors ...

The parts are modelled with flat colours. Here every object marked with the custom property 'parts' (the node it belongs
to) is unwrapped into one atlas; Cycles bakes its colour with grime in the corners, bare metal on worn edges and mottling,
its occlusion / roughness / metalness, and rounded edges as a normal map. Copies of one mesh (property 'share') use the
same place in the atlas. Then each group is joined into its node: one draw call per moving piece."""
import math
import os
import bpy
import bmesh
import numpy as np
import bake
import lib
import mats

# source material -> (bare-edge amount, colour of the bare edge, grime amount, mottling)
WEAR = {
    'paint': (0.35, '#6f6e66', 0.55, 0.16), 'gear_dark': (0.55, '#7b7972', 0.55, 0.22), 'rotor': (0.75, '#85827a', 0.75, 0.26),
    'rotor2': (0.55, '#77746d', 0.70, 0.26), 'damper': (0.5, '#85827a', 0.6, 0.2), 'steel': (0.25, '#a9a69d', 0.55, 0.20),
    'mast': (0.15, '#b5b2a9', 0.40, 0.14), 'piston': (0.0, '#c9c9c4', 0.25, 0.06), 'rubber': (0.25, '#33312d', 0.70, 0.22),
    'soot': (0.0, '#101010', 0.2, 0.3), 'blade_flat': (0.45, '#55564f', 0.4, 0.2),
}
DEFAULT = (0.3, '#77756d', 0.5, 0.14)


def group():
    objs = [o for o in bpy.data.objects if o.type == 'MESH' and o.get('parts')]
    first, copies = {}, []
    prim = []
    for o in sorted(objs, key=lambda o: o.name):
        s = o.get('share')
        if s is None:
            prim.append(o)
        elif s not in first:
            first[s] = o
            prim.append(o)
        else:
            copies.append((o, first[s]))
    return prim, copies


def math_node(nt, op, a, b=None, clamp=False):
    n = nt.nodes.new('ShaderNodeMath')
    n.operation, n.use_clamp = op, clamp
    for i, x in enumerate((a, b)):
        if x is None:
            continue
        if isinstance(x, (int, float)):
            n.inputs[i].default_value = x
        else:
            nt.links.new(x, n.inputs[i])
    return n.outputs[0]


def ramp(nt, x, lo, hi, a=0.0, b=1.0):
    n = nt.nodes.new('ShaderNodeMapRange')
    n.interpolation_type = 'SMOOTHSTEP'
    for i, v in ((1, lo), (2, hi), (3, a), (4, b)):
        n.inputs[i].default_value = v
    nt.links.new(x, n.inputs[0])
    return n.outputs[0]


def mix(nt, fac, a, b):
    n = nt.nodes.new('ShaderNodeMix')
    n.data_type = 'RGBA'
    for i, x in ((0, fac), (6, a), (7, b)):
        if isinstance(x, tuple):
            n.inputs[i].default_value = x
        else:
            nt.links.new(x, n.inputs[i])
    return n.outputs[2]


def noise(nt, scale, detail=5.0):
    g = nt.nodes.new('ShaderNodeNewGeometry')
    n = nt.nodes.new('ShaderNodeTexNoise')
    n.inputs['Scale'].default_value, n.inputs['Detail'].default_value = scale, detail
    nt.links.new(g.outputs['Position'], n.inputs['Vector'])
    return n.outputs['Fac']


def masks(nt):
    """Occlusion of the surroundings and convex, worn edges."""
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
    ao.samples, ao.inputs['Distance'].default_value = 12, 0.10
    bev = nt.nodes.new('ShaderNodeBevel')
    bev.samples, bev.inputs['Radius'].default_value = 8, 0.0035
    g = nt.nodes.new('ShaderNodeNewGeometry')
    d = nt.nodes.new('ShaderNodeVectorMath')
    d.operation = 'DOT_PRODUCT'
    nt.links.new(bev.outputs['Normal'], d.inputs[0])
    nt.links.new(g.outputs['Normal'], d.inputs[1])
    edge = ramp(nt, math_node(nt, 'SUBTRACT', 1.0, d.outputs['Value']), 0.010, 0.10)
    return ao.outputs['AO'], math_node(nt, 'MULTIPLY', edge, ramp(nt, ao.outputs['AO'], 0.45, 0.75))


def colour(mat, base):
    wear, bare, dirt, mottle = WEAR.get(mat.name, DEFAULT)

    def f(nt):
        ao, edge = masks(nt)
        n1, n2 = noise(nt, 9.0), noise(nt, 55.0, 4.0)
        c = mix(nt, math_node(nt, 'MULTIPLY', ramp(nt, n1, 0.32, 0.68), mottle * 2), base, tuple(x * 0.62 for x in base[:3]) + (1,))
        c = mix(nt, math_node(nt, 'MULTIPLY', ramp(nt, n2, 0.55, 0.75), mottle), c, tuple(min(1, x * 1.5 + 0.01) for x in base[:3]) + (1,))
        w = math_node(nt, 'MULTIPLY', edge, math_node(nt, 'MULTIPLY', ramp(nt, n2, 0.38, 0.62, 0.15, 1.0), wear))
        c = mix(nt, w, c, mats.srgb(bare))
        g = math_node(nt, 'MULTIPLY', ramp(nt, ao, 0.35, 0.95, 1.0, 0.0), dirt)
        c = mix(nt, g, c, mats.srgb('#1d1a16'))
        k = ramp(nt, ao, 0.05, 0.9, 0.52, 1.0)
        m = nt.nodes.new('ShaderNodeVectorMath')
        m.operation = 'SCALE'
        nt.links.new(c, m.inputs[0])
        nt.links.new(k, m.inputs['Scale'])
        return m.outputs[0]
    return f


def orm(mat, rough, metal):
    wear, _, dirt, _ = WEAR.get(mat.name, DEFAULT)

    def f(nt):
        ao, edge = masks(nt)
        n2 = noise(nt, 30.0, 4.0)
        r = math_node(nt, 'ADD', rough - 0.05, math_node(nt, 'MULTIPLY', n2, 0.12))
        r = math_node(nt, 'ADD', r, math_node(nt, 'MULTIPLY', ramp(nt, ao, 0.35, 0.95, 1.0, 0.0), 0.35 * dirt), clamp=True)
        r = math_node(nt, 'SUBTRACT', r, math_node(nt, 'MULTIPLY', edge, 0.18 * wear), clamp=True)
        m = math_node(nt, 'ADD', metal, math_node(nt, 'MULTIPLY', edge, 0.6 * wear), clamp=True)
        m = math_node(nt, 'MULTIPLY', m, ramp(nt, ao, 0.35, 0.9, 1.0 - 0.6 * dirt, 1.0))
        c = nt.nodes.new('ShaderNodeCombineColor')
        for i, x in enumerate((ramp(nt, ao, 0.0, 1.0, 0.15, 1.0), r, m)):
            nt.links.new(x, c.inputs[i])
        return c.outputs[0]
    return f


def unwrap(prim):
    for o in prim:
        if not o.data.uv_layers:
            o.data.uv_layers.new(name='UVMap')
    bake.select_only(prim)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(50), island_margin=0.001, area_weight=0.3, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True, margin=0.0012, shape_method='AABB')
    bpy.ops.object.mode_set(mode='OBJECT')


def flatten(img, tilt=0.03):
    """Bake noise on the flat faces of a normal map (under about 2 degrees) set to exactly flat: it compresses to nothing."""
    a = np.empty(len(img.pixels), np.float32)
    img.pixels.foreach_get(a)
    p = a.reshape(-1, 4)
    p[np.hypot(p[:, 0] - 0.5, p[:, 1] - 0.5) < tilt / 2, :3] = (0.5, 0.5, 1.0)
    img.pixels.foreach_set(a)
    img.update()


def run(M, tex, size=2048, hide=()):
    """Bake the atlas (images parts_base.jpg, parts_orm.jpg, parts_nrm.png in tex), then join every group into its node."""
    prim, copies = group()
    unwrap(prim)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'METAL'
    prefs.get_devices()
    for d in prefs.devices:
        d.use = True
    sc.cycles.device = 'GPU'
    sc.render.bake.margin_type = 'EXTEND'
    hidden = [o for o in hide if not o.hide_render]
    for o in hidden:
        o.hide_render = True
    used = sorted({s.material for o in prim for s in o.material_slots if s.material}, key=lambda m: m.name)
    bake.select_only(prim)
    for name, kind, px, samples in (('base', 'EMIT', size, 24), ('orm', 'EMIT', size, 16), ('nrm', 'NORMAL', size, 24)):
        img = bpy.data.images.new('_parts_' + name, px, px, alpha=False, float_buffer=False)
        if name != 'base':
            img.colorspace_settings.name = 'Non-Color'
        img.generated_color = (0.5, 0.5, 1, 1) if name == 'nrm' else (0, 0, 0, 1)
        undo = []
        for m in used:
            b = m.node_tree.nodes['Principled BSDF']
            if kind == 'EMIT':
                src = (colour(m, tuple(b.inputs['Base Color'].default_value)) if name == 'base'
                       else orm(m, b.inputs['Roughness'].default_value, b.inputs['Metallic'].default_value))
                n0 = set(m.node_tree.nodes)
                st = bake._emit_setup(m, img, src)
                undo.append((m, n0, st))
            else:
                n0 = set(m.node_tree.nodes)
                bev = m.node_tree.nodes.new('ShaderNodeBevel')
                bev.samples, bev.inputs['Radius'].default_value = 8, 0.0025
                m.node_tree.links.new(bev.outputs['Normal'], b.inputs['Normal'])
                t = m.node_tree.nodes.new('ShaderNodeTexImage')
                t.image = img
                m.node_tree.nodes.active = t
                undo.append((m, n0, None))
        sc.cycles.samples = samples
        bpy.ops.object.bake(type=kind, margin=8, use_clear=True)
        for m, n0, st in undo:
            if st:
                bake._emit_restore(m, st)
            for n in [n for n in m.node_tree.nodes if n not in n0]:
                m.node_tree.nodes.remove(n)
        if name == 'orm':                        # rounded edges at half, roughness at a quarter of the colours' size: soft content
            img.scale(px // 4, px // 4)
        if name == 'nrm':
            img.scale(px // 2, px // 2)
            flatten(img)
        ext, img.file_format = ('png', 'PNG') if name == 'nrm' else ('jpg', 'JPEG')
        img.filepath_raw = os.path.join(tex, f'parts_{name}.{ext}')
        sc.render.image_settings.quality = 92
        img.save()
        bpy.data.images.remove(img)
    for o in hidden:
        o.hide_render = False
    mat = mats.principled('parts', '#444444', rough=0.6)
    M['parts'] = mats.textured_material(mat, os.path.join(tex, 'parts_base.jpg'), os.path.join(tex, 'parts_orm.jpg'), os.path.join(tex, 'parts_nrm.png'), use_ao=False)
    for o, src in copies:
        assert len(o.data.loops) == len(src.data.loops), (o.name, src.name)
        if not o.data.uv_layers:
            o.data.uv_layers.new(name='UVMap')
        uv = np.empty(len(o.data.loops) * 2, np.float32)
        src.data.uv_layers.active.data.foreach_get('uv', uv)
        o.data.uv_layers.active.data.foreach_set('uv', uv)
    targets = {}
    for o in prim + [c for c, _ in copies]:
        o.data.materials.clear()
        o.data.materials.append(mat)
        for p in o.data.polygons:
            p.material_index = 0
        targets.setdefault(o['parts'], []).append(o)
    n = 0
    for name, objs in targets.items():
        base = bpy.data.objects[name]
        rest = [o for o in objs if o is not base]
        if rest:
            lib.join([base] + rest, name)
        n += 1
    print(f'[uh60] parts atlas: {len(prim)} pieces, {len(copies)} copies, {len(used)} colours -> {n} nodes', flush=True)
