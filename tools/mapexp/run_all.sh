#!/bin/sh
# Every variant × device profile of the İstanbul comparison (tools/mapexp/capture.mjs). Needs the dev server:
#   node tools/serve.mjs 5197 --assets-from https://fs.erenailab.com
# usage: tools/mapexp/run_all.sh <out dir> [variants (default "a b c d e")] [profiles (default "desktop phone")]
#        CAPTURE_ARGS="--regions sultanahmet" tools/mapexp/run_all.sh …   (extra capture.mjs arguments)
OUT=${1:-.cache/mapexp/run}; VARIANTS=${2:-"a b c d e"}; PROFILES=${3:-"desktop phone"}
export PERF_BASE=${PERF_BASE:-http://localhost:5197/}
for p in $PROFILES; do for v in $VARIANTS; do
  # "a2" = a second run of A (run-to-run noise floor)
  vv=$v; [ "$v" = a2 ] && vv=a
  timeout 1500 node tools/mapexp/capture.mjs --variant "$vv" --tag "$v" --profile "$p" --out "$OUT" $CAPTURE_ARGS || echo "FAILED $p $v"
done; done
