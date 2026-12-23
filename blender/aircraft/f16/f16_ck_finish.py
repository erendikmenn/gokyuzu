"""F-16C cockpit: bake of the joined mesh (blender/common/ck_finish.py), its material, the moving controls and the pilot in it.

    colour, orm, lite = bake(ck_main, tex_dir)      # needs UV1 (build.ck_uv1) and the face / corner attributes of build_interior
    finalize(ck_main, colour, orm)
    living(ck_main, interior, pivots)               # controls as nodes, hands on them, legs; after baking, they move"""
import math
import os
import random

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

import ck_finish as F
import f16_ck_controls as CC
import f16_ck_seat as CS
import f16_cockpit_layout as OLD                  # seat hip / back angle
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


def seat_frame():
    """The axes of the seat's back in the world: x right, y out of it, z up along it, from the hip point."""
    up, out = (math.sin(OLD.SEAT_BACK), 0.0, math.cos(OLD.SEAT_BACK)), (-math.cos(OLD.SEAT_BACK), 0.0, math.sin(OLD.SEAT_BACK))
    return Matrix.Translation(V(OLD.SEAT_HIP)) @ _turn(np.array(((0.0, 1.0, 0.0), out, up))).to_matrix().to_4x4()


def _place(o, interior):
    """Below the cabin, where it is."""
    m = o.matrix_world.copy()
    o.parent, o.matrix_basis = interior, interior.matrix_world.inverted() @ m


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
            ('L', 'cockpit_throttle', 'throttle', CC.HEAD + CC.HEAD_AXES[2] * 0.016 - CC.HEAD_AXES[1] * 0.011, _turn(CC.HEAD_AXES), (4.280, -0.314, 2.384)))
    joints = []
    for side, node, kind, at, turn, elbow in arms:
        wrist = c.hand(nodes[node], side, kind, at=V(at), turn=turn, elbow=V(elbow))
        c.sleeve(interior, side, wrist, V(elbow))
        ends = V(elbow), V((4.445, 0.205 if side == 'R' else -0.205, 2.590))
        joints.append((*ends, c.upper_arm(interior, side, *ends)))
    for side, sg in (('L', -1), ('R', 1)):
        knee = V((3.672, sg * 0.158, 2.200))
        c.thigh(interior, side, V((4.045, sg * 0.108, 2.162)), knee)
        ankle = c.boot(nodes['cockpit_pedal_' + side], side, at=V((3.219, sg * 0.120, 2.032)), turn=Matrix.Rotation(math.radians(68), 3, 'X').to_quaternion())
        c.shin(interior, side, knee, ankle)
    suit, spine = c.parts['thigh_flight_R'].materials[0], Matrix.Translation(V((4.435, 0.0, 2.592))) @ Matrix.Rotation(math.radians(28), 4, 'X')
    _place(crew_chest.build(suit, spine, Matrix.Translation(V((4.140, 0.0, 2.150))) @ Matrix.Rotation(math.radians(5), 4, 'X'), nod=0.22), interior)
    _place(crew_chest.shoulders(suit, spine, joints), interior)
    _place(CS.build(suit, seat_frame()), interior)
    bpy.context.view_layer.update()
    crew_dress.dress(interior, baked, CLOTH, tint=(0.56, 0.55, 0.56), knee_board='R')


EYE = (4.26, 0.0, 2.815)                          # eye_pilot (build.py)


def _heads():
    """Where the eyes can be: src/ui/camera.js turns the head about a neck 10 cm behind them and leans it to the side when
    looking far back; g and rumble move it by a few centimetres."""
    e, out = V(EYE), []
    for yaw in (0, 55, 100, 150):
        lean = 0.11 * min(1.0, max(0.0, (math.radians(yaw) - 1.3) / 1.3))
        for sg in (-1, 1) if yaw else (1,):
            for pitch in (-80, -58, -25, 25, 80):
                a, b = math.radians(yaw * sg), math.radians(pitch)
                out.append(e + Vector((0.1 * math.sin(a) * math.cos(b) + sg * lean, 0.1 * math.cos(a) * math.cos(b) - 0.1, 0.1 * math.sin(b))))
    out += [e + Vector(d) for d in ((0.04, 0, 0), (-0.04, 0, 0), (0, 0.04, 0), (0, -0.05, 0), (0, 0, 0.04), (0, 0, -0.04))]
    rnd = random.Random(16)
    return out + [p + Vector([rnd.uniform(-0.022, 0.022) for _ in range(3)]) for p in out]


def cull(ob, interior):
    """What the pilot never sees of the cabin goes: the game's depth buffer is logarithmic, so a hidden layer in front of the eye
    costs as much as the visible one. Large faces are cut into cells of 4 cm for it and joined again."""
    from mathutils.bvhtree import BVHTree
    me, mw, heads = ob.data, ob.matrix_world, _heads()
    n0 = np.empty(len(me.loops) * 3, np.float32)
    me.corner_normals.foreach_get('vector', n0)
    me.attributes.new('n0', 'FLOAT_VECTOR', 'CORNER').data.foreach_set('vector', n0)
    bm = bmesh.new()
    bm.from_mesh(me)
    before = len(bm.faces)
    for _ in range(6):
        long = [e for e in bm.edges if e.calc_length() > 0.04]
        if not long:
            break
        bmesh.ops.triangulate(bm, faces=[f for f in {f for e in long for f in e.link_faces} if len(f.verts) > 4])
        bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if e.calc_length() > 0.04], cuts=1, use_grid_fill=True)
    pts, polys = [mw @ v.co for v in bm.verts], []
    bm.verts.index_update()
    polys += [[v.index for v in f.verts] for f in bm.faces]
    for o in interior.children_recursive:
        if o.name.startswith(('crew_chest', 'crew_thigh', 'crew_seat', 'crew_shoulders')):
            n = len(pts)
            pts += [o.matrix_world @ v.co for v in o.data.vertices]
            polys += [[n + i for i in p.vertices] for p in o.data.polygons]
    tree, turn, seen = BVHTree.FromPolygons(pts, polys), mw.to_3x3(), set()

    def clear(p, e):
        d, left = (e - p).normalized(), (e - p).length - 0.12            # (the near plane, 5 cm, cuts what is closer; more at the edge of the view)
        while left > 0:
            hit, no, _, far = tree.ray_cast(p, d, left)
            if hit is None:
                return True
            if no.dot(d) > 0:                         # its front hides p; backs are not drawn
                return False
            p, left = hit + d * 1e-4, left - far - 1e-4
        return True
    for f in bm.faces:
        c, no = mw @ f.calc_center_median(), (turn @ f.normal).normalized()
        eyes = [e for e in heads if (e - c).dot(no) > 0.0]
        if not eyes:
            continue
        q = [pts[v.index] for v in f.verts]
        at = [c] + [c.lerp(a, 0.97) for a in q]
        for a, b in zip(q[1:], q[2:]):                # a sample every 5 mm
            u, v = a - q[0], b - q[0]
            n = math.ceil(max(u.length, v.length, (a - b).length) / 0.005)
            at += [q[0] + u * ((i + 0.33) / n) + v * ((k + 0.33) / n) for i in range(n) for k in range(n - i)] if n > 1 else []
        if any(clear(p + no * 2e-4, e) for p in at for e in eyes):
            seen.add(f)
    seen |= {g for f in seen for v in f.verts for g in v.link_faces}        # and what lies round it: slits narrower than the samples
    gone = [f for f in bm.faces if f not in seen]
    bmesh.ops.delete(bm, geom=gone, context='FACES')
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(0.2), use_dissolve_boundaries=False, verts=bm.verts[:], edges=bm.edges[:], delimit={'UV', 'SHARP'})
    print(f'[f16] cabin: {before} faces, {len(bm.faces)} after the hidden ones went', flush=True)
    bm.to_mesh(me)
    bm.free()
    n0 = np.empty(len(me.loops) * 3, np.float32)
    me.attributes['n0'].data.foreach_get('vector', n0)
    me.attributes.remove(me.attributes['n0'])
    me.normals_split_custom_set((n0.reshape(-1, 3) / np.maximum(1e-9, np.linalg.norm(n0.reshape(-1, 3), axis=1))[:, None]).tolist())


def living(ob, interior, pivots):
    nodes = split(ob, interior, pivots)
    CS.strip(ob, seat_frame())
    crew(nodes, interior, [ob, *nodes.values()])
    cull(ob, interior)
    return nodes
