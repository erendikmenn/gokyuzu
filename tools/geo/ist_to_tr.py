"""Carry an İstanbul change over to the Türkiye map's indexes, without its raster cache (tools/geo/tr/package.py needs it).

The Türkiye map streams the İstanbul tiles and landmarks from assets/ist/ but lists them in its own indexes. After
city_patch_ist.py or landmarks_ist_index.py this rewrites only the İstanbul rows of
  assets/tr/city/index.json (tile sizes, triangle and building counts, obstacle tiles), assets/tr/landmarks/index.json and
  assets/tr/packs.json (source signatures of the İstanbul files).
Its own rows stay as they are. Run it again after merging branches that both changed one of these files.

  python3 tools/geo/ist_to_tr.py [--check]      (--check: write nothing, exit 1 when something is out of date)
"""
import json
import os
import sys
from hashlib import sha256
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
IST, TR = ROOT / 'assets/ist', ROOT / 'assets/tr'
CHECK = '--check' in sys.argv
stale = []


def read(p):
    return json.loads(p.read_text())


def put(p, before, after):
    if before == after:
        return
    stale.append(str(p.relative_to(ROOT)))
    if CHECK:
        return
    indent = 1 if p.read_text()[:3] in ('{\n ', '[\n ') else None
    tmp = p.with_suffix('.tmp')
    tmp.write_text(json.dumps(after, ensure_ascii=False, indent=indent, separators=None if indent else (',', ':')))
    os.replace(tmp, p)


def city():
    p = TR / 'city/index.json'
    own, ist = read(p), read(IST / 'city/index.json')
    new = json.loads(json.dumps(own))
    for a, b in zip(new['levels'], ist['levels'], strict=True):
        assert (a['dir'], a['size']) == (b['dir'], b['size'])
        rows = {(t['i'], t['j']): t for t in b['tiles']}
        a['tiles'] = [rows.pop((t['i'], t['j']), t) for t in a['tiles']] + list(rows.values())
    put(p, own, new)


def landmarks():
    p = TR / 'landmarks/index.json'
    own = read(p)
    base, ty = read(IST / 'landmarks/index.json')['landmarks'], read(IST / 'landmarks/index_ty.json')['landmarks']
    replaced = {m['replaces'] for m in ty if 'replaces' in m}
    mine = [m for m in own['landmarks'] if m['lods'][0]['url'].startswith('assets/tr/')]
    put(p, own, {**own, 'landmarks': [m for m in base if m['id'] not in replaced] + ty + mine})


def packs():
    p = TR / 'packs.json'
    own = read(p)
    new = json.loads(json.dumps(own))
    for part in (new['sourceParts']['region'], new['sources']):
        for f in part:
            if f in own['sourceParts']['region']:
                part[f] = sha256((ROOT / f).read_bytes()).hexdigest()[:16]
    put(p, own, new)


city()
landmarks()
packs()
print('out of date:' if CHECK else 'updated:', ', '.join(stale) or 'nothing')
sys.exit(1 if CHECK and stale else 0)
