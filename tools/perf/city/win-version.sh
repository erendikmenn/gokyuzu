#!/bin/bash
# win-version.sh <name>…: versions made by version.sh, to the Windows PC (gokyuzu-test\sehir\surum\<name>), with junctions to the shared data.
K=${KUYRUK:-$HOME/isler/sehir-kuyrugu}; H=${WINHOST:-erendikmen}; W='C:\Users\dikme\gokyuzu-test\sehir'; export COPYFILE_DISABLE=1
for n in "$@"; do D=$W\\surum\\$n
  ssh -n -o BatchMode=yes $H "if exist $D (rmdir $D\\assets & rmdir $D\\renders & rmdir $D\\node_modules & rmdir $D\\.cache\\world-stage & rmdir /s /q $D) & mkdir $D\\.cache" 2>/dev/null
  (cd $K/surum/$n && tar --no-xattrs --no-mac-metadata --exclude ./assets --exclude ./renders --exclude ./node_modules --exclude ./.cache --exclude ./tests --exclude ./blender -cf - .) | ssh -o BatchMode=yes $H "tar -xf - -C $D"
  ssh -n -o BatchMode=yes $H "mklink /J $D\\assets $W\\assets & mklink /J $D\\renders $W\\renders & mklink /J $D\\node_modules $W\\node_modules & mklink /J $D\\.cache\\world-stage $W\\stage" > /dev/null; echo "windows: $n"
done
