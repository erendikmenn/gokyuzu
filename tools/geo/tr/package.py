"""Join city metadata, while keeping every existing İstanbul asset at its old URL."""
from collections import Counter
from hashlib import sha256
import json

from common import DATA, OUT, ROOT, dump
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
            if 'ground' not in row:                  # towns/build.py writes its own, all over the country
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


def merge_landmarks():
    # Mirror the default İstanbul group, including the updated domes and bridges.
    inherited = read(BASE/'landmarks/index.json')['landmarks']
    upgrades = read(BASE/'landmarks/index_ty.json')['landmarks']
    replaces = {record['replaces'] for record in upgrades if 'replaces' in record}
    sites = [s for s in inherited if s['id'] not in replaces] + upgrades
    reserved = {s['id'] for s in read(ROOT/'data/ist/landmarks.json')['landmarks']}
    for pin in read(DATA/'landmarks.json')['landmarks']:
        if pin['id'] in reserved:
            continue
        model = read(OUT/'landmarks'/(pin['id']+'.json'))
        if model['origin'] != {k: pin[k] for k in ('x', 'z')}:
            raise ValueError('Rebuild landmark at its current address '+pin['id'])
        sites.append(model)
    for site in sites:
        for level in site['lods']:
            if not (ROOT/level['url']).is_file():
                raise FileNotFoundError(level['url'])
    dump(OUT/'landmarks/index.json', dict(version=1, map='tr', landmarks=sites))


def main():
    tiles, trees = merge_city()
    merge_landmarks()
    base = read(BASE/'packs.json')
    packs = read(OUT/'packs.json')
    packs['terrain'] = dict(waterDepthSmall='terrain/packs/water_depth_2048.png',
                            waterDepthTiny='terrain/packs/water_depth_1024.png',
                            nightSmall='terrain/packs/night/',
                            pins='terrain/packs/pins/index.json')
    packs['airports'] = base['airports']
    packs['prewarm'] = '../ist/'+base['prewarm']
    packs['city']['trees'] = base['city']['trees']
    # The façade atlas of this map has layers of its own: its phone and tablet sizes come from packs.mjs --maps tr --only atlas.
    for key in ('atlasSmall', 'atlasTiny'):
        small = read(OUT/packs['city'][key]/'atlas.json')
        if [v['name'] for v in small['layers']] != [v['name'] for v in read(CITY/'atlas/atlas.json')['layers']]:
            raise ValueError('Rebuild '+key+': its layers are not those of assets/tr/city/atlas')
    # A phone requests one thinned tile from either URL set. Retain both
    # source signatures, and verify that both have the same presets.
    inherited = base['city']['treesLow']
    for row in packs['city']['treesLow']:
        if not any(p['density'] == row['density'] and p['dir'] == row['dir'] for p in inherited):
            raise ValueError('Tree density pack missing in İstanbul')
        row.update(tiles=tiles, trees=trees)
    joined = [BASE/'city/index.json', BASE/'city/trees/trees.json', BASE/'packs.json',
              CITY/'trees/region.json', OUT/'terrain/packs/pins/index.json', OUT/'terrain/water_depth.png']
    for path in [OUT/'terrain', OUT/'terrain/packs/night']:
        joined.extend([path/'night_lights.json', path/'night_lights.png'])
    rows = {str(f.relative_to(ROOT)): sig(f) for f in joined}
    packs['sourceParts']['region'] = rows
    packs['sources'].update(rows)
    packs['note'] = 'Regional URL set assembled by tools/geo/tr/package.py from the İstanbul and Türkiye packs.'
    dump(OUT/'packs.json', packs)
    print('Regional city index,', tiles, 'foliage cells with', trees, 'trees')


if __name__ == '__main__':
    main()
