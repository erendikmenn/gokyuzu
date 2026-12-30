"""blender -b -t 2 --factory-startup --python-exit-code 1 -P blender/aircraft/a350/build.py"""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parents[1] / 'common')]
sys.dont_write_bytecode = True
import util
import hull
import foils
import trent
import gear
from mesh import Model, ROOT

OUT = ROOT / 'assets/aircraft/a350'
if any(p.is_symlink() for p in [OUT, OUT.parent, OUT.parent.parent]):
    raise RuntimeError('A350 output must be a local directory')


def export(m, suffix):
    m.emit()
    file = OUT / ('a350'+suffix+'.glb')
    if file.is_symlink():
        raise RuntimeError(file)
    util.export_glb(str(file))
    print(file.name, len(m.parts), 'nodes,', file.stat().st_size, 'bytes')


for lod in (False, True):
    util.reset_scene()
    model = Model(lod)
    for module in (hull, foils, trent, gear):
        module.build(model)
    export(model, '_lod' if lod else '')

import deck
util.reset_scene()
model = Model()
deck.build(model)
export(model, '_cockpit')
