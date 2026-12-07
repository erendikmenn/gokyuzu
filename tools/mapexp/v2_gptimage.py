"""Map v2 sample: the second image-model candidate, GPT Image through the Codex CLI (ChatGPT plan).

usage: .venv/bin/python tools/mapexp/v2_gptimage.py g2|g1 [--tiles all|block|0,5,…] [--model gpt-6-sol] [--jobs 1]
Same tile grid as v2_generate.py (25 tiles of 1024², stride 768). 'block' = the 2×2 tiles around Sultanahmet
(12, 13, 17, 18) used first for the like-for-like model comparison; 'all' = the whole 2×2 km (the user chose GPT Image
for G1 / G2 after that comparison; Z-Image stays on the page as the local alternative). Input sent: only our own draft render (OSM shapes + Sentinel-2 colour, open data). One `codex exec` call per
tile, the image tool used once; the output (1254²) is resized to 1024² and blended like v2_generate.py.
Stops at the first plan usage-limit error (no retries, no other accounts). OpenAI's consumer Terms of Use forbid
extracting Output "automatically or programmatically": the user was told and decided to go ahead for this sample;
a city-scale run is the user's later choice (paid Image API under the business terms, see the comparison page).
Assembly as v2_generate.py: feather blend, water from the draft, low-frequency colour lock (σ 60 px).
Output: .cache/v2/gpt/<style>_g<k>.png, <style>_block.png (1792²), <style>_ground.png (4096², 'all'), <style>_stats.json.
"""
import argparse
import json
import re
import shutil
import subprocess
import time
from pathlib import Path

import numpy as np
from PIL import Image

from regions import ROOT
from v2_generate import fidelity, feather, TILE, STRIDE

V2 = ROOT / '.cache/v2'
OUT = V2 / 'gpt'
POS = [0, 768, 1536, 2304, 3072]
GRID = [(i, j) for j in POS for i in POS]   # (x, y) px of tile k, row-major like v2_generate.py
BLOCK = [12, 13, 17, 18]
DRAFT = {'g2': 'draft_photo.png', 'g1': 'draft_style.png'}
PROMPT = {
    'g2': ('Edit the attached image: it is a 512 m x 512 m map draft (top-down, north up) of the historic peninsula of Istanbul at '
           '0.5 m per pixel, made from OpenStreetMap shapes and Sentinel-2 colour. Turn it into a realistic orthographic nadir aerial '
           'photograph of the same place, keeping EVERY street, building footprint, park and square exactly in the same position and '
           'shape (same geometry, same composition, no cropping, no rotation, square output). Terracotta tile hipped roofs where roofs '
           'are orange, light grey concrete flat roofs with small water tanks where roofs are grey, asphalt streets, stone paved squares, '
           'park trees. Overcast diffuse light, no cast shadows, no text, no labels.'),
    'g1': ('Edit the attached image: it is a 512 m x 512 m map draft (top-down, north up) of the historic peninsula of Istanbul. Redraw it '
           'as clean, stylized hand-drawn game map art seen straight from above (orthographic), keeping EVERY street, building footprint, '
           'park and square exactly in the same position and shape (same geometry, same composition, no cropping, no rotation, square '
           'output). Flat pastel colours, crisp thin dark outlines around every roof, terracotta roofs with simple tile rows, cream '
           'streets, round soft tree blobs, tidy illustrated look, flat even lighting, no shadows, no text, no labels.'),
}


class LimitReached(RuntimeError):
    pass


def _feat_ctrl(im):
    from scipy import ndimage
    a = np.asarray(im.convert('L').resize((128, 128), Image.BILINEAR), np.float32)
    e = ndimage.gaussian_filter(np.hypot(ndimage.sobel(a, 0), ndimage.sobel(a, 1)), 1.5)
    e -= e.mean(); return e / (np.linalg.norm(e) + 1e-6)


def placed_at(style, img):
    """Which grid tile an output shows (edge correlation with the 25 control-line crops). Parallel Codex runs once
    copied another run's newest image (5 of 25 G1 tiles in the first pass): every tile is checked."""
    ctrl = Image.open(V2 / 'control.png')
    f = _feat_ctrl(img)
    sc = [float((f * _feat_ctrl(ctrl.crop((i, j, i + TILE, j + TILE)))).sum()) for i, j in GRID]
    return int(np.argmax(sc)), sc


def run(style, k, model):
    i, j = GRID[k]
    src = OUT / f'{style}_in{k}.png'
    Image.open(V2 / DRAFT[style]).convert('RGB').crop((i, j, i + TILE, j + TILE)).save(src)
    dst = OUT / f'{style}_g{k}.png'
    prompt = (f'Use your image generation tool exactly once. {PROMPT[style]}\nAfter generating, copy the resulting image file into '
              f'the current working directory as {dst.name} and print its absolute path. Do nothing else.')
    t0 = time.time()
    p = subprocess.run(['codex', 'exec', '--skip-git-repo-check', '-m', model, '-s', 'workspace-write', '-i', src.name, '-'],
                       input=prompt, text=True, capture_output=True, cwd=OUT, timeout=900)
    dt = time.time() - t0
    tok = re.findall(r'tokens used\s*\n([\d.,]+)', p.stdout + p.stderr)
    if not dst.exists():
        m = re.findall(r'(/\S+generated_images/\S+\.png)', p.stdout + p.stderr)
        if m: shutil.copy(m[-1], dst)
    log = p.stdout + p.stderr
    if not dst.exists() and re.search(r'usage limit|rate.?limit|quota|429', log, re.I): raise LimitReached(f'tile {k}: plan limit\n{log[-800:]}')
    if not dst.exists(): raise RuntimeError(f'tile {k}: no image\n{(p.stdout + p.stderr)[-1500:]}')
    at, _ = placed_at(style, Image.open(dst))
    if at != k:
        dst.rename(OUT / f'{style}_g{k}_wrong{at}.png')
        raise RuntimeError(f'tile {k}: output shows tile {at} (wrong image copied)')
    return dt, (tok[-1] if tok else None)


def main():
    from concurrent.futures import ThreadPoolExecutor
    from scipy import ndimage
    ap = argparse.ArgumentParser()
    ap.add_argument('style', choices=('g1', 'g2'))
    ap.add_argument('--tiles', default='all')
    ap.add_argument('--model', default='gpt-6-sol')
    ap.add_argument('--jobs', type=int, default=1)   # 3 parallel runs mixed up outputs once (see placed_at)
    ap.add_argument('--lock', type=float, default=60)
    a = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    m = dict(np.load(V2 / 'masks.npz'))   # read now (v2_draft.py may rewrite the file meanwhile)
    ks = list(range(25)) if a.tiles == 'all' else BLOCK if a.tiles == 'block' else [int(x) for x in a.tiles.split(',')]
    statf = OUT / f'{a.style}_stats.json'
    stats = json.loads(statf.read_text()) if statf.exists() else {'style': a.style, 'model': a.model, 'tiles': {}}
    todo = [k for k in ks if not (OUT / f'{a.style}_g{k}.png').exists()]
    stop = []

    def job(k):
        if stop: return
        try:
            try:
                dt, tok = run(a.style, k, a.model)
            except LimitReached:
                raise
            except Exception as e:   # the image tool sometimes returns nothing: one retry, then give up on the tile
                print(f'tile {k}: retry ({str(e)[:80]})', flush=True)
                stats.setdefault('retries', 0); stats['retries'] += 1
                dt, tok = run(a.style, k, a.model)
            stats['tiles'][str(k)] = {'s': round(dt, 1), 'tokens': tok}
            print(f'tile {k}: {dt:.0f} s', flush=True)
        except LimitReached as e:
            stop.append(str(e)); print(e, flush=True)
        except Exception as e:
            print(f'tile {k}: failed ({str(e)[:200]})', flush=True)
    with ThreadPoolExecutor(a.jobs) as ex: list(ex.map(job, todo))
    draft = np.asarray(Image.open(V2 / DRAFT[a.style]).convert('RGB'), np.float32)
    N = draft.shape[0]
    acc = np.zeros_like(draft); w = np.zeros((N, N), np.float32); fw = feather()
    for k in ks:
        f = OUT / f'{a.style}_g{k}.png'
        if not f.exists(): continue
        im = Image.open(f).convert('RGB')
        out = np.asarray(im.resize((TILE, TILE), Image.LANCZOS), np.float32)
        i, j = GRID[k]; sl = np.s_[j:j + TILE, i:i + TILE]
        fr, fb = fidelity(out, m['road'][sl], m['bid'][sl], m['water'][sl])
        stats['tiles'].setdefault(str(k), {}).update(size=im.size, road=round(fr, 3), roof=round(fb, 3))
        acc[sl] += out * fw[..., None]; w[sl] += fw
    res = np.where(w[..., None] > 0, acc / np.maximum(w, 1e-6)[..., None], draft)
    water = m['water']
    res[water] = draft[water]
    if a.lock > 0:
        lo = lambda x: np.stack([ndimage.gaussian_filter(x[..., c], a.lock) for c in range(3)], -1)
        res = res - lo(res) + lo(draft)
    res[water] = draft[water]
    res = np.clip(res, 0, 255).astype(np.uint8)
    b0 = GRID[BLOCK[0]]
    Image.fromarray(res[b0[1]:b0[1] + 1792, b0[0]:b0[0] + 1792]).save(OUT / f'{a.style}_block.png')
    if a.tiles == 'all' and not stop: Image.fromarray(res).save(OUT / f'{a.style}_ground.png')
    ts = [t for t in stats['tiles'].values() if t.get('s')]
    stats['per_tile_s'] = round(sum(t['s'] for t in ts) / max(1, len(ts)), 1)
    stats['stopped'] = stop[:1]
    statf.write_text(json.dumps(stats, indent=1))
    print(json.dumps({k: v for k, v in stats.items() if k != 'tiles'}))
    if stop: raise SystemExit(2)


if __name__ == '__main__':
    main()
