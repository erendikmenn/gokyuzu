"""Both pilots of the detailed A320 flight deck, from the shared crew kit (blender/common/crew_kit.py): the captain's left hand on the
side stick, the right hand on the thrust levers, boots on the pedals; the first officer beside him with the hands at rest. The kit has
no trunk and no head, so both are made here in the kit's material (colour per vertex): the whole crew stays one draw call.

Added after the bake and the joins. The captain has no neck: the camera sits where his eyes are and comes down to a hand's breadth above
it when the head looks down. The chest closes in a smooth slope that runs back below the camera, shirt and tie with it.
The thrust levers move the hand farther than a forearm can follow, so the game bends the captain's arms at the elbow: reach() here
and bindReach() in src/aircraft/a320neo/model.js are the same solution; it starts at the nodes shoulder_L / _R."""
import math

import bpy
import numpy as np
from mathutils import Matrix, Vector

import cockpit_layout as CL
import geo

UPPER, FORE = 0.300, 0.280                  # a tall pilot (the kit's 0.28 / 0.27, stretched along the bone)
THIGH, SHIN = 0.460, 0.440
HIP = dict(s=2.405, z=-0.050)
SHOULDER = (0.186, 0.452)                   # beside the middle, above the hip
BACK = math.radians(10)                     # trunk against the backrest
UP, FW, X = Vector((0, -math.sin(BACK), math.cos(BACK))), Vector((0, math.cos(BACK), math.sin(BACK))), Vector((1, 0, 0))
POLE = {'L': (-0.45, -0.55, -0.75), 'R': (0.55, -0.25, -0.80)}      # where the elbows point (Blender axes)

SUIT, TROUSERS, SHIRT, TIE, BELT, STEEL, DARK = '#1f2636', '#1f2534', '#e4e6e6', '#141a27', '#22252b', '#8f9396', '#0b0c0f'
SKIN, LIP, HAIR, LENS = '#bd8c6b', '#a0674f', '#231b16', '#090b0e'

#        height  half width  half depth  shift ahead
TRUNK = ((-0.10, 0.150, 0.100, 0.000), (0.00, 0.176, 0.122, 0.000), (0.12, 0.164, 0.120, 0.004), (0.25, 0.172, 0.122, 0.008), (0.36, 0.188, 0.118, 0.006),
         (0.43, 0.206, 0.102, 0.002), (0.475, 0.192, 0.086, -0.002), (0.510, 0.134, 0.072, -0.002), (0.535, 0.076, 0.062, 0.002), (0.548, 0.066, 0.058, 0.004))
CAPTAIN = TRUNK[:5] + ((0.43, 0.206, 0.102, 0.002), (0.458, 0.190, 0.088, -0.008), (0.483, 0.160, 0.070, -0.024), (0.503, 0.118, 0.050, -0.044), (0.516, 0.070, 0.030, -0.062),
                       (0.523, 0.020, 0.010, -0.074))
#       above the chin, half width, front, back
HEAD = ((-0.004, 0.020, 0.058, 0.030), (0.000, 0.029, 0.075, 0.008), (0.012, 0.041, 0.084, -0.008), (0.030, 0.050, 0.085, -0.025), (0.048, 0.056, 0.086, -0.048),
        (0.064, 0.060, 0.086, -0.064), (0.080, 0.064, 0.084, -0.079), (0.096, 0.067, 0.083, -0.089), (0.113, 0.070, 0.080, -0.095), (0.128, 0.072, 0.082, -0.099),
        (0.143, 0.074, 0.088, -0.101), (0.163, 0.075, 0.088, -0.101), (0.184, 0.073, 0.083, -0.097), (0.204, 0.066, 0.070, -0.086), (0.219, 0.052, 0.050, -0.066),
        (0.230, 0.032, 0.026, -0.040), (0.234, 0.010, 0.000, -0.014))


SLOPE = 0.468                               # height at which the captain's chest begins to run back


def curve(x, y):
    """Smooth curve through the points that keeps their rises and falls (monotone cubic, Fritsch-Carlson)."""
    x, y = np.array(x, float), np.array(y, float)
    h, s = np.diff(x), np.diff(y) / np.diff(x)
    m = np.r_[s[0], np.zeros(len(x) - 2), s[-1]]
    for i in range(1, len(x) - 1):
        if s[i - 1] * s[i] > 0:
            a, b = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
            m[i] = (a + b) / (a / s[i - 1] + b / s[i])

    def at(v):
        v = min(max(v, x[0]), x[-1])
        i = min(max(int(np.searchsorted(x, v)) - 1, 0), len(h) - 1)
        u = (v - x[i]) / h[i]
        return float(y[i] * (1 + 2 * u) * (1 - u) ** 2 + y[i + 1] * u * u * (3 - 2 * u) + h[i] * u * (1 - u) * (m[i] * (1 - u) - m[i + 1] * u))
    return at


def linear(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return (*(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c), 1.0)


def reach(shoulder, wrist, pole, upper=UPPER, fore=FORE):
    """Middle joint of a limb with fixed lengths. Too far away: the shoulder comes along. -> shoulder, joint"""
    way = wrist - shoulder
    far = 0.985 * (upper + fore)
    if way.length > far:
        shoulder = wrist - way.normalized() * far
        way = wrist - shoulder
    d = way.length
    u = way / d
    a = (upper ** 2 - fore ** 2 + d * d) / (2 * d)
    side = pole - u * pole.dot(u)
    return shoulder, shoulder + u * a + side.normalized() * math.sqrt(max(upper ** 2 - a * a, 0.0))


class Body:
    """Collects coloured parts of one pilot and joins them into a mesh in the kit's material."""

    def __init__(self, sx, table):
        self.sx, self.hip, self.obs, self.neck = sx, Vector(CL.B(HIP['s'], sx, HIP['z'])), [], table is TRUNK
        self.top = table[-1][0]
        self.width, self.depth, self.ahead = (curve([r[0] for r in table], [r[k] for r in table]) for k in (1, 2, 3))

    def add(self, o, colour):
        o.data['paint'] = 0
        self.obs.append((o, colour))
        return o

    def at(self, h, x=0.0, d=0.0):
        return self.hip + UP * h + X * x + FW * d

    def skin(self, h, x, off=0.0):
        """Point on the front of the trunk."""
        rx, ry, df = self.width(h), self.depth(h), self.ahead(h)
        front = lambda x: df + ry * max(1 - (abs(x) / rx) ** 2.6, 0.0) ** (1 / 2.6)
        d = front(x)
        if not off:
            return self.at(h, x, d)
        up = (self.skin(h + 0.004, x * 0.98) - self.skin(h - 0.004, x * 0.98)).normalized()
        across = (X * 0.004 + FW * (front(x + 0.002) - front(x - 0.002))).normalized()
        n = across.cross(up)
        return self.at(h, x, d) + n * (off if n.dot(FW + UP) > 0 else -off)

    def cover(self, t, x, off=0.0):
        """Point on the trunk along the way of the cloth. Up to SLOPE t is the height; from there on the captain's chest runs back below
        the camera and t counts how far. off: above the surface."""
        if self.neck or t <= SLOPE - 1e-6:
            return self.skin(t, x, off)
        edge = lambda h: self.depth(h) * max(1 - (abs(x) / self.width(h)) ** 2.6, 0.0) ** (1 / 2.6)
        d = self.ahead(SLOPE) + edge(SLOPE) - (t - SLOPE)
        within = lambda h: abs(x) < self.width(h) and abs(d - self.ahead(h)) < edge(h)
        a, b = .40, self.top
        for h in np.linspace(self.top, .40, 60):
            if within(h):
                a = h
                break
            b = h
        for _ in range(18):
            a, b = ((a + b) / 2, b) if within((a + b) / 2) else (a, (a + b) / 2)
        p = self.at(a, x, d)
        if off:
            n = (self.cover(t, x + .003) - self.cover(t, x - .003)).cross(self.cover(t + .003, x) - self.cover(t - .003 if t - .003 > SLOPE else t, x)).normalized()
            p += n * (off if n.dot(UP) > 0 else -off)
        return p

    def ribbon(self, rows, colour, thick=0.0025):
        """Cloth or webbing along rows of (left, right) points, facing ahead, with a rim."""
        P = np.array([[l + (r - l) * k + FW * t for k, t in ((0, -thick), (0.06, 0), (0.5, thick * .3), (0.94, 0), (1, -thick))] for l, r in rows])
        o = geo.grid_mesh('ribbon', P, closed=False, auto_orient=False)
        o.data.update()
        n = np.zeros(len(o.data.polygons) * 3)
        o.data.polygons.foreach_get('normal', n)
        if n.reshape(-1, 3).sum(0) @ np.array(FW + UP) < 0:
            geo.flip_normals(o)
        return self.add(o, colour)

    def cloth(self, rows, colour, off, thick=0.0025, n=7, tail=()):
        """Cloth lying on the trunk: rows of (t left, x left, t right, x right) for cover(), `off` above it, with a rim. tail: rows of n + 2
        points that follow."""
        k = np.r_[0, np.linspace(0, 1, n), 1]
        d = np.r_[off - thick, np.full(n, off), off - thick]
        P = np.array([[self.cover(hl + (hr - hl) * u, xl + (xr - xl) * u, w) for u, w in zip(k, d)] for hl, xl, hr, xr in rows] + [list(r) for r in tail])
        o = geo.grid_mesh('cloth', P, closed=False, auto_orient=False)
        o.data.update()
        v = np.zeros(len(o.data.polygons) * 3)
        o.data.polygons.foreach_get('normal', v)
        if v.reshape(-1, 3).sum(0) @ np.array(FW + UP * .5) < 0:
            geo.flip_normals(o)
        return self.add(o, colour)

    def trunk(self):
        levels = np.r_[np.linspace(-.10, .40, 13), np.linspace(.415, self.top, 17 if self.neck else 23)].round(4)
        rows = [(h, self.width(h), self.depth(h), self.ahead(h)) for h in levels]
        a = np.linspace(0, 2 * math.pi, 56, endpoint=False)
        q = (np.abs(np.cos(a)) ** 2.6 + np.abs(np.sin(a)) ** 2.6) ** (-1 / 2.6)
        rings = [[self.at(h, rx * math.cos(t) * k, df + ry * math.sin(t) * k) for t, k in zip(a, q)] for h, rx, ry, df in rows]
        self.add(geo.grid_mesh('trunk', np.array(rings), closed=True, cap0=True, cap1=not self.neck), SUIT)
        # shirt in the opening of the jacket, tie, lapels
        w = lambda h: .004 + .054 * ((min(h, .54) - .17) / .37) ** .9
        half = lambda h: .014 + .012 * (.53 - min(h, .53)) / .36
        if self.neck:
            hs = np.r_[.17, levels[(levels > .175) & (levels < .538)], .540]        # (the trunk's own rows: cloth and jacket stay parallel)
            v = lambda h: w(h) * (1 - .30 * float(geo.smoothstep(.43, .53, h)))      # (narrower at the top, where the lapels meet the collar)
            wide = lambda h: w(h) + .012 + .036 * max(math.sin((h - .17) / .37 * math.pi * .86), 0)
            outer = lambda h: -.004 * math.log(math.exp(-wide(h) / .004) + math.exp(-.70 * self.width(h) / .004))      # (the smaller one, rounded)
        else:
            hs = np.r_[.17, levels[(levels > .175) & (levels < SLOPE)], np.linspace(SLOPE, SLOPE + .158, 24)]
            v = curve((.17, .25, .33, .41, .47, .54, .63), (.004, w(.25), w(.33), .044, .046, .040, .030))
            outer = curve((.17, .22, .28, .36, .44, .50, .56, .63), (.016, .044, .068, .082, .080, .070, .058, .044))
        shirt = self.cloth([(h, -v(h), h, v(h)) for h in hs], SHIRT, .0030, .004, 11)
        # (darker beside the tie and below the lapels)
        dim = [linear(SHIRT)[0] * (1 - .30 * math.exp(-max(abs(u) * v(h) - half(h), 0) / .005) - .34 * math.exp(-(1 - abs(u)) * v(h) / .006)) for h in hs for u in np.r_[-1, np.linspace(-1, 1, 11), 1]]
        self.obs[-1] = (shirt, [(c, c * 1.01, c * 1.02) for c in dim])
        self.cloth([(h, -half(h), h, half(h)) for h in (hs[:-1] if self.neck else hs)], TIE, .0062, .003, 4)
        if self.neck:
            self.add(geo.superellipsoid('knot', self.skin(.528, 0, .006), (.036, .020, .030), n=(3, 3), seg=(12, 8)), TIE)
        for s in (-1, 1):
            self.cloth([(h, s * v(h) * .92, h, s * outer(h)) for h in (hs[:-1] if self.neck else hs)], SUIT, .0070, .005, 5)
        # heads of the sleeves: the upper arms turn inside them (their own caps are cut off in build)
        for s in (-1, 1):
            self.add(geo.superellipsoid('shoulder', self.at(SHOULDER[1], s * SHOULDER[0]), (.142, .150, .146), n=(2.1, 2.1), seg=(28, 18)), SUIT)
            ring = []
            for t in np.linspace(0, 2 * math.pi, 41):                 # seam, lying on the round of the shoulder
                x = -.012 + .016 * math.cos(t)
                k = (1 - (abs(x) / .071) ** 2.1) ** (1 / 2.1) + .004
                ring.append(self.at(SHOULDER[1] + .073 * k * math.cos(t), s * (SHOULDER[0] + x), .075 * k * math.sin(t)))
            self.add(geo.tube('seam', [tuple(p) for p in ring], .0016, n=4, caps=False), TIE)
        if self.neck:
            self.collar()
        self.harness()

    def collar(self):
        c, n = self.at(.552, 0, .004), 25
        ring = [c + X * (.066 * math.cos(t)) + FW * (.060 * math.sin(t)) - UP * .009 * max(math.sin(t), 0) for t in np.linspace(0, 2 * math.pi, n)]
        self.add(geo.tube('collar', [tuple(p) for p in ring], .0085, n=7, caps=False), SHIRT)
        # collar of the jacket: from the top of one lapel round the neck to the other, folded over
        rows = []
        for t in np.radians(np.linspace(52, -232, 37)):
            low = float(geo.smoothstep(-.1, .8, math.sin(t)))           # (the fold sinks towards the lapels)
            rows.append([self.at(h - low * k, x * math.cos(t), .003 + y * math.sin(t)) for h, k, x, y in (
                (.532, 0, .0745, .0670), (.552, .012, .0765, .0690), (.5555, .013, .0800, .0720), (.5530, .012, .0850, .0745), (.540, .005, .0970, .0765), (.5255, 0, .1070, .0765),
                (.5225, 0, .1040, .0720))])
        self.add(geo.grid_mesh('jacket collar', np.array(rows), closed=True, cap0=True, cap1=True), SUIT)

    def harness(self):
        """Five-point harness: shoulder straps, lap belts, rotary buckle."""
        for s in (-1, 1):
            if self.neck:
                hh, xx = (.515, .48, .42, .34, .24, .155), (.070, .076, .084, .078, .056, .026)
                side = curve(hh[::-1], xx[::-1])
                self.cloth([(h, s * side(h) - .021, h, s * side(h) + .021) for h in np.linspace(hh[0], hh[-1], 22)], BELT, .0115, .003, 4)
                over = (self.at(.512, s * .070, -.088), self.at(.556, s * .074, -.045), self.at(.570, s * .078, .000), self.at(.566, s * .077, .040), self.at(.547, s * .074, .068))
                edges = []
                for d in (-.021, .021):                               # (each edge runs into the corner of the strap in front)
                    way = [p + X * d for p in over] + [self.skin(hh[0], s * xx[0] + d, .0115)]
                    path = [curve(range(len(way)), [p[k] for p in way]) for k in range(3)]
                    edges.append([Vector([f(u) for f in path]) for u in np.linspace(0, len(way) - 1, 21)])
                self.ribbon(list(zip(*edges)), BELT)
            else:                                                     # one length over the chest and down behind the shoulder
                side = curve((.155, .24, .34, .42, SLOPE, .62), (.026, .056, .082, .096, .099, .096))
                ts = np.r_[np.linspace(.155, SLOPE - .008, 20), np.linspace(SLOPE, SLOPE + .125, 18)]
                x = s * side(ts[-1])
                tail = [[self.at(h, x + e, d) for e in np.r_[-.021, np.linspace(-.021, .021, 4), .021]] for h, d in ((.45, -.104), (.38, -.128), (.28, -.136))]
                self.cloth([(t, s * side(t) - .021, t, s * side(t) + .021) for t in ts], BELT, .0115, .003, 4, tail)
            self.cloth([(h - .021, s * x, h + .021, s * x) for h, x in ((.045, .172), (.052, .158), (.060, .140), (.070, .115), (.080, .090), (.088, .060), (.095, .030))], BELT, .0125, .003, 4)
        b = self.skin(.105, 0, .012)
        self.add(geo.cylinder('buckle', tuple(b), tuple(b + FW * .014), .030, .027, n=18), STEEL)
        self.add(geo.cylinder('buckle2', tuple(b + FW * .014), tuple(b + FW * .018), .016, .014, n=12), DARK)

    def leg(self, hip, knee):
        """Trousers in one piece from the hip over the bend of the knee into the shin, with a pressed crease. (The kit's thigh ends in a knee
        with too few faces for a place right below the camera, and cloth laid over it leaves a ragged edge.)"""
        k = (knee - hip).length / 0.43                          # (the kit's thigh, stretched along the bone)
        turn = Matrix.Translation(hip) @ Vector((0, 1, 0)).rotation_difference(knee - hip).to_matrix().to_4x4()
        a = np.sort(np.r_[np.linspace(0, 2 * math.pi, 26, endpoint=False), -.11, .11, -.05, .05])
        crease = .0026 * np.exp(-(np.minimum(np.abs(a), 2 * math.pi - np.abs(a)) / .07) ** 2)
        rings = []

        def ring(y, z, out, r, wide, high):
            rings.append([turn @ Vector(np.array((0, y, z)) + out * ((r * high + c) * math.cos(t)) + np.array((r * wide * math.sin(t), 0, 0))) for t, c in zip(a, crease)])
        for u in np.linspace(0, 1, 9)[:-1]:
            ring(.41 * k * u, .009 * (1 - u ** 3), np.array((0, 0, 1)), .0772, 1.29 - .305 * u, 1.05 - .05 * u)
        for t in np.linspace(0, 1.62, 13):
            r = .0772 - .012 * float(geo.smoothstep(1.1, 1.62, t))
            out = np.array((0, math.sin(t) * k, math.cos(t)))
            c = np.array((0, .41 * k, -.075)) + .075 * out
            ring(c[1], c[2], out, r, .985, 1)
        self.add(geo.grid_mesh('leg', np.array(rings), closed=True), TROUSERS)

    def head(self):
        """Head with short hair, sunglasses and a headset; the eyes where the captain's are."""
        o0 = Vector(CL.B(CL.EYE['s'] + .078, self.sx, CL.EYE['z'] - .118))
        P = lambda x, y, h: o0 + Vector((x, y, h))
        a = np.linspace(0, 2 * math.pi, 30, endpoint=False)
        ca, sa = np.cos(a), np.sin(a)
        q = (np.abs(ca) ** 2.3 + np.abs(sa) ** 2.3) ** (-1 / 2.3)
        H = np.array(HEAD)
        hs = np.r_[H[:9, 0], np.linspace(.120, .204, 9), H[14:, 0]]
        rings, hair = [], []
        for h in hs:
            rx, yf, yb = (np.interp(h, H[:, 0], H[:, k]) for k in (1, 2, 3))
            c, ry = (yf + yb) / 2, (yf - yb) / 2
            row = []
            for u, v in zip(ca * q, sa * q):
                x, y = rx * u, c + ry * v
                hh = h > .180 or (y < .034 and h > .128) or (y < .012 and h > .085) or (y < -.030 and h > .045) or (y < -.055 and h > .028)
                k = 1.065 if hh else 1.0
                row.append(P(x * k, c + ry * v * k, h * (1.02 if hh and h > .18 else 1)))
                hair.append(hh)
            rings.append(row)
        skull = geo.grid_mesh('head', np.array(rings), closed=True, cap0=True, cap1=True)
        self.add(skull, [HAIR if h else SKIN for h in hair])
        E = lambda c, size, colour, seg=(14, 10), n=(2.2, 2.2): self.add(geo.superellipsoid('e', P(*c), size, n=n, seg=seg), colour)
        nose = [(P(0, .081, .127), .011, .010), (P(0, .088, .110), .017, .018), (P(0, .093, .096), .026, .026), (P(0, .092, .088), .028, .022), (P(0, .086, .083), .018, .010)]
        self.add(geo.grid_mesh('nose', np.array([[c + X * (w / 2 * u) + Vector((0, d / 2 * v, 0)) for u, v in zip(ca[::3], sa[::3])] for c, w, d in nose]), closed=True,
                               cap0=True, cap1=True), SKIN)
        E((0, .0835, .0545), (.044, .012, .012), LIP, (12, 6))
        for s in (-1, 1):
            E((s * .031, .0835, .1185), (.053, .014, .040), LENS, (16, 8), (2.6, 3))
            self.add(geo.tube('temple', [tuple(P(s * .055, .076, .124)), tuple(P(s * .073, .040, .124)), tuple(P(s * .077, -.010, .120))], .0017, n=5), LENS)
            E((s * .083, -.006, .110), (.030, .060, .076), DARK, (18, 12), (2.6, 2.4))
            E((s * .097, -.006, .110), (.012, .040, .050), STEEL, (14, 6), (2.6, 2.4))
        self.add(geo.tube('bridge', [tuple(P(-.010, .090, .125)), tuple(P(.010, .090, .125))], .0016, n=5), LENS)
        band = [P(.090 * math.cos(t), -.008, .115 + .137 * math.sin(t)) for t in np.linspace(.10, math.pi - .10, 21)]
        self.add(geo.tube('band', [tuple(p) for p in band], .0075, n=6), DARK)
        self.add(geo.tube('boom', [tuple(P(*p)) for p in ((-.086, .018, .092), (-.080, .060, .066), (-.052, .098, .050), (-.018, .108, .046))], .0026, n=5, bend=4), DARK)
        E((-.014, .108, .046), (.026, .016, .015), DARK, (10, 6))
        self.add(geo.tube('neck', [tuple(self.at(.515, 0, .004)), tuple(P(0, -.022, .010)), tuple(P(0, -.020, .050))], [.058, .053, .050], n=16), SKIN)

    def join(self, name, parent, like):
        ref = like.color_attributes[0]
        for o, colour in self.obs:
            me = o.data
            me.materials.clear()
            me.materials.append(like.materials[0])
            while me.uv_layers:
                me.uv_layers.remove(me.uv_layers[0])
            lay = me.color_attributes.new('Color', ref.data_type, 'POINT')
            if isinstance(colour, str):
                cols = np.tile(np.array(linear(colour), np.float32), (len(me.vertices), 1))
            else:
                cols = np.array([linear(c) if isinstance(c, str) else (*c, 1.0) for c in colour] + [linear(HAIR)] * (len(me.vertices) - len(colour)), np.float32)
            lay.data.foreach_set('color', cols.ravel())
        ob = geo.join([o for o, _ in self.obs], name)
        ob.data.name = name
        geo.parent_keep(ob, parent)
        return ob


def open_end(arm, length):
    """The kit closes the upper arm with a coarse cap; here it ends in the head of the sleeve that Body.trunk made."""
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(arm.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.y > length * 1.03], context='VERTS')
    for v in bm.verts:                                  # (a little slimmer towards the shoulder, to fit into it)
        k = 1 - 0.10 * min(max(v.co.y / length, 0), 1)
        v.co.x *= k
        v.co.z *= k
    bm.to_mesh(arm.data)
    bm.free()


def three_stripes(sleeve):
    """The first officer wears one stripe less than the captain: the one nearest to the elbow takes the colour of the cloth."""
    me = sleeve.data
    lay = me.color_attributes[0]
    c = np.zeros(len(lay.data) * 4, np.float32)
    lay.data.foreach_get('color', c)
    c = c.reshape(-1, 4)
    v = np.arange(len(lay.data)) if lay.domain == 'POINT' else np.array([l.vertex_index for l in me.loops])
    y = np.array([p.co.y for p in me.vertices])[v]
    gold = (c[:, 0] > 0.2) & (c[:, 2] < 0.5 * c[:, 0]) & (c[:, 1] > 0.35 * c[:, 0]) & (c[:, 1] < 0.9 * c[:, 0])
    c[gold & (y < y[gold].min() + 0.012)] = linear(SUIT)          # (a stripe is 9.5 mm wide, the next begins 7 mm further on)
    lay.data.foreach_set('color', c.ravel())


def build(room):
    """Adds the crew below `room` (the node interior). -> static meshes of the first officer (for the culling of unseen faces)"""
    from crew_kit import Crew
    kit = Crew('airline')
    ob = bpy.data.objects
    like = next(iter(kit.parts.values()))
    fr = next(p for p in CL.all_panels() if p['name'] == 'ped_main')
    fr, w = fr['frame'], fr['w']
    lever = fr.p(w / 2, CL.QUAD['yc'], -CL.QUAD['depth']) + fr.N * (CL.QUAD['R'] + 0.146)
    before = set(room.children_recursive)
    for sx, pre in ((-CL.EYE['y'], ''), (CL.EYE['y'], 'c')):
        me = Body(sx, TRUNK if pre else CAPTAIN)
        me.trunk()
        if pre:
            me.head()
        out = -1 if sx < 0 else 1
        stick = Vector(CL.B(CL.STICK['s'], out * CL.STICK['y'], CL.CONS_Z)) + Vector((0, .016, .118))
        o_side, i_side = ('L', 'R') if sx < 0 else ('R', 'L')
        pose = {o_side: (stick, Matrix.Rotation(math.radians(-20) * out, 3, 'Z') @ Matrix.Rotation(math.radians(-8), 3, 'X') @ Matrix.Rotation(math.radians(-12) * out, 3, 'Y'), 'stick', ob['ck_stick_' + ('fo' if pre else 'capt')])}
        if pre:                                                      # left hand on the thigh
            knee = me.hip + X * -.12 + Vector((0, .30, .070))
            pose[i_side] = (knee, Matrix.Rotation(math.radians(-22), 3, 'Z') @ Matrix.Rotation(math.radians(-6), 3, 'X'), 'lever', room)
        else:
            pose[i_side] = (Vector(lever), Matrix.Rotation(math.radians(-30), 3, 'Z'), 'lever', ob['ck_thr_1'])
        for side, (at, turn, grip, control) in pose.items():
            s = -1 if side == 'L' else 1
            q = turn.to_quaternion()
            wrist = Matrix.Translation(at) @ q.to_matrix().to_4x4() @ kit.empties['wrist_airline_%s_%s' % (grip, side)]
            joint = me.at(SHOULDER[1], s * SHOULDER[0])
            pole = Vector(POLE[side])
            if pre and side == 'L':
                pole = Vector((-.5, -.5, -.3))
            shoulder, elbow = reach(joint, wrist, pole)
            kit.hand(control, side, grip, at=at, turn=q, tag=pre + side, elbow=elbow)
            cloth = kit.sleeve(room, side, wrist, elbow, tag=pre + side)
            if pre:
                three_stripes(cloth)
            open_end(kit.upper_arm(room, side, elbow, shoulder), (shoulder - elbow).length)
            if not pre:
                kit._empty('shoulder_' + side, room, joint)
            print('crew %s%s: shoulder moved %.3f, elbow s %.2f y %.2f z %.2f' % (pre, side, (joint - shoulder).length, CL.S_CG - elbow.y, elbow.x, elbow.z))
        for side, s in (('L', -1), ('R', 1)):
            pedal = ob['ck_pedal_%s_%s' % ('fo' if pre else 'capt', side)]
            tilt = math.radians(CL.PEDAL['tilt'])
            upw, nrm = Vector((0, math.sin(tilt), math.cos(tilt))), Vector((0, -math.cos(tilt), math.sin(tilt)))
            ball = Vector(CL.B(CL.PEDAL['s'], sx + s * CL.PEDAL['dy'], CL.PEDAL['z'])) + upw * .010 + nrm * .017
            tag = pre + 'foot_' + side
            ankle = kit.boot(pedal, side, at=ball, turn=Matrix.Rotation(math.pi / 2 - tilt, 3, 'X').to_quaternion(), tag=tag)
            hip = me.at(.0, s * .095, .0)
            _, knee = reach(hip, ankle, Vector((s * .18, .3, 1)), THIGH, SHIN)
            me.leg(hip, knee)
            kit.shin(room, side, knee, ankle, tag=tag)
            print('crew %s knee s %.2f y %.2f z %.2f' % (tag, CL.S_CG - knee.y, knee.x, knee.z))
        me.join('crew_body' + pre, room, like)
    return [o for o in room.children_recursive if o not in before and o.type == 'MESH' and o.parent is room and
            (o.name.startswith(('sleeve_c', 'crew_bodyc')) or (o.name.startswith('crew_') and o.name.endswith('.001')))]
