"""Wing: segmented fixed box + slats, Fowler flaps, spoilers, ailerons, sharklets and flap-track fairings.

Planform from the Airbus AC planform (digitized): LE(y) = 11.92 + 0.513 y, TE = 18.83 inboard of the kink
(y = 6.44), outboard TE sweep 0.306; tip (sharklet root) y = 16.30. Chord plane z(y) = -0.88 + (y-1.975) tan 5.1 deg.
All geometry is built for the right wing (+X) and mirrored.
"""
import math
import numpy as np
import bpy
from mathutils import Matrix, Vector
import geo
import layout as LY

# ------------------------------------------------------------------------------------------------ airfoil

def airfoil(x, tc):
    """Supercritical-like section, chord 1. Returns (z_upper, z_lower)."""
    x = np.clip(np.asarray(x, float), 0, 1)
    # thickness: NACA-like with a blunter nose and max thickness ~0.37c
    t = (0.2969 * np.sqrt(x) * 1.06 - 0.1260 * x - 0.3516 * x ** 2 + 0.2843 * x ** 3 - 0.1036 * x ** 4)
    t = t * (1 + 0.30 * x * (1 - x) * (x - 0.15))           # shift thickness aft
    t = t / 0.1001 * tc / 2 * 0.98 + 0.0012 * x               # small TE thickness
    # aft-loaded camber (supercritical): flat upper, cusped lower aft
    yc = 0.012 * np.sin(np.pi * x ** 1.25) + 0.010 * np.exp(-((x - 0.82) / 0.13) ** 2)
    zu = yc + t
    zl = yc - t * (1 - 0.18 * np.exp(-((x - 0.80) / 0.12) ** 2))
    return zu, zl


def chord_grid():
    """Global chord-fraction samples shared by all wing parts (so coincident rings weld)."""
    if geo.DETAIL < 0.6:
        return np.array([0.0, 0.006, 0.02, 0.045, 0.075, 0.12, 0.22, 0.35, 0.48, 0.62, 0.66, 0.70, 0.715, 0.72, 0.745,
                         0.757, 0.785, 0.835, 0.9, 1.0])
    b = np.r_[0.0, 0.0025, 0.006, 0.012, 0.02, 0.03, 0.045, 0.06, 0.08, 0.10, 0.12,
              np.linspace(0.15, 0.60, 14), 0.62, 0.66, 0.70, 0.72, 0.74, 0.76, 0.785, 0.80, 0.83, 0.86, 0.89,
              0.92, 0.95, 0.975, 1.0]
    return np.unique(np.round(b, 5))


XG = chord_grid()

# spanwise layout (right wing) — shared with textures.py
from wing_layout import (SLATS, FLAPS, SPOILERS, AILERON, FTF, XS, X_SP0, X_SP1, X_FL_LOW, X_SHROUD, X_AIL, X_LIP,  # noqa: E402
                         SWATCH, FTF_UV, warp, unwarp, sheet_u, sheet_v)
Y_ROOT = 1.25
Y_TIP = LY.WING['y_tip']


def wing_frame(y):
    """-> dict with LE station, chord, chord-plane z at quarter chord, twist (rad), tc, dihedral (rad)."""
    le = LY.wing_le(y)
    te = float(LY.wing_te(y))
    c = te - le
    return dict(y=y, le=le, c=c, zq=float(LY.wing_z(y)), tw=math.radians(float(LY.wing_twist(y))),
                tc=float(LY.wing_tc(y)), dh=math.radians(LY.WING['dihedral_deg']))


def pt(fr, x, zn):
    """World point of chord fraction x with normalized thickness offset zn (chord units) at span frame fr."""
    c = fr['c']
    s = fr['le'] + x * c
    dz = (0.25 - x) * c * math.sin(fr['tw']) + zn * c
    y = fr['y'] - math.sin(fr['dh']) * zn * c
    return np.array([y, geo.S_CG - s, fr['zq'] + dz * math.cos(fr['dh'])])


def surf(fr, x, upper=True, off=0.0):
    zu, zl = airfoil(x, fr['tc'])
    z = (zu if upper else zl) + off
    return pt(fr, x, z)


# ------------------------------------------------------------------------------------------------ sections

def xs_between(a, b, include=True):
    xs = XG[(XG > a + 1e-6) & (XG < b - 1e-6)]
    if include:
        xs = np.r_[a, xs, b]
    return xs


class Ring:
    """One closed section of a wing part, point by point in layout chord fractions (wing_layout.warp), with the place of every point
    on the wing sheet and the plain colour of the faces that are not skin (swatch: from this point to the next)."""

    def __init__(self, fr):
        self.fr, self.p, self.uv, self.sw = fr, [], [], []

    def foil(self, x):
        return airfoil(float(warp(self.fr['y'], x)), self.fr['tc'])

    def at(self, x, zn, up=True, sw=None):
        self.p.append(pt(self.fr, float(warp(self.fr['y'], min(max(x, 0.0), 1.0))) + (min(x, 0.0)), zn))
        self.uv.append((sheet_u(self.fr['y']), float(sheet_v(min(max(x, 0.0), 1.0), up))))
        self.sw.append(sw)

    def skin(self, xs, up, off=0.0, sw=None):
        for x in xs:
            self.at(x, float(self.foil(x)[0 if up else 1]) + off, up, sw)

    def last(self, sw):
        """Colour of the face from the point just added to the next one."""
        self.sw[-1] = sw


WALKWAY = (0.178, 0.588)


def fixed_ring(fr, xf_u, xf_l, xa_u, xa_l, n_nose=9, n_cove=7, bay=False):
    """Closed loop: upper TE-side (xa_u) -> front -> lower -> aft cove back to start.
    bay: in front of a flap. The lower skin runs on to X_LIP inside the stowed flap, and under a spoiler the cove ends
    in a floor below it, so that with the flaps out or the spoilers up there is structure and not a hole."""
    r = Ring(fr)
    # rows of points along the edges of the walkway's black limits: across tapering faces a painted line would wave
    r.skin(np.union1d(xs_between(xf_u, xa_u), [x + d for x in WALKWAY for d in (-0.005, 0.005) if geo.DETAIL >= 0.6])[::-1], True)
    if xf_u > 0:          # rounded nose hidden inside the slat
        r.last('grey')
        zu, zl = r.foil(xf_u)[0], r.foil(xf_l)[1]
        for k in range(1, n_nose - 1):
            a = math.pi * k / (n_nose - 1)
            r.at(xf_u + (xf_l - xf_u) * (1 - math.cos(a)) / 2 - 0.035 * math.sin(a), zu + (zl - zu) * (1 - math.cos(a)) / 2, True, 'grey')
    r.skin(xs_between(xf_l, xa_l)[1 if xf_u == 0 else 0:], False)      # (LE point shared)
    if xa_u < 0.999:      # cove back up to the upper surface
        r.last('edge')
        x_top, drop = xa_u, 0.004
        if bay:
            r.at(xa_l + 0.001, r.foil(xa_l)[1] + 0.006, False, 'primer')
            xa_l = X_LIP
            r.at(xa_l, r.foil(xa_l)[1] + 0.006, False, 'primer')
            if xa_u < X_SP1:
                x_top, drop = X_SP1 - 0.01, 0.018
        zl = r.foil(xa_l)[1] + (0.006 if bay else 0.0)
        zu = r.foil(x_top)[0] + 0.004 - drop
        if bay:
            n_cove = 5
        for k in range(1, n_cove - 1):
            t = k / (n_cove - 1)
            r.at(xa_l + (x_top - xa_l) * t ** 1.6 - 0.02 * math.sin(math.pi * t), zl + (zu - 0.004 - zl) * math.sin(t * math.pi / 2), False, 'primer')
        if x_top != xa_u:
            for x in (x_top, xa_u + 0.001):
                r.at(x, r.foil(x)[0] - drop, True, 'primer')
    else:
        r.last('edge')
    return r


def flap_ring(fr, x0, n_nose=11, tuck=0.013, x_show=0.86):
    """Flap: rounded bare metal nose at x0, upper surface tucked under the spoiler/shroud until x_show."""
    r = Ring(fr)
    xs = xs_between(x0 + 0.02, 1.0)
    for x in xs[::-1]:                                # upper from TE forward
        r.at(x, r.foil(x)[0] - tuck * (1 - geo.smoothstep(x_show - 0.05, x_show, x)), True, 'metal' if x < 0.79 else None)
    zu = r.foil(x0 + 0.02)[0] - tuck
    zl = r.foil(x0 + 0.02)[1] + 0.002
    for k in range(1, n_nose - 1):
        a = math.pi * k / (n_nose - 1)
        r.at(x0 + 0.02 - 0.02 * math.sin(a) * 1.6, zu + (zl - zu) * (1 - math.cos(a)) / 2, True, 'metal')
    for x in xs:
        r.at(x, r.foil(x)[1] + (0.002 if x < 0.73 else 0.0), False, 'metal' if x < X_FL_LOW - 0.006 else None)
    r.last('edge')
    return r


def aileron_ring(fr, x0=X_AIL, n_nose=9):
    r = Ring(fr)
    xs = xs_between(x0 + 0.012, 1.0)
    r.skin(xs[::-1], True, -0.001)
    r.last('grey')
    zu, zl = r.foil(x0 + 0.012)[0] - 0.001, r.foil(x0 + 0.012)[1] + 0.001
    for k in range(1, n_nose - 1):
        a = math.pi * k / (n_nose - 1)
        r.at(x0 + 0.012 - 0.018 * math.sin(a), zu + (zl - zu) * (1 - math.cos(a)) / 2, True, 'grey')
    r.skin(xs, False, 0.001)
    r.last('edge')
    return r


def slat_ring(fr, xs_u=XS, xs_l=0.075):
    """Slat: metal skin, hollow back with a light liner and the dark seal along its upper edge."""
    r = Ring(fr)
    r.skin(xs_between(0.0, xs_u)[::-1], True, 0.0008)
    r.skin(xs_between(0.0, xs_l)[1:], False, -0.0008)
    r.last('edge')
    zl, zu = r.foil(xs_l)[1], r.foil(xs_u)[0]
    for t, sw in ((0.10, 'grey'), (0.40, 'grey'), (0.72, 'dark')):      # concave back
        r.at(xs_l + (xs_u - xs_l) * t - 0.030 * math.sin(math.pi * t) ** 0.8, zl + (zu - zl) * t, True, sw)
    return r


def spoiler_ring(fr, x0=X_SP0, x1=X_SP1, thick=0.012):
    r = Ring(fr)
    xs = xs_between(x0, x1)
    r.skin(xs[::-1], True, 0.0007)
    r.last('edge')
    for x in xs:
        r.at(x, r.foil(x)[0] - thick * (1 - 0.8 * ((x - x0) / (x1 - x0)) ** 2), True, 'grey')
    r.last('edge')
    return r


def loft(name, rings, col, mat, cap=True, sharp_first=True):
    """Mesh through the rings, painted from the wing sheet."""
    P, UV = np.array([r.p for r in rings]), np.array([r.uv for r in rings])
    M = P.shape[1]
    o = geo.grid_mesh(name, P, closed=True, col=col, mat=mat, cap0=cap, cap1=cap, auto_orient=True,
                      sharp_cols=sorted({*geo.corners(P[len(P) // 2]), *([0] if sharp_first else [])}), uv=np.concatenate([UV, UV[:, :1]], 1))
    me = o.data
    uv = np.zeros(len(me.loops) * 2)
    me.uv_layers[0].data.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2)
    for i in range(len(rings) - 1):
        for j in range(M):
            sw = rings[i].sw[j]
            if sw:
                a = (i * M + j) * 4
                uv[a:a + 4] = SWATCH[sw]
    uv[(len(rings) - 1) * M * 4:] = SWATCH['edge']       # end ribs
    me.uv_layers[0].data.foreach_set('uv', uv.astype(np.float32).ravel())
    return o


LEG_BAY = dict(y0=1.99, y1=3.97, s0=17.37, s1=17.91)       # opening in the lower skin round gear.LEG_DOOR, on into the wheel well


def leg_bay(wing, col, mat):
    """Bay of the main gear leg: opens the lower skin and closes the hole with a lining under the upper one, with the retraction
    jack and the lines that run along the rear spar."""
    B = LEG_BAY
    Y = lambda s: geo.S_CG - s
    cut = geo.box('cut_leg', ((B['y0'] + B['y1']) / 2, Y((B['s0'] + B['s1']) / 2), -1.05), (B['y1'] - B['y0'], B['s1'] - B['s0'], 0.70), col=col)   # top -0.70: between the skins
    geo.boolean(wing, cut)
    bpy.data.objects.remove(cut, do_unlink=True)
    root = geo.box('cut_root', (1.595, Y(17.275), -1.05), (0.79, 1.81, 0.70), col=col)      # inside the wheel well: room for the stowed wheels
    geo.boolean(wing, root)
    bpy.data.objects.remove(root, do_unlink=True)

    def z(y, s, up, d):
        fr = wing_frame(y)
        return float(surf(fr, (s - fr['le']) / fr['c'], up)[2]) + d
    ys, ss = np.linspace(B['y0'], B['y1'], 7), np.linspace(B['s0'], B['s1'], 4)
    top = [[(y, Y(s), z(y, s, True, -0.045)) for y in ys] for s in ss]
    V, F = [], []

    def face(*p):
        F.append(tuple(range(len(V), len(V) + len(p))))
        V.extend(p)
    for i in range(3):
        for j in range(6):
            face(top[i][j], top[i][j + 1], top[i + 1][j + 1], top[i + 1][j])
    low = lambda y, s: (y, Y(s), z(y, s, False, 0.002))
    for i, s in ((0, B['s0']), (3, B['s1'])):
        for j in range(6):
            face(low(ys[j], s), low(ys[j + 1], s), top[i][j + 1], top[i][j])
    for j, y in ((6, B['y1']),):
        for i in range(3):
            face(low(y, ss[i]), low(y, ss[i + 1]), top[i + 1][j], top[i][j])
    lining = geo.mesh_object('legbay', np.array(V), F, col=col, mat=mat, smooth=False)
    mid = np.array([(B['y0'] + B['y1']) / 2, Y((B['s0'] + B['s1']) / 2), -0.75])
    me = lining.data
    me.update()
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(me)
    for f in bm.faces:
        if f.normal.dot(f.calc_center_median() - Vector(mid)) > 0:
            f.normal_flip()
    bm.to_mesh(me)
    bm.free()
    parts = [swatch(lining, 'primer')]
    P = lambda y, s, d: np.array([y, Y(s), z(y, s, True, d)])
    for y in np.linspace(B['y0'] + 0.25, B['y1'] - 0.2, 5):
        q = [P(y + dy, s, d) for s in (B['s0'], B['s1']) for d in (-0.105, -0.048) for dy in (-0.0125, 0.0125)]     # (follows the skin aft)
        rib = geo.mesh_object('rib', np.array(q), [(0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5), (0, 2, 3, 1), (4, 5, 7, 6)], col=col, mat=mat, smooth=False)
        parts.append(swatch(rib, 'grey'))
    for s, r, d, c in ((17.40, .012, -0.12, 'metal'), (17.43, .009, -0.12, 'black'), (17.46, .012, -0.11, 'metal'), (17.88, .010, -0.12, 'metal'), (17.86, .014, -0.13, 'black')):
        parts.append(swatch(geo.tube('line', [P(y, s, d) for y in np.linspace(B['y0'] + 0.01, B['y1'] - 0.01, 6)], r, n=5, col=col, mat=mat), c))
    a, b, c = P(2.62, 17.47, -0.24), P(3.28, 17.47, -0.24), P(3.74, 17.52, -0.23)      # retraction jack
    parts += [swatch(geo.cylinder('jack', a, b, 0.052, n=12, col=col, mat=mat), 'metal'), swatch(geo.cylinder('rod', b, c, 0.024, n=8, col=col, mat=mat), 'grey')]
    return geo.join([wing] + parts, wing.name)


def swatch(o, name):
    return geo.flat_uv(o, SWATCH[name])


def span_stations(y0, y1, step=0.45):
    step = step / geo.DETAIL
    n = max(2, int(math.ceil((y1 - y0) / step)) + 1)
    return np.linspace(y0, y1, n)


# ------------------------------------------------------------------------------------------------ build

def segments():
    """Fixed-wing segments (y0, y1, xf_u, xf_l, xa_u, xa_l)."""
    segs = []
    cuts = sorted(set([Y_ROOT, Y_TIP - 0.3] + [a for a, b in SLATS] + [b for a, b in SLATS]
                      + [a for a, b in SPOILERS] + [b for a, b in SPOILERS] + [a for a, b in FLAPS]
                      + [b for a, b in FLAPS] + list(AILERON)))
    cuts = [c for c in cuts if Y_ROOT <= c <= Y_TIP - 0.3]
    for y0, y1 in zip(cuts[:-1], cuts[1:]):
        ym = 0.5 * (y0 + y1)
        slat = any(a <= ym <= b for a, b in SLATS)
        spoil = any(a <= ym <= b for a, b in SPOILERS)
        flap = any(a - 0.05 <= ym <= b + 0.05 for a, b in FLAPS)
        ail = AILERON[0] - 0.05 <= ym <= AILERON[1] + 0.05
        xf_u, xf_l = (XS, 0.075) if slat else (0.0, 0.0)
        if ail:
            xa_u = xa_l = X_AIL
        elif flap or ym < FLAPS[0][0]:
            xa_u = X_SP0 if spoil else X_SHROUD
            xa_l = X_FL_LOW
        else:
            xa_u = xa_l = 1.0
        segs.append((y0, y1, xf_u, xf_l, xa_u, xa_l))
    return segs


def build_right(col, mats):
    parts = {}
    fixed = []
    for i, (y0, y1, xfu, xfl, xau, xal) in enumerate(segments()):
        bay = xal == X_FL_LOW and geo.DETAIL > 0.6
        rings = [fixed_ring(wing_frame(y), xfu, xfl, xau, xal, bay=bay) for y in span_stations(y0, y1)]
        o = loft(f'wfix_{i}', rings, col, mats['wing'], sharp_first=(xau >= 0.999))
        fixed.append(o)
    # tip + sharklet (continuous loft)
    tip = sharklet(col, mats)
    fixed.append(tip)
    wing = geo.join(fixed, 'wing_R')
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(wing.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-4)
    bm.to_mesh(wing.data)
    bm.free()
    if geo.DETAIL > 0.6:
        wing = leg_bay(wing, col, mats['wing'])
    parts['wing'] = wing

    def surface(o, a, b, xh, z):
        """Pivot in the middle of the hinge line at layout fraction xh, height z(ring) in chords; local x along it."""
        ends = []
        for y in (a, b):
            r = Ring(wing_frame(y))
            r.at(xh, z(r))
            ends.append(r.p[0])
        geo.set_origin(o, (ends[0] + ends[1]) / 2, geo.hinge_frame(*ends))
        parts[o.name] = o

    full = geo.DETAIL > 0.6
    # slats, each with two tracks that stay in the wing's nose
    for k, (a, b) in enumerate(SLATS):
        o = loft(f'ctl_slat_R_{k + 1}', [slat_ring(wing_frame(y)) for y in span_stations(a, b, 0.4)], col, mats['wing'])
        if full:
            bars = [o]
            for y in (a + 0.22 * (b - a), a + 0.78 * (b - a)):
                p = surf(wing_frame(y), 0.045, False) + [0, 0, 0.30 * (surf(wing_frame(y), 0.045, True) - surf(wing_frame(y), 0.045, False))[2]]
                q = p + np.array([0, -0.50, -0.085])
                bars += [swatch(geo.box('track', (p + q) / 2 + [dx, 0, 0], (0.012, 0.51, 0.052), col=col, mat=mats['wing'],
                                        rot=np.array(Matrix.Rotation(math.atan2(0.085, 0.50), 3, 'X'))), 'metal') for dx in (-0.018, 0.018)]
            o = geo.join(bars, o.name)
        surface(o, a, b, XS, lambda r: r.foil(XS)[0])       # at the slat's upper trailing edge
    # flaps
    for k, (a, b) in enumerate(FLAPS):
        x0 = 0.695
        o = loft(f'ctl_flap_R_{k + 1}', [flap_ring(wing_frame(y), x0) for y in span_stations(a, b, 0.4)], col, mats['wing'])
        surface(o, a, b, x0 + 0.01, lambda r: 0.5 * sum(r.foil(x0 + 0.02)))
    # spoilers; below each its two jacks and a hose in the bay
    for k, (a, b) in enumerate(SPOILERS):
        o = loft(f'ctl_spoiler_R_{k + 1}', [spoiler_ring(wing_frame(y)) for y in span_stations(a, b, 0.4)], col, mats['wing'])
        surface(o, a, b, X_SP0, lambda r: r.foil(X_SP0)[0])
        if full:
            for y in (0.5 * (a + b),):
                r = Ring(wing_frame(y))
                for x, d in ((0.635, 0.0125), (0.72, 0.0135), (0.78, 0.0115)):
                    r.at(x, r.foil(x)[0] - d)
                parts['wing'] = geo.join([parts['wing'],
                    swatch(geo.cylinder('jack', r.p[0], r.p[1], 0.020, n=8, col=col, mat=mats['wing']), 'grey'),
                    swatch(geo.cylinder('rod', r.p[1], r.p[2], 0.010, n=6, col=col, mat=mats['wing']), 'metal')], 'wing_R')
            q = []
            for y in np.linspace(a + 0.05, b - 0.05, 9):
                r = Ring(wing_frame(y))
                r.at(0.665 + 0.012 * math.sin(9 * y), r.foil(0.665)[0] - 0.0135)
                q.append(r.p[0])
            parts['wing'] = geo.join([parts['wing'], swatch(geo.tube('hose', q, 0.011, n=5, col=col, mat=mats['wing']), 'black')], 'wing_R')
    # aileron
    a, b = AILERON
    o = loft('ctl_aileron_R', [aileron_ring(wing_frame(y)) for y in span_stations(a, b, 0.4)], col, mats['wing'])
    surface(o, a, b, X_AIL + 0.006, lambda r: 0.5 * sum(r.foil(X_AIL + 0.012)))
    # flap track fairings
    for k, yf in enumerate(FTF):
        front, back = flap_track_fairing(yf, col, mats)
        parts['wing'] = geo.join([parts['wing'], front], 'wing_R')
        flap = parts['ctl_flap_R_1'] if yf < FLAPS[0][1] else parts['ctl_flap_R_2']
        back.name = f'ftf_R_{k + 1}'
        geo.parent_keep(back, flap)
        parts[back.name] = back
    return parts


def sharklet(col, mats):
    """Wing tip (y from Y_TIP-0.3 to Y_TIP) + blended sharklet. Spine digitized from the AC front view:
    the wing runs on nearly flat to y~17.2, bends up tightly and the blade rises with ~7 deg outward cant to
    y = 17.9 (span 35.80 m), 2.4 m above the tip chord plane. LE/TE stations vs spine arc length from the
    AC planform + side view (top chord 0.31 m, LE 22.77, TE 23.08)."""
    y_a = Y_TIP - 0.3
    fr_tip = wing_frame(Y_TIP)
    z_tip = fr_tip['zq']
    pts = np.array([(16.30, 0.00), (16.80, 0.065), (17.18, 0.23), (17.45, 0.44), (17.62, 0.70), (17.71, 1.00),
                    (17.765, 1.30), (17.83, 1.85), (17.90, 2.40)])
    # Catmull-Rom through the points, then resample by arc length
    P = np.vstack([pts[0] - (pts[1] - pts[0]), pts, pts[-1] + (pts[-1] - pts[-2])])
    dense = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for t in np.linspace(0, 1, 40, endpoint=False):
            t2, t3 = t * t, t * t * t
            dense.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
                                + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    dense.append(pts[-1])
    dense = np.array(dense)
    seg = np.linalg.norm(np.diff(dense, axis=0), axis=1)
    arc = np.r_[0, np.cumsum(seg)]
    sig_all = np.r_[np.linspace(0, 0.9, geo.NS(6, 3)), np.linspace(0.9, 2.2, geo.NS(12, 5))[1:], np.linspace(2.2, arc[-1], geo.NS(8, 3))[1:]]
    spine = []
    for y in np.linspace(y_a, Y_TIP, 4)[:-1]:
        spine.append((y, float(LY.wing_z(y)), fr_tip['dh'], -1.0))
    for sg in sig_all:
        y = float(np.interp(sg, arc, dense[:, 0]))
        h = float(np.interp(sg, arc, dense[:, 1]))
        y2 = float(np.interp(min(sg + 0.02, arc[-1]), arc, dense[:, 0]))
        h2 = float(np.interp(min(sg + 0.02, arc[-1]), arc, dense[:, 1]))
        y1 = float(np.interp(max(sg - 0.02, 0), arc, dense[:, 0]))
        h1 = float(np.interp(max(sg - 0.02, 0), arc, dense[:, 1]))
        th = math.atan2(h2 - h1, y2 - y1)
        th = max(th, fr_tip['dh'])
        spine.append((y, z_tip + h, th, sg))
    le_tip = LY.wing_le(Y_TIP)
    te_tip = float(LY.wing_te(Y_TIP))
    SG = [0, 0.5, 0.9, 1.25, 1.55, 1.85, 2.15, arc[-1]]
    LEo = [0, 0.28, 0.62, 0.80, 0.95, 1.15, 1.40, 2.49]
    TEo = [0, 0.13, 0.25, 0.40, 0.55, 0.68, 0.80, 1.23]
    secs = []
    qs = []
    for (y, z, th, sg) in spine:
        if sg < 0:
            fr = wing_frame(y)
            le, c, tc, tw = fr['le'], fr['c'], fr['tc'], fr['tw']
            z = fr['zq']
        else:
            le = le_tip + float(np.interp(sg, SG, LEo))
            te = te_tip + float(np.interp(sg, SG, TEo))
            c = max(te - le, 0.28)
            q = sg / arc[-1]
            tc = fr_tip['tc'] + (0.082 - fr_tip['tc']) * min(1.0, q * 1.6)
            tw = fr_tip['tw'] * max(0.0, 1 - q * 2)
        n = np.array([-math.sin(th), math.cos(th)])       # thickness direction in (y, z)
        sec = [(x, airfoil(x, tc)[0]) for x in xs_between(0.0, 1.0)[::-1]]
        sec += [(x, airfoil(x, tc)[1]) for x in xs_between(0.0, 1.0)[1:]]
        ring = []
        for x, zn in sec:
            dz = (0.25 - x) * c * math.sin(tw) + zn * c
            ring.append([y + n[0] * dz, geo.S_CG - (le + x * c), z + n[1] * dz])
        secs.append(np.array(ring))
        qs.append(sg)
    P = np.array(secs)
    xc = xs_between(0.0, 1.0)
    v = np.r_[[sheet_v(x, True) for x in xc[::-1]], [sheet_v(x, False) for x in xc[1:]]]
    uv = np.array([[(sheet_u(max(y + max(g - 0.9, 0.0), y)), a) for a in np.r_[v, v[:1]]] for (y, _, _, g) in spine])
    uv[:, -1, 1] = v[-1]
    o = geo.grid_mesh('wingtip_R', P, closed=True, col=col, mat=mats['wing'], cap1=True, auto_orient=True,
                      sharp_cols=(0,), uv=uv)
    o.data.materials.append(mats['tail'])
    me = o.data
    N, Mn = P.shape[0], P.shape[1]
    q = np.array(qs)
    h0 = z_tip
    mi = np.zeros(len(me.polygons), dtype=np.int32)
    luv = np.zeros(len(me.loops) * 2)
    me.uv_layers[0].data.foreach_get('uv', luv)
    luv = luv.reshape(-1, 2)
    li = np.zeros(len(me.loops), dtype=np.int32)
    me.loops.foreach_get('vertex_index', li)
    co = np.zeros(len(me.vertices) * 3)
    me.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3)
    for fi, poly in enumerate(me.polygons):
        vids = list(poly.vertices)
        rows = [v // Mn for v in vids if v < N * Mn]
        if rows and q[min(rows)] >= 1.0:
            mi[fi] = 1
            for k in range(poly.loop_total):
                vi = li[poly.loop_start + k]
                r, j = divmod(vi, Mn)
                side = 1.0 if j < Mn / 2 else 0.0     # upper(inboard) / lower(outboard) face
                p = co[vi]
                sta = geo.S_CG - p[1]
                uu = 0.80 + 0.19 * (sta - 20.4) / 3.0
                vv = 0.01 + 0.23 * (p[2] - h0) / 2.6 + 0.25 * side
                luv[poly.loop_start + k] = (uu, vv)
    me.polygons.foreach_set('material_index', mi)
    me.uv_layers[0].data.foreach_set('uv', luv.ravel())
    return o


def flap_track_fairing(yf, col, mats):
    """Canoe fairing under the wing at span yf: fixed front part, and the aft part that swings down with the flap. The aft part
    reaches forward inside the front one, so that no gap opens between them."""
    fr = wing_frame(yf)
    c, le = fr['c'], fr['le']
    s0 = le + 0.40 * c
    s_split = le + float(warp(yf, X_FL_LOW)) * c - 0.03      # the fixed part ends in front of the flap
    s1 = le + c + 0.66
    big = 1 - yf / 12
    hmax, wmax = 0.42 + 0.08 * big, 0.175 + 0.03 * big
    n = geo.NS(20, 8)
    th = np.linspace(0, 2 * math.pi, n, endpoint=False) + math.pi / n
    zte = float(surf(fr, 1.0, False)[2])

    def top(s):
        x = (s - le) / c
        return float(surf(fr, x, False)[2]) + 0.05 * (1 - geo.smoothstep(s_split - 0.30, s_split - 0.05, s) * (s <= s_split)) if x <= 1.0 else zte + 0.05 - 0.02 * (1 - math.exp(-(x - 1) * c * 3)) * 2

    def ring(s, k=1.0):
        t = min(max((s - s0) / (s1 - s0), 0.0), 1.0)
        # a blunt boat nose, full middle, tail that rises to a fine point behind the trailing edge
        nose = min(1.0, t / 0.30)
        nose = math.sqrt(max(0.0, 1 - (1 - nose) ** 2))
        tail = max(0.0, 1 - max(0.0, (t - 0.42) / 0.58) ** 1.55)
        depth = (hmax * nose * tail + 0.012) * k
        width = (wmax * nose ** 0.8 * tail ** 0.8 + 0.006) * k
        e = 0.78                                      # slightly boxy section
        sn, cs = np.sin(th), np.cos(th)
        zc = top(s) - depth / 2 - (1 - k) * 0.6
        return np.stack([yf + width * np.sign(sn) * np.abs(sn) ** e, np.full_like(th, geo.S_CG - s),
                         zc + depth / 2 * np.sign(cs) * np.abs(cs) ** e], 1)

    def part(name, stations, k, cap0=True, cap1=True):
        u0, u1, v0, v1 = FTF_UV
        uv = np.array([[(u0 + (u1 - u0) * j / n, v0 + (v1 - v0) * (s - s0) / (s1 - s0)) for j in range(n + 1)] for s in stations])
        return geo.grid_mesh(name, np.array([ring(s, k(s)) for s in stations]), closed=True, col=col, mat=mats['wing'], cap0=cap0, cap1=cap1, uv=uv)
    sa = s0 + (s_split - s0) * np.linspace(0, 1, geo.NS(14, 5)) ** 1.5
    fa = part(f'ftf_front_{yf}', sa, lambda s: 1.0)
    reach = 0.22 if geo.DETAIL > 0.6 else 0.02
    sb = np.r_[np.linspace(s_split - reach, s_split, 4 if reach > 0.1 else 2), np.linspace(s_split + 0.012, s1, geo.NS(14, 5))]
    fb = part(f'ftf_back_{yf}', sb, lambda s: 0.85 if s <= s_split + 1e-6 else 1.0)
    geo.set_origin(fb, (yf, geo.S_CG - s_split, top(s_split) - 0.06))
    return fa, fb


def mirror_part(o, name):
    """Mirror a (possibly pivoted) object to the left wing, keeping a correct pivot frame."""
    m = geo.mirror_x(o, name)
    return m


def build(col, mats):
    global XG
    XG = chord_grid()
    right = build_right(col, mats)
    out = dict(right)
    # mirror everything to the left
    for key, o in list(right.items()):
        if o.parent is not None and o.name.startswith('ftf_'):
            continue
        nm = o.name.replace('_R', '_L') if '_R' in o.name else o.name + '_L'
        L = mirror_with_pivot(o, nm)
        out[nm] = L
        for ch in list(o.children):
            if ch.name.startswith('ftf_R'):
                Lc = mirror_with_pivot(ch, ch.name.replace('_R', '_L'))
                geo.parent_keep(Lc, L)
                out[Lc.name] = Lc
    return out


def mirror_with_pivot(o, name):
    """Mirror across X=0. For pivot objects the mirrored local frame keeps X pointing +X world (right)."""
    Mw = o.matrix_world.copy()
    me = o.data.copy()
    me.name = name
    # world-space mirrored geometry
    me.transform(Mw)
    S = Matrix.Scale(-1, 4, (1, 0, 0))
    me.transform(S)
    me.flip_normals()
    n = bpy.data.objects.new(name, me)
    for c in o.users_collection:
        c.objects.link(n)
    for i, m in enumerate(o.data.materials):
        pass
    # pivot: mirrored origin; local frame: mirror the rotation then flip X axis so it still points +X
    loc = Mw.translation.copy()
    loc.x = -loc.x
    R = Mw.to_3x3()
    Sm = Matrix.Scale(-1, 3, (1, 0, 0))
    Rm = Sm @ R @ Sm          # reflect frame (proper rotation)
    n.matrix_world = Matrix.Identity(4)
    geo.set_origin(n, loc, Rm)
    return n
