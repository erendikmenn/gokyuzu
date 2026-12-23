"""bpy helpers for the F-4E build (body-frame MD -> Blender objects, empties, pivots, simple materials); from nf5/bpyutil.py,
with materials given by name per face."""
import math
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector

import geom as G


def link(obj, coll=None):
    (coll or bpy.context.scene.collection).objects.link(obj)
    return obj


def mesh_object(md, name=None, mats=None, smooth=True, auto_angle=40, coll=None, merge=1e-5, design=True):
    """MD (body frame unless design=False) -> mesh object at the world origin. mats: material name of a face -> bpy
    material; only the slots in use are created."""
    name = name or md.name
    me = bpy.data.meshes.new(name)
    V = G.to_bl(md.verts) if design else np.asarray(md.verts, float)
    me.from_pydata(V.tolist(), [], [tuple(f) for f in md.faces])
    if mats and len(md.mat) == len(me.polygons):
        names = sorted(set(md.mat), key=str)
        for n in names:
            me.materials.append(mats[n])
        slot = {n: i for i, n in enumerate(names)}
        me.polygons.foreach_set('material_index', [slot[m] for m in md.mat])
    me.validate(clean_customdata=False)
    obj = bpy.data.objects.new(name, me)
    link(obj, coll)
    if merge:
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=merge)
        bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-6)
        bm.to_mesh(me)
        bm.free()
    if smooth:
        me.shade_smooth()
        if auto_angle is not None:
            me.set_sharp_from_angle(angle=math.radians(auto_angle))
    return obj


def empty(name, loc=(0, 0, 0), parent=None, size=0.1, kind='PLAIN_AXES', coll=None):
    o = bpy.data.objects.new(name, None)
    o.empty_display_type = kind
    o.empty_display_size = size
    link(o, coll)
    if parent is not None:
        o.parent = parent
    o.location = loc
    return o


def basis(x_axis, z_hint=(0, 0, 1)):
    x = Vector(x_axis).normalized()
    zh = Vector(z_hint).normalized()
    if abs(x.dot(zh)) > 0.95:
        zh = Vector((0, 1, 0)) if abs(x.y) < 0.9 else Vector((0, 0, 1))
    y = zh.cross(x).normalized()
    z = x.cross(y).normalized()
    return Matrix((x, y, z)).transposed()


def set_origin_basis(obj, origin, x_axis, z_hint=(0, 0, 1)):
    """Move the object's origin to `origin` (Blender) with local X along x_axis; the mesh stays in place."""
    M = Matrix.Translation(Vector(origin)) @ basis(x_axis, z_hint).to_4x4()
    if obj.type == 'MESH':
        obj.data.transform(M.inverted() @ obj.matrix_world)
    obj.matrix_world = M
    return obj


def pivot_empty(name, origin, x_axis, z_hint=(0, 0, 1), parent=None):
    o = empty(name, size=0.15, kind='ARROWS')
    o.matrix_world = Matrix.Translation(Vector(origin)) @ basis(x_axis, z_hint).to_4x4()
    if parent is not None:
        parent_keep(o, parent)
    return o


def parent_keep(child, parent):
    bpy.context.view_layer.update()
    mw = child.matrix_world.copy()
    child.parent = parent
    child.matrix_world = mw


def join(objs, name):
    objs = [o for o in objs if o is not None]
    if len(objs) == 1:
        objs[0].name = name
        objs[0].data.name = name
        return objs[0]
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name
    o.data.name = name
    return o


def tri_count(obj):
    me = obj.data
    return sum(len(p.vertices) - 2 for p in me.polygons)


def principled(name, color=(0.5, 0.5, 0.5), rough=0.5, metal=0.0, emission=None, emission_strength=1.0, alpha=None):
    m = bpy.data.materials.get(name)
    if m is not None:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*color[:3], 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emission is not None:
        b.inputs['Emission Color'].default_value = (*emission[:3], 1)
        b.inputs['Emission Strength'].default_value = emission_strength
    if alpha is not None:
        b.inputs['Alpha'].default_value = alpha
        try:
            m.surface_render_method = 'BLENDED'
        except AttributeError:
            pass
    m.diffuse_color = (*color[:3], 1 if alpha is None else alpha)
    return m


def set_prop(obj, **kw):
    for k, v in kw.items():
        obj[k] = v
