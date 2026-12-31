#!/bin/bash
# win-data.sh: the game files and the packages for the Windows PC (gokyuzu-test\sehir), once; files that are there in full are left out. (World data: the blocks blocks.mjs lists, into sehir\stage\map.)
K=${KUYRUK:-$HOME/isler/sehir-kuyrugu}; H=${WINHOST:-erendikmen}; W='C:\Users\dikme\gokyuzu-test\sehir'; export COPYFILE_DISABLE=1; O="-n -o BatchMode=yes"
ssh $O $H "if not exist $W\\stage\\map mkdir $W\\stage\\map & if not exist $W\\assets mkdir $W\\assets & if not exist $W\\renders mkdir $W\\renders & if not exist $W\\surum mkdir $W\\surum & if not exist $W\\is mkdir $W\\is"
T=$(mktemp -d)
ssh $O $H "powershell -NoProfile -Command \"Get-ChildItem $W\\assets,$W\\renders,$W\\node_modules -Recurse -File -ea 0 | % { \$_.FullName.Substring($((${#W} + 1))).Replace([char]92,[char]47) + [char]9 + \$_.Length }\"" | tr -d '\r' | sort > $T/orada
cd "$K"; find -L assets renders node_modules/three/package.json node_modules/three/build node_modules/three/examples/jsm -type f ! -name '.DS_Store' -exec stat -L -f "%N%t%z" {} + | sort > $T/burada
comm -23 $T/burada $T/orada | cut -f1 > $T/liste; echo "$(wc -l < $T/liste) dosya gidecek"
split -n l/4 $T/liste $T/p. 2>/dev/null || split -l $(( $(wc -l < $T/liste) / 4 + 1 )) $T/liste $T/p.
for p in $T/p.*; do nice tar --no-xattrs --no-mac-metadata -chf - -T $p | ssh -o BatchMode=yes $H "tar -xf - -C $W" & done; wait; rm -r $T; echo "veri tamam"
