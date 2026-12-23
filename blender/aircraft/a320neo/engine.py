"""CFM LEAP-1A nacelle, fan (18 blades), spinner, core, primary nozzle, plug, translating-sleeve thrust reverser,
pylon. Dimensions from the AC power-plant figure 2-12-0-991-055: max width 2.60, height 2.52, nose cowl 0.67 (top) /
0.49 (bottom; inlet scarf 0.18), fan cowl 1.58, reverser 1.98, primary nozzle 0.23, plug 0.98, fan 1.98 m.
Engine axis at y = +/-5.75, z = -2.09 (nacelle low point 0.56 m above ground); top inlet lip at s = 11.14."""
import math
import numpy as np
import bpy
from mathutils import Matrix, Vector
import geo
import layout as LY

NA = 64          # points around

# outer nacelle profile (x from the top lip, r); the lip is bare metal back to X_LIP_OUT outside and X_LIP_IN inside
X_LIP_OUT, X_LIP_IN = 0.22, 0.13
LIP_OUT = [(0.000, 1.080), (0.004, 1.095), (0.012, 1.108), (0.035, 1.137), (0.08, 1.170), (0.14, 1.193), (X_LIP_OUT, 1.212)]
COWL = [(X_LIP_OUT, 1.212), (0.30, 1.228), (0.50, 1.252), (0.80, 1.270), (1.20, 1.280), (1.60, 1.279), (2.00, 1.268), (2.25, 1.254)]
OUTER = LIP_OUT + COWL[1:]
SLEEVE_OUT = [(2.25, 1.254), (2.60, 1.228), (2.95, 1.186), (3.25, 1.130), (3.48, 1.078), (3.62, 1.046)]
# inlet inner surface: lip -> throat -> acoustic liner -> fan face
LIP_IN = [(0.000, 1.080), (0.004, 1.064), (0.012, 1.050), (0.040, 1.022), (0.08, 1.007), (X_LIP_IN, 0.999)]
INLET = [(X_LIP_IN, 0.997), (0.25, 0.992), (0.55, 0.990), (0.74, 0.991)]
# from the end of the inlet: fan case (round for the blade tips, 0.982, although the nacelle is 0.975 high), fixed duct wall
FAN_CASE = [(0.74, 0.991), (0.745, 1.004), (0.92, 1.010), (1.08, 1.010), (1.14, 0.995)]
DUCT = [(1.14, 0.995), (1.60, 0.990), (2.25, 0.985)]
SLEEVE_IN = [(2.25, 0.985), (2.90, 0.975), (3.40, 0.980), (3.62, 1.030)]
# core cowl, its step to the exhaust nozzle ring, plug with the vent tube
CORE = [(1.10, 0.55), (1.30, 0.66), (1.60, 0.72), (2.20, 0.75), (2.90, 0.74), (3.30, 0.72), (3.60, 0.70), (3.85, 0.664),
        (4.02, 0.632), (4.15, 0.605), (4.155, 0.588)]
NOZZLE = [(4.14, 0.586), (4.24, 0.562), (4.34, 0.535), (4.46, 0.503), (4.462, 0.492)]
NOZZLE_IN = [(4.462, 0.492), (4.20, 0.52), (3.95, 0.55)]
PLUG = [(3.90, 0.46), (4.20, 0.44), (4.46, 0.40), (4.64, 0.348), (4.80, 0.29), (5.10, 0.17), (5.32, 0.080), (5.345, 0.062)]
VENT = [(5.32, 0.040), (5.435, 0.040), (5.44, 0.030), (5.40, 0.028)]
SPINNER = [(0.52, 0.0), (0.53, 0.035), (0.57, 0.085), (0.66, 0.160), (0.78, 0.245), (0.92, 0.325), (1.02, 0.370),
           (1.10, 0.395), (1.18, 0.40)]
SCARF = 0.18
X_FAN = 0.98
ELLIPSE = (1.0, 0.975)      # horizontal/vertical scale of the nacelle (2.60 x 2.52)


def axis_frame(side):
    """Engine origin (top inlet lip plane on the axis) and the local frame (x_eng along +aft)."""
    y = LY.ENG_Y * side
    s_lip = LY.ENG_S_LIP
    return np.array([y, geo.S_CG - s_lip, LY.ENG_Z])


def scarf_x(th, x):
    """Axial offset of the inlet scarf (top lip forward): applies to the front 0.8 m, fading out."""
    k = max(0.0, 1.0 - x / 0.8)
    return SCARF * 0.5 * (1 - np.cos(th)) * k


def outline(prof, tol):
    """Fewest profile points that stay within `tol` metres of the whole profile (Douglas-Peucker)."""
    a, b = np.array(prof[0]), np.array(prof[-1])
    d = [abs(float((b - a)[0] * (np.array(p) - a)[1] - (b - a)[1] * (np.array(p) - a)[0])) / (np.linalg.norm(b - a) + 1e-9) if len(prof) > 2 else 0 for p in prof]
    i = int(np.argmax(d))
    if len(prof) < 3 or d[i] < tol:
        return [prof[0], prof[-1]]
    return outline(prof[:i + 1], tol)[:-1] + outline(prof[i:], tol)


def rev_surface(name, prof, origin, col, mat, n=None, scarf=False, ellipse=True, flip=False, cap1=False, uv_v=None, tint=None,
                tile=0, fit=False, bands=()):
    """Surface of revolution about the engine axis. tint: linear colour (materials with vertex colours), bands: [(x0, x1, colour)]
    over it. tile: metres per repeat of a tiled texture (0: u = x / 3.7, v = angle, the painted sheets). fit: u = 0..1 along it."""
    n = n or max(16, 4 * int(round(NA * geo.DETAIL / 4)))
    if geo.DETAIL < 0.6:                          # far stand-in: only the points that shape the outline
        prof = outline(prof, 0.012)
    th = np.linspace(0, 2 * math.pi, n, endpoint=False)        # 0 = top, increasing toward +x (right)
    P = np.zeros((len(prof), n, 3))
    ex, ez = ELLIPSE if ellipse else (1.0, 1.0)
    for i, (x, r) in enumerate(prof):
        dx = scarf_x(th, x) if scarf else 0.0
        P[i, :, 0] = origin[0] + r * np.sin(th) * ex
        P[i, :, 1] = origin[1] - (x + dx)
        P[i, :, 2] = origin[2] + r * np.cos(th) * ez
    lens = np.r_[0, np.cumsum(np.hypot(np.diff([p[0] for p in prof]), np.diff([p[1] for p in prof])))]
    uv_u = np.array([p[0] for p in prof]) / 3.7
    if fit:
        uv_u = lens / lens[-1]
    if tile:
        uv_u, uv_v = lens / tile, np.linspace(0, round(2 * math.pi * prof[0][1] / tile / n) * n, n + 1)
    o = geo.grid_mesh(name, P, closed=True, col=col, mat=mat, uv_u=uv_u, uv_v=uv_v, auto_orient=False, cap1=cap1)
    # orientation: outward from the axis unless flip
    me = o.data
    me.update()
    nrm = np.zeros(len(me.polygons) * 3)
    cen = np.zeros(len(me.polygons) * 3)
    me.polygons.foreach_get('normal', nrm)
    me.polygons.foreach_get('center', cen)
    nrm = nrm.reshape(-1, 3)
    cen = cen.reshape(-1, 3)
    radial = cen - np.array([origin[0], 0, origin[2]]) * [1, 0, 1]
    radial[:, 1] = 0
    score = np.einsum('ij,ij->i', nrm, radial).sum()
    if (score < 0) != flip:
        geo.flip_normals(o)
    if tint is not None:
        xm = np.repeat([(a[0] + b[0]) / 2 for a, b in zip(prof, prof[1:])], n)
        rgb = np.tile(np.float32(tint), (len(me.polygons), 1))
        for x0, x1, c in bands:
            rgb[:len(xm)][(xm > x0) & (xm < x1)] = c
        geo.tint(o, rgb)
    if not tile and mat.name == 'engine_inner':
        geo.flat_uv(o)
    return o


BLADE = (0.024, 0.025, 0.028)        # carbon composite, satin
BLADE_LE = (1.0, 1.0, 1.0)        # its titanium leading edge


def fan_blades(origin, col, mat, nb=18):
    """Wide-chord composite blades between hub r 0.40 and tip r 0.982 at x ~ X_FAN. The blade stands nearly along the axis at the
    hub and nearly across it at the tip; seen from the front its leading edge runs in an S (photographs of LEAP-1A fans)."""
    verts, faces, rgb = [], [], []
    radii = np.linspace(0.38, 0.982, geo.NS(13, 3))
    # chord fractions of one face, the first strip is the metal leading edge
    xs = np.array([0.0, 0.05, 0.16, 0.32, 0.50, 0.68, 0.85, 1.0]) if geo.DETAIL > 0.6 else np.array([0.0, 0.5, 1.0])
    for b in range(nb):
        base = 2 * math.pi * b / nb
        rings = []
        for r in radii:
            t = (r - 0.38) / 0.602
            chord = 0.24 + 0.17 * float(geo.smoothstep(0.0, 0.75, t)) - 0.05 * float(geo.smoothstep(0.85, 1.0, t))
            stagger = math.radians(24 + 40 * t ** 0.9)                       # angle of the chord from the axis
            sweep = -0.045 * math.sin(math.pi * min(t / 0.75, 1.0)) + 0.075 * t ** 3   # belly forward, tip aft
            lean = 0.095 * math.sin(math.pi * 1.2 * t - 0.35) - 0.035 * t ** 3         # across the axis (m)
            camber = 0.07 * (1 - 0.65 * t)
            thick = 0.030 * (1 - 0.72 * t) + 0.004
            pts = []
            for side in (1, -1):
                for xc in (xs if side > 0 else xs[::-1]):
                    ca = (xc - 0.5) * chord
                    half = thick * max(4 * xc * (1 - xc), 0.0) ** 0.6 / 2 + 0.0012
                    cz = camber * 4 * xc * (1 - xc) * chord + side * half
                    a = ca * math.cos(stagger) - cz * math.sin(stagger) + sweep
                    c = ca * math.sin(stagger) + cz * math.cos(stagger) + lean
                    ang = base + c / r
                    pts.append((r * math.sin(ang), -(X_FAN + a), r * math.cos(ang)))
            rings.append(pts)
        m, k = len(rings[0]), len(xs)
        off = len(verts)
        for ring in rings:
            verts.extend(ring)
        for i in range(len(rings) - 1):
            for j in range(m):
                j2 = (j + 1) % m
                faces.append((off + i * m + j, off + i * m + j2, off + (i + 1) * m + j2, off + (i + 1) * m + j))
                rgb.append(BLADE_LE if j in (0, 2 * k - 2, 2 * k - 1) else BLADE)
        faces.append(tuple(off + (len(rings) - 1) * m + j for j in range(m)))       # tip
        rgb.append(BLADE)
    V = np.array(verts) + np.array(origin)
    o = geo.mesh_object('blades', V, faces, col=col, mat=mat)
    geo.tint(o, rgb)
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()
    return o


def ogv_ring(origin, col, mat, n=36):
    boxes = []
    for k in range(n):
        a = 2 * math.pi * (k + 0.5) / n
        r0, r1 = 0.74, 0.99
        rm = (r0 + r1) / 2
        c = Vector((rm * math.sin(a), -1.42, rm * math.cos(a))) + Vector(origin)
        R = Matrix.Rotation(-a, 3, 'Y') @ Matrix.Rotation(math.radians(12), 3, 'Z')
        boxes.append(geo.box('ogv', c, (0.012, 0.16, r1 - r0), col=col, mat=mat, rot=np.array(R)))
    return geo.flat_uv(geo.tint(geo.join(boxes, 'ogv'), (0.42, 0.43, 0.45)))


def cascade_ring(origin, col, mat):
    """The vane boxes that turn the fan air forward, open when the sleeve moves aft: a grid of light frames and dark slots."""
    rows, n = 10, 96
    prof = [(2.27 + 0.44 * i / rows, 1.172 - 0.022 * i / rows) for i in range(rows + 1)]
    o = rev_surface('cascade', prof, origin, col, mat, n=n)
    slot = np.array([[(0.030, 0.031, 0.033) if i % 2 and j % 8 else (0.30, 0.31, 0.32) for j in range(n)] for i in range(rows)])
    return geo.tint(o, slot.reshape(-1, 3))


def nacelle_strake(th, O, col, mat):
    """Vortex-control strake (chine): a large triangular plate at the fan cowl's shoulder, one on each side of the engine."""
    ex, ez = ELLIPSE
    tan = np.array([math.cos(th), 0.0, -math.sin(th)])                 # across the plate
    rows = []
    for x, h in ((0.98, 0.0), (1.20, 0.105), (1.45, 0.215), (1.66, 0.290), (1.72, 0.292), (1.80, 0.0)):
        r = float(np.interp(x, [p[0] for p in OUTER], [p[1] for p in OUTER])) - 0.012
        ring = []
        for rr, w in ((r, 0.022), (r + 0.35 * h, 0.011), (r + h, 0.004)):
            c = np.array([O[0] + rr * math.sin(th) * ex, O[1] - x, O[2] + rr * math.cos(th) * ez])
            ring.append((c + tan * w, c - tan * w))
        rows.append([p[0] for p in ring] + [p[1] for p in ring[::-1]])
    o = geo.grid_mesh('strake', np.array(rows), closed=True, col=col, mat=mat, cap0=True, cap1=True, sharp_cols=(0, 5))
    return geo.flat_uv(o, (0.40, th / (2 * math.pi) % 1))


def beam_fairing(th, O, col, mat, w=0.13, x1=4.12):
    """Pointed fairing over the reverser's hinge or latch beam: it runs along the cowl and past the sleeve's trailing edge."""
    ex, ez = ELLIPSE
    prof = OUTER + SLEEVE_OUT[1:]
    X = np.linspace(2.75, x1, geo.NS(14, 5))
    tan = np.array([math.cos(th), 0.0, -math.sin(th)])
    out = np.array([math.sin(th) * ex, 0.0, math.cos(th) * ez])
    rows = []
    for x in X:
        r = float(np.interp(x, [p[0] for p in prof], [p[1] for p in prof]))
        if x > 3.45:                                                   # straight on past the edge
            r = 1.0838 - (x - 3.45) * 0.17
        t = (x - X[0]) / (X[-1] - X[0])
        k = float(geo.smoothstep(0.0, 0.25, t))
        ww = w * (0.35 + 0.65 * k) * (1 - 0.94 * float(geo.smoothstep(0.62, 1.0, t)))
        hh = 0.028 * k * (1 - 0.6 * float(geo.smoothstep(0.7, 1.0, t)))
        deep = 0.05 * (1 - 0.8 * float(geo.smoothstep(0.6, 1.0, t)))
        rows.append([O + np.array([0, -x, 0]) + tan * ww * a + out * (r + b) for a, b in
                     ((-1, -deep), (-1, 0.0), (-0.72, hh), (0, hh * 1.25), (0.72, hh), (1, 0.0), (1, -deep))])
    o = geo.grid_mesh('beam', np.array(rows), closed=True, col=col, mat=mat, cap0=True, cap1=True)
    return geo.flat_uv(o, (0.75, th / (2 * math.pi) % 1 + 0.02))


def bifurcation(th, O, col, mat, w, x0, x1, r0=0.66, r1=1.02):
    """Streamlined wall across the bypass duct from the core cowl to the outer wall."""
    ex, ez = ELLIPSE
    tan = np.array([math.cos(th), 0.0, -math.sin(th)])
    out = np.array([math.sin(th) * ex, 0.0, math.cos(th) * ez])
    t = np.array([0.0, 0.012, 0.05, 0.13, 0.28, 0.5, 0.72, 0.9, 1.0])
    half = w * np.sqrt(np.clip(np.minimum(t / 0.22, 1), 0, 1)) * (1 - geo.smoothstep(0.55, 1.0, t) * 0.96)
    ring = [(x0 + (x1 - x0) * a, h) for a, h in zip(t, half)] + [(x0 + (x1 - x0) * a, -h) for a, h in zip(t[::-1], half[::-1])][1:-1]
    P = np.array([[O + np.array([0, -x, 0]) + tan * h + out * r for x, h in ring] for r in (r0, r1)])
    return geo.flat_uv(geo.tint(geo.grid_mesh('bifurcation', P, closed=True, col=col, mat=mat), (0.34, 0.345, 0.35)))


def soften(v, sigma):
    """Gaussian smoothing of a curve given at even steps."""
    k = np.exp(-0.5 * (np.arange(-4 * sigma, 4 * sigma + 1) / sigma) ** 2)
    return np.convolve(np.pad(v, 4 * sigma, mode='edge'), k / k.sum(), mode='valid')


TITAN = (0.52, 0.505, 0.485)          # bare metal of the pylon's front fairing and heat shield
PYLON = (0.56, 0.57, 0.58)


def pylon(side, col, mats):
    """Pylon: a rounded crest of bare metal from the fan cowl up to the wing's leading edge, slab-sided painted body between core
    cowl and wing, and a tail that rises to the wing with a scorched heat shield below."""
    import wing as WG
    y = LY.ENG_Y * side
    fr = WG.wing_frame(LY.ENG_Y)
    s_lip, ze = LY.ENG_S_LIP, LY.ENG_Z
    s = np.linspace(s_lip + 0.86, 17.80, 400)          # ends in front of the flap
    x = s - s_lip
    prof = OUTER + SLEEVE_OUT[1:]
    cowl = ze + np.interp(x, [p[0] for p in prof], [p[1] for p in prof]) * ELLIPSE[1]
    core = ze + np.interp(x, [p[0] for p in CORE], [p[1] for p in CORE])
    zw = np.array([float(WG.surf(fr, float(np.clip((v - fr['le']) / fr['c'], 0, 1)), False)[2]) for v in s])
    # underside: in the cowl, across the duct (the wall between the two duct halves), then from the core cowl up to the wing
    k = geo.smoothstep(1.75, 2.15, x)
    zb = (cowl - 0.10) * (1 - k) + (core - 0.05) * k
    x_tail = 4.10
    t = np.clip((x - x_tail) / (x[-1] - x_tail), 0, 1)
    z0 = ze + 0.612 - 0.05
    zb = np.where(x > x_tail, z0 + (zw[-1] - 0.05 - z0) * t ** 1.25, zb)
    # top: leaves the cowl, bends over to the leading edge and disappears in the wing
    x_le = fr['le'] - s_lip
    u = np.clip((x - x[0]) / (x_le + 0.12 - x[0]), 0, 1)
    z_le = float(WG.surf(fr, 0.0, False)[2]) + 0.10
    zt = np.where(x < x_le + 0.12, (cowl - 0.02) * (1 - u) + z_le * u + 0.13 * np.sin(np.pi * u) ** 1.0 * (1 - 0.35 * u), zw + 0.06)
    zt = np.maximum(soften(zt, 7), cowl * (x < 0.95) - 9 * (x >= 0.95))
    zb = soften(zb, 5)
    # flat sides: a side that curves along the engine shows its facets as bands where the sun grazes it
    w = 0.24 * np.sqrt(np.clip((x - x[0] + 0.01) / 1.05, 0, 1))
    w = soften(np.where(x > 4.7, 0.24 - 0.185 * (x - 4.7) / (x[-1] - 4.7), w), 3)
    p = 0.95 - 0.55 * geo.smoothstep(1.8, 3.4, x)                       # section exponent: round crest, slab-sided body
    seams = [2.62, 3.62, 4.40, 5.20, 6.05] if geo.DETAIL > 0.6 else []
    pick = np.unique(np.r_[np.linspace(0, 1, geo.NS(48, 14)) ** 1.1 * (x[-1] - x[0]) + x[0], [q + d for q in seams for d in (-0.005, 0.005)]])
    n = geo.NS(28, 8)
    a = 2 * math.pi * np.arange(n) / n
    v = np.linspace(0, 2 * math.pi, 721)
    rings, rgb = [], []
    for q in pick:
        b, tp, hw, e = (float(np.interp(q, x, f)) for f in (zb, zt, w, p))
        h = max(tp - b, 0.03)
        yy = hw * np.sign(np.sin(v)) * np.abs(np.sin(v)) ** e
        zz = b + h * (0.5 + 0.5 * np.sign(np.cos(v)) * np.abs(np.cos(v)) ** e)
        # points shared out by length and by turning angle: enough on the flat sides, enough on the round corners
        step = np.hypot(np.diff(yy), np.diff(zz))
        turn = np.abs(np.diff(np.unwrap(np.arctan2(np.diff(zz), np.diff(yy)))))
        f = np.r_[0, np.cumsum(step / step.sum() + np.r_[turn, 0] / turn.sum())] / 2
        g = np.interp(a / (2 * math.pi), f / f[-1], v)
        rings.append(np.column_stack([y + np.interp(g, v, yy), np.full(n, geo.S_CG - s_lip - q), np.interp(g, v, zz)]))
    P = np.array(rings)
    o = geo.grid_mesh(f'pylon_{"R" if side > 0 else "L"}', P, closed=True, col=col, mat=mats['pylon'], cap0=True, cap1=True)
    o.data.materials.append(mats['core'])
    mi = []
    for i in range(len(pick) - 1):
        q = (pick[i] + pick[i + 1]) / 2
        for j in range(n):
            low = math.cos((a[j] + math.pi / n)) < -0.72 and q > 3.7     # heat shield
            metal = q < x_le + 0.10 or low
            c = np.array(TITAN if metal else PYLON)
            if low:
                c = c * (0.42 + 0.35 * float(geo.smoothstep(4.0, 6.5, q)))
            if pick[i + 1] - pick[i] < 0.012 and any(abs(q - v) < 0.004 for v in seams):
                c = c * 0.38
            rgb.append(c)
            mi.append(1 if metal else 0)
    rgb += [PYLON] * (len(o.data.polygons) - len(rgb))
    mi += [0] * (len(o.data.polygons) - len(mi))
    o.data.polygons.foreach_set('material_index', mi)
    return geo.tint(o, rgb)


def build_engine(side, col, mats):
    idx = 2 if side > 0 else 1
    O = axis_frame(side)
    full = geo.DETAIL > 0.6
    R = lambda name, prof, mat, **k: rev_surface(name, prof, O, col, mats[mat], **k)
    # nacelle outer (fixed): bare lip, nose cowl + fan cowl; inlet: lip, perforated liner, fan case
    parts = [R('lip', LIP_OUT, 'inlet_lip', scarf=True), R('cowl', COWL, 'nacelle', scarf=True),
             R('lip_in', LIP_IN, 'inlet_lip', scarf=True, flip=True),
             R('inlet', INLET, 'engine_inner', scarf=True, flip=True, tile=0.096, tint=(0.135, 0.138, 0.145)),
             R('case', FAN_CASE, 'engine_inner', flip=True, tint=(0.060, 0.062, 0.066)),
             R('duct', DUCT, 'engine_inner', flip=True, tile=0.096, tint=(0.16, 0.165, 0.17)),
             R('core', CORE, 'core', ellipse=False, tint=(0.60, 0.60, 0.595), bands=[(4.151, 4.2, (0.2, 0.2, 0.2))]),
             R('noz', NOZZLE, 'exhaust', ellipse=False, tint=(0.33, 0.30, 0.275), bands=[(4.35, 4.5, (0.25, 0.225, 0.205))]),
             R('nozi', NOZZLE_IN, 'exhaust', ellipse=False, flip=True, tint=(0.055, 0.05, 0.047)),
             R('plug', PLUG, 'exhaust', ellipse=False, n=geo.NS(48, 12), tint=(0.105, 0.098, 0.094),
               bands=[(4.6, 4.9, (0.13, 0.12, 0.112))])]
    # behind the blade roots: splitter, hub and core inlet meet, no view into the hollow core
    parts += [R('split', [(1.02, 0.50), (1.08, 0.56), (1.16, 0.60)], 'core', ellipse=False, tint=(0.30, 0.30, 0.31)),
              R('hubwall', [(1.16, 0.40), (1.40, 0.52)], 'engine_inner', ellipse=False, tint=(0.05, 0.05, 0.052)),
              R('core_in', [(1.02, 0.50), (1.40, 0.52)], 'engine_inner', ellipse=False, n=geo.NS(48, 12), flip=True, tint=(0.05, 0.05, 0.052))]
    parts.append(pylon(side, col, mats))
    for k in (-1, 1):
        parts.append(nacelle_strake(math.radians(50) * k, O, col, mats['nacelle']))
    if full:
        parts += [R('vent', VENT, 'exhaust', ellipse=False, n=16, tint=(0.09, 0.085, 0.08)), ogv_ring(O, col, mats['engine_inner']),
                  cascade_ring(O, col, mats['cascade']), bifurcation(math.pi, O, col, mats['engine_inner'], 0.085, 1.75, 3.80),
                  beam_fairing(math.pi, O, col, mats['nacelle'])]
        for k in (-1, 1):
            parts.append(beam_fairing(math.radians(17.5) * k, O, col, mats['nacelle'], w=0.075, x1=4.02))
    nac = geo.join(parts, f'nacelle_{idx}')
    # thrust reverser translating sleeve (outer + inner skin)
    so = R('sleeve_o', SLEEVE_OUT, 'nacelle')
    si = R('sleeve_i', SLEEVE_IN, 'engine_inner', flip=True, tile=0.096, tint=(0.18, 0.185, 0.19), bands=[(3.40, 3.7, (0.34, 0.345, 0.35))])
    lipr = R('sleeve_lip', [(3.62, 1.046), (3.625, 1.038), (3.62, 1.030)], 'nacelle')
    rev = geo.join([so, si, lipr], f'reverser_{idx}')
    geo.set_origin(rev, (O[0], O[1] - 2.25, O[2]))
    # fan: blades + spinner, pivot on the axis at the fan plane
    blades = fan_blades(O, col, mats['fan'])
    spin = rev_surface('spinner', SPINNER, O, col, mats['spinner'], ellipse=False, n=geo.NS(48, 12), fit=True)
    fan = geo.join([blades, spin], f'fan_{idx}')
    geo.set_origin(fan, (O[0], O[1] - X_FAN, O[2]))
    # empties
    geo.empty(f'engine_{idx}', (O[0], O[1] - 1.6, O[2]), col)
    geo.empty(f'nozzle_{idx}', (O[0], O[1] - 4.46, O[2]), col)
    return dict(nacelle=nac, reverser=rev, fan=fan)


def build(col, mats):
    out = {}
    for side in (-1, 1):
        e = build_engine(side, col, mats)
        for k, v in e.items():
            out[v.name] = v
    return out
