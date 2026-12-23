"""Plan views of the layouts in assets/tr/airports, to look through many fields at once.

    python tools/geo/tr/airfields_preview.py [ltbr …] [--out renders/airports/tr/plan]     # <icao>.png and sheet-<n>.png
"""
import argparse
import json
import math
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[3]
ASSETS = ROOT / 'assets/tr/airports'
GRASS = (126, 138, 98)
FILL = {'shoulder': (104, 102, 96), 'blast': (112, 108, 92), 'road': (92, 92, 94), 'apron': (168, 166, 158), 'taxiway': (128, 128, 128), 'pad': (150, 150, 140), 'runway': (58, 60, 64)}
MARK = {0: (250, 250, 250), 1: (240, 200, 40), 2: (200, 40, 40)}
KIND = {'terminal': (60, 130, 220), 'tower': (220, 30, 120), 'hangar': (190, 120, 60), 'has': (90, 90, 40), 'fire': (220, 60, 40), 'fire_mil': (220, 60, 40), 'fuel_tank': (240, 240, 240)}
TYPE = {'f32': np.float32, 'u32': np.uint32, 'u16': np.uint16, 'i16': np.int16, 'u8': np.uint8}


def arrays(meta, raw):
    return {k: np.frombuffer(raw, TYPE[kind], count, offset) for k, (offset, count, kind) in meta['arrays'].items()}


def draw(name, out, size=1800):
    meta = json.loads((ASSETS / f'{name}.json').read_text(encoding='utf8'))
    a = arrays(meta, (ASSETS / meta['bin']).read_bytes())
    pts = np.concatenate([a[k].reshape(-1, 2) for k in a if k.startswith('surf.') and k.endswith('.p')])
    fence = [p for ring in meta.get('fence', []) for p in ring]
    lo, hi = pts.min(0) - 160, pts.max(0) + 160
    scale = size / max(hi - lo)
    w, h = [int(math.ceil(v * scale)) for v in hi - lo]
    img = Image.new('RGB', (w, h), GRASS)
    d = ImageDraw.Draw(img)
    px = lambda p: (np.asarray(p, dtype=float).reshape(-1, 2) - lo) * scale
    line = lambda p, c, w=1: d.line([tuple(q) for q in px(p)], fill=c, width=w)
    for k in ('shoulder', 'blast', 'road', 'apron', 'taxiway', 'pad', 'runway'):
        if f'surf.{k}.p' in a:
            v, tri = px(a[f'surf.{k}.p']), a[f'surf.{k}.i'].reshape(-1, 3)
            for t in v[tri]:
                d.polygon([tuple(q) for q in t], fill=FILL[k])
    v, tri, c = px(a['marks.p']), a['marks.i'].reshape(-1, 3), a['marks.c']
    for t in tri:
        d.polygon([tuple(q) for q in v[t]], fill=MARK.get(int(c[t[0]]), (40, 40, 40)))
    for ring in meta.get('fence', []):
        line(ring, (60, 60, 60))
    for b in meta['buildings']:
        if len(b['poly']) > 2:
            d.polygon([tuple(q) for q in px(b['poly'])], fill=KIND.get(b['kind'], (150, 96, 90)), outline=(40, 30, 30))
    for s in meta['structures']:
        if 'x' in s:
            x, z = px((s['x'], s['z']))[0]
            d.ellipse((x - 6, z - 6, x + 6, z + 6), fill=(255, 0, 140), outline=(0, 0, 0))
    for j in meta['jetbridges']:
        line(j['c'], (20, 90, 200), 2)
    half = {'wide': 30, 'narrow': 18, 'remote': 18, 'small': 9, 'ga': 6, 'fighter': 7, 'fighter_has': 7, 'heli': 9, 'transport': 20, 'trainer': 6}
    for s in meta['stands']:
        r, p, t = half.get(s['cls'], 12), np.array([s['x'], s['z']]), math.radians(s['h'])
        f, n = np.array([math.sin(t), -math.cos(t)]), np.array([math.cos(t), math.sin(t)])
        body = [p, p - f * r * .9 + n * r, p - f * r * .9 - n * r]
        d.polygon([tuple(q) for q in px(body)], outline=(200, 0, 0), fill=(255, 235, 235) if s['occ'] else None)
    for p in meta['props']:
        x, z = px((p['x'], p['z']))[0]
        d.point((x, z), fill=(255, 90, 0) if p['t'] == 'car' else (0, 255, 255))
    d.text((8, 6), f"{name.upper()} {meta['name']}  {hi[0] - lo[0]:.0f}x{hi[1] - lo[1]:.0f} m", fill=(0, 0, 0), font=FONT(20))
    out.mkdir(parents=True, exist_ok=True)
    img.save(out / f'{name}.png')
    return name


def FONT(size):
    try:
        return ImageFont.truetype('/System/Library/Fonts/Helvetica.ttc', size)
    except OSError:
        return ImageFont.load_default()


def sheets(names, out, across=3, down=2, cell=900):
    for n in range(0, len(names), across * down):
        sheet = Image.new('RGB', (across * cell, down * cell), (30, 30, 30))
        for i, name in enumerate(names[n:n + across * down]):
            img = Image.open(out / f'{name}.png')
            img.thumbnail((cell - 8, cell - 8), Image.LANCZOS)
            sheet.paste(img, ((i % across) * cell + 4, (i // across) * cell + 4))
        sheet.save(out / f'sheet-{n // (across * down):02d}.png')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('icao', nargs='*')
    ap.add_argument('--out', default=str(ROOT / 'renders/airports/tr/plan'))
    args = ap.parse_args()
    names = [n.lower() for n in args.icao] or sorted(p.stem for p in ASSETS.glob('[lc]*.json') if p.with_suffix('.bin').exists())
    out = Path(args.out)
    with ProcessPoolExecutor(4) as pool:
        list(pool.map(draw, names, [out] * len(names)))
    sheets(names, out)
    print(len(names), 'plans in', out)


if __name__ == '__main__':
    main()
