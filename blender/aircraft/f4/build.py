"""F-4E 2020 build script (Blender 5.2, headless). Run from the repo root:

  Blender -b -P blender/aircraft/f4/build.py -- --preview [names] [--samples N] [--normals]

Stages so far:
  --preview   neutral Cycles views of the bare shape into renders/aircraft/f4/shape/ (names: comma list of VIEWS)
  --normals   with --preview: back faces glow red (winding and gap check)
  --pose      with --preview: up, half, open (everything moved to its stop), down
Wrap every run in a time limit: perl -e 'alarm 1800; exec @ARGV' Blender -b -P ...
"""
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, '..', '..', 'common'))
for m in ('geom', 'mesh', 'bpyutil', 'gear', 'detail', 'airframe'):
    sys.modules.pop(m, None)

import bpy  # noqa: E402
import util  # noqa: E402
import geom as G  # noqa: E402
import bpyutil as U  # noqa: E402
import airframe as AF  # noqa: E402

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


if __name__ == '__main__':
    o = args()
    if 'preview' in o:
        preview(o)
