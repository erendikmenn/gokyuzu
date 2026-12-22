"""KC-135R analytic shape (pure numpy). The Blender builder and the texture painter evaluate the same surfaces, so
panel lines, windows and lettering land exactly where the geometry is.

Frame: the game's, in metres. x right, y up, z aft (nose -z), origin on the axis of the upper fuselage lobe halfway
along the 41.53 m overall length. Station S = z + HALF is measured from the nose tip.

The outline, planform, engine and gear stations come from the dimensioned three-view of USAF T.O. 1C-135(K)A-2-3
(public domain, Wikimedia Commons "Boeing KC-135A Stratotanker 3-view line drawing.png"). The taller fin, the CFM56-2
nacelles, their pylons and the boom's end follow photographs of THK aircraft, scaled on the wheelbase.
"""
import math
import numpy as np

LENGTH = 41.53
HALF = LENGTH / 2
SPAN = 39.88
GROUND = -3.606          # crown is 17 ft 10 in above the ground, 1.83 m above the axis
BODY_END = 39.27         # 128 ft 10 in fuselage
D2R = math.pi / 180


class Pchip:
    """Monotone cubic through points (no overshoot between stations)."""

    def __init__(self, pts):
        p = np.asarray(pts, float)
        self.x, self.y = x, y = p[:, 0], p[:, 1]
        h, n = np.diff(x), len(x)
        d = np.diff(y) / h
        m = np.zeros(n)
        for k in range(1, n - 1):
            if d[k - 1] * d[k] > 0:
                a, b = 2 * h[k] + h[k - 1], h[k] + 2 * h[k - 1]
                m[k] = (a + b) / (a / d[k - 1] + b / d[k])
        m[0], m[-1] = self._end(h[0], h[1], d[0], d[1]), self._end(h[-1], h[-2], d[-1], d[-2])
        self.h, self.m = h, m

    @staticmethod
    def _end(h0, h1, d0, d1):
        m = ((2 * h0 + h1) * d0 - h0 * d1) / (h0 + h1)
        if m * d0 <= 0:
            return 0.0
        return 3 * d0 if d0 * d1 < 0 and abs(m) > abs(3 * d0) else m

    def __call__(self, q):
        q = np.clip(np.asarray(q, float), self.x[0], self.x[-1])
        i = np.clip(np.searchsorted(self.x, q, side='right') - 1, 0, len(self.x) - 2)
        h = self.h[i]
        t = (q - self.x[i]) / h
        t2, t3 = t * t, t * t * t
        return ((2 * t3 - 3 * t2 + 1) * self.y[i] + (t3 - 2 * t2 + t) * h * self.m[i]
                + (3 * t2 - 2 * t3) * self.y[i + 1] + (t3 - t2) * h * self.m[i + 1])


def smooth(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ------------------------------------------------------------------ fuselage
# heights are quoted above ground, as measured, and shifted once
def _h(pts):
    return Pchip([(s, h + GROUND) for s, h in pts])


TOP = _h([(0, 2.93), (.02, 3.02), (.06, 3.095), (.15, 3.215), (.34, 3.385), (.75, 3.62), (1.16, 3.82), (1.5, 3.955),
          (1.66, 4.03), (1.86, 4.235), (2.1, 4.485), (2.45, 4.70), (2.98, 4.92), (3.5, 5.085), (4.0, 5.205),
          (4.6, 5.31), (5.3, 5.39), (6.2, 5.43), (7.0, 5.436), (30.5, 5.436), (33, 5.40), (35, 5.345), (37, 5.285),
          (38.2, 5.225), (38.8, 5.13), (39.1, 4.99), (39.23, 4.83), (BODY_END, 4.62)])
BOT = _h([(0, 2.93), (.02, 2.84), (.06, 2.77), (.15, 2.68), (.34, 2.545), (.75, 2.315), (1.16, 2.12), (1.6, 1.94),
          (2.1, 1.75), (2.6, 1.605), (3.2, 1.475), (3.9, 1.36), (4.7, 1.28), (5.6, 1.235), (6.6, 1.22), (23.2, 1.22),
          (24.4, 1.26), (25.8, 1.40), (27.1, 1.62), (28.9, 2.02), (31, 2.47), (33, 2.86), (35, 3.23), (37, 3.60),
          (38.3, 3.86), (38.9, 4.02), (39.15, 4.20), (39.24, 4.38), (BODY_END, 4.56)])
MID = _h([(0, 2.93), (.5, 3.01), (1.2, 3.13), (2.2, 3.30), (3.2, 3.43), (4.4, 3.54), (5.6, 3.595), (6.6, 3.606),
          (25, 3.606), (27, 3.65), (29, 3.77), (31, 3.95), (33, 4.14), (35, 4.31), (37, 4.45), (39, 4.57),
          (BODY_END, 4.59)])
WID = Pchip([(0, 0), (.02, .098), (.06, .17), (.15, .275), (.34, .42), (.7, .59), (1.1, .745), (1.6, .915),
             (2.1, 1.07), (2.7, 1.225), (3.4, 1.385), (4.2, 1.545), (5.0, 1.68), (5.8, 1.775), (6.5, 1.822),
             (7.1, 1.829), (28, 1.829), (29.2, 1.80), (30.4, 1.725), (31.6, 1.60), (32.8, 1.425), (34, 1.195),
             (35.2, .935), (36.4, .69), (37.6, .475), (38.5, .345), (39.0, .255), (39.2, .155), (BODY_END, .03)])
# pinch of the crown towards the centre post of the flat windscreen panels
PEAK = Pchip([(0, 0), (1.1, 0), (1.8, .16), (2.7, .17), (3.8, .05), (4.8, 0), (40, 0)])
# wing-to-body fairing: the lower lobe swells to cover the centre section and the main wheel well
FAIR = Pchip([(0, 0), (11.0, 0), (12.6, .10), (14.2, .24), (16, .32), (20.4, .32), (22, .20), (23.4, .06), (24.6, 0),
              (40, 0)])


# boom operator's pod under the aft belly: depth below the tail cone's own keel
POD = Pchip([(0, 0), (27.0, 0), (27.7, .10), (28.4, .30), (29.1, .42), (29.7, .435), (30.2, .36), (30.8, .17), (31.3, .03),
             (31.7, 0), (40, 0)])
POD_W = 1.02


def body(S, th):
    """Surface point at station S and section angle th (0 crown, +pi/2 right side, pi keel)."""
    S, th = np.broadcast_arrays(np.asarray(S, float), np.asarray(th, float))
    top, bot, mid, w = TOP(S), BOT(S), MID(S), WID(S)
    peak, f = PEAK(S), FAIR(S)
    c, s = np.cos(th), np.sin(th)
    up = c >= 0
    e = 2 / (2.06 + 2.2 * f)
    ac = np.maximum(np.abs(c), 1e-12)
    a_s = np.maximum(np.abs(s), 1e-12)
    y = np.where(up, mid + (top - mid) * c, mid - (mid - bot + .10 * f) * ac ** e)
    phi = np.clip(np.pi - np.abs(np.mod(th, 2 * np.pi) - np.pi), 0, np.pi)      # 0 crown .. pi keel
    bulge = np.where(up, 0, f * np.sin(2 * np.clip(np.pi - phi, 0, np.pi / 2)) ** 1.3 * 1.05)
    x = np.where(up, w * s * (1 - peak * c * c), np.sign(s) * (w + bulge) * a_s ** e)
    k = np.clip(1 - (x / POD_W) ** 2, 0, 1)
    y = y - np.where(up, 0, POD(S) * k * k * (3 - 2 * k))
    return np.stack([x, y, S - HALF], -1)


def body_stations(q=1.0):
    """Dense at the blunt nose, the windscreen and the bluff tail; the wheel-well edges fall on stations."""
    xs, s = [0.0], 0.0
    while s < BODY_END - 1e-6:
        if s < .3:
            d = .012 + .16 * s
        elif s < 5.2:
            d = .082
        elif s < 25:
            d = .42
        elif s < 38.2:
            d = .26
        elif s < 38.95:
            d = .11
        else:
            d = .045
        s = min(BODY_END, s + d / q)
        xs.append(s)
    xs = np.array(xs)
    if q > .6:
        for e in (NOSE_WELL[0], NOSE_WELL[1], MAIN_WELL[0], MAIN_WELL[1], POD_CUT[0], POD_CUT[1]):
            xs[np.argmin(np.abs(xs - e))] = e
    return xs


NOSE_WELL = (3.62, 5.86)       # stations of the nose gear bay
NOSE_WELL_X = .43
MAIN_WELL = (17.62, 20.86)
MAIN_WELL_X = (.10, 1.98)
POD_CUT = (29.0, 31.2)


def body_angle(S, x):
    """Section angle of the lower lobe point at half-breadth x (|x| <= width)."""
    th = np.linspace(np.pi, np.pi / 2, 721)
    px = body(np.full_like(th, S), th)[:, 0]
    return float(np.interp(abs(x), px, th))


# arc length from the crown, and developed length along the nose: the texture mapping of the body
_TH = np.linspace(0, np.pi, 361)
_SG = np.concatenate([np.linspace(0, .3, 61)[:-1], np.linspace(.3, BODY_END - .4, 700)[:-1],
                      np.linspace(BODY_END - .4, BODY_END, 80)])
_P = body(_SG[:, None], _TH[None])
_ARC = np.concatenate([np.zeros((len(_SG), 1)), np.cumsum(np.linalg.norm(np.diff(_P, axis=1), axis=2), axis=1)], 1)
_r = (TOP(_SG) - BOT(_SG) + 2 * WID(_SG)) / 4
_LEN = np.concatenate([[0], np.cumsum(np.hypot(np.diff(_SG), np.diff(_r)))])
BODY_LEN = float(_LEN[-1])
ARC_MAX = float(_ARC[:, -1].max())


def body_len(S):
    return np.interp(S, _SG, _LEN)


def body_len_inv(L):
    return np.interp(L, _LEN, _SG)


def body_arc(S, th):
    """Metres along the section from the crown (either side)."""
    from_scipy = np.interp(np.asarray(S, float), _SG, np.arange(len(_SG)))
    i = np.clip(from_scipy.astype(int), 0, len(_SG) - 2)
    t = from_scipy - i
    j = np.abs(np.asarray(th, float)) / np.pi * (len(_TH) - 1)
    k = np.clip(j.astype(int), 0, len(_TH) - 2)
    u = j - k
    a = _ARC[i, k] * (1 - u) + _ARC[i, k + 1] * u
    b = _ARC[i + 1, k] * (1 - u) + _ARC[i + 1, k + 1] * u
    return a * (1 - t) + b * t


def body_arc_inv(S1, arc1):
    """Angles for a column of arc lengths at every station of S1: (len(arc1), len(S1))."""
    out = np.empty((len(arc1), len(S1)))
    ii = np.interp(S1, _SG, np.arange(len(_SG)))
    for k, f in enumerate(ii):
        i = min(int(f), len(_SG) - 2)
        a = _ARC[i] * (1 - (f - i)) + _ARC[i + 1] * (f - i)
        out[:, k] = np.interp(arc1, a, _TH)
    return out


# ------------------------------------------------------------------ lifting surfaces
def foil(t, tc, camber=0.0, upper=True, crest=.40):
    """Unit chord section with a finite nose radius and a thin trailing edge; crest = place of greatest thickness."""
    t = np.clip(np.asarray(t, float), 0, 1)
    k = math.log(.30) / math.log(crest)            # shift NACA's 30 % crest
    u = t ** k
    yt = 5 * tc * (.2969 * np.sqrt(u) - .1260 * u - .3516 * u ** 2 + .2843 * u ** 3 - .1036 * u ** 4) + .0011 * t
    yc = camber * 4 * t * (1 - t) * (1 + .35 * (t - .5) * 2)
    return np.where(upper, yc + yt, yc - yt)


W_ROOT, W_TIP = 1.2, SPAN / 2
_FIL = Pchip([(0, 1.62), (1.2, 1.56), (1.79, 1.43), (2.1, 1.14), (2.4, .82), (2.8, .43), (3.2, .15), (3.6, .02), (3.9, 0),
              (25, 0)])


def wing_le(s):
    s = np.asarray(s, float)
    return 10.25 + .786 * s + 1.15 * np.clip((s - 19.35) / .59, 0, 1) ** 2.6       # rounded tip


def wing_te(s):
    s = np.asarray(s, float)
    return 18.87 + .495 * s + _FIL(s) - .28 * np.clip((s - 19.35) / .59, 0, 1) ** 2.6


def wing_y(s):
    """Height of the leading edge: 7 deg dihedral with some 1 g bend."""
    t = np.asarray(s, float) - 1.79
    return -1.40 + .105 * t + .0009 * t * t


def wing(s, t, upper):
    s, t = np.broadcast_arrays(np.asarray(s, float), np.asarray(t, float))
    le, te = wing_le(s), wing_te(s)
    c = te - le
    tc = np.interp(s, [0, 1.8, 4, 9, 15, 19.3, 19.94], [.150, .146, .125, .105, .098, .092, .060])
    straight = 18.87 + .495 * s - wing_le(np.minimum(s, 19.35))
    tc = tc * np.minimum(1, straight / np.maximum(c, 1e-6)) if np.ndim(tc) else tc
    tw = np.interp(s, [0, 1.8, 7, 14, 20], [2.2, 2.0, .9, .1, -.9]) * D2R
    y = foil(t, tc, np.interp(s, [0, 20], [.012, .016]), upper)
    y = y + .006 * np.sin(np.pi * t) * np.where(upper, 0, 1) * np.where(t > .55, np.sin((t - .55) / .45 * np.pi), 0)
    X, Y = t * c, y * c
    return np.stack([s, wing_y(s) + Y * np.cos(tw) - (X - .35 * c) * np.sin(tw) - .35 * c * np.sin(tw) * .15,
                     le + X * np.cos(tw) + Y * np.sin(tw) - HALF], -1)


def stab_le(s):
    s = np.asarray(s, float)
    return 33.82 + .821 * s + .75 * np.clip((s - 5.72) / .33, 0, 1) ** 2.4


def stab_te(s):
    s = np.asarray(s, float)
    return 39.14 + .346 * s - .12 * np.clip((s - 5.72) / .33, 0, 1) ** 2.4


STAB_ROOT, STAB_TIP = .30, 6.045


def stab(s, t, upper):
    s, t = np.broadcast_arrays(np.asarray(s, float), np.asarray(t, float))
    le = stab_le(s)
    c = stab_te(s) - le
    tc = np.interp(s, [0, 5.6, 6.045], [.105, .092, .055])
    y0 = .70 + (s - 1) * math.tan(7 * D2R)
    return np.stack([s, y0 + foil(t, tc, 0, upper) * c + (t - .3) * c * .010, le + t * c - HALF], -1)


FIN_LE = Pchip([(1.40, 30.25), (1.86, 31.04), (2.03, 31.5), (2.35, 32.1), (2.96, 32.92), (3.46, 33.43), (3.80, 33.70),
                (4.44, 34.16), (5.53, 34.95), (7.89, 36.67), (8.72, 37.277), (9.02, 37.52)])
FIN_ROOT, FIN_TIP = 1.45, 8.80


def fin_te(y):
    return 38.25 + (np.asarray(y, float) - 1.68) * .2058


def fin(y, t, right):
    """Fin surface; right = the +x side."""
    y, t = np.broadcast_arrays(np.asarray(y, float), np.asarray(t, float))
    le, te = FIN_LE(y), fin_te(y)
    c = te - le
    half = np.interp(y, [1.4, 1.9, 3.2, 8.8], [.34, .34, .305, .135])
    crest = np.interp(y, [1.4, 3.6, 5], [.52, .42, .38])
    out = np.empty(y.shape)
    for k in np.unique(np.round(crest, 3)):
        m = np.abs(crest - k) < 6e-4
        out[m] = foil(t[m], 1.0, 0, True, float(k)) / foil(np.array([k]), 1.0, 0, True, float(k))[0]
    x = out * half
    return np.stack([np.where(right, x, -x), y, le + t * c - HALF], -1)


# movable surfaces: spanwise range and hinge line as stations; the cut chord fraction follows
def _line(a, b):
    k = (b[1] - a[1]) / (b[0] - a[0])
    return lambda s: a[1] + (np.asarray(s, float) - a[0]) * k


def te_line(depth0, depth1, s0, s1):
    """Line parallel-ish to the swept trailing edge, depth measured square to it."""
    k = math.sqrt(1 + .495 ** 2)
    return _line((s0, 18.87 + .495 * s0 - depth0 * k), (s1, 18.87 + .495 * s1 - depth1 * k))


FLAP_IN = dict(s=(3.62, 7.22), cut=te_line(.99, .99, 3.62, 7.22))
AIL_IN = dict(s=(7.29, 9.03), cut=te_line(.95, .93, 7.29, 9.03))
FLAP_OUT = dict(s=(9.10, 13.13), cut=te_line(.96, .94, 9.10, 13.13))
AIL_OUT = dict(s=(13.22, 17.96), cut=te_line(.66, .59, 13.22, 17.96))
SPOIL_IN = dict(s=(4.05, 6.83), d=.76)
SPOIL_OUT = dict(s=(9.80, 12.76), d=.76)
ELEVATOR = dict(s=(.80, 5.70), cut=_line((.33, 37.89), (5.95, 40.48)))
RUDDER = dict(y=(1.98, 7.66), cut=_line((1.70, 36.27), (7.84, 38.06)))

# ------------------------------------------------------------------ engines
# x, inlet station, axis height, wing station of the pylon
ENGINES = [dict(x=8.28, S=11.80, y=-1.71), dict(x=14.05, S=16.38, y=-.99)]
NAC_LEN = 4.22
#                    d    outer radius of the cowl, d metres aft of the highlight
NAC_OUT = Pchip([(0, .905), (.015, .945), (.05, .978), (.12, 1.012), (.28, 1.054), (.6, 1.098), (1.05, 1.132),
                 (1.6, 1.150), (2.2, 1.138), (2.8, 1.085), (3.3, 1.005), (3.75, .905), (4.05, .828), (NAC_LEN, .782)])
NAC_IN = Pchip([(0, .905), (.015, .872), (.05, .848), (.13, .824), (.3, .806), (.55, .806), (.9, .836), (1.12, .862),
                (1.5, .868)])
FAN_D = 1.12            # fan face behind the highlight
FAN_R = .855


def nacelle_r(d, a, r):
    """Accessory bulge: the lower half of the cowl is a little fuller. a = 0 top, pi bottom."""
    k = .5 - .5 * np.cos(a)
    return r * (1 + .035 * k ** 2 * smooth(.1, 1.2, d) * (1 - smooth(3.0, 4.2, d)))


# ------------------------------------------------------------------ refuelling boom, in its own frame:
# origin at the pivot, z along the tube away from the tanker, y up when the boom trails level
BOOM_PIVOT = (0.0, -1.0, 33.08 - HALF)
BOOM_MOUTH = 8.65
BOOM_STOWED = -.208
#                    z     half width, half height, centre height
BOOM_TUBE = [(-.18, .115, .15, .05), (.0, .20, .215, .02), (.22, .215, .225, .0), (.5, .185, .20, .0), (.9, .150, .175, 0),
             (1.4, .135, .165, 0), (3.6, .135, .165, 0), (5.1, .138, .168, 0), (5.6, .175, .195, 0), (6.1, .255, .245, -.02),
             (6.6, .315, .29, -.03), (7.0, .325, .30, -.03), (7.4, .30, .275, -.01), (7.8, .235, .23, .03),
             (8.2, .195, .215, .05), (8.65, .185, .215, .055)]
RUDD_ROOT, RUDD_TIP = .24, 1.78
RUDD_DIHEDRAL = 42 * D2R
RUDD_Z = 7.42            # hinge at the quarter chord
RUDD_C = .78

# ------------------------------------------------------------------ gear
MAIN = dict(x=3.365, S=19.25, axle=.6225, r=.6225, w=.43, dx=.44, dz=.71, pivot=(3.52, -1.17))
NOSE = dict(S=5.33, r=.4825, w=.28, dx=.29, pivot=(-1.93, 5.33))
