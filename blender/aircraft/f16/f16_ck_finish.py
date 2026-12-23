"""F-16C cockpit: bake of the joined mesh (blender/common/ck_finish.py), its material, the moving controls and the pilot in it.

    colour, orm, lite = bake(ck_main, tex_dir)      # needs UV1 (build.ck_uv1) and the face / corner attributes of build_interior
    finalize(ck_main, colour, orm)
    living(ck_main, interior, pivots)               # controls as nodes, hands on them, legs; after baking, they move"""
import math
import os

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

import ck_finish as F
import f16_ck_controls as CC
from f16_geom import to_blender

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, 'build')
CLOTH = os.path.join(CACHE, 'art', 'cloth.png')
UV = 'UV1'
OPEN = ('canopy_glass', 'gauge_glass', 'hud_glass', 'screen', 'hud_combiner')       # let the light of the sky through


def V(p):
    return Vector([float(x) for x in to_blender(*p)])


def _attribute(nt):
    n = nt.nodes.new('ShaderNodeVertexColor')
    n.layer_name = 'ck_props'
    return n.outputs['Color']


def _colour(ob, size):
    """Paint and printed art as they are: the materials differ from panel to panel, so this one goes through their own nodes."""
    img = F._image('ck_col', size)
    for m in ob.data.materials:
        nt = m.node_tree
        nt.nodes['Principled BSDF'].inputs['Metallic'].default_value = 0.0
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = img
        nt.nodes.active = t
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    ob.data.uv_layers.active = ob.data.uv_layers[UV]
    bpy.context.scene.cycles.samples = 8
    return F.bake_image(img, [ob], UV, type='DIFFUSE', pass_filter={'COLOR'})


def bake(ob, out, size=4096, samples=64):
    os.makedirs(CACHE, exist_ok=True)
    F.cycles(8)
    np.save(os.path.join(CACHE, 'ck_col.npy'), _colour(ob, size).astype(np.float16))
    shade = [o for o in bpy.context.scene.objects if o.type == 'MESH' and not o.hide_render and not o.name.startswith(('pilot', 'screen_'))
             and not any(s.material and s.material.name.startswith(OPEN) for s in o.material_slots)]
    np.save(os.path.join(CACHE, 'ck_light.npy'), F.interior_light([ob], UV, shade, size // 2, samples).astype(np.float16))
    F.passes([ob], UV, CACHE, _attribute, size, size // 2, reach=0.0020)      # less than the plates are thick: edges, not faces
    colour, orm, lite = (os.path.join(out, n) for n in ('cockpit_atlas.jpg', 'cockpit_orm.png', 'cockpit_atlas_lite.jpg'))
    F.composite(CACHE, colour, orm, size, size // 4)
    small = bpy.data.images.load(colour, check_existing=False)
    small.scale(1024, 1024)
    small.filepath_raw, small.file_format = lite, 'JPEG'
    small.save()
    return colour, orm, lite


def finalize(ob, colour, orm):
    """One baked material on UV1, now the only UV map."""
    me = ob.data
    me.materials.clear()
    me.materials.append(F.material('ck_baked', colour, orm, 'UVMap'))
    me.polygons.foreach_set('material_index', [0] * len(me.polygons))
    me.uv_layers.remove(me.uv_layers['UVMap'])
    me.uv_layers[UV].name = 'UVMap'
    me.uv_layers.active = me.uv_layers['UVMap']


def _only(me, node):
    bm = bmesh.new()
    bm.from_mesh(me)
    tag = bm.faces.layers.int['ck_node']
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[tag] != node], context='FACES')
    bm.to_mesh(me)
    bm.free()
    for name in ('ck_art', 'ck_lite', 'ck_node', 'ck_props'):
        if name in me.attributes:
            me.attributes.remove(me.attributes[name])


def split(ob, interior, pivots):
    """The faces of every control become a node of their own, turning about its pivot."""
    nodes = {}
    for i, (name, at) in enumerate(pivots.items()):
        me = ob.data.copy()
        _only(me, i + 1)
        p = V(at)
        me.transform(Matrix.Translation(-p))
        me.name = name
        o = nodes[name] = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(o)
        o.parent, o.location = interior, p
    _only(ob.data, 0)
    for key in ('ck_art', 'ck_lite', 'ck_node'):
        if key in ob:
            del ob[key]
    bpy.context.view_layer.update()
    return nodes


def _turn(rows):
    """Rotation whose axes are the given directions of the drawing frame (right, ahead, up)."""
    r = np.array([to_blender(*x) for x in np.vstack([rows, np.zeros(3)])], float)
    return Matrix((r[:3] - r[3]).T.tolist()).to_quaternion()


def crew(nodes, interior, baked):
    """The pilot from the neck down, hands on the controls (blender/common/crew_kit.py); reclined with the seat."""
    import crew_chest
    import crew_dress
    from crew_kit import Crew
    c = Crew('flight')
    ahead = np.array((-1.0, 0.0, 0.0)) - CC.STICK_AXIS * -CC.STICK_AXIS[0]
    ahead /= np.linalg.norm(ahead)
    grip = _turn(np.array((np.cross(ahead, CC.STICK_AXIS), ahead, CC.STICK_AXIS)))
    arms = (('R', 'cockpit_stick', 'stick', CC.GRIP + CC.STICK_AXIS * 0.073, grip, (4.262, 0.312, 2.366)),
            ('L', 'cockpit_throttle', 'throttle', CC.HEAD + CC.HEAD_AXES[2] * 0.035 - CC.HEAD_AXES[1] * 0.003, _turn(CC.HEAD_AXES), (4.280, -0.314, 2.384)))
    for side, node, kind, at, turn, elbow in arms:
        wrist = c.hand(nodes[node], side, kind, at=V(at), turn=turn, elbow=V(elbow))
        c.sleeve(interior, side, wrist, V(elbow))
        c.upper_arm(interior, side, V(elbow), V((4.445, 0.205 if side == 'R' else -0.205, 2.590)))
    for side, sg in (('L', -1), ('R', 1)):
        knee = V((3.672, sg * 0.158, 2.200))
        c.thigh(interior, side, V((4.045, sg * 0.108, 2.162)), knee)
        ankle = c.boot(nodes['cockpit_pedal_' + side], side, at=V((3.219, sg * 0.120, 2.032)), turn=Matrix.Rotation(math.radians(68), 3, 'X').to_quaternion())
        c.shin(interior, side, knee, ankle)
    chest = crew_chest.build(c.parts['thigh_flight_R'].materials[0], Matrix.Translation(V((4.435, 0.0, 2.592))) @ Matrix.Rotation(math.radians(28), 4, 'X'),
                             Matrix.Translation(V((4.140, 0.0, 2.150))) @ Matrix.Rotation(math.radians(5), 4, 'X'))
    m = chest.matrix_world.copy()
    chest.parent, chest.matrix_basis = interior, interior.matrix_world.inverted() @ m
    bpy.context.view_layer.update()
    crew_dress.dress(interior, baked, CLOTH, tint=(0.42, 0.41, 0.43), knee_board='R')


def living(ob, interior, pivots):
    nodes = split(ob, interior, pivots)
    crew(nodes, interior, [ob, *nodes.values()])
    return nodes
