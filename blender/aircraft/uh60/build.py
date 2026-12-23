"""UH-60M Black Hawk — Blender 5.2 headless build.

    Blender -b -P blender/aircraft/uh60/build.py -- [--preview DIR] [--notex] [--save] [--noexport]
    Blender -b -P blender/aircraft/uh60/build.py -- --cockpit airframe.blend [--outdir DIR]      only the cockpit file

Builds the exterior, rotor system, cockpit/cabin interior, bakes the hull texture atlas, exports
assets/aircraft/uh60/uh60.glb and uh60_lod.glb. Design frame G (see lib.py); the root empty 'uh60' offsets by -CG.
"""
import os
import sys
import json
import math
import struct
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, '..', '..', 'common'))

import bpy
import numpy as np
from mathutils import Vector, Matrix, Euler

import util
import lib
import hull
import mats
import openings
import rotor
import details
import fairings
import interior
import lite
import parts
import aircrew
import ibake
import finish
import bake
import subprocess
import tempfile

REPO = util.REPO
OUT_DIR = os.path.join(REPO, 'assets', 'aircraft', 'uh60')
CG = (0.0, -0.35, 1.55)          # centre of gravity in G (0.35 m aft of the mast, 1.55 m above the ground)
EYE_PILOT = (0.52, 2.72, 1.87)   # right seat (pilot in command): ~0.8 m above the seat pan, ~0.85 m behind the panel
EYE_COPILOT = (-0.52, 2.72, 1.87)

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def arg(name, default=None):
    if name in ARGS:
        i = ARGS.index(name)
        if i + 1 < len(ARGS) and not ARGS[i + 1].startswith('--'):
            return ARGS[i + 1]
        return True
    return default


def log(*a):
    print('[uh60]', *a, flush=True)


if arg('--outdir'):               # test builds export elsewhere (the game keeps loading assets/aircraft/uh60)
    OUT_DIR = os.path.abspath(arg('--outdir'))


def reparent_G(child, parent, G):
    """Parent 'child' under 'parent' so that the child's G-frame placement is preserved.
    G: dict object -> G-frame matrix (matrix_basis before parenting). Root children keep their G matrix."""
    child.parent = parent
    child.matrix_parent_inverse = Matrix.Identity(4)
    if parent.name == 'uh60':
        child.matrix_basis = G[child]
    else:
        child.matrix_basis = G[parent].inverted() @ G[child]


def build_exterior(M, root):
    P = {}
    fuse = hull.build_fuselage(M['hull'])
    fuse.data.materials.append(M['int_wall'])
    fuse.data.materials.append(M['rim'])
    op = openings.cut_openings(fuse, M)
    P['fuselage'] = fuse
    P['doghouse'] = hull.build_doghouse(M['hull'])
    for s in (1, -1):
        P[f'nacelle_{s}'] = hull.build_nacelle(s, M['hull'])
        h = hull.build_hirss(s, M['hull'], M['soot'])
        P[f'hirss_{s}'] = h
    P['pylon'] = hull.build_pylon(M['hull'])
    P['shaft_cover'] = hull.build_shaft_cover(M['hull'])
    stab = hull.build_stabilator(M['hull'])
    lib.set_origin(stab, hull.STAB_HINGE)
    for k in ('fuselage', 'doghouse', 'nacelle_1', 'nacelle_-1', 'hirss_1', 'hirss_-1', 'pylon', 'shaft_cover'):
        P[k].parent = root
    stab.parent = root
    P['stab'] = stab
    P['fairings'] = fairings.build_fairings(M, root)

    # doors: pivots
    G = {}
    for name, d in op['doors'].items():
        bb = [d.matrix_world @ Vector(c) for c in d.bound_box]
        if name.startswith('door_cabin'):
            c = sum(bb, Vector()) / 8
            lib.set_origin(d, c)
        else:
            side = 1 if name == 'door_pilot' else -1
            xs = hull.fuse_halfwidth_at(3.55, 1.30)
            lib.set_origin(d, (side * xs, 3.55, 1.30))
        G[d] = d.matrix_basis.copy()
        d.parent = root
        P[name] = d
    for g, door in op['glass']:
        G[g] = g.matrix_basis.copy()
        if door is not None:
            reparent_G(g, door, G)
        else:
            g.parent = root
    P['glass'] = [g for g, _ in op['glass']]
    return P


SLIM = {'fuselage': 2.0, 'fairings': 6.0, 'stab': 4.0, 'pylon': 4.0}      # deg, angle under which neighbouring faces merge
NOSE = (lambda p: p.y > 2.7 and p.z < 1.45, 0.8)
STATIC = ('doghouse', 'nacelle_1', 'nacelle_-1', 'hirss_1', 'hirss_-1', 'pylon', 'shaft_cover', 'fairings')
DOORS = ('door_cabin_L', 'door_cabin_R', 'door_pilot', 'door_copilot')


def merge_static(M, P, root):
    """One mesh for everything of the skin that never moves, one for its panes: a draw call each. Every door is a mesh
    with its panes: the cabin doors slide, the crew doors swing about the vertical through their origin."""
    own = {n: [g for g in P['glass'] if g.parent is P[n]] for n in DOORS}
    fixed = [g for g in P['glass'] if not any(g in v for v in own.values())]
    skins = [P[k] for k in STATIC]
    for o in skins + fixed:
        lib.apply_transform(o)
    for n in ('door_pilot', 'door_copilot'):
        d = P[n]
        fit = fairings.door_fittings(1 if n == 'door_pilot' else -1, M['hull'])
        for o in fit:
            o.parent = root
        bpy.context.view_layer.update()
        lib.join([d] + fit, n)
    for o in skins + [P['fuselage'], P['stab']] + [P[n] for n in DOORS]:
        n = lib.tri_count(o)
        openings.slim(o, SLIM.get(o.name, 3.0), fine=NOSE if o.name == 'fuselage' else None)
        log('slim', o.name, n, '->', lib.tri_count(o))
    for g in P['glass']:
        openings.slim(g, 4.0)
    for o in skins + [P['fuselage']] + [P[n] for n in DOORS]:
        for s in o.material_slots:                     # jambs of the openings: in the skin's atlas (texgen paints the seals)
            if s.material == M['rim']:
                s.material = M['hull']
    lib.join([P['fuselage']] + skins, 'fuselage')
    lib.join(fixed, 'glass_fixed')
    for n, panes in own.items():
        for g in panes[1:]:
            g.data.transform(panes[0].matrix_basis.inverted() @ g.matrix_basis)
            g.matrix_basis = panes[0].matrix_basis
        lib.join(panes, f'glass_{n}')


def build_all(M):
    root = lib.empty('uh60', loc=(-CG[0], -CG[1], -CG[2]))
    P = build_exterior(M, root)
    merge_static(M, P, root)
    rot, blades, blur, sw = rotor.build_main_rotor(M, root)
    tr, tblades, tblur = rotor.build_tail_rotor(M, root)
    details.build_details(M, root)
    # contract empties
    lib.empty('eye_pilot', EYE_PILOT, parent=root)
    lib.empty('eye_copilot', EYE_COPILOT, parent=root)
    lib.empty('engine_1', (-hull.NAC_X, -0.25, hull.NAC_Z), parent=root)
    lib.empty('engine_2', (hull.NAC_X, -0.25, hull.NAC_Z), parent=root)
    for i, s in ((1, -1), (2, 1)):
        lib.empty(f'nozzle_{i}', hull.nozzle_point(s), parent=root)
    inter = lib.empty('interior', (0, 0, 0), parent=root)
    interior.build_interior(M, inter)
    il = lib.empty('interior_lite', (0, 0, 0), parent=root)
    lite.build_lite(M, il)
    aircrew.build_figure(root)
    return root, P


VENV_PY = os.path.join(REPO, '.venv', 'bin', 'python')
CACHE = os.path.join(tempfile.gettempdir(), 'uh60_build_cache')
TEX = os.path.join(CACHE, 'tex')


def texture_hull(M, size=4096):
    root = bpy.data.objects['uh60']
    root.location = (0, 0, 0)                      # bake in the G frame
    bpy.context.view_layer.update()
    os.makedirs(TEX, exist_ok=True)
    parts.run(M, TEX, hide=[o for o in bpy.data.objects if o.name.endswith('_blur') or o.name.startswith(('lens_', 'glass_'))])
    objs = bake.hull_objects('hull')
    log('atlas objects:', [o.name for o in objs])
    bake.unwrap_atlas(objs)
    if bpy.context.scene.world is None:
        bpy.context.scene.world = bpy.data.worlds.new('bake_world')
    hide = [o for o in bpy.data.objects if o.name.startswith(('blade_', 'rotor_', 'tail_blade', 'glass_', 'lens_'))
            or o.name in ('swashplate',)]
    os.makedirs(CACHE, exist_ok=True)
    if not arg('--skipbake'):
        bake.bake_maps(objs, CACHE, size=size, hide=hide, gpu=not arg('--cpubake'))
    if not arg('--skiptexgen'):
        r = subprocess.run([VENV_PY, os.path.join(HERE, 'texgen.py'), CACHE, TEX], capture_output=True, text=True)
        print(r.stdout[-4000:], r.stderr[-4000:], flush=True)
        if r.returncode != 0:
            raise RuntimeError('texgen failed')
    mats.textured_material(M['hull'], os.path.join(TEX, 'hull_base.jpg'), os.path.join(TEX, 'hull_orm.jpg'),
                           os.path.join(TEX, 'hull_nrm.png'), emit=os.path.join(TEX, 'hull_emit.jpg'))
    # inner skin: cockpit paint / cabin quilting with tiling UVs (after the atlas unwrap)
    for o in bake.hull_objects('int_wall'):
        interior.assign_wall_materials(o, M)
        drop_faces(o, ('int_wall',))         # what is left lines the tail boom, behind the cabin's aft bulkhead: never seen
    r = subprocess.run([VENV_PY, os.path.join(HERE, 'intex.py'), TEX], capture_output=True, text=True)
    print(r.stdout[-2000:], r.stderr[-2000:], flush=True)
    mats.texture_interior(M, TEX)
    root.location = (-CG[0], -CG[1], -CG[2])


def descendants(ob):
    out = []
    for c in ob.children:
        out.append(c)
        out += descendants(c)
    return out


def drop_faces(o, prefixes):
    """Delete the faces whose material name starts with one of the prefixes."""
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(o.data)
    slots = [s.material.name if s.material else '' for s in o.material_slots]
    dead = [f for f in bm.faces if slots[f.material_index].startswith(prefixes)]
    bmesh.ops.delete(bm, geom=dead, context='FACES')
    bm.to_mesh(o.data)
    bm.free()


def bake_crew(crew, hide):
    """One seated figure -> node 'pilot' with a 256 px colour atlas (no roughness map), then its copy in the left seat."""
    ob = ibake.run({'pilot': crew}, os.path.join(CACHE, 'ibake'), TEX, VENV_PY, os.path.join(HERE, 'ibake_compose.py'),
                   {'pilot': 256}, hide=hide, light_samples=int(arg('--ilight', 192)))[0]
    m = ob.data.materials[0]
    b = m.node_tree.nodes['Principled BSDF']
    for key, value in (('Roughness', 0.6), ('Metallic', 0.0)):
        for l in list(b.inputs[key].links):
            m.node_tree.links.remove(l)
        b.inputs[key].default_value = value
    aircrew.add_copilot(ob)


def crew_parts(inter):
    return [o for o in descendants(inter) if o.type == 'MESH' and o.data.materials and o.data.materials[0].get('crew_kit')]


def furnish(hide):
    """The detailed interior's parts -> plain materials with the sky light in their vertex colours (finish.py), the controls on
    their hinges, both pilots at them. Returns the finished objects without the crew."""
    inter = bpy.data.objects['interior']
    parts = finish.prepare([o for o in descendants(inter) if o.get('atlas')], inter, os.path.join(CACHE, 'cktex'), VENV_PY)
    done = list(parts.values())
    interior.hinge_controls(parts)
    bpy.context.view_layer.update()
    aircrew.man_controls(inter, bpy.data.objects.get)
    crew = crew_parts(inter)
    finish.plain(crew)
    finish.lighten(done, crew, hide, int(arg('--ilight', 192)))
    still = aircrew.join_still(crew)
    for o in [still] + [o for o in crew_parts(inter) if o.name.startswith('sleeve_')]:
        finish.simplify(o, 0.52)
    finish.dress(crew_parts(inter), os.path.join(CACHE, 'cktex'))
    return done


def window_openings():
    """What stands in the way of the light only here: panes, blur discs, the crew figures of the exterior."""
    return [o for o in bpy.data.objects if o.name.startswith(('glass_', 'rotor_main_blur', 'rotor_tail_blur', 'lens_', 'pilot_'))]


def bake_interior(M, size_scale=1.0):
    """Finish the detailed interior and project its colours onto the light stand-in of the exterior file."""
    root = bpy.data.objects['uh60']
    root.location = (0, 0, 0)
    bpy.context.view_layer.update()
    il = bpy.data.objects['interior_lite']
    hide = window_openings() + descendants(il)
    crew = [o for o in root.children if o.name.startswith('pilot_')]
    # cabin doors open for the bake (the cabin is mostly seen with the doors open)
    moved = []
    for n, sgn in (('door_cabin_L', -1), ('door_cabin_R', 1)):
        o = bpy.data.objects.get(n)
        if o:
            moved.append((o, o.location.copy()))
            o.location = (o.location.x + sgn * 0.045, o.location.y - 1.74, o.location.z)
    bpy.context.view_layer.update()
    detailed = furnish(hide)
    bake_crew(crew, [o for o in hide if o not in crew])
    # lite stand-in: one mesh, one small atlas projected from the detailed interior's final colours
    lite_objs = [o for o in descendants(il) if o.type == 'MESH']
    lob = ibake.join_group(lite_objs, 'interior_lite_mesh', il)
    ibake.unwrap_group(lob, margin=0.004)
    lsize = int(1024 * max(1.0, size_scale))
    ibake.bake_lite(lob, detailed, lsize, os.path.join(CACHE, 'ibake'), TEX, VENV_PY, os.path.join(HERE, 'ibake_compose.py'))
    ibake.finalize(lob, TEX, None, rough_default=0.75)
    for o, loc in moved:
        o.location = loc
    root.location = (-CG[0], -CG[1], -CG[2])
    bpy.context.view_layer.update()


def cockpit_only(snapshot):
    """Only uh60_cockpit.glb. The airframe around it (it lets the light in and shades it) is kept in `snapshot`, a .blend
    written on the first run: a minute instead of ten."""
    if os.path.exists(snapshot):
        bpy.ops.wm.open_mainfile(filepath=snapshot)
        M = mats.make_materials()
        root = bpy.data.objects['uh60']
    else:
        util.reset_scene()
        M = mats.make_materials()
        root = lib.empty('uh60')
        P = build_exterior(M, root)
        merge_static(M, P, root)
        for o in [o for o in bpy.data.objects if o.name.startswith('pilot_')]:
            bpy.data.objects.remove(o)
        bpy.ops.wm.save_as_mainfile(filepath=snapshot)
    root.location = (0, 0, 0)
    interior.build_interior(M, lib.empty('interior', (0, 0, 0), parent=root))
    cleanup()
    furnish(window_openings())
    root.location = (-CG[0], -CG[1], -CG[2])
    bpy.context.view_layer.update()
    os.makedirs(OUT_DIR, exist_ok=True)
    export_cockpit()


def export_split():
    """uh60.glb: exterior + interior_lite (no screens); uh60_cockpit.glb: root node 'interior' in the same frame."""
    root = bpy.data.objects['uh60']
    inter = bpy.data.objects['interior']
    int_objs = [inter] + descendants(inter)
    ids = set(o.name for o in int_objs)
    ext = [o for o in bpy.data.objects if o.name not in ids]
    assert not [o for o in ext if o.name.startswith('screen_')], 'screens must live in the cockpit GLB'
    p_ext = os.path.join(OUT_DIR, 'uh60.glb')
    if os.path.exists(p_ext):
        os.remove(p_ext)            # new inode: never write through a hard link (dist/ links the published files)
    util.export_glb(p_ext, objects=ext)
    phone_factors(p_ext)
    log('exported exterior', os.path.getsize(p_ext) // 1024, 'KiB, triangles', count_tris(ext),
        'lite', count_tris(descendants(bpy.data.objects['interior_lite'])))
    export_cockpit()


def export_cockpit():
    root = bpy.data.objects['uh60']
    inter = bpy.data.objects['interior']
    int_objs = [inter] + descendants(inter)
    # cockpit: 'interior' becomes a root node carrying the root's -CG offset, so both files share one frame
    mw = inter.matrix_world.copy()
    inter.parent = None
    inter.matrix_world = mw
    p_cp = os.path.join(OUT_DIR, 'uh60_cockpit.glb')
    if os.path.exists(p_cp):
        os.remove(p_cp)
    util.export_glb(p_cp, objects=int_objs, quantization=(16, 9, 12))
    finish.factors(p_cp)
    log('exported cockpit', os.path.getsize(p_cp) // 1024, 'KiB, triangles', count_tris(int_objs))
    inter.parent = root
    inter.matrix_parent_inverse.identity()
    inter.matrix_basis.identity()


def phone_factors(path):
    """`extras.phone` on the materials that go without their normal and roughness / metal maps on phones (plain factors
    there: tools/assets/lib/glb.mjs dropPhoneMaps). Rewrites the JSON chunk of an exported GLB."""
    table = {'parts': (0.15, 0.62), 'int_quilt': (0.0, 0.92)}
    with open(path, 'rb') as f:
        b = f.read()
    n = struct.unpack('<I', b[12:16])[0]
    g = json.loads(b[20:20 + n])
    for m in g['materials']:
        k = table.get(m['name'])
        if k and (m.get('normalTexture') or m.get('pbrMetallicRoughness', {}).get('metallicRoughnessTexture')):
            m['extras'] = {**m.get('extras', {}), 'phone': {'metallicFactor': k[0], 'roughnessFactor': k[1]}}
    j = json.dumps(g, separators=(',', ':'), ensure_ascii=False).encode()
    j += b' ' * (-len(j) % 4)
    rest = b[20 + n:]
    with open(path + '.tmp', 'wb') as f:
        f.write(b[:8] + struct.pack('<III', 20 + len(j) + len(rest), len(j), 0x4E4F534A) + j + rest)
    os.replace(path + '.tmp', path)


def build_lod(M, target=36000):
    """Destructive: turn the current scene into the <=40k-triangle LOD (parked copies) and export it."""
    inter = bpy.data.objects['interior']
    il = bpy.data.objects['interior_lite']
    kill = [o for o in bpy.data.objects if o in descendants(inter) or o in descendants(il)
            or o.name.startswith(('lens_', 'pilot'))]
    for o in kill:
        bpy.data.objects.remove(o, do_unlink=True)
    # glass -> opaque dark tinted (no interior behind it)
    g = M['glass']
    gl = mats.principled('glass_lod', '#141a1c', rough=0.08, spec=0.7)
    for o in bpy.data.objects:
        if o.type == 'MESH':
            for s in o.material_slots:
                if s.material == g:
                    s.material = gl
    # hull textures at 1K for the LOD
    for key in ('hull_base.jpg', 'hull_orm.jpg', 'hull_nrm.png', 'blade.jpg', 'hull_emit.jpg', 'parts_base.jpg', 'parts_orm.jpg', 'parts_nrm.png'):
        img = bpy.data.images.get(key)
        if img is None:
            continue
        img2 = img.copy()
        w, h = (512, 64) if key == 'blade.jpg' else (256, 256) if key == 'parts_orm.jpg' else (512, 512) if key in ('hull_emit.jpg', 'hull_orm.jpg') or key.startswith('parts') else (1024, 1024)
        img2.scale(w, h)
        path = os.path.join(TEX, 'lod_' + key.replace('.png', '.jpg'))
        img2.filepath_raw = path
        img2.file_format = 'JPEG'
        img2.save()
        img2 = bpy.data.images.load(path)
        for m in bpy.data.materials:
            if m.node_tree:
                for n in m.node_tree.nodes:
                    if n.type == 'TEX_IMAGE' and n.image == img:
                        n.image = img2
                        if 'nrm' in key or 'orm' in key:
                            img2.colorspace_settings.name = 'Non-Color'
    parts = M['parts'].node_tree                          # small hardware far away: no rounded edges
    for link in list(parts.nodes['Principled BSDF'].inputs['Normal'].links):
        parts.links.remove(link)
    # the interior wall faces are invisible behind the opaque glass: drop the inner skin (keep outer + rims)
    for name in ('fuselage', 'door_cabin_L', 'door_cabin_R'):
        drop_faces(bpy.data.objects[name], ('int_',))
    ratios = {'fuselage': 0.40, 'details': 0.26, 'blade_': 0.25, 'rotor_main': 0.24, 'swashplate': 0.35, 'wheel_': 0.35,
              'rotor_tail': 0.45, 'tail_blade': 0.5, 'ctl_stabilator': 0.6, 'door_': 0.5, 'glass': 0.6}
    for o in list(bpy.data.objects):
        if o.type != 'MESH' or o.name.endswith('_blur'):
            continue
        r = next((v for k, v in ratios.items() if o.name.startswith(k)), 0.6)
        if r < 1.0:
            lib.add_modifier_apply(o, 'DECIMATE', ratio=r, use_collapse_triangulate=True)
    n = count_tris([o for o in bpy.data.objects if o.type == 'MESH'])
    log('LOD triangles:', n)
    if os.path.exists(os.path.join(OUT_DIR, 'uh60_lod.glb')):
        os.remove(os.path.join(OUT_DIR, 'uh60_lod.glb'))
    for me in {o.data for o in bpy.data.objects if o.type == 'MESH'}:      # the decimation leaves a few collapsed faces
        me.validate()
    util.export_glb(os.path.join(OUT_DIR, 'uh60_lod.glb'))
    log('LOD exported', os.path.getsize(os.path.join(OUT_DIR, 'uh60_lod.glb')) // 1024, 'KiB')
    return n


def cleanup():
    for ob in list(bpy.data.objects):
        if ob.name.startswith('_') or ob.name.startswith('pv_'):
            bpy.data.objects.remove(ob, do_unlink=True)
    for me in list(bpy.data.meshes):
        if me.users == 0:
            bpy.data.meshes.remove(me)


def check_names():
    bad = [o.name for o in bpy.data.objects if '.' in o.name]
    if bad:
        log('WARNING duplicate-suffixed names:', bad)


def count_tris(objs):
    n = 0
    for o in objs:
        if o.type == 'MESH':
            n += sum(len(p.vertices) - 2 for p in o.data.polygons)
    return n


def preview(outdir):
    """Orthographic Workbench renders matching the reference drawing scale (root moved back to G)."""
    root = bpy.data.objects['uh60']
    old = root.location.copy()
    root.location = (0, 0, 0)
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.light = 'STUDIO'
    sc.display.shading.color_type = 'MATERIAL'
    sc.display.shading.show_cavity = True
    sc.world = bpy.data.worlds.new('pvw') if sc.world is None else sc.world
    sc.world.color = (1, 1, 1)
    os.makedirs(outdir, exist_ok=True)
    views = {
        'left': ((-40, -1.884, 2.98), (math.radians(90), 0, math.radians(-90)), 20.7, 2000, 680),
        'front': ((0, 40, 2.2), (math.radians(90), 0, math.radians(180)), 7.0, 1000, 1000),
        'top': ((0, -2.5, 40), (0, 0, 0), 21.0, 1400, 1400),
        'rear': ((0, -40, 2.2), (math.radians(90), 0, 0), 7.0, 1000, 1000),
        'persp': None,
        'eye': 'eye',
    }
    for m in bpy.data.materials:
        m.diffuse_color = (0.55, 0.55, 0.55, 1)
    bpy.data.materials['glass'].diffuse_color = (0.1, 0.6, 0.9, 1)
    hidden = [o for o in bpy.data.objects if o.name.endswith('_blur')]
    for o in hidden:
        o.hide_render = True
    for name, spec in views.items():
        if spec == 'eye':
            # the game's cockpit camera: eye_pilot, looking forward, -8 deg rest pitch, 76 deg vertical fov, 16:10
            cam = bpy.data.cameras.new('pv_eye')
            cam.sensor_fit = 'VERTICAL'
            cam.angle_y = math.radians(76)
            cam.clip_start = 0.02
            ob = bpy.data.objects.new('pv_eye', cam)
            sc.collection.objects.link(ob)
            ob.location = EYE_PILOT
            ob.rotation_euler = (math.radians(90 - 8), 0, 0)
            sc.camera = ob
            sc.render.resolution_x, sc.render.resolution_y = 1440, 900
        elif spec is None:
            util.add_camera((9.5, 9.0, 4.2), (0, 0.4, 1.7), lens=35, name='pv_persp')
            sc.render.resolution_x, sc.render.resolution_y = 1600, 1000
        else:
            loc, rot, scale, rx, ry = spec
            cam = bpy.data.cameras.new('pv_' + name)
            cam.type = 'ORTHO'
            cam.ortho_scale = scale
            cam.clip_end = 200
            ob = bpy.data.objects.new('pv_' + name, cam)
            sc.collection.objects.link(ob)
            ob.location = loc
            ob.rotation_euler = rot
            sc.camera = ob
            sc.render.resolution_x, sc.render.resolution_y = rx, ry
        util.render_still(os.path.join(outdir, f'pv_{name}.png'))
    for o in hidden:
        o.hide_render = False
    root.location = old


def main():
    t0 = time.time()
    if arg('--cockpit'):
        cockpit_only(os.path.abspath(arg('--cockpit')))
        log(f'done in {time.time() - t0:.1f}s')
        return
    util.reset_scene()
    M = mats.make_materials(textured=not arg('--notex'))
    root, P = build_all(M)
    mats.set_culling(M)
    cleanup()
    check_names()
    if not arg('--notex'):
        texture_hull(M, int(arg('--texsize', 4096)))
        if not arg('--noibake'):
            bake_interior(M, float(arg('--iscale', 1.0)))
    ext = [o for o in bpy.data.objects if o.type == 'MESH']
    log('exterior+interior triangles:', count_tris(ext), 'objects:', len(ext))
    pv = arg('--preview')
    if pv:
        preview(pv)
    if not arg('--noexport'):
        os.makedirs(OUT_DIR, exist_ok=True)
        export_split()
    if arg('--save'):
        bpy.context.preferences.filepaths.save_version = 0      # no .blend1 backups
        try:
            bpy.ops.file.pack_all()
        except Exception as e:
            log('pack failed', e)
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT_DIR, 'uh60_build.blend'), compress=True)
    if not arg('--nolod') and not arg('--noexport'):
        build_lod(M)
    log(f'done in {time.time() - t0:.1f}s')


if __name__ == '__main__':
    main()
