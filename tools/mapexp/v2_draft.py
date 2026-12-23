"""Map v2 sample: rule-based draft orthophotos + ControlNet line image of the 'v2' region (0.5 m, 4096²).

usage: .venv/bin/python tools/mapexp/v2_draft.py
Inputs: .cache/mapexp/osm_core.json (roads, land use, coast), osm_v2_buildings.json, Sentinel-2 L6 imagery tiles from
the dev server cache (.cache/assets/assets/ist/terrain/img/6/), data/ist/landmarks-exclude.json.
Output (.cache/v2/):
  draft_photo.png   G0 (no AI) and the init image of G2: Sentinel low frequency + OSM layers in photo colours
  draft_style.png   init image of G1: the same layers in a flat İstanbul palette with vector outlines (world-constant)
  control.png       white lines on black (building / road / park / coast edges) for the ControlNet ('hed' slot)
  masks.npz         road, building (id index), water, landmark masks (fidelity checks, footprint alpha); aero (aerodrome),
                    pave (runway / taxiway / apron as drawn), mil (landuse=military) for the airfield prompt and gate
  buildings.json    footprints (local m) + rule-set result per building (tools/mapexp/v2_rules.py)
No shadows are drawn (the game lights the scene; Fable review).
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage
from shapely.geometry import Polygon, LineString, MultiPolygon, box
from shapely.ops import unary_union

import build_overlay as bo
from regions import CACHE, REGIONS, ROOT, to_local
from v2_rules import rules, landmark_exclusions, excluded, rng

OUT = ROOT / '.cache/v2'
L6_DIR = ROOT / '.cache/assets/assets/ist/terrain/img/6'
L6, ROOT_X, ROOT_Z = 2048.0, -63488.0, -73728.0   # terrain quadtree L6 imagery tiles: 2048 m, 512 px (4 m)


def l6_tile(i, j):
    """One Sentinel-2 L6 imagery tile; missing ones come through the dev server (which caches the CDN copy)."""
    f = L6_DIR / f'{i}_{j}.webp'
    if not f.exists():
        import urllib.request, urllib.error
        try:
            with urllib.request.urlopen(f'http://localhost:5197/assets/ist/terrain/img/6/{i}_{j}.webp', timeout=60) as r: data = r.read()
        except urllib.error.HTTPError as e:
            if e.code != 404: raise
            return Image.new('RGB', (512, 512), (40, 64, 80))   # open sea: the game has no imagery tile there
        f.parent.mkdir(parents=True, exist_ok=True); f.write_bytes(data)
    return Image.open(f).convert('RGB')


def sentinel(X0, Z0, SX, SZ, N):
    """Sentinel low frequency for any rectangle: mosaic of the L6 tiles it touches, blurred (σ 10 px)."""
    i0, i1 = int((X0 - ROOT_X) // L6), int((X0 + SX - 1e-6 - ROOT_X) // L6)
    j0, j1 = int((Z0 - ROOT_Z) // L6), int((Z0 + SZ - 1e-6 - ROOT_Z) // L6)
    mos = Image.new('RGB', ((i1 - i0 + 1) * 512, (j1 - j0 + 1) * 512))
    for i in range(i0, i1 + 1):
        for j in range(j0, j1 + 1): mos.paste(l6_tile(i, j), ((i - i0) * 512, (j - j0) * 512))
    c = ((X0 - (ROOT_X + i0 * L6)) / 4, (Z0 - (ROOT_Z + j0 * L6)) / 4)
    crop = mos.crop((round(c[0]), round(c[1]), round(c[0] + SX / 4), round(c[1] + SZ / 4)))
    return np.asarray(crop.resize((N, N), Image.BICUBIC).filter(ImageFilter.GaussianBlur(10)), np.float32)


def core_water(X0, Z0, SX, SZ, N, NZ=None):
    """Water from the 2 m core overlay's coast distance (B channel); only inside the 8 km core region."""
    cx0, cz0, csx, csz, _ = REGIONS['core']
    assert cx0 <= X0 and cz0 <= Z0 and X0 + SX <= cx0 + csx and Z0 + SZ <= cz0 + csz, 'outside the core: no water raster'
    ov = np.asarray(Image.open(ROOT / 'assets/ist/_exp/overlay/core.png'))
    i0, j0 = int((X0 - cx0) / 2), int((Z0 - cz0) / 2)
    cd = (ov[j0:j0 + int(SZ / 2), i0:i0 + int(SX / 2), 2].astype(np.float32) - 128) / 4
    cd = np.asarray(Image.fromarray(cd).resize((N, NZ or N), Image.BILINEAR))   # (width, height): rectangles too
    return cd < 0


def main():
    X0, Z0, SX, SZ, RES = REGIONS['v2']
    els = json.loads((CACHE / 'osm_core.json').read_text())['elements']
    bels = json.loads((CACHE / 'osm_v2_buildings.json').read_text())['elements']
    render(X0, Z0, SX, SZ, RES, OUT, els, bels)


def render(X0, Z0, SX, SZ, RES, OUT, els, bels, water=None, seed=7):
    """Draft photo (+ G1 style draft when style), control lines, masks and building records of one rectangle."""
    N = int(round(SX / RES))
    px = lambda coords: [((x - X0) / RES, (z - Z0) / RES) for x, z in coords]
    OUT.mkdir(parents=True, exist_ok=True)
    frame = box(X0, Z0, X0 + SX, Z0 + SZ)
    region = frame.buffer(60)
    ex_ids, ex_zones = landmark_exclusions()
    rs = np.random.default_rng(seed)

    # ---- vectors ----
    areas, roads, rails, coast = {}, [], [], []
    aero_p, mil_p, apron_p, pave_l = [], [], [], []   # airfields: the game drapes runway/taxiway/apron itself (airports_ground.js)
    for el in els:
        t = el.get('tags', {})
        g = bo.geom_of(el)
        if g is None or not g.intersects(region): continue
        aw = t.get('aeroway')
        if aw in ('runway', 'taxiway', 'taxilane') and t.get('area') != 'yes':
            ln = g if isinstance(g, LineString) else (g.exterior if isinstance(g, Polygon) else g.boundary)
            try: wd = float(str(t.get('width', '')).split()[0])
            except (ValueError, IndexError): wd = 0.0
            # the game's widths (tools/geo/airports_build.py taxi_width / taxilane_width); never wider than nominal
            pave_l.append((aw, ln, wd if aw == 'runway' and 10 <= wd <= 80 else {'runway': 45.0, 'taxiway': 23.0, 'taxilane': 16.0}[aw]))
            continue
        polys_of = lambda g: [p for p in ([g] if isinstance(g, Polygon) else getattr(g, 'geoms', [])) if isinstance(p, Polygon) and not p.is_empty]
        if aw == 'aerodrome' and not isinstance(g, LineString): aero_p.extend(polys_of(g))
        if aw == 'apron' and not isinstance(g, LineString): apron_p.extend(polys_of(g))
        if t.get('landuse') == 'military' and not isinstance(g, LineString): mil_p.extend(polys_of(g))
        if t.get('natural') == 'coastline': coast.append(g if isinstance(g, LineString) else LineString(g.exterior.coords)); continue
        hw = t.get('highway')
        if hw in bo.ROAD and isinstance(g, LineString) and t.get('area') != 'yes':
            if t.get('tunnel') in ('yes', 'building_passage') or str(t.get('layer', '0')).startswith('-') or t.get('footway') in ('sidewalk', 'crossing'): continue
            rc, w = bo.ROAD[hw]
            if t.get('oneway') in ('yes', '1') and rc <= 2: w *= 0.55
            roads.append((rc, w, g)); continue
        if t.get('railway') in ('tram', 'rail', 'light_rail') and isinstance(g, LineString) and t.get('tunnel') != 'yes':
            rails.append((t['railway'], g)); continue
        c = bo.area_class(t)
        if c is not None and not isinstance(g, LineString):
            areas.setdefault(c, []).extend([p for p in ([g] if isinstance(g, Polygon) else getattr(g, 'geoms', [])) if isinstance(p, Polygon)])

    buildings = []
    for el in bels:
        g = bo.geom_of(el)
        if g is None or isinstance(g, LineString) or not g.intersects(frame): continue
        polys = [g] if isinstance(g, Polygon) else [p for p in getattr(g, 'geoms', []) if isinstance(p, Polygon)]
        oid = ('w' if el['type'] == 'way' else 'r') + str(el['id'])
        for k, p in enumerate(polys):
            if p.area < 6: continue
            p = p.simplify(0.15)
            ex = excluded(oid, p, ex_ids, ex_zones)
            r = rules(oid + (f'_{k}' if k else ''), el.get('tags', {}), p)
            buildings.append({'id': oid + (f'_{k}' if k else ''), 'tags': {k2: v for k2, v in el.get('tags', {}).items() if k2.startswith(('building', 'roof', 'height', 'name'))},
                              'ext': [list(map(lambda v: round(v, 2), c)) for c in p.exterior.coords],
                              'holes': [[list(map(lambda v: round(v, 2), c)) for c in h.coords] for h in p.interiors],
                              'landmark': ex, **r})

    # ---- masks ----
    def poly_mask(polys, val=1, img=None, mode='L'):
        im = img or Image.new(mode, (N, N), 0); d = ImageDraw.Draw(im)
        for p in polys:
            d.polygon(px(p.exterior.coords), fill=val)
            for h in p.interiors: d.polygon(px(h.coords), fill=0)
        return im

    if water is None: water = core_water(X0, Z0, SX, SZ, N)

    road_im = Image.new('L', (N, N), 0); rd = ImageDraw.Draw(road_im)
    side_im = Image.new('L', (N, N), 0); sd = ImageDraw.Draw(side_im)
    for rc, w, g in sorted(roads, key=lambda r: -r[0]):
        pts = px(g.coords)
        if rc == 5: rd.line(pts, fill=5, width=max(1, round(w / RES)), joint='curve'); continue
        sd.line(pts, fill=1, width=round((w + 4.0) / RES), joint='curve')
        rd.line(pts, fill=rc, width=max(1, round(w / RES)), joint='curve')
    road = np.asarray(road_im); side = np.asarray(side_im) > 0

    bmask = Image.new('I', (N, N), 0); bd = ImageDraw.Draw(bmask)
    lm_mask = Image.new('L', (N, N), 0); ld = ImageDraw.Draw(lm_mask)
    for k, b in enumerate(buildings):
        d = ld if b['landmark'] else bd
        d.polygon(px(b['ext']), fill=1 if b['landmark'] else k + 1)
        for h in b['holes']: d.polygon(px(h), fill=0)   # courtyards are ground (Fable review)
    bid = np.asarray(bmask); lmk = np.asarray(lm_mask) > 0
    for z in ex_zones:
        if z.intersects(frame): ld.polygon(px(z.exterior.coords), fill=1)
    lmz = np.asarray(lm_mask) > 0

    # ---- G0 / G2 init: photo colours ----
    S = sentinel(X0, Z0, SX, SZ, N)
    lum = S.mean(axis=2, keepdims=True)
    img = S * 0.55 + lum * 0.25 + np.array([200, 190, 175], np.float32) * 0.2   # tone from Sentinel, de-hazed
    noise = ndimage.gaussian_filter(rs.standard_normal((N, N)).astype(np.float32), 1.2) * 18
    def paint(mask, rgb, a=1.0):
        nonlocal img
        img[mask] = img[mask] * (1 - a) + np.array(rgb, np.float32) * a

    cls_im = Image.new('L', (N, N), 0)
    for c in bo.ORDER:
        if c in areas: poly_mask(sorted(areas[c], key=lambda p: -p.area), c, cls_im)
    cls = np.asarray(cls_im)
    aero = np.asarray(poly_mask(aero_p)) > 0
    mil = np.asarray(poly_mask(mil_p)) > 0
    paint(aero, (126, 124, 84), 0.45)   # airfield infield: dry mown grass over the Sentinel tone (land_lock keeps the low frequency)
    paint(cls == 1, (176, 160, 140), 0.25)
    paint(np.isin(cls, (4, 10)) & ~aero, (96, 116, 66), 0.85)
    paint((cls == 4) & aero, (126, 124, 84), 0.6)
    paint(cls == 7, (196, 186, 166), 0.9)
    paint(cls == 8, (110, 110, 112), 0.8)
    paint(cls == 6, (78, 92, 62), 0.85)
    paint(cls == 16, (184, 172, 150), 0.5)
    # trees: crowns in parks / cemeteries / institutional grounds (cypresses in cemeteries)
    crowns = Image.new('L', (N, N), 0); cdw = ImageDraw.Draw(crowns)
    yy, xx = np.nonzero(np.isin(cls, (4, 5, 6, 16)) & (bid == 0) & ~side & ~aero)
    if len(xx):
        pick = rs.choice(len(xx), size=min(len(xx) // 180, 60000), replace=False)
        for q in pick:
            x, y = xx[q], yy[q]; c = cls[y, x]
            r = (1.6 if c == 6 else rs.uniform(3.0, 6.0)) / RES
            cdw.ellipse([x - r, y - r, x + r, y + r], fill=255)
    cr = ndimage.gaussian_filter(np.asarray(crowns, np.float32) / 255, 1.5)
    img = img * (1 - cr[..., None] * 0.9) + np.array([46, 66, 38], np.float32) * cr[..., None] * 0.9
    # airfield pavement (under the game's own drape; clipped to the airfield so it never spills into finished windows)
    pave = np.zeros((N, N), bool)
    if pave_l or apron_p:
        clip = unary_union(aero_p + apron_p)
        lim = {}
        for aw, ln, wd in pave_l:
            gg = ln.buffer(wd / 2, cap_style=2).intersection(clip)
            for q in ([gg] if isinstance(gg, Polygon) else [x for x in getattr(gg, 'geoms', []) if isinstance(x, Polygon)]):
                if q.area > 1: lim.setdefault(aw, []).append(q)   # (an empty intersection is POLYGON EMPTY)
        apron = np.asarray(poly_mask(apron_p)) > 0
        paint(apron, (150, 148, 142), 0.9)
        for aw, rgb in (('taxilane', (92, 92, 92)), ('taxiway', (92, 92, 92)), ('runway', (74, 74, 76))):
            m = np.asarray(poly_mask(lim.get(aw, []))) > 0
            paint(m, rgb, 0.95); pave |= m
        pave |= apron
    # streets
    paint(side, (170, 164, 152), 0.9)
    paint(road == 5, (182, 172, 152), 0.9)
    paint(np.isin(road, (1, 2)), (72, 72, 74), 0.95)
    paint(np.isin(road, (3, 4)), (92, 90, 88), 0.95)
    rail_im = Image.new('L', (N, N), 0); rld = ImageDraw.Draw(rail_im)
    for kind, g in rails:
        rl = g.parallel_offset(0.72, 'left'), g.parallel_offset(0.72, 'right')
        for l in rl:
            for part in getattr(l, 'geoms', [l]):
                if len(part.coords) > 1: rld.line(px(part.coords), fill=1, width=1)
    paint(np.asarray(rail_im) > 0, (60, 58, 56), 0.8)
    # roofs (the rule set's colour) and landmark grounds (courtyard stone; the models stand on top)
    roof_rgb = np.zeros((len(buildings) + 1, 3), np.float32)
    for k, b in enumerate(buildings): roof_rgb[k + 1] = b['roofRgb']
    on_b = bid > 0
    img[on_b] = roof_rgb[bid[on_b]]
    paint(lmz & ~on_b, (200, 192, 176), 0.85)
    paint(water, (38, 62, 76), 1.0)
    photo = np.clip(img + noise[..., None] * (~water)[..., None], 0, 255).astype(np.uint8)
    Image.fromarray(photo).save(OUT / 'draft_photo.png')

    # ---- G1 init: flat İstanbul palette + vector outlines ----
    P = {'ground': (226, 212, 188), 'park': (150, 178, 112), 'tree': (88, 130, 84), 'cem': (110, 138, 100), 'square': (238, 228, 206),
         'street': (204, 200, 194), 'major': (176, 172, 170), 'side': (238, 232, 220), 'water': (92, 150, 176), 'line': (92, 72, 62)}
    st = np.empty((N, N, 3), np.float32); st[:] = P['ground']
    st[np.isin(cls, (4, 10))] = P['park']; st[cls == 6] = P['cem']; st[np.isin(cls, (7, 16))] = P['square']
    st = st * (1 - cr[..., None]) + np.array(P['tree'], np.float32) * cr[..., None]
    st[side] = P['side']; st[road == 5] = P['square']; st[np.isin(road, (3, 4))] = P['street']; st[np.isin(road, (1, 2))] = P['major']
    STYLE_ROOF = {'hipped': [(206, 104, 72), (216, 122, 84), (194, 96, 70)], 'flat': [(214, 210, 200), (196, 192, 184)], 'dome': [(150, 158, 166)]}
    sroof = np.zeros((len(buildings) + 1, 3), np.float32)
    for k, b in enumerate(buildings): pal = STYLE_ROOF.get(b['roof'], STYLE_ROOF['flat']); sroof[k + 1] = pal[int(rng(b['id'], 'g1') * 97) % len(pal)]
    st[on_b] = sroof[bid[on_b]]
    st[lmz & ~on_b] = P['square']
    st[water] = P['water']

    # ---- lines: G1 outlines (0.5 m) and the ControlNet hint ----
    line = Image.new('L', (N, N), 0); ln = ImageDraw.Draw(line)
    for b in buildings:
        if not b['landmark']: ln.line(px(b['ext']), fill=255, width=2)
    edges_road = (ndimage.binary_dilation(road > 0) ^ (road > 0)) & (road != 5)
    for c, ps in areas.items():
        if c in (4, 6, 7, 10):
            for p in ps: ln.line(px(p.exterior.coords), fill=160, width=1)
    lines = np.maximum(np.asarray(line), edges_road.astype(np.uint8) * 200)
    pave_edge = ndimage.binary_dilation(pave) ^ pave
    lines = np.maximum(lines, pave_edge.astype(np.uint8) * 160)
    coast_edge = ndimage.binary_dilation(water) ^ water
    lines = np.maximum(lines, coast_edge.astype(np.uint8) * 255)
    Image.fromarray(lines).save(OUT / 'control.png')
    olines = ndimage.gaussian_filter((np.asarray(line) > 0).astype(np.float32), 0.5)
    st = st * (1 - olines[..., None] * 0.85) + np.array(P['line'], np.float32) * olines[..., None] * 0.85
    st[edges_road] = st[edges_road] * 0.82
    Image.fromarray(np.clip(st, 0, 255).astype(np.uint8)).save(OUT / 'draft_style.png')

    (OUT / 'buildings.json').write_text(json.dumps({'region': [X0, Z0, SX, SZ, RES], 'buildings': buildings}))
    np.savez_compressed(OUT / 'masks.tmp.npz', road=road, bid=bid, water=water, landmark=lmz, cls=cls, aero=aero, pave=pave, mil=mil)
    (OUT / 'masks.tmp.npz').replace(OUT / 'masks.npz')   # last and atomic: its presence means the draft is complete
    n_lm = sum(b['landmark'] for b in buildings)
    print(f'{len(buildings)} buildings ({n_lm} landmark parts skipped), {len(roads)} roads, {len(rails)} rails; water {water.mean():.2f}')


if __name__ == '__main__':
    main()
