"""Façade atlas of the Türkiye map: the 35 shared layers of İstanbul's atlas, then the layers of facades.py.

  atlas.py [--base assets/ist/city/atlas] [--out assets/tr/city/atlas] [--sheet preview.jpg]

The shared part is copied from İstanbul's finished atlas, so that İstanbul looks the same on both maps: run this again
after that atlas changed. Writes atlas_{albedo,mat,nrm}.webp and atlas.json; tools/assets/packs.mjs --only atlas makes the
smaller sets for tablets and phones from them.
"""
import argparse
import json
from multiprocessing import get_context
import os
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[4]
SHARED, CELL, GRID = 35, 512, 8


def cell(i):
    from facades import LAYERS
    import istlib
    name, kind, w, h, _, paint = LAYERS[i]
    cv = istlib.Cv(w, h, kind, seed=1700+i)
    paint(cv)
    cv.finish(shadow=.5, ao=.35, nstrength=.7, light_len=1.4)
    return i, name, cv.out()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--base', type=Path, default=ROOT / 'assets/ist/city/atlas')
    ap.add_argument('--out', type=Path, default=ROOT / 'assets/tr/city/atlas')
    ap.add_argument('--sheet')
    a = ap.parse_args()
    from facades import LAYERS
    meta = json.loads((a.base / 'atlas.json').read_text())
    assert meta['cell'] == CELL and meta['grid'] == GRID and len(meta['layers']) >= SHARED
    images = {k: np.asarray(Image.open(a.base / f).convert('RGB')).copy() for k, f in meta['images'].items()}
    layers = meta['layers'][:SHARED]
    with get_context('spawn').Pool(min(8, len(LAYERS))) as pool:
        for i, name, maps in pool.imap_unordered(cell, range(len(LAYERS))):
            y, x = divmod(SHARED+i, GRID)
            for key, px in zip(('albedo', 'mat', 'nrm'), maps):
                images[key][y*CELL:(y+1)*CELL, x*CELL:(x+1)*CELL] = np.clip(px*255+.5, 0, 255).astype(np.uint8)
    layers += [dict(index=SHARED+i, name=n, kind=k, W=w, H=h, floors=f) for i, (n, k, w, h, f, _) in enumerate(LAYERS)]
    a.out.mkdir(parents=True, exist_ok=True)
    for key, f in meta['images'].items():
        tmp = a.out / (f+'.tmp')
        Image.fromarray(images[key]).save(tmp, 'WEBP', quality=92 if key == 'albedo' else 95, method=6)
        os.replace(tmp, a.out / f)
        print(f, (a.out / f).stat().st_size)
    tmp = a.out / 'atlas.json.tmp'
    tmp.write_text(json.dumps({**meta, 'layers': layers}, ensure_ascii=False, indent=1))
    os.replace(tmp, a.out / 'atlas.json')
    if a.sheet:
        n, s = len(layers), 380
        im = Image.new('RGB', (8*s, -(-n//8)*s))
        for i, l in enumerate(layers):
            y, x = divmod(i, GRID)
            c = Image.fromarray(images['albedo'][y*CELL:(y+1)*CELL, x*CELL:(x+1)*CELL]).resize((s-4, s-20))
            im.paste(c, (x*s, y*s+16))
            ImageDraw.Draw(im).text((x*s+3, y*s+2), f"{i} {l['name']}", fill=(255, 255, 0))
        im.save(a.sheet, quality=88)


if __name__ == '__main__':
    main()
