"""Map v2 sample: pack the ground images for the engine (assets/ist/_exp/v2/, git-ignored).

usage: .venv/bin/python tools/mapexp/v2_pack.py [g0 g1 g2 g1z g2z]
  g0 = .cache/v2/draft_photo.png (rule-based draft, no AI), g1/g2 = .cache/v2/gpt/<style>_ground.png (v2_gptimage.py),
  g1z/g2z = .cache/v2/<style>_ground.png (v2_generate.py, Z-Image)
Writes <style>_ground.webp (4096², 0.5 m/px) and <style>_ground_small.webp (2048², 1 m/px, phones / tablets) and
prints the bytes. Transport is WebP here; the GPU holds RGBA8 + mips (85 MB / 21 MB) — the city-scale estimate in
the comparison page uses KTX2 (UASTC/ETC1S → ASTC/BC7) sizes instead.
"""
import json
import sys

from PIL import Image

from regions import ROOT

V2 = ROOT / '.cache/v2'
OUT = ROOT / 'assets/ist/_exp/v2'
SRC = {'g0': 'draft_photo.png', 'g1': 'gpt/g1_ground.png', 'g2': 'gpt/g2_ground.png', 'g1z': 'g1_ground.png', 'g2z': 'g2_ground.png'}


def main(styles):
    OUT.mkdir(parents=True, exist_ok=True)
    res = {}
    for s in styles:
        src = V2 / SRC[s]
        if not src.exists(): print(f'{s}: {src} missing'); continue
        im = Image.open(src).convert('RGB')
        im.save(OUT / f'{s}_ground.webp', quality=88, method=6)
        im.resize((im.width // 2, im.height // 2), Image.LANCZOS).save(OUT / f'{s}_ground_small.webp', quality=88, method=6)
        res[s] = {k: (OUT / f'{s}_ground{k}.webp').stat().st_size for k in ('', '_small')}
    print(json.dumps(res))


if __name__ == '__main__':
    main(sys.argv[1:] or ['g0', 'g1', 'g2', 'g1z', 'g2z'])
