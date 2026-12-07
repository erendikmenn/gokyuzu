"""Side-by-side preview of a Galata Kulesi GLB: 3/4 view from ~120 m and a close-up of the gallery (same cameras for
the old and the new model). Blender cannot read KTX2: pass the pre-KTX export or a ktx2png.py copy.

usage: timeout 900 blender -b --factory-startup -P blender/exp_ist_galata/render_previews.py -- <model.glb> <out.png> [samples]
Daylight: the `*_emit` materials get the runtime's day factor (0.02 × their emission), like the game at noon.
"""
import math
import os
import sys

import bpy
import numpy as np

ARGS = sys.argv[sys.argv.index('--') + 1:]
GLB, OUT = ARGS[0], ARGS[1]
SAMPLES = int(ARGS[2]) if len(ARGS) > 2 else 96
W, H = 800, 1000
TMP = OUT + '.part{}.png'


def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type = 'METAL'
        prefs.get_devices()
        for d in prefs.devices:
            d.use = True
        sc.cycles.device = 'GPU'
    except Exception:
        pass
    sc.cycles.samples = SAMPLES
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = W, H
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Medium High Contrast'
    sc.render.image_settings.file_format = 'PNG'
    # sky
    w = bpy.data.worlds.new('sky')
    sc.world = w
    nt = w.node_tree if w.node_tree else None
    if nt is None:
        w.use_nodes = True
        nt = w.node_tree
    nt.nodes.clear()
    bg = nt.nodes.new('ShaderNodeBackground')
    out = nt.nodes.new('ShaderNodeOutputWorld')
    sky = nt.nodes.new('ShaderNodeTexSky')
    ok = False
    for t in ('MULTIPLE_SCATTERING', 'NISHITA', 'SINGLE_SCATTERING', 'HOSEK_WILKIE'):
        try:
            sky.sky_type = t
            ok = True
            break
        except TypeError:
            continue
    try:
        sky.sun_elevation = math.radians(38)
        sky.sun_rotation = math.radians(15)
        sky.sun_disc = False
    except Exception:
        pass
    nt.links.new(sky.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 0.35 if ok else 1.0
    nt.links.new(bg.outputs['Background'], out.inputs['Surface'])
    # sun
    sd = bpy.data.lights.new('sun', 'SUN')
    sd.energy = 4.2
    sd.angle = math.radians(0.6)
    so = bpy.data.objects.new('sun', sd)
    sc.collection.objects.link(so)
    el, az = math.radians(38), math.radians(15)
    d = np.array([math.cos(el) * math.cos(az), math.cos(el) * math.sin(az), math.sin(el)])
    so.rotation_euler = (np.array(d) * -1).tolist()
    so.rotation_mode = 'QUATERNION'
    from mathutils import Vector
    so.rotation_quaternion = Vector((-d[0], -d[1], -d[2])).to_track_quat('-Z', 'Y')
    # ground
    me = bpy.data.meshes.new('ground')
    s = 600
    me.from_pydata([(-s, -s, -0.03), (s, -s, -0.03), (s, s, -0.03), (-s, s, -0.03)], [], [(0, 1, 2, 3)])
    g = bpy.data.objects.new('ground', me)
    sc.collection.objects.link(g)
    m = bpy.data.materials.new('ground')
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (0.09, 0.095, 0.075, 1)
    b.inputs['Roughness'].default_value = 0.95
    me.materials.append(m)
    return sc


def fix_materials(objs):
    for o in objs:
        if o.type != 'MESH':
            continue
        has_col = len(o.data.color_attributes) > 0
        for slot in o.material_slots:
            m = slot.material
            if not m or getattr(m, '_done', False):
                continue
            nt = m.node_tree
            b = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
            if b is None:
                continue
            if '_emit' in m.name:                               # daytime: runtime night factor 0.02
                b.inputs['Emission Strength'].default_value *= 0.02
            if has_col and not any(n.type in ('VERTEX_COLOR', 'ATTRIBUTE') for n in nt.nodes):
                ca = nt.nodes.new('ShaderNodeVertexColor')
                ca.layer_name = o.data.color_attributes[0].name
                link = next((l for l in nt.links if l.to_socket == b.inputs['Base Color']), None)
                mix = nt.nodes.new('ShaderNodeMix')
                mix.data_type = 'RGBA'
                mix.blend_type = 'MULTIPLY'
                mix.inputs['Factor'].default_value = 1.0
                if link:
                    nt.links.new(link.from_socket, mix.inputs[6])
                else:
                    mix.inputs[6].default_value = b.inputs['Base Color'].default_value
                nt.links.new(ca.outputs['Color'], mix.inputs[7])
                nt.links.new(mix.outputs[2], b.inputs['Base Color'])


def camera(sc, pos, target, lens):
    from mathutils import Vector
    cd = bpy.data.cameras.new('cam')
    cd.lens = lens
    cd.sensor_fit = 'VERTICAL'
    cd.sensor_height = 24
    cd.clip_start = 0.5
    cd.clip_end = 5000
    co = bpy.data.objects.new('cam', cd)
    sc.collection.objects.link(co)
    co.location = pos
    co.rotation_mode = 'QUATERNION'
    co.rotation_quaternion = (Vector(target) - Vector(pos)).to_track_quat('-Z', 'Y')
    sc.camera = co
    return co


def main():
    sc = setup()
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(GLB))
    objs = [o for o in bpy.data.objects if o not in before]
    fix_materials(objs)
    az = math.radians(60)
    views = [
        # 3/4 view from ~120 m (camera 118 m out, 40 m up, aimed at mid-height)
        ((118 * math.cos(az), 118 * math.sin(az), 40.0), (0, 0, 32.0), 36),
        # close-up of the gallery / corbels / roof
        ((24 * math.cos(az), 24 * math.sin(az), 46.0), (0, 0, 52.5), 24),
    ]
    parts = []
    for i, (pos, tgt, lens) in enumerate(views):
        camera(sc, pos, tgt, lens)
        sc.render.filepath = TMP.format(i)
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(TMP.format(i))
        a = np.array(img.pixels[:], np.float32).reshape(H, W, 4)
        parts.append(a)
        os.remove(TMP.format(i))
    gap = np.ones((H, 8, 4), np.float32)
    out = np.concatenate([parts[0], gap, parts[1]], axis=1)
    im = bpy.data.images.new('preview', out.shape[1], out.shape[0], alpha=False)
    im.pixels.foreach_set(out.ravel())
    im.filepath_raw = os.path.abspath(OUT)
    im.file_format = 'PNG'
    im.save()
    print('wrote', OUT, flush=True)


if __name__ == '__main__':
    main()
