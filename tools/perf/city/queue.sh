#!/bin/bash
# queue.sh win <version>: hands the planned jobs of a version to the Windows agent (it runs one at a time, in name order; a job gets its .json name
#   once it is there in full: the agent stops on a file that is still being written).
# queue.sh mini: runs the Mac mini's jobs one after the other, each under the machine's measuring lock; job.mjs waits until nobody else is at work.
# queue.sh al <version>: brings the results from Windows.
K=${KUYRUK:-$HOME/isler/sehir-kuyrugu}; H=${WINHOST:-erendikmen}; R='C:\Users\dikme\gokyuzu-test'; T=$(cd "$(dirname "$0")" && pwd)
case $1 in
win) D=$(mktemp -d); for f in "$K"/is/win/"$2"--*.json; do n=$(basename "$f" .json); cp "$f" "$D/$n.is.json"
    python3 -c 'import json,sys; r=sys.argv[1]; v,n=sys.argv[2:]; print(json.dumps({"script":r+"\\sehir\\surum\\"+v+"\\tools\\perf\\city\\job.mjs","args":[r+"\\sehir\\is\\"+n+".json"],"env":{"KUYRUK":r+"\\sehir"}}))' "$R" "$2" "$n" > "$D/$n.json"; done
  for f in "$D"/*.is.json; do n=$(basename "$f" .is.json); scp -q -o BatchMode=yes "$f" "$H:C:/Users/dikme/gokyuzu-test/sehir/is/$n.json" && scp -q -o BatchMode=yes "$D/$n.json" "$H:C:/Users/dikme/gokyuzu-test/kuyruk/$n.gelen" && ssh -n -o BatchMode=yes $H "ren $R\\kuyruk\\$n.gelen $n.json" && echo "windows: $n"; done; rm -r "$D";;
mini) mkdir -p "$K/is/mini/bitti"; while f=$(ls "$K"/is/mini/*.json 2>/dev/null | head -1); [ -n "$f" ]; do [ -e "$K/dur" ] && { echo "dur"; exit; }
    v=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["versions"]["B"])' "$f"); "$HOME/isler/olcum/bin/kilitli.sh" sehir env KUYRUK="$K" node "$K/surum/$v/tools/perf/city/job.mjs" "$f"; mv "$f" "$K/is/mini/bitti/"; done;;
al) mkdir -p "$K/sonuc-win"; ssh -n -o BatchMode=yes $H "cd /d $R\\sehir\\sonuc && tar -cf - $2" | tar -xf - -C "$K/sonuc-win"; ls "$K/sonuc-win/$2";;
*) sed -n 2,5p "$0";; esac
