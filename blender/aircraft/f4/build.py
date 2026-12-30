"""F-4E 2020 build script (Blender 5.2, headless). Run from the repo root:

  Blender -b -P blender/aircraft/f4/build.py -- --preview [names] [--samples N] [--normals]

Stages so far:
  --preview   neutral Cycles views of the bare shape into renders/aircraft/f4/shape/ (names: comma list of VIEWS)
  --normals   with --preview: back faces glow red (winding and gap check)
  --pose      with --preview: up, half, open (everything moved to its stop), down
  --bake      unwrap and bake the atlas (skipped when the geometry has not changed; --force)
  --export    f4.glb; --lod  f4_lod.glb (both need textures.py after the bake)
  --cockpit   f4_cockpit.glb (cockpit.py; needs cockpit_art.py)
  --crew F    only the pilot, shaded in the cockpit file F, to renders/aircraft/f4/crew.glb
  --thumb     menu pictures of the paints (names: comma list) into renders/aircraft/f4/: thumb_<id>.jpg, thumb.jpg for the plain greys
Wrap every run in a time limit: perl -e 'alarm 1800; exec @ARGV' Blender -b -P ...
"""
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, '..', '..', 'common'))
for m in ('geom', 'mesh', 'bpyutil', 'gear', 'detail', 'aircrew', 'airframe', 'skin', 'cockpit_layout', 'cockpit_frame', 'cockpit'):
    sys.modules.pop(m, None)

import bpy  # noqa: E402
import util  # noqa: E402
import geom as G  # noqa: E402
import bpyutil as U  # noqa: E402
import airframe as AF  # noqa: E402
import skin as SK  # noqa: E402

RENDERS = os.path.join(util.REPO, 'renders', 'aircraft', 'f4')


def args():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    o = {'samples': 48}
    i = 0
    while i < len(argv):
        k = argv[i].lstrip('-')
        if i + 1 < len(argv) and not argv[i + 1].startswith('--'):
            o[k] = argv[i + 1]
            i += 1
        else:
            o[k] = True
        i += 1
    o['samples'] = int(o['samples'])
    return o


def neutral_materials():
    p = U.principled
    return {'skin': p('skin', (.36, .38, .41), .42), 'metal': p('metal', (.55, .53, .50), .35, 1), 'dark': p('dark', (.05, .05, .055), .6),
            'duct': p('duct', (.55, .55, .54), .6), 'fan': p('fan', (.10, .10, .11), .4, 1), 'frame': p('frame', (.33, .35, .38), .45),
            'glass': p('glass', (.02, .03, .035), .04, 0, alpha=.45), 'nozzle': p('nozzle', (.24, .22, .20), .38, 1),
            'nozzle_in': p('nozzle_in', (.10, .09, .08), .6, .6), 'black': p('black', (.012, .012, .013), .35),
            'tank': p('tank', (.30, .32, .35), .38), 'tyre': p('tyre', (.02, .02, .02), .8), 'strut': p('strut', (.6, .6, .6), .4),
            'well': p('well', (.62, .60, .50), .5), 'white': p('white', (.80, .80, .77), .35), 'brake': p('brake', (.085, .070, .060), .6, .5),
            'chrome': p('chrome', (.75, .75, .76), .12, 1), 'red': p('red', (.60, .02, .03), .4), 'lamp': p('lamp', (.85, .85, .80), .08),
            'hook': p('hook', (.60, .60, .60), .4), 'liner': p('liner', (.030, .031, .033), .6), 'cloth': p('cloth', (.70, .66, .55), .9),
            'suit': p('suit', (.115, .130, .080), .85), 'vest': p('vest', (.060, .068, .045), .8), 'helmet': p('helmet', (.42, .43, .44), .25), 'visor': p('visor', (.01, .01, .012), .05),
            'mask': p('mask', (.05, .055, .05), .6), 'glove': p('glove', (.10, .11, .07), .8), 'boot': p('boot', (.012, .012, .012), .45), 'strap': p('strap', (.30, .27, .18), .8),
            'seat': p('seat', (.045, .048, .05), .5), 'cushion': p('cushion', (.055, .06, .035), .9), 'stripes': p('stripes', (.75, .55, .02), .5), 'cockpit': p('cockpit', (.085, .09, .095), .6),
            'console': p('console', (.02, .021, .023), .55), 'glassdark': p('glassdark', (.008, .012, .012), .1),
            'strip': p('strip', (.56, .54, .33), .5), 'lens_red': p('lens_red', (.5, .01, .01), .1), 'lens_green': p('lens_green', (.0, .30, .12), .1),
            'lens_white': p('lens_white', (.8, .8, .8), .1), 'pod': p('pod', (.52, .49, .38), .5), 'pod_nose': p('pod_nose', (.07, .08, .05), .45)}


# name: camera position, target (Blender axes, metres from the CG), lens
VIEWS = {
    'front_34': ((12.5, 20.5, 2.8), (0, .4, .1), 50),
    'rear_34': ((-10.5, -17.5, 4.6), (0, -1.0, .3), 50),
    'side': ((-30, .2, .4), (0, .2, .55), 58),
    'above': ((-9, 9, 17), (0, -.4, 0), 50),
    'below': ((9, 8, -9), (0, 0, 0), 48),
    'front': ((0, 28, .3), (0, 0, .5), 90),
    'intake': ((4.6, 8.6, .9), (.9, 3.4, .25), 60),
    'cockpit': ((-5.2, 9.2, 3.0), (0, 5.0, .9), 60),
    'sill': ((3.4, 5.6, 1.9), (.4, 3.4, .75), 60),
    'tail': ((-5.2, -9.8, -.4), (0, -5.6, .5), 46),
    'nozzles': ((1.6, -10.5, .25), (0, -5.0, -.05), 60),
    'gear_main': ((1.2, 1.6, -1.15), (2.70, -1.1, -1.05), 40),
    'gear_front': ((2.6, 9.0, -1.1), (2.2, -1.1, -.75), 105),
    'gear_nose': ((-2.1, 7.7, -1.25), (.05, 5.7, -1.0), 38),
    'gear_nose_r': ((2.6, 7.2, -1.2), (.05, 5.5, -1.0), 40),
    'wells': ((1.0, 2.6, -1.85), (1.95, -1.05, -.5), 26),
    'well_nose': ((-.5, 3.3, -1.88), (0, 5.0, -.4), 24),
    'wing_top': ((7.6, -6.5, 3.4), (3.2, -1.6, -.3), 42),
    'wing_low': ((6.5, 5.5, -1.7), (2.8, -1.0, -.4), 40),
    'brakes': ((2.6, -7.5, -1.5), (1.7, -1.6, -.6), 45),
    'chute': ((-9.5, -21.5, 3.2), (0, -14.5, .7), 40),
    'canopies': ((-4.6, 8.6, 2.3), (0, 4.2, 1.3), 48),
    'crew': ((-1.75, 5.55, 1.75), (0, 4.25, .95), 42),
    'crew_front': ((-1.1, 7.4, 1.75), (0, 4.5, .95), 50),
    'crew_top': ((-.9, 3.6, 3.0), (0, 4.4, .8), 40),
    'port': ((-1.3, 5.0, 2.6), (0, 1.0, 1.3), 40),
    'aux': ((-1.6, 4.3, -1.8), (0, .4, -.6), 40),
    'wing': ((-8.6, 5.2, 1.6), (-3.6, -.6, -.3), 45),
}


def preview(o):
    util.reset_scene()
    M = neutral_materials()
    if o.get('normals'):
        for m in M.values():
            nt = m.node_tree
            geo, mix, em = (nt.nodes.new(t) for t in ('ShaderNodeNewGeometry', 'ShaderNodeMixShader', 'ShaderNodeEmission'))
            em.inputs[0].default_value = (1, 0, 0, 1)
            out = nt.nodes['Material Output']
            nt.links.new(geo.outputs['Backfacing'], mix.inputs[0])
            nt.links.new(nt.nodes['Principled BSDF'].outputs[0], mix.inputs[1])
            nt.links.new(em.outputs[0], mix.inputs[2])
            nt.links.new(mix.outputs[0], out.inputs[0])
    ob = AF.assemble(*AF.collect(), M)
    AF.pose(ob, o.get('pose') or 'down')
    util.setup_cycles(o['samples'], width=1600, height=900)
    w = util.nishita_sky(38, 215, .085)
    if o.get('normals') or o.get('nosun'):          # no sun: shading faults are not hidden among cast shadows
        next(n for n in w.node_tree.nodes if n.type == 'TEX_SKY').sun_disc = False
    bpy.ops.mesh.primitive_plane_add(size=400, location=(0, 0, -G.CG_H))
    bpy.context.object.data.materials.append(U.principled('floor', (.16, .16, .155), .85))
    names = list(VIEWS) if o['preview'] is True else o['preview'].split(',')
    for n in names:
        t = time.time()
        loc, tgt, lens = VIEWS[n]
        bpy.context.object.hide_render = loc[2] < -G.CG_H
        util.add_camera(loc, tgt, lens)
        util.render_still(os.path.join(RENDERS, 'shape', n + (f"_{o['pose']}" if o.get('pose') else '') + ('_normals' if o.get('normals') else '') + '.png'))
        print(f'[f4] {n} {time.time() - t:.1f} s')


# static parts that become one mesh each
GROUPS = {
    'airframe': ('fuselage', 'wing_R', 'wing_L', 'fin', 'gun_fairing', 'nose_scoop', 'engine_bay', 'keel', 'fin_fittings', 'pitot', 'canopy_mid', 'canopy_aft', 'windscreen',
                 'well_main_R', 'well_main_L', 'well_nose', 'nozzle_fix_1', 'nozzle_fix_2', 'slat_fairings_R', 'slat_fairings_L'),
    'stores': ('wing_tank_R', 'wing_tank_L', 'inner_pylon_R', 'inner_pylon_L'),
    'chaff': ('chaff_R', 'chaff_L'),
    'lenses': ('lens_red', 'lens_green', 'lens_white'),
}


def game_materials():
    """Materials outside the atlas; model.js gives the lamps and lenses their light."""
    p = U.principled
    M = neutral_materials()
    for old, new, c, r, a in (('glass', 'canopy_glass', (.16, .18, .20), .04, .22), ('lamp', 'lamp_lens', (.75, .76, .74), .1, None), ('lens_red', 'navlens_red', (.45, .012, .010), .12, None),
                              ('lens_green', 'navlens_green', (.0, .24, .10), .12, None), ('lens_white', 'navlens_white', (.72, .74, .74), .12, None),
                              ('strip', 'formation', (.565, .546, .327), .5, None), ('cloth', 'chute_cloth', (.66, .62, .52), .92, None)):
        M[old] = p(new, c, r, 0, alpha=a)
        M[old].use_backface_culling = new != 'chute_cloth'
    return M


def scene():
    util.reset_scene()
    return AF.assemble(*AF.collect(), game_materials())


def finish(ob, suffix=''):
    """Atlas material on, static parts joined, only one feather left (the game places the other 47)."""
    SK.apply(SK.ensure(), SK.material('skin', suffix))
    for n in [n for n in ob if n.startswith('petal_') and n != 'petal_2_00']:
        bpy.data.objects.remove(ob.pop(n))
    for g, names in GROUPS.items():
        U.join([ob.pop(n) for n in names], g)
        ob[g] = bpy.data.objects[g]
    for o in ob.values():
        for k in ('aim_rest',):
            if k in o:
                o[k] = float(o[k])
    return ob


def export(path):
    objs = [o for o in bpy.data.objects if o.type in ('MESH', 'EMPTY')]
    util.export_glb(path, objects=objs, draco=True)
    me = [o for o in objs if o.type == 'MESH']
    print(f'[f4] {path} {os.path.getsize(path)} B, {sum(U.tri_count(o) for o in me)} tris, {sum(len(o.data.materials) for o in me)} primitives, {len(objs)} nodes')


def export_lod(path, target=34000):
    """The parked aircraft as one mesh, its front pilot (hidden in the cockpit view) and the parts a paint can hide, each under
    its name in the full file; colour map of 1024²: far away and while the full files load."""
    ob = AF.assemble(*AF.collect(), game_materials())
    SK.apply(SK.ensure(), SK.material('skin_lod', '', True))
    drop, own = ('chute', 'interior_lite', 'strips'), ('pilot', 'pod', 'strip_fin', 'centre_tank', 'parts_2020', 'chaff')
    me = [o for n, o in ob.items() if o.type == 'MESH' and n not in drop]
    for n in drop:
        bpy.data.objects.remove(ob[n])
    for o in me:
        w = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = w
    U.join([ob.pop(n) for n in GROUPS['chaff']], 'chaff')
    ob['chaff'] = bpy.data.objects['chaff']
    single = [ob[n] for n in own]
    body = [o for o in bpy.data.objects if o.type == 'MESH' and o not in single]
    parts = [U.join(body, 'f4_lod'), *single]
    n0 = sum(U.tri_count(o) for o in parts)
    root = U.empty('F4_lod', size=1.0)
    for o in parts:
        o.data.transform(o.matrix_world)
        o.matrix_world.identity()
        m = o.modifiers.new('dec', 'DECIMATE')
        m.ratio, m.use_collapse_triangulate = min(1, target / n0), True
        with bpy.context.temp_override(object=o, active_object=o):
            bpy.ops.object.modifier_apply(modifier='dec')
        o.data.shade_smooth()
        o.data.set_sharp_from_angle(angle=.7)
        o.parent = root
    for n, o in zip(own, single):
        o.name = n
    objs = [root, *parts]
    for n in ('contact_nose', 'contact_main_L', 'contact_main_R'):
        e = U.empty(n + '_', ob[n].matrix_world.translation, size=.05)
        e.parent = root
        objs.append(e)
    util.export_glb(path, objects=objs, draco=True)
    print(f'[f4] LOD {n0} -> {sum(U.tri_count(o) for o in parts)} tris, {sum(len(o.data.materials) for o in parts)} primitives, {path} {os.path.getsize(path)} B')


THUMB_RIGHT = ('50yil',)                    # the eyes on its fin are on the right side only


def thumbs(o):
    """Menu pictures like those of the F-35 and KAAN: their apron, sky, light and camera (airshow/render.py), 800 x 450."""
    import importlib.util
    import json
    spec = importlib.util.spec_from_file_location('airshow_render', os.path.join(HERE, '..', 'airshow', 'render.py'))
    AR = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(AR)
    index = json.load(open(os.path.join(util.REPO, 'assets', 'aircraft', 'f4', 'liveries.json'), encoding='utf-8'))
    ids = ['', *index] if o['thumb'] is True else o['thumb'].split(',')      # '' = the plain greys
    k = 1.10                                                   # further off than for the F-35A (15.67 m): as large in the picture
    for n in ids:
        t = time.time()
        ob = scene()
        SK.apply(SK.ensure(), SK.material('skin', '_' + n if n else ''))
        AF.pose(ob, 'down')
        for h in index[n].get('hide', []) if n else ():
            for m in ob:
                if m == h or m in GROUPS.get(h, ()):
                    ob[m].hide_render = True
        AR.apron(-G.CG_H + .002)
        side = -1 if n in THUMB_RIGHT else 1
        az = 229 * side
        sky = util.nishita_sky(17, az, .36)
        for q in sky.node_tree.nodes:
            if q.type == 'TEX_SKY' and hasattr(q, 'sun_intensity'):
                q.sun_intensity = .35
        util.add_sun(17, az, 3.2, 1.25).data.color = (1., .865, .713)
        util.setup_cycles(o['samples'], width=800, height=450)
        sc = bpy.context.scene
        sc.cycles.max_bounces = sc.cycles.transparent_max_bounces = 6
        sc.view_settings.view_transform = 'AgX'
        sc.view_settings.look = 'AgX - Medium High Contrast'
        sc.view_settings.exposure = -.68
        sc.render.image_settings.file_format, sc.render.image_settings.quality, sc.render.image_settings.color_mode = 'JPEG', 94, 'RGB'
        cam = util.add_camera((-15.7 * k * side, 16.8 * k, .61 * k), (.11 * k * side, .91 * k, -.21 * k), 48)
        cam.data.clip_end = 2500
        path = os.path.join(RENDERS, f'thumb_{n}.jpg' if n else 'thumb.jpg')
        util.render_still(path + '.new.jpg')
        os.replace(path + '.new.jpg', path)
        print(f'[f4] {os.path.basename(path)} {os.path.getsize(path)} B {time.time() - t:.1f} s')


if __name__ == '__main__':
    o = args()
    A = os.path.join(util.REPO, 'assets', 'aircraft', 'f4')
    if 'preview' in o:
        preview(o)
    if 'bake' in o:
        scene()
        SK.ensure(bool(o.get('force')))
    if 'export' in o:
        finish(scene())
        export(os.path.join(A, 'f4.glb'))
    if 'thumb' in o:
        thumbs(o)
    if 'lod' in o:
        util.reset_scene()
        export_lod(os.path.join(A, 'f4_lod.glb'))
    if 'cockpit' in o:
        import cockpit
        cockpit.build(os.path.join(A, 'f4_cockpit.glb'))
    if 'crew' in o:
        import cockpit
        cockpit.crew_alone(os.path.join(util.REPO, 'renders', 'aircraft', 'f4', 'crew.glb'), os.path.abspath(o['crew']))
