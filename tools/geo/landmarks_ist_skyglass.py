"""Night windows of the İstanbul towers (assets/ist/landmarks/skyline_*.glb, LOD0 and LOD1).

The lit panes were drawn into the 4 x 4 pane façade tile, so every tower showed the same checker pattern at night. This writes
a separate window map of 16 x 16 panes into the published GLBs, drawn four tiles wide (KHR_texture_transform): whole floors lit,
floors dark, single offices. 128 x 128 px, about 3 KB per file, no extra draw call; the old map's bytes are dropped.

Usage: .cache/venv/bin/python tools/geo/landmarks_ist_skyglass.py     (repeatable; run after monuments.py)
"""
import glob
import io
import json
import os
import random
import struct
import sys

from PIL import Image

os.environ.setdefault('GEO_REGION', 'ist')
sys.path.insert(0, os.path.dirname(__file__))
from geo import ASSETS_DIR  # noqa: E402

N, PX = 16, 8
WARM = [(255, 214, 160), (255, 226, 186), (255, 240, 216), (226, 236, 255)]


def window_map(seed):
    rnd = random.Random(seed)
    im = Image.new('RGB', (N * PX, N * PX))
    for r in range(N):
        kind = rnd.random()                              # floor: dark, a few offices, or cleaned / open plan
        share, tone = (0.05, 0) if kind < 0.35 else (0.28, 0) if kind < 0.82 else (0.85, 1)
        base = rnd.choice(WARM)
        for c in range(N):
            if rnd.random() < share:
                col = base if tone else rnd.choice(WARM)
                k = rnd.uniform(0.55, 0.8) if tone else rnd.uniform(0.35, 1.0)
                im.paste(tuple(int(v * k) for v in col), (c * PX + 1, r * PX + 2, (c + 1) * PX - 1, (r + 1) * PX - 1))
    out = io.BytesIO()
    im.quantize(64).save(out, 'PNG', optimize=True)
    return out.getvalue()


def patch(path, png):
    b = open(path, 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]
    j, binary = json.loads(b[20:20 + n]), b[28 + n:]
    mat = next((m for m in j['materials'] if m['name'].endswith('sky_glass_emit')), None)
    if not mat:
        return None
    tex = j['textures'][mat['emissiveTexture']['index']]
    img = tex.pop('extensions', {}).get('KHR_texture_basisu', {}).get('source', tex.get('source'))
    tex['source'] = img
    view = j['images'][img]['bufferView']
    j['images'][img] = {'mimeType': 'image/png', 'bufferView': view, 'name': 'ist_sky_night'}
    parts, at = [], 0                                    # rebuild the buffer: every view keeps its bytes, this one gets the PNG
    for i, v in enumerate(j['bufferViews']):
        d = png if i == view else binary[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']]
        v['byteOffset'], v['byteLength'] = at, len(d)
        d += b'\0' * (-len(d) % 8)
        parts.append(d)
        at += len(d)
    j['buffers'][0]['byteLength'] = at
    mat['emissiveFactor'] = [0.95, 0.95, 0.95]
    mat['emissiveTexture']['extensions'] = {'KHR_texture_transform': {'scale': [0.25, 0.25]}}
    j['extensionsUsed'] = sorted({*j.get('extensionsUsed', []), 'KHR_texture_transform'})
    t = json.dumps(j, separators=(',', ':')).encode()
    t += b' ' * (-len(t) % 4)
    body = b''.join(parts)
    with open(path + '.new', 'wb') as f:
        f.write(b'glTF' + struct.pack('<III', 2, 28 + len(t) + len(body), len(t)) + b'JSON' + t + struct.pack('<I', len(body)) + b'BIN\0' + body)
    os.replace(path + '.new', path)
    return len(b), 28 + len(t) + len(body)


if __name__ == '__main__':
    for k, name in enumerate(('skyline_levent', 'skyline_atasehir', 'skyline_west')):
        for p in sorted(glob.glob(os.path.join(ASSETS_DIR, 'landmarks', name + '*.glb'))):
            r = patch(p, window_map(40 + k))
            print(os.path.basename(p), f'{r[0]} -> {r[1]} bytes' if r else 'no window map')
