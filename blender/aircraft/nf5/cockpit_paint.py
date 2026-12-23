"""Finishes of the NF-5A cockpit and the bake of its one atlas: colour with soft skylight and corner shadow, a normal map
(rounded edges, quilting, weave) and roughness / metalness. Worn edges, dust in corners and brush marks come from the shape
itself (Bevel and Ambient Occlusion nodes), so every new part gets them without painting."""
import os
import time

import bpy
import numpy as np

import bpyutil as U
import util
from cockpit_base import MATS

ART_SLOTS = ('ck_panel', 'ck_console', 'ck_fittings')
# finish: (edge radius mm, wear, worn colour, worn roughness, worn metal, dust, tone, relief mm)
FINISH = {
    'paint': (2.2, 1.00, (0.36, 0.37, 0.37), 0.36, 0.75, 0.55, 0.16, 0.0),
    'metal': (1.6, 0.70, (0.52, 0.53, 0.53), 0.28, 0.80, 0.60, 0.22, 0.0),
    'rubber': (2.5, 0.35, (0.045, 0.045, 0.044), 0.70, 0.0, 0.75, 0.20, 0.0),
    'leather': (4.0, 0.55, (0.060, 0.056, 0.050), 0.46, 0.0, 0.60, 0.26, 0.45),
    'cloth': (3.0, 0.30, (0.17, 0.165, 0.13), 0.95, 0.0, 0.50, 0.22, 0.40),
    'glass': (0.8, 0.0, (0.1, 0.1, 0.1), 0.1, 0.0, 0.2, 0.0, 0.0),
}


class Tree:
    """Short names for the few shader nodes the finishes use."""

    def __init__(self, mat):
        self.nt = mat.node_tree

    def node(self, kind, **values):
        n = self.nt.nodes.new(kind)
        for k, v in values.items():
            if k in n.inputs:
                self.put(n.inputs[k], v)
            else:
                setattr(n, k, v)
        return n

    def put(self, socket, v):
        if hasattr(v, 'is_output'):
            self.nt.links.new(v, socket)
        else:
            socket.default_value = (*v, 1) if isinstance(v, tuple) and len(v) == 3 and socket.type == 'RGBA' else v

    def math(self, op, a, b=0.0, c=None, clamp=False):
        n = self.nt.nodes.new('ShaderNodeMath')
        n.operation, n.use_clamp = op, clamp
        for s, v in zip(n.inputs, (a, b, c)):
            if v is not None:
                self.put(s, v)
        return n.outputs[0]

    def mix(self, fac, a, b, kind='MIX'):
        n = self.nt.nodes.new('ShaderNodeMix')
        n.data_type, n.blend_type, n.clamp_factor = 'RGBA', kind, True
        self.put(n.inputs[0], fac)
        self.put(n.inputs[6], a)
        self.put(n.inputs[7], b)
        return n.outputs[2]

    def noise(self, where, scale, detail=2.0, rough=0.5):
        return self.node('ShaderNodeTexNoise', Vector=where, Scale=scale, Detail=detail, Roughness=rough).outputs['Fac']

    def range(self, v, a, b, lo=0.0, hi=1.0):
        n = self.node('ShaderNodeMapRange', Value=v)
        for s, x in zip(n.inputs[1:5], (a, b, lo, hi)):
            s.default_value = x
        n.interpolation_type = 'SMOOTHSTEP'
        return n.outputs[0]


def finish(mat, name, base, rough, metal, kind):
    edge_mm, wear_k, worn, worn_rough, worn_metal, dust, tone, relief = FINISH[kind]
    t = Tree(mat)
    shader = mat.node_tree.nodes['Principled BSDF']
    where = t.node('ShaderNodeTexCoord').outputs['Object']
    round_edge = t.node('ShaderNodeBevel', samples=8, Radius=edge_mm / 1000).outputs['Normal']
    flat = t.node('ShaderNodeNewGeometry').outputs['Normal']
    dot = t.node('ShaderNodeVectorMath', operation='DOT_PRODUCT')
    t.put(dot.inputs[0], round_edge)
    t.put(dot.inputs[1], flat)
    near = t.node('ShaderNodeAmbientOcclusion', samples=8, Distance=0.010, only_local=False).outputs['AO']
    wide = t.node('ShaderNodeAmbientOcclusion', samples=8, Distance=0.060, only_local=False).outputs['AO']
    if name in ART_SLOTS:
        image = t.node('ShaderNodeTexImage')
        image.image = bpy.data.images.load(os.path.join(ART, name + '.png'), check_existing=True)
        t.put(image.inputs['Vector'], t.node('ShaderNodeUVMap', uv_map='UVMap').outputs['UV'])
        colour = image.outputs['Color']
        tone *= 0.55
        wear_k *= 0.75
    else:
        colour = (*base, 1)
    # tone: broad clouds, fine stipple, long brush marks
    cloud, stipple = t.noise(where, 9.0, 4.0), t.noise(where, 760.0, 1.0)
    stretch = t.node('ShaderNodeMapping', Vector=where)
    stretch.inputs['Scale'].default_value = (210, 14, 210)
    brush = t.noise(stretch.outputs['Vector'], 1.0, 3.0, 0.7)
    value = t.math('ADD', t.range(cloud, 0.30, 0.70, 1 - tone, 1 + tone), t.range(stipple, 0.25, 0.75, -0.10, 0.10))
    value = t.math('ADD', value, t.range(brush, 0.60, 0.74, 0.0, 0.16))
    grey = t.node('ShaderNodeCombineColor')
    for s in grey.inputs:
        t.put(s, value)
    colour = t.mix(1.0, colour, grey.outputs[0], 'MULTIPLY')
    # worn edges: where the bevelled normal leaves the face, broken up by noise, never in a corner
    edge = t.math('SUBTRACT', 1.0, dot.outputs['Value'])
    broken = t.math('ADD', t.math('MULTIPLY', t.noise(where, 85.0, 4.0, 0.65), 0.75), t.math('MULTIPLY', cloud, 0.35))
    wear = t.math('MULTIPLY', t.range(t.math('MULTIPLY', edge, broken), 0.018, 0.085), t.range(near, 0.55, 0.92))
    chips = t.math('MULTIPLY', t.range(t.noise(where, 48.0, 5.0, 0.75), 0.715, 0.735), 0.35 if kind in ('paint', 'metal') else 0.0)
    wear = t.math('MULTIPLY', t.math('MAXIMUM', wear, chips), wear_k, clamp=True)
    colour = t.mix(wear, colour, (*worn, 1))
    # dust and oil in the corners, a dark line where parts meet
    dirt = t.math('MULTIPLY', t.math('SUBTRACT', 1.0, t.range(wide, 0.25, 0.95)), t.math('MULTIPLY', t.range(cloud, 0.25, 0.75, 0.6, 1.0), dust))
    colour = t.mix(dirt, colour, (0.018, 0.017, 0.015, 1))
    colour = t.mix(t.math('SUBTRACT', 1.0, t.range(near, 0.15, 0.80)), colour, (0.006, 0.006, 0.006, 1))
    t.put(shader.inputs['Base Color'], colour)
    r = t.math('ADD', rough, t.range(cloud, 0.3, 0.7, -0.07, 0.07))
    r = t.math('ADD', r, t.math('MULTIPLY', dirt, 0.18))
    r = t.math('SUBTRACT', r, t.range(brush, 0.60, 0.74, 0.0, 0.10))
    r = t.math('ADD', t.math('MULTIPLY', r, t.math('SUBTRACT', 1.0, wear)), t.math('MULTIPLY', wear, worn_rough), clamp=True)
    m = t.math('ADD', t.math('MULTIPLY', metal, t.math('SUBTRACT', 1.0, wear)), t.math('MULTIPLY', wear, worn_metal), clamp=True)
    normal = round_edge
    if relief:
        if kind == 'leather':
            cells = t.node('ShaderNodeTexVoronoi', Vector=where, Scale=240.0, feature='SMOOTH_F1').outputs['Distance']
            height = t.math('ADD', cells, t.math('MULTIPLY', t.noise(where, 60.0), 0.8))
        else:
            wave = [t.node('ShaderNodeTexWave', Vector=where, Scale=170.0, bands_direction=d).outputs['Fac'] for d in 'XY']
            height = t.math('MAXIMUM', *wave)
        bump = t.node('ShaderNodeBump', Strength=0.55, Distance=relief / 1000, Height=height, Normal=round_edge)
        normal = bump.outputs['Normal']
    t.put(shader.inputs['Normal'], normal)
    # what the last pass reads: roughness in green, metalness in blue (glTF)
    orm = t.node('ShaderNodeCombineColor', name='ck_orm')
    orm.inputs[0].default_value = 1.0
    t.put(orm.inputs[1], r)
    t.put(orm.inputs[2], m)
    t.put(shader.inputs['Roughness'], r)
    t.put(shader.inputs['Metallic'], m)


ART = TEX = None                                # set by cockpit.py


def materials():
    out = []
    for name, base, rough, metal, kind in MATS:
        mat = U.principled(name, base, rough, metal)
        finish(mat, name, base, rough, metal, kind)
        out.append(mat)
    return out


def _blur(a, r):
    k = 2 * r + 1
    c = np.cumsum(np.pad(a, ((r + 1, r), (0, 0)), mode='edge'), axis=0)
    a = (c[k:] - c[:-k]) / k
    c = np.cumsum(np.pad(a, ((0, 0), (r + 1, r)), mode='edge'), axis=1)
    return (c[:, k:] - c[:, :-k]) / k


def setup_cycles(samples, width, height):
    prefs = bpy.context.preferences.addons['cycles'].preferences
    has_metal = any(device.type == 'METAL' for device in prefs.get_devices_for_type('METAL'))
    scene = util.setup_cycles(samples=samples, width=width, height=height, gpu=has_metal)
    if not has_metal:
        scene.cycles.device = 'CPU'
    return scene


def _half(a):
    return (a[0::2, 0::2] + a[1::2, 0::2] + a[0::2, 1::2] + a[1::2, 1::2]) / 4


def _save(name, rgb, colour, kind='JPEG', quality=92):
    h, w = rgb.shape[:2]
    old = bpy.data.images.get(name)
    if old:
        bpy.data.images.remove(old)
    im = bpy.data.images.new(name, w, h, alpha=False)
    im.colorspace_settings.name = 'sRGB' if colour else 'Non-Color'
    im.pixels.foreach_set(np.concatenate([np.clip(rgb, 0, 1), np.ones((h, w, 1), np.float32)], -1).astype(np.float32).ravel())
    path = os.path.join(TEX, name + ('.jpg' if kind == 'JPEG' else '.png'))
    im.filepath_raw, im.file_format = path, kind
    bpy.context.scene.render.image_settings.quality = quality
    im.save()
    print('[nf5] %s %d² %d KB' % (os.path.basename(path), w, os.path.getsize(path) // 1024), flush=True)
    return im


def bake(obj, size=int(os.environ.get('CK_SIZE', 4096)), samples=48):
    """Five passes in UV1: colour, corner shadow and skylight joined to one colour map; normals at half size; roughness and metal
    together at an eighth (without loss in KTX2, 0.2 MB)."""
    sc = setup_cycles(samples, 64, 64)
    sc.cycles.use_denoising = False
    sc.cycles.max_bounces, sc.cycles.diffuse_bounces = 4, 3
    old_world, sky = sc.world, bpy.data.worlds.new('ck_bake_sky')
    sky.use_nodes = True
    sky.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
    sky.node_tree.nodes['Background'].inputs[1].default_value = 1.0
    sc.world = sky
    hidden = [o for o in sc.objects if o.type == 'MESH' and not o.hide_render and (
        o.name.startswith(('pilot', 'gauge_glass', 'hud_glass', 'interior_lite', 'lod')) or o.name in ('canopy_glass', 'windscreen'))]
    for o in hidden:
        o.hide_render = True
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    sc.render.bake.margin = 6
    sc.render.bake.use_selected_to_active = False
    t0 = time.time()

    def target(name, is_float=False, data=False, clear=(0, 0, 0, 0)):
        if name in bpy.data.images:
            bpy.data.images.remove(bpy.data.images[name])
        im = bpy.data.images.new(name, size, size, alpha=True, float_buffer=is_float)
        im.colorspace_settings.name = 'Non-Color' if is_float or data else 'sRGB'
        im.generated_color = clear
        for m in obj.data.materials:
            nt = m.node_tree
            n = nt.nodes.get('ck_bake_target') or nt.nodes.new('ShaderNodeTexImage')
            n.name, n.image = 'ck_bake_target', im
            for x in nt.nodes:
                x.select = False
            n.select = True
            nt.nodes.active = n
        return im

    def read(im):
        a = np.empty(size * size * 4, np.float32)
        im.pixels.foreach_get(a)
        bpy.data.images.remove(im)
        return a.reshape(size, size, 4)

    def rewire(on):
        """Metalness off for the diffuse passes; on: the packed roughness as light, for the EMIT pass."""
        for m in obj.data.materials:
            nt = m.node_tree
            b = nt.nodes['Principled BSDF']
            for name in ('Metallic', 'Emission Color'):
                for l in list(b.inputs[name].links):
                    nt.links.remove(l)
            b.inputs['Metallic'].default_value = 0.0
            b.inputs['Emission Strength'].default_value = 1.0 if on else 0.0
            if on:
                nt.links.new(nt.nodes['ck_orm'].outputs[0], b.inputs['Emission Color'])

    def run(kind, n, **k):
        sc.cycles.samples = n
        bpy.ops.object.bake(type=kind, uv_layer='UV1', margin=6, use_clear=True, **k)

    rewire(False)
    im = target('ck_albedo', True)
    run('DIFFUSE', 24, pass_filter={'COLOR'})
    lin = read(im)[..., :3]
    im = target('ck_ao', data=True)
    run('AO', 24)
    ao = read(im)[..., 0]
    im = target('ck_light', True)
    run('DIFFUSE', samples, pass_filter={'DIRECT', 'INDIRECT'})
    light = read(im)
    im = target('ck_normal', data=True)
    run('NORMAL', 24)
    nrm = read(im)
    rewire(True)
    im = target('ck_orm_map', data=True)
    run('EMIT', 12)
    orm = read(im)[..., :3]
    print(f'[nf5] cockpit baked {time.time() - t0:.1f}s', flush=True)

    mask = (light[..., 3] > 0.5).astype(np.float32)
    lum = light[..., :3].mean(-1) * mask
    lb = _blur(lum, 2) / np.maximum(_blur(mask, 2), 1e-4)
    ref = float(np.percentile(lb[mask > 0.5], 96))
    f = np.clip(0.24 + 0.88 * np.power(np.clip(lb / ref, 0, 4), 0.78), 0.32, 1.10)           # the darkest corner keeps a third: black holes read as gaps
    out = np.clip(lin * (f * (0.66 + 0.34 * ao))[..., None], 0, None)
    # Paint that is grey for the eye becomes truly grey: ETC1S rounds each channel to 5 bits, and a slight tint comes back as
    # green and violet blotches.
    grey = out @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    tint = (out.max(-1) - out.min(-1)) / np.maximum(out.max(-1), 1e-5)
    t = np.clip((tint - 0.16) / 0.14, 0, 1)[..., None]
    out = grey[..., None] + (out - grey[..., None]) * (t * t * (3 - 2 * t))
    srgb = np.where(out <= 0.0031308, out * 12.92, 1.055 * np.power(out, 1 / 2.4) - 0.055)
    os.makedirs(TEX, exist_ok=True)
    _save('nf5_cockpit', srgb, True)
    # normals: a flat ground between the charts, quiet flats (they compress to almost nothing)
    n = np.where(mask[..., None] > 0.5, nrm[..., :3], np.array([0.5, 0.5, 1.0], np.float32)) * 2 - 1
    n = _half(n)
    n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-6)
    still = np.hypot(n[..., 0], n[..., 1]) < 0.022
    n[still] = (0, 0, 1)
    _save('nf5_cockpit_n', n * 0.5 + 0.5, False, 'PNG')
    o = np.where(mask[..., None] > 0.5, orm, np.array([1, 0.6, 0], np.float32))
    _save('nf5_cockpit_orm', _half(_half(_half(o))), False, quality=92)
    for o in hidden:
        o.hide_render = False
    sc.world = old_world
    return os.path.join(TEX, 'nf5_cockpit.jpg')


MAPS = ('nf5_cockpit.jpg', 'nf5_cockpit_n.png', 'nf5_cockpit_orm.jpg')


def baked_material():
    m = bpy.data.materials.new('ck_baked')
    m.use_nodes = True
    t = Tree(m)
    b = m.node_tree.nodes['Principled BSDF']
    maps = [bpy.data.images.load(os.path.join(TEX, f), check_existing=True) for f in MAPS]
    for im in maps[1:]:
        im.colorspace_settings.name = 'Non-Color'
    nodes = [t.node('ShaderNodeTexImage', image=im) for im in maps]
    t.put(b.inputs['Base Color'], nodes[0].outputs['Color'])
    t.put(b.inputs['Normal'], t.node('ShaderNodeNormalMap', Color=nodes[1].outputs['Color']).outputs['Normal'])
    split = t.node('ShaderNodeSeparateColor', Color=nodes[2].outputs['Color'])
    t.put(b.inputs['Roughness'], split.outputs[1])
    t.put(b.inputs['Metallic'], split.outputs[2])
    m.use_backface_culling = True
    m['phone'] = dict(roughnessFactor=0.62, metallicFactor=0.0)      # phones drop both maps (tools/assets/lib/glb.mjs)
    return m


def finalize(obj):
    """One baked material on the atlas UV (renamed 'UVMap', the only UV map)."""
    me = obj.data
    me.materials.clear()
    me.materials.append(baked_material())
    me.polygons.foreach_set('material_index', [0] * len(me.polygons))
    me.uv_layers.remove(me.uv_layers['UVMap'])
    me.uv_layers['UV1'].name = 'UVMap'
    me.uv_layers.active = me.uv_layers['UVMap']
