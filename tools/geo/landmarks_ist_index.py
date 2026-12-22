"""İstanbul landmarks: merge the per-landmark metadata written by the Blender generators (blender/landmarks_ist/*.py)
into assets/ist/landmarks/index.json (same schema as assets/sf/landmarks/index.json) and write data/ist/bridges.json
(CONTRACTS-IST.md §3: per bridge { id, name, x, z, axis, half, deck: [{ s, bottom, top }], towerTop, clear }).

Landmarks whose <id>.json carries "group": "<g>" (work in progress, e.g. the A group: silhouettes_a.py / mosques_a.py)
are left out of index.json and written to index_<g>.json instead; the game loads those only with ?lm=<g>
(src/world-sf/landmarks.js), except a map's default groups (src/world-sf/landmark-groups.js LM_DEFAULT: İstanbul 'ty',
the mosque kit, loaded without a flag; ?lm=old falls back to the index.json models).

Usage: GEO_REGION=ist .venv/bin/python tools/geo/landmarks_ist_index.py [--groups-only]
  --groups-only: write only the index_<g>.json files (a checkout without the other landmarks' JSONs must not rewrite
                 index.json / data/ist/bridges.json)
"""
import glob
import json
import os
import struct
import sys

sys.path.insert(0, os.path.dirname(__file__))
from geo import ASSETS_DIR, DATA_DIR, ROOT, REGION_ID  # noqa: E402

DIR = os.path.join(ASSETS_DIR, 'landmarks')
ORDER = ['bogazici', 'fsm', 'yss', 'galata_bridge', 'ataturk_bridge', 'halic_metro', 'halic_bridge', 'galata_kulesi',
         'kiz_kulesi', 'camlica_kulesi', 'camlica_camii', 'sultanahmet', 'ayasofya', 'suleymaniye', 'yeni_cami', 'topkapi',
         'dolmabahce', 'rumeli_hisari', 'haydarpasa', 'sapphire', 'skyline']

# Where a building's textured middle model gives way to the flat far one (one draw call, landmarks.js collapseLod), m.
# A 4 m window bay is 1.6 px at 2.4 km (1080 lines, 60 degrees): the textured model shows nothing more from there on, but
# costs 5-8 draw calls per building. With 48 landmarks round the old town that was 80 calls and half of the drawing time.
NEAR, FAR = 1000, 2400
LOD_DIST = {'camlica_camii': (1400, 3600), 'camlica_camii_ty': (1400, 3600), 'galata_bridge': (1200, 2600), 'ataturk_bridge': (1200, 2600),
            'galata_bridge_ty': (1200, 2600), 'ahirkapi_feneri': (400, 900), 'beyazit_kulesi': (700, 1500)}   # (slim towers: six materials for a few pixels)
KEEP = {'bogazici', 'fsm', 'yss', 'halic_metro', 'halic_metro_ty', 'halic_bridge', 'camlica_kulesi', 'skyline_levent', 'skyline_atasehir', 'skyline_west'}


def lod_dists(d):
    """The generators' own distances are the upper limit (a small kiosk keeps its shorter ones)."""
    if d['id'] not in KEEP and len(d['lods']) == 3:
        for l, m in zip(d['lods'], LOD_DIST.get(d['id'], (NEAR, FAR))):
            l['dist'] = min(l['dist'], m)


# Floodlight at night: the textured masonry glows with its own texture (the runtime scales every *_emit material with the night
# factor). A grey factor made the mosques and palaces flat grey; warm lamps of about 2700 K, brighter on the light stone.
WARM = {'stone': (0.46, 0.33, 0.185), 'wall': (0.46, 0.33, 0.185), 'drum': (0.40, 0.285, 0.16), 'drumw': (0.40, 0.285, 0.16), 'palace': (0.42, 0.31, 0.18),
        'palacety': (0.42, 0.31, 0.18), 'cream': (0.40, 0.29, 0.165), 'annex': (0.36, 0.26, 0.15), 'banded': (0.40, 0.29, 0.165), 'brick': (0.36, 0.27, 0.17),
        'kizstone': (0.46, 0.34, 0.20), 'ochre': (0.30, 0.30, 0.27)}
DAY = {'ochre': (0.80, 0.89, 1.0, 1.0)}        # Ayasofya's plaster is a pale salmon; the texture alone reads orange


def floodlight(path):
    """Write the factors into a published GLB (JSON chunk only; meshes and textures stay byte for byte)."""
    b = open(path, 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + n])
    old = json.dumps(j['materials'])
    for m in j['materials']:
        k = m['name'].split('_', 1)[-1].removesuffix('_emit')
        if m['name'].endswith('_emit') and 'emissiveTexture' in m and k in WARM:
            m['emissiveFactor'] = list(WARM[k])
            if k in DAY:
                m.setdefault('pbrMetallicRoughness', {})['baseColorFactor'] = list(DAY[k])
    if json.dumps(j['materials']) == old:
        return False
    t = json.dumps(j, separators=(',', ':'), ensure_ascii=False).encode()
    t += b' ' * (-len(t) % 4)
    rest = b[20 + n:]
    with open(path + '.new', 'wb') as f:
        f.write(b'glTF' + struct.pack('<III', 2, 20 + len(t) + len(rest), len(t)) + b'JSON' + t + rest)
    os.replace(path + '.new', path)
    return True


def main():
    assert REGION_ID == 'ist', 'run with GEO_REGION=ist'
    items = []
    for p in sorted(glob.glob(os.path.join(DIR, '*.json'))):
        if os.path.basename(p) == 'index.json':
            continue
        d = json.load(open(p))
        if not d.get('lods'):
            continue
        missing = [l['url'] for l in d['lods'] if not os.path.exists(os.path.join(ROOT, l['url']))]
        if missing:
            print('skip', d['id'], 'missing', missing)
            continue
        lod_dists(d)
        lit = [l['url'] for l in d['lods'] if floodlight(os.path.join(ROOT, l['url']))]
        if lit:
            print('floodlight', d['id'], len(lit))
        items.append(d)
    items.sort(key=lambda d: (ORDER.index(d['id']) if d['id'] in ORDER else 99, d['id']))
    groups = {}
    for d in [d for d in items if d.get('group')]:
        groups.setdefault(d['group'], []).append(d)
    items = [d for d in items if not d.get('group')]
    for g, lst in sorted(groups.items()):
        json.dump({'version': 1, 'map': 'ist', 'group': g,
                   'note': f'Generated by tools/geo/landmarks_ist_index.py: landmark group "{g}", loaded with ?lm={g}.',
                   'landmarks': lst}, open(os.path.join(DIR, f'index_{g}.json'), 'w'), separators=(',', ':'))
        print(f"index_{g}.json: {len(lst)} landmarks ({', '.join(d['id'] for d in lst)}), LOD0 tris "
              f"{sum(d.get('tris', {}).get('0', 0) for d in lst)}")
    if '--groups-only' in sys.argv:
        return
    have = {d['id'] for d in items}
    lost = [k for k in ('bogazici', 'galata_kulesi', 'topkapi') if k not in have]
    if lost and '--force' not in sys.argv:
        sys.exit(f'refusing to rewrite index.json / bridges.json: no JSON for {lost} in {DIR} (a checkout without the '
                 'built landmarks; use --groups-only, or --force)')
    bridges = []
    for d in items:
        b = d.pop('bridge', None)
        if b:
            d['kind'] = 'bridge'  # Retain the model type in the base index used by city_ist.
            bridges.append({'id': d['id'], 'name': d['name'], **b})
    out = {'version': 1, 'map': 'ist',
           'note': 'Generated by tools/geo/landmarks_ist_index.py from the Blender generators (blender/landmarks_ist).',
           'landmarks': items}
    json.dump(out, open(os.path.join(DIR, 'index.json'), 'w'), separators=(',', ':'))
    bj = {'version': 1, 'note': 'Generated by tools/geo/landmarks_ist_index.py. x, z: main-span centre (local m); axis: '
          'heading of the deck in the local map frame (deg, 0 = grid north, clockwise; the model +Y); half: tower '
          'spacing / 2 (main span / 2); deck: underside (bottom) and top of the deck incl. barriers, m MSL, every 25 m '
          'at s m along the axis from x, z; towerTop: m MSL; clear: lowest underside within |s| <= half - 40.',
          'bridges': bridges}
    json.dump(bj, open(os.path.join(DATA_DIR, 'bridges.json'), 'w'), indent=1)
    tot = 0
    tris0 = 0
    for d in items:
        size = sum(os.path.getsize(os.path.join(ROOT, l['url'])) for l in d['lods'])
        tot += size
        tris0 += d.get('tris', {}).get('0', 0)
        print(f"{d['id']:16s} {d['name']:30s} tris={d.get('tris')} coll={len(d.get('collision', []))} "
              f"lights={len(d.get('lights', []))} {size / 1e6:.2f} MB")
    tex = sum(os.path.getsize(p) for p in glob.glob(os.path.join(DIR, '**', '*'), recursive=True)
              if os.path.isfile(p) and '/_' not in p.replace(DIR, ''))
    print(f'{len(items)} landmarks, GLBs {tot / 1e6:.1f} MB, published dir {tex / 1e6:.1f} MB, LOD0 tris {tris0}; '
          f'{len(bridges)} bridges -> data/ist/bridges.json')


if __name__ == '__main__':
    main()
