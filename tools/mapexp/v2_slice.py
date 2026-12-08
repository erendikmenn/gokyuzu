"""Map v2 vertical slice (plan step 3): the 2×2 km Sultanahmet ground cut into the terrain quadtree's own L8 imagery tiles
(512 m, 1024 px = 0.5 m/px; 512 px = 1 m/px for phones), loaded by the engine through the normal imagery path
(terrain.js, ?mapexp=g0s|g2s&slicefmt=webp|etc1s|uastc) instead of the one-texture overlay of ?mapexp=g0|g2.

Per style (g0 = AI-free draft, g2 = GPT Image photo ground) and tile:
  assets/ist/_exp/v2/l8/<style>/<i>_<j>.webp | .etc1s.ktx2 | .uastc.ktx2   (1024 px)
  assets/ist/_exp/v2/l8/<style>/<i>_<j>.512.webp | .512.etc1s.ktx2          (512 px, phones)
  RGBA (alpha = land, the imagery tiles' convention) only when the tile has water, else RGB (Fable P11).
  KTX2 with the project's encoder settings (tools/assets/lib/ktx2.mjs): ETC1S BasisLZ q255 effort 3; UASTC level 2 + zstd 19.
  assets/ist/_exp/v2/l8/<style>/roof.bin: one RGB per v2 building (buildings.json ranges order), the mean colour of the
  ground under its footprint: the slice's buildings take the roof colour from it instead of sampling a 4096² ground
  texture (Fable P6: in the tiled engine a building must not need a second copy of the ground).
Writes assets/ist/_exp/v2/l8/slice.json (tiles, sizes) and prints bytes + PSNR (KTX2 decoded back with `ktx extract`).

usage: .venv/bin/python tools/mapexp/v2_slice.py [g0 g2]
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

from regions import ROOT

Image.MAX_IMAGE_PIXELS = None
V2 = ROOT / '.cache/v2'
OUT = ROOT / 'assets/ist/_exp/v2/l8'
KTX = ROOT / 'tools/assets/.bin/ktx-4.4.2-darwin-arm64/bin/ktx'
SRC = {'g0': V2 / 'draft_photo.png', 'g2': V2 / 'gpt/g2_ground.png'}
RECT_X0, RECT_Z0, RES = -900.0, 900.0, 0.5          # regions.py 'v2'
ROOT_MIN = (-63488.0, -73728.0)
TILE = 512.0
# L8 tiles fully inside the v2 rect (x -900..1148, z 900..2948)
XS = [-512.0, 0.0, 512.0]
ZS = [1024.0, 1536.0, 2048.0]


def ktx(src_png, dst, mode, alpha):
    fmt = ('R8G8B8A8' if alpha else 'R8G8B8') + '_SRGB'
    args = [str(KTX), 'create', '--format', fmt, '--assign-tf', 'srgb', '--assign-primaries', 'bt709', '--generate-mipmap',
            '--mipmap-filter', 'lanczos4', '--mipmap-wrap', 'clamp']
    args += ['--encode', 'uastc', '--uastc-quality', '2', '--zstd', '19'] if mode == 'uastc' else ['--encode', 'basis-lz', '--qlevel', '255', '--clevel', '3']
    subprocess.run(args + [str(src_png), str(dst)], check=True, capture_output=True)


def psnr_ktx(dst, ref):
    with tempfile.TemporaryDirectory() as td:
        out = Path(td) / 'x.png'
        r = subprocess.run([str(KTX), 'extract', '--level', '0', '--transcode', 'rgba8', str(dst), str(out)], capture_output=True)
        if r.returncode != 0:
            return None
        a = np.asarray(Image.open(out).convert('RGB'), np.float64)
    b = np.asarray(ref.convert('RGB'), np.float64)
    mse = ((a - b) ** 2).mean()
    return round(10 * np.log10(255 ** 2 / mse), 2) if mse > 0 else 99.0


def psnr_img(path, ref):
    a = np.asarray(Image.open(path).convert('RGB'), np.float64)
    b = np.asarray(ref.convert('RGB'), np.float64)
    return round(10 * np.log10(255 ** 2 / ((a - b) ** 2).mean()), 2)


def main():
    styles = sys.argv[1:] or ['g0', 'g2']
    water = np.load(V2 / 'masks.npz')['water']
    meta = json.loads((ROOT / 'assets/ist/_exp/v2/buildings.json').read_text())
    report = {'tile': TILE, 'px': 1024, 'tiles': [], 'styles': {}}
    for st in styles:
        img = Image.open(SRC[st]).convert('RGB')
        d = OUT / st
        d.mkdir(parents=True, exist_ok=True)
        sizes = {k: 0 for k in ['webp', 'etc1s', 'uastc', 'webp512', 'etc1s512']}
        ps = {k: [] for k in ['webp', 'etc1s', 'uastc']}
        tiles = []
        for z0 in ZS:
            for x0 in XS:
                i, j = int((x0 - ROOT_MIN[0]) / TILE), int((z0 - ROOT_MIN[1]) / TILE)
                c0, r0 = int((x0 - RECT_X0) / RES), int((z0 - RECT_Z0) / RES)
                crop = img.crop((c0, r0, c0 + 1024, r0 + 1024))
                w = water[r0:r0 + 1024, c0:c0 + 1024]
                alpha = bool(w.any())
                t = crop.convert('RGBA') if alpha else crop
                if alpha:
                    t.putalpha(Image.fromarray(np.where(w, 0, 255).astype(np.uint8)))
                base = d / f'{i}_{j}'
                t.save(f'{base}.webp', quality=85, method=6)
                small = t.resize((512, 512), Image.LANCZOS)
                small.save(f'{base}.512.webp', quality=85, method=6)
                with tempfile.TemporaryDirectory() as td:
                    p1, p2 = Path(td) / 'a.png', Path(td) / 'b.png'
                    t.save(p1)
                    small.save(p2)
                    ktx(p1, Path(f'{base}.etc1s.ktx2'), 'etc1s', alpha)
                    ktx(p1, Path(f'{base}.uastc.ktx2'), 'uastc', alpha)
                    ktx(p2, Path(f'{base}.512.etc1s.ktx2'), 'etc1s', alpha)
                for k, f in [('webp', '.webp'), ('etc1s', '.etc1s.ktx2'), ('uastc', '.uastc.ktx2'), ('webp512', '.512.webp'), ('etc1s512', '.512.etc1s.ktx2')]:
                    sizes[k] += Path(f'{base}{f}').stat().st_size
                ps['webp'].append(psnr_img(f'{base}.webp', crop))
                for m in ['etc1s', 'uastc']:
                    v = psnr_ktx(Path(f'{base}.{m}.ktx2'), crop)
                    if v is not None:
                        ps[m].append(v)
                tiles.append([i, j, x0, z0, alpha])
        # roof colour per building: mean of the ground under the footprint (sRGB bytes)
        im = np.asarray(img)
        roof = np.zeros((len(meta['ranges']), 3), np.uint8)
        for k, (cx, cz, v0, v1, pts) in enumerate(meta['ranges']):
            poly = [((pts[q] - RECT_X0) / RES, (pts[q + 1] - RECT_Z0) / RES) for q in range(0, len(pts) - 1, 2)]
            xs, zs = [p[0] for p in poly], [p[1] for p in poly]
            a0, b0 = max(int(min(xs)) - 1, 0), max(int(min(zs)) - 1, 0)
            a1, b1 = min(int(max(xs)) + 2, im.shape[1]), min(int(max(zs)) + 2, im.shape[0])
            if a1 <= a0 or b1 <= b0:
                continue
            m = Image.new('L', (a1 - a0, b1 - b0), 0)
            if len(poly) >= 3:
                ImageDraw.Draw(m).polygon([(x - a0, z - b0) for x, z in poly], fill=1)
            mm = np.asarray(m, bool)
            sub = im[b0:b1, a0:a1]
            roof[k] = (sub[mm] if mm.any() else sub.reshape(-1, 3)).mean(0).round().astype(np.uint8)
        (d / 'roof.bin').write_bytes(roof.tobytes())
        report['tiles'] = tiles
        report['styles'][st] = {'bytes': sizes, 'psnr': {k: round(float(np.mean(v)), 2) for k, v in ps.items() if v}, 'roofBytes': roof.nbytes}
        n = len(tiles)
        print(st, {k: f'{v / n / 1024:.0f} KB/tile' for k, v in sizes.items()}, 'PSNR', report['styles'][st]['psnr'])
    (OUT / 'slice.json').write_text(json.dumps(report, indent=1))
    print('wrote', OUT / 'slice.json')


if __name__ == '__main__':
    main()
