"""Canadair NF-5A build script (Blender 5.2, headless). Run from the repo root:

  Blender -b -P blender/aircraft/nf5/build.py -- [--preview DIR] [--bake] [--export] [--lod] [--renders [names]]
                                                  [--samples N] [--pct P] [--blend]
Stages:
  --preview DIR   orthographic Workbench views (side / top / front / 3-4) + view.json for overlay.py
  --bake          Cycles bake of world position / normal / class / AO into the skin atlas UVs
                  (assets/aircraft/nf5/_bake/*.npy) -> then run textures.py with the project venv
  --export        nf5.glb (exterior + interior_lite) and nf5_cockpit.glb (root 'interior')
  --lod           nf5_lod.glb (LOD1, parked pose, <= 8k triangles) and nf5_lod2.glb (<= 2.5k triangles)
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
for m in ('geom', 'bpyutil', 'airframe', 'skin', 'cockpit', 'render_nf5', 'lod'):
    sys.modules.pop(m, None)

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402
import util  # noqa: E402
import geom as G  # noqa: E402
import bpyutil as U  # noqa: E402
import airframe as AF  # noqa: E402

REPO = util.REPO
ASSETS = os.path.join(REPO, 'assets', 'aircraft', 'nf5')
RENDERS = os.path.join(REPO, 'renders', 'aircraft', 'nf5')


def args():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    o = {'preview': None, 'renders': None, 'samples': 128, 'pct': 100}
    i = 0
    while i < len(argv):
        a = argv[i]
        if a in ('--preview', '--samples', '--pct'):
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


def main():
    t0 = time.time()
    o = args()
    print('[nf5] options', o)
    M, O = build_scene()
    report()
    if o['preview']:
        preview(o['preview'])
    if o.get('blend'):
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ASSETS, 'nf5.blend'))
    print(f'[nf5] done in {time.time() - t0:.1f}s')


main()
