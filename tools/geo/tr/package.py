"""Join city metadata, while keeping every existing İstanbul asset at its old URL."""
from collections import Counter
from hashlib import sha256
import json

from common import OUT, ROOT, dump
from rasters import INSETS

BASE = ROOT/'assets/ist'
CITY = OUT/'city'


def read(path):
    return json.loads(path.read_text())


def sig(path):
    return sha256(path.read_bytes()).hexdigest()[:16]


def merge_city():
    own = read(CITY/'index.json')
    old = read(BASE/'city/index.json')
    grids = [(g, g.array('height')) for g in INSETS]
    for group, extra in zip(own['levels'], old['levels'], strict=True):
        if (group['dir'], group['size']) != (extra['dir'], extra['size']):
            raise ValueError('Incompatible building levels')
        reserved = {(r['i'], r['j']) for r in extra['tiles']}
        items = [t for t in group['tiles'] if (t['i'], t['j']) not in reserved]
        for row in items:
            # Runtime LOD radii are relative to the ground. Ankara's city centre
            # lies about 900 m above sea level, so the asset's local roof height
            # is not an adequate datum when estimating distance from the camera.
            x = (row['minX']+row['maxX'])/2
            z = (row['minZ']+row['maxZ'])/2
            g, h = next((g, h) for g, h in grids if g.contains(x, z, 0))
            row['ground'] = round(float(h[g.coord(x, z, True)[::-1]]))
        group['tiles'] = items + extra['tiles']
    own['obstacles']['tiles'] = sorted(set(own['obstacles']['tiles'] + old['obstacles']['tiles']))
    own['trees'] = 'trees/region.json'
    dump(CITY/'index.json', own)
    trees = read(CITY/'trees/trees.json')
    extra = read(BASE/'city/trees/trees.json')
    if trees['species'] != extra['species'] or trees['size'] != extra['size']:
        raise ValueError('Tree grids differ')
    trees['tiles'] += extra['tiles']
    trees['counts'] = Counter(trees['counts']) + Counter(extra['counts'])
    dump(CITY/own['trees'], trees)
    return len(trees['tiles']), sum(trees['counts'].values())


def main():
    tiles, trees = merge_city()
    base = read(BASE/'packs.json')
    packs = read(OUT/'packs.json')
    packs['terrain'] = dict(waterDepthSmall='terrain/packs/water_depth_2048.png',
                            waterDepthTiny='terrain/packs/water_depth_1024.png',
                            pins='terrain/packs/pins/index.json')
    packs['airports'] = base['airports']
    packs['prewarm'] = '../ist/'+base['prewarm']
    for key in ('atlasSmall', 'atlasTiny', 'trees'):
        packs['city'][key] = base['city'][key]
    # A phone requests one thinned tile from either URL set. Retain both
    # source signatures, and verify that both have the same presets.
    inherited = base['city']['treesLow']
    for row in packs['city']['treesLow']:
        if not any(p['density'] == row['density'] and p['dir'] == row['dir'] for p in inherited):
            raise ValueError('Tree density pack missing in İstanbul')
        row.update(tiles=tiles, trees=trees)
    joined = [BASE/'city/index.json', BASE/'city/trees/trees.json', BASE/'packs.json',
              CITY/'trees/region.json', OUT/'terrain/packs/pins/index.json', OUT/'terrain/water_depth.png']
    rows = {str(f.relative_to(ROOT)): sig(f) for f in joined}
    packs['sourceParts']['region'] = rows
    packs['sources'].update(rows)
    packs['note'] = 'Regional URL set assembled by tools/geo/tr/package.py from the İstanbul and Türkiye packs.'
    dump(OUT/'packs.json', packs)
    print('Regional city index,', tiles, 'foliage cells with', trees, 'trees')


if __name__ == '__main__':
    main()
