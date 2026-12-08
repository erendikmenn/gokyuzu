"""Procedural PBR textures for the experimental Galata Kulesi (numpy only, deterministic seeds).

Every generator returns float arrays (rows top → bottom, values 0..1):
  albedo HxWx3 (sRGB), normal HxWx3 (OpenGL / glTF tangent space, +Y = +v), orm HxWx3 (R occlusion, G roughness,
  B metallic) and, where needed, emissive HxWx3 (sRGB) or RGBA (alpha mask).
Textures tile in both directions. Units: `tile` metres per texture repeat.
"""
import numpy as np

# ------------------------------------------------------------------------------------------------ noise helpers


def rng(seed):
    return np.random.default_rng(seed)


def fbm(h, w, seed=0, octaves=5, base=4, persistence=0.55, base_x=None):
    """Tileable fractal value noise, roughly in [-1, 1]. base_x: separate horizontal base frequency (anisotropic)."""
    r = rng(seed)
    out = np.zeros((h, w), np.float32)
    amp, tot = 1.0, 0.0
    bx = base if base_x is None else base_x
    for o in range(octaves):
        fy, fx = int(base * 2 ** o), int(bx * 2 ** o)
        fy, fx = max(1, min(fy, h)), max(1, min(fx, w))
        g = r.standard_normal((fy, fx)).astype(np.float32)
        yy = np.linspace(0, fy, h, endpoint=False)
        xx = np.linspace(0, fx, w, endpoint=False)
        y0 = np.floor(yy).astype(int)
        x0 = np.floor(xx).astype(int)
        ty = (yy - y0).astype(np.float32)
        tx = (xx - x0).astype(np.float32)
        ty = ty * ty * (3 - 2 * ty)
        tx = tx * tx * (3 - 2 * tx)
        y1, x1 = (y0 + 1) % fy, (x0 + 1) % fx
        TX, TY = tx[None, :], ty[:, None]
        n = (g[y0][:, x0] * (1 - TX) + g[y0][:, x1] * TX) * (1 - TY) + (g[y1][:, x0] * (1 - TX) + g[y1][:, x1] * TX) * TY
        out += amp * n
        tot += amp
        amp *= persistence
    return out / tot


def blur(a, k=3):
    """Periodic separable box blur (applied twice ≈ tent)."""
    out = a.astype(np.float32)
    for _ in range(2):
        for ax in (0, 1):
            c = np.cumsum(np.concatenate([out.take(range(-k - 1, 0), axis=ax), out, out.take(range(0, k), axis=ax)], axis=ax),
                          axis=ax, dtype=np.float64)
            n = out.shape[ax]
            hi = c.take(range(2 * k + 1, 2 * k + 1 + n), axis=ax)
            lo = c.take(range(0, n), axis=ax)
            out = ((hi - lo) / (2 * k + 1)).astype(np.float32)
    return out


def srgb(hexstr):
    h = hexstr.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)], np.float32)


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def height_normal(hm, ppm, strength=1.0):
    """Height in metres → tangent-space normal (glTF: +X = +u, +Y = +v; image rows go down, so +v = up)."""
    gy, gx = np.gradient(np.concatenate([hm[-1:], hm, hm[:1]], 0), axis=0)[1:-1], \
        np.gradient(np.concatenate([hm[:, -1:], hm, hm[:, :1]], 1), axis=1)[:, 1:-1]
    nx = -gx * ppm * strength
    ny = gy * ppm * strength
    nz = np.ones_like(hm)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz)
    return np.stack([nx / ln * 0.5 + 0.5, ny / ln * 0.5 + 0.5, nz / ln * 0.5 + 0.5], axis=2)


def cavity_ao(hm, ppm, radii=(0.02, 0.08), k=10.0, lo=0.45):
    ao = np.ones_like(hm)
    for r in radii:
        rp = max(1, int(r * ppm))
        ao -= k * np.clip(blur(hm, rp) - hm, 0, None) / len(radii)
    return np.clip(ao, lo, 1.0)


# ------------------------------------------------------------------------------------------------ coursed masonry
def _courses(r, tile, hmin, hmax):
    hs = []
    while sum(hs) < tile - hmin:
        hs.append(r.uniform(hmin, hmax))
    hs = np.array(hs) * tile / sum(hs)
    return np.concatenate([[0.0], np.cumsum(hs)])


def masonry(size, tile, seed, palette, course=(0.22, 0.42), length=(0.28, 0.95), mortar=0.012, edge=0.045,
            bulge=(0.008, 0.035), warp=0.03, mortar_col='#8C8272', rough=(0.86, 0.95), split=0.25, face_noise=0.004,
            tone_var=0.10, dirt=0.10):
    """Coursed rubble / ashlar: horizontal courses of `course` m, stones `length` m long, warped (irregular) edges.

    Returns albedo, normal, orm (float32 arrays)."""
    r = rng(seed)
    S = size
    ppm = S / tile
    yb = _courses(r, tile, *course) * ppm                       # course boundaries (px), wrap at S
    rows, cols = np.mgrid[0:S, 0:S].astype(np.float32)
    A = warp * ppm
    Y = (rows + A * fbm(S, S, seed + 1, 5, 10, 0.6)) % S
    X = (cols + A * fbm(S, S, seed + 2, 5, 10, 0.6)) % S
    ci = np.clip(np.searchsorted(yb, Y, side='right') - 1, 0, len(yb) - 2)
    dy = np.minimum(Y - yb[ci], yb[ci + 1] - Y)
    dx = np.full((S, S), 1e9, np.float32)
    sid = np.zeros((S, S), np.int32)
    n_st = 0
    for c in range(len(yb) - 1):
        # stones of this course (lengths wrap around the tile); some courses are split into small pinning stones
        x = r.uniform(0, S)
        xs = [x]
        while xs[-1] < x + S - length[0] * ppm:
            L = r.uniform(*length) * ppm
            if r.uniform() < split:
                L *= 0.45
            xs.append(xs[-1] + L)
        xs[-1] = x + S
        xs = np.array(xs) - S                                  # boundaries covering [x - S, x + S)
        xs = np.concatenate([xs, xs[1:] + S])
        m = ci == c
        Xm = X[m]
        Xm = np.where(Xm < xs[0], Xm + S, Xm)
        k = np.clip(np.searchsorted(xs, Xm, side='right') - 1, 0, len(xs) - 2)
        dx[m] = np.minimum(Xm - xs[k], xs[k + 1] - Xm)
        nk = len(xs) // 2
        sid[m] = n_st + (k % nk)
        n_st += nk
    # rounded-corner distance to the joint (soft min)
    kk = 0.35 * edge * ppm
    d = -kk * np.log(np.exp(-dx / kk) + np.exp(-dy / kk))
    d = d - mortar * ppm * (1 + 1.1 * fbm(S, S, seed + 3, 4, 12))
    stone = d > 0
    # per-stone attributes
    tone = r.integers(0, len(palette), n_st)
    tvar = r.uniform(-tone_var, tone_var, n_st).astype(np.float32)
    bul = r.uniform(*bulge, n_st).astype(np.float32)
    rgh = r.uniform(*rough, n_st).astype(np.float32)
    pal = np.array([srgb(c) for c in palette])
    prof = smoothstep(0.0, edge * ppm, d)
    fn1 = fbm(S, S, seed + 4, 6, 8)
    fn2 = fbm(S, S, seed + 5, 4, 64)
    hm = np.where(stone, bul[sid] * prof * (0.75 + 0.25 * fn1) + face_noise * fn2, -0.006 + 0.002 * fn2).astype(np.float32)
    # chipped edges: random dents near the joints
    chips = np.clip(fbm(S, S, seed + 6, 3, 48) - 0.35, 0, None) * (1 - prof) * stone
    hm -= 0.02 * chips
    col = pal[tone][sid] * (1 + tvar[sid])[..., None]
    col *= (1 + 0.10 * fn1 + 0.08 * fbm(S, S, seed + 7, 5, 16) + 0.04 * fn2)[..., None]
    # weathering: darker / warmer mottles, sparse soot specks
    mot = np.clip(fbm(S, S, seed + 12, 4, 6), 0, None)
    col = col * (1 - 0.18 * mot[..., None]) + srgb('#6B5E4E')[None, None, :] * 0.18 * mot[..., None]
    spk = np.clip(fbm(S, S, seed + 8, 3, 128) - 0.55, 0, None) * 1.5
    col *= (1 - 0.12 * spk)[..., None]
    mc = srgb(mortar_col)[None, None, :] * (1 + 0.08 * fbm(S, S, seed + 9, 4, 32))[..., None]
    col = np.where(stone[..., None], col, mc)
    ao = cavity_ao(hm, ppm)
    col *= (0.35 + 0.65 * ao)[..., None]
    streak = blur(np.tile(fbm(1, S, seed + 10, 5, 12), (S, 1)) * np.clip(0.4 + fbm(S, S, seed + 11, 3, 3), 0, None), 2)
    col *= (1 - dirt * np.clip(streak, 0, None))[..., None]
    roughm = np.where(stone, rgh[sid] - 0.04 * fn2, 0.97)
    orm = np.stack([ao, np.clip(roughm, 0, 1), np.zeros_like(ao)], axis=2)
    nrm = height_normal(hm, ppm)
    return np.clip(col, 0, 1), nrm, orm


# ------------------------------------------------------------------------------------------------ lead roof
def lead(size, seed, seams=6, sheets=3, base='#6F777C'):
    """Lead sheet cladding: `seams` standing seams across u, `sheets` lapped sheets along v (tile = 1 x 1 UV)."""
    S = size
    ppm = S / 2.0                                            # nominal: one tile ≈ 2 m along the slope
    rows, cols = np.mgrid[0:S, 0:S].astype(np.float32)
    sw = S / seams
    u = (cols % sw) / sw                                     # 0..1 inside a sheet column
    col_i = (cols // sw).astype(int)
    ridge = np.exp(-((np.minimum(u, 1 - u) * sw) / (0.012 * ppm)) ** 2)        # standing seam
    # staggered horizontal laps
    off = (col_i % 2) * 0.5 / sheets
    v = ((rows / S) + off) % (1.0 / sheets) * sheets
    lap = smoothstep(0.0, 0.03, v) * 0.004
    fn = fbm(S, S, seed, 5, 6)
    hm = 0.022 * ridge + lap + 0.0015 * fn + 0.0008 * fbm(S, S, seed + 1, 3, 64)
    b = srgb(base)
    # white-grey oxidation running down from the seams and laps
    ox = np.clip(fbm(S, S, seed + 2, 4, 3) * 0.8 + 0.25 * np.tile(fbm(1, S, seed + 3, 5, 24), (S, 1)), 0, None)
    ox = np.clip(ox * 0.55, 0, 0.5)
    colr = b[None, None, :] * (1 + 0.06 * fn)[..., None]
    colr = colr * (1 - ox[..., None]) + srgb('#B9BEBD')[None, None, :] * ox[..., None]
    dark = np.clip(fbm(S, S, seed + 4, 3, 8), 0, None) * 0.25
    colr *= (1 - dark)[..., None]
    ao = cavity_ao(hm, ppm, radii=(0.01, 0.04), k=14.0, lo=0.6)
    colr *= (0.7 + 0.3 * ao)[..., None]
    roughm = np.clip(0.52 + 0.18 * ox + 0.05 * fn - 0.1 * ridge, 0, 1)
    metal = np.clip(0.35 - 0.5 * ox, 0.05, 0.4)
    orm = np.stack([ao, roughm, metal], axis=2)
    return np.clip(colr, 0, 1), height_normal(hm, ppm), orm


# ------------------------------------------------------------------------------------------------ windows / glass
def glass(size, seed, frame='#2F2A25', transoms=(0.38, 0.70), mullions=1):
    """Window pane mapped 0..1 over each window opening: frame + mullions + transoms, dark reflective glass.

    Returns albedo, orm, emissive (warm interior light behind the glass, partly curtained)."""
    S = size
    r = rng(seed)
    v, u = np.mgrid[0:S, 0:S].astype(np.float32) / S
    v = 1 - v                                                   # v up
    fw = 0.045
    fr = (u < fw) | (u > 1 - fw) | (v < fw * 1.4) | (v > 1 - fw * 0.6)
    for k in range(mullions):
        x = (k + 1) / (mullions + 1)
        fr |= np.abs(u - x) < fw * 0.45
    for t in transoms:
        fr |= np.abs(v - t) < fw * 0.4
    sky = srgb('#27323C')[None, None, :] * (1 - v[..., None]) + srgb('#56677A')[None, None, :] * v[..., None]
    refl = 0.08 * fbm(S, S, seed, 3, 2)
    alb = np.where(fr[..., None], srgb(frame)[None, None, :] * (1 + 0.1 * fbm(S, S, seed + 1, 3, 16))[..., None],
                   sky * (1 + refl)[..., None])
    rough = np.where(fr, 0.6, 0.06)
    metal = np.where(fr, 0.1, 0.0)
    orm = np.stack([np.ones_like(rough), rough, metal], axis=2)
    warm = srgb('#FFC07A')[None, None, :] * (0.75 + 0.25 * fbm(S, S, seed + 2, 3, 3))[..., None]
    curtain = smoothstep(0.55, 0.9, v) * 0.5 * (0.5 + 0.5 * np.sin(u * 40 + r.uniform(0, 6)))   # pelmets
    emi = np.where(fr[..., None], 0.0, warm * (1 - curtain)[..., None])
    return np.clip(alb, 0, 1), orm, np.clip(emi, 0, 1)


def railing(w, h, bar_every=0.11, bar_w=0.018, height=1.0, length=2.2, color='#26292B'):
    """Wrought-iron balustrade strip: top / bottom rails, square bars and a band of rings (RGBA, alpha = iron)."""
    v, u = np.mgrid[0:h, 0:w].astype(np.float32)
    y = (1 - v / h) * height
    x = u / w * length
    a = np.zeros((h, w), np.float32)
    a[(y < 0.05) | (y > height - 0.055)] = 1                      # rails
    a[(np.abs(y - 0.18) < 0.012)] = 1                            # lower bar
    xm = (x % bar_every)
    a[(xm < bar_w)] = 1
    # rings between the bars at 0.18 … 0.30 m
    cx = (np.floor(x / bar_every) + 0.5) * bar_every + bar_w / 2
    rr = np.hypot(x - cx, y - 0.245)
    a[np.abs(rr - 0.045) < 0.008] = 1
    c = srgb(color)
    rgba = np.zeros((h, w, 4), np.float32)
    rgba[..., :3] = c * (1 + 0.15 * fbm(h, w, 7, 3, 8))[..., None]
    rgba[..., 3] = a
    return np.clip(rgba, 0, 1)


def downsample(a, f):
    """Box-filter downsample by integer factor f."""
    h, w = a.shape[:2]
    return a.reshape(h // f, f, w // f, f, *a.shape[2:]).mean(axis=(1, 3))


# ------------------------------------------------------------------------------------------------ the set
MASONRY_PALETTE = ['#8A7B68', '#97886F', '#7F7262', '#A08E74', '#776C60', '#9C8466', '#8E7F6C', '#85796A', '#7A7369']
TRIM_PALETTE = ['#B9AD96', '#B2A68E', '#BFB49E', '#AEA28B']


def galata_set(scale=1):
    """All LOD0 textures (scale=1: 2048 / 1024 / 512) as a dict name -> (array, kind)."""
    out = {}
    S = 2048 // scale
    a, n, o = masonry(S, 4.0, 101, MASONRY_PALETTE)
    out['masonry_a'], out['masonry_n'], out['masonry_orm'] = (a, 'color'), (n, 'data'), (o, 'data')
    T = 1024 // scale
    a, n, o = masonry(T, 2.0, 202, TRIM_PALETTE, course=(0.36, 0.5), length=(0.5, 1.15), mortar=0.006, edge=0.018,
                      bulge=(0.002, 0.006), warp=0.004, mortar_col='#C2B9A6', rough=(0.72, 0.82), split=0.0,
                      face_noise=0.0015, tone_var=0.05, dirt=0.06)
    out['trim_a'], out['trim_n'], out['trim_orm'] = (a, 'color'), (n, 'data'), (o, 'data')
    a, n, o = lead(T, 303)
    out['lead_a'], out['lead_n'], out['lead_orm'] = (a, 'color'), (n, 'data'), (o, 'data')
    G = 512 // scale
    a, o, e = glass(G, 404)
    out['glass_a'], out['glass_orm'], out['glass_e'] = (a, 'color'), (o, 'data'), (e, 'color')
    out['rail'] = (railing(512 // scale, 256 // scale), 'rgba')
    return out
