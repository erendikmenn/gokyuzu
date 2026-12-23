"""Canadair NF-5A build script (Blender 5.2, headless). Run from the repo root:

  Blender -b -P blender/aircraft/nf5/build.py -- [--preview DIR] [--bake | --ensure-bake] [--export] [--lod] [--renders [names]]
                                                  [--samples N] [--pct P] [--blend]
Stages:
  --preview DIR   orthographic Workbench views (side / top / front / 3-4)
  --bake          Cycles bake of world position / normal / class / AO into the skin atlas UVs
                  (assets/aircraft/nf5/_bake/*.npy) -> then run textures.py with the project venv
  --export        nf5.glb (exterior + interior_lite)
  --lod           nf5_lod.glb (LOD1, parked pose, about 26k triangles)
  --cockpit       detailed cockpit only: run cockpit_art.py first. Reuse a matching baked atlas or force the
                  Cycles passes with --ckbake. Writes nf5_cockpit.glb (root 'interior').
  --ckview DIR    Cycles pilot, seat and reference-photo views (implies --cockpit)
  --display-review   Six Turkish Stars photo angles and close-ups of exterior fittings
  --renders       Cycles renders into renders/aircraft/nf5/ (side, front_34, rear_34, top, bottom, cockpit, thumb.jpg)
Wrap every run in a time limit: perl -e 'alarm 1800; exec @ARGV' Blender -b -P ...
"""
import os
import sys
import json
import math
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, '..', '..', 'common'))
for m in ('exterior_detail', 'geom', 'bpyutil', 'pilot', 'airframe', 'skin', 'cockpit_base', 'cockpit_frame', 'cockpit_paint', 'cockpit', 'cockpit_cloth', 'cockpit_crew', 'render_nf5', 'lod'):
    sys.modules.pop(m, None)

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
import util  # noqa: E402
import geom as G  # noqa: E402
import bpyutil as U  # noqa: E402
import airframe as AF  # noqa: E402
import skin as SK  # noqa: E402
import cockpit as CK  # noqa: E402

REPO = util.REPO
ASSETS = os.path.join(REPO, 'assets', 'aircraft', 'nf5')
RENDERS = os.path.join(REPO, 'renders', 'aircraft', 'nf5')


def args():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    o = {'preview': None, 'renders': None, 'samples': 128, 'pct': 100, 'skinview': None, 'color': ''}
    i = 0
    while i < len(argv):
        a = argv[i]
        if a in ('--preview', '--samples', '--pct', '--skinview', '--color', '--glbcheck', '--ckview'):
            o[a[2:]] = argv[i + 1]
            i += 1
        elif a == '--renders':
            nxt = argv[i + 1] if i + 1 < len(argv) and not argv[i + 1].startswith('--') else 'all'
            o['renders'] = nxt
            if nxt != 'all' or (i + 1 < len(argv) and argv[i + 1] == 'all'):
                i += 1
        elif a.startswith('--'):
            o[a[2:]] = True
        i += 1
    o['samples'] = int(o['samples'])
    o['pct'] = int(o['pct'])
    return o


def under(ob, name):
    p = ob
    while p is not None:
        if p.name == name:
            return True
        p = p.parent
    return False


def report():
    ext = lite = inn = 0
    for ob in bpy.data.objects:
        if ob.type != 'MESH' or ob.name.startswith(('lod', 'r_')):
            continue
        n = U.tri_count(ob)
        if under(ob, 'interior'):
            inn += n
        elif under(ob, 'interior_lite'):
            lite += n
        else:
            ext += n
    print(f'[nf5] triangles: exterior {ext}, interior_lite {lite}, cockpit {inn}')
    return ext, lite, inn


def build_scene():
    util.reset_scene()
    M = AF.materials()
    O = AF.build(M)
    AF.build_interior_lite(M)
    return M, O


# ----------------------------------------------------------------------------------------------------------------------
def preview(outdir):
    os.makedirs(outdir, exist_ok=True)
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sh = sc.display.shading
    sh.light = 'STUDIO'
    sh.color_type = 'MATERIAL'
    sh.show_cavity = True
    sh.show_object_outline = True
    sh.show_backface_culling = True
    sh.object_outline_color = (0.1, 0.1, 0.1)
    sc.display.render_aa = '8'
    sc.render.film_transparent = False
    sc.world = bpy.data.worlds.new('pv') if sc.world is None else sc.world
    sc.world.color = (1, 1, 1)
    sh.background_type = 'WORLD'
    sc.view_settings.view_transform = 'Standard'
    k = 110.0          # px per meter in the orthographic views
    views = {
        # name: (camera location (blender), look direction, up, width_m, height_m)
        'side': ((30, G.CG_S - 7.2, 2.0 - G.CG_Z), (-1, 0, 0), (0, 0, 1), 16.0, 5.4),
        'top': ((0, G.CG_S - 7.2, 30), (0, 0, -1), (0, 1, 0), 9.6, 16.0),
        'front': ((0, 40, 2.0 - G.CG_Z), (0, -1, 0), (0, 0, 1), 9.6, 5.4),
        'bottom': ((0, G.CG_S - 7.2, -30), (0, 0, 1), (0, 1, 0), 9.6, 16.0),
    }
    meta = {'k': k, 'CG_S': G.CG_S, 'CG_Z': G.CG_Z, 'views': {}}
    for name, (loc, d, up, wm, hm) in views.items():
        cam = bpy.data.cameras.new('pv_' + name)
        cam.type = 'ORTHO'
        cam.ortho_scale = max(wm, hm)
        co = bpy.data.objects.new('pv_' + name, cam)
        sc.collection.objects.link(co)
        co.location = loc
        if name == 'top':
            co.rotation_euler = (0, 0, 0)
        elif name == 'bottom':
            co.rotation_euler = (math.pi, 0, math.pi)
        else:
            co.rotation_euler = Vector(d).to_track_quat('-Z', 'Y').to_euler()
        sc.camera = co
        sc.render.resolution_x = int(wm * k)
        sc.render.resolution_y = int(hm * k)
        sc.render.filepath = os.path.join(outdir, f'pv_{name}.png')
        bpy.ops.render.render(write_still=True)
        meta['views'][name] = {'loc': list(loc), 'w': wm, 'h': hm}
    # 3/4 perspective views
    for name, loc, tgt in (('34front', (12.5, 13.0, 4.6), (0, 0.4, -0.4)), ('34rear', (-12.5, -13.0, 5.4), (0, -0.4, -0.2))):
        cam = bpy.data.cameras.new('pv_' + name)
        cam.lens = 50
        co = bpy.data.objects.new('pv_' + name, cam)
        sc.collection.objects.link(co)
        co.location = loc
        co.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        sc.camera = co
        sc.render.resolution_x, sc.render.resolution_y = 1600, 900
        sc.render.filepath = os.path.join(outdir, f'pv_{name}.png')
        bpy.ops.render.render(write_still=True)
    with open(os.path.join(outdir, 'view.json'), 'w') as f:
        json.dump(meta, f, indent=1)


def atlas_topology(objs):
    """Key cached UV loops to exactly the geometry and world pose that the position pass saw."""
    import hashlib

    h = hashlib.sha256()
    h.update(SK.ATLAS_RECIPE)
    for ob in sorted(objs, key=lambda o: o.name):
        h.update(ob.name.encode())
        classes = [SK.CLASS.get(slot.material.name, 0.9) if slot.material else 0.9 for slot in ob.material_slots]
        h.update(np.asarray(classes, dtype=np.float32).tobytes())
        h.update(np.asarray(ob.matrix_world, dtype=np.float32).tobytes())
        for data, attribute, width, dtype in (
            (ob.data.vertices, 'co', 3, np.float32),
            (ob.data.loops, 'vertex_index', 1, np.int32),
            (ob.data.polygons, 'loop_total', 1, np.int32),
            (ob.data.polygons, 'material_index', 1, np.int32),
        ):
            values = np.empty(len(data) * width, dtype)
            data.foreach_get(attribute, values)
            h.update(values.tobytes())
    return h.hexdigest()


def save_atlas(objs, signature):
    maps = {}
    for ob in objs:
        uv = ob.data.uv_layers['atlas'].data
        values = np.empty(len(uv) * 2, np.float32)
        uv.foreach_get('uv', values)
        maps[ob.name] = values
    np.savez_compressed(os.path.join(SK.CACHE, 'atlas_uv.npz'), **maps)
    with open(os.path.join(SK.CACHE, 'uv_hash.txt'), 'w') as stamp:
        stamp.write(signature)


def skin_up(color_suffix=''):
    """Use the exact UV loops that produced the baked maps, including on a separate Blender process."""
    objs = SK.atlas_objects()
    # Once the source material slots have been merged, all atlas faces share this node.
    color_node = bpy.data.materials['skin'].node_tree.nodes.get('nf5_base_color')
    if color_node is not None:
        path = os.path.join(SK.TEX, SK.color_filename(color_suffix))
        color_node.image = bpy.data.images.load(path, check_existing=True)
        return objs
    with open(os.path.join(SK.CACHE, 'uv_hash.txt')) as stamp:
        if stamp.read().strip() != atlas_topology(objs):
            raise RuntimeError('Exterior geometry differs from the atlas. Run build.py -- --bake and textures.py.')
    with np.load(os.path.join(SK.CACHE, 'atlas_uv.npz')) as maps:
        for ob in objs:
            uv = ob.data.uv_layers.get('atlas') or ob.data.uv_layers.new(name='atlas')
            uv.data.foreach_set('uv', maps[ob.name])
            ob.data.update()
    m = SK.skin_material('skin', color_suffix)
    SK.apply_skin(objs, m)
    return objs


def exterior_objects():
    return [ob for ob in bpy.data.objects if ob.type in ('MESH', 'EMPTY') and not under(ob, 'interior')
            and not ob.name.startswith(('r_', 'cam_', 'lod', 'NF5_lod'))]


def export_exterior(path):
    objs = exterior_objects()
    util.export_glb(path, objects=objs, draco=True)
    ext = sum(U.tri_count(ob) for ob in objs if ob.type == 'MESH')
    print(f'[nf5] exported {path} {os.path.getsize(path) // 1024} KB, {ext} tris, '
          f'{sum(len(ob.data.materials) for ob in objs if ob.type == "MESH")} primitives')


# Parts of the LOD that move with their node of the full model while it stands in for it (src/app/aircraft-lod.js graftLod)
LOD_NODES = ('gear_nose', 'gear_main_L', 'gear_main_R', 'gear_door_nose_R', 'gear_door_nose_A', 'gear_door_leg_L', 'gear_door_leg_R',
             'gear_door_main_L', 'gear_door_main_R', 'pilot')
LOD_WITH = {'gear_brace_L': 'gear_main_L', 'gear_brace_R': 'gear_main_R'}
LOD_LEFT_OUT = ('ctl_louvre',)


def lod_node(ob):
    while ob is not None:
        name = LOD_WITH.get(ob.name, ob.name)
        if name in LOD_NODES:
            return name
        ob = ob.parent
    return None


def export_lod(path, target=26500):
    """LOD1: the exterior in its parked pose, decimated to about 26k triangles: the body in one mesh; legs, gear doors and
    pilot each in one of their own under the name and transform of their node. Skin -> 'skin_lod' (1024² maps, swapped by
    liveries like 'skin'). Contacts as '<name>_' empties (F-16 pattern)."""
    lod_skin = SK.skin_material('skin_lod', '', '_lod')
    dg = bpy.context.evaluated_depsgraph_get()
    groups = {}
    for ob in exterior_objects():
        if ob.type != 'MESH' or ob.name in LOD_LEFT_OUT:
            continue
        node = lod_node(ob)
        me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
        me.transform((bpy.data.objects[node].matrix_world.inverted() if node else Matrix()) @ ob.matrix_world)
        if 'atlas' not in me.uv_layers:
            while len(me.uv_layers):
                me.uv_layers.remove(me.uv_layers[0])
            me.uv_layers.new(name='atlas')
        for i, m in enumerate(me.materials):
            if m is not None and m.name == 'skin':
                me.materials[i] = lod_skin
            elif m is not None and node and m.name in LOD_PLAIN:              # fewer draws for parts this small
                me.materials[i] = bpy.data.materials[LOD_PLAIN[m.name]]
        d = bpy.data.objects.new('lod_' + ob.name, me)
        bpy.context.scene.collection.objects.link(d)
        groups.setdefault(node, []).append(d)
    root = U.empty('NF5_lod', size=1.0)
    ratio = min(1, 0.97 * target / sum(U.tri_count(d) for dups in groups.values() for d in dups))
    objs, tris, prims, renamed = [root], 0, 0, []
    for node, dups in groups.items():
        with bpy.context.temp_override(active_object=dups[0], selected_editable_objects=dups, object=dups[0]):
            if len(dups) > 1:
                bpy.ops.object.join()
        lod = dups[0]
        merge_slots(lod.data)
        if ratio < 1:
            dm = lod.modifiers.new('dec', 'DECIMATE')
            dm.ratio = ratio
            dm.use_collapse_triangulate = True
            with bpy.context.temp_override(object=lod, active_object=lod):
                bpy.ops.object.modifier_apply(modifier='dec')
        lod.data.shade_smooth()
        lod.data.set_sharp_from_angle(angle=math.radians(40))
        if node:
            full = bpy.data.objects[node]
            renamed.append((full, node))
            full.name = node + '__full'
            lod.matrix_world = full.matrix_world.copy()
        lod.name = node or 'nf5_lod'
        U.parent_keep(lod, root)
        tris += U.tri_count(lod)
        prims += len(lod.data.materials)
        objs.append(lod)
    for nm in ('contact_nose', 'contact_main_L', 'contact_main_R'):
        e = U.empty(nm + '_', bpy.data.objects[nm].matrix_world.translation, size=0.05)
        e.parent = root
        objs.append(e)
    util.export_glb(path, objects=objs, draco=True)
    print(f'[nf5] LOD {len(groups)} parts, {tris} tris, {prims} primitives -> {path} {os.path.getsize(path) // 1024} KB')
    for ob in objs:
        bpy.data.objects.remove(ob)
    for full, name in renamed:
        full.name = name


LOD_PLAIN = {'chrome': 'gear', 'lamp_lens': 'gear', 'pilot_helmet': 'pilot_suit'}


def merge_slots(me):
    """One slot per material: joined parts bring the same material several times."""
    names = [m.name if m else '' for m in me.materials]
    first = {n: names.index(n) for n in names}
    order = sorted(set(first.values()))
    index = np.empty(len(me.polygons), np.int32)
    me.polygons.foreach_get('material_index', index)
    mats = [me.materials[i] for i in order]
    index = np.array([order.index(first[n]) for n in names], np.int32)[np.clip(index, 0, len(names) - 1)] if names else index
    me.materials.clear()
    for m in mats:
        me.materials.append(m)
    me.polygons.foreach_set('material_index', index)


def renders(samples):
    """Cycles renders of the standard (repository) paint into renders/aircraft/nf5/ + the menu thumbnail."""
    skin_up('')
    skinview(RENDERS, samples, 100)
    sc = bpy.context.scene
    for a, b in (('34front', 'front_34'), ('34rear', 'rear_34')):
        src = os.path.join(RENDERS, a + '.png')
        if os.path.exists(src):
            os.replace(src, os.path.join(RENDERS, b + '.png'))
    # thumbnail 800x450 (front 3/4)
    sc.render.resolution_x, sc.render.resolution_y = 800, 450
    sc.render.resolution_percentage = 100
    sc.camera = bpy.data.objects['cam_34front']
    bpy.data.objects['r_ground'].hide_render = False
    sc.render.image_settings.file_format = 'JPEG'
    sc.render.image_settings.quality = 88
    util.render_still(os.path.join(RENDERS, 'thumb.jpg'))
    sc.render.image_settings.file_format = 'PNG'
    # cockpit view
    cockpit(export=False)
    sc.render.resolution_x, sc.render.resolution_y = 1600, 900
    eye = G.bl(AF.EYE[0], 0.0, AF.EYE[1])
    for ob in bpy.data.objects:
        if under(ob, 'interior_lite'):
            ob.hide_render = True
    cam = util.add_camera(eye, G.bl(4.966, 0.0, 2.02), lens=25, name='cam_cockpit')
    cam.data.clip_start = 0.02
    sc.camera = cam
    util.render_still(os.path.join(RENDERS, 'cockpit.png'))


def cockpit(bake=False, export=True):
    from pathlib import Path

    root, ck, glasses = CK.build()
    CK.cull(ck)
    tris = sum(U.tri_count(ob) for ob in [ck, *glasses])
    if tris > 60_000:
        raise ValueError(f'NF-5 cockpit has {tris} triangles (limit 60000)')
    CK.atlas_uv(ck)
    path = os.path.join(CK.TEX, 'nf5_cockpit.jpg')
    stamp = Path(CK.ART) / 'ck_atlas.sha256'
    signature = CK.atlas_signature(ck)
    if bake or not all(os.path.exists(os.path.join(CK.TEX, f)) for f in CK.CP.MAPS) or not stamp.exists() or stamp.read_text().strip() != signature:
        CK.CP.bake(ck)
        stamp.write_text(signature + '\n')
    CK.CP.finalize(ck)
    parts = CK.split(ck, root)
    import cockpit_crew
    cockpit_crew.add(parts, root)
    everything = list(dict.fromkeys([root, *glasses, *root.children_recursive]))
    crew = sum(U.tri_count(ob) for ob in everything if ob.type == 'MESH' and ob.data.materials[0].name == 'crew')
    tris = sum(U.tri_count(ob) for ob in everything if ob.type == 'MESH') - crew      # less what the pilot hides
    message = f'[nf5] cockpit {tris} tris and {crew} of the crew'
    if export:
        out = os.path.join(ASSETS, 'nf5_cockpit.glb')
        util.export_glb(out, objects=everything, draco=True, quantization=(13, 8, 12))      # 0.1 mm; an atlas texel
        message += f' -> {out} {os.path.getsize(out) // 1024} KB'
    print(message)
    return root


def ckview(outdir, samples, pct):
    """Pilot views, seat detail and reference-photo angle with the canopy closed."""
    os.makedirs(outdir, exist_ok=True)
    sc = CK.CP.setup_cycles(samples, 1600, 900)
    sc.render.resolution_percentage = pct
    # Broad canopy light keeps the panel engraving and recessed footwell visible in the same exposure.
    world = bpy.data.worlds.new('ck_overcast')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.53, 0.64, 0.76, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.85
    sc.world = world
    for name, pos, energy, size in (('ck_window', (5.66, -0.26, 2.98), 21, 1.10),
                                    ('ck_fill', (5.80, 0.28, 2.40), 7, 0.72)):
        light = bpy.data.lights.new(name, 'AREA')
        light.energy, light.shape, light.size = energy, 'DISK', size
        source = bpy.data.objects.new(name, light)
        sc.collection.objects.link(source)
        source.location = G.bl(*pos)
        source.rotation_euler = (Vector(G.bl(4.97, 0, 1.91))-source.location).to_track_quat('-Z','Y').to_euler()
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Medium High Contrast'
    sc.view_settings.exposure = 0.0
    for ob in bpy.data.objects:
        if under(ob, 'interior_lite'):
            ob.hide_render = True
    eye = (AF.EYE[0], 0.0, AF.EYE[1])
    shots = {
        'ck_forward': (eye, (4.97, 0.0, 2.262), 22),
        'ck_front': (eye, (4.966, 0.0, 2.045), 25),
        'ck_panel': (eye, (4.966, 0.0, 1.959), 32),
        'ck_left': (eye, (5.42, -0.30, 1.78), 19),
        'ck_right': (eye, (5.42, 0.30, 1.78), 19),
        'ck_wide': (eye, (4.99, 0.0, 1.90), 17),
        'ck_footwell': ((5.57, -0.03, 2.08), (5.02, 0.0, 1.51), 21),
        'ck_seat': ((5.02, -0.045, 2.23), (5.85, 0.0, 1.945), 14),
        'ck_reference': ((5.79, -0.032, 2.421), (4.968, 0.0, 1.874), 26),
    }
    for name, (position, target, lens) in shots.items():
        cam = util.add_camera(G.bl(*position), G.bl(*target), lens=lens, name='cam_' + name)
        cam.data.clip_start = 0.02
        sc.camera = cam
        sc.render.resolution_x, sc.render.resolution_y = (1494, 1000) if name == 'ck_reference' else (1600, 900)
        util.render_still(os.path.join(outdir, f'{name}.png'))


def skinview(outdir, samples, pct):
    """Cycles views of the painted exterior (milestone checks): 34front, 34rear, side, top, bottom."""
    os.makedirs(outdir, exist_ok=True)
    sc = bpy.context.scene
    util.setup_cycles(samples=samples, width=1600, height=900, gpu=os.environ.get("NF5_DEVICE", "GPU").upper() != "CPU")
    sc.render.resolution_percentage = pct
    util.nishita_sky(sun_elevation_deg=38, sun_rotation_deg=200, strength=0.55)
    sun = util.add_sun(elevation_deg=38, azimuth_deg=200, strength=2.4)
    daylight_pitch = sun.rotation_euler.x
    # ACES 1.3: the game renders with three.js ACESFilmicToneMapping, so the paint reads the same here
    sc.view_settings.view_transform = 'ACES 1.3'
    sc.view_settings.look = 'None'
    sc.view_settings.exposure = -1.4
    bpy.ops.mesh.primitive_plane_add(size=400, location=(0, 0, -G.CG_Z))
    ground = bpy.context.object
    ground.name = 'r_ground'
    gm = U.principled('r_ground', (0.32, 0.32, 0.30), 0.85, 0.0)
    ground.data.materials.append(gm)
    # parked: the doors that follow a leg stand open, as in the game
    for ob in bpy.data.objects:
        if ob.name.startswith('gear_door_') and ob.get('sequence') == 'leg':
            ob.matrix_basis = ob.matrix_basis @ Matrix.Rotation(ob['open_angle'], 4, 'X')
    shots = {
        '34front': ((12.5, 14.1, 4.6), (0, 1.35, -0.35), 47),
        '34rear': ((-12.5, -12.35, 5.4), (0, 0.25, -0.2), 50),
        'side': ((30.0, G.CG_S - 7.2, 0.4), (0, G.CG_S - 7.2, 0.4), 0),
        'sideL': ((-30.0, G.CG_S - 7.2, 0.4), (0, G.CG_S - 7.2, 0.4), 0),
        'top': ((0.0, G.CG_S - 7.2, 30.0), (0, G.CG_S - 7.2, 0), 0),
        'bottom': ((0.0, G.CG_S - 7.2, -30.0), (0, G.CG_S - 7.2, 0), 0),
        'front34low': ((9.0, 11.65, -2.2), (0, 1.25, 0.2), 45),
        # photo-matched views for the livery comparison sheets (beam-on from slightly below, under-side 3/4)
        'sideLlow': ((-30.0, G.CG_S - 7.2, -2.1), (0, G.CG_S - 7.2, 0.4), 0),
        'under34': ((-8.5, 12.15, -8.0), (0, 1.05, 0.0), 45),
    }
    for name, (loc, tgt, lens) in shots.items():
        cam = util.add_camera(loc, tgt, lens=lens or 50, name='cam_' + name)
        if not lens:
            cam.data.type = 'ORTHO'
            cam.data.ortho_scale = 15.6
        if name == 'bottom':
            cam.rotation_euler = (math.pi, 0, math.pi / 2)        # nose to the right, full frame
        if name == 'top':
            cam.rotation_euler = (0, 0, math.pi / 2)                    # nose (+Y) to the right, full frame
        sc.camera = cam
        ground.hide_render = name in ('bottom', 'front34low', 'under34', 'sideLlow')
        # the bottom view is lit from below (a sun under the horizon), every other shot by the day sun
        sun.rotation_euler.x = math.radians(90 + 55) if name in ('bottom', 'under34') else daylight_pitch
        util.render_still(os.path.join(outdir, f'{name}.png'))
    # Menu thumbnails reuse the front camera and its daylight after the underside views.
    sun.rotation_euler.x = daylight_pitch


def main():
    t0 = time.time()
    o = args()
    print('[nf5] options', o)
    M, O = build_scene()
    report()
    if o['preview']:
        preview(o['preview'])
    if o.get('bake') or o.get('ensure-bake'):
        objs = SK.atlas_objects()
        signature = atlas_topology(objs)
        from pathlib import Path
        cache = Path(SK.CACHE)
        stamp = cache / 'uv_hash.txt'
        passes = ('pos.npy', 'nrm.npy', 'cls.npy', 'part.npy', 'ao.npy', 'atlas_uv.npz')
        ready = stamp.is_file() and all((cache / name).is_file() for name in passes)
        if o.get('bake') or not ready or stamp.read_text().strip() != signature:
            stamp.unlink(missing_ok=True)
            SK.unwrap(objs)
            SK.bake_passes(objs)
            save_atlas(objs, signature)
    if o['skinview']:
        skin_up(o['color'])
        skinview(o['skinview'], o['samples'], o['pct'])
    if o.get('cockpit') or o.get('ckview'):
        cockpit(bake=o.get('ckbake'))
        if o.get('ckview'):
            skin_up(o['color'])
            ckview(o['ckview'], o['samples'], o['pct'])
    if o.get('export') or o.get('lod'):
        skin_up('')
        if o.get('export'):
            export_exterior(os.path.join(ASSETS, 'nf5.glb'))
        if o.get('lod'):
            export_lod(os.path.join(ASSETS, 'nf5_lod.glb'))
    if o.get('display-review'):
        from display_review import render
        skin_up('_turkishstars')
        render(os.path.join(RENDERS, 'turkishstars'), o['samples'])
    if o.get('renders'):
        renders(o['samples'])
    if o.get('glbcheck'):
        # quick painted-exterior GLB for a three.js look check (not the game export: that is --export)
        skin_up(o['color'])
        bpy.ops.export_scene.gltf(filepath=o['glbcheck'], export_format='GLB', export_apply=True,
                                  export_image_format='JPEG')
    if o.get('blend'):
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ASSETS, 'nf5.blend'))
    print(f'[nf5] done in {time.time() - t0:.1f}s')


main()
