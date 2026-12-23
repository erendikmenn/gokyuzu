#!/usr/bin/env python3
"""KTX2 (Basis Universal) copies of the game's standalone textures, for local evaluation only (docs/perf/ktx2-inventory.md).

The GLB-embedded textures are already KTX2 (tools/assets/textures.mjs). This script covers the textures the game loads
as plain images: the city facade atlas (three 4096² WebP sliced into 512² array layers at runtime), the airport ground
set (JPEG), the terrain's shared data maps and, as an opt-in sample, terrain imagery tiles. It writes ONLY into
.cache/ktx2/ (git-ignored), mirroring the asset paths, plus .cache/ktx2/assets/ktx2-manifest.json; the dev server
(tools/serve.mjs) serves that folder as an overlay of /assets/, and the game loads a file only when the manifest lists
it and the page has ?tex=ktx2 (src/core/ktx2-textures.js). Nothing here is published or uploaded.

Encoder: a locally installed KTX-Software `ktx` (v4.x, `ktx create`), found as $KTX_BIN, `ktx` on PATH or the copy
tools/assets/setup.mjs installs under tools/assets/.bin/. This script never downloads one: without it, it stops.
Settings follow tools/assets/lib/policy.mjs (box-filtered mips like the GPU's generateMipmap, ETC1S quality 255 /
effort 3, UASTC level 2 + zstd); every result is transcoded back (`ktx extract --transcode rgba8`) and measured
against its source (PSNR, mean / worst-tile SSIM of luma, normal angle error), written to the manifest.

    python3 tools/textures/encode_ktx2.py [--groups atlas,ground,terrain] [--imagery N] [--src DIR] [--force] [--dry]

  --groups   atlas    city facade atlases (desktop 512², tablet 256², phone 128² cells; sf + ist)
             ground   airport pavement textures (2048² originals and the 1024² pack)
             terrain  water_depth / detail / waves (encoded for the inventory; not loaded by the game yet)
  --imagery N  also encode N terrain imagery tiles (a download / quality sample; never the whole set)
  --src DIR  asset root holding sf/, ist/ (default: ./assets if present, else .cache/assets/assets)
"""
import argparse
import glob
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import numpy as np
from PIL import Image

REPO = Path(__file__).resolve().parents[2]
OUT = REPO / '.cache' / 'ktx2'
MANIFEST = OUT / 'assets' / 'ktx2-manifest.json'
VERSION = 1   # bump when an encode setting changes (every cached file is re-encoded)

ETC1S = ['--encode', 'basis-lz', '--qlevel', '255', '--clevel', '3']
def UASTC(rdo=0.0):
    a = ['--encode', 'uastc', '--uastc-quality', '2', '--zstd', '19']
    return a + (['--uastc-rdo', '--uastc-rdo-l', str(rdo)] if rdo > 0 else [])

# Per texture: codec, colour space, and whether the game samples it with flipY (an <img> / createImageBitmap
# 'flipY' upload). KTX2 uploads ignore flipY, so those are stored flipped here (rows bottom-up), which gives the same
# texel at the same UV. `kind`: color (sRGB), data (linear), normal (linear, angle error reported).
GROUND = {
    # runway / taxiway / apron pavement at 4–8 mm per texel: ETC1S smears the grain into repeating blocks (design
    # review), so UASTC with mild RDO (smaller zstd output) for these
    'asphalt_rwy.jpg': ('uastc', 'color', 1.0), 'asphalt_twy.jpg': ('uastc', 'color', 1.0),
    'concrete.jpg': ('uastc', 'color', 1.0), 'concrete_rwy.jpg': ('uastc', 'color', 1.0),
    'shoulder.jpg': ('etc1s', 'color', 0), 'macro.jpg': ('uastc', 'data', 1.0), 'rubber.jpg': ('uastc', 'data', 1.0),
    'paintwear.jpg': ('uastc', 'data', 1.0), 'detail_n.jpg': ('uastc', 'normal', 0),
}
ATLAS = {'albedo': ('etc1s', 'color', 0), 'mat': ('uastc', 'data', 0), 'nrm': ('uastc', 'data', 1.0)}
TERRAIN = {   # name: (codec, kind, rdo, flipped at upload)
    'water_depth.png': ('uastc', 'data', 0, False), 'detail.png': ('uastc', 'data', 0, True),
    'waves.png': ('uastc', 'data', 0, True), 'waves_lo.png': ('uastc', 'data', 0, True),
}
ETC1S_FLOOR = {'psnr': 30.0}   # tools/assets/lib/policy.mjs ETC1S_GATE.world.color: below it the texture goes UASTC


def find_ktx():
    cands = [os.environ.get('KTX_BIN'), shutil.which('ktx')] + sorted(glob.glob(str(REPO / 'tools/assets/.bin/ktx-*/bin/ktx')))
    for c in cands:
        if c and os.access(c, os.X_OK):
            try:
                v = subprocess.run([c, '--version'], capture_output=True, text=True, timeout=20).stdout.strip()
            except (OSError, subprocess.SubprocessError):
                continue
            if 'v4.' in v:
                return c, v
    return None, None


def sha1_file(p):
    h = hashlib.sha1()
    with open(p, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''):
            h.update(b)
    return h.hexdigest()


# ------------------------------------------------------------------------------------------------- quality

def luma(a):
    return a[..., 0] * 0.299 + a[..., 1] * 0.587 + a[..., 2] * 0.114


def ssim_map(x, y):
    """Mean SSIM of 8×8 windows (step 4) per window, like tools/assets/lib/ktx2.mjs compare()."""
    from numpy.lib.stride_tricks import sliding_window_view as win
    C1, C2 = (0.01 * 255) ** 2, (0.03 * 255) ** 2
    wx, wy = win(x, (8, 8))[::4, ::4], win(y, (8, 8))[::4, ::4]
    mx, my = wx.mean((-1, -2)), wy.mean((-1, -2))
    vx, vy = wx.var((-1, -2), ddof=1), wy.var((-1, -2), ddof=1)
    cov = ((wx - mx[..., None, None]) * (wy - my[..., None, None])).sum((-1, -2)) / 63
    return ((2 * mx * my + C1) * (2 * cov + C2)) / ((mx * mx + my * my + C1) * (vx + vy + C2))


def compare(a, b, normal=False):
    a, b = a[..., :3].astype(np.float64), b[..., :3].astype(np.float64)
    mse = ((a - b) ** 2).mean()
    s = ssim_map(luma(a), luma(b))
    th, tw = max(1, s.shape[0] // 16), max(1, s.shape[1] // 16)   # 64×64 px tiles (windows step 4)
    tiles = [s[y:y + th, x:x + tw].mean() for y in range(0, s.shape[0], th) for x in range(0, s.shape[1], tw)]
    r = {'psnr': round(10 * np.log10(255 * 255 / mse), 2) if mse > 0 else 99.0, 'ssim': round(float(s.mean()), 5),
         'tileMin': round(float(min(tiles)), 4)}
    if normal:
        na, nb = a / 127.5 - 1, b / 127.5 - 1
        na /= np.linalg.norm(na, axis=-1, keepdims=True) + 1e-9
        nb /= np.linalg.norm(nb, axis=-1, keepdims=True) + 1e-9
        ang = np.degrees(np.arccos(np.clip((na * nb).sum(-1), -1, 1)))
        r.update(angMean=round(float(ang.mean()), 3), angP99=round(float(np.percentile(ang, 99)), 3))
    return r


# ------------------------------------------------------------------------------------------------- encode

def run(cmd):
    p = subprocess.run(cmd, capture_output=True, text=True)
    if p.returncode != 0:
        raise RuntimeError(f'{Path(cmd[0]).name} {cmd[1]} failed: {p.stderr.strip() or p.stdout.strip()}')


def encode(ktx, layers, out, codec, kind, rdo, wrap):
    """layers: list of HxWx3 uint8 arrays (one per array layer; one = a plain 2D texture). Returns (bytes, quality)."""
    tmp = Path(tempfile.mkdtemp(prefix='gk-ktx2-'))
    try:
        pngs = []
        for i, px in enumerate(layers):
            p = tmp / f'in_{i:03d}.png'
            Image.fromarray(px, 'RGB').save(p, compress_level=1)
            pngs.append(str(p))
        srgb = kind == 'color'
        args = [ktx, 'create', '--format', 'R8G8B8_SRGB' if srgb else 'R8G8B8_UNORM', '--assign-tf', 'srgb' if srgb else 'linear',
                '--assign-primaries', 'bt709', '--generate-mipmap', '--mipmap-filter', 'box', '--mipmap-wrap', 'wrap' if wrap else 'clamp']
        if len(layers) > 1:
            args += ['--layers', str(len(layers))]
        args += ETC1S if codec == 'etc1s' else UASTC(rdo)
        tmp_out = tmp / 'out.ktx2'
        run(args + pngs + [str(tmp_out)])
        dec = tmp / 'dec'
        dec.mkdir()
        run([ktx, 'extract', '--transcode', 'rgba8', '--level', '0'] + (['--layer', 'all'] if len(layers) > 1 else [])
            + [str(tmp_out), str(dec / 'l0.png' if len(layers) == 1 else dec)])
        files = sorted(dec.glob('*.png'), key=lambda f: int(f.stem.rsplit('layer', 1)[-1]) if 'layer' in f.stem else 0)
        qs = [compare(px, np.asarray(Image.open(f).convert('RGB')), normal=kind == 'normal') for px, f in zip(layers, files)]
        q = {k: (min(x[k] for x in qs) if k in ('psnr', 'ssim', 'tileMin') else max(x[k] for x in qs)) for k in qs[0]}
        out.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(str(tmp_out), out)
        return out.stat().st_size, q
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def gpu_bytes(w, h, layers, bpt):
    """Texture bytes with a full mip chain at `bpt` bytes per texel (4×4 blocks: ≥ 1 block per level)."""
    total, lw, lh = 0, w, h
    while True:
        total += max(4, lw) * max(4, lh) * bpt * layers if bpt < 4 else lw * lh * bpt * layers
        if lw == 1 and lh == 1:
            break
        lw, lh = max(1, lw // 2), max(1, lh // 2)
    return int(total)


# ------------------------------------------------------------------------------------------------- jobs

def atlas_jobs(src):
    for d in ['sf/city/atlas', 'ist/city/atlas', 'sf/city/packs/atlas_256', 'sf/city/packs/atlas_128',
              'ist/city/packs/atlas_256', 'ist/city/packs/atlas_128']:
        meta_p = src / d / 'atlas.json'
        if not meta_p.exists():
            continue
        meta = json.loads(meta_p.read_text())
        for key, (codec, kind, rdo) in ATLAS.items():
            name = meta['images'][key]
            yield {'src': f'{d}/{name}', 'group': 'atlas', 'codec': codec, 'kind': kind, 'rdo': rdo, 'flip': False,
                   'wrap': True, 'atlas': {'grid': meta['grid'], 'cell': meta['cell'], 'size': meta['size'], 'layers': len(meta['layers'])}}


def ground_jobs(src):
    for d in ['sf/airports/tex', 'ist/airports/tex', 'sf/packs/airport-ground-1024', 'ist/packs/airport-ground-1024']:
        for name, (codec, kind, rdo) in GROUND.items():
            if (src / d / name).exists():
                yield {'src': f'{d}/{name}', 'group': 'ground', 'codec': codec, 'kind': kind, 'rdo': rdo, 'flip': True, 'wrap': True}


def terrain_jobs(src):
    for d in ['sf/terrain', 'ist/terrain']:
        for name, (codec, kind, rdo, flip) in TERRAIN.items():
            if (src / d / name).exists():
                yield {'src': f'{d}/{name}', 'group': 'terrain', 'codec': codec, 'kind': kind, 'rdo': rdo, 'flip': flip,
                       'wrap': name != 'water_depth.png'}


def imagery_jobs(src, n):
    files = sorted(glob.glob(str(src / 'sf/terrain/img/*/*.webp')))
    step = max(1, len(files) // max(1, n))   # spread over every level, not the first N names
    for f in files[::step][:n]:
        yield {'src': str(Path(f).relative_to(src)), 'group': 'imagery', 'codec': 'etc1s', 'kind': 'color', 'rdo': 0,
               'flip': False, 'wrap': False}


def load_layers(src, job):
    im = np.asarray(Image.open(src / job['src']).convert('RGB'))
    if job['flip']:
        im = im[::-1]
    a = job.get('atlas')
    if not a:
        return [np.ascontiguousarray(im)]
    g, c = a['grid'], a['cell']
    if im.shape[0] != a['size']:   # same rule as city_material.js loadPixels (drawn at meta.size)
        im = np.asarray(Image.fromarray(im).resize((a['size'], a['size']), Image.BILINEAR))
    return [np.ascontiguousarray(im[(l // g) * c:(l // g + 1) * c, (l % g) * c:(l % g + 1) * c]) for l in range(a['layers'])]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--groups', default='atlas,ground')
    ap.add_argument('--imagery', type=int, default=0)
    ap.add_argument('--src')
    ap.add_argument('--force', action='store_true')
    ap.add_argument('--dry', action='store_true')
    a = ap.parse_args()
    src = Path(a.src).resolve() if a.src else (REPO / 'assets' if (REPO / 'assets/sf').is_dir() else REPO / '.cache/assets/assets')
    if not (src / 'sf').is_dir():
        sys.exit(f'no assets under {src} (run the dev server with --assets-from once, or pass --src)')
    ktx, ver = find_ktx()
    if not ktx:
        sys.exit('no KTX-Software `ktx` (v4.x) found ($KTX_BIN, PATH, tools/assets/.bin/). This script does not download '
                 'one: install KTX-Software yourself (or run tools/assets/setup.mjs, which fetches the pinned release) and retry.')
    groups = set(a.groups.split(',')) if a.groups else set()
    jobs = []
    if 'atlas' in groups: jobs += list(atlas_jobs(src))
    if 'ground' in groups: jobs += list(ground_jobs(src))
    if 'terrain' in groups: jobs += list(terrain_jobs(src))
    if a.imagery: jobs += list(imagery_jobs(src, a.imagery))
    man = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {}
    files = man.get('files', {})
    print(f'{ver}; {len(jobs)} textures from {src} → {OUT}')
    for job in jobs:
        rel_out = 'assets/' + str(Path(job['src']).with_suffix('.ktx2'))
        out = OUT / rel_out
        key = 'assets/' + job['src']
        sp = src / job['src']
        settings = {k: job[k] for k in ('codec', 'kind', 'rdo', 'flip', 'wrap')} | {'v': VERSION}
        h = sha1_file(sp)
        old = files.get(key)
        if not a.force and old and old.get('sha1') == h and old.get('settings') == settings and out.exists():
            continue
        if a.dry:
            print('would encode', key, settings)
            continue
        t0 = time.time()
        layers = load_layers(src, job)
        codec = job['codec']
        size, q = encode(ktx, layers, out, codec, job['kind'], job['rdo'], job['wrap'])
        if codec == 'etc1s' and q['psnr'] < ETC1S_FLOOR['psnr']:   # gate failed: UASTC instead
            codec = 'uastc'
            size, q = encode(ktx, layers, out, codec, job['kind'], 1.0, job['wrap'])
        hgt, wid = layers[0].shape[:2]
        n = len(layers)
        rec = {'ktx2': rel_out, 'sha1': h, 'settings': settings, 'codec': codec, 'srgb': job['kind'] == 'color',
               'flipped': job['flip'], 'width': wid, 'height': hgt, 'layers': n, 'bytes': size, 'srcBytes': sp.stat().st_size,
               'quality': q,
               # GPU bytes incl. mips: the source as uploaded today (RGBA8) and the transcode targets KTX2Loader picks:
               # ETC1S → ETC2/BC1 (0.5 B/texel) or BC7 (1, where BPTC wins the ranking); UASTC → ASTC 4×4 / BC7 (1)
               'gpu': {'rgba8': gpu_bytes(wid, hgt, n, 4), 'half': gpu_bytes(wid, hgt, n, 0.5), 'one': gpu_bytes(wid, hgt, n, 1)}}
        files[key] = rec
        print(f"{key}: {codec} {wid}x{hgt}x{n} {rec['srcBytes'] / 1024:.0f} → {size / 1024:.0f} KB, "
              f"psnr {q['psnr']} ssim {q['ssim']} tileMin {q['tileMin']}"
              + (f" ang {q['angMean']}/{q['angP99']}°" if 'angMean' in q else '') + f' ({time.time() - t0:.1f} s)')
        MANIFEST.parent.mkdir(parents=True, exist_ok=True)
        MANIFEST.write_text(json.dumps({'version': VERSION, 'encoder': ver, 'files': files}, indent=1))
    if not a.dry:
        MANIFEST.parent.mkdir(parents=True, exist_ok=True)
        MANIFEST.write_text(json.dumps({'version': VERSION, 'encoder': ver, 'files': files}, indent=1))
        print('manifest', MANIFEST.relative_to(REPO), len(files), 'files')


if __name__ == '__main__':
    main()
