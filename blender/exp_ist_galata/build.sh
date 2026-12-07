#!/usr/bin/env bash
# EXPERIMENTAL Galata Kulesi: Blender export → KTX2 (tools/assets/textures.mjs on a staging copy) → previews.
#
#   bash blender/exp_ist_galata/build.sh [--no-render]
#
# env:  BLENDER   (default /opt/homebrew/bin/blender)
#       TOOLS     tools/assets directory with `node tools/assets/setup.mjs` done (default: this repo's)
#       OLD_GLB   current model for preview_old.png (default: assets/ist/landmarks/galata_kulesi.glb, else the dev server)
#       SAMPLES   Cycles samples for the previews (default 96)
# Output: assets/ist/_exp/landmarks/galata_kulesi{,_lod1,_lod2}.glb (KTX2), galata_kulesi.phone.glb, galata_kulesi.json,
#         preview_new.png, preview_old.png; _orig/ keeps the pre-KTX export (Blender re-imports, renders).
# textures.mjs skips `_` directories, so it runs on a staging root (assets/ist/landmarks/…) and the results are copied back.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/../.." && pwd)"
BLENDER="${BLENDER:-/opt/homebrew/bin/blender}"
TOOLS="${TOOLS:-$REPO/tools/assets}"
SAMPLES="${SAMPLES:-96}"
OUT="$REPO/assets/ist/_exp/landmarks"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
mkdir -p "$OUT"

echo "== Blender export"
rm -rf "$OUT/_tex"
timeout 900 "$BLENDER" -b --factory-startup -P "$HERE/galata_hq.py" 2>&1 | grep -E "tris|Error|Traceback|done"

echo "== KTX2 ($TOOLS/textures.mjs)"
mkdir -p "$STAGE/assets/ist/landmarks"
cp "$OUT"/galata_kulesi{,_lod1,_lod2}.glb "$STAGE/assets/ist/landmarks/"
timeout 1200 node "$TOOLS/textures.mjs" --root "$STAGE" --only galata_kulesi --report "$OUT/_ktx_report.json" | tail -4
mkdir -p "$OUT/_orig"
cp "$STAGE"/assets/ist/landmarks/_orig/*.glb "$OUT/_orig/" 2>/dev/null || true
cp "$STAGE"/assets/ist/landmarks/galata_kulesi*.glb "$OUT/"

[ "${1:-}" = "--no-render" ] && exit 0
echo "== previews"
KTX="$(ls -d "$TOOLS"/.bin/ktx-*/bin/ktx | head -1)"
OLD="${OLD_GLB:-$REPO/assets/ist/landmarks/galata_kulesi.glb}"
if [ ! -f "$OLD" ]; then
  curl -sf -o "$STAGE/old.glb" http://localhost:5197/assets/ist/landmarks/galata_kulesi.glb
  OLD="$STAGE/old.glb"
fi
python3 "$HERE/ktx2png.py" "$OLD" "$STAGE/old_png.glb" "$KTX"
timeout 900 "$BLENDER" -b --factory-startup -P "$HERE/render_previews.py" -- "$STAGE/old_png.glb" "$OUT/preview_old.png" "$SAMPLES" | grep wrote
python3 "$HERE/ktx2png.py" "$OUT/galata_kulesi.glb" "$STAGE/new_png.glb" "$KTX"     # the shipped KTX2 textures, decoded
timeout 900 "$BLENDER" -b --factory-startup -P "$HERE/render_previews.py" -- "$STAGE/new_png.glb" "$OUT/preview_new.png" "$SAMPLES" | grep wrote
ls -la "$OUT"
