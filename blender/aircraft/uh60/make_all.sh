#!/bin/sh
# UH-60M full asset pipeline. Run from the repo root:  sh blender/aircraft/uh60/make_all.sh [--quick] [--no-renders]
#   1. geometry, bakes (hull position / normal / AO, hardware atlas, interior light), skins (texgen.py) and the three GLBs
#        -> assets/aircraft/uh60/uh60.glb, uh60_cockpit.glb, uh60_lod.glb; bakes and maps in _bake/ (outside git and the publish
#        build). --quick keeps the hull's bake: only while no hull vertex and no hull UV has changed
#   2. display liveries (repo + local brand): base colour maps on the same atlases
#        -> uh60_livery_<name>.glb, liveries.json
#   3. menu thumbnails (thumb.jpg, thumb_<name>.jpg) -> renders/aircraft/uh60/
#   4. KTX2 and phone copies of every exported GLB (tools/assets/textures.mjs)
set -e
BLENDER="${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}"   # Blender 5.3; override with the BLENDER env var
PY=.venv/bin/python
A=assets/aircraft/uh60
D=blender/aircraft/uh60
SKIP='' RENDERS=1
for a in "$@"; do case $a in --quick) SKIP=--skipbake;; --no-renders) RENDERS=0;; *) echo "make_all: unknown option $a"; exit 2;; esac; done
mkdir -p $A/_bake renders/aircraft/uh60
TMPDIR="$PWD/$A/_bake"; export TMPDIR
C="$TMPDIR/uh60_build_cache"
run() { perl -e 'alarm 3000; exec @ARGV' "$BLENDER" -b --python-exit-code 1 -P "$@"; }
run $D/build.py -- $SKIP
# the published liveries in blender/aircraft/uh60/liveries/ (git) plus any local brand file liveries/uh60/<name>.py (outside git,
# blender/common/brand.py; skipped with GOKYUZU_BRAND=off)
LIVERIES=$($PY blender/common/brand.py liveries uh60)      # (on its own line: set -e stops here when it fails)
rm -f $A/liveries.json $A/uh60_livery_*.glb "$C/tex/liveries.json"
for L in $LIVERIES; do
  $PY $D/texgen.py "$C" "$C/tex" --livery $L
  $PY blender/common/livery_glb.py $A/uh60_livery_$L.glb hull="$C/tex/hull_base_$L.jpg" parts="$C/tex/parts_base_$L.jpg"
done
[ ! -f "$C/tex/liveries.json" ] || cp "$C/tex/liveries.json" $A/liveries.json
if [ $RENDERS = 1 ]; then
  run $D/render.py -- thumb --glb $A/uh60.glb
  for L in $LIVERIES; do
    run $D/render.py -- thumb --glb $A/uh60.glb --livery $L --maps "$C/tex"
  done
fi
node tools/assets/textures.mjs --only aircraft/uh60
