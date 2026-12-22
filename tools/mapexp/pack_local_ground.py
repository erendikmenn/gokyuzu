"""Pack a map-experiment overlay (build_overlay.py, RGBA8) for the streamed daylight ground (setupLocalGround).

usage: python3 tools/mapexp/pack_local_ground.py assets/ist/daylight core ltfm
Reads <dir>/<name>.{png,json}, writes <dir>/<name>_rgb.{png,json}: an OPAQUE image with the same G / B distances and
  R = ground class + 32 * road class   (both nearest; classes 0..16, road classes 0..5)
The source keeps the road class in the alpha channel. WebKit decodes images premultiplied, so every texel whose alpha is
near 0 lost its colour: B = 0 reads as 32 m out at sea, and Istanbul was under water in Safari. Data never goes in alpha.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
root = Path(sys.argv[1])
for name in sys.argv[2:]:
    src = np.asarray(Image.open(root / f'{name}.png'))
    assert src.ndim == 3 and src.shape[2] == 4, f'{name}: expected RGBA'
    assert src[..., 0].max() < 32 and src[..., 3].max() < 8, f'{name}: class ids do not fit'
    out = src[..., :3].copy()
    out[..., 0] = src[..., 0] + 32 * src[..., 3]
    png = root / f'{name}_rgb.png'
    tmp = png.with_suffix('.tmp')
    Image.fromarray(out, 'RGB').save(tmp, 'PNG', optimize=True)
    tmp.replace(png)
    meta = json.loads((root / f'{name}.json').read_text())
    meta['encoding'] = {
        'R': 'ground class + 32 * road class (nearest)',
        'G': meta['encoding']['G'], 'B': meta['encoding']['B'],
    }
    meta['bytes'] = png.stat().st_size
    meta.pop('bytesPerKm2', None)
    (root / f'{name}_rgb.json').write_text(json.dumps(meta, indent=1))
    print(name, src.shape[:2], (root / f'{name}.png').stat().st_size, '->', meta['bytes'], 'bytes')
