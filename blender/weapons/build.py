"""Weapon models -> src/weapons/models/stores.glb (vertex colours, one material, no texture) and test renders.

    /Applications/Blender.app/Contents/MacOS/Blender -b -P blender/weapons/build.py -- [--renders]
"""
import math
import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, '..', 'common')]
import stores as ST  # noqa: E402
from util import REPO, add_sun, reset_scene, setup_cycles  # noqa: E402


def material():
    m = bpy.data.materials.new('stores')
    m.use_nodes = True
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    a = nt.nodes.new('ShaderNodeVertexColor')
    a.layer_name = 'Color'
    nt.links.new(a.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.52
    b.inputs['Metallic'].default_value = 0.0
    return m


def build():
    m, out = material(), {}
    for name, (make, zero) in ST.STORES.items():
        out[name] = make(1).object(name, m, zero)
        if name in ST.WITH_LOD:
            out[name + '_lod'] = make(0).object(name + '_lod', m, zero)
    out['gbu12_open'] = ST.gbu12(1, True).object('gbu12_open', m, ST.STORES['gbu12'][1])
    for n, o in out.items():
        o.data.calc_loop_triangles()
        d = o.dimensions
        print(f'{n:12} {len(o.data.loop_triangles):5} tris  {d.y:.3f} long  {d.x:.3f} wide  {d.z:.3f} high')
    return out


def export(objs):
    path = os.path.join(REPO, 'src', 'weapons', 'models', 'stores.glb')
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs.values():
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_texcoords=False,
                              export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_animations=False, export_apply=True)
    print('wrote', path, os.path.getsize(path) // 1024, 'KB')


def renders(objs):
    """Pictures to look at: the weapons, and how they hang (rows seen from the left, noses to the left)."""
    from mathutils import Vector
    sc = setup_cycles(96, width=1800, height=1100)
    w = bpy.data.worlds.new('studio')
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.62, 0.70, 0.80, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = 0.55
    add_sun(48, 325, 3.0, 2.0)
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, -1.45))
    g = bpy.data.materials.new('floor')
    g.use_nodes = True
    b = g.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (0.10, 0.11, 0.12, 1)
    b.inputs['Roughness'].default_value = 0.85
    bpy.context.object.data.materials.append(g)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    for o in objs.values():
        o.hide_render = True

    def shot(name, put, at, look, lens):
        made = []
        for n, x, y, z, roll in put:
            o = bpy.data.objects.new('shot', objs[n].data)
            sc.collection.objects.link(o)
            o.rotation_euler = (0, math.radians(roll), math.radians(90)) if not roll else (math.radians(roll), 0, math.radians(90))
            o.location = (x, y, z)
            made.append(o)
        cam.location = at
        cam.rotation_euler = (Vector(look) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()
        cam.data.lens = lens
        sc.render.filepath = os.path.join(REPO, 'renders', 'weapons', name + '.png')
        bpy.ops.render.render(write_still=True)
        for o in made:
            bpy.data.objects.remove(o)

    shot('weapons', [('aim120c', 0, 0, 0.62, 0), ('aim9x', 0, 0, 0.12, 0), ('gbu12', 0, 0, -0.42, 0), ('mk82', 0, 0, -0.98, 0)], (-1.6, -7.0, 0.9), (0, 0, -0.16), 58)
    shot('carriage', [('pylon', 0.1, 0.9, 0.55, 0), ('ter', 0.1, 0.9, 0.55, 0), ('mk82', 0.0, 0.9, 0.18, 0), ('adapter', 0, -0.5, 0.34, 0), ('launcher', 0.1, -0.5, 0.19, 0),
                      ('aim9x', 0, -0.5, 0.1, 0), ('tank370', 0.2, 2.4, -0.05, 0)], (-4.4, -5.6, 0.7), (0, 0.6, 0.1), 46)


reset_scene()
objs = build()
export(objs)
if '--renders' in sys.argv:
    renders(objs)
