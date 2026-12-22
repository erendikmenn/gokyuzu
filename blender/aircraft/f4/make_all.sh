#!/bin/sh
# F-4E 2020 asset pipeline. Run from the repo root:  sh blender/aircraft/f4/make_all.sh
#   1. exterior geometry, one UV atlas, Cycles bakes (position, normal, part, class, occlusion) -> assets/aircraft/f4/_bake
#      (tied to the hash of the mesh: --bake after every change of a part in the atlas, then paint everything again)
#   2. trace.py: special artwork from openly licensed photographs (renders/ref/f4/orig, sources in docs/aircraft/f4-veri.md)
#      -> assets/aircraft/f4/_art; skipped when the photographs are not there and the art is
#   3. textures.py: plain greys, roughness, relief -> tex/; every paint of liveries/ -> tex/f4_color_<id>.jpg, liveries.json
#   4. livery packages, exterior GLB, LOD, cockpit (faces drawn by cockpit_art.py, light baked), then KTX2 and the phone copies (tools/assets/textures.mjs)
#   5. menu pictures (--thumb): one per paint, on the apron and in the light of the F-35's and KAAN's -> renders/aircraft/f4
set -e
BLENDER="${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}"
PY=.venv/bin/python
D=assets/aircraft/f4
build() { "$BLENDER" -b -P blender/aircraft/f4/build.py -- "$@"; }
build --bake
[ -d renders/ref/f4/orig ] && $PY blender/aircraft/f4/trace.py
$PY blender/aircraft/f4/textures.py
rm -f $D/liveries.json
IDS="panterler 50yil ataturk 60yil nato70 panter kamuflaj"      # the order of the menu
$PY blender/aircraft/f4/textures.py --livery "$(echo $IDS | tr ' ' ',')"
for L in $IDS; do
  $PY blender/common/livery_glb.py $D/f4_livery_$L.glb skin=$D/tex/f4_color_$L.jpg skin_lod=$D/tex/f4_color_${L}_lod.jpg --colour etc1s
done
build --export --lod
$PY blender/aircraft/f4/cockpit_art.py
build --cockpit
node tools/assets/textures.mjs --only aircraft/f4
build --thumb
