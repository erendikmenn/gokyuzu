"""Target models -> src/targets/models/targets.glb (whole) and targets-hurt.glb (damaged; each one material, one texture) and test renders in renders/targets/ (not in git).

    /Applications/Blender.app/Contents/MacOS/Blender -b -P blender/targets/build.py -- [--renders [name,name,...]]

Every thing has four models: <name>, <name>_hurt (damaged) and a coarse copy of each for afar (_lod); the platform is never damaged. radar_dish turns on the whole radar.
"""
import json
import os
import struct
import sys

import bmesh
import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, '..', 'weapons'), os.path.join(HERE, '..', 'common')]
import atlas  # noqa: E402

atlas.SIZE = SIZE = 512
from parts import Part  # noqa: E402
import targets as TG  # noqa: E402
from util import REPO, add_sun, reset_scene, setup_cycles  # noqa: E402

OUT = os.path.join(REPO, 'renders', 'targets')


def material(A):
    a = A.image()
    im = bpy.data.images.new('targets', SIZE, SIZE, alpha=False)
    rgba = np.ones((SIZE, SIZE, 4), np.float32)
    rgba[..., :3] = a.astype(np.float32) / 255
    im.pixels.foreach_set(rgba.ravel())
    im.update()
    os.makedirs(OUT, exist_ok=True)
    im.filepath_raw, im.file_format = os.path.join(OUT, 'atlas.png'), 'PNG'
    im.save()
    im.pack()
    m = bpy.data.materials.new('targets')
    m.use_nodes = True
    m.use_backface_culling = False                         # the skins are thin: seen from inside too
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    t, c, x = nt.nodes.new('ShaderNodeTexImage'), nt.nodes.new('ShaderNodeVertexColor'), nt.nodes.new('ShaderNodeMix')
    t.image, c.layer_name = im, 'Color'
    x.data_type, x.blend_type = 'RGBA', 'MULTIPLY'
    x.inputs['Factor'].default_value = 1.0
    socket = lambda list_, name: [s for s in list_ if s.name == name and s.type == 'RGBA'][0]
    nt.links.new(t.outputs['Color'], socket(x.inputs, 'A'))
    nt.links.new(c.outputs['Color'], socket(x.inputs, 'B'))
    nt.links.new(socket(x.outputs, 'Result'), b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.68
    b.inputs['Metallic'].default_value = 0.0
    return m


def shade(o, burn, floor, reach, least):
    """Soot, and the dark of corners (ambient occlusion, `least` in the darkest), both into the vertex colours. Open skins get their normals
    on the side that is more in the open: shadows are drawn by the normal, whichever side is seen."""
    me = o.data
    col = me.color_attributes['Color']
    n = len(me.loops)
    c = np.empty(n * 4, np.float32)
    col.data.foreach_get('color', c)
    c = c.reshape(n, 4)
    if burn:
        for li, loop in enumerate(me.loops):
            v = me.vertices[loop.vertex_index].co
            c[li] = burn((v.x, -v.y, v.z), tuple(c[li]))
    ao = me.color_attributes.new('AO', 'FLOAT_COLOR', 'CORNER')
    me.color_attributes.active_color = ao
    sc = bpy.context.scene
    ground = None
    if floor:
        bpy.ops.mesh.primitive_plane_add(size=300, location=(0, 0, -0.02))
        ground = bpy.context.object
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    def bake():
        bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
        a, vert = np.empty(n * 4, np.float32), np.empty(n, np.int32)
        me.color_attributes['AO'].data.foreach_get('color', a)
        me.loops.foreach_get('vertex_index', vert)
        face = np.repeat(np.arange(len(me.polygons)), [f.loop_total for f in me.polygons])
        return a[::4], np.lexsort((vert, face))
    # thin skins are seen from both sides: the lighter one counts (flipping turns the corners of a face round, so they are matched by point)
    def sides(far):
        sc.world.light_settings.distance = far
        one, at = bake()
        me.flip_normals()
        two, to = bake()
        me.flip_normals()
        other = one.copy()
        other[at] = two[to]
        return one, other
    a = np.maximum(*sides(reach))[:, None]
    one, other = sides(1000)                               # (a far look: the inside of a wide tank is not in the open)
    c[:, :3] *= least + (1 - least) * np.clip(a, 0, 1) ** 0.8
    me.color_attributes['Color'].data.foreach_set('color', c.ravel())
    me.color_attributes.remove(me.color_attributes['AO'])
    me.color_attributes.active_color = me.color_attributes['Color']
    if ground:
        bpy.data.objects.remove(ground)
    face = np.repeat(np.arange(len(me.polygons)), [f.loop_total for f in me.polygons])
    more = np.bincount(face, other - one) / np.bincount(face) - [0.1 * f.normal.z for f in me.polygons]      # (equal: up)
    more *= [f.area for f in me.polygons]
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    left, turn = set(range(len(bm.faces))), []
    while left:
        piece, todo = [], [left.pop()]
        while todo:
            piece.append(todo.pop())
            for e in bm.faces[piece[-1]].edges:
                for f in e.link_faces:
                    if f.index in left:
                        left.discard(f.index)
                        todo.append(f.index)
        if more[piece].sum() > 0 and any(len(e.link_faces) == 1 for i in piece for e in bm.faces[i].edges):      # (a closed body has its outside)
            turn += [bm.faces[i] for i in piece]
    bmesh.ops.reverse_faces(bm, faces=turn)
    bm.to_mesh(me)
    bm.free()


def build():
    A = atlas.Atlas()
    u, v, w, h = A.pattern(16, 16, lambda x, y: x * 0 + 1)
    Part.blank = TG.Part.blank = (u + w / 2, v + h / 2)
    T = TG.cells(A, atlas._noise)
    m, out = material(A), {}
    sc = setup_cycles(24)
    sc.world = bpy.data.worlds.new('dark')
    made = [(name + hurt + lod, *make(not lod, bool(hurt), T)) for name, make in TG.TARGETS.items() for hurt in (('',) if name in TG.WHOLE_ONLY else ('', '_hurt')) for lod in ('', '_lod')]
    made += [('radar_dish' + lod, TG.dish(not lod, False, T), None) for lod in ('', '_lod')]
    for name, shape, burn in made:
        o = out[name] = shape.object(name, m)
        for other in out.values():
            other.hide_render = other is not o
        big = max(o.dimensions)
        shade(o, burn, not name.startswith(('ship', 'drone', 'radar_dish', 'platform')), min(4.0, big / 6), 0.8 if name.startswith('drone') else 0.66 if name.endswith('_lod') else 0.42)
        o.data.calc_loop_triangles()
        P = np.array([q.co for q in o.data.vertices])
        lo, hi = P.min(0), P.max(0)
        print(f'{name:16} {len(o.data.loop_triangles):6} tris  {hi[0] - lo[0]:6.2f} wide {hi[1] - lo[1]:6.2f} long  {lo[2]:6.2f} .. {hi[2]:5.2f} high')
    return out


def export(objs, file):
    path = os.path.join(REPO, 'src', 'targets', 'models', file)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs.values():
        o.hide_render = False
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_texcoords=True, export_image_format='JPEG', export_jpeg_quality=88,
                              export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_animations=False, export_apply=True)
    small(path)
    print('wrote', path, os.path.getsize(path) // 1024, 'KB')


def small(path):
    """The same file with normals and colours in bytes, texture places in shorts (KHR_mesh_quantization, which three.js reads by itself)."""
    d = open(path, 'rb').read()
    n = struct.unpack('<I', d[12:16])[0]
    g, old = json.loads(d[20:20 + n]), d[28 + n:]
    size = {5121: 1, 5123: 2, 5125: 4, 5126: 4}
    wide = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
    kind = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
    role = {i: k for m in g['meshes'] for p in m['primitives'] for k, i in p['attributes'].items()}
    new, views = bytearray(), []

    def put(raw, **more):
        views.append({'buffer': 0, 'byteOffset': len(new), 'byteLength': len(raw), **more})
        new.extend(raw + b'\0' * (-len(raw) % 4))
        return len(views) - 1
    for i, a in enumerate(g['accessors']):
        v, w = g['bufferViews'][a['bufferView']], wide[a['type']]
        assert 'byteStride' not in v or v['byteStride'] == w * size[a['componentType']]
        at = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        x = np.frombuffer(old, kind[a['componentType']], a['count'] * w, at).reshape(-1, w)
        k = role.get(i, '')
        if k == 'NORMAL':
            x, a['componentType'], a['normalized'] = np.pad(np.round(x * 127).astype(np.int8), ((0, 0), (0, 1))), 5120, True
        elif k.startswith('TEXCOORD'):
            x, a['componentType'], a['normalized'] = np.round(np.clip(x, 0, 1) * 65535).astype(np.uint16), 5123, True
        elif k.startswith('COLOR'):
            top = {np.dtype(np.uint16): 65535, np.dtype(np.float32): 1}[x.dtype]
            x, a['componentType'], a['normalized'] = np.round(np.clip(x / top, 0, 1) * 255).astype(np.uint8), 5121, True
        for m in ('min', 'max'):
            if k != 'POSITION':
                a.pop(m, None)
        a.pop('byteOffset', None)
        a['bufferView'] = put(x.tobytes(), **({'byteStride': x.itemsize * x.shape[1], 'target': 34962} if k else {'target': 34963}))
    for im in g['images']:
        v = g['bufferViews'][im['bufferView']]
        im['bufferView'] = put(old[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']])
    g['bufferViews'], g['buffers'] = views, [{'byteLength': len(new)}]
    for k in ('extensionsUsed', 'extensionsRequired'):
        g[k] = sorted({*g.get(k, []), 'KHR_mesh_quantization'})
    j = json.dumps(g, separators=(',', ':')).encode()
    j += b' ' * (-len(j) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sIIII', b'glTF', 2, 28 + len(j) + len(new), len(j), 0x4E4F534A) + j + struct.pack('<II', len(new), 0x004E4942) + new)


def renders(objs, only):
    """Whole and damaged next to each other, from the front quarter above."""
    from mathutils import Vector
    sc = setup_cycles(48, width=1800, height=900)
    w = bpy.data.worlds.new('studio')
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.62, 0.70, 0.80, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = 0.7
    add_sun(42, 215, 3.2, 1.0)
    bpy.ops.mesh.primitive_plane_add(size=3000, location=(0, 0, 0))
    floor = bpy.context.object
    g = bpy.data.materials.new('floor')
    g.use_nodes = True
    g.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.9
    floor.data.materials.append(g)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.lens, cam.data.clip_end = 60, 5000
    for o in objs.values():
        o.hide_render = True
    for name in only or TG.TARGETS:
        d = max(objs[name].dimensions)
        floor.location.z = -2 if name == 'drone' else 0
        g.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.03, 0.08, 0.11, 1) if name in ('ship', 'platform') else (0.20, 0.17, 0.12, 1)
        shots = []
        for i, k in enumerate(('',) if name in TG.WHOLE_ONLY else ('', '_hurt')):
            side = (i - 0.5) * d * 1.12
            for part in [name + k] + (['radar_dish'] if name == 'radar' and not k else []):
                o = bpy.data.objects.new('shot', objs[part].data)
                sc.collection.objects.link(o)
                o.location = (side, 0, TG.TOWER if part == 'radar_dish' else 0)
                shots.append(o)
        for view, (ax, ay, az) in {'': (0.9, 1.35, 0.85), '_2': (-1.3, -1.1, 0.55)}.items():
            at = Vector((ax, ay, az)).normalized() * d * 3.3
            cam.location = at
            cam.rotation_euler = (Vector((0, 0, d * 0.05)) - at).to_track_quat('-Z', 'Y').to_euler()
            sc.render.filepath = os.path.join(OUT, name + view + '.png')
            bpy.ops.render.render(write_still=True)
        for o in shots:
            bpy.data.objects.remove(o)


reset_scene()
objs = build()
export({k: o for k, o in objs.items() if '_hurt' not in k}, 'targets.glb')
export({k: o for k, o in objs.items() if '_hurt' in k}, 'targets-hurt.glb')
if '--renders' in sys.argv:
    i = sys.argv.index('--renders') + 1
    renders(objs, sys.argv[i].split(',') if i < len(sys.argv) and not sys.argv[i].startswith('--') else None)
