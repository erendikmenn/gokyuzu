"""One atlas for one aircraft: textured parts keep their maps (moved into the sheet), plain materials become small swatches,
so a whole aircraft is one mesh and one material. Roughness and metalness go into a second, smaller sheet."""
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
import mesh as M

SW = 32   # a swatch, px


class Atlas:
    def __init__(self, size, swatches, orm=256):
        """swatches: (x, y) of the top left corner of the free square the plain colours go to (8 in a row)."""
        self.size = size; self.at = swatches; self.n = 0; self.known = {}; self.boxes = []
        self.rgb = np.full((size, size, 3), .5); self.orm = np.zeros((orm, orm, 3)); self.orm[:] = (1, .6, 0)

    def put(self, image, x, y, w=None, h=None, rough=.6, metal=0.):
        """A map into the sheet; returns the transform its texture coordinates need."""
        im = image if isinstance(image, Image.Image) else Image.fromarray((np.clip(image, 0, 1) * 255 + .5).astype(np.uint8))
        w = w or im.width; h = h or im.height
        self.rgb[y:y + h, x:x + w] = np.asarray(im.convert('RGB').resize((w, h), Image.LANCZOS)) / 255.
        self._orm(x, y, w, h, rough, metal)
        return np.array([x, y], float) / self.size, np.array([w, h], float) / self.size

    def _orm(self, x, y, w, h, rough, metal):
        k = self.orm.shape[0] / self.size
        self.orm[int(y * k):int(np.ceil((y + h) * k)), int(x * k):int(np.ceil((x + w) * k))] = (1, rough, metal)

    def swatch(self, linear, rough, metal):
        key = (*np.round(linear, 3), round(rough, 2), round(metal, 2))
        if key not in self.known:
            x, y = self.at[0] + self.n % 8 * SW, self.at[1] + self.n // 8 * SW; self.n += 1
            self.rgb[y:y + SW, x:x + SW] = M.SRGB(linear); self._orm(x, y, SW, SW, rough, metal)
            self.known[key] = (x + SW / 2) / self.size, (y + SW / 2) / self.size
        return self.known[key]


def bake(atlas, parts, moved, colour=None):
    """parts → one (pos, nor, uv, idx). moved: { material: (offset, scale) } for the textured ones; colour(mat) → (linear, rough, metal) overrides."""
    P, N, T, I = [], [], [], []; n = 0
    for p in parts:
        if p['mat'] in moved:
            o, s = moved[p['mat']]; uv = np.clip(p['uv'], 0, 1) * s + o
        else:
            c = (colour and colour(p['mat'])) or (p['base'], p['rough'], p['metal'])
            uv = np.tile(atlas.swatch(*c), (len(p['pos']), 1))
        P.append(p['pos']); N.append(p['nor']); T.append(uv); I.append(p['idx'] + n); n += len(p['pos'])
    return np.concatenate(P).astype(np.float32), np.concatenate(N).astype(np.float32), np.concatenate(T).astype(np.float32), np.concatenate(I)


def fill(rgb, bad, sigma=14, good=None):
    """Paint over what is marked bad with what lies around it (good: where that may be taken from)."""
    out = rgb.copy(); w = (~bad if good is None else good & ~bad).astype(float); k = sigma
    todo = bad.copy()
    while todo.any():
        g = gaussian_filter(w, k)
        ok = todo & (g > .02)
        for c in range(3): out[..., c][ok] = (gaussian_filter(rgb[..., c] * w, k)[ok] / g[ok])
        todo &= ~ok; k *= 2
    return out


def save(stem, mesh, gear, atlas_rgb, orm):
    """What pack.mjs reads: <stem>.npz-like raw files."""
    import json
    meta = {}
    with open(stem + '.bin', 'wb') as f:
        for name, m in (('body', mesh), ('gear', gear)):
            if m is None: continue
            e = {}
            for key, a, t in (('pos', m[0], np.float32), ('nor', m[1], np.float32), ('uv', m[2], np.float32), ('idx', m[3], np.uint32)):
                b = np.ascontiguousarray(a, t); e[key] = [f.tell(), b.size]; f.write(b.tobytes())
            meta[name] = e
    json.dump(meta, open(stem + '.json', 'w'))
    if orm is not None: Image.fromarray((orm * 255 + .5).astype(np.uint8)).save(stem + '_orm.png')
    if atlas_rgb is not None: Image.fromarray((np.clip(atlas_rgb, 0, 1) * 255 + .5).astype(np.uint8)).save(stem + '_rgb.png')
