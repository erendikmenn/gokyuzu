"""Map v2 sample: the second image-model candidate, GPT Image through the Codex CLI (ChatGPT plan), on 4 tiles only.

usage: .venv/bin/python tools/mapexp/v2_gptimage.py g2|g1 [--tiles 0,1,2,3] [--model gpt-6-sol]
The same 4 tiles (2×2 block of 1024² tiles around Sultanahmet, stride 768) as the Z-Image run, for a like-for-like
comparison. Input sent: only our own draft render (OSM shapes + Sentinel-2 colour, open data). One `codex exec` call per
tile, the image tool used once; the output (1254²) is resized to 1024² and blended like v2_generate.py.
Deliberately small: OpenAI's consumer Terms of Use forbid extracting Output "automatically or programmatically", so
a city-scale run would have to use the paid Image API under the business terms (see the comparison page).
Output: .cache/v2/gpt/<style>_t<k>.png, <style>_block.png (1792² block), <style>_stats.json.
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
BLOCK = [(1536, 1536), (2304, 1536), (1536, 2304), (2304, 2304)]   # (x, y) px of the 4 tiles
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


def run(style, k, model):
    i, j = BLOCK[k]
    src = OUT / f'{style}_in{k}.png'
    Image.open(V2 / DRAFT[style]).convert('RGB').crop((i, j, i + TILE, j + TILE)).save(src)
    dst = OUT / f'{style}_t{k}.png'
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
    if not dst.exists(): raise RuntimeError(f'tile {k}: no image\n{(p.stdout + p.stderr)[-1500:]}')
    return dt, (tok[-1] if tok else None)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('style', choices=('g1', 'g2'))
    ap.add_argument('--tiles', default='0,1,2,3')
    ap.add_argument('--model', default='gpt-6-sol')
    a = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    m = np.load(V2 / 'masks.npz')
    stats = {'style': a.style, 'model': a.model, 'tiles': []}
    x0, y0 = BLOCK[0]; S = BLOCK[3][0] + TILE - x0
    acc = np.zeros((S, S, 3), np.float32); w = np.zeros((S, S), np.float32); fw = feather()
    for k in map(int, a.tiles.split(',')):
        dst = OUT / f'{a.style}_t{k}.png'
        dt, tok = (None, None) if dst.exists() else run(a.style, k, a.model)
        im = Image.open(dst).convert('RGB')
        size = im.size
        out = np.asarray(im.resize((TILE, TILE), Image.LANCZOS), np.float32)
        i, j = BLOCK[k]; sl = np.s_[j:j + TILE, i:i + TILE]
        fr, fb = fidelity(out, m['road'][sl], m['bid'][sl], m['water'][sl])
        stats['tiles'].append({'k': k, 's': dt and round(dt, 1), 'tokens': tok, 'size': size, 'road': round(fr, 3), 'roof': round(fb, 3)})
        print(stats['tiles'][-1], flush=True)
        acc[j - y0:j - y0 + TILE, i - x0:i - x0 + TILE] += out * fw[..., None]; w[j - y0:j - y0 + TILE, i - x0:i - x0 + TILE] += fw
    blk = acc / np.maximum(w, 1e-6)[..., None]
    Image.fromarray(np.clip(blk, 0, 255).astype(np.uint8)).save(OUT / f'{a.style}_block.png')
    (OUT / f'{a.style}_stats.json').write_text(json.dumps(stats, indent=1))


if __name__ == '__main__':
    main()
