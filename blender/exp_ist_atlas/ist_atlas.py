"""DENEYSEL İstanbul cephe/çatı atlası üreticisi (tamamen prosedürel; numpy + PIL, Blender gerekmez).

  python3 blender/exp_ist_atlas/ist_atlas.py [--only a,b] [--live http://localhost:5197/assets/ist/city/atlas/] [-j 6]
  python3 blender/exp_ist_atlas/ist_atlas.py --classes     g2c: canlı 35 katman + 12 semt sınıfı katmanı (cells.CLASS_LAYERS)
                                                           -> assets/ist/_exp/atlas_c/ (canlı katman sırası aynen önde)

Çıktı (gitignore'lu): assets/ist/_exp/atlas/
  atlas.json, atlas_albedo.webp, atlas_mat.webp, atlas_nrm.webp   canlı atlasla aynı ad / biçim / 4096 / 8x8 / katman sırası
  preview.png    albedo 2048'e küçültülmüş
  compare.png    her katman: eski (canlı) | yeni, yan yana
  cells/<ad>.png hücre başına albedo|mat|nrm şeridi (inceleme için)
Katman listesi (ad, kind, W, H, floors) LAYERS'tan gelir ve canlı atlas.json ile karşılaştırılır (uyuşmazsa durur).
"""
import argparse
import io
import json
import os
import sys
import time
import urllib.request
from multiprocessing import Pool

import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT = os.path.join(REPO, 'assets', 'ist', '_exp', 'atlas')
LIVE = 'http://localhost:5197/assets/ist/city/atlas/'

LAYERS = [  # name, kind, W, H, floors  (canlı atlas.json ile birebir)
    ('glass_blue', 'facade', 6.0, 8.0, 2), ('glass_dark', 'facade', 6.0, 8.0, 2), ('glass_green', 'facade', 6.0, 7.6, 2),
    ('office_stone', 'facade', 6.0, 7.6, 2), ('office_concrete', 'facade', 6.0, 7.6, 2),
    ('office_granite', 'facade', 6.0, 7.6, 2), ('apartment_stucco', 'facade', 7.6, 6.2, 2),
    ('apartment_brick', 'facade', 7.6, 6.2, 2), ('modern_midrise', 'facade', 8.0, 6.4, 2),
    ('highrise_res', 'facade', 8.0, 6.2, 2), ('victorian', 'facade', 7.6, 7.0, 2), ('edwardian', 'facade', 7.6, 6.8, 2),
    ('sunset_house', 'facade', 7.6, 3.4, 1), ('house_siding', 'facade', 8.0, 3.0, 1),
    ('brick_warehouse', 'facade', 8.0, 9.0, 2), ('industrial_metal', 'facade', 8.0, 8.0, 0),
    ('industrial_concrete', 'facade', 9.0, 8.0, 0), ('parking', 'facade', 8.0, 6.0, 2),
    ('civic_stone', 'facade', 8.0, 9.0, 2), ('blank_stucco', 'facade', 8.0, 6.0, 0),
    ('blank_brick', 'facade', 8.0, 6.0, 0), ('hvac', 'facade', 4.0, 3.0, 0), ('gf_storefront', 'ground', 8.0, 4.5, 1),
    ('gf_lobby', 'ground', 6.0, 5.0, 1), ('gf_garage', 'ground', 7.6, 3.0, 1), ('gf_victorian', 'ground', 7.6, 3.2, 1),
    ('gf_warehouse', 'ground', 9.0, 4.5, 1), ('roof_gravel', 'roof', 12.0, 12.0, 0),
    ('roof_membrane', 'roof', 16.0, 16.0, 0), ('roof_tar', 'roof', 12.0, 12.0, 0), ('roof_shingle', 'roof', 8.0, 8.0, 0),
    ('roof_tile', 'roof', 6.0, 6.0, 0), ('roof_metal', 'roof', 8.0, 8.0, 0), ('roof_concrete', 'roof', 12.0, 12.0, 0),
    ('rear_stucco', 'facade', 7.6, 6.0, 2),
]
GRID, CELL, SIZE = 8, 512, 4096


def render(i):
    import istlib
    from cells import BUILDERS, CLASS_LAYERS
    name, kind, W, H, floors = (LAYERS + CLASS_LAYERS)[i]
    t = time.time()
    cv = istlib.Cv(W, H, kind, seed=1000 + i)
    BUILDERS[name](cv)
    if kind == 'roof':
        cv.finish(shadow=0.35, ao=0.3, nstrength=0.8, light_len=0.8)
    else:
        cv.finish(shadow=0.5, ao=0.35, nstrength=0.7, light_len=1.4)
    alb, mat, nrm = cv.out()
    print(f'  [{i:2d}] {name:20s} {time.time() - t:5.1f} s', flush=True)
    return i, alb, mat, nrm


def seam_error(a):
    """Dikiş kontrolü: sarma kenarındaki komşu farkı / hücre içindeki en büyük komşu-sütun (satır) farkı.
    Gerçek dikiş, hücredeki her özellik kenarından daha belirgin bir aykırı değer olur (oran > 1)."""
    a = a.astype(np.float32)
    dx = np.abs(np.diff(a, axis=1)).mean(axis=tuple(i for i in range(a.ndim) if i != 1))
    dz = np.abs(np.diff(a, axis=0)).mean(axis=tuple(i for i in range(1, a.ndim)))
    ex = np.abs(a[:, 0] - a[:, -1]).mean()
    ez = np.abs(a[0] - a[-1]).mean()
    return ex / max(dx.max(), 1e-6), ez / max(dz.max(), 1e-6)


def fetch(url):
    with urllib.request.urlopen(url, timeout=20) as r:
        return r.read()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', default='')
    ap.add_argument('--live', default=LIVE)
    ap.add_argument('-j', type=int, default=6)
    ap.add_argument('--classes', action='store_true')
    a = ap.parse_args()
    global OUT, LAYERS
    live_n = len(LAYERS)
    if a.classes:
        from cells import CLASS_LAYERS
        OUT = OUT + '_c'
        LAYERS = LAYERS + CLASS_LAYERS
        assert len(LAYERS) <= GRID * GRID
    os.makedirs(os.path.join(OUT, 'cells'), exist_ok=True)

    live_meta, old_alb = None, None
    try:
        live_meta = json.loads(fetch(a.live + 'atlas.json'))
        for l, (n, k, W, H, f) in zip(live_meta['layers'], LAYERS[:live_n]):
            assert (l['name'], l['kind'], l['W'], l['H'], l['floors']) == (n, k, W, H, f), f'katman uyuşmazlığı: {l}'
        assert len(live_meta['layers']) == live_n and live_meta['size'] == SIZE and live_meta['grid'] == GRID
        old_alb = Image.open(io.BytesIO(fetch(a.live + live_meta['images']['albedo']))).convert('RGB')
        print('canlı atlas.json ile katman tablosu birebir aynı')
    except Exception as e:   # sunucu kapalıysa yalnız compare.png eski sütunu boş kalır
        if isinstance(e, AssertionError):
            raise
        print('uyarı: canlı atlas okunamadı:', e)

    only = set(a.only.split(',')) - {''}
    idx = [i for i, l in enumerate(LAYERS) if not only or l[0] in only]
    alb = np.zeros((SIZE, SIZE, 3), np.float32)
    mat = np.zeros((SIZE, SIZE, 3), np.float32)
    nrm = np.zeros((SIZE, SIZE, 3), np.float32)
    nrm[..., :2] = 0.5
    prev = {}
    if only:   # yalnız seçili hücreleri yeniden üret, kalanını önceki çıktıdan al
        for k, arr in (('albedo', alb), ('mat', mat), ('nrm', nrm)):
            p = os.path.join(OUT, f'atlas_{k}.webp')
            if os.path.exists(p):
                arr[:] = np.asarray(Image.open(p).convert('RGB'), np.float32) / 255
    t0 = time.time()
    with Pool(a.j) as pool:
        for i, ca, cm, cn in pool.imap_unordered(render, idx):
            gx, gy = i % GRID, i // GRID
            sl = (slice(gy * CELL, (gy + 1) * CELL), slice(gx * CELL, (gx + 1) * CELL))
            alb[sl], mat[sl], nrm[sl] = ca, cm, cn
            prev[i] = (ca, cm, cn)
    print(f'hücreler: {time.time() - t0:.1f} s')

    to8 = lambda x: Image.fromarray(np.clip(x * 255 + 0.5, 0, 255).astype(np.uint8))
    # canlı üreticiyle (tools/geo/city_atlas.py) aynı kodlama: kayıplı WebP, albedo q92, veri haritaları q95
    to8(alb).save(os.path.join(OUT, 'atlas_albedo.webp'), 'WEBP', quality=92, method=6)
    to8(mat).save(os.path.join(OUT, 'atlas_mat.webp'), 'WEBP', quality=95, method=6)
    to8(nrm).save(os.path.join(OUT, 'atlas_nrm.webp'), 'WEBP', quality=95, method=6)
    meta = {'grid': GRID, 'cell': CELL, 'size': SIZE,
            'layers': [{'index': i, 'name': n, 'kind': k, 'W': W, 'H': H, 'floors': f} for i, (n, k, W, H, f) in enumerate(LAYERS)],
            'images': {'albedo': 'atlas_albedo.webp', 'mat': 'atlas_mat.webp', 'nrm': 'atlas_nrm.webp'},
            'channels': {'albedo': 'rgb albedo (sRGB)', 'mat': 'r tint mask, g roughness, b window light mask',
                         'nrm': 'rg tangent normal (x right, y up), b metalness'},
            'experimental': 'İstanbul prosedürel atlas (blender/exp_ist_atlas/ist_atlas.py)'}
    json.dump(meta, open(os.path.join(OUT, 'atlas.json'), 'w'), indent=1)

    # önizleme + hücre şeritleri + dikiş kontrolü
    A8 = to8(alb)
    A8.resize((2048, 2048), Image.LANCZOS).save(os.path.join(OUT, 'preview.png'), optimize=True)
    worst = 0.0
    for i, (ca, cm, cn) in sorted(prev.items()):
        strip = np.concatenate([ca, cm, cn], 1)
        to8(strip).save(os.path.join(OUT, 'cells', f'{i:02d}_{LAYERS[i][0]}.png'))
        e = max(max(seam_error(ca)), max(seam_error(cm)), max(seam_error(cn)))
        worst = max(worst, e)
        if e > 1.0:
            print(f'  dikiş uyarısı: {LAYERS[i][0]} oran {e:.2f}')
    print(f'dikiş kontrolü (kenar farkı / en büyük iç komşu farkı, <= 1 = dikişsiz): en kötü {worst:.2f}')

    # kontak sayfası: eski | yeni
    th, pad, lab = 200, 8, 16
    ncol = 5
    nrow = (len(LAYERS) + ncol - 1) // ncol
    pw = 2 * th + 4
    sheet = Image.new('RGB', (ncol * (pw + pad) + pad, nrow * (th + lab + pad) + pad), (24, 24, 26))
    d = ImageDraw.Draw(sheet)
    for i, (n, *_r) in enumerate(LAYERS):
        gx, gy = i % GRID, i // GRID
        box = (gx * CELL, gy * CELL, (gx + 1) * CELL, (gy + 1) * CELL)
        x = pad + (i % ncol) * (pw + pad)
        y = pad + (i // ncol) * (th + lab + pad)
        if old_alb is not None and i < live_n:
            sheet.paste(old_alb.crop(box).resize((th, th), Image.LANCZOS), (x, y + lab))
        sheet.paste(A8.crop(box).resize((th, th), Image.LANCZOS), (x + th + 4, y + lab))
        d.text((x, y + 2), f'{i} {n}   eski | yeni', fill=(230, 230, 230))
    sheet.save(os.path.join(OUT, 'compare.png'), optimize=True)

    print('\nboyutlar (yeni / canlı):')
    for k in ('albedo', 'mat', 'nrm'):
        f = f'atlas_{k}.webp'
        new = os.path.getsize(os.path.join(OUT, f))
        old = None
        if live_meta:
            try:
                old = len(fetch(a.live + f))
            except Exception:
                pass
        print(f'  {f:20s} {new / 1024:7.0f} KB' + (f'   canlı {old / 1024:7.0f} KB  ({new / old:.2f}x)' if old else ''))


if __name__ == '__main__':
    main()
