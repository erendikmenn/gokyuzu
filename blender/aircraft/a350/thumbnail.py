"""Render the actual A350 model on the same apron as the A320neo menu card."""
import os
from pathlib import Path
import sys

here = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path[:0] = [str(here), str(here.parents[1] / 'common'), str(here.parent / 'a320neo')]
import util
import hull, foils, trent, gear
from mesh import Model, ROOT, G

os.environ.setdefault('GOKYUZU_RENDER_OUT', str(ROOT / 'renders/aircraft/a350'))
import render as apron

util.reset_scene()
model = Model(False)
for part in (hull, foils, trent, gear):
    part.build(model)
model.emit()
Path(apron.OUT).mkdir(parents=True, exist_ok=True)
apron.ZG = -G.datum
apron.build_ground('apron')
apron.sky(6.5, 292., 1.0)
apron.cycles(1200, 675, apron.SAMPLES, exposure=.58)
eye, target = (-92, 101, -1.4), (0, 1.2, .1)
apron.apron_context(eye, target)
apron.cam(eye, target, apron.arg('--lens', 74.))
scene = apron.bpy.context.scene
scene.render.image_settings.file_format = 'JPEG'
scene.render.image_settings.quality = 90
scene.render.filepath = str(Path(apron.OUT) / 'thumb.jpg')
apron.bpy.ops.render.render(write_still=True)
