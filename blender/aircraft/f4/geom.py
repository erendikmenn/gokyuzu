"""F-4E Phantom II 2020 "Terminator" geometry (pure numpy: no bpy, also imported by the overlay and texture scripts).

BODY FRAME, the frame everything is measured and drawn in: s = metres aft of the radome tip, y = metres to the right,
z = metres up, with the dorsal spine level and z = 0.07 at the main-wheel contact. Its numbers come from a bundle
adjustment of five photographs (camera.json, overlay.py; method and residuals in docs/aircraft/f4-veri.md section 10):
F1 73-1046 right front, F2 77-0296 left side, F5 head-on, F6 head-on close, and a top view that was only measured.
Published values used as they are: wing and tail planform (NASA TN D-6921, T.O. 1F-4E-1), 12 deg outer-panel dihedral,
23.25 deg stabilator anhedral, 6.4 / 4 / 3 % wing thickness, wheelbase 7.10 m, track 5.46 m.

GROUND FRAME: the parked aircraft stands about half a degree nose-up on its wheels (the nose tyres are 0.07 m lower than the
mains in the body frame). ground() is the one rigid transform; to_bl() adds the origin of src/aircraft/f4/spec.js: CG
1.95 m above the ground, 1.16 m ahead of the main wheels, 5.94 m behind the nose wheel. Blender X = y, Y = forward.
"""
import math
import numpy as np

from mesh import (MD, D2R, box, box_poly_extrude, catmull, chord_samples, cylinder, grid, loft_closed, pchip, revolve,
                  smoothstep, surface_piece, thick65, tube)

MAIN_S, NOSE_S = 10.77, 3.67
MAIN_CZ, NOSE_CZ = 0.07, 0.0          # tyre contact heights in the body frame
CG_AHEAD, CG_H = 1.16, 1.95           # spec.js contacts
PITCH = math.asin((MAIN_CZ - NOSE_CZ) / (MAIN_S - NOSE_S))
_C, _S = math.cos(PITCH), math.sin(PITCH)


def ground(P):
    """Body frame (s, y, z) -> ground frame (s, y, z above the ground)."""
    P = np.asarray(P, float)
    a, b = P[..., 0] - MAIN_S, P[..., 2] - MAIN_CZ
    return np.stack([MAIN_S + a * _C + b * _S, P[..., 1], b * _C - a * _S], -1)


def to_bl(P):
    """Body frame -> Blender (x right, y forward, z up, origin = CG)."""
    G = ground(P)
    return np.stack([G[..., 1], MAIN_S - CG_AHEAD - G[..., 0], G[..., 2] - CG_H], -1)


def from_bl(B):
    """Blender -> body frame (texture painter)."""
    B = np.asarray(B, float)
    a, b = MAIN_S - CG_AHEAD - B[..., 1] - MAIN_S, B[..., 2] + CG_H
    return np.stack([MAIN_S + a * _C - b * _S, B[..., 0], MAIN_CZ + a * _S + b * _C], -1)


def vec_bl(v):
    """Direction (ds, dy, dz) in the body frame -> Blender direction."""
    v = np.asarray(v, float)
    return np.stack([v[..., 1], -(v[..., 0] * _C + v[..., 2] * _S), v[..., 2] * _C - v[..., 0] * _S], -1)


def both(md):
    """Part + its mirror image."""
    out = MD(name=md.name)
    out.add(md)
    out.add(md.mirrored())
    return out


def outward(md, centre):
    """Flip a surface so that most of its area faces away from centre(P) -> (n, 3) reference points."""
    tot = 0.0
    for f in md.faces:
        P = md.verts[list(f)]
        n = np.cross(P[2] - P[0], P[-1] - P[1])
        m = P.mean(0)
        tot += np.dot(n, m - centre(m))
    return md.flipped() if tot < 0 else md


# ----------------------------------------------------------------------------------------------------------------------
# Fuselage. 13 control points per half section, top centre line (0) to bottom centre line (12):
#   2 canopy sill, 4 junction with the engine trunk, 5-6 trunk shoulder, 7 widest, 9 lower corner, 10-12 belly
COUNTS = [3, 5, 5, 5, 5, 5, 7, 6, 5, 4, 4, 4]
COL = np.r_[0, np.cumsum(COUNTS)]          # column of each control point
RIM = int(COL[2])
EDGE = int(COL[6])                         # lower side edge of the tail boom
NHALF = int(COL[-1]) + 1
CK_S0, CK_S1 = 3.05, 6.85                  # cockpit opening
JOIN = 6.95                                # intake shells and fuselage become one skin here
_ANG = np.array([0, 20, 40, 58, 74, 88, 100, 113, 127, 142, 155, 168, 180]) * D2R


def _sec(zt, zb, w, zw, nu=2.0, nl=2.0):
    """13 control points on a superelliptic section."""
    c, s = np.cos(_ANG), np.sin(_ANG)
    e = np.where(c >= 0, nu, nl)
    y = w * np.abs(s) ** (2 / e)
    z = zw + np.where(c >= 0, zt - zw, zw - zb) * np.sign(c) * np.abs(c) ** (2 / e)
    return np.column_stack([y, z])


def _pts(*yz):
    return np.array(yz, float)


# forward fuselage: radome and nose from ellipses, then the cockpit sides down to the end of the diverter channel
FWD = [
    (0.00, _sec(1.645, 1.605, 0.020, 1.625)),
    (0.04, _sec(1.672, 1.588, 0.043, 1.630)),
    (0.10, _sec(1.708, 1.566, 0.076, 1.638)),
    (0.25, _sec(1.796, 1.512, 0.158, 1.660)),
    (0.50, _sec(1.940, 1.448, 0.262, 1.700)),
    (0.75, _sec(2.030, 1.410, 0.338, 1.735)),
    (1.00, _sec(2.103, 1.390, 0.394, 1.765)),
    (1.42, _sec(2.208, 1.380, 0.456, 1.805)),
    (1.70, _sec(2.277, 1.372, 0.480, 1.825, 2.05, 2.05)),
    (2.00, _sec(2.348, 1.366, 0.500, 1.850, 2.10, 2.10)),
    (2.50, _sec(2.430, 1.360, 0.528, 1.880, 2.20, 2.20)),
    (3.05, _pts((0, 2.512), (.05, 2.511), (.10, 2.507), (.36, 2.40), (.50, 2.20), (.55, 1.98), (.557, 1.82), (.54, 1.66),
                (.48, 1.51), (.39, 1.42), (.27, 1.37), (.14, 1.355), (0, 1.355))),
    (3.20, _pts((0, 2.57), (.10, 2.56), (.19, 2.525), (.395, 2.405), (.515, 2.20), (.56, 1.98), (.565, 1.81), (.55, 1.655),
                (.49, 1.505), (.395, 1.42), (.27, 1.375), (.14, 1.36), (0, 1.36))),
    (3.40, _pts((0, 2.60), (.15, 2.59), (.285, 2.54), (.44, 2.41), (.535, 2.20), (.572, 1.98), (.575, 1.80), (.56, 1.65),
                (.50, 1.50), (.40, 1.42), (.27, 1.38), (.14, 1.37), (0, 1.37))),
    (3.80, _pts((0, 2.66), (.20, 2.65), (.385, 2.595), (.50, 2.45), (.57, 2.24), (.60, 2.02), (.602, 1.84), (.585, 1.67),
                (.525, 1.52), (.42, 1.44), (.28, 1.41), (.14, 1.405), (0, 1.405))),
    (4.30, _pts((0, 2.74), (.21, 2.73), (.405, 2.67), (.525, 2.52), (.60, 2.30), (.625, 2.08), (.63, 1.88), (.61, 1.69),
                (.55, 1.53), (.44, 1.45), (.30, 1.425), (.15, 1.42), (0, 1.42))),
    (5.20, _pts((0, 2.95), (.22, 2.94), (.42, 2.875), (.55, 2.74), (.64, 2.50), (.665, 2.20), (.665, 1.95), (.65, 1.72),
                (.58, 1.54), (.45, 1.46), (.30, 1.445), (.15, 1.44), (0, 1.44))),
    (5.75, _pts((0, 3.07), (.22, 3.06), (.412, 2.995), (.55, 2.87), (.645, 2.63), (.67, 2.30), (.67, 2.00), (.655, 1.75),
                (.60, 1.55), (.47, 1.46), (.30, 1.445), (.15, 1.44), (0, 1.44))),
    (6.30, _pts((0, 3.18), (.21, 3.17), (.382, 3.105), (.54, 2.965), (.64, 2.765), (.668, 2.45), (.67, 2.10), (.66, 1.78),
                (.61, 1.56), (.48, 1.47), (.30, 1.45), (.15, 1.445), (0, 1.445))),
    (6.85, _pts((0, 3.395), (.19, 3.367), (.345, 3.215), (.512, 3.02), (.636, 2.853), (.668, 2.50), (.67, 2.10), (.66, 1.78),
                (.61, 1.56), (.48, 1.47), (.30, 1.453), (.15, 1.45), (0, 1.45))),
    (6.95, _pts((0, 3.392), (.188, 3.364), (.344, 3.21), (.510, 3.022), (.636, 2.860), (.668, 2.50), (.67, 2.10), (.66, 1.78),
                (.61, 1.56), (.48, 1.47), (.30, 1.455), (.15, 1.453), (0, 1.453))),
]
# fuselage with the engine trunks. Rows ahead of JOIN only feed the intake shells (points 5-10)
UNI = [
    (5.45, _pts((0, 3.2), (.2, 3.15), (.36, 3.0), (.52, 2.85), (.70, 2.72), (.93, 2.685), (1.150, 2.585), (1.285, 2.11),
                (1.275, 1.71), (1.200, 1.497), (.93, 1.462), (.5, 1.46), (0, 1.46))),
    (5.90, _pts((0, 3.3), (.2, 3.25), (.36, 3.1), (.52, 2.93), (.68, 2.79), (.92, 2.755), (1.150, 2.645), (1.308, 2.11),
                (1.296, 1.695), (1.212, 1.490), (.93, 1.460), (.5, 1.46), (0, 1.46))),
    (6.40, _pts((0, 3.36), (.19, 3.32), (.35, 3.17), (.52, 2.98), (.655, 2.835), (.90, 2.812), (1.150, 2.680), (1.328, 2.11),
                (1.308, 1.680), (1.214, 1.485), (.90, 1.460), (.45, 1.455), (0, 1.455))),
    (6.95, _pts((0, 3.392), (.188, 3.364), (.344, 3.21), (.510, 3.022), (.636, 2.860), (.86, 2.845), (1.140, 2.700),
                (1.320, 2.10), (1.299, 1.660), (1.194, 1.482), (.80, 1.455), (.40, 1.453), (0, 1.453))),
    (7.50, _pts((0, 3.350), (.19, 3.330), (.352, 3.205), (.512, 3.020), (.630, 2.868), (.85, 2.845), (1.122, 2.690),
                (1.293, 2.12), (1.274, 1.680), (1.168, 1.485), (.80, 1.450), (.40, 1.450), (0, 1.450))),
    (7.80, _pts((0, 3.328), (.19, 3.310), (.356, 3.200), (.512, 3.018), (.626, 2.868), (.84, 2.840), (1.106, 2.685),
                (1.272, 2.12), (1.254, 1.690), (1.150, 1.486), (.80, 1.448), (.40, 1.448), (0, 1.448))),
    (8.50, _pts((0, 3.325), (.19, 3.308), (.360, 3.200), (.512, 3.018), (.622, 2.865), (.82, 2.830), (1.080, 2.680),
                (1.232, 2.12), (1.216, 1.700), (1.115, 1.488), (.80, 1.445), (.40, 1.445), (0, 1.445))),
    (9.30, _pts((0, 3.325), (.19, 3.308), (.362, 3.200), (.512, 3.018), (.620, 2.862), (.80, 2.822), (1.040, 2.670),
                (1.180, 2.12), (1.166, 1.700), (1.080, 1.490), (.80, 1.442), (.40, 1.440), (0, 1.440))),
    (10.60, _pts((0, 3.322), (.19, 3.306), (.362, 3.200), (.512, 3.018), (.620, 2.858), (.79, 2.810), (1.020, 2.640),
                 (1.165, 2.10), (1.150, 1.680), (1.070, 1.480), (.80, 1.425), (.40, 1.425), (0, 1.430))),
    (12.00, _pts((0, 3.320), (.19, 3.304), (.360, 3.196), (.510, 3.012), (.620, 2.845), (.78, 2.780), (1.005, 2.590),
                 (1.168, 2.05), (1.150, 1.620), (1.045, 1.420), (.74, 1.355), (.38, 1.365), (0, 1.385))),
    (13.20, _pts((0, 3.316), (.18, 3.298), (.345, 3.190), (.495, 2.998), (.612, 2.810), (.745, 2.695), (.930, 2.490),
                 (1.145, 1.98), (1.130, 1.570), (.985, 1.355), (.66, 1.275), (.33, 1.305), (0, 1.345))),
    (14.05, _pts((0, 3.310), (.165, 3.288), (.312, 3.180), (.455, 2.985), (.585, 2.765), (.695, 2.610), (.810, 2.420),
                 (1.095, 1.93), (1.085, 1.530), (.930, 1.315), (.60, 1.240), (.30, 1.285), (0, 1.340))),
    (14.55, _pts((0, 3.302), (.155, 3.278), (.292, 3.170), (.425, 2.975), (.545, 2.740), (.628, 2.560), (.690, 2.360),
                 (1.050, 1.93), (1.060, 1.530), (.910, 1.315), (.60, 1.240), (.30, 1.285), (0, 1.340))),
    (15.10, _pts((0, 3.292), (.145, 3.266), (.272, 3.160), (.395, 2.975), (.490, 2.770), (.555, 2.575), (.588, 2.370),
                 (.9, 1.9), (.9, 1.5), (.8, 1.3), (.6, 1.24), (.3, 1.28), (0, 1.34))),
    (15.72, _pts((0, 3.270), (.132, 3.244), (.248, 3.145), (.355, 2.980), (.430, 2.800), (.475, 2.620), (.485, 2.425),
                 (.9, 1.9), (.9, 1.5), (.8, 1.3), (.6, 1.24), (.3, 1.28), (0, 1.34))),
    (16.50, _pts((0, 3.212), (.118, 3.188), (.222, 3.102), (.318, 2.960), (.378, 2.810), (.405, 2.670), (.400, 2.520),
                 (.9, 1.9), (.9, 1.5), (.8, 1.3), (.6, 1.24), (.3, 1.28), (0, 1.34))),
    (17.30, _pts((0, 3.146), (.098, 3.126), (.186, 3.056), (.262, 2.945), (.304, 2.830), (.318, 2.720), (.306, 2.615),
                 (.9, 1.9), (.9, 1.5), (.8, 1.3), (.6, 1.24), (.3, 1.28), (0, 1.34))),
    (18.00, _pts((0, 3.046), (.070, 3.032), (.138, 2.982), (.190, 2.910), (.215, 2.840), (.220, 2.770), (.205, 2.705),
                 (.9, 1.9), (.9, 1.5), (.8, 1.3), (.6, 1.24), (.3, 1.28), (0, 1.34))),
    (18.20, _pts((0, 2.996), (.060, 2.984), (.118, 2.944), (.160, 2.886), (.180, 2.828), (.180, 2.770), (.166, 2.718),
                 (.9, 1.9), (.9, 1.5), (.8, 1.3), (.6, 1.24), (.3, 1.28), (0, 1.34))),
]
# underside of the tail boom behind the engine bays: side edge, scallop over the nozzle, keel flank, keel
UND = [
    (13.50, _pts((.880, 2.460), (.620, 2.285), (.330, 2.120), (.125, 1.780), (0, 1.600))),
    (14.05, _pts((.810, 2.420), (.575, 2.285), (.310, 2.110), (.115, 1.780), (0, 1.620))),
    (14.55, _pts((.690, 2.360), (.520, 2.275), (.285, 2.095), (.105, 1.800), (0, 1.660))),
    (15.10, _pts((.588, 2.370), (.440, 2.260), (.245, 2.085), (.100, 1.880), (0, 1.800))),
    (15.72, _pts((.485, 2.425), (.370, 2.290), (.220, 2.150), (.100, 2.035), (0, 2.000))),
    (16.50, _pts((.400, 2.520), (.320, 2.390), (.210, 2.300), (.100, 2.250), (0, 2.238))),
    (17.30, _pts((.306, 2.615), (.250, 2.545), (.170, 2.490), (.085, 2.466), (0, 2.460))),
    (18.00, _pts((.205, 2.705), (.170, 2.662), (.120, 2.638), (.060, 2.626), (0, 2.622))),
    (18.20, _pts((.166, 2.718), (.138, 2.688), (.098, 2.668), (.050, 2.658), (0, 2.655))),
]
UND_COUNTS = [6, 6, 6, 4]


def _table(T):
    return np.array([a for a, _ in T]), np.array([b for _, b in T])


_FWD, _UNI, _UND = _table(FWD), _table(UNI), _table(UND)
# head-on check (F5): the intake shoulder lies 3 cm lower than the side views alone suggest, fading out by s = 12
for _i, _s in enumerate(_UNI[0]):
    _k = float(np.interp(_s, [5.45, 5.9, 9.3, 12.0], [.6, 1, 1, 0]))
    _UNI[1][_i, 4:7, 1] -= _k * np.array([.022, .030, .030])
    _UNI[1][_i, 6, 0] -= _k * .008
_FWD[1][-2:, 4, 1] -= .022


def _half(T, s):
    P = pchip(T[0], T[1].reshape(len(T[0]), -1), s)[0].reshape(-1, 2)
    m = np.array([-1.0, 1.0])
    return catmull(P, COUNTS, ghost0=P[1] * m, ghost1=P[-2] * m)


_cache = {}


def fwd_half(s):
    k = ('f', round(float(s), 5))
    if k not in _cache:
        _cache[k] = _half(_FWD, s)
    return _cache[k]


def uni_half(s):
    k = ('u', round(float(s), 5))
    if k not in _cache:
        _cache[k] = _half(_UNI, s)
    return _cache[k]


def und_half(s):
    P = pchip(_UND[0], _UND[1].reshape(len(_UND[0]), -1), s)[0].reshape(-1, 2)
    U = pchip(_UNI[0], _UNI[1].reshape(len(_UNI[0]), -1), s)[0].reshape(-1, 2)
    return catmull(P, UND_COUNTS, ghost0=U[5], ghost1=P[-2] * [-1, 1])


def _ring(h, s):
    """Half section(s) -> closed ring: top, right side, bottom, left side."""
    s = np.broadcast_to(s, len(h))
    r = np.column_stack([s, h[:, 0], h[:, 1]])
    return np.concatenate([r, r[1:-1][::-1] * [1, -1, 1]])


def _strip(rows, name, flip_ref):
    md = grid(np.array(rows))
    md.name = name
    return outward(md, flip_ref)


def _axis(z):
    return lambda m: np.array([m[0], 0.0, z])


def rim(s):
    """Canopy sill (y, z) on the right at station s."""
    return fwd_half(s)[RIM]


def fwd_stations():
    return np.unique(np.round(np.r_[0, .015, .04, .07, .1, .16, .25, np.linspace(.35, 1.42, 11), np.linspace(1.55, 2.95, 12),
                                    np.linspace(CK_S0, 4.3, 11), np.linspace(4.42, 6.7, 18), CK_S1, JOIN], 4))


def forward_fuselage():
    S = fwd_stations()
    md = grid(np.array([_ring(fwd_half(s), s) for s in S]), wrap=True)
    C = 2 * NHALF - 2
    keep = []
    for f in md.faces:
        rows, cols = [i // C for i in f], [i % C for i in f]
        s0, s1 = S[min(rows)], S[max(rows)]
        if s0 >= CK_S0 - 1e-6 and s1 <= CK_S1 + 1e-6 and all(c <= RIM or c >= C - RIM for c in cols):
            continue
        keep.append(f)
    md.faces, md.mat = keep, ['skin'] * len(keep)
    outward(md, _axis(1.9))
    md.name = 'fuselage_fwd'
    return md


BAY_Q = ([6, 6.5, 7, 8, 9, 10, 12], [14.55, 14.27, 14.12, 14.07, 14.03, 14.00, 13.97])


def bay_edge(col):
    """Aft end of the lower skin (the arch of the engine bay) for a section column."""
    return float(np.interp(np.interp(col, COL, range(13)), *BAY_Q))


def centre_fuselage():
    """Skin from the intake join to the tail: the upper strip runs on to the tail cone, the lower one stops at the engine
    bays, the underside of the boom closes the tail above and between the nozzles."""
    out = MD(name='fuselage')
    S = np.unique(np.round(np.r_[JOIN, np.linspace(7.1, 13.2, 32), np.linspace(13.35, 14.55, 9), np.linspace(14.7, 18.2, 20)], 4))
    rows = []
    for s in S:
        h = uni_half(s)[:EDGE + 1]
        if s == JOIN:                                            # weld: same edge as the forward fuselage
            h = np.vstack([fwd_half(s)[:COL[4] + 1], h[COL[4] + 1:]])
        r = np.column_stack([np.full(len(h), s), h])
        rows.append(np.concatenate([r[::-1] * [1, -1, 1], r[1:]]))
    out.add(_strip(rows, 'up', _axis(2.5)), 'skin')
    rows = []
    SL = np.r_[S[S <= 13.2 + 1e-6], 13.2 + (np.arange(1, 9) / 8)]
    for s in SL:
        r = []
        for c in range(EDGE, NHALF):
            sc = s if s <= 13.2 + 1e-6 else 13.2 + (s - 13.2) * (bay_edge(c) - 13.2)
            r.append([sc, *uni_half(sc)[c]])
        r = np.array(r)
        rows.append(np.concatenate([r, r[:-1][::-1] * [1, -1, 1]]))
    out.add(_strip(rows, 'low', _axis(2.0)), 'skin')
    rows = []
    SU = np.r_[np.linspace(13.5, 14.55, 6), S[S > 14.56]]
    for s in SU:
        h = und_half(s)
        r = np.column_stack([np.full(len(h), s), h])
        rows.append(np.concatenate([r, r[:-1][::-1] * [1, -1, 1]]))
    out.add(_strip(rows, 'under', _axis(2.75)), 'metal')
    # tail cone cap: the brake-parachute door
    h = np.concatenate([uni_half(18.2)[:EDGE + 1], und_half(18.2)[1:]])
    ring, c, rows = _ring(h, 18.2), np.array([18.2, 0, 2.86]), []
    for a in np.linspace(0, 88, 8) * D2R:
        k = math.cos(a) * (1 - .06 * math.sin(a))
        rows.append(c + (ring - c) * [1, k, k] + [.30 * math.sin(a), 0, 0])
    out.add(outward(grid(np.array(rows), wrap=True, cap1=True), lambda m: c), 'metal')
    return out


#               s     half width  top    bottom
GUN = np.array([[0.965, .070, 1.225, 1.170], [0.975, .120, 1.258, 1.130], [1.00, .165, 1.278, 1.105], [1.08, .198, 1.288, 1.092],
                [1.30, .222, 1.315, 1.088], [1.45, .230, 1.385, 1.088], [1.62, .236, 1.52, 1.088], [2.00, .246, 1.60, 1.088], [2.60, .256, 1.62, 1.088],
                [2.95, .262, 1.62, 1.098], [3.40, .264, 1.62, 1.158], [3.80, .260, 1.62, 1.245], [4.30, .245, 1.62, 1.352],
                [4.85, .200, 1.62, 1.450]])
GUN_END = 3.49                             # front edge of the nose well; behind it the doors carry the shape on (gear.py)


def gun_fairing():
    """Fairing of the M61 under the radome: a pod with its own round front, sunk into the belly at the nose gear."""
    K = GUN
    S = np.r_[K[:4, 0], np.linspace(1.15, 1.7, 7), np.linspace(1.85, GUN_END, 12)]
    rows = []
    for s in S:
        w, zt, zb = pchip(K[:, 0], K[:, 1:], s)[0]
        zm = zb + min(.55 * (zt - zb), .20)
        a = np.linspace(0, 2 * math.pi, 40, endpoint=False)
        c, d = np.cos(a), np.sin(a)
        n = 2.3
        y = w * np.sign(c) * np.abs(c) ** (2 / n)
        z = zm + np.where(d > 0, zt - zm, zm - zb) * np.sign(d) * np.abs(d) ** (2 / n)
        rows.append(np.column_stack([np.full(40, s), y, z]))
    md = grid(np.array(rows), wrap=True, cap0=True, cap1=True)
    md.name = 'gun_fairing'
    return outward(md, lambda m: np.array([m[0], 0, 1.35])).set_mat('skin')


def nose_scoop():
    """Small ram-air scoop low on each side of the nose."""
    rows = []
    for s, h, d in ((2.84, .105, .062), (2.95, .11, .066), (3.10, .10, .050), (3.32, .08, .004)):
        z0 = 1.585
        y = [float(np.interp(z, *_side(fwd_half(s)))) for z in (z0 - h, z0, z0 + h)]
        rows.append([[s, y[0] - .03, z0 - h], [s, y[0] + d * .7, z0 - h * .85], [s, y[1] + d, z0], [s, y[2] + d * .7, z0 + h * .85],
                     [s, y[2] - .03, z0 + h]])
    md = grid(np.array(rows), wrap=True, cap0=True, cap1=True)
    md.name = 'nose_scoop'
    return both(outward(md, lambda m: np.array([m[0], .45, 1.585])).set_mat('skin'))


def _side(h):
    k = h[COL[3]:COL[10] + 1][::-1]
    return k[:, 1], k[:, 0]


# ----------------------------------------------------------------------------------------------------------------------
# Intakes: outer shell (points 5-10 of UNI), rounded lip, dark duct, splitter ramp, wall that ends the diverter channel
LIP_Q = ([5, 6, 7, 8, 9, 10], [5.500, 5.510, 5.540, 5.600, 5.672, 5.690])
C5, C10 = int(COL[5]), int(COL[10])
RAMP_IN = 0.722                            # face of the ramp towards the fuselage: the gap to the cockpit side is ~6 cm


def _shell_row(u):
    out = []
    for c in range(C5, C10 + 1):
        s0 = float(np.interp(np.interp(c, COL, range(13)), *LIP_Q))
        s = s0 + (JOIN - s0) * u
        out.append([s, *uni_half(s)[c]])
    return np.array(out)


def _inset(row, d, ds):
    """Offset an outer contour towards the duct by d, shifted by ds along s."""
    t = np.gradient(row[:, 1:], axis=0)
    t /= np.linalg.norm(t, axis=1)[:, None]
    n = np.column_stack([t[:, 1], -t[:, 0]])
    if np.mean(np.sum(n * (row[:, 1:] - [1.05, 2.0]), 1)) > 0:
        n = -n
    out = row.copy()
    out[:, 1:] += n * d
    out[:, 0] += ds
    out[0, 1], out[-1, 1] = row[0, 1], row[-1, 1]
    return out


def intake():
    out = MD(name='intake')
    ref = lambda m: np.array([m[0], .80, 2.05])
    lip0 = _shell_row(0)
    rows = [_shell_row(u) for u in np.linspace(0, 1, 12)]
    out.add(outward(grid(np.array(rows)), ref), 'skin')
    lip = [_inset(lip0, .046, .070), _inset(lip0, .042, .016), _inset(lip0, .030, -.006), _inset(lip0, .014, -.008), lip0]
    md = grid(np.array(lip))
    md.sharp = []
    # orientation from the outer two rows
    P = md.verts[list(md.faces[-len(lip0) // 2])]
    n = np.cross(P[2] - P[0], P[-1] - P[1])
    out.add(md.flipped() if np.dot(n, P.mean(0) - [6.2, .8, 2.05]) < 0 else md, 'skin')
    # duct: the lip contour closed by the ramp wall, turning into the circle of the compressor face
    n_wall = 10
    loops = []
    for s in (None, 6.0, 6.4, 6.8, 7.2, 7.7, 8.2):
        if s is None:
            o = lip[0]
        else:
            o = _inset(np.array([[s, *uni_half(s)[c]] for c in range(C5, C10 + 1)]), .05, 0)
        wall_s = 5.74 if s is None else s
        w = np.column_stack([np.full(n_wall, wall_s), np.full(n_wall, .924), np.linspace(o[-1, 2], o[0, 2], n_wall + 2)[1:-1]])
        o = o.copy()
        o[[0, -1], 1] = .924
        L = np.concatenate([o, w])
        t = 0 if s is None else float(smoothstep(6.4, 8.2, s))
        a = np.arctan2(L[:, 2] - 2.07, L[:, 1] - 1.12)
        L[:, 1] = L[:, 1] * (1 - t) + (.72 + .49 * np.cos(a)) * t
        L[:, 2] = L[:, 2] * (1 - t) + (1.95 + .49 * np.sin(a)) * t
        loops.append(L)
    d = outward(grid(np.array(loops), wrap=True), lambda m: np.array([m[0], 1.12 if m[0] < 7 else .8, 2.05])).flipped()
    out.add(d, 'duct')
    hub = np.array([8.2, .72, 1.95])
    f = revolve([(0, .49), (0.001, .17), (-.30, .02)], hub, n=36, close0=False)
    out.add(f, 'fan')
    # splitter ramp: a solid wedge, thin at the front, hinge at 5.17-5.36
    st = np.array([[4.690, 4.900], [5.170, 5.360], [5.470, 5.680], [6.200, 6.200], [6.450, 6.450]])
    yo = [.738, .822, .930, .930, .900]
    zt = [2.622, 2.655, 2.672, 2.742, 2.752]
    zb = [1.450, 1.404, 1.372, 1.470, 1.485]                  # straight lower edge, 9 cm down over the plate (photo 48382661727)
    rows = []
    for (a, b), y, t, q in zip(st, yo, zt, zb):
        rows.append([[a, RAMP_IN, t], [a, y, t], [b, y, q], [b, RAMP_IN, q]])
    md = grid(np.array(rows), wrap=True, cap0=True, cap1=True)
    out.add(outward(md, lambda m: np.array([m[0], .80, 2.05])), 'skin')
    # end of the diverter channel
    W = np.array([[6.35, .640], [6.62, RAMP_IN + .002], [6.955, RAMP_IN + .002], [6.955, .600], [6.35, .600]])
    top = np.array([2.750, 2.775, 2.805, 2.810, 2.750])
    V = np.r_[np.c_[W, np.full(5, 1.480)], np.c_[W, top]]
    F = [tuple(range(5)), tuple(range(9, 4, -1))] + [(i, (i + 1) % 5, 5 + (i + 1) % 5, 5 + i) for i in range(5)]
    out.add(outward(MD(V, F), lambda m: np.array([6.75, .66, 2.1])), 'skin')
    # roof and floor between the cockpit side and the shell, from the end of the channel to the join
    for cf, cu in ((int(COL[4]), C5), (int(COL[9]), C10)):
        rows = [[[s, *(fwd_half(s)[cf] * (1 - t) + uni_half(s)[cu] * t)] for t in np.linspace(0, 1, 4)] for s in np.linspace(6.30, JOIN, 6)]
        inside = -.045 if cf == int(COL[4]) else .035            # the edge turns in, so that no slit shows over the ramp
        rows.insert(0, [[p[0] + .004, p[1], p[2] + inside] for p in rows[0]])
        out.add(outward(grid(np.array(rows)), lambda m: np.array([m[0], m[1], 2.1])), 'skin')
    return both(out)


# ----------------------------------------------------------------------------------------------------------------------
# Windscreen, two canopies, the fixed frame between them
CAN_TOP = np.array([[3.05, 2.514], [3.60, 2.785], [4.15, 3.055], [4.32, 3.118], [4.50, 3.170], [4.80, 3.232], [5.00, 3.268],
                    [5.35, 3.328], [5.60, 3.360], [6.00, 3.390], [6.50, 3.404], [6.85, 3.395]])
CAN_FLAT = np.array([[3.05, .05], [3.25, .135], [3.60, .150], [4.15, .115], [4.70, .02], [6.85, .02]])   # flat front pane
#            base            top   (station of the front and rear edges at the sill and on the centre line)
SEG = {'windscreen': ((3.05, 3.05), (4.300, 4.150)), 'canopy': ((4.305, 4.155), (5.240, 5.420)),
       'mid': ((5.245, 5.425), (5.760, 5.630)), 'canopy_rear': ((5.765, 5.635), (6.705, 6.795)), 'aft': ((6.710, 6.800), (6.85, 6.85))}
NPHI = 15


def canopy_point(s, k, lift=0.0):
    """Point of the canopy surface at station s; k = -1 (left sill) .. 0 (top) .. 1 (right sill)."""
    ry, rz = rim(s)
    zt = float(pchip(CAN_TOP[:, 0], CAN_TOP[:, 1], s)[0])
    fl = min(float(np.interp(s, CAN_FLAT[:, 0], CAN_FLAT[:, 1])), ry * .7)
    a = abs(k)
    L = fl / (fl + .75 * (ry - fl) + (zt - rz) * .75)
    if a <= L:
        y, z = fl * a / max(L, 1e-6), zt
    else:
        t = (a - L) / (1 - L) * math.pi / 2
        y, z = fl + (ry - fl) * math.sin(t) ** .94, rz + (zt - rz) * math.cos(t) ** .94
    c = np.array([y, z]) - [0, rz - .15]
    c = c / np.linalg.norm(c) * lift
    return np.array([s, math.copysign(y + c[0], k) if k else 0.0, z + c[1]])


def canopy_piece(name, n=8, lift=0.0, u0=0.0, u1=1.0, k0=-1.0, k1=1.0, nk=None):
    (b0, t0), (b1, t1) = SEG[name]
    K = np.linspace(k0, k1, nk or 2 * NPHI + 1)
    rows = []
    for u in np.linspace(u0, u1, n + 1):
        r = []
        for k in K:
            h = math.cos(k * math.pi / 2)
            a, b = b0 + (t0 - b0) * h, b1 + (t1 - b1) * h
            r.append(canopy_point(a + (b - a) * u, k, lift))
        rows.append(r)
    return outward(grid(np.array(rows)), lambda m: np.array([m[0], 0, 2.4]))


def canopy_frame(name, wf=.055, wa=.055):
    """Raised metal frame: bows at both ends and the two sill rails."""
    (b0, t0), (b1, t1) = SEG[name]
    L = (b1 - b0 + t1 - t0) / 2
    out = MD(name=name + '_frame')
    for u0, u1 in ((0, wf / L), (1 - wa / L, 1)):
        if u1 > u0:
            out.add(canopy_piece(name, 1, .008, u0, u1))
    for k0, k1 in ((-1, -.90), (.90, 1)):
        out.add(canopy_piece(name, 8, .008, wf / L * .9, 1 - wa / L * .9, k0, k1, nk=3))
    return out.set_mat('frame')


# ----------------------------------------------------------------------------------------------------------------------
# Wing: flat inner panel (0 deg), fold at 4.064 m, outer panel +12 deg with the dogtooth and the slats
FOLD = 4.064
TIP = 5.855
DIH = 12 * D2R
WING_Z, WING_REF = 1.612, 10.40            # chord plane at the fold; station the incidence turns about
OUT_LE = np.array([[4.064, 9.740], [4.60, 10.480], [5.10, 11.190], [5.50, 11.800], [5.72, 12.190], [5.855, 12.430]])


def wing_le(y):
    return 5.34 + 1.2534 * y if y <= FOLD else float(pchip(OUT_LE[:, 0], OUT_LE[:, 1], y)[0])


def wing_inc(y):
    """Incidence: 1 deg at the root, none from the fold outwards (both tip edges of F1, F2 and F6 lie at one height)."""
    return math.tan(D2R) * float(np.interp(y, [1.3, FOLD], [1, 0]))


def wing_te(y):
    return 12.50 + 0.233 * y


def wing_tc(y):
    return float(np.interp(y, [0, FOLD, TIP], [.064, .040, .030]))


def hinge_s(y):
    """Hinge line of flap and aileron."""
    return 11.75 + .257 * (y - 1.28)


def slat_s(y):
    """Trailing edge of the slats on the upper surface."""
    if y <= FOLD:
        return wing_le(y) + float(np.interp(y, [2.42, 4.0], [.55, .37]))
    return wing_le(y) + float(np.interp(y, [4.1, 5.72], [.52, .17]))


def gear_bulge(s, y):
    """Height of the oval bulge over the main wheel well."""
    r = np.hypot((s - 9.95) / 1.62, (y - 1.70) / .56)
    return .070 * (1 - smoothstep(.55, 1.0, r))


def wing_loop(y, c0, c1, n, outer=False):
    le, c = wing_le(y), wing_te(y) - wing_le(y)
    d = DIH if outer else 0.0
    z = WING_Z + (y - FOLD) * math.tan(DIH) if outer else WING_Z
    P = surface_piece(np.array([le, y, z]), c, ((1, 0, 0), (0, -math.sin(d), math.cos(d))), c0, c1, wing_tc(y), n)
    P[:, 2] -= (P[:, 0] - WING_REF) * wing_inc(y)
    if not outer:
        up = np.arange(len(P)) <= n
        P[up, 2] += gear_bulge(P[up, 0], y)
        P[~up, 2] -= .35 * gear_bulge(P[~up, 0], y)
    return P


def wing_panel(y0, y1, f0, f1, n, nspan=None, outer=False, g0=0.0, g1=0.0, caps=True):
    """Panel between the chordwise limits f0(y), f1(y) (stations; None = leading / trailing edge)."""
    loops = []
    for y in np.linspace(y0, y1, (nspan or max(1, int(round((y1 - y0) / .14)))) + 1):
        le, c = wing_le(y), wing_te(y) - wing_le(y)
        a = 0.0 if f0 is None else (f0(y) + g0 - le) / c
        b = 1.0 if f1 is None else (f1(y) - g1 - le) / c
        loops.append(wing_loop(y, a, b, n, outer))
    return outward(loft_closed(loops, caps, caps), lambda p: np.array([p[0], p[1], WING_Z - (p[0] - WING_REF) * wing_inc(p[1])
                                                           + (max(p[1] - FOLD, 0) * math.tan(DIH) if outer else 0)]))


def wing_wall(y, f0, f1, sg, n=12, outer=False):
    """Side wall of a slat, flap or aileron bay: the wing section between two stations, facing sg (+1 outboard)."""
    le, c = wing_le(y), wing_te(y) - wing_le(y)
    P = wing_loop(y, 0.0 if f0 is None else (f0(y) - le) / c, 1.0 if f1 is None else (f1(y) - le) / c, n, outer)
    return outward(MD(P, [tuple(range(len(P)))]), lambda m: m - [0, sg, 0])


def wing_right():
    """Fixed wing. The panels are open at their joints (a full section there would stand in the wheel well); only the side
    walls of the bays behind the slats and ahead of the hinge line are closed."""
    fx = MD(name='wing')
    fx.add(wing_panel(.95, 1.27, None, None, 34, 2, caps=False))
    fx.add(wing_panel(1.27, 2.42, None, hinge_s, 30, caps=False))
    fx.add(wing_panel(2.42, 4.00, slat_s, hinge_s, 24, caps=False))
    fx.add(wing_panel(4.00, FOLD, None, None, 30, 1, caps=False))
    fx.add(wing_panel(FOLD, 4.10, None, None, 30, 1, outer=True, caps=False))
    fx.add(wing_panel(4.10, 5.72, slat_s, None, 22, outer=True, caps=False))
    fx.add(wing_panel(5.72, 5.80, None, None, 26, 1, outer=True, caps=False))
    for y, f0, f1, sg, o in ((1.27, hinge_s, None, 1, False), (2.42, None, slat_s, 1, False), (4.00, None, slat_s, -1, False), (4.00, hinge_s, None, -1, False),
                             (4.10, None, slat_s, 1, True), (5.72, None, slat_s, -1, True)):
        fx.add(wing_wall(y, f0, f1, sg, outer=o))
    # tip cap: the section closes over the last 5 cm
    loops = []
    for y, k in ((5.80, 1), (5.835, .8), (TIP, .28)):
        P = wing_loop(y, 0, 1, 26, True)
        n = len(P)
        up, lo = P[:27], np.vstack([P[27:], P[:1]])[::-1]
        mid = (up + lo) / 2
        loops.append(np.vstack([mid + (up - mid) * k, (mid + (lo - mid) * k)[::-1][:-1]]))
    fx.add(outward(loft_closed(loops), lambda p: np.array([p[0], p[1], WING_Z + (p[1] - FOLD) * math.tan(DIH)])))
    return {'wing': fx.set_mat('skin')}


# ----------------------------------------------------------------------------------------------------------------------
# Stabilators (all-moving, 23.25 deg anhedral)
STAB_ANH = 23.25 * D2R
STAB_Y0, STAB_Y1 = .30, 2.475
STAB_ZR = 2.68                             # chord plane at y = 0.4, neutral
STAB_PIVOT = 17.05


def stab_le(y):
    return 15.71 + .9147 * (y - .4)


def stab_te(y):
    return 18.04 + .063 * (y - .4)


def stab_z(y):
    return STAB_ZR - (y - .4) * math.tan(STAB_ANH)


def stabilator_right(deflect=0.0):
    """deflect: degrees, positive = trailing edge down (only the photo overlays use it)."""
    loops = []
    for y in np.r_[np.linspace(STAB_Y0, STAB_Y1 - .02, 15), STAB_Y1]:
        le = np.array([stab_le(y), y, stab_z(y)])
        loops.append(surface_piece(le, stab_te(y) - stab_le(y), ((1, 0, 0), (0, math.sin(STAB_ANH), math.cos(STAB_ANH))), 0, 1,
                                   float(np.interp(y, [.3, 2.45, 2.475], [.04, .035, .018])), 26))
    md = outward(loft_closed(loops), lambda p: np.array([p[0], p[1], stab_z(p[1])])).set_mat('skin')
    if deflect:
        md.verts = rotate(md.verts, (STAB_PIVOT, .4, STAB_ZR), (0, math.cos(STAB_ANH), -math.sin(STAB_ANH)), deflect)
    return md


def rotate(V, p, ax, deg):
    """Rotate about the axis ax through p; positive = trailing edge down for an axis that points right."""
    a = np.asarray(ax, float) / np.linalg.norm(ax)
    V = np.asarray(V, float) - p
    # (aft, right, up) is right-handed: a positive turn about "right" moves aft points down
    t = deg * D2R
    c, s = math.cos(t), math.sin(t)
    return V * c + np.cross(a, V) * s + np.outer(V @ a, a) * (1 - c) + p


# ----------------------------------------------------------------------------------------------------------------------
# Fin and rudder
FIN_LE = np.array([[3.08, 13.07], [3.30, 13.54], [4.66, 16.449], [4.76, 16.68], [4.84, 16.88], [4.90, 17.06], [4.94, 17.24],
                   [4.965, 17.46], [4.975, 17.66]])
FIN_TE = np.array([[3.08, 18.19], [3.15, 18.20], [4.66, 18.33], [4.975, 18.37]])
RUD_Z0, RUD_Z1 = 3.165, 4.665


def fin_le(z):
    return float(np.interp(z, FIN_LE[:, 0], FIN_LE[:, 1]))


def fin_te(z):
    return float(np.interp(z, FIN_TE[:, 0], FIN_TE[:, 1]))


def rudder_s(z):
    return 17.345 + .4386 * (z - 3.165)


def fin_loop(z, f0, f1, n, g=0.0):
    a, b = fin_le(z), fin_te(z)
    c = b - a
    t = float(np.interp(z, [3.1, 4.66, 4.93, 4.975], [.165, .062, .050, .018]))
    # keep the leading edge of the long root chord thin
    c0 = 0.0 if f0 is None else (f0(z) + g - a) / c
    c1 = 1.0 if f1 is None else (f1(z) - g - a) / c
    return surface_piece(np.array([a, 0, z]), c, ((1, 0, 0), (0, 1, 0)), c0, c1, t / c, n)


def fin_parts():
    ref = lambda p: np.array([p[0], 0, p[2]])
    fx = MD(name='fin')
    fx.add(outward(loft_closed([fin_loop(z, None, None, 34) for z in (3.08, RUD_Z0)]), ref))
    fx.add(outward(loft_closed([fin_loop(z, None, rudder_s, 30) for z in np.linspace(RUD_Z0, RUD_Z1, 9)]), ref))
    fx.add(outward(loft_closed([fin_loop(z, None, None, 34) for z in (RUD_Z1, 4.72, 4.78, 4.84, 4.89, 4.93, 4.96, 4.975)]), ref))
    rud = outward(loft_closed([fin_loop(z, rudder_s, None, 9, g=.006) for z in np.linspace(RUD_Z0 + .006, RUD_Z1 - .006, 7)]), ref)
    return {'fin': fx.set_mat('skin'), 'rudder': rud.set_mat('skin')}


def tail_details():
    """Fuel-dump mast above the tail cone, arresting hook under the keel."""
    out = MD(name='tail_details')
    P = [(16.90, .035), (18.42, .045), (18.47, .060), (18.60, .115)]
    poly = [(s, w) for s, w in P] + [(s, -w) for s, w in P[::-1]]
    out.add(box_poly_extrude(poly, 3.112, 3.166, axis='z'), 'skin')
    out.add(tube([(14.55, 0, 1.560), (15.0, 0, 1.675), (15.6, 0, 1.880), (16.45, 0, 2.140)], .052, 10), 'dark')
    out.add(tube([(16.40, 0, 2.15), (16.55, 0, 2.17), (16.56, 0, 2.06), (16.50, 0, 2.00)], .022, 8), 'dark')
    return out


# ----------------------------------------------------------------------------------------------------------------------
# Engines: J79 nozzles, thrust line 5.25 deg, slanted exit
NOZ_Y, NOZ_Z, NOZ_S1 = .585, 1.735, 14.78
NOZ_TILT = 5.25 * D2R


def nozzle(side):
    n = 60
    a = np.linspace(0, 2 * math.pi, n, endpoint=False)
    ax = np.array([math.cos(NOZ_TILT), 0, -math.sin(NOZ_TILT)])
    up = np.array([math.sin(NOZ_TILT), 0, math.cos(NOZ_TILT)])
    c1 = np.array([NOZ_S1, side * NOZ_Y, NOZ_Z - .02])

    def ring(d, r):
        return c1 + ax * d + r * (np.sin(a)[:, None] * up + np.cos(a)[:, None] * [0, 1, 0])
    ref = lambda m: c1 + ax * np.dot(m - c1, ax)
    out = MD(name='nozzle')
    out.add(outward(grid(np.array([ring(d, r) for d, r in ((-1.0, .455), (-.72, .472), (-.62, .482), (-.30, .482), (0, .470))]), wrap=True), ref), 'nozzle')
    out.add(grid(np.array([ring(0, .470), ring(.004, .458), ring(-.01, .448)]), wrap=True), 'nozzle')
    out.add(outward(grid(np.array([ring(-.01, .448), ring(-.35, .40), ring(-.60, .33), ring(-.95, .40), ring(-1.0, .40)]), wrap=True, cap1=True), ref).flipped(), 'nozzle_in')
    return out


def engine_bay():
    """Dark lining of the engine bays 14 mm inside the skin, with its rolled aft edge, and the bulkhead at its front."""
    out = MD(name='engine_bay')
    rows = []
    for t in (0, .004, .25, .5, .75, 1):                        # from the aft edge forwards
        r = []
        for c in range(EDGE, NHALF):
            se = bay_edge(c)
            sc = se + (13.30 - se) * t
            y, z = uni_half(sc)[c]
            k = 0 if t == 0 else .014
            d = np.array([y - .45, z - 1.95])
            d /= np.linalg.norm(d)
            r.append([sc, max(y - k * d[0], 0) if c < NHALF - 1 else 0.0, z - k * d[1]])
        r = np.array(r)
        rows.append(np.concatenate([r, r[:-1][::-1] * [1, -1, 1]]))
    out.add(outward(grid(np.array(rows)), _axis(2.0)).flipped(), 'dark')
    h = uni_half(13.32)
    r = _ring(h, 13.32)
    c = np.array([13.32, 0, 2.0])
    out.add(MD(np.vstack([c + (r - c) * [1, .985, .985], c]), [(i, (i + 1) % len(r), len(r)) for i in range(len(r))]), 'dark')
    n = np.cross(r[1] - c, r[0] - c)
    if n[0] > 0:                                                # the visible face looks aft
        out.faces[-len(r):] = [f[::-1] for f in out.faces[-len(r):]]
    return out


# ----------------------------------------------------------------------------------------------------------------------
# Parts only the 2020 has (own node: older schemes hide them)
def parts_2020():
    out = MD(name='parts_2020')
    # big trapezoid blade on the spine, small blade ahead of it
    out.add(box_poly_extrude([(11.02, 3.30), (11.37, 3.30), (11.32, 3.615), (11.13, 3.615)], -.014, .014, axis='y'), 'black')
    out.add(box_poly_extrude([(10.23, 3.30), (10.37, 3.30), (10.35, 3.41), (10.28, 3.41)], -.009, .009, axis='y'), 'black')
    out.add(box_poly_extrude([(7.40, 3.34), (7.49, 3.34), (7.47, 3.46), (7.43, 3.46)], -.008, .008, axis='y'), 'black')
    # aft-facing antenna body at the fin tip
    out.add(revolve([(0, .0), (.03, .030), (.10, .055), (.22, .070), (.40, .074), (.47, .070), (.47, .052), (.53, .046), (.56, .012)],
                    (17.90, 0, 4.825), n=20), 'black')
    # RWR caps on the wing-tip leading edges
    cap = revolve([(0, .0), (.010, .028), (.040, .046), (.09, .050), (.15, .044), (.25, .026)],
                  (12.300, 5.805, wing_tip_z(12.40) + .012), n=18, close1=True)
    out.add(both(cap), 'black')
    return out


def wing_tip_z(s):
    return WING_Z + (TIP - FOLD) * math.tan(DIH)


# ----------------------------------------------------------------------------------------------------------------------
# Stores: 370 gal wing tanks on the outer pylons, 600 gal centreline tank, inner pylons
TANK_PROF = np.array([[0, .004], [.06, .040], [.20, .086], [.45, .146], [.80, .210], [1.20, .264], [1.70, .306], [2.20, .326], [2.70, .331],
                      [3.60, .331], [4.10, .316], [4.60, .280], [5.10, .222], [5.55, .148], [5.88, .076], [6.05, .030], [6.11, .004]])
TANK_Y, TANK_S0 = 3.34, 6.90
TANK_Z0, TANK_Z1 = .912, 1.068


def _body(prof, p0, p1, n):
    ax = np.asarray(p1, float) - p0
    L = np.linalg.norm(ax)
    x = np.sort(np.r_[prof[:, 0], (prof[1:, 0] + prof[:-1, 0]) / 2])
    r = pchip(prof[:, 0], prof[:, 1], x)
    return revolve(np.column_stack([x * L / prof[-1, 0], r]), p0, axis=ax, n=n)


def pylon(y, top, bottom, t, zt, zb):
    """Pylon between the wing (stations top) and a store (stations bottom): a thin symmetric section."""
    rows = []
    for (a, b), z in ((top, zt), (bottom, zb)):
        x = np.linspace(0, 1, 9)
        w = t / 2 * np.array([0, .62, .88, 1, 1, .95, .75, .42, .03])
        up = np.column_stack([a + (b - a) * x, y + w, np.full(9, z)])
        lo = np.column_stack([a + (b - a) * x, y - w, np.full(9, z)])[::-1][1:-1]
        rows.append(np.vstack([up, lo]))
    return outward(grid(np.array(rows), wrap=True, cap0=True, cap1=True), lambda m: np.array([m[0], y, m[2]]))


def wing_tank():
    out = MD(name='wing_tank')
    out.add(_body(TANK_PROF, (TANK_S0, TANK_Y, TANK_Z0), (TANK_S0 + 6.11, TANK_Y, TANK_Z1), 36), 'tank')
    out.add(pylon(TANK_Y, (9.97, 11.94), (9.74, 12.03), .090, 1.585, 1.25), 'skin')
    return out


CL_PROF = np.array([[0, .004], [.08, .055], [.30, .132], [.70, .226], [1.20, .310], [1.80, .372], [2.40, .400], [3.00, .406], [3.90, .406],
                    [4.60, .384], [5.20, .326], [5.70, .242], [6.10, .150], [6.35, .070], [6.45, .004]])


def centre_tank():
    out = MD(name='centre_tank')
    out.add(_body(CL_PROF, (6.30, 0, .805), (12.75, 0, .915), 40), 'tank')
    out.add(pylon(0, (7.7, 10.9), (7.7, 10.9), .12, 1.47, 1.20), 'skin')
    return out


def inner_pylon():
    """Weapon pylon at y = 2.06: slim neck under the wing, thicker body with a long rounded nose."""
    y = 2.06
    body = [(7.12, 1.085), (7.15, 1.16), (7.24, 1.235), (7.42, 1.300), (7.75, 1.360), (8.15, 1.400), (8.38, 1.42), (9.84, 1.42),
            (9.80, 1.36), (9.60, 1.10), (9.45, 1.055), (7.20, 1.055)]
    neck = [(8.38, 1.40), (8.42, 1.57), (9.95, 1.57), (9.84, 1.40)]
    out = MD(name='inner_pylon')
    out.add(box_poly_extrude(body, y - .063, y + .063, axis='y'))
    out.add(box_poly_extrude(neck, y - .036, y + .036, axis='y'))
    return out.set_mat('skin')


def chaff_boxes():
    """Countermeasure boxes on both faces of the inner pylon (front views F5 and F6)."""
    out = MD(name='chaff')
    for y0, y1 in ((1.896, 1.994), (2.126, 2.240)):
        out.add(box_poly_extrude([(9.18, 1.13), (9.18, 1.30), (9.21, 1.321), (9.74, 1.321), (9.74, 1.105), (9.21, 1.105)], y0, y1, axis='y'))
    return out.set_mat('dark')


def slat_fairings():
    """Three small bullet fairings over the slat tracks and the plate that stands on the fold line."""
    out = MD(name='slat_fairings')
    for y, s0, r in ((2.672, 8.74, .058), (3.150, 9.32, .043), (3.755, 10.09, .052)):
        z = 1.520
        out.add(_body(np.array([[0, .004], [.02, r * .62], [.06, r * .92], [.12, r], [.26, r * .92], [.46, r * .30], [.50, .004]]),
                      (s0, y, z), (s0 + .50, y, z + .035), 14))
    out.add(box_poly_extrude([(10.30, 1.600), (10.36, 1.715), (10.48, 1.765), (10.68, 1.795), (10.90, 1.803), (10.955, 1.780), (10.97, 1.600)],
                             FOLD + .006, FOLD + .018, axis='y'))
    return out.set_mat('skin')


# ----------------------------------------------------------------------------------------------------------------------
# EL/L-8222 pod in the left forward Sparrow well (F6: olive dome; F9: cream tube with a grille under its aft end)
POD_Y, POD_Z, POD_R = -.490, 1.275, .139
POD_S0, POD_S1 = 4.36, 7.00


def ecm_pod():
    """Diameter, height and side offset measured in F6; the length is an estimate from the aft end in F9."""
    out = MD(name='pod')
    dome = [(POD_R * math.sin(a), .16 * (1 - math.cos(a))) for a in np.linspace(.04, math.pi / 2, 8)]
    out.add(revolve([(x, r) for r, x in dome] + [(.30, POD_R)], (POD_S0, POD_Y, POD_Z), axis=(1, 0, 0), n=28), 'pod_nose')
    L = POD_S1 - POD_S0
    out.add(revolve([(.30, POD_R), (L - .05, POD_R), (L - .015, POD_R * .93), (L, POD_R * .78), (L, .004)], (POD_S0, POD_Y, POD_Z),
                    axis=(1, 0, 0), n=28), 'pod')
    b = POD_Z - POD_R
    out.add(box_poly_extrude([(5.95, b + .06), (6.02, b - .035), (6.80, b - .035), (6.88, b + .06)], POD_Y - .10, POD_Y + .10, axis='y'), 'dark')
    return out


# ----------------------------------------------------------------------------------------------------------------------
# Landing gear for the stance only (step 2 replaces the legs)
MAIN_Y, MAIN_R, MAIN_W = 2.73, .388, .285
NOSE_Y, NOSE_R, NOSE_W = .115, .228, .140


def stance_gear():
    out = MD(name='gear')
    for side in (-1, 1):
        c = np.array([MAIN_S, side * MAIN_Y, MAIN_CZ + MAIN_R - .012])
        out.add(revolve([(-MAIN_W / 2, .22), (-MAIN_W / 2, .33), (-MAIN_W * .36, MAIN_R), (MAIN_W * .36, MAIN_R), (MAIN_W / 2, .33), (MAIN_W / 2, .22)], c,
                        axis=(0, 1, 0), n=32), 'tyre')
        out.add(cylinder((10.70, side * 2.58, 1.58), c, .075, .055, n=12), 'strut')
        c = np.array([NOSE_S, side * NOSE_Y, NOSE_CZ + NOSE_R - .008])
        out.add(revolve([(-NOSE_W / 2, .12), (-NOSE_W / 2, .19), (-NOSE_W * .3, NOSE_R), (NOSE_W * .3, NOSE_R), (NOSE_W / 2, .19), (NOSE_W / 2, .12)], c,
                        axis=(0, 1, 0), n=28), 'tyre')
    out.add(cylinder((3.56, 0, 1.35), (NOSE_S, 0, .22), .060, .045, n=12), 'strut')
    return out


def pitot():
    out = MD(name='pitot')
    out.add(tube([(.03, 0, 1.626), (-.25, 0, 1.618)], .019, 10), 'metal')
    out.add(tube([(-.25, 0, 1.618), (-.58, 0, 1.608)], .011, 8), 'metal')
    return out


def model(stab=0.0, rudder=0.0):
    """Shape without hinges: name -> MD (body frame, materials by name). gear.py and detail.py replace the moving parts and cut
    their openings; the photograph overlays use this shape as it is."""
    W, F = wing_right(), fin_parts()
    P = {'fuselage_fwd': forward_fuselage(), 'fuselage': centre_fuselage(), 'gun_fairing': gun_fairing(), 'nose_scoop': nose_scoop(),
         'intake': intake(), 'fin': F['fin'], 'engine_bay': engine_bay(), 'pitot': pitot(), 'parts_2020': parts_2020(),
         'centre_tank': centre_tank(), 'pod': ecm_pod(), 'wing_R': W['wing']}
    for n, m in (('wing_tank', wing_tank()), ('inner_pylon', inner_pylon()), ('chaff', chaff_boxes()), ('slat_fairings', slat_fairings())):
        P[n + '_R'], P[n + '_L'] = m, m.mirrored()
    return P


if __name__ == '__main__':
    P = model()
    print({k: v.tris() for k, v in P.items()}, sum(v.tris() for v in P.values()))
    V = np.vstack([ground(v.verts) for k, v in P.items()])
    print('ground frame min', V.min(0).round(3), 'max', V.max(0).round(3), 'pitch', round(PITCH / D2R, 3))
    B = to_bl(np.array([[MAIN_S, 2.73, MAIN_CZ], [NOSE_S, 0, NOSE_CZ]]))
    print('contacts in Blender axes', B.round(4).tolist(), 'round trip', np.abs(from_bl(to_bl(V)) - V).max())
