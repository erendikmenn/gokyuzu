"""Map v2, city scale: dry count of the G2 regions on the terrain quadtree's L8 tiles (512 m, aligned to multiples of 512 m
from the Galata origin since the İstanbul root min is -124 / -144 × 512). No generation, no paid call.

Per region (docs/map/harita-v2.md, "G2 bölgeleri"): a polygon in the local frame, cut to land; per L8 tile: the region's
share, land share (the game's own water_depth.png, 32 m/texel: R or G > 0 = water) and building count (OpenStreetMap via
the public Overpass API, one query per region bbox, cached in .cache/v2/count/). A tile is generated (G2) when
  region (land) share >= MIN_REGION, land share >= MIN_LAND (the plan's "> 85 % water: skip") and buildings >= MIN_BLD;
otherwise it stays G0. Calls = kept tiles × 1.78 (1024² at stride 768) × 1.4 (strip edges + regeneration, Fable P17), and
the same with stride 896 (× 1.31).

usage: .venv/bin/python tools/mapexp/v2_count.py [--min-bld 40] [--min-land 0.15]
writes .cache/v2/count/tiles.json (+ regions.png preview) and prints the table.
© OpenStreetMap contributors (ODbL).
"""
import json
import math
import sys
import time
from pathlib import Path

import numpy as np
import requests
from PIL import Image, ImageDraw
from shapely.geometry import Polygon, box, LineString
from shapely.ops import unary_union

from regions import ROOT, to_lonlat

OUT = ROOT / '.cache/v2/count'
TILE = 512.0
ROOT_MIN = (-63488.0, -73728.0)
WRES = 32.0


def arg(name, d):
    return type(d)(sys.argv[sys.argv.index(name) + 1]) if name in sys.argv else d


MIN_REGION, MIN_LAND, MIN_BLD = 0.2, arg('--min-land', 0.15), arg('--min-bld', 40)

# ---------------------------------------------------------------- water / land (the game's water_depth.png)
WD = OUT / 'water_depth.png'
if not WD.exists():
    OUT.mkdir(parents=True, exist_ok=True)
    r = requests.get('https://fs.erenailab.com/assets/ist/terrain/water_depth.png', timeout=120)
    r.raise_for_status()
    WD.write_bytes(r.content)
wd = np.asarray(Image.open(WD)).astype(np.int32)
WATER = (wd[..., 0] > 0) | (wd[..., 1] > 0)


def land_share(x0, z0, x1, z1):
    i0, i1 = int((x0 - ROOT_MIN[0]) / WRES), int((x1 - ROOT_MIN[0]) / WRES)
    j0, j1 = int((z0 - ROOT_MIN[1]) / WRES), int((z1 - ROOT_MIN[1]) / WRES)
    return float(1 - WATER[j0:j1, i0:i1].mean())


N = WATER.shape[0]


def raster(geom):
    """Shapely (multi)polygon -> boolean mask on the 32 m water grid."""
    im = Image.new('L', (N, N), 0)
    d = ImageDraw.Draw(im)
    for g in getattr(geom, 'geoms', [geom]):
        if g.is_empty:
            continue
        d.polygon([((x - ROOT_MIN[0]) / WRES, (z - ROOT_MIN[1]) / WRES) for x, z in g.exterior.coords], fill=1)
        for h in g.interiors:
            d.polygon([((x - ROOT_MIN[0]) / WRES, (z - ROOT_MIN[1]) / WRES) for x, z in h.coords], fill=0)
    return np.asarray(im, dtype=bool)


def near_water(bb, dist):
    """Land within `dist` m of water inside the bbox (mask on the 32 m grid)."""
    from scipy import ndimage
    x0, z0, x1, z1 = bb
    i0, i1 = int((x0 - ROOT_MIN[0]) / WRES), int((x1 - ROOT_MIN[0]) / WRES)
    j0, j1 = int((z0 - ROOT_MIN[1]) / WRES), int((z1 - ROOT_MIN[1]) / WRES)
    w = WATER[j0:j1, i0:i1]
    # only the largest water body in the bbox (the strait / Haliç / sea), not inland reservoirs or ponds
    lab, n = ndimage.label(w)
    if n > 1:
        w = lab == (np.argmax(np.bincount(lab.ravel())[1:]) + 1)
    m = np.zeros_like(WATER)
    m[j0:j1, i0:i1] = (~w) & (ndimage.distance_transform_edt(~w) * WRES <= dist)
    return m


# ---------------------------------------------------------------- regions (local m: x east, z south)
PENINSULA = Polygon([(-5300, 2200), (-4700, -300), (-2600, -200), (-1200, 300), (-300, 650), (600, 900), (1300, 1000),
                     (1500, 1600), (1200, 2500), (600, 2650), (-1500, 2950), (-3500, 3200), (-5300, 3100)])
RW = json.load(open(ROOT / 'data/ist/runways.json'))['airports']


def corridor(end, hdg, length=6000.0, w0=300.0, w1=750.0):
    """Final-approach corridor behind a threshold: landing heading hdg (deg true, local grid), half width w0 -> w1."""
    ux, uz = math.sin(math.radians(hdg)), -math.cos(math.radians(hdg))   # direction of flight
    px, pz = -uz, ux
    x, z = end['x'], end['z']
    bx, bz = x - ux * length, z - uz * length
    return Polygon([(x + px * w0, z + pz * w0), (x - px * w0, z - pz * w0), (bx - px * w1, bz - pz * w1), (bx + px * w1, bz + pz * w1)])


def airfield(icao, pad=600.0):
    a = next(a for a in RW if a['icao'] == icao)
    return unary_union([LineString([(r['ends'][0]['x'], r['ends'][0]['z']), (r['ends'][1]['x'], r['ends'][1]['z'])]).buffer(pad) for r in a['runways']])


def approaches(icao, picks):
    """picks: [(runway id, end index)]: landing at that end in its departing heading."""
    a = next(a for a in RW if a['icao'] == icao)
    polys = []
    for rid, k in picks:
        r = next(r for r in a['runways'] if r['id'] == rid)
        polys.append(corridor(r['ends'][k], r['ends'][k]['headingTrue']))
    return unary_union(polys).difference(airfield(icao))


REGIONS = {
    'tarihi_beyoglu_kiyi': lambda: (raster(unary_union([PENINSULA, box(-1500, -2600, 2600, 700)])) & ~WATER)
    | near_water((-6000, -5000, -200, 700), 750)        # Haliç shores
    | near_water((2200, -1500, 7500, 5500), 1000),      # Üsküdar / Kadıköy shore
    'bogaz': lambda: near_water((1500, -20500, 15000, -1200), 1000),
    'marmara_surlar_yesilkoy': lambda: near_water((-13000, 2500, -5000, 8500), 1000) & ~raster(airfield('LTBA')),
    'ltfm_guney': lambda: raster(approaches('LTFM', [('16L/34R', 0), ('16R/34L', 0), ('17L/35R', 0), ('17R/35L', 0), ('18/36', 0), ('09/27', 0), ('09/27', 1)])) & ~WATER,
    'ltfj': lambda: raster(approaches('LTFJ', [('06L/24R', 0), ('06R/24L', 0), ('06L/24R', 1), ('06R/24L', 1)])) & ~WATER,
    'ltba_23': lambda: raster(approaches('LTBA', [('05/23', 1)])) & ~WATER,
}
LABEL = {'tarihi_beyoglu_kiyi': 'Tarihi Yarımada + Galata/Beyoğlu + Haliç + Üsküdar/Kadıköy kıyısı', 'bogaz': 'Boğaz iki kıyı 1 km',
         'marmara_surlar_yesilkoy': 'Marmara kıyısı Zeytinburnu–Yeşilköy', 'ltfm_guney': 'LTFM güney (34/35/36) + 09/27 yaklaşmaları',
         'ltfj': 'LTFJ 06/24 yaklaşmaları', 'ltba_23': 'LTBA 23 yaklaşması'}


# ---------------------------------------------------------------- buildings (Overpass, cached per region)
def bounds(m):
    js, is_ = np.nonzero(m)
    return (ROOT_MIN[0] + is_.min() * WRES, ROOT_MIN[1] + js.min() * WRES, ROOT_MIN[0] + (is_.max() + 1) * WRES, ROOT_MIN[1] + (js.max() + 1) * WRES)


def buildings(name, m):
    f = OUT / f'bld_{name}.json'
    if not f.exists():
        x0, z0, x1, z1 = bounds(m)
        lo0, la0 = to_lonlat(x0, z1)
        lo1, la1 = to_lonlat(x1, z0)
        q = f'[out:json][timeout:300];way["building"]({la0:.5f},{lo0:.5f},{la1:.5f},{lo1:.5f});out center qt;'
        for attempt in range(4):
            r = requests.post('https://overpass-api.de/api/interpreter', data={'data': q},
                              headers={'User-Agent': 'gokyuzu-mapexp-prototype'}, timeout=400)
            if r.status_code == 200:
                break
            print('overpass', r.status_code, 'retry', attempt, flush=True)
            time.sleep(30 * (attempt + 1))
        r.raise_for_status()
        from regions import to_local
        pts = [to_local(e['center']['lon'], e['center']['lat']) for e in r.json()['elements'] if 'center' in e]
        f.write_text(json.dumps(pts))
        time.sleep(5)
    return np.array(json.loads(f.read_text()) or [[0, 0]], dtype=np.float64)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    allt, rows = {}, []
    for name, mk in REGIONS.items():
        g = mk()
        pts = buildings(name, g)
        x0, z0, x1, z1 = bounds(g)
        k = int(TILE / WRES)
        i0, i1 = math.floor(x0 / TILE), math.ceil(x1 / TILE)
        j0, j1 = math.floor(z0 / TILE), math.ceil(z1 / TILE)
        keep = skip_w = skip_b = 0
        for j in range(j0, j1):
            for i in range(i0, i1):
                ii, jj = int((i * TILE - ROOT_MIN[0]) / WRES), int((j * TILE - ROOT_MIN[1]) / WRES)
                share = float(g[jj:jj + k, ii:ii + k].mean())   # region share of the tile (land only)
                if share < MIN_REGION:
                    continue
                land = land_share(i * TILE, j * TILE, (i + 1) * TILE, (j + 1) * TILE)
                nb = int(((pts[:, 0] >= i * TILE) & (pts[:, 0] < (i + 1) * TILE) & (pts[:, 1] >= j * TILE) & (pts[:, 1] < (j + 1) * TILE)).sum())
                ok = land >= MIN_LAND and nb >= MIN_BLD
                key = f'{i},{j}'
                prev = allt.get(key)
                if prev and prev['g2']:
                    continue   # counted by an earlier region (overlap)
                allt[key] = {'i': i, 'j': j, 'x0': i * TILE, 'z0': j * TILE, 'region': name, 'share': round(share, 2),
                             'land': round(land, 2), 'buildings': nb, 'g2': ok}
                if ok:
                    keep += 1
                elif land < MIN_LAND:
                    skip_w += 1
                else:
                    skip_b += 1
        rows.append((name, round(g.sum() * WRES * WRES / 1e6, 1), round(g.sum() * WRES * WRES / 1e6, 1), keep, skip_w, skip_b))
    tot = sum(r[3] for r in rows)
    print(f"{'bölge':55s} {'kara km²':>8s} {'G2 karo':>7s} {'su atla':>7s} {'seyrek':>6s} {'çağrı 768':>9s} {'çağrı 896':>9s}")
    for n, a, l, k, sw, sb in rows:
        print(f'{LABEL[n]:55s} {l:8.1f} {k:7d} {sw:7d} {sb:6d} {round(k * 1.78 * 1.4):9d} {round(k * 1.31 * 1.4):9d}')
    print(f"{'TOPLAM':55s} {'':8s} {tot:7d} {'':7s} {'':6s} {round(tot * 1.78 * 1.4):9d} {round(tot * 1.31 * 1.4):9d}")
    res = {'tile': TILE, 'minRegion': MIN_REGION, 'minLand': MIN_LAND, 'minBuildings': MIN_BLD,
           'regions': [dict(zip(['id', 'landKm2', 'landKm2_', 'g2', 'skipWater', 'skipSparse'], r)) for r in rows],
           'g2Tiles': tot, 'calls768': round(tot * 1.78 * 1.4), 'calls896': round(tot * 1.31 * 1.4),
           'tiles': sorted(allt.values(), key=lambda t: (t['region'], t['j'], t['i']))}
    (OUT / 'tiles.json').write_text(json.dumps(res, ensure_ascii=False, indent=0))
    # preview: water/land at 32 m, regions' G2 tiles red, skipped grey
    sub = WATER[::4, ::4]
    im = Image.fromarray(np.where(sub, 40, 200).astype(np.uint8)).convert('RGB')
    d = ImageDraw.Draw(im)
    s = 4 * WRES
    for t in allt.values():
        a = ((t['x0'] - ROOT_MIN[0]) / s, (t['z0'] - ROOT_MIN[1]) / s, (t['x0'] + TILE - ROOT_MIN[0]) / s, (t['z0'] + TILE - ROOT_MIN[1]) / s)
        d.rectangle(a, fill=(220, 40, 40) if t['g2'] else (120, 120, 120))
    cx0, cz0 = (-30000 - ROOT_MIN[0]) / s, (-35000 - ROOT_MIN[1]) / s
    im.crop((int(cx0), int(cz0), int(cx0 + 65000 / s), int(cz0 + 50000 / s))).resize((1300, 1000), Image.NEAREST).save(OUT / 'regions.png')
    print('wrote', OUT / 'tiles.json', OUT / 'regions.png')


if __name__ == '__main__':
    main()
