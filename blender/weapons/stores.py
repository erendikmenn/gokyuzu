"""The F-16's weapons and what carries them, from public measurements (ref.json says where each number comes from).

    Blender -b -P blender/weapons/build.py            (models + renders)

Every store is built nose at s = 0. ORIGIN is where the model's zero is: weapons turn about their middle in flight.
"""
from shapes import Shape, ogive, seams, srgb

GREY = srgb('#a9adae')        # FS 36375, missile bodies
DARK = srgb('#6f7373')        # bare seeker section
PALE = srgb('#d9d8cf')        # radome
OLIVE = srgb('#5d5a40')       # FS 34088, bombs
OLIVE2 = srgb('#67644a')
STEEL = srgb('#8d8f8e')
BLACK = srgb('#1c1c1d')
GLASS = srgb('#2a2320')
GOLD = srgb('#a07d2c')
YELLOW = srgb('#c79a1e')      # explosive inside
BROWN = srgb('#5e3a22')       # rocket motor inside
JET = srgb('#7e8486')         # FS 36270, the aircraft's own grey
JET2 = srgb('#6d7375')
SEAM = srgb('#4b4e4f')
SEAM2 = srgb('#38372a')


def aim9x(q=1):
    L, R, o = 3.02, 0.0635, Shape()
    seg = 24 if q else 8
    rings = [(0, 0, GLASS), (0.004, 0.016, GLASS), (0.014, 0.028, GLASS), (0.03, 0.037, DARK), (0.085, 0.052, DARK), (0.145, R, DARK),
             (0.70, R, YELLOW), (0.75, R, DARK), (1.00, R, STEEL), (1.035, R, GREY), (1.325, R, BROWN), (1.375, R, GREY), (2.96, R, GREY),
             (3.0, 0.058, STEEL), (3.0, 0.044, BLACK), (2.90, 0.026, BLACK), (2.90, 0, BLACK)]
    if not q:
        rings = [(0, 0, GLASS), (0.03, 0.037, DARK), (0.145, R, DARK), (0.70, R, YELLOW), (0.75, R, DARK), (1.0, R, GREY), (1.325, R, BROWN),
                 (1.375, R, GREY), (L, 0.055, BLACK)]
    o.revolve(seams(rings, (0.245, 0.56, 1.30, 1.79, 2.41, 2.66), SEAM) if q else rings, seg)
    for a in (45, 135, 225, 315):
        o.fin(a, (0.265, 0.515), (0.462, 0.535), R * 0.9, 0.1765, 0.012, 0.004, DARK)
        o.fin(a, (2.725, 2.985), (2.905, 3.005), R * 0.9, 0.225, 0.014, 0.005, GREY)
        if q:
            o.fin(a + 45, (2.975, 3.02), (2.985, 3.02), 0.030, 0.052, 0.008, 0.008, STEEL)       # jet vanes
    if q:
        for s in (1.05, 1.82, 2.43):
            o.box(s, s + 0.075, -0.022, 0.022, R * 0.9, R + 0.012, STEEL).box(s, s + 0.075, -0.032, 0.032, R + 0.012, R + 0.02, STEEL)
        o.loft([(s, [(-w, -R - h), (w, -R - h), (0.018, -R * 0.93), (-0.018, -R * 0.93)]) for s, w, h in ((0.56, 0.008, 0), (0.62, 0.013, 0.011), (2.68, 0.013, 0.011), (2.74, 0.008, 0))], GREY)
    return o


def aim120c(q=1):
    L, R, o = 3.66, 0.089, Shape()
    seg = 28 if q else 8
    nose = ogive(0.62, R, 10 if q else 3, PALE, tip=0.006)
    nose = [(s, r, PALE if s < 0.45 else GREY) for s, r, _ in nose]
    rest = [(1.59, R, YELLOW), (1.63, R, GREY), (2.22, R, BROWN), (2.26, R, GREY), (2.96, R, BROWN), (3.0, R, GREY), (3.62, R, STEEL)]
    tail = [(L, 0.082, STEEL), (L, 0.066, BLACK), (3.50, 0.038, BLACK), (3.50, 0, BLACK)] if q else [(L, 0.08, BLACK)]
    rings = nose + rest + tail
    o.revolve(seams(rings, (0.96, 1.50, 1.67, 2.06, 3.27), SEAM) if q else rings, seg)
    for a in (45, 135, 225, 315):
        o.fin(a, (1.69, 2.01), (1.975, 2.01), R * 0.9, 0.2235, 0.016, 0.005, GREY)
        o.fin(a, (3.33, 3.61), (3.545, 3.665), R * 0.97, 0.2235, 0.018, 0.006, GREY)
    if q:
        for s in (1.28, 2.10, 3.03):
            o.box(s, s + 0.08, -0.024, 0.024, R * 0.9, R + 0.012, STEEL).box(s, s + 0.08, -0.034, 0.034, R + 0.012, R + 0.02, STEEL)
        o.loft([(s, [(-w, -R - h), (w, -R - h), (0.032, -R * 0.93), (-0.032, -R * 0.93)]) for s, w, h in ((1.10, 0.015, 0), (1.18, 0.024, 0.013), (3.20, 0.024, 0.013), (3.28, 0.015, 0))], GREY)
    return o


def _mk82_body(s0, front, back):
    """The common 500 lb body (0.273 m): (s, r) from its nose to its tail joint."""
    pts = [(0.0, 0.074), (0.09, 0.094), (0.13, 0.1015), (0.2, 0.113), (0.34, 0.127), (0.5, 0.1345), (0.68, 0.1365), (0.86, 0.1345), (1.06, 0.1265), (1.22, 0.117), (1.35, 0.107)]
    return [(s0 + s, r, front if s < 0.09 else YELLOW if s < 0.105 else back) for s, r in pts]


def _lugs(o, s, r):
    for k in (0, 0.356):
        o.box(s + k - 0.014, s + k + 0.014, -0.02, 0.02, r - 0.012, r + 0.036, STEEL)


def mk82(q=1):
    o = Shape()
    seg = 24 if q else 8
    body = [(0, 0, STEEL), (0.055, 0.042, OLIVE), (0.17, 0.078, OLIVE), (0.30, 0.103, YELLOW), (0.335, 0.108, OLIVE), (0.48, 0.123, OLIVE), (0.70, 0.134, OLIVE),
            (0.95, 0.1365, OLIVE), (1.2, 0.134, OLIVE), (1.42, 0.124, OLIVE), (1.57, 0.114, OLIVE2), (1.91, 0.056, OLIVE2), (2.10, 0.048, OLIVE2), (2.21, 0.034, BLACK)]
    o.revolve(seams(body, (0.06, 1.575, 1.90), SEAM2) if q else body[::2] + [body[-1]], seg)
    for a in (45, 135, 225, 315):
        o.fin(a, (1.83, 2.17), (2.03, 2.185), 0.045, 0.19, 0.012, 0.005, OLIVE2)
    if q:
        _lugs(o, 0.747, 0.1355)
    return o


def gbu12(q=1, opened=False):
    o = Shape()
    seg = 24 if q else 8
    if q:
        o.revolve([(0, 0, GOLD), (0.01, 0.018, GOLD), (0.045, 0.026, STEEL), (0.16, 0.030, STEEL), (0.30, 0.018, STEEL), (0.31, 0.018, STEEL)], 14)
        o.revolve([(0.155, 0.074, STEEL), (0.26, 0.074, STEEL), (0.26, 0.066, BLACK), (0.155, 0.066, BLACK), (0.155, 0.074, STEEL)], 18, close=False)
        for a in (0, 90, 180, 270):
            o.fin(a, (0.17, 0.25), (0.17, 0.25), 0.02, 0.07, 0.006, 0.006, STEEL)
    else:
        o.revolve([(0, 0, GOLD), (0.155, 0.05, STEEL), (0.26, 0.05, STEEL), (0.30, 0.02, OLIVE)], seg)
    ccg = [(0.30, 0.02, OLIVE), (0.535, 0.098, OLIVE), (0.98, 0.098, OLIVE2), (0.985, 0.0985, OLIVE), (1.245, 0.099, BLACK), (1.255, 0.099, OLIVE)]
    o.revolve(seams(ccg, (0.538, 0.70, 1.12), SEAM2) if q else ccg, seg)
    o.revolve(_mk82_body(1.25, OLIVE, OLIVE) + [(2.61, 0.108, OLIVE2), (2.66, 0.116, OLIVE2), (3.30, 0.116, OLIVE2), (3.30, 0.10, BLACK), (3.12, 0.095, BLACK), (3.12, 0, BLACK)], seg)
    for a in (45, 135, 225, 315):
        o.fin(a, (0.745, 1.075), (0.865, 1.10), 0.09, 0.224, 0.020, 0.012, OLIVE2)
        # the wings lie folded along the tail and spring out after release
        if opened:
            o.fin(a, (2.62, 3.27), (3.02, 3.33), 0.105, 0.67, 0.022, 0.010, OLIVE2)
        else:
            o.fin(a, (2.56, 3.30), (2.66, 3.33), 0.105, 0.226, 0.034, 0.024, OLIVE2)
    if q:
        _lugs(o, 1.80, 0.1345)
    return o


def _round(w, z0, z1, c):
    """Rectangle with cut corners, clockwise."""
    return [(-w + c, z0), (w - c, z0), (w, z0 + c), (w, z1 - c), (w - c, z1), (-w + c, z1), (-w, z1 - c), (-w, z0 + c)]


def launcher(q=1):
    """LAU-129 rail; z = 0 is the face the missile's hangers slide in, the wing or adapter is above."""
    o = Shape()
    o.loft([(s, _round(w, z0, z1, 0.012)) for s, w, z0, z1 in
            ((0, 0.012, 0.045, 0.075), (0.20, 0.040, 0.0, 0.120), (0.42, 0.046, 0.0, 0.154), (2.42, 0.046, 0.0, 0.154), (2.63, 0.042, 0.0, 0.120), (2.692, 0.03, 0.02, 0.09))], JET)
    if q:
        o.box(0.30, 2.60, -0.014, 0.014, -0.004, 0.002, BLACK)
        for s in (0.62, 1.30, 2.02):
            o.box(s, s + 0.16, -0.0485, 0.0485, 0.04, 0.115, JET2)
    return o


def adapter(q=1):
    """16S301: from the wing (z = 0.20) to a launcher's back (z = 0) at stations 2 and 8."""
    return Shape().loft([(s, _round(w, z0, z1, 0.008)) for s, w, z0, z1 in
                         ((0, 0.006, 0.06, 0.20), (0.18, 0.040, 0.0, 0.22), (0.86, 0.040, 0.0, 0.22), (1.10, 0.010, 0.05, 0.22))], JET)


def pylon(q=1):
    """Weapon pylon 16S1700 (z = 0: its foot, where the lugs go in; the wing is at 0.36)."""
    o = Shape()
    o.loft([(s, _round(w, z0, z1, 0.01)) for s, w, z0, z1 in
            ((0, 0.008, 0.20, 0.33), (0.38, 0.055, 0.03, 0.37), (0.62, 0.068, 0.0, 0.38), (1.72, 0.068, 0.0, 0.38), (2.20, 0.035, 0.12, 0.37), (2.42, 0.008, 0.24, 0.36))], JET)
    if q:
        for s in (0.90, 1.38):
            for x in (-1, 1):
                o.loft([(s, [(x * 0.06, 0.0), (x * 0.115, -0.03), (x * 0.115, -0.015), (x * 0.06, 0.03)]), (s + 0.05, [(x * 0.06, 0.0), (x * 0.115, -0.03), (x * 0.115, -0.015), (x * 0.06, 0.03)])], STEEL)
    return o


def ter(q=1):
    """Triple ejector rack: beam with three ejector units (down, and 45 degrees below the horizontal on each side)."""
    o = Shape()
    o.loft([(s, _round(w, z0, z1, 0.03)) for s, w, z0, z1 in
            ((0, 0.02, -0.13, -0.07), (0.16, 0.075, -0.19, 0.0), (1.42, 0.075, -0.19, 0.0), (1.60, 0.02, -0.13, -0.05))], JET)
    for roll in (0, 125, 235) if q else (0,):
        u = Shape().box(0.40, 1.22, -0.035, 0.035, -0.175, -0.08, JET2)
        for s in (0.45, 1.08):
            u.box(s, s + 0.05, -0.085, 0.085, -0.19, -0.165, STEEL)
        o.add(u, z=-0.095, roll=roll) if roll else o.add(u, z=-0.02)
    return o


def tank370(q=1):
    """370 US gallon wing tank."""
    L, R = 5.30, 0.335
    n = 12 if q else 5
    prof = []
    for i in range(n + 1):
        s = 1.75 * (i / n) ** 1.5
        prof.append((s, R * (1 - (1 - s / 1.75) ** 2) ** 0.62, JET))
    prof += [(3.10, R, JET)]
    for i in range(1, n + 1):
        t = i / n
        prof.append((3.10 + (L - 3.10) * t, R * (1 - t ** 2.1) ** 0.95 if i < n else 0, JET))
    return Shape().revolve(prof, 32 if q else 10)


# name -> (maker, where its zero is)
STORES = {
    'aim9x': (aim9x, 1.51), 'aim120c': (aim120c, 1.83), 'mk82': (mk82, 0.925), 'gbu12': (gbu12, 1.978), 'launcher': (launcher, 1.346),
    'adapter': (adapter, 0.55), 'pylon': (pylon, 1.14), 'ter': (ter, 0.80), 'tank370': (tank370, 2.50),
}
WITH_LOD = ('aim9x', 'aim120c', 'mk82', 'gbu12')
