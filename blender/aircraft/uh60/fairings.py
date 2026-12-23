"""Painted add-ons of the UH-60M airframe (G frame): fixed-provision fairings for the external stores support (upper pod,
door-post column), shock-strut and drag-beam fairings, cabin-door rail cover and sill, engine-inlet bullet fairings,
windscreen frames, tail-gearbox fairing, drive-shaft cover boxes, sensor pedestal, wedge antennas.

They all carry the material 'hull': one texture atlas and one paint with the skin (a livery covers them too)."""
import math
import numpy as np
from mathutils import Matrix
from lib import (new_mesh_obj, prim_cylinder, prim_tube, prim_rbox, transform_verts, loft_rings, join, pchip)
import hull
import outlines as OL


def rrect(x0, x1, z0, z1, r, n=5):
    """Rounded rectangle in (x, z), counter-clockwise from the lower right corner."""
    r = min(r, 0.499 * (x1 - x0), 0.499 * (z1 - z0))
    out = []
    for cx, cz, a0 in ((x1 - r, z0 + r, -90), (x1 - r, z1 - r, 0), (x0 + r, z1 - r, 90), (x0 + r, z0 + r, 180)):
        for k in range(n + 1):
            a = math.radians(a0 + 90 * k / n)
            out.append((cx + r * math.cos(a), cz + r * math.sin(a)))
    return out


def loft_y(name, stations, side, mat, n=5, sharp=35, cap='fan'):
    """Loft of rounded rectangles along y. stations: (y, x0, x1, z0, z1, r), x for the right side."""
    rings = [np.array([(side * x, y, z) for x, z in rrect(x0, x1, z0, z1, r, n)]) for y, x0, x1, z0, z1, r in stations]
    v, f = loft_rings(rings, cap_start=cap, cap_end=cap)
    return new_mesh_obj(name, v, f, mat, smooth=True, sharp_deg=sharp)


def smooth_stations(keys, n):
    """Monotone interpolation of loft stations (y falling)."""
    K = np.array(keys, float)
    t = np.linspace(0, 1, n)
    s = np.concatenate([[0], np.cumsum(np.abs(np.diff(K[:, 0])) + 1e-6)])
    s /= s[-1]
    return np.stack([pchip(s, K[:, k], t) for k in range(K.shape[1])], 1)


# ------------------------------------------------------------------------------------------------ windscreen frames
def ws_frame(name, outer, inner, side, mat, t=0.007, bev=0.003):
    """Flat riveted frame of one pane: from its glass edge (inner) to the post / pillar lines (outer), t metres proud."""
    from openings import ws_point
    from openings import subdivided
    I = np.array(subdivided(inner, 0.06), float)
    c = I.mean(0)
    O = np.array(outer, float)
    out = []                                      # the outer line, met by rays from the centre through the inner points
    for p in I:
        d = p - c
        best = None
        for k in range(len(O)):
            a, b = O[k], O[(k + 1) % len(O)]
            e = b - a
            den = d[0] * e[1] - d[1] * e[0]
            if abs(den) < 1e-12:
                continue
            s = ((a[0] - c[0]) * e[1] - (a[1] - c[1]) * e[0]) / den
            u = ((a[0] - c[0]) * d[1] - (a[1] - c[1]) * d[0]) / den
            if s > 0 and -1e-6 <= u <= 1 + 1e-6 and (best is None or s > best):
                best = s
        out.append(c + d * (best if best else 1.05))
    out = np.array(out)
    L = np.linalg.norm(I - out, axis=1)[:, None]
    rings = []
    for P0, h in ((out, -0.012), (out, t - bev), (out + (I - out) / L * bev, t), (I + (out - I) / L * bev, t), (I, t - bev), (I, -0.022)):
        rings.append(np.array([ws_point(a, b, side, h) for a, b in P0]))
    v, f = loft_rings(rings)
    return new_mesh_obj(name, v, f, mat, smooth=True, sharp_deg=30)


def _ws(a, b, side, t):
    from openings import ws_point
    return ws_point(a, b, side, t)


def windscreen_frames(mat):
    out = []
    # the outer lines follow the creases of the skin: post, nose line, A pillar, brow
    xs = np.linspace(0.22, 0.82, 25)
    fit = np.polyfit(xs, [hull.base_crease_z(x) for x in xs], 4)           # one sweeping sill along the nose
    base = [(x, float(np.polyval(fit, x)) - 0.018) for x in np.linspace(0.26, 0.84, 9)]
    side_o = [(hull.WS_X + 0.002, base[0][1] + 0.004)] + base + [
        (0.905, 1.432), (0.936, 1.475), (0.940, 1.60), (0.938, 1.74), (0.936, 1.87), (0.914, 1.975), (0.868, 2.052), (0.50, 2.066), (hull.WS_X + 0.002, 2.062)]
    for s in (1, -1):
        o, i = side_o, list(OL.WS_PANE)
        if s < 0:
            o, i = [(-a, b) for a, b in o][::-1], [(-a, b) for a, b in i][::-1]
        out.append(ws_frame(f'_wf{s}', o, i, s, mat))
    # flashing along the sill: from the frames down on to the nose, over the uneven line where the skin meets the panes
    x = np.linspace(-0.85, 0.85, 71)
    ax = np.maximum(np.abs(x), 0.06)
    ys = []
    for a in ax:                                                            # foot of the panes (the skin's own crease)
        y = 4.02
        while y > 3.45 and hull.roof_at(round(y, 2), a) - float(hull.windscreen_z(a, round(y, 2))) > 1e-3:
            y -= 0.01
        ys.append(y)
    ys = np.convolve(np.pad(ys, 5, mode='edge'), np.ones(11) / 11, 'valid')
    end = np.clip((0.85 - np.abs(x)) / 0.05, 0.15, 1)
    rows = []
    for k, (a, y, e) in enumerate(zip(x, ys, end)):
        side = 0 if abs(a) < hull.WS_X else int(math.copysign(1, a))
        z0 = float(hull.windscreen_z(abs(a), y - 0.034))
        up = np.array(_ws(a, z0, side, 0.0095))
        nose = [np.array([a, y + d, hull.roof_at(y + d, abs(a))]) for d in (0.010, 0.048)]
        n = np.cross(nose[1] - nose[0], [1.0, 0, (hull.roof_at(y + 0.03, abs(a) + 0.01) - hull.roof_at(y + 0.03, abs(a) - 0.01)) / 0.02 * math.copysign(1, a)])
        n = n / np.linalg.norm(n) * (1 if n[2] > 0 else -1)
        lo = nose[1] + n * 0.004
        mid = (up + lo) / 2 + n * -0.004 * e
        rows.append([np.array(_ws(a, z0 + 0.004, side, -0.006)), up, mid, lo, nose[1] + n * -0.010 + (nose[1] - nose[0]) * 0.1])
    rows = np.array(rows)                                                   # [x][5][3]
    v = rows.reshape(-1, 3)
    f = [(i * 5 + j, (i + 1) * 5 + j, (i + 1) * 5 + j + 1, i * 5 + j + 1) for i in range(len(x) - 1) for j in range(4)]
    ob = new_mesh_obj('_sill', v, f, mat, smooth=True, sharp_deg=40)
    out.append(ob)
    X = hull.WS_X - 0.002
    zb = hull.base_crease_z(0.05) - 0.008
    out.append(ws_frame('_wfc', [(-X, zb), (X, zb), (X, 2.060), (-X, 2.060)], list(OL.WS_CENTER), 0, mat))
    return out


# ------------------------------------------------------------------------------------------------ side fairings
def stores_fairing(s, mat):
    """Fixed provisions of the external stores support: a long pod with flat faces at the roof edge, flowing down into the
    column between the gunner's windows and the cabin door."""
    pod = smooth_stations([(1.75, 0.98, 1.18, 1.990, 2.095, 0.04), (1.71, 0.96, 1.290, 1.962, 2.130, 0.060), (1.60, 0.94, 1.352, 1.938, 2.158, 0.070),
                           (1.38, 0.94, 1.390, 1.926, 2.172, 0.072), (1.05, 0.94, 1.400, 1.922, 2.176, 0.072), (0.86, 0.94, 1.392, 1.926, 2.170, 0.072),
                           (0.765, 0.96, 1.350, 1.946, 2.148, 0.065), (0.73, 0.98, 1.260, 1.985, 2.105, 0.045)], 17)
    pod = loft_y('_esss', pod, s, mat, n=5, sharp=45)
    # column: sections along z (width in y, depth out of the skin), flaring into the pod above and the strut housings below
    rings = []
    for z, ya, yb, d in ((2.02, 0.80, 1.66, 0.205), (1.955, 0.815, 1.60, 0.175), (1.90, 0.845, 1.50, 0.128), (1.82, 0.875, 1.36, 0.076),
                         (1.70, 0.885, 1.285, 0.046), (1.50, 0.885, 1.270, 0.034), (1.30, 0.885, 1.270, 0.034), (1.18, 0.880, 1.285, 0.044),
                         (1.08, 0.870, 1.330, 0.075)):
        r = 0.022
        ring = []
        for y, k in ((ya, -0.5), (ya + 0.004, 0.55), (ya + r, 1.0), ((ya + yb) / 2, 1.0), (yb - r, 1.0), (yb - 0.004, 0.55), (yb, -0.5)):
            ring.append((s * (hull.fuse_halfwidth_at(y, z) + d * k), y, z))
        rings.append(np.array(ring))
    v, f = loft_rings(rings, cap_start='ngon', cap_end='ngon')
    return [pod, new_mesh_obj('_col', v, f, mat, smooth=True, sharp_deg=38)]


def strut_fairing(s, mat):
    """Housings around the head of the main-gear shock strut: two lobes joined over the strut, each running down the side as
    a skirt that dies out in the skin, so that the strut stands in an arch."""
    parts = []
    # lobes and skirts, sections along z: (z, y aft, y forward, depth)
    for keys in (((1.175, 1.245, 1.33, 0.010), (1.15, 1.235, 1.41, 0.070), (1.10, 1.230, 1.475, 0.135), (1.03, 1.228, 1.51, 0.172), (0.96, 1.230, 1.515, 0.178),
                  (0.90, 1.245, 1.510, 0.150), (0.84, 1.285, 1.515, 0.100), (0.77, 1.350, 1.555, 0.064), (0.69, 1.430, 1.625, 0.042), (0.61, 1.530, 1.72, 0.024), (0.54, 1.66, 1.84, 0.004)),
                 ((1.165, 1.05, 1.135, 0.010), (1.14, 0.965, 1.155, 0.070), (1.09, 0.905, 1.165, 0.140), (1.02, 0.880, 1.170, 0.180), (0.95, 0.878, 1.165, 0.185),
                  (0.89, 0.885, 1.140, 0.158), (0.82, 0.895, 1.080, 0.108), (0.74, 0.900, 1.035, 0.074), (0.66, 0.905, 1.010, 0.052), (0.58, 0.908, 0.99, 0.030))):
        rings = []
        for z, ya, yb, d in keys:
            ring = []
            ym, h = (ya + yb) / 2, (yb - ya) / 2
            for a in np.linspace(0, math.pi, 13):
                c, sn = math.cos(a), math.sin(a)
                y = ym - h * math.copysign(abs(c) ** 0.72, c)
                ring.append((s * (hull.fuse_halfwidth_at(y, z) - 0.02 + (d + 0.02) * sn ** 0.62), y, z))
            ring.append((s * (hull.fuse_halfwidth_at(ym, z) - 0.05), ym, z))
            rings.append(np.array(ring))
        v, f = loft_rings(rings, cap_start='ngon', cap_end='ngon')
        parts.append(new_mesh_obj('_strf', v, f, mat, smooth=True, sharp_deg=60))
    # bridge over the strut's head
    v, f = prim_rbox((0.17, 0.16, 0.12), (s * (hull.fuse_halfwidth_at(1.2, 1.06) + 0.055), 1.20, 1.055), r=0.045, n=3)
    parts.append(new_mesh_obj('_strb', v, f, mat, smooth=True, sharp_deg=50))
    return parts


def drag_beam_fairing(s, mat):
    """Drum across the drag-beam pivot, low on the side under the crew door: blunt and rounded in front, falling away aft to
    the beam, with a flat outboard end; carries the position light."""
    prof = OL.rounded_poly([(2.955, 0.600), (2.930, 0.775), (2.76, 0.812), (2.52, 0.800), (2.02, 0.660), (1.905, 0.590), (1.905, 0.487), (2.10, 0.468), (2.80, 0.456), (2.935, 0.475)],
                           [0.10, 0.10, 0.12, 0.16, 0.10, 0.05, 0.045, 0.05, 0.06, 0.07], 4)
    P = np.array(prof)
    c = np.array([2.42, 0.60])
    rings = []
    for x, k in ((0.84, 0.94), (1.00, 1.0), (1.355, 1.0), (1.374, 0.990), (1.384, 0.968), (1.386, 0.94)):
        q = c + (P - c) * k if k >= 0.985 else P - (P - c) / np.linalg.norm(P - c, axis=1)[:, None] * (1 - k) * 0.42
        rings.append(np.array([(s * x, y, z) for y, z in q]))
    v, f = loft_rings(rings, cap_start='ngon', cap_end='ngon')
    a = new_mesh_obj('_dbf', v, f, mat, smooth=True, sharp_deg=28)
    v, f = prim_rbox((0.030, 0.17, 0.095), (s * 1.386, 2.16, 0.590), r=0.013, n=2)            # light housing
    b = new_mesh_obj('_dbh', v, f, mat, smooth=True, sharp_deg=35)
    v, f = prim_rbox((0.020, 0.115, 0.165), (s * 1.386, 2.77, 0.640), r=0.009, n=1)            # formation-light plate
    return [a, b, new_mesh_obj('_dbp', v, f, mat, smooth=True, sharp_deg=30)]


def ledges(s, mat):
    """Flanged gutter over the gunner's windows from the pod to the crew door, frame strips of the gunner's window bay."""
    out = []
    rings = []
    for y, d in ((2.70, 0.004), (2.665, 0.040), (2.60, 0.056), (2.20, 0.058), (1.70, 0.058)):
        z0, z1 = 2.030, 2.078
        ring = []
        for z, k in ((z0, -0.4), (z0, 0.94), (z0 + 0.006, 1.0), (z1 - 0.006, 1.0), (z1, 0.94), (z1 + 0.012, -0.4)):
            ring.append((s * (hull.fuse_halfwidth_at(y, z) + d * k), y, z))
        rings.append(np.array(ring))
    v, f = loft_rings(rings, cap_start='ngon', cap_end='ngon')
    out.append(new_mesh_obj('_gut', v, f, mat, smooth=True, sharp_deg=32))
    rings = []
    for y, d in ((2.76, 0.003), (2.72, 0.020), (2.10, 0.022), (1.29, 0.022)):
        ring = []
        for z, k in ((1.118, -0.5), (1.120, 0.9), (1.125, 1.0), (1.143, 1.0), (1.148, 0.9), (1.150, -0.5)):
            ring.append((s * (hull.fuse_halfwidth_at(y, z) + d * k), y, z))
        rings.append(np.array(ring))
    v, f = loft_rings(rings, cap_start='ngon', cap_end='ngon')
    out.append(new_mesh_obj('_gut2', v, f, mat, smooth=True, sharp_deg=32))
    return out


def rail_fairings(s, mat):
    """Cover of the upper cabin-door rail along the roof edge (it ends aft in a flat flared tip) and the riveted sill below."""
    rings = []
    for y, d, zt, zb in ((0.80, 0.060, 2.100, 2.012), (0.55, 0.062, 2.098, 2.010), (-0.60, 0.062, 2.098, 2.010), (-1.45, 0.062, 2.094, 2.008),
                         (-1.75, 0.085, 2.090, 2.002), (-2.02, 0.100, 2.074, 2.000), (-2.22, 0.075, 2.052, 2.004), (-2.36, 0.012, 2.030, 2.008)):
        ring = []
        for z, k in ((zb, -0.35), (zb - 0.002, 0.92), (zb + 0.010, 1.0), (zb + 0.45 * (zt - zb), 1.0), (zt - 0.012, 0.72), (zt + 0.030, -0.2)):
            ring.append((s * (hull.fuse_halfwidth_at(y, z) + d * k), y, z))
        rings.append(np.array(ring))
    v, f = loft_rings(rings, cap_start='ngon', cap_end='ngon')
    top = new_mesh_obj('_railc', v, f, mat, smooth=True, sharp_deg=32)
    rings = []
    for y, d in ((0.88, 0.030), (0.80, 0.046), (-0.92, 0.046), (-2.45, 0.046), (-2.72, 0.022)):
        ring = []
        for z, k in ((0.528, -0.4), (0.532, 0.86), (0.540, 1.0), (0.566, 1.0), (0.573, 0.86), (0.575, -0.4)):
            ring.append((s * (hull.fuse_halfwidth_at(y, z) + d * k), y, z))
        rings.append(np.array(ring))
    v, f = loft_rings(rings, cap_start='ngon', cap_end='ngon')
    return [top, new_mesh_obj('_sill', v, f, mat, smooth=True, sharp_deg=32)]


def inlet_fairings(s, mat):
    """Bullet over the engine's drive shaft in front of each inlet, and the support deck under the cowlings."""
    prof = [(0.005, 0.86), (0.070, 0.845), (0.112, 0.80), (0.138, 0.735), (0.150, 0.65), (0.152, 0.55), (0.150, 0.38), (0.142, 0.20)]
    rings = []
    a = np.linspace(0, 2 * math.pi, 22, endpoint=False)
    for r, y in prof:
        rings.append(np.stack([s * (0.715 + r * 1.02 * np.cos(a)), np.full(22, y), 2.435 + r * 1.12 * np.sin(a)], 1))
    v, f = loft_rings(rings, cap_start='fan', cap_end='fan')
    bullet = new_mesh_obj('_bullet', v, f, mat, smooth=True, sharp_deg=60)
    # deck: a flat shelf from the pylon foot out over the roof edge; the cowl rests on it
    rings = []
    for y, x1 in ((0.98, 0.98), (0.80, 1.045), (0.30, 1.075), (-0.60, 1.075), (-1.30, 1.075), (-1.62, 1.040), (-1.90, 0.985)):
        zr = hull.roof_at(y, x1)
        z1 = max(zr + 0.012, 2.095)
        rings.append(np.array([(s * 0.50, y, 2.18), (s * (x1 - 0.004), y, zr - 0.05), (s * x1, y, z1 - 0.014), (s * (x1 - 0.012), y, z1),
                               (s * 0.80, y, z1 + 0.055), (s * 0.50, y, z1 + 0.10)]))
    v, f = loft_rings(rings, cap_start='ngon', cap_end='ngon')
    return [bullet, new_mesh_obj('_deck', v, f, mat, smooth=True, sharp_deg=32)]


# ------------------------------------------------------------------------------------------------ roof, boom and tail
SENSOR_Z = (2.30, 2.62)


def revolve(name, prof, center, mat, n=32, a0=0.0, sharp=40, k=1.0):
    """Stack of rings (radius, height) about a vertical axis."""
    a = np.linspace(0, 2 * math.pi, n, endpoint=False) + a0
    rings = [np.stack([center[0] + r * k * np.cos(a), center[1] + r * k * np.sin(a), np.full(n, center[2] + h)], 1) for r, h in prof]
    v, f = loft_rings(rings, cap_start='fan', cap_end='fan')
    return new_mesh_obj(name, v, f, mat, smooth=True, sharp_deg=sharp)


def gearbox_ring(u, a, out=0.0):
    """Points on the tail gearbox fairing (an egg, u = 0 blunt front .. 1 aft end) at the angles a, `out` metres off its skin."""
    t = math.acos(1 - 2 * u)
    k = max(0.02, math.sin(t) ** 0.92 * (1.0 + 0.16 * math.cos(t)))
    a = np.asarray(a, float)
    return np.stack([-0.115 + (0.250 * k + out) * np.cos(a), np.full(len(a), -9.33 - 0.80 * u),
                     3.475 - 0.02 * u + ((0.285 - 0.03 * u) * k + out) * np.sin(a)], 1)


def top_fairings(mat):
    # octagonal sensor pedestal on the aft deck (no turret fitted), mast collar on the transmission fairing
    objs = [revolve('_ped', [(0.255, 0.0), (0.255, 0.018), (0.190, 0.026), (0.158, 0.150), (0.150, 0.158), (0.122, 0.160), (0.116, 0.120)],
                    (0, -1.50, 2.700), mat, n=8, a0=math.pi / 8, sharp=20, k=1.08),
            revolve('_boot', [(0.500, -0.030), (0.492, 0.004), (0.470, 0.022), (0.430, 0.030), (0.405, 0.028), (0.398, 0.018), (0.396, -0.020)], (0, 0.01, 2.755), mat, n=32)]
    # small boxes along the drive-shaft cover
    for y, L in ((-5.02, 0.17), (-5.62, 0.13), (-6.55, 0.13), (-7.28, 0.15)):
        zt = hull.shaft_top(y)
        v, f = prim_rbox((0.185, L, 0.075), (0, y, zt + 0.018), r=0.016, n=2)
        v = [(a * (1.0 if c < zt + 0.02 else 0.86), b, c) for a, b, c in v]
        objs.append(new_mesh_obj('_sbx', v, f, mat, smooth=True, sharp_deg=35))
    # tail gearbox fairing: an egg on the left shoulder of the pylon's tip, blunt end forward
    a = np.linspace(0, 2 * math.pi, 24, endpoint=False)
    rings = [gearbox_ring((1 - math.cos(t)) / 2, a) for t in np.linspace(0, math.pi, 15)]
    v, f = loft_rings(rings, cap_start='fan', cap_end='fan')
    objs.append(new_mesh_obj('_tgb', v, f, mat, smooth=True, sharp_deg=70))
    # output housing of the gearbox toward the tail rotor (right side, canted up)
    v, f = prim_cylinder(0.150, 0.118, 0.20, n=28, axis='X', center=(0, 0, 0))
    M = Matrix.Translation((0.02, -9.92, 3.40)) @ Matrix.Rotation(-math.radians(20), 4, 'Y')
    objs.append(new_mesh_obj('_tgo', transform_verts(v, M), f, mat, smooth=True, sharp_deg=40))
    v, f = prim_cylinder(0.060, 0.045, 0.10, n=18, center=(-0.115, -9.62, 3.72))          # beacon stand
    objs.append(new_mesh_obj('_bst', v, f, mat, smooth=True, sharp_deg=40))
    # sensor housings on both sides of the pylon's trailing edge, growing out of the skin
    for s in (1, -1):
        for z in SENSOR_Z:
            yt = hull.pylon_params(z)[1]
            rings = []
            a = np.linspace(0, 2 * math.pi, 16, endpoint=False)
            for dy, r, x in ((0.52, 0.010, 0.030), (0.44, 0.038, 0.034), (0.32, 0.064, 0.042), (0.12, 0.080, 0.056), (-0.030, 0.082, 0.064), (-0.052, 0.074, 0.066)):
                rings.append(np.stack([s * (x + r * np.cos(a)), np.full(16, yt + dy), z + r * np.sin(a)], 1))
            v, f = loft_rings(rings, cap_start='fan', cap_end='fan')
            objs.append(new_mesh_obj('_aft', v, f, mat, smooth=True, sharp_deg=50))
    # tail-wheel strut fairing under the cone
    rings = []
    a = np.linspace(0, math.pi, 13)
    for y, w, h in ((-6.45, 0.03, 0.005), (-6.62, 0.095, 0.050), (-6.82, 0.120, 0.095), (-7.02, 0.110, 0.100), (-7.22, 0.075, 0.060), (-7.38, 0.03, 0.01)):
        zb = hull.fuse_params(y)[0]
        low = np.stack([w * np.cos(a), np.full(13, y), zb + 0.03 - (h + 0.03) * np.sin(a)], 1)
        rings.append(np.concatenate([low, [[-w * 0.6, y, zb + 0.10], [w * 0.6, y, zb + 0.10]]]))
    v, f = loft_rings(rings, cap_start='fan', cap_end='fan')
    objs.append(new_mesh_obj('_twf', v, f, mat, smooth=True, sharp_deg=50))
    return objs


def plate(name, base, u, w, n, poly, thick, mat, bev=0.004):
    """Flat plate with chamfered edges: outline poly in the (u, w) plane at base, thick along n (centred)."""
    base, u, w, n = (np.asarray(a, float) for a in (base, u, w, n))
    P = np.array(poly, float)
    Q = np.array(OL.grow(poly, -bev), float)
    if len(Q) != len(P):
        Q = P * 0.97 + P.mean(0) * 0.03
    h = thick / 2
    rings = [np.array([base + u * a + w * b + n * t for a, b in R]) for R, t in ((Q, -h), (P, -h + bev * 0.7), (P, h - bev * 0.7), (Q, h))]
    v, f = loft_rings(rings, cap_start='ngon', cap_end='ngon')
    return new_mesh_obj(name, v, f, mat, smooth=True, sharp_deg=25)


def antennas(mat):
    """Painted blades: swept trapezoids with a foot plate, on the roof, the boom and the belly; wire cutters."""
    objs = []

    def blade(x, y, z, h, c0, c1, sweep, up=1, t=0.022):
        poly = [(c0 / 2, 0.0), (-c0 / 2, 0.0), (-c0 / 2 - sweep, h), (-c0 / 2 - sweep + c1, h)]
        objs.append(plate('_bl', (x, y, z), (0, 1, 0), (0, 0, up), (1, 0, 0), poly, t, mat))
        v, f = prim_rbox((0.075, c0 * 1.35, 0.016), (x, y, z), r=0.007, n=2)
        objs.append(new_mesh_obj('_blf', v, f, mat, smooth=True, sharp_deg=35))
    blade(0, -2.05, 2.672, 0.20, 0.13, 0.10, 0.03)                                  # aft deck
    blade(0, -4.42, 1.985, 0.26, 0.24, 0.12, 0.12)                                  # boom root
    blade(0, 2.62, hull.fuse_params(2.62)[0] + 0.004, 0.20, 0.24, 0.13, 0.10, up=-1)
    blade(0, -3.05, hull.fuse_params(-3.05)[0] + 0.004, 0.27, 0.27, 0.14, 0.13, up=-1)
    blade(0, -5.60, hull.fuse_params(-5.60)[0] + 0.004, 0.18, 0.18, 0.10, 0.08, up=-1)
    # upper wire cutter: a blade leaning forward on the transmission fairing with its brace, a lower one under the nose
    zc = hull.dog_params(0.92)[0]
    objs.append(plate('_wcu', (0, 0.92, zc - 0.01), (0, 1, 0), (0, 0, 1), (1, 0, 0),
                      [(0.13, 0.0), (-0.16, 0.0), (-0.10, 0.07), (0.30, 0.33), (0.34, 0.325), (0.16, 0.10)], 0.030, mat))
    v, f = prim_tube([(0, 0.98, zc + 0.14), (0, 0.42, 2.80)], 0.011, n=8)
    objs.append(new_mesh_obj('_wcb', v, f, mat, smooth=True))
    objs.append(plate('_wcl', (0, 3.62, hull.fuse_params(3.62)[0] + 0.01), (0, 1, 0), (0, 0, -1), (1, 0, 0),
                      [(0.14, 0.0), (-0.12, 0.0), (-0.07, 0.10), (0.24, 0.30), (0.28, 0.29), (0.15, 0.10)], 0.026, mat))
    return objs


HINGES = (0.985, 1.335)                          # crew door hinges, z


def door_fittings(s, mat):
    """Painted fittings of a crew door (G frame): two strap hinges, the turning handle, the rear latch plates."""
    from details import skin_frame
    import cplib
    out = []

    def add(vf, F, sharp=32):
        v, f = cplib.place(vf, F)
        out.append(new_mesh_obj('_df', v, f, mat, smooth=True, sharp_deg=sharp))
    a = -s                                                                  # local x runs aft on the right side
    for z in HINGES:
        F = skin_frame(3.50, z, s)
        add(prim_rbox((0.150, 0.052, 0.012), (a * -0.040, 0, 0.010), r=0.005, n=1), F)
        add(prim_rbox((0.040, 0.075, 0.016), (a * -0.020, -0.020, 0.012), r=0.005, n=1), F)
        add(prim_cylinder(0.013, 0.013, 0.060, n=12, axis='Y', center=(a * 0.045, -0.030, 0.016)), F)
    F = skin_frame(2.665, 1.225, s)
    add(prim_cylinder(0.024, 0.021, 0.018, n=18, center=(0, 0, 0.0)), F, 40)
    add(prim_rbox((0.125, 0.024, 0.016), (a * 0.045, 0, 0.024), r=0.007, n=2), F)
    for z in (1.12, 1.62):
        add(prim_rbox((0.016, 0.055, 0.010), (0, 0, 0.003), r=0.004, n=1), skin_frame(2.578, z, s))
    return out


def build_fairings(M, root):
    """All painted add-ons as one object 'fairings' (one draw)."""
    mat = M['hull']
    objs = windscreen_frames(mat)
    for s in (1, -1):
        objs += stores_fairing(s, mat) + strut_fairing(s, mat) + drag_beam_fairing(s, mat) + ledges(s, mat) + rail_fairings(s, mat) + inlet_fairings(s, mat)
    objs += top_fairings(mat) + antennas(mat)
    ob = join(objs, 'fairings')
    ob.parent = root
    return ob
