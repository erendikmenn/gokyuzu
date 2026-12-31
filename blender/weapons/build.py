"""Weapon models -> src/weapons/models/stores.glb (one material, one texture) and test renders in renders/weapons/ (not in git).

    /Applications/Blender.app/Contents/MacOS/Blender -b -P blender/weapons/build.py -- [--renders [name,name,...]]

--renders: every store large, from the side, the front and behind (or only the named ones), and the texture as atlas.png.
"""
import math
import os
import sys

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, '..', 'common')]
import stores as ST  # noqa: E402
from atlas import SIZE, Atlas  # noqa: E402
from shapes import Shape  # noqa: E402
from util import REPO, add_sun, reset_scene, setup_cycles  # noqa: E402

OUT = os.path.join(REPO, 'renders', 'weapons')


def texture(A):
    """The atlas as a packed picture."""
    a = A.image()
    im = bpy.data.images.new('stores', SIZE, SIZE, alpha=False)
    rgba = np.ones((SIZE, SIZE, 4), np.float32)
    rgba[..., :3] = a.astype(np.float32) / 255
    im.pixels.foreach_set(rgba.ravel())
    im.update()
    os.makedirs(OUT, exist_ok=True)
    im.filepath_raw, im.file_format = os.path.join(OUT, 'atlas.png'), 'PNG'
    im.save()
    im.pack()
    return im


def material(im):
    m = bpy.data.materials.new('stores')
    m.use_nodes = True
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    t, a, x = nt.nodes.new('ShaderNodeTexImage'), nt.nodes.new('ShaderNodeVertexColor'), nt.nodes.new('ShaderNodeMix')
    t.image, a.layer_name = im, 'Color'
    x.data_type, x.blend_type = 'RGBA', 'MULTIPLY'
    x.inputs['Factor'].default_value = 1.0
    socket = lambda list_, name: [s for s in list_ if s.name == name and s.type == 'RGBA'][0]
    nt.links.new(t.outputs['Color'], socket(x.inputs, 'A'))
    nt.links.new(a.outputs['Color'], socket(x.inputs, 'B'))
    nt.links.new(socket(x.outputs, 'Result'), b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.52
    b.inputs['Metallic'].default_value = 0.0
    return m


def build():
    A = Atlas()
    strips = {}
    for name, (_, paint, length, _) in ST.STORES.items():
        if isinstance(paint, str):
            strips[name] = strips[paint]
            continue
        strips[name] = A.strip(length, 128 if name in ('som', 'somj', 'tank370') else 72)
        paint(strips[name])
    u, v, w, h = A.pattern(16, 16, lambda x, y: x * 0 + 1)
    Shape.blank = (u + w / 2, v + h / 2)
    ST.patterns(A)
    shapes = {}
    for name, (make, _, _, zero) in ST.STORES.items():
        shapes[name], shapes[name + '_lod'] = (make(1, A, strips[name]), zero), (make(0, A, strips[name]), zero)
    print('atlas: used', A.used(), 'of', SIZE, 'rows')
    m, out = material(texture(A)), {}
    for name, (shape, zero) in shapes.items():
        o = out[name] = shape.object(name, m, zero)
        o.data.calc_loop_triangles()
        P = np.array([v.co for v in o.data.vertices])
        lo, hi = P.min(0), P.max(0)
        print(f'{name:14} {len(o.data.loop_triangles):5} tris  {hi[1] - lo[1]:.3f} long  {hi[0] - lo[0]:.3f} wide  {hi[2] - lo[2]:.3f} high  nose {-hi[1]:.3f}  top {hi[2]:.4f}')
    return out


def export(objs):
    path = os.path.join(REPO, 'src', 'weapons', 'models', 'stores.glb')
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs.values():
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_texcoords=True, export_image_format='JPEG', export_jpeg_quality=88,
                              export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_animations=False, export_apply=True)
    print('wrote', path, os.path.getsize(path) // 1024, 'KB')


def renders(objs, only):
    """Every store on its own: from the left side, from the front quarter and from behind, in one picture."""
    from mathutils import Vector
    sc = setup_cycles(40, width=1600, height=1200)
    w = bpy.data.worlds.new('studio')
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.62, 0.70, 0.80, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = 0.75
    add_sun(48, 325, 3.0, 2.0)
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, -3))
    g = bpy.data.materials.new('floor')
    g.use_nodes = True
    b = g.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (0.16, 0.17, 0.18, 1)
    b.inputs['Roughness'].default_value = 0.9
    bpy.context.object.data.materials.append(g)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    for o in objs.values():
        o.hide_render = True
    for name in only or ST.STORES:
        made = []
        size, high = objs[name].dimensions.y, max(objs[name].dimensions.x, objs[name].dimensions.z)
        mid = min(v.co.y for v in objs[name].data.vertices) + size / 2
        zs = [v.co.z for v in objs[name].data.vertices]
        step = high * 0.95 + 0.17 * size
        for z, turn in ((step, 90), (0, 90 + 38), (-step * 1.1, 270 + 48)):
            o = bpy.data.objects.new('shot', objs[name].data)
            sc.collection.objects.link(o)
            a = math.radians(turn)
            o.rotation_euler = (0, 0, a)
            o.location = (mid * math.sin(a), -mid * math.cos(a), z - (max(zs) + min(zs)) / 2)
            made.append(o)
        top, low = step + high * 0.6, -step * 1.1 - high * 0.6 - 0.1 * size
        away = 84 / 36 * max(1.06 * size, (top - low) * 4 / 3)
        cam.location = (0, -away, (top + low) / 2 + 0.12 * away)
        cam.rotation_euler = (Vector((0, 0, (top + low) / 2)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        cam.data.lens = 84
        sc.render.filepath = os.path.join(OUT, name + '.png')
        bpy.ops.render.render(write_still=True)
        for o in made:
            bpy.data.objects.remove(o)


reset_scene()
objs = build()
export(objs)
if '--renders' in sys.argv:
    i = sys.argv.index('--renders') + 1
    renders(objs, sys.argv[i].split(',') if i < len(sys.argv) and not sys.argv[i].startswith('--') else None)
