#!/usr/bin/env python3
"""stage.py <out dir> <map.json> <versions.json> <old stage> <root>…: the World's data for tools/perf/world-serve.mjs, as links (nothing is copied or changed).
A block that map.json names and that is under none of the roots is left out of the copied map.json (eksik.json lists the entries).
A block's name begins its SHA-256, so the same name is the same content wherever it lies."""
import json, os, re, sys
out, index, versions, old, *blocks = map(os.path.abspath, sys.argv[1:])
os.makedirs(out + '/map', exist_ok=True)
def link(a, b):
    if os.path.lexists(b): os.remove(b)
    os.symlink(a, b)
link(index, out + '/map.json'); link(versions, out + '/versions.json')
for n in os.listdir(old):
    if n not in ('map', 'map.json', 'map-worker.js', 'index.html', 'src'): link(old + '/' + n, out + '/' + n)
index_rows = json.load(open(index)); want = {r[0] for r in index_rows.values()}; size = n = 0; have = set()
for root in blocks:   # (all of them: the survey and planet indexes inside the blocks name further ones)
    for d, dirs, files in os.walk(root):
        dirs[:] = [x for x in dirs if x not in ('node_modules', '.git')]
        for f in files:
            if re.fullmatch(r'[0-9a-f]{24}\.bin', f) and f[:24] not in have: have.add(f[:24]); link(d + '/' + f, out + '/map/' + f); size += os.path.getsize(d + '/' + f); n += 1
miss = sorted(want - have); # An index whose own block is missing leaves the directory: the game then flies without that layer, as an older installation does, not with failed requests.
lost = [k for k, r in index_rows.items() if r[0] in miss]; os.remove(out + '/map.json')
json.dump({k: r for k, r in index_rows.items() if r[0] not in miss}, open(out + '/map.json', 'w'))
json.dump(lost, open(out + '/eksik.json', 'w'))
print(f'{n} blocks, {size / 1e9:.2f} GB; map.json names {len(want)}, missing {len(miss)}: {len(lost)} entries left out ({[k for k in lost if "/" not in k]})'); sys.exit(0 if want else 1)
