"""Light aircraft of the missions, offline: reading a dumped GLB (dump.mjs), one atlas per aircraft, and small pictures of the
result drawn on the CPU (six views), so a paint can be looked at without a browser."""
import json
import numpy as np
from PIL import Image, ImageDraw

SRGB = lambda c: np.where(np.asarray(c, float) <= .0031308, np.asarray(c, float) * 12.92, 1.055 * np.maximum(np.asarray(c, float), 1e-9) ** (1 / 2.4) - .055)


def load(stem):
    """[{ mat, tex, pos (n,3), nor, uv | None, idx (m,3), base, rough, metal }] of a dump."""
    d = json.load(open(stem + '.json')); b = open(stem + '.bin', 'rb').read()
    arr = lambda s, t, k: np.frombuffer(b, t, s[1], s[0]).reshape(-1, k).copy()
    mats = {m['name']: m for m in d['materials']}
    out = []
    for p in d['parts']:
        m = mats[p['mat']].get('pbrMetallicRoughness', {})
        t = p.get('tex')
        out.append(dict(mat=p['mat'], node=p.get('node'), pos=arr(p['pos'], np.float32, 3), nor=arr(p['nor'], np.float32, 3),
                        uv=arr(p['uv'], np.float32, 2) if p.get('uv') else None, idx=arr(p['idx'], np.uint32, 3).astype(np.int64),
                        image=None if t is None else d['images'][d['textures'][t].get('source', (d['textures'][t].get('extensions') or {}).get('KHR_texture_basisu', {}).get('source', 0))],
                        base=np.array(m.get('baseColorFactor', [1, 1, 1, 1])[:3]), rough=m.get('roughnessFactor', 1), metal=m.get('metallicFactor', 1)))
    return out


def islands(pos, idx, eps=1e-4):
    """Island number of every triangle: pieces that share no point."""
    key = np.round(pos / eps).astype(np.int64)
    _, weld = np.unique(key, axis=0, return_inverse=True)
    t = weld.ravel()[idx]
    root = np.arange(t.max() + 1)
    while True:
        m = root[t].min(1)
        new = root.copy()
        for k in range(3): np.minimum.at(new, t[:, k], m)
        new = new[new]
        if (new == root).all(): break
        root = new
    return root[t[:, 0]]


def raster(tri2, z, size, draw):
    """Triangles (n,3,2) in pixels with depth (n,3), nearest wins; draw(i, ys, xs, w) → colours."""
    W, H = size
    depth = np.full((H, W), np.inf)
    img = np.zeros((H, W, 3))
    img[:] = (.55, .66, .78)
    a = tri2[:, 0]; b = tri2[:, 1]; c = tri2[:, 2]
    area = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
    lo = np.floor(tri2.min(1)).astype(int); hi = np.ceil(tri2.max(1)).astype(int)
    for i in np.nonzero(np.abs(area) > 1e-9)[0]:
        x0, y0 = max(lo[i, 0], 0), max(lo[i, 1], 0); x1, y1 = min(hi[i, 0], W - 1), min(hi[i, 1], H - 1)
        if x1 < x0 or y1 < y0: continue
        ys, xs = np.mgrid[y0:y1 + 1, x0:x1 + 1]
        px, py = xs + .5, ys + .5
        w0 = ((b[i, 0] - px) * (c[i, 1] - py) - (b[i, 1] - py) * (c[i, 0] - px)) / area[i]
        w1 = ((c[i, 0] - px) * (a[i, 1] - py) - (c[i, 1] - py) * (a[i, 0] - px)) / area[i]
        w2 = 1 - w0 - w1
        zz = w0 * z[i, 0] + w1 * z[i, 1] + w2 * z[i, 2]
        ok = (w0 >= 0) & (w1 >= 0) & (w2 >= 0) & (zz < depth[ys, xs])
        if not ok.any(): continue
        yy, xx = ys[ok], xs[ok]
        depth[yy, xx] = zz[ok]
        img[yy, xx] = draw(i, np.stack([w0[ok], w1[ok], w2[ok]], 1))
    return img


VIEWS = {'front': (180, 0), 'back': (0, 0), 'left': (-90, 0), 'right': (90, 0), 'top': (0, 90), 'under': (0, -90), 'three-quarter': (-40, 18), 'behind-right': (35, 12)}


def view(parts, atlas, name, size=(900, 560), zoom=1.0, at=(0, 0, 0), alpha=None):
    """One orthographic picture of [(pos, nor, uv, idx)] with an atlas image (H,W,3 floats, sRGB)."""
    yaw, pitch = (np.radians(v) for v in (VIEWS[name] if isinstance(name, str) else name))
    f = np.array([np.sin(yaw) * -np.cos(pitch), -np.sin(pitch), -np.cos(yaw) * np.cos(pitch)])   # where the eye looks (yaw 0: from behind, −Z ahead)
    r = np.cross(f, [0, 1, 0]); r = r / np.linalg.norm(r) if np.linalg.norm(r) > 1e-6 else np.array([1., 0, 0]); u = np.cross(r, f)
    ext = max(np.abs(p[0]).max() for p in parts); k = min(size) * .5 / ext * 1.55 * zoom
    sun = np.array([.35, .8, .3]); sun = sun / np.linalg.norm(sun)
    out = None
    pos = np.concatenate([p[0][p[3]] for p in parts]); nor = np.concatenate([p[1][p[3]] for p in parts]); uv = np.concatenate([p[2][p[3]] for p in parts])
    q = pos - np.asarray(at)
    xy = np.stack([q @ r * k + size[0] / 2, -(q @ u) * k + size[1] / 2], 2); z = q @ f
    H, W = atlas.shape[:2]

    def draw(i, w):
        n = w @ nor[i]; n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)
        n = np.where((n @ f)[:, None] > 0, -n, n)
        t = w @ uv[i]
        c = atlas[np.clip((t[:, 1] * H).astype(int), 0, H - 1), np.clip((t[:, 0] * W).astype(int), 0, W - 1)]
        return c * (.5 + .22 * np.clip(n[:, 1:2], 0, 1) + .42 * np.clip(n @ sun, 0, 1)[:, None])
    return raster(xy, z, size, draw)


SIX = ('front', 'back', 'left', 'right', 'top', 'under')


def _one(job):
    parts, atlas, n, size, o = job
    return Image.fromarray((np.clip(view(parts, atlas, n, size, **o), 0, 1) * 255).astype(np.uint8))


def sheets(jobs, size=(900, 520), **o):
    """[(parts, atlas, path, names?)]: each a sheet of views, all drawn side by side on the processor's cores."""
    from concurrent.futures import ProcessPoolExecutor
    from multiprocessing import get_context
    all_ = [(j[0], j[1], n, size, o) for j in jobs for n in (j[3] if len(j) > 3 else SIX)]
    with ProcessPoolExecutor(6, mp_context=get_context('fork')) as ex: done = iter(list(ex.map(_one, all_)))
    for j in jobs:
        names = j[3] if len(j) > 3 else SIX; W, H = size
        im = Image.new('RGB', (W * 2, H * ((len(names) + 1) // 2)))
        for i, n in enumerate(names):
            a = next(done); ImageDraw.Draw(a).text((8, 6), str(n), fill=(0, 0, 0)); im.paste(a, (i % 2 * W, i // 2 * H))
        im.save(j[2])


def uv_map(parts_uv, size):
    """Position and normal of every texel an atlas shows: [(pos, nor, uv, idx)] → (P, N, covered)."""
    P = np.zeros((size, size, 3), np.float32); N = np.zeros((size, size, 3), np.float32); C = np.zeros((size, size), bool)
    for pos, nor, uv, idx in parts_uv:
        t = uv[idx] * size
        a, b, c = t[:, 0], t[:, 1], t[:, 2]
        area = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
        lo = np.floor(t.min(1) - 1).astype(int); hi = np.ceil(t.max(1) + 1).astype(int)
        for i in np.nonzero(np.abs(area) > 1e-6)[0]:
            x0, y0 = np.maximum(lo[i], 0); x1, y1 = np.minimum(hi[i], size - 1)
            if x1 < x0 or y1 < y0: continue
            ys, xs = np.mgrid[y0:y1 + 1, x0:x1 + 1]; px, py = xs + .5, ys + .5
            w0 = ((b[i, 0] - px) * (c[i, 1] - py) - (b[i, 1] - py) * (c[i, 0] - px)) / area[i]
            w1 = ((c[i, 0] - px) * (a[i, 1] - py) - (c[i, 1] - py) * (a[i, 0] - px)) / area[i]
            w2 = 1 - w0 - w1; e = 1.2 / max(1, np.sqrt(abs(area[i])))
            ok = (w0 >= -e) & (w1 >= -e) & (w2 >= -e)
            inside = (w0 >= 0) & (w1 >= 0) & (w2 >= 0)
            put = ok & (inside | ~C[ys, xs])
            w = np.stack([w0[put], w1[put], w2[put]], 1)
            P[ys[put], xs[put]] = w @ pos[idx[i]]; N[ys[put], xs[put]] = w @ nor[idx[i]]
            C[ys[ok], xs[ok]] = True
    return P, N, C
