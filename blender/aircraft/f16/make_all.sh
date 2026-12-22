#!/bin/sh
# F-16C full asset pipeline. Run from the repo root:  sh blender/aircraft/f16/make_all.sh [--no-renders]
#   1. nozzle texture + cockpit panel art (PIL)     -> assets/aircraft/f16/tex/, blender/aircraft/f16/build/art/
#   2. AO bake of the exterior (Cycles)             -> tex/skin_ao.png
#   3. skin atlas incl. AO (numpy/PIL)              -> tex/skin_color.jpg, skin_normal.png, skin_orm.png
#   4. cockpit bake (albedo x soft light, Cycles) + GLB export
#        -> assets/aircraft/f16/f16.glb (exterior + interior_lite), f16_cockpit.glb (detailed cockpit), f16_lod.glb
#   4b. display liveries (repo + local brand)    -> assets/aircraft/f16/f16_livery_<name>.glb, liveries.json
#   5. Cycles renders + menu thumbnail              -> renders/aircraft/f16/
set -e
BLENDER="${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}"   # Blender 5.2; override with the BLENDER env var
B="perl -e 'alarm 1800; exec @ARGV' \"\$BLENDER\""
PY=.venv/bin/python
$PY blender/aircraft/f16/f16_ck_art.py
$PY blender/aircraft/f16/textures.py --nozzle
# the exterior skin (AO bake + atlas) is only rebuilt when missing, so re-running the pipeline keeps the exterior
# byte-identical (delete tex/skin_ao.png to force a re-bake)
if [ ! -f assets/aircraft/f16/tex/skin_ao.png ]; then
  [ -f assets/aircraft/f16/tex/skin_color.jpg ] || $PY blender/aircraft/f16/textures.py
  eval $B -b -P blender/aircraft/f16/build.py -- --bake
  $PY blender/aircraft/f16/textures.py
fi
eval $B -b -P blender/aircraft/f16/build.py -- --export --lod
# display liveries: the published ones in blender/aircraft/f16/liveries/ (git) plus any local brand file
# liveries/f16/<name>.py (outside git, blender/common/brand.py; skipped with GOKYUZU_BRAND=off): base colour on the same
# atlas -> a livery package GLB + assets/aircraft/f16/liveries.json (src/aircraft/livery.js); KTX2 / phone copy:
# node tools/assets/textures.mjs afterwards, like every export (the paints below liveries/ but soloturk: with --colour etc1s, about 1 MB each).
# Not run here, because they work on the finished KTX2 / Draco files; by hand after textures.mjs, in this order:
#   node tools/assets/f16/cockpit-crew.mjs   cuts the controls out of ck_main, adds the pilot (hands, legs) to both cockpits
#   node tools/assets/f16/gear.mjs           the detailed landing gear, wells and doors in f16.glb and its phone copy
#   node tools/assets/f16/exterior.mjs       intake duct, nozzle petals, speedbrakes, tail ends, the pilot in the same two files
rm -f assets/aircraft/f16/liveries.json
for L in $($PY blender/common/brand.py liveries f16); do
  $PY blender/aircraft/f16/textures.py --livery $L
  $PY blender/common/livery_glb.py assets/aircraft/f16/f16_livery_$L.glb \
    skin=assets/aircraft/f16/tex/skin_color_$L.jpg skin_lod=assets/aircraft/f16/tex/skin_color_${L}_lod.jpg
done
$PY blender/aircraft/f16/livery_order.py assets/aircraft/f16/liveries.json   # the menu's order
if [ "$1" != "--no-renders" ]; then
  eval $B -b -P blender/aircraft/f16/build.py -- --renders
  # one menu thumbnail per display livery (thumb_<name>.jpg; src/ui/menu.js shows the chosen paint's)
  for L in $($PY blender/common/brand.py liveries f16); do
    eval $B -b -P blender/aircraft/f16/build.py -- --renders --shots thumb --livery $L
  done
  eval $B -b -P blender/aircraft/f16/build.py -- --renders --shots cockpit,ck_game,ck_front,ck_left,ck_right,ck_ref00,ck_ref08,ck_hud --samples 160
fi
echo 'Next: node tools/assets/textures.mjs, then tools/assets/f16/cockpit-crew.mjs, gear.mjs and exterior.mjs (see above)'
