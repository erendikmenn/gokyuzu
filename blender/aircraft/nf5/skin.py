"""NF-5A exterior skin: one UV atlas over every painted part, Cycles bakes of world position / world normal / surface
class / AO into assets/aircraft/nf5/_bake/*.npy (gitignored), then textures.py (project venv) paints the atlas in world
coordinates. skin_material() is the final glTF material (base colour + ORM + normal, UV map 'atlas').

A second bake holds what each face belongs to (bpyutil.PARTS: body, nacelle, wing, tank, ...), so the painter knows the
part instead of guessing it from the position.

Surface classes (baked as a grey level, read back by textures.py):
  0.10 paint (skin, canopy frame), 0.13 intake duct, 0.16 painted chute housing, 0.30 dark interior, 0.50 hot metal,
  0.70 bright metal, 0.83 wheel-well finish
"""
import os
import math
import time
import numpy as np
import bpy

import geom as G
import bpyutil as U

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
CACHE = os.path.join(REPO, 'assets', 'aircraft', 'nf5', '_bake')
TEX = os.path.join(REPO, 'assets', 'aircraft', 'nf5', 'tex')

CLASS = {'skin': 0.1, 'canopy_frame': 0.1, 'duct': 0.13, 'chute_housing': 0.16, 'skin_dark': 0.3, 'nozzle_in': 0.3, 'nozzle': 0.5, 'chrome': 0.7, 'bay_finish': 0.83}
ATLAS_MATS = set(CLASS)
# world position packing: blender X (span) -4.5..4.5, Y (length) CG_S-15..CG_S+0.5, Z -1.5..3.5
POS_OFF = (4.5, 15.0 - G.CG_S, 1.5)
POS_SCALE = (9.0, 15.5, 5.0)
BAKE_SIZE = 4096
ATLAS_RECIPE = b'smart50-parts-weighted-2'


# texel density by part: lettering, emblems and the parts seen from close by get more
WEIGHT = {U.PARTS[k]: w for k, w in {'body': 1.5, 'nacelle': 1.4, 'fin': 1.3, 'chute': 1.2, 'frame': .9, 'fitting': .9}.items()}


def atlas_objects():
    out = []
    for ob in bpy.data.objects:
        if ob.type != 'MESH':
            continue
        n = ob.name
        if n in ('airframe', 'canopy', 'windscreen_frame') or n.startswith(('ctl_', 'gear_door_')):
            out.append(ob)
    return out


def unwrap(objs, margin=0.0016):
    """Smart-project all atlas faces into one UV map 'atlas' (faces of non-atlas materials, e.g. nav lenses, are
    unwrapped too but never sampled)."""
    if bpy.context.object and bpy.context.object.mode != 'OBJECT':
        bpy.ops.object.mode_set(mode='OBJECT')
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
        while len(o.data.uv_layers):
            o.data.uv_layers.remove(o.data.uv_layers[0])
        o.data.uv_layers.new(name='atlas')
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(50), island_margin=margin, area_weight=0.0,
                             correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    # Split the projection along panel rows, then pack all islands together. Scaling
    # a continuous group of faces by one factor preserves its internal UV seams.
    for ob in objs:
        me = ob.data
        uv = me.uv_layers['atlas'].data
        coords = np.empty(len(uv) * 2, np.float32)
        uv.foreach_get('uv', coords)
        coords = coords.reshape(-1, 2)
        part = np.empty(len(me.polygons), np.float32)
        me.attributes['part'].data.foreach_get('value', part)
        for face in me.polygons:
            material = me.materials[face.material_index].name
            if material in ('skin_dark', 'nozzle_in', 'bay_finish', 'duct', 'chrome') or material not in ATLAS_MATS:
                weight = .6
            else:
                weight = WEIGHT.get(int(part[face.index]), 1.0)
            coords[face.loop_start:face.loop_start + face.loop_total] *= weight
        uv.foreach_set('uv', coords.ravel())
        me.update()
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.uv.pack_islands(margin=margin, rotate=True, scale=True)
    bpy.ops.object.mode_set(mode='OBJECT')


def _emit_mat(name, build):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    em = nt.nodes.new('ShaderNodeEmission')
    nt.links.new(em.outputs[0], out.inputs['Surface'])
    build(nt, em)
    img = nt.nodes.new('ShaderNodeTexImage')
    nt.nodes.active = img
    return m, img


def _bake_image(name, size):
    if name in bpy.data.images:
        bpy.data.images.remove(bpy.data.images[name])
    img = bpy.data.images.new(name, size, size, alpha=True, float_buffer=True)
    img.colorspace_settings.name = 'Non-Color'
    img.generated_color = (0, 0, 0, 0)
    return img


def _vec_affine(nt, src, add, scale):
    a = nt.nodes.new('ShaderNodeVectorMath')
    a.operation = 'ADD'
    a.inputs[1].default_value = add
    nt.links.new(src, a.inputs[0])
    m = nt.nodes.new('ShaderNodeVectorMath')
    m.operation = 'MULTIPLY'
    m.inputs[1].default_value = scale
    nt.links.new(a.outputs[0], m.inputs[0])
    return m.outputs[0]


def bake_passes(objs, size=BAKE_SIZE, ao_size=2048, ao_samples=96):
    os.makedirs(CACHE, exist_ok=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    if os.environ.get('NF5_DEVICE', 'GPU').upper() == 'CPU':
        sc.cycles.device = 'CPU'
    else:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type = 'METAL'
        prefs.get_devices()
        for d in prefs.devices:
            d.use = True
        sc.cycles.device = 'GPU'
    sc.render.bake.margin = 12
    sc.render.bake.margin_type = 'EXTEND'
    sc.render.bake.target = 'IMAGE_TEXTURES'
    if sc.world is None:
        sc.world = bpy.data.worlds.new('bakeworld')
    sc.world.light_settings.distance = 1.2
    orig = {o.name: [s.material for s in o.material_slots] for o in objs}

    def select_all():
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]

    def assign(fn):
        for o in objs:
            for i, slot in enumerate(o.material_slots):
                slot.material = fn(orig[o.name][i])

    def run(name, img, typ, samples):
        sc.cycles.samples = samples
        select_all()
        t0 = time.time()
        bpy.ops.object.bake(type=typ, margin=12, use_clear=True)
        print(f'[nf5] bake {name}: {time.time() - t0:.1f}s')
        a = np.empty(img.size[0] * img.size[1] * 4, np.float32)
        img.pixels.foreach_get(a)
        a = a.reshape(img.size[1], img.size[0], 4)
        if name == 'part':
            a = np.rint(a[..., :1]).astype(np.uint8)
        np.save(os.path.join(CACHE, f'{name}.npy'), a if name in ('pos', 'part') else a.astype(np.float16))

    # world position
    img = _bake_image('bk_pos', size)
    m, node = _emit_mat('bk_pos', lambda nt, em: nt.links.new(
        _vec_affine(nt, nt.nodes.new('ShaderNodeNewGeometry').outputs['Position'], POS_OFF,
                    tuple(1 / v for v in POS_SCALE)), em.inputs['Color']))
    node.image = img
    assign(lambda _: m)
    run('pos', img, 'EMIT', 1)
    # world normal (smooth corner normals via a colour attribute)
    for o in objs:
        me = o.data
        R = o.matrix_world.to_3x3()
        if 'wnrm' in me.color_attributes:
            me.color_attributes.remove(me.color_attributes['wnrm'])
        att = me.color_attributes.new('wnrm', 'FLOAT_COLOR', 'CORNER')
        cn = me.corner_normals
        vals = np.empty(len(me.loops) * 4, np.float32)
        for i in range(len(me.loops)):
            n = (R @ cn[i].vector).normalized()
            vals[i * 4:i * 4 + 4] = (n.x * 0.5 + 0.5, n.y * 0.5 + 0.5, n.z * 0.5 + 0.5, 1.0)
        att.data.foreach_set('color', vals)
    img = _bake_image('bk_nrm', size)

    def nrm_build(nt, em):
        a = nt.nodes.new('ShaderNodeAttribute')
        a.attribute_name = 'wnrm'
        a.attribute_type = 'GEOMETRY'
        nt.links.new(a.outputs['Color'], em.inputs['Color'])
    m, node = _emit_mat('bk_nrm', nrm_build)
    node.image = img
    assign(lambda _: m)
    run('nrm', img, 'EMIT', 1)
    # class
    # Match the position raster exactly. At half resolution narrow islands on
    # the nozzle petals picked up light paint or wheel-well class from neighbours.
    img = _bake_image('bk_cls', size)
    cls_mats = {}
    for code in sorted(set(CLASS.values())) + [0.9]:
        mm, node = _emit_mat(f'bk_cls_{code}', lambda nt, em, c=code: em.inputs['Color'].__setattr__(
            'default_value', (c, c, c, 1)))
        node.image = img
        cls_mats[code] = mm
    assign(lambda om: cls_mats[CLASS.get(om.name if om else 'skin', 0.9)])
    run('cls', img, 'EMIT', 1)
    # part
    img = _bake_image('bk_part', size)

    def part_build(nt, em):
        a = nt.nodes.new('ShaderNodeAttribute')
        a.attribute_name = 'part'
        a.attribute_type = 'GEOMETRY'
        nt.links.new(a.outputs['Fac'], em.inputs['Color'])
    m, node = _emit_mat('bk_part', part_build)
    node.image = img
    assign(lambda _: m)
    run('part', img, 'EMIT', 1)
    # ambient occlusion: gear legs / wheels / pilot / interior hidden
    hidden = []
    for o in bpy.data.objects:
        if o.type == 'MESH' and o not in objs and (o.name.startswith(('gear_nose', 'gear_main', 'gear_brace', 'gear_link', 'wheel_',
                                                                       'pilot', 'interior', 'canopy_glass',
                                                                       'windscreen'))):
            o.hide_render = True
            hidden.append(o)
    img = _bake_image('bk_ao', ao_size)
    m, node = _emit_mat('bk_ao', lambda nt, em: None)
    node.image = img
    assign(lambda _: m)
    run('ao', img, 'AO', ao_samples)
    for o in objs:
        for i, slot in enumerate(o.material_slots):
            slot.material = orig[o.name][i]
        if 'wnrm' in o.data.color_attributes:
            o.data.color_attributes.remove(o.data.color_attributes['wnrm'])
        o.data.attributes.remove(o.data.attributes['part'])
    for o in hidden:
        o.hide_render = False


def color_filename(suffix, lod=''):
    return f'nf5_color{suffix}{lod}.jpg' if suffix or lod else 'nf5_color.png'


def skin_material(name='skin', suffix='', lod=''):
    """glTF material (suffix: livery colour map, lod: '_lod' 1024² colour map only): baseColor (sRGB) + ORM (R = AO, G = roughness, B = metallic) + tangent-space normal, UV 'atlas'."""
    if name in bpy.data.materials:
        bpy.data.materials[name].name = name + '_src'
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = True
    nt = m.node_tree
    p = nt.nodes['Principled BSDF']
    uv = nt.nodes.new('ShaderNodeUVMap')
    uv.uv_map = 'atlas'

    def img(file, noncolor):
        n = nt.nodes.new('ShaderNodeTexImage')
        n.image = bpy.data.images.load(os.path.join(TEX, file), check_existing=True)
        if noncolor:
            n.image.colorspace_settings.name = 'Non-Color'
        nt.links.new(uv.outputs['UV'], n.inputs['Vector'])
        return n
    bc = img(color_filename(suffix, lod), False)
    bc.name = 'nf5_base_color'
    nt.links.new(bc.outputs['Color'], p.inputs['Base Color'])
    m.diffuse_color = (0.85, 0.85, 0.85, 1)
    if lod:     # (the LOD is a far / cold-start stand-in: colour map only keeps nf5_lod.glb small)
        p.inputs['Roughness'].default_value = 0.35
        p.inputs['Metallic'].default_value = 0.0
        return m
    orm = img(f'nf5_orm{lod}.png', True)
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(orm.outputs['Color'], sep.inputs['Color'])
    nt.links.new(sep.outputs['Green'], p.inputs['Roughness'])
    nt.links.new(sep.outputs['Blue'], p.inputs['Metallic'])
    # R = ambient occlusion -> glTF occlusionTexture (the exporter reads the 'glTF Material Output' group)
    g = bpy.data.node_groups.get('glTF Material Output')
    if g is None:
        g = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
        g.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    gn = nt.nodes.new('ShaderNodeGroup')
    gn.node_tree = g
    nt.links.new(sep.outputs['Red'], gn.inputs['Occlusion'])
    nm = img(f'nf5_normal{lod}.png', True)
    nmap = nt.nodes.new('ShaderNodeNormalMap')
    nmap.uv_map = 'atlas'
    nt.links.new(nm.outputs['Color'], nmap.inputs['Color'])
    nt.links.new(nmap.outputs['Normal'], p.inputs['Normal'])
    return m


def _base(n):
    return n[:-4] if n.endswith('_src') else n


def apply_skin(objs, mat):
    """Replace every atlas-class material slot with the skin material (lenses etc. keep their own)."""
    for o in objs:
        me = o.data
        mats = [s.material for s in o.material_slots]
        keep = [mm for mm in mats if mm is not None and _base(mm.name) not in ATLAS_MATS]
        new = [mat] + keep
        remap = []
        for mm in mats:
            remap.append(0 if (mm is None or _base(mm.name) in ATLAS_MATS) else new.index(mm))
        idx = np.empty(len(me.polygons), np.int32)
        me.polygons.foreach_get('material_index', idx)
        if len(remap):
            idx = np.array(remap, np.int32)[np.clip(idx, 0, len(remap) - 1)]
        me.materials.clear()
        for mm in new:
            me.materials.append(mm)
        me.polygons.foreach_set('material_index', idx)
