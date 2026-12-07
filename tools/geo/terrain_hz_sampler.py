"""Ground heights from the published İstanbul terrain (assets/ist/terrain/hz/<L>/<gi>_<gj>.bin, the game's own height
files), for tools that need a DEM where the Copernicus cache (data/ist/_cache/raw/copdem) is not present.

Files are read from assets/ist/terrain (a full checkout) or from .cache/assets/assets/ist/terrain (tools/serve.mjs
--assets-from cache); a missing file is fetched through a running local dev server (SERVE_BASE, default
http://localhost:5202/), which stores it in that cache. Heights are what the game uses (same tiles, bilinear), so models
placed with them sit on the terrain the player sees.

    from terrain_hz_sampler import HzDem;  dem = HzDem();  dem.local(x, z)   (local m -> m MSL; 0 over open water)
"""
import json
import math
import os
import sys
import urllib.request
import urllib.error

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from geo import ROOT  # noqa: E402

NS, NV = 67, 65
WB = (NS * NS + 7) // 8
TILE_BYTES = 8 + NS * NS * 2 + WB + NV * NV
DIRS = [os.path.join(ROOT, 'assets', 'ist', 'terrain'), os.path.join(ROOT, '.cache', 'assets', 'assets', 'ist', 'terrain')]
BASE = os.environ.get('SERVE_BASE', 'http://localhost:5202/')


def _decode_heights(e):
    """Heights (u16, 67 x 67) of one transformed tile record (inverse of terrain_heightfiles.encode_tile, vectorised:
    the gradient predictor's inverse is a 2-D prefix sum of the residuals, mod 2^16)."""
    n = NS * NS
    zz = (np.frombuffer(e[8:8 + n], np.uint8).astype(np.int64) << 8) | np.frombuffer(e[8 + n:8 + 2 * n], np.uint8)
    r = np.where(zz & 1, -((zz + 1) >> 1), zz >> 1).reshape(NS, NS)
    # v = pred(v) + r with pred = left + up - upleft  <=>  r = second difference of v  <=>  v = cumsum2d(r)
    v = np.cumsum(np.cumsum(r, axis=0), axis=1) & 0xFFFF
    return v


class HzDem:
    def __init__(self, max_level=12):
        self.idx = self._json('index.json')
        self.RS, self.RX, self.RZ, self.G = self.idx['rootSize'], self.idx['rootMinX'], self.idx['rootMinZ'], self.idx['grid']
        self.max_level = max_level
        self.files = {}
        self.tiles = {}

    def _path(self, rel):
        for d in DIRS:
            p = os.path.join(d, rel)
            if os.path.exists(p):
                return p
        return None

    def _read(self, rel):
        p = self._path(rel)
        if p:
            return open(p, 'rb').read()
        try:
            with urllib.request.urlopen(BASE + 'assets/ist/terrain/' + rel, timeout=60) as r:
                return r.read()
        except urllib.error.HTTPError as e:   # 404: no such file (the level is not that deep here)
            if e.code == 404:
                return None
            sys.exit(f'terrain {rel}: HTTP {e.code} from {BASE}')
        except OSError as e:                 # server down: never read as 'missing' (would bake wrong ground)
            sys.exit(f'terrain {rel}: {e} ({BASE}: start tools/serve.mjs --assets-from)')

    def _json(self, rel):
        b = self._read(rel)
        if b is None:
            sys.exit(f'terrain {rel} not found locally and not served at {BASE} (start tools/serve.mjs --assets-from)')
        return json.loads(b)

    def _group(self, L, gi, gj):
        k = (L, gi, gj)
        if k not in self.files:
            import struct
            import zlib
            data = self._read(f'hz/{L}/{gi}_{gj}.bin')
            out = {}
            if data:
                raw = zlib.decompress(data)
                n = struct.unpack_from('<H', raw, 0)[0]
                pos = [struct.unpack_from('<BB', raw, 4 + 2 * q) for q in range(n)]
                off = 4 + 2 * n + (-(4 + 2 * n) % 4)
                for q, p in enumerate(pos):
                    rec = raw[off + q * TILE_BYTES:off + (q + 1) * TILE_BYTES]
                    hmin, scale = np.frombuffer(rec, np.float32, 2)
                    out[p] = hmin + _decode_heights(rec).astype(np.float32) * scale
            self.files[k] = out
        return self.files[k]

    def _tile(self, x, z):
        """Deepest tile holding (x, z): (tile heights, L, i, j) or None."""
        for L in range(self.max_level, -1, -1):
            size = self.RS / (1 << L)
            i, j = int(math.floor((x - self.RX) / size)), int(math.floor((z - self.RZ) / size))
            if L == 0:
                g = self._group(0, 0, 0)
                t = g.get((0, 0))
            else:
                g = self._group(L, i >> 1, j >> 1)
                t = g.get((i & 1, j & 1))
            if t is not None:
                return t, L, i, j
        return None

    def local(self, x, z):
        r = self._tile(x, z)
        if r is None:
            return 0.0
        t, L, i, j = r
        size = self.RS / (1 << L)
        sp = size / self.G
        fx, fz = (x - self.RX - i * size) / sp + 1, (z - self.RZ - j * size) / sp + 1
        c, rr = min(int(fx), NS - 2), min(int(fz), NS - 2)
        ax, az = fx - c, fz - rr
        return float((t[rr, c] * (1 - ax) + t[rr, c + 1] * ax) * (1 - az) + (t[rr + 1, c] * (1 - ax) + t[rr + 1, c + 1] * ax) * az)


if __name__ == '__main__':
    d = HzDem()
    for x, z in [(0, 0), (420, 2050), (-1900, 1800)]:
        print(x, z, round(d.local(x, z), 2))
