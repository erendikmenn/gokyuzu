"""Map v2, city scale: G2 ground (GPT Image through the Codex CLI) for the L8 tiles of the dry count, ring by ring.

usage: .venv/bin/python tools/mapexp/v2_city.py plan     [--pilot | --ring tarihi_beyoglu_kiyi]
       .venv/bin/python tools/mapexp/v2_city.py draft    [--pilot | --ring …]      (CPU: drafts of the 2 km cells)
       caffeinate -i .venv/bin/python tools/mapexp/v2_city.py run [--pilot | --ring …] [--jobs 3] [--max-jobs 6]
       .venv/bin/python tools/mapexp/v2_city.py assemble [--pilot | --ring …]      (tiles whose windows are all done)
       .venv/bin/python tools/mapexp/v2_city.py status

Design (Fable, docs/map/harita-v2.md "Şehir ölçeği üretim hattı"):
  - one global window lattice, no blocks: window (a, b) covers x = a·384 … a·384 + 512 m (z likewise), 1024² px at
    0.5 m; a window exists when it overlaps a G2 tile. Every L8 tile (512 m, count indices i, j: x0 = i·512 from the
    Galata origin; engine index i + 124, j + 144) is assembled from the windows overlapping it, so tile edges are never
    generation edges
  - drafts per 2048 m cell (one Sentinel L6 tile) with a 64 m margin (v2_draft.render): roads / areas from the core
    OSM extract, buildings from one Overpass query per cell (cached), water from the 2 m core overlay. Outside the 8 km
    core the OSM coastline mask (v2_pbf_water.py; the game's 32 m mask only until water.wkb is built)
  - per window one `codex exec` (own work folder, own thread; see v2_gptimage.own_images), state on disk
    (.cache/v2/city/win/<a>_<b>.json): pending → done | parked (3 gate rejects, best kept; assembled only with
    --include-parked after a look) | failed (5 attempts without an image) | draft (< 4 % land: no call); resumable;
    touch .cache/v2/city/STOP to stop dispatching; circuit breaker when > 50 % of ≥ 10 attempts are rejected
  - gates per window: placed (roof mask + edges: own window best among itself and its 8 neighbours, margin ≥ 0.3), registration
    (phase correlation of edges in 4 quadrants, ≤ 3 px), road ≥ 0.85, roof ≥ 0.55, invented roofs ≤ 3 %
  - jobs ramp: every 20 attempts, errors ≤ 5 % and no limit → +1 (≤ --max-jobs); > 15 % → −1; > 30 % → 1; a usage
    limit / 429 halves the jobs and pauses (15, 30, 60, 120 min) with one probe job
  - log: .cache/v2/city/runs.jsonl (one line per attempt) + a summary line every 10 min (windows/h, tiles/h, error %)
Input sent to OpenAI: only our own draft render (OSM shapes + Sentinel-2 colour, open data).
"""
import argparse
import hashlib
import json
import math
import os
import re
import shutil
import subprocess
import sys
import threading
import time
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

from regions import ROOT, CACHE, REGIONS, to_lonlat
from v2_gptimage import _codex_events, own_images, match_score
from v2_generate import fidelity, feather

CITY = ROOT / '.cache/v2/city'
COUNT = ROOT / '.cache/v2/count/tiles.json'
TM, WM, SM, RES = 512.0, 512.0, 384.0, 0.5            # tile, window, window step (m), m/px
WPX = int(WM / RES)                                   # 1024
CELL, MARGIN = 2048.0, 64.0
ENGINE_DI, ENGINE_DJ = 124, 144                       # count index -> terrain quadtree L8 index
MODEL = 'gpt-6-sol'
PILOT = [(i, j) for i in range(-4, -1) for j in range(1, 5)] + [(-1, 1), (-1, 0), (0, 0), (-1, -1), (0, -1), (0, 2), (0, 3), (1, 4)]
GATE = {'placed_margin': 0.3, 'shift_px': 3.0, 'road': 0.85, 'roof': 0.55, 'invented': 0.03,
        'roof_min_bshare': 0.10,   # below this building share of the land the roof score is noise (parks, shore): not gated
        'landmark_review': 0.01,   # landmark mask share of the land above which a passed window still needs a human look
        'shift_min_struct': 0.03,  # below this share of land under buildings + roads the edge registration is noise: not gated
        'low_bshare': 0.20,        # an invented-roofs reject below this building share gets one retry, then parks (OSM gaps)
        'aero_min': 0.05,          # aerodrome share of the land from which a window gets the airfield prompt (and human review)
        'mil_min': 0.10,           # open military ground share of the land from which the prompt forbids new roofs there
        'open_min': 0.05,          # open airfield / military ground share of the land from which invented_open is gated
        'invented_aero': 0.05,     # orange or bright neutral (concrete roof / paving) share of the open airfield infield
        'invented_mil': 0.06}      # orange share of open military ground (calibrated on 38 finished windows: max 0.057;
                                   # grey there is mostly real paved yards, p50 0.07 / p90 0.39, so it is not counted)

AERO_EXTRA = (', the dark grey bands are asphalt runways and taxiways and the light grey areas are concrete aprons: keep them '
              'plain and empty (no aircraft, no vehicles, no painted markings, no lights); the ground between them is flat '
              'mown dry grass without trees; add NO buildings, roofs, roads or parking lots that are not in the draft')
MIL_EXTRA = (', ground without building footprints in the draft is open land (trees, scrub, grass or bare earth as its colour '
             'suggests): add NO buildings or roofs there')
PROMPT = ('Edit the attached image: it is a 512 m x 512 m map draft (top-down, north up) of {place} in Istanbul at 0.5 m per '
          'pixel, made from OpenStreetMap shapes and Sentinel-2 colour. Turn it into a realistic orthographic nadir aerial '
          'photograph of the same place, keeping EVERY street, building footprint, park, shoreline and square exactly in the '
          'same position and shape (same geometry, same composition, no cropping, no rotation, square output). Terracotta '
          'tile hipped roofs where roofs are orange, light grey concrete flat roofs with small water tanks where roofs are '
          'grey, asphalt streets, stone paved squares, park trees{extra}. Overcast diffuse light, no cast shadows, no text, '
          'no labels. Render at the highest quality and the largest square size the image tool offers; maximum detail, sharp.')


# ------------------------------------------------------------------------------------------------ lattice
def count_tiles():
    d = json.loads(COUNT.read_text())
    return {(t['i'], t['j']): t for t in d['tiles']}


def select(a):
    T = count_tiles()
    if a.pilot: return [t for t in PILOT if T.get(t, {}).get('g2')]
    if a.ring: return [k for k, t in sorted(T.items()) if t['g2'] and t['region'] == a.ring]
    return [k for k, t in sorted(T.items()) if t['g2']]


def windows_of_tile(i, j):
    x0, x1 = i * TM, (i + 1) * TM
    z0, z1 = j * TM, (j + 1) * TM
    rng = lambda lo, hi: range(math.floor((lo - WM) / SM) + 1, math.ceil(hi / SM))
    return [(a, b) for a in rng(x0, x1) for b in rng(z0, z1) if a * SM < x1 and a * SM + WM > x0 and b * SM < z1 and b * SM + WM > z0]


def windows_of(tiles):
    return sorted({w for t in tiles for w in windows_of_tile(*t)})


def cell_of(x, z): return (math.floor(x / CELL), math.floor(z / CELL))


def cells_needed(wins):
    """Cells a set of windows reads: each window's own rectangle plus its 8 neighbours (placement test crops)."""
    return sorted({c for w in wins for c in cells_of_rect(w[0] * SM - SM, w[1] * SM - SM, w[0] * SM + WM + SM, w[1] * SM + WM + SM)})


def cells_of_rect(x0, z0, x1, z1):
    c0, c1 = cell_of(x0, z0), cell_of(x1 - 1e-6, z1 - 1e-6)
    return [(cx, cz) for cx in range(c0[0], c1[0] + 1) for cz in range(c0[1], c1[1] + 1)]


# ------------------------------------------------------------------------------------------------ drafts
def overpass_buildings(cx, cz):
    """Buildings of a cell: the Overpass file of the pilot cells if there is one, else the Geofabrik extract file
    (v2_pbf_buildings.py, offline). Overpass itself is no longer queried for new cells (public service, overloaded)."""
    f = CITY / 'osm' / f'b_{cx}_{cz}.json'
    if f.exists(): return json.loads(f.read_text())['elements']
    p = CITY / 'osm' / f'p_{cx}_{cz}.json'
    if p.exists(): return json.loads(p.read_text())['elements']
    raise RuntimeError(f'cell {cx},{cz}: no building file; run tools/mapexp/v2_pbf_buildings.py first')


_core_els = None


def ensure_cell(cx, cz):
    """Draft photo, control lines and masks of one 2048 m cell (+ 64 m margin) in .cache/v2/city/cell/<cx>_<cz>/.
    A non-core cell drafted with another water source (stamp in water.json) is re-drafted; the draft it had is kept in
    cell_old/<stamp>/ for v2_rewater.py (never overwritten). Only the draft command drafts (load_cell refuses stale cells)."""
    global _core_els
    d = CITY / 'cell' / f'{cx}_{cz}'
    wid = water_id()
    stale = (d / 'masks.npz').exists()
    if stale and cell_current(cx, cz): return d
    import v2_draft
    if _core_els is None: _core_els = json.loads((CACHE / 'osm_core.json').read_text())['elements']
    X0, Z0, S = cx * CELL - MARGIN, cz * CELL - MARGIN, CELL + 2 * MARGIN
    N = int(S / RES)
    els = _core_els if cell_in_core(cx, cz) else base_els(cx, cz)
    bels, water = overpass_buildings(cx, cz), core_water_pad(X0, Z0, S, N)   # inputs first: a failure keeps the old draft
    if stale:
        old = cell_old_dir(water_stamp(d), cx, cz)
        if old.exists(): shutil.rmtree(d)
        else: old.parent.mkdir(parents=True, exist_ok=True); shutil.move(str(d), old)
        print(f'cell {cx},{cz}: water source changed, re-drafting (previous draft in {old.relative_to(CITY)})', flush=True)
    d.mkdir(parents=True, exist_ok=True)
    if wid:   # before render: masks.npz marks completion
        tmp = d / 'water.tmp'; tmp.write_text(json.dumps({'water': wid})); tmp.replace(d / 'water.json')
    else: (d / 'water.json').unlink(missing_ok=True)
    t = time.time()
    v2_draft.render(X0, Z0, S, S, RES, d, els, bels, water=water, seed=(cx * 7919 + cz * 104729) & 0xffffffff)
    print(f'cell {cx},{cz}: draft {time.time() - t:.0f} s', flush=True)
    return d


def cell_current(cx, cz):
    """Drafted, and with the current water: core cells (whole 2048 m body inside the 2 m core raster; crop() never
    reads the margin) and drafts made before water.wkb existed count as current while there is no water.wkb."""
    d = CITY / 'cell' / f'{cx}_{cz}'
    if not (d / 'masks.npz').exists(): return False
    wid = water_id()
    return cell_in_core(cx, cz) or wid is None or water_stamp(d) == wid


def cell_old_dir(stamp, cx, cz):
    """Archive of a cell's draft made with water `stamp` (None = the game's 32 m mask, before water.wkb)."""
    return CITY / 'cell_old' / (stamp or '32m').replace(':', '_') / f'{cx}_{cz}'


def cell_in_core(cx, cz):
    cx0, cz0, csx, csz, _ = REGIONS['core']
    return cx0 <= cx * CELL and cz0 <= cz * CELL and (cx + 1) * CELL <= cx0 + csx and (cz + 1) * CELL <= cz0 + csz


_water_meta = None


# base layers of non-core cells: o_<cx>_<cz>.json (v2_pbf_osm.py); core cells: osm_core.json. Bump this after
# re-extracting the o_ files from a newer PBF: nothing else marks the cells stale.
OSM_SRC = 'pbf-osm-2'   # 2: relations typed from the relation object (multipolygon only)


def water_id():
    """Id of the draft inputs a non-core cell is stamped with and a window records (st['water']):
    '<water version>:<water.wkb sha1>+<OSM_SRC>'. None before water.wkb exists (the game's 32 m mask, core OSM only)."""
    global _water_meta
    if not (CITY / 'osm' / 'water.wkb').exists(): return None
    if _water_meta is None: _water_meta = json.loads((CITY / 'osm' / 'water_log.json').read_text())
    return f"{_water_meta['version']}:{_water_meta['sha1']}+{OSM_SRC}"


def base_els(cx, cz):
    """Roads, rail and areas of a non-core cell (the core extract is cut at the core box)."""
    f = CITY / 'osm' / f'o_{cx}_{cz}.json'
    if not f.exists(): raise RuntimeError(f'cell {cx},{cz}: no base layer file; run tools/mapexp/v2_pbf_osm.py first')
    return json.loads(f.read_text())['elements']


def water_stamp(d):
    f = d / 'water.json'
    return json.loads(f.read_text()).get('water') if f.exists() else None


_wd = None


def coarse_water(X0, Z0, S, N):
    """The game's water_depth.png (32 m/texel, R or G > 0 = water), upsampled and smoothed: only for the parts of a
    cell outside the 2 m core raster (a coast here is ±16 m; the full pipeline needs coastline polygons)."""
    global _wd
    if _wd is None:
        wd = np.asarray(Image.open(ROOT / '.cache/v2/count/water_depth.png')).astype(np.int32)
        _wd = ((wd[..., 0] > 0) | (wd[..., 1] > 0)).astype(np.float32)
    WR, RX, RZ = 32.0, -63488.0, -73728.0
    xs = (X0 + (np.arange(N) + 0.5) * RES - RX) / WR - 0.5
    zs = (Z0 + (np.arange(N) + 0.5) * RES - RZ) / WR - 0.5
    zz, xx = np.meshgrid(zs, xs, indexing='ij')
    return ndimage.map_coordinates(_wd, [zz, xx], order=1, mode='nearest') > 0.5


_water_geom = None


def pbf_water(X0, Z0, S, N):
    """Sea + lakes − piers from the Geofabrik extract (v2_pbf_water.py --build), rasterised at S/N m."""
    global _water_geom
    import shapely
    from PIL import ImageDraw
    from shapely.geometry import box as sbox
    water_id()
    fx0, fz0, fx1, fz1 = _water_meta['frame']
    if X0 < fx0 or Z0 < fz0 or X0 + S > fx1 or Z0 + S > fz1:
        raise RuntimeError(f'cell at {X0:.0f},{Z0:.0f} leaves the water.wkb frame {_water_meta["frame"]}: rebuild v2_pbf_water.py')
    if _water_geom is None:
        blob = (CITY / 'osm' / 'water.wkb').read_bytes()
        if hashlib.sha1(blob).hexdigest()[:12] != _water_meta['sha1']:   # read between the two renames of a rebuild
            raise RuntimeError('water.wkb does not match water_log.json (rebuild in progress?): retry')
        _water_geom = shapely.from_wkb(blob)
    g = _water_geom.intersection(sbox(X0, Z0, X0 + S, Z0 + S))
    im = Image.new('L', (N, N), 0); d = ImageDraw.Draw(im); k = N / S
    # PIL fills half a pixel fat on +x/+z; kept: the 2 m core raster is drawn the same way (seam match measured 0.0 m median)
    px = lambda cs: [((x - X0) * k, (z - Z0) * k) for x, z in cs]
    polys = [p for p in shapely.get_parts(shapely.get_parts(g)) if p.geom_type == 'Polygon' and not p.is_empty]
    for p in sorted(polys, key=lambda p: -p.area):    # big first: a pond on an island is drawn after the island hole
        d.polygon(px(p.exterior.coords), fill=255)
        for h in p.interiors: d.polygon(px(h.coords), fill=0)
    return np.asarray(im) > 127


def outside_water(X0, Z0, S, N):
    """Water outside the 2 m core raster: the OSM coastline mask when built, else the game's 32 m mask."""
    if (CITY / 'osm' / 'water.wkb').exists(): return pbf_water(X0, Z0, S, N)
    print(f'  cell at {X0:.0f},{Z0:.0f}: no water.wkb yet, 32 m game mask', flush=True)
    return coarse_water(X0, Z0, S, N)


def core_water_pad(X0, Z0, S, N):
    """2 m core-overlay water where the cell lies in the 8 km core, outside_water() elsewhere."""
    import v2_draft
    cx0, cz0, csx, csz, _ = REGIONS['core']
    w = outside_water(X0, Z0, S, N)
    ix0, iz0 = max(X0, cx0), max(Z0, cz0)
    ix1, iz1 = min(X0 + S, cx0 + csx), min(Z0 + S, cz0 + csz)
    if ix1 <= ix0 or iz1 <= iz0:
        return w
    nx, nz = int(round((ix1 - ix0) / RES)), int(round((iz1 - iz0) / RES))
    sub = v2_draft.core_water(ix0, iz0, ix1 - ix0, iz1 - iz0, nx, nz)
    assert sub.shape == (nz, nx), (sub.shape, nz, nx)
    oi, oj = int(round((ix0 - X0) / RES)), int(round((iz0 - Z0) / RES))
    w[oj:oj + nz, oi:oi + nx] = sub
    return w


_cell_cache = {}
_cell_lock = threading.Lock()


def load_cell(c):
    with _cell_lock:
        if c not in _cell_cache:
            if not cell_current(*c): raise RuntimeError(f'cell {c} missing or stale: run the draft command first')
            d = CITY / 'cell' / f'{c[0]}_{c[1]}'
            m = dict(np.load(d / 'masks.npz'))
            for k in ('aero', 'pave', 'mil'): m.setdefault(k, np.zeros(m['water'].shape, bool))   # drafts before airfields
            _cell_cache[c] = {'photo': np.asarray(Image.open(d / 'draft_photo.png').convert('RGB')),
                              'control': np.asarray(Image.open(d / 'control.png').convert('L')), **m}
            if len(_cell_cache) > 12: _cell_cache.pop(next(iter(_cell_cache)))
        _cell_cache[c] = _cell_cache.pop(c)   # LRU order
        return _cell_cache[c]


def crop(x0, z0, size_m, keys=('photo', 'control', 'road', 'bid', 'water', 'landmark', 'aero', 'pave', 'mil')):
    """Any rectangle from the cell drafts (each cell contributes its own 2048 m core, not its margin)."""
    n = int(round(size_m / RES))
    out = {}
    for c in cells_of_rect(x0, z0, x0 + size_m, z0 + size_m):
        cd = load_cell(c)
        cx0, cz0 = c[0] * CELL, c[1] * CELL
        ax0, az0 = max(x0, cx0), max(z0, cz0)
        ax1, az1 = min(x0 + size_m, cx0 + CELL), min(z0 + size_m, cz0 + CELL)
        si, sj = int(round((ax0 - (cx0 - MARGIN)) / RES)), int(round((az0 - (cz0 - MARGIN)) / RES))
        di, dj = int(round((ax0 - x0) / RES)), int(round((az0 - z0) / RES))
        w, h = int(round((ax1 - ax0) / RES)), int(round((az1 - az0) / RES))
        for k in keys:
            src = cd[k]
            if k not in out: out[k] = np.zeros((n, n) + src.shape[2:], src.dtype)
            out[k][dj:dj + h, di:di + w] = src[sj:sj + h, si:si + w]
    return out


# ------------------------------------------------------------------------------------------------ one window
def wstate(w):
    f = CITY / 'win' / f'{w[0]}_{w[1]}.json'
    return json.loads(f.read_text()) if f.exists() else {'state': 'pending', 'attempts': []}


def wsave(w, st):
    f = CITY / 'win' / f'{w[0]}_{w[1]}.json'
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_suffix('.tmp'); tmp.write_text(json.dumps(st)); os.replace(tmp, f)


def place_words(c):
    land = 1 - c['water'].mean()
    bshare = ((c['bid'] > 0) & ~c['water']).sum() / max(1, (~c['water']).sum())
    if land < 0.6: place, extra = 'a waterfront district', ', sea water left exactly as in the draft'
    elif bshare < 0.15: place, extra = 'a park, institutional and open area', ''
    else: place, extra = 'a dense urban neighbourhood', ''
    nland = max(1, (~c['water']).sum())
    if (c['aero'] & ~c['water']).sum() / nland >= GATE['aero_min']:   # the game drapes pavement, markings and aircraft itself
        place, extra = 'an airport airfield', extra + AERO_EXTRA
    elif (c['mil'] & ~c['water'] & (c['bid'] == 0) & (c['road'] == 0)).sum() / nland >= GATE['mil_min']:
        extra += MIL_EXTRA
    return PROMPT.format(place=place, extra=extra)


def shift_quadrants(out_gray, draft_gray):
    """Edge phase correlation of the output against the draft's edges in 4 quadrants: (max shift px, scale error).
    Sample check: G2 outputs sit within 1 px of the draft."""
    e = ndimage.gaussian_filter(np.hypot(ndimage.sobel(out_gray, 0), ndimage.sobel(out_gray, 1)), 2)
    c = ndimage.gaussian_filter(np.hypot(ndimage.sobel(draft_gray, 0), ndimage.sobel(draft_gray, 1)), 2)
    h = out_gray.shape[0] // 2
    shifts = []
    for qy in (0, 1):
        for qx in (0, 1):
            a = e[qy * h:(qy + 1) * h, qx * h:(qx + 1) * h]; b = c[qy * h:(qy + 1) * h, qx * h:(qx + 1) * h]
            a = a - a.mean(); b = b - b.mean()
            if b.std() < 1e-3: continue
            r = np.fft.ifft2(np.fft.fft2(a) * np.conj(np.fft.fft2(b)) / (np.abs(np.fft.fft2(a) * np.conj(np.fft.fft2(b))) + 1e-6)).real
            y, x = np.unravel_index(np.argmax(r), r.shape)
            y = y - h if y > h // 2 else y; x = x - h if x > h // 2 else x
            shifts.append((int(x), int(y), qx, qy))
    if not shifts: return 0.0, 0.0
    mx = max(math.hypot(x, y) for x, y, _, _ in shifts)
    # scale: quadrants on the right move right, bottom ones down (x shift difference over the quadrant spacing)
    sx = [x for x, _, qx, _ in shifts if qx == 1]; sx0 = [x for x, _, qx, _ in shifts if qx == 0]
    sc = (np.mean(sx) - np.mean(sx0)) / h if sx and sx0 else 0.0
    return float(mx), float(sc)


def gates(w, out, c, neighbours):
    o = np.asarray(out.resize((WPX, WPX), Image.LANCZOS).convert('RGB'), np.float32)
    sc = {nb: match_score(out, Image.fromarray(dr), Image.fromarray(ct)) for nb, (dr, ct) in neighbours.items()}
    best = sorted(sc.items(), key=lambda kv: -kv[1])
    own = sc[w]; other = max(v for k, v in sc.items() if k != w) if len(sc) > 1 else -1
    road, roof = fidelity(o, c['road'], c['bid'], c['water'])
    shift, scale = shift_quadrants(o.mean(-1), c['photo'].astype(np.float32).mean(-1))
    t = o / 255
    orange = (t[..., 0] - t[..., 2] > 0.16) & (t[..., 0] > t[..., 1])
    allowed = ndimage.binary_dilation((c['bid'] > 0) | (c['landmark'] > 0), iterations=4) | c['water']
    land = ~c['water']; nland = max(1, land.sum())
    invented = float((orange & ~allowed).sum() / nland)
    bshare = float(((c['bid'] > 0) & land).sum() / nland)
    lmshare = float(((c['landmark'] > 0) & land).sum() / nland)
    roof_gated = bshare >= GATE['roof_min_bshare']
    struct = float((((c['bid'] > 0) | (c['road'] > 0)) & land).sum() / nland)
    shift_gated = struct >= GATE['shift_min_struct']   # (13,13): no buildings, 255 px 'shift' from shore edges only
    g = {'placed': best[0][0] == w, 'margin': round(own - other, 3), 'road': round(road, 3), 'roof': round(roof, 3),
         'shift': round(shift, 1), 'scale': round(scale, 4), 'invented': round(invented, 4), 'size': list(out.size),
         'bshare': round(bshare, 3), 'roof_gated': roof_gated, 'landmark': round(lmshare, 4),
         'struct': round(struct, 3), 'shift_gated': shift_gated}
    fail = [k for k, bad in (('placed', not (g['placed'] and g['margin'] >= GATE['placed_margin'])),
                             ('shift', shift_gated and shift > GATE['shift_px']), ('road', road < GATE['road']),
                             ('roof', roof_gated and roof < GATE['roof']), ('invented', invented > GATE['invented'])) if bad]
    # airfield / military open ground: invented concrete roofs and paving are grey, the orange test misses them
    dil = lambda m, n: ndimage.binary_dilation(m, iterations=n)
    open_ = ~dil((c['bid'] > 0) | (c['landmark'] > 0), 4) & ~dil(c['road'] > 0, 3) & ~c['pave'] & land
    oa, om = open_ & c['aero'], open_ & c['mil'] & ~c['aero']
    mx, mn = t.max(-1), t.min(-1)
    neutral = (t.mean(-1) > 150 / 255) & ((mx - mn) / np.maximum(mx, 1e-3) < 0.12)
    g['open_aero'], g['open_mil'] = round(float(oa.sum() / nland), 3), round(float(om.sum() / nland), 3)
    g['inv_aero'] = round(float(((orange | neutral) & oa).sum() / max(1, oa.sum())), 4)
    g['inv_mil'] = round(float((orange & om).sum() / max(1, om.sum())), 4)
    if ((g['open_aero'] >= GATE['open_min'] and g['inv_aero'] > GATE['invented_aero'])
            or (g['open_mil'] >= GATE['open_min'] and g['inv_mil'] > GATE['invented_mil'])): fail.append('invented_open')
    g['aero'] = round(float((c['aero'] & land).sum() / nland), 3)
    g['fail'] = fail; g['ok'] = not fail
    return g


class Limit(RuntimeError):
    pass


def inputs(w):
    """Draft crop of a window and its 8 neighbours (no Codex call; failures here are fatal, not attempts)."""
    c = crop(w[0] * SM, w[1] * SM, WM)
    nbs = {}
    for da in (-1, 0, 1):
        for db in (-1, 0, 1):
            q = crop((w[0] + da) * SM, (w[1] + db) * SM, WM, ('photo', 'control'))
            nbs[(w[0] + da, w[1] + db)] = (q['photo'], q['control'])
    return c, nbs


def attempt(w, effort, c, nbs):
    t0 = time.time()
    work = CITY / 'work' / f'{w[0]}_{w[1]}_{int(t0 * 1000)}'
    work.mkdir(parents=True)
    src = work / 'in.png'; Image.fromarray(c['photo']).save(src)
    local = work / 'out.png'
    prompt = (f'Use your image generation tool exactly once. {place_words(c)}\nAfter generating, copy the resulting image '
              f'file into the current working directory as {local.name} and print its absolute path. Do nothing else.')
    cmd = ['codex', 'exec', '--json', '--skip-git-repo-check', '-m', MODEL, '-s', 'workspace-write', '-C', str(work),
           '-c', f'model_reasoning_effort="{effort}"', '-i', src.name, '-']
    p = subprocess.run(cmd, input=prompt, text=True, capture_output=True, cwd=work, timeout=900)
    dt = time.time() - t0
    log = p.stdout + p.stderr
    tid, usage = _codex_events(p.stdout)
    if not local.exists():
        own = own_images(log, tid, t0)
        if own: shutil.copy(own[-1], local)
    if tid:   # the image copies in ~/.codex/generated_images/<thread>/ are not needed after the copy
        shutil.rmtree(Path.home() / '.codex' / 'generated_images' / tid, ignore_errors=True)
    rec = {'t': round(t0), 's': round(dt, 1), 'thread': tid, 'tokens': usage and usage.get('total_tokens'),
           'prompt': hashlib.sha1(prompt.encode()).hexdigest()[:10]}
    if not local.exists():
        lim = bool(re.search(r'usage limit|rate.?limit|quota|\b429\b|too many requests', log, re.I))
        rec.update(outcome='limit' if lim else 'noimage', tail=log[-400:])
        if lim: raise Limit(json.dumps(rec))
        return rec, None
    out = Image.open(local); out.load()
    g = gates(w, out, c, nbs)
    rec.update(outcome='ok' if g['ok'] else 'reject', gate=g, file=str(local.relative_to(CITY)))
    return rec, local


# ------------------------------------------------------------------------------------------------ scheduler
class Pool:
    """Up to max_jobs worker threads; only `jobs` may run a Codex call at once (ramped from the error rate)."""

    def __init__(self, jobs, max_jobs, effort):
        self.jobs, self.max_jobs, self.effort = jobs, max_jobs, effort
        self.cv = threading.Condition(); self.running = 0
        self.window = []   # outcomes since the last ramp decision
        self.pause_until = 0; self.backoff = 0; self.pause_set = 0; self.probe = False
        self.rejects = 0; self.abort = None
        self.t0 = time.time(); self.done = 0; self.attempts = 0; self.errors = 0; self.last_report = time.time()
        self.log = (CITY / 'runs.jsonl').open('a')

    def acquire(self):
        with self.cv:
            while (self.running >= (1 if self.probe else self.jobs) or time.time() < self.pause_until) and not self.abort:
                self.cv.wait(timeout=5)
            if self.abort: raise SystemExit(self.abort)
            self.running += 1

    def release(self, outcome, rec):
        with self.cv:
            self.running -= 1; self.attempts += 1
            self.done += outcome == 'ok'
            self.errors += outcome in ('noimage', 'error')
            self.rejects += outcome == 'reject'
            if self.attempts >= 10 and self.rejects / self.attempts > 0.5:
                self.abort = f'circuit breaker: {self.rejects} of {self.attempts} outputs rejected by the gates'
                print(self.abort, flush=True)
            if outcome != 'limit': self.probe = False
            self.window.append(outcome)
            rec['jobs'] = self.jobs
            self.log.write(json.dumps(rec) + '\n'); self.log.flush()
            if outcome == 'limit':
                if rec.get('t', 0) >= self.pause_set:   # calls already in flight when a pause was set do not escalate it
                    self.jobs = max(1, self.jobs // 2)
                    self.pause_until = time.time() + [900, 1800, 3600, 7200][min(self.backoff, 3)]; self.backoff += 1
                    self.pause_set = time.time(); self.probe = True
                    print(f'limit: jobs -> {self.jobs}, pause {(self.pause_until - time.time()) / 60:.0f} min, then one probe job', flush=True)
                self.window = []
            elif len(self.window) >= 20:
                err = sum(o in ('noimage', 'error') for o in self.window) / len(self.window)
                old = self.jobs
                if err > 0.30: self.jobs = 1
                elif err > 0.15: self.jobs = max(1, self.jobs - 1)
                elif err <= 0.05: self.jobs = min(self.max_jobs, self.jobs + 1)
                if self.jobs != old: print(f'ramp: error {err:.0%} -> jobs {old} -> {self.jobs}', flush=True)
                self.window = []; self.backoff = 0
            if time.time() - self.last_report > 600: self.report(); self.last_report = time.time()
            self.cv.notify_all()

    def report(self):
        h = (time.time() - self.t0) / 3600
        line = {'t': round(time.time()), 'summary': True, 'hours': round(h, 2), 'attempts': self.attempts, 'ok': self.done,
                'windows_per_h': round(self.done / max(h, 1e-6), 1), 'error_rate': round(self.errors / max(1, self.attempts), 3),
                'jobs': self.jobs}
        print(json.dumps(line), flush=True); self.log.write(json.dumps(line) + '\n'); self.log.flush()


STOP = CITY / 'STOP'   # touch it to stop dispatching (running calls finish)


def low_cover_twice(atts):
    """Two invented-roofs-only rejects on a window with little OSM building cover: likely buildings missing from OSM, a
    third call will not fix that. Park (human look) instead of retrying."""
    rej = [a['gate'] for a in atts if a['outcome'] == 'reject' and a.get('gate')]
    return len(rej) >= 2 and all(g.get('fail') == ['invented'] and g.get('bshare', 1) < GATE['low_bshare'] for g in rej[-2:])


def run_window(pool, w, stop):
    st = wstate(w)
    if st['state'] != 'pending': return
    c, nbs = inputs(w)
    if (~c['water']).mean() < 0.04:   # sea: the draft is the result, no call
        st.update(state='draft', water=water_id()); wsave(w, st); print(f'win {w}: water, draft only', flush=True); return
    while st['state'] == 'pending' and not stop and not STOP.exists():
        pool.acquire()
        outcome, rec = 'error', {'win': list(w)}
        try:
            rec, local = attempt(w, pool.effort, c, nbs); rec['win'] = list(w)
            outcome = rec['outcome']
            if local is not None:
                n = len(st['attempts'])
                while (CITY / 'out' / f'{w[0]}_{w[1]}_a{n}.png').exists(): n += 1   # earlier generations (st['prev']) keep theirs
                keep = CITY / 'out' / f'{w[0]}_{w[1]}_a{n}.png'
                keep.parent.mkdir(parents=True, exist_ok=True); shutil.move(str(local), keep); rec['file'] = str(keep.relative_to(CITY))
        except Limit as e:
            outcome = 'limit'; rec = {'win': list(w), **json.loads(str(e))}
        except Exception as e:
            rec.update(outcome='error', err=f'{type(e).__name__}: {str(e)[:300]}')
        finally:
            pool.release(outcome, rec)
        if outcome == 'limit': continue                       # not an attempt on this window: wait and retry
        st['attempts'].append({k: rec.get(k) for k in ('t', 's', 'outcome', 'gate', 'file', 'thread', 'tokens', 'err')})
        oks = [a for a in st['attempts'] if a['outcome'] == 'ok']
        if oks:
            st.update(state='done', best=oks[-1]['file'])
            if (oks[-1]['gate'] or {}).get('landmark', 0) > GATE['landmark_review']: st['review'] = 'landmark'
            if (oks[-1]['gate'] or {}).get('aero', 0) >= GATE['aero_min']: st['review'] = 'aero'
        elif (sum(a['outcome'] == 'reject' for a in st['attempts']) >= 3 or len(st['attempts']) >= 5
              or low_cover_twice(st['attempts'])
              or 'invented_open' in ((st['attempts'][-1].get('gate') or {}).get('fail') or [])):   # airfield: a human look
            rej = [a for a in st['attempts'] if a['outcome'] == 'reject']
            if rej:   # keep the best rejected one (highest roof + road), parked for a human look
                b = max(rej, key=lambda a: a['gate']['road'] + a['gate']['roof'] + a['gate']['margin'])
                st.update(state='parked', best=b['file'])
            else: st.update(state='failed')
        if st['state'] != 'pending': st['water'] = water_id()   # the water the result was generated against (v2_rewater)
        wsave(w, st)
        print(f'win {w}: {outcome} {rec.get("s", 0):.0f} s {json.dumps(rec.get("gate", {}))[:160]} -> {st["state"]}', flush=True)


# ------------------------------------------------------------------------------------------------ assembly
def land_lock(res, draft, land, sigma):
    """res − low(res) + low(draft), the low-pass taken over land only (no sea colour halo on the shore)."""
    lw = ndimage.gaussian_filter(land.astype(np.float32), sigma) + 1e-4
    lo = lambda x: np.stack([ndimage.gaussian_filter(x[..., c] * land, sigma) for c in range(3)], -1) / lw[..., None]
    return res - lo(res) + lo(draft)


def assemble_tile(i, j, g2set, lock=60, parked=False):
    """L8 tile (count i, j) 1024² from the windows overlapping it, on a canvas with a 256 px margin (lock context)."""
    M = 256
    x0, z0 = i * TM - M * RES, j * TM - M * RES
    n = WPX + 2 * M
    c = crop(x0, z0, n * RES, ('photo', 'water'))
    draft = c['photo'].astype(np.float32); water = c['water'].astype(bool)
    acc = np.zeros_like(draft); wsum = np.zeros((n, n), np.float32); fw = feather()
    missing = []
    for w in windows_of(windows_cover(x0, z0, n * RES)):
        st = wstate(w)
        ok = ('done', 'draft', 'parked') if parked else ('done', 'draft')
        if w in windows_of_tile(i, j) and st['state'] not in ok: missing.append(w)
        if st['state'] not in ('done', 'parked') or (st['state'] == 'parked' and not parked): continue
        out = np.asarray(Image.open(CITY / st['best']).convert('RGB').resize((WPX, WPX), Image.LANCZOS), np.float32)
        oi, oj = int(round((w[0] * SM - x0) / RES)), int(round((w[1] * SM - z0) / RES))
        a0, b0 = max(0, oi), max(0, oj); a1, b1 = min(n, oi + WPX), min(n, oj + WPX)
        if a1 <= a0 or b1 <= b0: continue
        acc[b0:b1, a0:a1] += out[b0 - oj:b1 - oj, a0 - oi:a1 - oi] * fw[b0 - oj:b1 - oj, a0 - oi:a1 - oi, None]
        wsum[b0:b1, a0:a1] += fw[b0 - oj:b1 - oj, a0 - oi:a1 - oi]
    if missing: return None, missing
    res = np.where(wsum[..., None] > 0, acc / np.maximum(wsum, 1e-6)[..., None], draft)
    res = land_lock(res, draft, ~water, lock)
    # neighbours without G2 show the live L6 imagery: fade the outer 128 px toward the draft's low frequency there
    edge = np.ones((n, n), np.float32)
    ramp = np.clip((np.arange(n) - M) / 128.0, 0, 1) * np.clip((n - M - 1 - np.arange(n)) / 128.0, 0, 1)
    for (di, dj, sl) in ((-1, 0, np.s_[:, :M + 128]), (1, 0, np.s_[:, -M - 128:]), (0, -1, np.s_[:M + 128, :]), (0, 1, np.s_[-M - 128:, :])):
        if (i + di, j + dj) not in g2set:
            r = ramp[None, :] if di else ramp[:, None]
            e = np.ones((n, n), np.float32) * r
            edge[sl] = np.minimum(edge[sl], e[sl])
    low = np.stack([ndimage.gaussian_filter(draft[..., k], 24) for k in range(3)], -1)
    res = res * edge[..., None] + low * (1 - edge[..., None])
    res[water] = draft[water]
    tile = np.clip(res[M:M + WPX, M:M + WPX], 0, 255).astype(np.uint8)
    return tile, ~water[M:M + WPX, M:M + WPX]


def windows_cover(x0, z0, size):
    """Tiles (count indices) touched by a rectangle, for windows_of()."""
    return [(i, j) for i in range(math.floor(x0 / TM), math.ceil((x0 + size) / TM)) for j in range(math.floor(z0 / TM), math.ceil((z0 + size) / TM))]


# ------------------------------------------------------------------------------------------------ commands
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('cmd', choices=('plan', 'draft', 'run', 'assemble', 'status', 'approve'))
    ap.add_argument('--win', nargs='*', default=[])   # approve: window ids like -1_2 (after a human look)
    ap.add_argument('--pilot', action='store_true')
    ap.add_argument('--ring', default=None)
    ap.add_argument('--jobs', type=int, default=3)
    ap.add_argument('--max-jobs', type=int, default=6)
    ap.add_argument('--effort', default='high')
    ap.add_argument('--limit', type=int, default=0)   # at most this many windows this run (0 = all)
    ap.add_argument('--include-parked', action='store_true')   # after a human look at the parked windows
    ap.add_argument('--redraw', default='')   # draft --redraw='-6,2;-6,3' (with '=': negative indices) cells to draft again after a
    ap.add_argument('--tag', default='')      # draft-code change; the replaced drafts go to cell_old/redraw_<tag>/
    a = ap.parse_args()
    CITY.mkdir(parents=True, exist_ok=True)
    tiles = select(a) if a.cmd not in ('status', 'approve') else []
    wins = windows_of(tiles)
    if a.cmd == 'plan':
        cells = cells_needed(wins)
        print(json.dumps({'tiles': len(tiles), 'windows': len(wins), 'cells': cells, 'est_h_at_3_jobs': round(len(wins) * 104 / 3 / 3600, 1)}))
    elif a.cmd == 'draft':
        cells = cells_needed(wins)
        if a.redraw:
            if not a.tag: raise SystemExit('--redraw needs --tag (archive name)')
            for c in [tuple(map(int, q.split(','))) for q in a.redraw.split(';') if q]:
                d = CITY / 'cell' / f'{c[0]}_{c[1]}'; old = CITY / 'cell_old' / f'redraw_{a.tag}' / d.name
                if d.exists() and not cell_current(*c): raise SystemExit(f'cell {c} is stale: draft it first (v2_rewater needs its archive)')
                if d.exists():
                    if old.exists(): shutil.rmtree(d)
                    else: old.parent.mkdir(parents=True, exist_ok=True); shutil.move(str(d), old)
                _cell_cache.pop(c, None); ensure_cell(*c)
                # finished windows keep their output: they stay valid only if the draft photo did not change
                if (old / 'draft_photo.png').exists() and (old / 'draft_photo.png').read_bytes() != (d / 'draft_photo.png').read_bytes():
                    print(f'cell {c}: draft photo CHANGED; finished windows on it need a new run (reset them to pending)', flush=True)
                else: print(f'cell {c}: draft photo unchanged (masks updated)', flush=True)
            cells = [c for c in cells if not cell_current(*c)]
        for c in cells: ensure_cell(*c)
    elif a.cmd == 'run':
        lack = [c for c in cells_needed(wins) if not cell_current(*c)]
        if lack: raise SystemExit(f'missing or stale cell drafts {lack}: run the draft command first (then v2_rewater.py)')
        todo = [w for w in wins if wstate(w)['state'] == 'pending']
        if a.limit: todo = todo[:a.limit]
        print(f'{len(tiles)} tiles, {len(wins)} windows, {len(todo)} pending; jobs {a.jobs} (max {a.max_jobs})', flush=True)
        pool = Pool(a.jobs, a.max_jobs, a.effort)
        stop = []
        from concurrent.futures import ThreadPoolExecutor
        if STOP.exists(): STOP.unlink()
        ex = ThreadPoolExecutor(a.max_jobs)
        try:
            list(ex.map(lambda w: run_window(pool, w, stop), todo))
        except (KeyboardInterrupt, SystemExit) as e:
            stop.append(1); print(f'stopping ({type(e).__name__} {e}); running calls finish', flush=True)
            ex.shutdown(wait=True, cancel_futures=True)
        ex.shutdown(wait=True)
        pool.report()
    elif a.cmd == 'assemble':
        lack = [c for c in cells_needed(wins) if not cell_current(*c)]
        if lack: raise SystemExit(f'missing or stale cell drafts {lack}: run the draft command first (then v2_rewater.py)')
        wid = water_id()
        old = [f'{w[0]}_{w[1]}' for w in wins if wid and wstate(w)['state'] in ('done', 'parked', 'draft') and wstate(w).get('water') != wid]
        if old: raise SystemExit(f'{len(old)} windows made against another water ({old[:8]}…): run v2_rewater.py --ring … --apply first')
        g2set = {k for k, t in count_tiles().items() if t['g2']}
        od = CITY / 'tiles'; od.mkdir(exist_ok=True)
        ok = ('done', 'draft', 'parked') if a.include_parked else ('done', 'draft')
        ef = CITY / 'edge_tiles.json'; edge = set(map(tuple, json.loads(ef.read_text()))) if ef.exists() else set()
        for t in tiles:
            tile, land = assemble_tile(*t, g2set, parked=a.include_parked)
            if tile is None: print(f'tile {t}: waiting for {land}'); continue
            Image.fromarray(tile).save(od / f'{t[0]}_{t[1]}.png')
            # a neighbour planned for G2 whose windows are not done yet: this tile's margin was blended against the draft
            waiting = [(t[0] + da, t[1] + db) for da, db in ((-1, 0), (1, 0), (0, -1), (0, 1)) if (t[0] + da, t[1] + db) in g2set
                       and any(wstate(w)['state'] not in ok for w in windows_of_tile(t[0] + da, t[1] + db))]
            (edge.add if waiting else edge.discard)(tuple(t))
            tmp = ef.with_suffix('.tmp'); tmp.write_text(json.dumps(sorted(edge))); tmp.replace(ef)
            print(f'tile {t} -> engine L8 {t[0] + ENGINE_DI}_{t[1] + ENGINE_DJ}' + (' (ring edge)' if waiting else ''))
    elif a.cmd == 'approve':   # clear the landmark review flag of windows a human has looked at
        for k in a.win:
            w = tuple(map(int, k.split('_'))); st = wstate(w)
            if st.pop('review', None): st['approved'] = round(time.time()); wsave(w, st); print('approved', k)
    elif a.cmd == 'status':
        fs = sorted((CITY / 'win').glob('*.json')) if (CITY / 'win').exists() else []
        sts = [json.loads(f.read_text()) for f in fs]
        from collections import Counter
        print(dict(Counter(s['state'] for s in sts)), 'attempts', sum(len(s['attempts']) for s in sts))
        rv = [f.stem for f, s in zip(fs, sts) if s.get('review')]
        if rv: print('needs a human look (landmark / airfield windows; publish only after approval):', ' '.join(rv))
        if (CITY / 'edge_tiles.json').exists() and json.loads((CITY / 'edge_tiles.json').read_text()): print('ring-edge tiles (reassemble when the neighbour ring is done, do not publish yet):', (CITY / 'edge_tiles.json').read_text().strip())
        runs = [json.loads(l) for l in (CITY / 'runs.jsonl').read_text().splitlines()] if (CITY / 'runs.jsonl').exists() else []
        at = [r for r in runs if not r.get('summary')]
        if at:
            from collections import Counter
            print('outcomes', dict(Counter(r.get('outcome') for r in at)), 'mean s', round(np.mean([r.get('s', 0) for r in at]), 1))


if __name__ == '__main__':
    main()
