"""Cloth on the crew of a cockpit (crew_kit.py): weave and creases, seams, cuffs, knee board, and shade where arms and legs meet
the cabin. The kit's parts carry one flat colour each; from the pilot's own eye they read as balloons.

    import crew_dress
    crew_dress.dress(objs['interior'], [objs['ck_main'], ...], cloth_png, tint=(.5, .5, .5), knee_board='R')

After crew_kit has posed everything, before the export. The parts keep the one material 'crew' and equal attributes: they stay
one draw (src/aircraft/cockpit-parts.js)."""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

import ck_finish as F

TILE = 0.17                                      # metres covered by the cloth tile
PLAIN = (0.502, 0.627)                           # an even spot of it, as bright as its mean
LIMB = ('sleeve', 'crew_upper', 'crew_thigh')    # these run along their own +Y


def crew_parts(root):
    return [o for o in root.children_recursive if o.type == 'MESH' and o.data.materials and o.data.materials[0].get('crew_kit')]


class _Skin:
    """Finds the surface of a limb: distance from the limb's axis at (y, angle)."""

    def __init__(self, me):
        bm = bmesh.new()
        bm.from_mesh(me)
        self.tree = BVHTree.FromBMesh(bm)
        co = np.array([v.co for v in me.vertices])
        self.y0, self.y1 = co[:, 1].min(), me.get('end', co[:, 1].max())             # (the shoulder may have been cut: crew_chest.shoulders)
        self.axis = lambda y: self._axis(co, y)
        bm.free()

    @staticmethod
    def _axis(co, y):
        near = co[np.abs(co[:, 1] - y) < 0.03]
        c = (near.min(0) + near.max(0)) / 2 if len(near) else co.mean(0)
        return Vector((c[0], y, c[2]))

    def at(self, y, a, out=0.0):
        c = self.axis(y)
        d = Vector((math.cos(a), 0, math.sin(a)))
        hit = self.tree.ray_cast(c + d * 0.25, -d, 0.25)
        return (hit[0] if hit[0] else c + d * 0.05) + d * out


class _Add:
    """New faces with a colour of their own in the part's mesh (local axes)."""

    def __init__(self, me):
        self.bm = bmesh.new()
        self.bm.from_mesh(me)
        self.col = self.bm.loops.layers.color.get('Color') or self.bm.loops.layers.color.new('Color')

    def grid(self, rows, colour, closed=False):
        v = [[self.bm.verts.new(p) for p in r] for r in rows]
        n = len(rows[0])
        for a, b in zip(v[:-1], v[1:]):
            for j in range(n if closed else n - 1):
                f = self.bm.faces.new((a[j], b[j], b[(j + 1) % n], a[(j + 1) % n]))
                f.smooth = True
                for l in f.loops:
                    l[self.col] = (*colour, 1)

    def box(self, m, size, colour):
        r = bmesh.ops.create_cube(self.bm, size=1, matrix=m @ Matrix.Diagonal((*size, 1)))
        for f in {f for v in r['verts'] for f in v.link_faces}:
            for l in f.loops:
                l[self.col] = (*colour, 1)

    def done(self, me):
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        self.bm.to_mesh(me)
        self.bm.free()


def _band(add, skin, y, width, colour, proud=0.0024, n=26):
    """Strap or cuff round a limb, with rounded edges."""
    prof = [(-width / 2, 0.0002), (-width / 2, proud * 0.8), (-width / 2 + 0.0016, proud), (width / 2 - 0.0016, proud), (width / 2, proud * 0.8), (width / 2, 0.0002)]
    add.grid([[skin.at(y + dy, a, d) for a in np.linspace(0, math.tau, n, endpoint=False)] for dy, d in prof], colour, True)


def _seam(add, skin, a0, y0, y1, colour, width=1.0, step=0.0105):
    rows = []
    for y in np.linspace(y0, y1, round((y1 - y0) / step)):           # closer than the creases, or they swallow it
        a = a0 + 0.10 * math.sin(9 * y)
        r = skin.at(y, a, 0.0009)
        t = Vector((-math.sin(a), 0, math.cos(a)))
        o = Vector((math.cos(a), 0, math.sin(a)))
        t *= width
        rows.append([r - t * 0.0042, r - t * 0.0022 + o * 0.0013, r - t * 0.0004 + o * 0.0004, r + t * 0.0004 + o * 0.0004, r + t * 0.0022 + o * 0.0013, r + t * 0.0042])
    add.grid(rows, colour)


def _knee_board(add, ob, skin, y):
    """Black board with a card, a clip and its strap, flat on the thigh."""
    _band(add, skin, y, 0.036, (0.012, 0.013, 0.013), 0.0032)
    up = ob.matrix_world.to_3x3().inverted() @ Vector((0, 0, 1))
    a = math.atan2(up.z, up.x)
    o = Vector((math.cos(a), 0, math.sin(a)))
    p = skin.at(y, a, 0.009)
    m = Matrix((Vector((0, 1, 0)).cross(o), Vector((0, 1, 0)), o)).transposed().to_4x4()
    at = lambda dx, dy, dz: Matrix.Translation(p + m.to_3x3() @ Vector((dx, dy, dz))) @ m
    add.box(at(0, 0, 0), (0.118, 0.172, 0.006), (0.014, 0.015, 0.015))
    add.box(at(0, -0.006, 0.0036), (0.100, 0.146, 0.0012), (0.36, 0.355, 0.32))
    add.box(at(0, 0.079, 0.006), (0.060, 0.016, 0.007), (0.22, 0.23, 0.23))
    for k in range(9):                                            # printed lines and boxes of the card
        w = (0.084, 0.060, 0.076, 0.084, 0.050, 0.080, 0.066, 0.084, 0.040)[k]
        add.box(at(-(0.084 - w) / 2, 0.050 - k * 0.0145, 0.0044), (w, 0.0018 if k % 3 else 0.0042, 0.0010), (0.13, 0.135, 0.14) if k != 3 else (0.24, 0.07, 0.06))


def _uvs(o, limb):
    me = o.data
    if 'cloth' in me.uv_layers:                                   # brings its own (crew_chest.shoulders)
        return
    uv = me.uv_layers.new(name='cloth')
    co = np.array([v.co for v in me.vertices])
    out = np.empty((len(me.loops), 2), np.float32)
    shift = (sum(map(ord, o.name)) % 97) / 97
    bare = me.attributes.get('plain')                             # faces without a weave (crew_seat.py)
    if limb:
        c = (co.min(0) + co.max(0)) / 2
        if o.name == 'crew_chest':                                # hose and lap reach out ahead and to one side: the middle of the
            c[:] = 0                                              # box lies on the collar, where the weave folded into zigzags
        turns = max(1, round(math.pi * (np.ptp(co[:, 0]) + np.ptp(co[:, 2])) / 2 / TILE))
        ang = np.arctan2(co[:, 2] - c[2], co[:, 0] - c[0]) / math.tau
    for p in me.polygons:
        vs = [me.loops[i].vertex_index for i in p.loop_indices]
        if limb:
            a = ang[vs]
            a = np.where(a - a[0] > 0.5, a - 1, np.where(a - a[0] < -0.5, a + 1, a))
            q = np.stack([a * turns, co[vs, 1] / TILE], 1)
        else:
            n = np.abs(np.array(p.normal))
            ax = int(np.argmax(n * (1, 0.8, 1)))
            q = np.delete(co[vs], ax, 1) / (TILE * 0.62)
        out[list(p.loop_indices)] = PLAIN if bare is not None and bare.data[p.index].value else q + shift
    uv.data.foreach_set('uv', out.ravel())
    if bare is not None:
        me.attributes.remove(bare)


def _shade(parts, occluders, reach):
    """Occlusion by the cabin and by the other limbs, into the vertex colours."""
    sc = bpy.context.scene
    F.cycles(24)
    m = bpy.data.materials.new('crew_ao')
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    ao, em, out = (nt.nodes.new(t) for t in ('ShaderNodeAmbientOcclusion', 'ShaderNodeEmission', 'ShaderNodeOutputMaterial'))
    ao.inputs['Distance'].default_value, ao.samples = reach, 24
    nt.links.new(ao.outputs['AO'], em.inputs['Color'])
    nt.links.new(em.outputs[0], out.inputs['Surface'])
    bpy.ops.object.select_all(action='DESELECT')
    before = {}
    for o in parts:
        a = o.data.color_attributes.new('ao', 'FLOAT_COLOR', 'CORNER')
        o.data.color_attributes.active_color = a
        before[o.name] = o.data.materials[0]
        o.data.materials[0] = m
        o.select_set(True)
    hidden = [o for o in bpy.data.objects if o.type == 'MESH' and not o.hide_render and o not in parts and o not in occluders]
    for o in hidden:
        o.hide_render = True
    bpy.context.view_layer.objects.active = parts[0]
    sc.render.bake.target = 'VERTEX_COLORS'

    def read(o):
        v = np.empty(len(o.data.loops) * 4, np.float32)
        o.data.color_attributes['ao'].data.foreach_get('color', v)
        return v.reshape(-1, 4)
    F.bake_filled('crew_ao', 0.7, lambda: np.concatenate([read(o) for o in parts]), type='EMIT')
    sc.render.bake.target = 'IMAGE_TEXTURES'
    for o in hidden:
        o.hide_render = False
    for o in parts:
        me = o.data
        me.materials[0] = before[o.name]
        n = len(me.loops)
        ao = read(o)[:, 0]
        # one value per vertex: a corner's own sample is noisy
        idx = np.empty(n, np.int32)
        me.loops.foreach_get('vertex_index', idx)
        s, c = np.bincount(idx, ao, len(me.vertices)), np.maximum(1, np.bincount(idx, minlength=len(me.vertices)))
        ao = (s / c)[idx]
        me.color_attributes.remove(me.color_attributes['ao'])
        col = me.color_attributes['Color']
        x = np.empty(n * 4, np.float32)
        col.data.foreach_get('color', x)
        x = x.reshape(n, 4)
        # rings inside a sleeve and the bottoms of seams are black: no smear out of them
        low = 0.72 if o.name.startswith(('crew_upper', 'crew_shoulders')) else 0.48 if o.name.startswith('crew_seat') else 0.30
        x[:, :3] *= (low + (1 - low) * np.clip(ao, 0, 1) ** 1.2)[:, None]
        col.data.foreach_set('color', x.ravel())
        me.color_attributes.active_color = col


def _material(mat, cloth):
    nt = mat.node_tree
    p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    paint = next(n for n in nt.nodes if n.type == 'VERTEX_COLOR')
    uv, tx, mix = nt.nodes.new('ShaderNodeUVMap'), nt.nodes.new('ShaderNodeTexImage'), nt.nodes.new('ShaderNodeMix')
    uv.uv_map = 'cloth'
    tx.image = bpy.data.images.load(cloth, check_existing=True)
    mix.data_type, mix.blend_type = 'RGBA', 'MULTIPLY'
    mix.inputs[0].default_value = 1.0
    nt.links.new(uv.outputs['UV'], tx.inputs['Vector'])
    nt.links.new(tx.outputs['Color'], mix.inputs[6])
    nt.links.new(paint.outputs['Color'], mix.inputs[7])
    nt.links.new(mix.outputs[2], p.inputs['Base Color'])
    p.inputs['Roughness'].default_value = 0.92


def _corner_colours(me):
    """Vertex colours as the kit has them: bytes, one per corner, called 'Color'."""
    a = me.color_attributes['Color'] if 'Color' in me.color_attributes else me.color_attributes[0]
    if a.domain == 'CORNER' and a.data_type == 'BYTE_COLOR' and a.name == 'Color':
        return a
    v = np.empty(len(a.data) * 4, np.float32)
    a.data.foreach_get('color', v)
    v = v.reshape(-1, 4)
    if a.domain == 'POINT':
        idx = np.empty(len(me.loops), np.int32)
        me.loops.foreach_get('vertex_index', idx)
        v = v[idx]
    me.color_attributes.remove(a)
    a = me.color_attributes.new('Color', 'BYTE_COLOR', 'CORNER')
    a.data.foreach_set('color', v.ravel())
    me.color_attributes.active_color = a
    return a


def dress(root, occluders, cloth, tint=(0.5, 0.5, 0.5), knee_board='', reach=0.16):
    parts = crew_parts(root)
    if not parts:
        return
    for o in parts:
        me = o.data
        limb = o.name.startswith(LIMB)
        col = _corner_colours(me)
        n = len(me.loops)
        x = np.empty(n * 4, np.float32)
        col.data.foreach_get('color', x)
        x = x.reshape(n, 4)
        x[:, :3] *= tint
        col.data.foreach_set('color', x.ravel())
        if limb:
            cloth_c = np.median(x[:, :3], 0)
            dark, skin = tuple(cloth_c * 0.62), _Skin(me)
            shade = lambda k: tuple((cloth_c * k) ** (1 / 2.2))           # bmesh takes byte colours as sRGB values
            add = _Add(me)
            y0, y1 = skin.y0 + 0.02, skin.y1 - 0.02
            if o.name.startswith('crew_thigh'):
                y1 = min(y1, 0.46)
            upper = o.name.startswith('crew_upper')
            for a in (0.15, math.pi / 2, math.pi + 0.15) if upper else (0.15, math.pi + 0.15):
                _seam(add, skin, a, y0, skin.y1 - 0.09 if upper else y1, shade(0.34), 0.6 if upper else 1.0)      # (close to the eye; the shoulder closes there)
            if upper:                                             # elbow patch and yoke: piped edges
                for y in (skin.y0 + 0.075, skin.y0 + 0.165, skin.y1 - 0.09):
                    _band(add, skin, y, 0.0062, shade(1.5), 0.0022)
            if o.name.startswith('sleeve_') and 'foot' not in o.name:
                _band(add, skin, skin.y1 - 0.045, 0.026, dark, 0.0030)
            if o.name.startswith('crew_thigh'):
                for y in (0.20,) if o.name.endswith(knee_board or '-') else (0.125, 0.31):
                    if y == 0.20:
                        _knee_board(add, o, skin, 0.235)
                    else:
                        _band(add, skin, y, 0.022, dark, 0.0022)
            add.done(me)
            if 'end' in me:
                del me['end']
        _uvs(o, limb or o.name == 'crew_chest')
    _shade(parts, list(occluders), reach)
    _material(parts[0].data.materials[0], cloth)
