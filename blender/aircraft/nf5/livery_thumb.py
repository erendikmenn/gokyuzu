# NF-5 menu thumbnail in a display livery: renders/aircraft/nf5/thumb_<name>.jpg (src/ui/menu.js shows it for that
# livery; the standard paint's thumb.jpg comes from build.py --renders). Uses build.py's scene and its thumbnail camera
# without changing build.py: its source minus the final main() call, then build_scene + skin_up('_<name>') + the
# thumbnail part of renders(). Needs the livery colour map (textures.py --livery <name>, make_all.sh step 3).
# Run: blender -b -P blender/aircraft/nf5/livery_thumb.py -- <name>
import os
import sys
import tempfile

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
if len(argv) != 1 or not argv[0].replace('_', '').replace('-', '').isalnum():
    sys.exit('usage: blender -b -P blender/aircraft/nf5/livery_thumb.py -- <livery name>')
name = argv[0]
here = os.path.dirname(os.path.abspath(__file__))
src_path = os.path.join(here, 'build.py')
src = open(src_path).read().rstrip()
if not src.endswith('main()'):
    sys.exit('livery_thumb: build.py no longer ends with main(); update this script')
sys.argv = [sys.argv[0]]
ns = {'__file__': src_path, '__name__': 'nf5_build'}
exec(compile(src[:-len('main()')], src_path, 'exec'), ns)

import bpy  # noqa: E402

ns['build_scene']()
ns['skin_up'](f'_{name}')
# scene setup (cameras, ground, sky, sun) as renders() does, without rendering skinview()'s review shots: its
# render_still is swapped for one that only records the lights as they are set for the 34front shot (the thumbnail's)
util, sc = ns['util'], bpy.context.scene
render_still, lit = util.render_still, {}
def _setup_only(path):
    if sc.camera and sc.camera.name == 'cam_34front':
        lit.update({o.name: o.rotation_euler.copy() for o in sc.objects if o.type == 'LIGHT'})
util.render_still = _setup_only
try:
    with tempfile.TemporaryDirectory() as tmp:
        ns['skinview'](tmp, 128, 100)
finally:
    util.render_still = render_still
if not lit:
    sys.exit('livery_thumb: skinview() has no cam_34front shot any more; update this script')
for n, rot in lit.items():
    sc.objects[n].rotation_euler = rot
sc.render.resolution_x, sc.render.resolution_y = 800, 450
sc.render.resolution_percentage = 100
sc.camera = bpy.data.objects['cam_34front']
bpy.data.objects['r_ground'].hide_render = False
sc.render.image_settings.file_format = 'JPEG'
sc.render.image_settings.quality = 88
out = os.path.join(ns['RENDERS'], f'thumb_{name}.jpg')
render_still(out)
print(f'[nf5] livery thumbnail -> {out}')
