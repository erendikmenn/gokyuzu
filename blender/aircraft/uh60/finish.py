"""Finish of the detailed cockpit: the parts of interior.py become a few plain materials with the light in their vertex colours.

For every accumulator group (custom property 'atlas'), by material key:
  1. chamfer the edges of the solid parts; the chamfers take a lighter, rubbed colour
  2. cut long edges, so that the light has somewhere to sit
  3. bake the sky light that reaches every corner (Cycles, windows open, everything grey) in one go, crew included
  4. colour = part colour x rubbed edges x light, repeating textures by box projection, the finish (roughness, metal) as a
     texel of a 16 px palette in the second UV set
Three materials come out: ck_coat (paint, plastic, rubber, metal), ck_weave (cloth), ck_labels (the printed plates). There
are no baked atlases: what is sharp here is geometry or repeats (the KAAN's cockpit is made the same way, tools/assets/kaan)."""
import json
import math
import os
import subprocess
import bpy
import bmesh
import numpy as np
from mathutils import Vector
import lib
import mats

HERE = os.path.dirname(os.path.abspath(__file__))
# finish: roughness, metal, share of the surroundings it sees. A cockpit is a dark box: without the last one the warm ground and the sky
# mirrored in the smallest reflection of black rubber would make it brown.
PALETTE = {'matte': (0.88, 0, 0.50), 'paint': (0.62, 0, 0.66), 'satin': (0.44, 0, 0.72), 'gloss': (0.20, 0, 0.85), 'rubber': (0.80, 0, 0.22), 'leather': (0.40, 0, 0.62),
           'steel': (0.34, 0.80, 0.95), 'worn': (0.52, 0.55, 0.85), 'chrome': (0.16, 0.95, 1), 'lens': (0.10, 0, 1)}
TILE = {'ck_coat': 0.60, 'ck_weave': 0.13}          # metres per repeat
SCALE = 0.5                                          # colours are stored doubled: dark paint keeps its steps
# key: colour (sRGB), finish, material, chamfer (m), brightness of the chamfer, longest edge (m)
C, W, L = 'ck_coat', 'ck_weave', 'ck_labels'
LOOK = {
    'int_structure': ('#3e4548', 'paint', C, 0.0022, 2.3, 0.11), 'int_trim': ('#343a3d', 'paint', C, 0.0018, 2.6, 0.11), 'int_part': ('#3b4144', 'satin', C, 0, 1, 0.08),
    'int_rail': ('#4d5558', 'paint', C, 0.0016, 1.9, 0.11), 'int_edge': ('#838b8f', 'worn', C, 0, 1, 0.10),
    'int_panelpaint': ('#2c3033', 'paint', C, 0.0010, 2.2, 0.11), 'int_bezelbody': ('#3a4043', 'satin', C, 0.0014, 2.2, 0.11),
    'int_seal': ('#0b0c0d', 'rubber', C, 0, 1, 0.10), 'int_rubber': ('#1e2022', 'rubber', C, 0, 1, 0.10),
    'int_black': ('#24272a', 'satin', C, 0, 1, 0.08), 'int_knob': ('#1c1e20', 'satin', C, 0, 1, 0.1),
    'int_stick': ('#121315', 'satin', C, 0, 1, 0.08), 'int_grip': ('#1f2224', 'matte', C, 0, 1, 0.08),
    'int_switch': ('#c4c7c8', 'steel', C, 0, 1, 0.1), 'int_metal': ('#83898c', 'steel', C, 0, 1, 0.1), 'int_bolt': ('#868d90', 'satin', C, 0, 1, 0.1),
    'int_socket': ('#15181a', 'matte', C, 0, 1, 0.1), 'int_track': ('#b6babc', 'chrome', C, 0, 1, 0.08), 'int_tube': ('#9ca0a2', 'steel', C, 0, 1, 0.12),
    'int_button': ('#3b4044', 'satin', C, 0, 1, 0.1), 'int_lens': ('#141512', 'lens', C, 0, 1, 0.1), 'int_cb': ('#17181a', 'satin', C, 0, 1, 0.1),
    'int_red': ('#8f2018', 'satin', C, 0, 1, 0.1), 'int_yellow': ('#b8921e', 'paint', C, 0, 1, 0.1), 'int_fuelknob': ('#17181a', 'gloss', C, 0, 1, 0.1),
    'int_stitch': ('#77745f', 'matte', C, 0, 1, 0.1), 'int_helmet': ('#474b38', 'satin', C, 0, 1, 0.06), 'int_mask': ('#202320', 'matte', C, 0, 1, 0.06), 'int_gaiter': ('#35382c', 'matte', W, 0, 1, 0.08),
    'int_palmrest': ('#1b1d1f', 'matte', C, 0, 1, 0.05), 'int_pedal': ('#4a5154', 'worn', C, 0.0014, 2.0, 0.08),
    'int_seatshell': ('#2f3335', 'matte', C, 0.0022, 2.2, 0.08), 'int_frame': ('#474d50', 'paint', C, 0, 1, 0.12),
    'int_framepaint': ('#454a44', 'paint', C, 0, 1, 0.16), 'int_hatch': ('#3a3d3f', 'paint', C, 0, 1, 0.16), 'int_lampbody': ('#2e3032', 'satin', C, 0, 1, 0.1),
    'int_lamp': ('#d9d2c0', 'lens', C, 0, 1, 0.1), 'int_visor': ('#18231d', 'gloss', C, 0, 1, 0.08), 'int_hole': ('#050606', 'matte', C, 0, 1, 0.1),
    'int_doorpanel': ('#3a4143', 'paint', C, 0, 1, 0.07), 'int_paper': ('#a5a08d', 'matte', C, 0, 1, 0.1), 'int_floor_cp': ('#2a2d2f', 'matte', C, 0, 1, 0.09),
    'int_ovh': ('#4b5459', 'paint', C, 0.0022, 1.8, 0.11), 'int_headliner': ('#3d4447', 'matte', W, 0, 1, 0.07),
    'int_floor': ('#4a4d4e', 'paint', C, 0, 1, 0.16), 'int_hose': ('#2a2d2f', 'rubber', C, 0, 1, 0.1), 'int_brass': ('#8c7a4c', 'worn', C, 0, 1, 0.1),
    'int_cushion': ('#3a3e40', 'matte', W, 0, 1, 0.10), 'int_strap': ('#3f4238', 'matte', W, 0, 1, 0.08), 'int_glarepad': ('#2b2f31', 'matte', C, 0, 1, 0.05),
    'int_canvas': ('#8a8f78', 'matte', W, 0, 1, 0.14), 'int_kit': ('#5a5d45', 'matte', W, 0, 1, 0.08), 'int_quiltpad': ('#6b695a', 'matte', W, 0, 1, 0.12),
    'int_liner': ('#2b2e2f', 'matte', W, 0, 1, 0.07), 'int_labels': ('#e4e4e4', 'paint', L, 0, 1, 0.07),
}


# the big bodies: they keep the sun off the floor, the pedals and the crew's legs. Mesh 'int_cockpit', the only one that casts shadows;
# screws, seals and hoses would only cost triangles there
SOLID = {'int_structure', 'int_ovh', 'int_panelpaint', 'int_glarepad', 'int_seatshell', 'int_floor_cp', 'int_bezelbody', 'int_doorpanel'}

SMALL = {'int_stitch', 'int_bolt', 'int_socket', 'int_button', 'int_knob', 'int_switch', 'int_metal', 'int_cb', 'int_tube', 'int_hose', 'int_rubber', 'int_seal', 'int_black',
         'int_grip', 'int_stick', 'int_red', 'int_yellow', 'int_track', 'int_edge', 'int_lens', 'int_fuelknob', 'int_brass', 'int_rail', 'int_part', 'int_palmrest', 'int_frame'}


def log(*a):
    print('[uh60 finish]', *a, flush=True)


def linear(c):
    return np.array(mats.srgb(c)[:3], float)


def chamfer(ob, width):
    """One flat chamfer on every hard edge; its faces go to material slot 1."""
    ob.data.materials.append(ob.data.materials[0])
    lib.add_modifier_apply(ob, 'BEVEL', width=width, segments=1, limit_method='ANGLE', angle_limit=math.radians(42), material=1,
                           use_clamp_overlap=True, miter_outer='MITER_SHARP')
    lib.mark_sharp(ob, 30)


def cut_long(ob, most):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    for _ in range(7):
        long = [e for e in bm.edges if e.calc_length() > most]
        if not long:
            break
        bmesh.ops.subdivide_edges(bm, edges=long, cuts=1, use_grid_fill=True)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.to_mesh(ob.data)
    bm.free()


def light_of(objs, hide, samples):
    """Sky light at every face corner of the objects (list of arrays, in their order)."""
    sc = bpy.context.scene
    bpy.context.view_layer.update()
    P, F, N, Q, sizes, base = [], [], [], [], [], 0
    for o in objs:
        me, mw = o.data, np.array(o.matrix_world)
        co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co)
        co = co.reshape(-1, 3) @ mw[:3, :3].T + mw[:3, 3]
        vi = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', vi)
        nn = np.empty(len(me.loops) * 3, np.float32); me.corner_normals.foreach_get('vector', nn)
        nn = nn.reshape(-1, 3) @ np.linalg.inv(mw[:3, :3]); nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-9)
        assert len(vi) == 3 * len(me.polygons), o.name + ': triangles only'
        # a corner pulled a little into its own face and off the surface: not inside whatever stands on its edge
        tri = co[vi].reshape(-1, 3, 3)
        tri = tri + (tri.mean(1, keepdims=True) - tri) * 0.06 + nn.reshape(-1, 3, 3) * 0.0012
        P.append(tri.reshape(-1, 3)); N.append(nn); Q.append(co[vi]); F.append(np.arange(len(vi)).reshape(-1, 3) + base)
        sizes.append(len(vi)); base += len(vi)
    P, F, N, Q = np.concatenate(P), np.concatenate(F), np.concatenate(N), np.concatenate(Q)
    me = bpy.data.meshes.new('_light')
    me.vertices.add(len(P)); me.vertices.foreach_set('co', P.ravel())
    me.loops.add(len(P)); me.loops.foreach_set('vertex_index', F.ravel().astype(np.int32))
    me.polygons.add(len(F)); me.polygons.foreach_set('loop_start', np.arange(0, len(P), 3, dtype=np.int32))
    me.update(calc_edges=True)
    me.polygons.foreach_set('use_smooth', np.ones(len(F), bool))
    me.normals_split_custom_set_from_vertices([tuple(n) for n in N])
    ob = bpy.data.objects.new('_light', me)
    sc.collection.objects.link(ob)
    clay = mats.principled('_clay', '#8f8f8f', rough=1.0)
    clay.use_backface_culling = False
    me.materials.append(clay)
    lay = me.color_attributes.new('Light', 'FLOAT_COLOR', 'CORNER')
    me.color_attributes.active_color = lay
    sc.render.engine = 'CYCLES'
    pr = bpy.context.preferences.addons['cycles'].preferences
    pr.compute_device_type = 'METAL'; pr.get_devices()
    for d in pr.devices:
        d.use = True
    sc.cycles.device, sc.cycles.samples, sc.cycles.diffuse_bounces, sc.cycles.max_bounces = 'GPU', samples, 3, 4
    old, w = sc.world, bpy.data.worlds.new('_sky')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
    sc.world = w
    off = [o for o in list(hide) + list(objs) if not o.hide_render]
    for o in off:
        o.hide_render = True
    for o in bpy.context.view_layer.objects:
        o.select_set(o is ob)
    bpy.context.view_layer.objects.active = ob
    sc.render.bake.use_pass_direct = sc.render.bake.use_pass_indirect = True
    sc.render.bake.use_pass_color = False
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, target='VERTEX_COLORS')
    a = np.empty(len(P) * 4, np.float32); me.color_attributes['Light'].data.foreach_get('color', a)
    a = a.reshape(-1, 4)[:, :3].mean(1)
    for o in off:
        o.hide_render = False
    sc.world = old
    bpy.data.objects.remove(ob, do_unlink=True)
    # corners of one place that look the same way share one value: less grain, fewer split vertices
    out, k = [], 0
    for n in sizes:
        p, q, v = Q[k:k + n], N[k:k + n], a[k:k + n]
        key = np.concatenate([np.round(p / 0.003), np.round(q * 3)], 1).astype(np.int32)
        _, inv = np.unique(key, axis=0, return_inverse=True)
        inv = inv.ravel()
        out.append((np.bincount(inv, v) / np.bincount(inv))[inv])
        k += n
    return out


def shade(light):
    """From the baked light (1 = open sky) to a factor on the colour: soft shadows, no black holes."""
    q = np.clip(light, 0, 1.2)
    return 0.38 + 0.74 * q / (q + 0.050)


def project(ob, tile, layer, small=False):
    """Box projection; small parts from one slanted direction instead: no seams, so no doubled vertices."""
    me = ob.data
    n = len(me.loops)
    vi = np.empty(n, np.int32); me.loops.foreach_get('vertex_index', vi)
    co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co)
    p = co.reshape(-1, 3)[vi]
    if small:
        layer.data.foreach_set('uv', (np.stack([p[:, 0] + 0.6 * p[:, 2], p[:, 1] + 0.7 * p[:, 2]], 1) / tile).astype(np.float32).ravel())
        return
    pn = np.empty(len(me.polygons) * 3, np.float32); me.polygons.foreach_get('normal', pn)
    ax = np.repeat(np.abs(pn.reshape(-1, 3)).argmax(1), 3)
    uv = np.where((ax == 0)[:, None], p[:, [1, 2]], np.where((ax == 1)[:, None], p[:, [0, 2]], p[:, [0, 1]])) / tile
    layer.data.foreach_set('uv', uv.astype(np.float32).ravel())


def material(name, tex, colour=True):
    """glTF: base colour texture x vertex colour x SCALE, finish from the palette through the second UV set."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = True
    m['gain'] = 1.0 if name == L else SCALE                      # (read by ibake.bake_lite)
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Specular IOR Level'].default_value = 0.5

    def image(path, layer, data=False):
        uv = nt.nodes.new('ShaderNodeUVMap'); uv.uv_map = layer
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = mats.load_image(path, data)
        nt.links.new(uv.outputs['UV'], t.inputs['Vector'])
        return t
    t = image(tex[name], 'UVMap')
    col = nt.nodes.new('ShaderNodeVertexColor'); col.layer_name = 'Color'
    mix = nt.nodes.new('ShaderNodeMix'); mix.data_type, mix.blend_type = 'RGBA', 'MULTIPLY'
    mix.inputs['Factor'].default_value = 1.0
    rgba = [s for s in mix.inputs if s.type == 'RGBA']
    nt.links.new(t.outputs['Color'], rgba[0]); nt.links.new(col.outputs['Color'], rgba[1])
    nt.links.new(next(s for s in mix.outputs if s.type == 'RGBA'), b.inputs['Base Color'])
    p = image(tex['ck_pal'], 'Finish', True)
    p.interpolation = 'Closest'
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(p.outputs['Color'], sep.inputs['Color'])
    nt.links.new(sep.outputs['Green'], b.inputs['Roughness']); nt.links.new(sep.outputs['Blue'], b.inputs['Metallic'])
    return m


def prepare(objs, parent, texdir, venv):
    """objs: the parts of interior.build_interior (tagged 'atlas', moving ones also 'ctl', still with their source materials).
    Returns {name: object}: 'int_cockpit' (the SOLID bodies: what throws shadows), 'int_fit' (the other paint),
    'int_cloth', 'int_labels' and one object per moving control number. Colours still without light: see lighten()."""
    os.makedirs(texdir, exist_ok=True)
    r = subprocess.run([venv, os.path.join(HERE, 'cktex.py'), texdir, json.dumps(list(PALETTE.values()))], capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError('cktex failed: ' + r.stderr[-1500:])
    tex = {k: os.path.join(texdir, k + '.png') for k in ('ck_coat', 'ck_weave', 'ck_pal')}
    lbl = next(n.image for n in bpy.data.materials['int_labels'].node_tree.nodes if n.type == 'TEX_IMAGE' and n.image)
    tex['ck_labels'] = bpy.path.abspath(lbl.filepath)
    M = {k: material(k, tex) for k in (C, W, L)}
    rng = np.random.default_rng(5)
    finishes = list(PALETTE)
    piles, tris = {}, {}
    for o in objs:
        if o.type != 'MESH' or not len(o.data.polygons):
            continue
        key, ctl = o.data.materials[0].name, o.get('ctl', 0)
        if key not in LOOK:
            raise RuntimeError('no look for ' + key)
        colour, fin, mat, width, rub, most = LOOK[key]
        if ctl and mat == W:                                     # a control is one material, so that all of them are one draw
            mat = C
        if o['atlas'] == 'int_cabin' and len(o.data.polygons) > 300:      # behind the crew: coarser
            lib.add_modifier_apply(o, 'DECIMATE', ratio=0.36)
            lib.mark_sharp(o, 38)
        if width:
            chamfer(o, width)
        cut_long(o, most * (3.6 if o['atlas'] == 'int_cabin' else 2.0))
        me = o.data
        n = len(me.loops)
        mi = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('material_index', mi)
        edge = np.repeat(mi == 1, 3)
        c = np.tile(linear(colour), (n, 1))
        if edge.any():                                           # rubbed chamfers: patchy, by place
            vi = np.empty(n, np.int32); me.loops.foreach_get('vertex_index', vi)
            wear = 1 + (rub - 1) * np.clip(rng.normal(0.75, 0.38, len(me.vertices)), 0, 1.5)[vi]
            c[edge] = c[edge] * wear[edge, None]
        if mat != L:
            c = np.clip(c / SCALE, 0, 1)
        lay = me.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER')
        lay.data.foreach_set('color', np.concatenate([c, np.ones((n, 1))], 1).astype(np.float32).ravel())
        if 'UVMap' not in me.uv_layers:
            me.uv_layers.new(name='UVMap')
        if mat != L:
            project(o, TILE[mat], me.uv_layers['UVMap'], key in SMALL)
        me.uv_layers.new(name='Finish').data.foreach_set('uv', np.tile(np.array([(finishes.index(fin) + 0.5) / 16, 0.5], np.float32), n))
        me.materials.clear(); me.materials.append(M[mat])
        me.polygons.foreach_set('material_index', np.zeros(len(me.polygons), np.int32))
        name = ctl or {W: 'int_cloth', L: 'int_labels'}.get(mat) or ('int_cockpit' if key in SOLID else 'int_fit')
        piles.setdefault(name, []).append(o)
        tris[key] = tris.get(key, 0) + len(me.polygons)
    log('triangles', sorted(tris.items(), key=lambda t: -t[1])[:30], 'sum', sum(tris.values()))
    out = {}
    for name, pile in piles.items():
        ob = lib.join(pile, str(name))
        ob.name = ob.data.name = str(name)
        for a in [a.name for a in ob.data.attributes if a.name == 'ctl']:
            ob.data.attributes.remove(ob.data.attributes[a])
        ob.data.validate(clean_customdata=False)
        ob.data.color_attributes.active_color = ob.data.color_attributes['Color']
        ob.parent = parent
        out[name] = ob
    return out


GLOVE, FLIGHTSUIT = '#4a4f3a', '#5b6146'


def plain(crew):
    """Crew, before the light: one colour for the cloth (its blotches are in ck_cloth.png), marked in the alpha channel."""
    for o in crew:
        if o.data.users > 1:
            o.data = o.data.copy()
        ref = o.data.color_attributes['Color']
        a = np.empty(len(ref.data) * 4, np.float32); ref.data.foreach_get('color', a)
        a = a.reshape(-1, 4)
        cloth = (a[:, 3] > 0.9) & (a[:, :3].mean(1) > 0.030) & (a[:, 0] < a[:, 1] * 1.62) & (a[:, 2] < a[:, :3].max(1) * 0.88)      # (aircrew._body marks helmet, belts and skin)
        if o.name.startswith('boot_'):
            cloth[:] = False
            a[:, :3] *= 0.62
        if o.name.startswith('hand_'):                           # a plain glove; the kit's leather zones only a shade darker
            zone = a[:, :3].mean(1) / np.percentile(a[:, :3].mean(1), 85)
            a[:, :3] = linear(GLOVE) * (0.62 + 0.38 * np.clip(zone, 0, 1.1))[:, None] * 1.02
            cloth[:] = False
        a[cloth, :3] = linear(FLIGHTSUIT)
        a[:, 3] = np.where(cloth, 1, 0.5)
        ref.data.foreach_set('color', a.ravel())


def dress(crew, texdir, dim=0.42):
    """Crew: worn flight suits with creases and faded blotches from ck_cloth, everything a little darker. One material, 'crew', as the runtime expects (cockpit-parts.js)."""
    m = bpy.data.materials.new('crew')
    m['crew_kit'] = 1
    m.use_nodes, m.use_backface_culling = True, True
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Roughness'].default_value, b.inputs['Metallic'].default_value = 0.86, 0
    uv = nt.nodes.new('ShaderNodeUVMap'); uv.uv_map = 'UVMap'
    col = nt.nodes.new('ShaderNodeVertexColor'); col.layer_name = 'Color'
    img = []
    for f, data in (('ck_cloth.png', False), ('ck_cloth_n.png', True)):
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = mats.load_image(os.path.join(texdir, f), data)
        nt.links.new(uv.outputs['UV'], t.inputs['Vector'])
        img.append(t)
    mix = nt.nodes.new('ShaderNodeMix'); mix.data_type, mix.blend_type = 'RGBA', 'MULTIPLY'
    mix.inputs['Factor'].default_value = 1.0
    rgba = [s for s in mix.inputs if s.type == 'RGBA']
    nt.links.new(img[0].outputs['Color'], rgba[0]); nt.links.new(col.outputs['Color'], rgba[1])
    nt.links.new(next(s for s in mix.outputs if s.type == 'RGBA'), b.inputs['Base Color'])
    nm = nt.nodes.new('ShaderNodeNormalMap'); nm.uv_map = 'UVMap'
    nt.links.new(img[1].outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    for o in crew:
        me = o.data
        ref = me.color_attributes['Color']
        a = np.empty(len(ref.data) * 4, np.float32); ref.data.foreach_get('color', a)
        a = a.reshape(-1, 4)
        cloth = a[:, 3] > 0.75
        a[:, 3] = 1
        a[:, :3] *= np.where(cloth, dim * 1.45, dim)[:, None]
        ref.data.foreach_set('color', a.ravel())
        vi = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', vi)
        at = cloth[vi] if ref.domain == 'POINT' else cloth
        while me.uv_layers:
            me.uv_layers.remove(me.uv_layers[0])
        lay = me.uv_layers.new(name='UVMap')
        project(o, 0.42, lay)
        q = np.empty(len(me.loops) * 2, np.float32); lay.data.foreach_get('uv', q)
        q = q.reshape(-1, 2)
        flat = ~np.repeat(at.reshape(-1, 3).all(1), 3)
        q[flat] = (8 / 512, 1 - 8 / 512)
        lay.data.foreach_set('uv', q.ravel())
        me.materials.clear(); me.materials.append(m)


def lighten(objs, crew, hide=(), samples=256):
    """Bake the sky light once for everything (the crew's hands and legs shade the controls and the other way round) and
    multiply it into the colours."""
    for o in list(objs) + list(crew):
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
        bm.to_mesh(o.data)
        bm.free()
    lights = light_of(list(objs) + list(crew), hide, samples)
    log('light: percentiles', np.round(np.percentile(np.concatenate(lights[:len(objs)]), [2, 10, 25, 50, 75, 90, 98]), 3))
    for k, (o, li) in enumerate(zip(list(objs) + list(crew), lights)):
        me, f = o.data, shade(li)
        if o.name.startswith('hand_'):                           # (few vertices for so many folds: the full contrast would be blotches)
            f = 0.45 * f.mean() + 0.55 * f
        ref = me.color_attributes['Color']
        if ref.domain == 'POINT':
            vi = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', vi)
            f = np.bincount(vi, f, len(me.vertices)) / np.maximum(np.bincount(vi, minlength=len(me.vertices)), 1)
        a = np.empty(len(ref.data) * 4, np.float32); ref.data.foreach_get('color', a)
        a = a.reshape(-1, 4)
        a[:, :3] = np.round(np.clip(a[:, :3] * f[:, None], 0, 1) * 255) / 255          # (as exact as the file needs: equal corners stay one vertex)
        ref.data.foreach_set('color', a.ravel())


def factors(path):
    """SCALE as the base colour factor of the exported materials and the palette as their occlusion too (the node graph has no
    place the exporter reads them from)."""
    import struct
    b = open(path, 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]
    g = json.loads(b[20:20 + n])
    for m in g['materials']:
        if m['name'] in (C, W):
            m['pbrMetallicRoughness']['baseColorFactor'] = [SCALE, SCALE, SCALE, 1]
        if m['name'] in (C, W, L):                               # the palette's first channel
            m['occlusionTexture'] = dict(m['pbrMetallicRoughness']['metallicRoughnessTexture'])
    j = json.dumps(g, separators=(',', ':'), ensure_ascii=False).encode()
    j += b' ' * (-len(j) % 4)
    rest = b[20 + n:]
    with open(path + '.tmp', 'wb') as f:
        f.write(b[:8] + struct.pack('<III', 20 + len(j) + len(rest), len(j), 0x4E4F534A) + j + rest)
    os.replace(path + '.tmp', path)


def simplify(o, ratio, sharp=52):
    """Close the seams of a shaded crew part, drop faces, and give it smooth normals again."""
    me = o.data
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0003)
    bm.to_mesh(me)
    bm.free()
    if me.has_custom_normals:
        a = me.attributes.get('custom_normal')
        if a:
            me.attributes.remove(a)
    lib.add_modifier_apply(o, 'DECIMATE', ratio=ratio)
    lib.mark_sharp(o, sharp)
