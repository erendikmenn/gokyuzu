"""F-22 skin compositor (project venv): baked world position / normal / class / AO  +  PIL projection views
->  f22_basecolor.jpg (4096), f22_metalrough.png (4096, occlusion/roughness/metallic), f22_normal.png (4096).

usage: python composite.py <cache_dir> <src_dir> <tex_dir>
Arrays from Blender have row 0 = v = 0 (bottom); images are flipped when saved.
"""
import os
import sys
import json
import math
import time
import numpy as np
from PIL import Image
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
Image.MAX_IMAGE_PIXELS = None

from geom import Y0  # noqa: E402
POS_OFF = np.array([10.0, 10.0, 3.0], np.float32)
POS_SCALE = np.array([20.0, 20.0, 6.0], np.float32)


# nozzle flaps (aft.py): centre, half width, (station of the side corner, of the point, …) of the upper and the lower flap
A_NOZ_XC, A_HW = 0.70, 0.47
A_UF = (15.55 + 0.90, 15.55 + 1.30, 15.55 + 0.90)
A_LF = (15.62 + 0.72, 15.62 + 1.12, 15.62 + 0.72)


def srgb_to_lin(c):
    c = np.asarray(c, np.float32)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def lin_to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055)


# ------------------------------------------------------------------------------------------------ noise
_rng = np.random.RandomState(7)
_PERM = _rng.permutation(256).astype(np.int32)
_PERM = np.concatenate([_PERM, _PERM])
_VAL = _rng.rand(256).astype(np.float32)


def vnoise(p):
    """3-D value noise, p (M, 3) -> (M,) in [0, 1]."""
    pi = np.floor(p).astype(np.int32)
    pf = (p - pi).astype(np.float32)
    w = pf * pf * (3 - 2 * pf)
    xi, yi, zi = pi[:, 0] & 255, pi[:, 1] & 255, pi[:, 2] & 255
    out = np.zeros(len(p), np.float32)
    for dx in (0, 1):
        wx = w[:, 0] if dx else 1 - w[:, 0]
        for dy in (0, 1):
            wy = w[:, 1] if dy else 1 - w[:, 1]
            for dz in (0, 1):
                wz = w[:, 2] if dz else 1 - w[:, 2]
                h = _PERM[_PERM[_PERM[(xi + dx) & 255] + ((yi + dy) & 255)] + ((zi + dz) & 255)]
                out += wx * wy * wz * _VAL[h]
    return out


def fbm(p, octaves=4, lac=2.03, gain=0.5):
    amp, tot, norm = 1.0, np.zeros(len(p), np.float32), 0.0
    q = p.copy()
    for _ in range(octaves):
        tot += amp * vnoise(q)
        norm += amp
        amp *= gain
        q = q * lac + 17.3
    return tot / norm


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


# ------------------------------------------------------------------------------------------------ view sampling
class ViewImg:
    def __init__(self, src, name, meta):
        self.name = name
        m = meta[name]
        self.a0, self.a1 = m['a']
        self.b0, self.b1 = m['b']
        self.ppm = m['ppm']
        ld = lambda k: np.asarray(Image.open(os.path.join(src, f'{name}_{k}.png')))
        self.line = ld('line').astype(np.float32) / 255
        self.tape = ld('tape').astype(np.float32) / 255
        self.tone = ld('tone').astype(np.float32)
        self.shade = ld('shade').astype(np.float32)
        self.mark = ld('mark').astype(np.float32) / 255
        # soften (anti-alias)
        self.line = ndimage.gaussian_filter(self.line, 0.35)
        self.tape = ndimage.gaussian_filter(self.tape, 0.55)

    def coords(self, a, b):
        n = self.name
        if n in ('top', 'bot'):
            X = (a - self.a0) * self.ppm
            Yp = (b - self.b0) * self.ppm
        elif n in ('side_R', 'fin_R'):
            X = (self.a1 - a) * self.ppm
            Yp = (self.b1 - b) * self.ppm
        else:
            X = (a - self.a0) * self.ppm
            Yp = (self.b1 - b) * self.ppm
        return X, Yp

    def sample(self, arr, X, Yp, nearest=False):
        H, W = arr.shape[:2]
        if nearest:
            xi = np.clip(np.round(X).astype(np.int32), 0, W - 1)
            yi = np.clip(np.round(Yp).astype(np.int32), 0, H - 1)
            return arr[yi, xi]
        x0 = np.clip(np.floor(X).astype(np.int32), 0, W - 2)
        y0 = np.clip(np.floor(Yp).astype(np.int32), 0, H - 2)
        fx = np.clip(X - x0, 0, 1).astype(np.float32)
        fy = np.clip(Yp - y0, 0, 1).astype(np.float32)
        if arr.ndim == 3:
            fx, fy = fx[:, None], fy[:, None]
        a = arr[y0, x0] * (1 - fx) + arr[y0, x0 + 1] * fx
        b = arr[y0 + 1, x0] * (1 - fx) + arr[y0 + 1, x0 + 1] * fx
        return a * (1 - fy) + b * fy


def shade_texels(P, N, C, A, views):
    import oml as O
    import surfaces as SF
    M = len(P)
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    s = Y0 - y
    ax = np.abs(x)
    nx, ny, nz = N[:, 0], N[:, 1], N[:, 2]

    # ---------------- projection selection
    cant = SF.FIN_CANT
    fin_h = (ax - SF.FIN_X0) * math.sin(cant) + (z - SF.FIN_Z0) * math.cos(cant)
    fin_off = (ax - SF.FIN_X0) * math.cos(cant) - (z - SF.FIN_Z0) * math.sin(cant)
    fin_n = nx * np.sign(x) * math.cos(cant) - nz * math.sin(cant)
    is_fin = (fin_h > -0.05) & (np.abs(fin_off) < 0.12) & (s > 12.8) & (s < 17.4) & (np.abs(fin_n) > 0.6)
    sel = np.full(M, -1, np.int8)
    order = ['top', 'bot', 'side_R', 'side_L', 'fin_R', 'fin_L']
    sel[(nz > 0.42)] = 0
    sel[(nz < -0.42)] = 1
    rest = sel < 0
    sel[rest & (x >= 0)] = 2
    sel[rest & (x < 0)] = 3
    sel[is_fin & (x >= 0)] = 4
    sel[is_fin & (x < 0)] = 5
    line = np.zeros(M, np.float32)
    tape = np.zeros(M, np.float32)
    tone = np.full(M, 128, np.float32)
    shade = np.full(M, 128, np.float32)
    mark = np.zeros((M, 4), np.float32)
    for k, name in enumerate(order):
        idx = np.nonzero(sel == k)[0]
        if len(idx) == 0:
            continue
        V = views[name]
        if name in ('top', 'bot'):
            X, Yp = V.coords(x[idx], s[idx])
        elif name.startswith('side'):
            X, Yp = V.coords(s[idx], z[idx])
        else:
            X, Yp = V.coords(s[idx], fin_h[idx])
        line[idx] = V.sample(V.line, X, Yp)
        tape[idx] = V.sample(V.tape, X, Yp)
        tone[idx] = V.sample(V.tone, X, Yp, nearest=True)
        shade[idx] = V.sample(V.shade, X, Yp)
        mk = V.sample(V.mark, X, Yp)
        if name.startswith('fin'):
            outboard = (fin_off[idx] > 0.0) & (fin_n[idx] > 0)
            mk[~outboard] = 0
            # the inboard face gets the coating zones but no markings
        if name.startswith('side'):
            facing = (np.sign(nx[idx]) == np.sign(x[idx])) | (np.abs(nx[idx]) < 0.2)
            mk[~facing] = 0
        if name == 'top':
            mk[nz[idx] < 0.6] = 0
        mark[idx] = mk

    # The canted outer intake cheek uses the belly panel projection, but its insignia is painted in side view.
    cheek = (s > O.S_BO) & (s < O.S_GAP_CLOSE[1]) & (ax > 1.2) & (nx * x > 0) & (np.abs(nx) > np.abs(nz))
    for sign, name in ((1, 'side_R'), (-1, 'side_L')):
        idx = np.flatnonzero(cheek & (sign * x > 0) & (sel == 1))
        if idx.size:
            view = views[name]
            ink = view.sample(view.mark, *view.coords(s[idx], z[idx]))
            painted = ink[:, 3] > 0
            mark[idx[painted]] = ink[painted]

    # ---------------- geometric RAM treatments: intake lips, canopy sill surround, fin tips, nozzle edges
    ram = np.zeros(M, np.float32)

    def seg_dist(p, a, b):
        a, b = np.asarray(a, np.float32), np.asarray(b, np.float32)
        ab = b - a
        t = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1)
        return np.linalg.norm(p - (a[None, :] + t[:, None] * ab[None, :]), axis=1)
    PL = np.stack([ax, s, z], 1).astype(np.float32)
    near_lip = (s > 4.6) & (s < 6.8) & (ax > 0.3) & (ax < 2.1)
    idx = np.nonzero(near_lip)[0]
    if len(idx):
        TI, TO, BO, BI = O.lip_TI(), O.lip_TO(), O.lip_BO(), O.lip_BI()
        f = lambda p: (p[0], p[1], p[2])
        d = np.minimum.reduce([seg_dist(PL[idx], f(TI), f(TO)), seg_dist(PL[idx], f(TO), f(BO)),
                               seg_dist(PL[idx], f(BO), f(BI)), seg_dist(PL[idx], f(BI), f(TI))])
        ram[idx] = 1 - smoothstep(0.075, 0.11, d)
    inc = (s > O.S_CAN0 - 0.1) & (s < O.S_CAN1 + 0.1) & (z > 0.2)
    idx = np.nonzero(inc)[0]
    sill = np.zeros(M, np.float32)
    if len(idx):
        ss = np.clip(s[idx], O.S_CAN0, O.S_CAN1)
        grid = np.linspace(O.S_CAN0, O.S_CAN1, 200)
        cx = np.interp(ss, grid, [O.can_x(t) for t in grid])
        cz = np.interp(ss, grid, [O.can_zs(t) for t in grid])
        dd = np.hypot(ax[idx] - cx, z[idx] - cz)
        sill[idx] = np.clip(1 - np.abs(dd - 0.07) / 0.026, 0, 1)
    radome = s < 2.32 + 0.06 * np.abs(np.sin(ax * 18 + z * 18))

    # ---------------- colours (linear)
    # two-tone grey as in the daylight photos of ref/SOURCES.json (rear_top_477, q34_low_220606, side_langley,
    # top_refuel_140807): a bluish mid grey, darker patches, lighter edges. Read off the photographs by eye, not a paint
    # standard; in the game's warm low sun the former, darker grey came out olive.
    c_base = srgb_to_lin(np.array([140, 148, 159]) / 255.0)
    c_alt = srgb_to_lin(np.array([103, 111, 123]) / 255.0)
    camo = fbm(P * np.array([0.35, 0.28, 0.35]) + 3.1, 3)
    camo = smoothstep(0.46, 0.54, camo)
    base = c_base[None, :] * (1 - 0.82 * camo[:, None]) + c_alt[None, :] * 0.82 * camo[:, None]
    tnorm = (tone - 128) / 127.0
    in_panel = np.abs(tone - 128) > 0.5
    base *= (1 + 0.24 * tnorm * in_panel)[:, None]
    # deliberate coating zones: lighter RAM edges / darker fin centres
    sh = (shade - 128) / 127.0
    lighter = srgb_to_lin(np.array([165, 173, 183]) / 255.0)
    darker = srgb_to_lin(np.array([84, 91, 102]) / 255.0)
    base = np.where(sh[:, None] > 0, base * (1 - sh[:, None] * 1.4).clip(0, 1) + lighter[None, :] * (sh[:, None] * 1.4).clip(0, 1),
                    base * (1 + sh[:, None] * 1.6).clip(0, 1) + darker[None, :] * (-sh[:, None] * 1.6).clip(0, 1))
    ramc = srgb_to_lin(np.array([160, 168, 178]) / 255.0)
    rr = ram * 0.94
    base = base * (1 - rr[:, None]) + ramc[None, :] * rr[:, None]
    base = np.where(radome[:, None], base * 0.96, base)
    tape_col = srgb_to_lin(np.array([166, 174, 184]) / 255.0)
    # The forward seam tape follows the local camouflage. Limit its peak sRGB contrast
    # to 13%, including where the tape and the thin surround of the canopy coincide.
    fore = 1 - smoothstep(O.S_CAN1, O.S_CAN1 + 0.20, s)
    tt = tape * 0.6 * (1 - fore)
    base = base * (1 - tt[:, None]) + tape_col[None, :] * tt[:, None]
    forward_tape = (np.maximum(tape * fore, sill))[:, None]
    base += forward_tape * (srgb_to_lin(lin_to_srgb(base) * 1.13) - base)
    line *= 1 - 0.75 * fore
    base *= (1 - 0.70 * np.clip(line, 0, 1))[:, None]
    grime = fbm(P * 1.3 + 11.0, 4)
    base *= (0.96 + 0.08 * grime)[:, None]
    fine = vnoise(P * 22.0)
    base *= (0.985 + 0.03 * fine)[:, None]
    streak = fbm(np.stack([x * 5.0, s * 0.45, z * 5.0], 1) + 5.0, 3)
    base *= (1 - 0.065 * smoothstep(0.55, 0.8, streak))[:, None]
    lower = smoothstep(-0.2, -0.9, nz)
    base *= (1 - 0.06 * lower * fbm(P * 2.5, 3))[:, None]
    heat = smoothstep(14.9, 15.6, s) * (ax < 1.3)
    heat_col = srgb_to_lin(np.array([92, 90, 88]) / 255.0)
    hmix = (0.4 * heat * (0.7 + 0.3 * fbm(P * 3.0, 3)))[:, None]
    base = base * (1 - hmix) + heat_col[None, :] * hmix
    mcol = srgb_to_lin(mark[:, :3])
    ma = mark[:, 3:4]
    base = base * (1 - ma) + mcol * ma
    skin = C < 0.2
    dark = (C >= 0.2) & (C < 0.4)
    hot = (C >= 0.4) & (C < 0.6)
    bay = (C >= 0.6) & (C < 0.8)
    window = C >= 0.8
    # Heat shields (ref/rear_nozzles_siaf.jpg). Inner faces of the flaps: brown-grey sheet, long rusty streaks along the
    # flow, soot towards the throat, a dark gap round the edge of the sheet. Side walls: paler sheet with rows of small holes.
    hot_col = srgb_to_lin(np.array([108, 99, 90]) / 255.0) * (0.80 + 0.40 * fbm(P * np.array([6.0, 1.2, 6.0]) + 2.0, 3))[:, None]
    lane = fbm(np.stack([x * 17.0, s * 0.7, z * 17.0], 1) + 9.0, 3)
    rust = (0.55 * smoothstep(0.55, 0.72, lane))[:, None]
    hot_col = hot_col * (1 - rust) + srgb_to_lin(np.array([134, 98, 70]) / 255.0)[None, :] * rust
    wall = hot & (np.abs(nx) > 0.5) & (s > 15) & (s < 16.6) & (np.abs(np.abs(ax - A_NOZ_XC) - A_HW) < 0.09)
    pale = srgb_to_lin(np.array([150, 140, 127]) / 255.0) * (0.84 + 0.32 * fbm(P * 5.0 + 4.0, 3))[:, None]
    hot_col = np.where(wall[:, None], pale, hot_col)
    row = np.floor(s / 0.024)
    hole = np.hypot((s / 0.024) % 1.0 - 0.5, (z / 0.024 + 0.5 * (row % 2)) % 1.0 - 0.5)
    hot_col = np.where((wall & (hole < 0.24))[:, None], hot_col * 0.42, hot_col)
    soot = (1 - smoothstep(15.6, 16.5, s)) * (0.55 + 0.6 * fbm(P * 3.4 + 1.0, 3))
    hot_col = hot_col * (1 - np.clip(soot, 0, 0.86))[:, None]
    flap = hot & (np.abs(nz) > 0.8) & (s > 15)
    across = np.abs(ax - A_NOZ_XC)
    point = np.where(nz < 0, A_UF[0] + (A_UF[1] - A_UF[2]) * (1 - across / A_HW), A_LF[0] + (A_LF[1] - A_LF[2]) * (1 - across / A_HW))
    rim = np.minimum(A_HW - across, (point - s) * 0.76)
    gap = flap & (np.abs(rim - 0.030) < 0.0045)
    hot_col = np.where(gap[:, None], hot_col * 0.22, hot_col)
    hot_col = np.where((flap & (rim < 0.026))[:, None], srgb_to_lin(np.array([96, 96, 98]) / 255.0)[None, :], hot_col)
    hot_col = np.where((hot & (s > 16.0) & ~flap & ~wall)[:, None], srgb_to_lin(np.array([88, 86, 84]) / 255.0)[None, :], hot_col)   # edges of the plates
    near = srgb_to_lin(np.array([70, 74, 80]) / 255.0)
    hot_col = np.where((s < 15)[:, None], near[None, :], hot_col)          # (air-data vanes on the nose)
    base = np.where(hot[:, None], hot_col, base)
    base = np.where(dark[:, None], srgb_to_lin(np.array([14, 14, 15]) / 255.0)[None, :], base)
    bay_col = srgb_to_lin(np.array([196, 198, 192]) / 255.0) * (0.93 + 0.1 * fbm(P * 3.0, 2))[:, None]
    base = np.where(bay[:, None], bay_col, base)
    # The intake duct is dark right behind the lip in every photograph (front_close, front_34_ground_kentucky): hardly any
    # daylight gets in, and the renderer has no light that knows it. So the skin's grey ends within half a metre of the lip.
    ti, to, bi = (np.asarray(f(), np.float32) for f in (O.lip_TI, O.lip_TO, O.lip_BI))
    plane = np.cross(to - ti, bi - ti)
    plane *= np.sign(plane[1]) / np.linalg.norm(plane)
    depth = (PL - ti) @ plane
    into = smoothstep(-0.02, 0.50, depth)[:, None]
    duct_col = ramc[None, :] * 0.60 * (1 - into) ** 2 + srgb_to_lin([0.085, 0.09, 0.095])[None, :] * into
    base = np.where(((C > 0.30) & dark)[:, None], duct_col, base)
    base = np.where(window[:, None], srgb_to_lin([0.19, 0.23, 0.23]), base)
    aoe = np.clip(A, 0, 1)
    occl = np.where(bay | dark, 0.25 + 0.75 * aoe, 0.62 + 0.38 * aoe)
    occl = np.where(hot, 0.62 + 0.38 * aoe, occl)
    # Leave directional shadows to the renderer. Pack contact occlusion in the ORM red channel.
    base *= (0.9 + 0.1 * occl[:, None])

    # ---------------- roughness / metallic (Have Glass V: metallic flake sheen; RAM edges and tape duller)
    rough = 0.52 + 0.035 * (grime - 0.5) + 0.065 * tnorm * in_panel
    metal = np.full(M, 0.21, np.float32)
    lit = np.clip(sh, 0, 1)
    rough = rough + 0.18 * lit + 0.15 * rr + 0.1 * tt
    metal = metal * (1 - 0.7 * lit) * (1 - 0.7 * rr) * (1 - 0.5 * tt)
    metal = np.where(sh < -0.1, 0.12, metal)
    rough = rough * (1 - ma[:, 0]) + 0.55 * ma[:, 0]
    metal = metal * (1 - ma[:, 0]) + 0.1 * ma[:, 0]
    rough = np.where(hot, 0.50 + 0.14 * fbm(P * 5.0, 2), rough)
    metal = np.where(hot, 0.55, metal)
    rough = np.where(bay, 0.6, rough)
    metal = np.where(bay, 0.0, metal)
    rough = np.where(dark, 0.8, rough)
    metal = np.where(dark, 0.0, metal)
    rough = np.where(window, 0.23, rough)
    metal = np.where(window, 0.26, metal)
    orm = np.stack((occl, rough, metal), axis=-1).clip(0, 1)
    # The shallow shoulder seam, fastener countersinks and the outer tape share their position across all maps.
    relief = np.where(skin, -line + 0.12 * tape, 0).astype(np.float32)
    return lin_to_srgb(base), orm, relief


def main(cache, src, out):
    t0 = time.time()
    def load(name):
        return np.load(os.path.join(cache, name + '.npy'), mmap_mode='r')
    pos, nrm, cls, ao = (load(n) for n in ('pos', 'nrm', 'cls', 'ao'))
    H, W = pos.shape[:2]
    mask = pos[..., 3] > 0.5
    # Extrude the nearest covered AO before upscaling so light never bleeds from an empty island.
    ao_mask = ao[..., 3] > 0.5
    near = ndimage.distance_transform_edt(~ao_mask, return_distances=False, return_indices=True)
    ao_plane = ndimage.gaussian_filter(ao[near[0], near[1], 0].astype(np.float32), 0.75)
    ao_plane = ndimage.zoom(ao_plane, (H / ao.shape[0], W / ao.shape[1]), order=1)
    with open(os.path.join(src, 'views.json')) as fp:
        meta = json.load(fp)
    views = {n: ViewImg(src, n, meta) for n in meta}
    color = np.zeros((H, W, 3), np.uint8)
    cycles_color = np.zeros_like(color)
    orm = np.zeros_like(color)
    height = np.zeros((H, W), np.float32)
    for start in range(0, H, 64):
        y, x = np.nonzero(mask[start:start+64])
        y += start
        if not len(x):
            continue
        P = pos[y, x, :3] * POS_SCALE - POS_OFF
        N = nrm[y, x, :3].astype(np.float32) * 2 - 1
        N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-6
        C = cls[y * cls.shape[0] // H, x * cls.shape[1] // W, 0].astype(np.float32)
        rgb, data, relief = shade_texels(P, N, C, ao_plane[y, x], views)
        cycles_color[y, x] = np.rint(255 * rgb).astype(np.uint8)
        color[y, x] = np.rint(255 * rgb).astype(np.uint8)
        orm[y, x] = np.rint(255 * data).astype(np.uint8)
        height[y, x] = relief
    nearest = ndimage.distance_transform_edt(~mask, return_distances=False, return_indices=True)
    yy, xx = nearest
    Image.fromarray(np.flipud(color[yy, xx])).save(os.path.join(out, 'f22_basecolor.jpg'), quality=94, subsampling=0)
    Image.fromarray(np.flipud(cycles_color[yy, xx])).save(os.path.join(out, 'f22_basecolor_cycles.jpg'), quality=94, subsampling=0)
    Image.fromarray(np.flipud(orm[yy, xx])).save(os.path.join(out, 'f22_metalrough.png'))
    gy, gx = np.gradient(ndimage.gaussian_filter(height[yy, xx], 0.72))
    normal = np.stack((-gx * 1.25, -gy * 1.25, np.ones_like(gx)), axis=-1)
    normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
    encoded = np.rint((normal * 0.5 + 0.5) * 255).astype(np.uint8)
    Image.fromarray(np.flipud(encoded)).save(os.path.join(out, 'f22_normal.png'))
    print(f'{W}x{H} atlas, coverage {mask.mean():.1%}, written in {time.time() - t0:.1f}s')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], sys.argv[3])
