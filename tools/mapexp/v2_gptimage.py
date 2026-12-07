"""Map v2 sample: the second image-model candidate, GPT Image through the Codex CLI (ChatGPT plan).

usage: .venv/bin/python tools/mapexp/v2_gptimage.py g2|g1 [--tiles all|block|0,5,…] [--model gpt-6-sol] [--jobs 1]
Same tile grid as v2_generate.py (25 tiles of 1024², stride 768). 'block' = the 2×2 tiles around Sultanahmet
(12, 13, 17, 18) used first for the like-for-like model comparison; 'all' = the whole 2×2 km (the user chose GPT Image
for G1 / G2 after that comparison; Z-Image stays on the page as the local alternative). Input sent: only our own draft render (OSM shapes + Sentinel-2 colour, open data). One `codex exec` call per
tile, the image tool used once; the output (1254²) is resized to 1024² and blended like v2_generate.py.
Stops at the first plan usage-limit error (no retries, no other accounts). Parallel runs (--jobs) are isolated: own
work folder, own Codex thread, the fallback only takes images from that thread's folder written after the run began. OpenAI's consumer Terms of Use forbid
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


def _feat_roof(im):
    """Orange (tile roof) mask at 128², blurred and normalised: the roof layout survives the model's restyling better
    than the edges do (dense invented detail moved the edge-only match to a wrong tile in 7 of 25 sample tiles)."""
    a = np.asarray(im.convert('RGB').resize((128, 128), Image.BILINEAR), np.float32) / 255
    m = ((a[..., 0] - a[..., 2]) > 0.16) & (a[..., 0] > a[..., 1])
    f = ndimage_gaussian(m.astype(np.float32), 1.0); f -= f.mean(); return f / (np.linalg.norm(f) + 1e-6)


def ndimage_gaussian(x, s):
    from scipy import ndimage
    return ndimage.gaussian_filter(x, s)


def match_score(img, draft_crop, ctrl_crop):
    """Roof-mask correlation with the draft + edge correlation with the control lines (each in −1…1)."""
    return float((_feat_roof(img) * _feat_roof(draft_crop)).sum() + (_feat_ctrl(img) * _feat_ctrl(ctrl_crop)).sum())


def placed_at(style, img, k):
    """Which of tile k and its grid neighbours the output shows, and the margin to the runner-up. The old edge-only
    test over all 25 tiles rejected correct outputs; parallel runs no longer share files, so a wrong copy is not
    possible any more, but a badly re-drawn output still fails here."""
    ctrl, draft = Image.open(V2 / 'control.png'), Image.open(V2 / DRAFT[style]).convert('RGB')
    nb = [q for q in range(25) if abs(q % 5 - k % 5) <= 1 and abs(q // 5 - k // 5) <= 1]
    sc = {q: match_score(img, draft.crop((GRID[q][0], GRID[q][1], GRID[q][0] + TILE, GRID[q][1] + TILE)),
                         ctrl.crop((GRID[q][0], GRID[q][1], GRID[q][0] + TILE, GRID[q][1] + TILE))) for q in nb}
    best = sorted(sc, key=lambda q: -sc[q])
    return best[0], (sc[best[0]] - sc[best[1]]) if len(best) > 1 else 1.0


def _codex_events(out):
    """codex exec --json: one JSON event per line. Returns (thread_id, usage dict or None)."""
    tid, usage = None, None
    for line in out.splitlines():
        try: e = json.loads(line)
        except ValueError: continue
        if not isinstance(e, dict): continue
        tid = tid or e.get('thread_id') or (e.get('thread') or {}).get('id')
        if e.get('type') == 'turn.completed' and isinstance(e.get('usage'), dict): usage = e['usage']
    return tid, usage


def own_images(log, tid, t0):
    """Images this run made: under ~/.codex/generated_images/<its own thread id>/ and written after it started.
    Never another run's newest file (the old m[-1] fallback copied other parallel runs' outputs)."""
    if not tid: return []
    d = Path.home() / '.codex' / 'generated_images' / tid
    named = {Path(x) for x in re.findall(r'(/[^\s"\']+generated_images/[^\s"\']+\.png)', log)}
    files = [f for f in (d.glob('*.png') if d.is_dir() else []) if f.stat().st_mtime >= t0 - 1]
    files += [f for f in named if f.parent == d and f.exists() and f.stat().st_mtime >= t0 - 1]
    return sorted(set(files), key=lambda f: f.stat().st_mtime)


QUALITY = ('Render at the highest quality and the largest square size the image tool offers; maximum detail, sharp, '
           'no upscaling artefacts.')


def run(style, k, model, effort='high', quality=True):
    """One tile in its own work folder (.cache/v2/gpt/work/<style>_<k>_<t0>/): parallel runs share nothing on disk."""
    i, j = GRID[k]
    t0 = time.time()
    work = OUT / 'work' / f'{style}_{k}_{int(t0 * 1000)}'
    work.mkdir(parents=True)
    src = work / f'{style}_in{k}.png'
    Image.open(V2 / DRAFT[style]).convert('RGB').crop((i, j, i + TILE, j + TILE)).save(src)
    dst = OUT / f'{style}_g{k}.png'
    local = work / dst.name
    prompt = (f'Use your image generation tool exactly once. {PROMPT[style]} {QUALITY if quality else ""}\nAfter generating, copy '
              f'the resulting image file into the current working directory as {local.name} and print its absolute path. Do '
              f'nothing else.')
    cmd = ['codex', 'exec', '--json', '--skip-git-repo-check', '-m', model, '-s', 'workspace-write', '-C', str(work),
           '-c', f'model_reasoning_effort="{effort}"', '-i', src.name, '-']
    p = subprocess.run(cmd, input=prompt, text=True, capture_output=True, cwd=work, timeout=900)
    dt = time.time() - t0
    log = p.stdout + p.stderr
    tid, usage = _codex_events(p.stdout)
    if not local.exists():
        own = own_images(log, tid, t0)
        if own: shutil.copy(own[-1], local)
    if not local.exists() and re.search(r'usage limit|rate.?limit|quota|\b429\b', log, re.I): raise LimitReached(f'tile {k}: plan limit\n{log[-800:]}')
    if not local.exists(): raise RuntimeError(f'tile {k}: no image (thread {tid})\n{log[-1500:]}')
    im = Image.open(local)
    at, margin = placed_at(style, im, k)
    if at != k or margin < 0.3:
        local.rename(work / f'wrong{at}.png')
        raise RuntimeError(f'tile {k}: output matches tile {at} (margin {margin:.2f}): geometry not kept')
    shutil.move(str(local), dst)
    tok = usage and (usage.get('total_tokens') or sum(v for v in usage.values() if isinstance(v, int)))
    return dt, tok, im.size, tid


def main():
    from concurrent.futures import ThreadPoolExecutor
    from scipy import ndimage
    ap = argparse.ArgumentParser()
    ap.add_argument('style', choices=('g1', 'g2'))
    ap.add_argument('--tiles', default='all')
    ap.add_argument('--model', default='gpt-6-sol')
    ap.add_argument('--jobs', type=int, default=1)   # safe since every run has its own folder + thread-scoped fallback
    ap.add_argument('--effort', default='high')
    ap.add_argument('--no-quality', action='store_true')
    ap.add_argument('--force', action='store_true')   # regenerate tiles that already exist (a failed one keeps the old file)
    ap.add_argument('--out', default=None)   # e.g. .cache/v2/gpt_q: a trial that leaves .cache/v2/gpt alone
    ap.add_argument('--lock', type=float, default=60)
    a = ap.parse_args()
    global OUT
    if a.out: OUT = (ROOT / a.out).resolve()
    OUT.mkdir(parents=True, exist_ok=True)
    m = dict(np.load(V2 / 'masks.npz'))   # read now (v2_draft.py may rewrite the file meanwhile)
    ks = list(range(25)) if a.tiles == 'all' else BLOCK if a.tiles == 'block' else [int(x) for x in a.tiles.split(',')]
    statf = OUT / f'{a.style}_stats.json'
    stats = json.loads(statf.read_text()) if statf.exists() else {'style': a.style, 'model': a.model, 'tiles': {}}
    todo = [k for k in ks if a.force or not (OUT / f'{a.style}_g{k}.png').exists()]
    stats.setdefault('runs', []).append({'start': time.time(), 'jobs': a.jobs, 'effort': a.effort, 'quality': not a.no_quality, 'tiles': todo})
    stats.setdefault('errors', 0)
    stop = []

    def job(k):
        if stop: return
        try:
            try:
                dt, tok, size, tid = run(a.style, k, a.model, a.effort, not a.no_quality)
            except LimitReached:
                raise
            except Exception as e:   # the image tool sometimes returns nothing: one retry, then give up on the tile
                print(f'tile {k}: retry ({str(e)[:80]})', flush=True)
                stats.setdefault('retries', 0); stats['retries'] += 1
                dt, tok, size, tid = run(a.style, k, a.model, a.effort, not a.no_quality)
            stats['tiles'][str(k)] = {'s': round(dt, 1), 'tokens': tok, 'out': list(size), 'thread': tid, 'effort': a.effort}
            print(f'tile {k}: {dt:.0f} s, {size[0]}x{size[1]}', flush=True)
        except LimitReached as e:
            stop.append(str(e)); print(e, flush=True)
        except Exception as e:
            stats['errors'] += 1
            print(f'tile {k}: failed ({str(e)[:200]})', flush=True)
    t_run = time.time()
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
    stats['runs'][-1].update(wall_s=round(time.time() - t_run, 1), errors=stats['errors'], retries=stats.get('retries', 0))
    statf.write_text(json.dumps(stats, indent=1))
    print(json.dumps({k: v for k, v in stats.items() if k != 'tiles'}))
    if stop: raise SystemExit(2)


if __name__ == '__main__':
    main()
