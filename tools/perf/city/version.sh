#!/bin/bash
# version.sh <git ref> <name>: an export of a branch that can be measured, in $KUYRUK/surum/<name> (default ~/isler/sehir-kuyrugu), with this checkout's
# measuring tools over it (a new folder every time: an existing name is refused, nothing is deleted), the map worker built, and links to the packages, the game files and the World's data.
set -e; T=$(cd "$(dirname "$0")/../../.." && pwd); K=${KUYRUK:-$HOME/isler/sehir-kuyrugu}; ref=$1; D=$K/surum/$2
sha=$(git -C "$T" rev-parse --short "$ref^{commit}"); [ -e "$D" ] || [ -e "$D.yeni" ] && { echo "$2 is there already: take a new name"; exit 1; }; mkdir -p "$D.yeni"
git -C "$T" archive "$sha" | tar -xf - -C "$D.yeni"
for d in tools/perf tools/qa; do (cd "$T" && tar -cf - $d) | tar -xf - -C "$D.yeni"; done
cd "$D.yeni"; mkdir -p .cache .world; ln -s "$K/node_modules" node_modules; ln -s "$K/assets" assets; [ -e renders ] || ln -s "$K/renders" renders; ln -s "$K/stage" .cache/world-stage
node_modules/.bin/esbuild src/maps/world/cover-worker.js --bundle --minify --format=iife --outfile=.world/map-worker.js --log-level=warning
echo "{\"ref\":\"$ref\",\"commit\":\"$sha\"}" > .world/version.json; mv "$D.yeni" "$D"; echo "$2 $sha"
