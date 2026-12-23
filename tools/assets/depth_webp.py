#!/usr/bin/env python3
"""Lossless WebP copies of the water depth maps (assets/<map>/terrain/water_depth.png, 4096²) at three sizes: the original's
pixels in about 60 % of the bytes (1.5 -> 0.9 MB; the depth map is part of every start) and its box-filtered 2048² and 1024²
mips. (packs.mjs's smaller PNGs hold a palette of 256 dithered colours; these do not.)

Writes terrain/packs/water_depth*.webp and lists them in packs.json as terrain.depthWebp with the sha256 (16 digits) of the
PNG they were made from; tests/packs.test.mjs compares it. The PNGs stay the source and the fallback.

usage: python3 tools/assets/depth_webp.py [sf ist tr]      after a rebuild of water_depth.png
"""
import hashlib, io, json, os, sys
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]


def replace(path, data):
    part = path.with_name(path.name + '.part')
    part.write_bytes(data)
    os.replace(part, path)


for name in sys.argv[1:] or ['sf', 'ist', 'tr']:
    base = ROOT/'assets'/name
    old = (base/'packs.json').read_text()
    packs = json.loads(old)
    source = (base/'terrain/water_depth.png').read_bytes()
    image = Image.open(io.BytesIO(source))
    if image.mode != 'RGB':
        raise SystemExit(f'{name}: {image.mode}, not RGB')
    pixels = np.asarray(image)
    out = dict(source=hashlib.sha256(source).hexdigest()[:16])
    for size, tail in (('full', ''), ('small', '_2048'), ('tiny', '_1024')):
        if tail:
            p = pixels.astype(np.uint16)
            pixels = ((p[0::2, 0::2] + p[1::2, 0::2] + p[0::2, 1::2] + p[1::2, 1::2] + 2) >> 2).astype(np.uint8)
        buf = io.BytesIO()
        Image.fromarray(pixels).save(buf, 'WEBP', lossless=True, quality=100, method=6)
        data = buf.getvalue()
        if not np.array_equal(np.asarray(Image.open(io.BytesIO(data)).convert('RGB')), pixels):
            raise SystemExit(f'{name} {size}: the copy differs')
        out[size] = f'terrain/packs/water_depth{tail}.webp'
        replace(base/out[size], data)
        print(f'{name}/{out[size]}: {len(data)} bytes')
    packs['terrain']['depthWebp'] = out
    text = json.dumps(packs, ensure_ascii=False, **(dict(indent=1) if '\n' in old.strip() else dict(separators=(',', ':')))) + '\n'
    replace(base/'packs.json', text.encode())
