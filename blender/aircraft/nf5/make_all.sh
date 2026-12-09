#!/bin/sh
# NF-5A full asset pipeline. Run from the repo root:  sh blender/aircraft/nf5/make_all.sh
#   1. UV unwrap + Cycles bakes of the exterior (position / normal / class / AO) -> assets/aircraft/nf5/_bake/*.npy
#      (only when missing; delete assets/aircraft/nf5/_bake to force a re-bake)
#   2. exterior atlas (numpy/PIL, world-space paint)  -> assets/aircraft/nf5/tex/nf5_color.png, nf5_orm.png, nf5_normal.png (+ _lod)
#   3. display liveries (repo + local brand)           -> assets/aircraft/nf5/nf5_livery_<name>.glb, liveries.json
#   4. cockpit: panel / console art (PIL), cockpit bake (albedo x soft light, Cycles; only when missing, delete
#      tex/nf5_cockpit.jpg to force) -> assets/aircraft/nf5/nf5_cockpit.glb (root 'interior')
set -e
BLENDER="${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}"   # Blender 5.2; override with the BLENDER env var
B="perl -e 'alarm 1800; exec @ARGV' \"\$BLENDER\""
PY=.venv/bin/python
if [ ! -f assets/aircraft/nf5/_bake/uv_hash.txt ]; then
  eval $B -b -P blender/aircraft/nf5/build.py -- --bake
fi
$PY blender/aircraft/nf5/textures.py
# display liveries: the published ones in blender/aircraft/nf5/liveries/ (git) plus any local brand file
# liveries/nf5/<name>.py (outside git, blender/common/brand.py; skipped with GOKYUZU_BRAND=off): base colour on the same
# atlas -> a livery package GLB + assets/aircraft/nf5/liveries.json (src/aircraft/livery.js); KTX2 / phone copy:
# node tools/assets/textures.mjs afterwards, like every export.
rm -f assets/aircraft/nf5/liveries.json
for L in $($PY blender/common/brand.py liveries nf5); do
  $PY blender/aircraft/nf5/textures.py --livery $L
  $PY blender/common/livery_glb.py assets/aircraft/nf5/nf5_livery_$L.glb \
    skin=assets/aircraft/nf5/tex/nf5_color_$L.jpg skin_lod=assets/aircraft/nf5/tex/nf5_color_${L}_lod.jpg
done
$PY blender/aircraft/nf5/cockpit_art.py
eval $B -b -P blender/aircraft/nf5/build.py -- --cockpit
# 5. exterior GLB (nf5.glb, ~45k tris) + LOD (nf5_lod.glb, single lodUrl like the F-16/F-22: aircraft-lod.js grafts it
#    onto the full GLB's node skeleton, so there is no LOD2), the review renders + thumb.jpg (renders/aircraft/nf5; this
#    step re-exports the cockpit GLB), then KTX2 + phone copies of every GLB (last: it rewrites the GLBs in place)
eval $B -b -P blender/aircraft/nf5/build.py -- --export --lod
eval $B -b -P blender/aircraft/nf5/build.py -- --renders
# one menu thumbnail per display livery (thumb_<name>.jpg; src/ui/menu.js shows the chosen paint's)
for L in $($PY blender/common/brand.py liveries nf5); do
  eval $B -b -P blender/aircraft/nf5/livery_thumb.py -- $L
done
node tools/assets/textures.mjs --only aircraft/nf5
