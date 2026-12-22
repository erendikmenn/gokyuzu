"""Airframe, tail, engines and boom of the KC-135R as MeshData in model space (see shape.py for the frame)."""
import math
import numpy as np
import shape as K
import atlas as T
from kit import A, B, Shell, MeshData, mk, part, tint, join, mirror, section_tube, ring, frame

PI = math.pi


# ------------------------------------------------------------------ fuselage
def half_angles(q):
    n = max(7, int(round(30 * q)))
    th = np.linspace(0, PI, n + 1)
    if q > .6:
        for e in (WELL_ANGLES['nose'][0], *WELL_ANGLES['main']):
            th[1 + np.argmin(np.abs(th[1:-1] - e))] = e
    return th


WELL_ANGLES = {'nose': (K.body_angle(4.6, K.NOSE_WELL_X), PI), 'main': (1.93, PI - .055)}


def _patch(S, th, P, UV, thick=.03, lip='white'):
    """A door: outer skin with the fuselage's own texels, an inner skin and its edges."""
    s = Shell()
    I = s.verts(P)
    s.quads(I, UV, A, flip=True)
    mid = P.reshape(-1, 3).mean(0)
    n = np.cross(P[0, -1] - P[0, 0], P[-1, 0] - P[0, 0])
    n = n / np.linalg.norm(n)
    if np.dot(n, mid - np.array([0, 0, mid[2]])) > 0:
        n = -n
    J = s.verts(P + n * thick)
    s.plain(J, 'a', lip, A)
    rim = [(I[0], J[0]), (I[-1][::-1], J[-1][::-1]), (I[:, 0][::-1], J[:, 0][::-1]), (I[:, -1], J[:, -1])]
    for a, b in rim:
        s.plain(np.stack([a, b]), 'a', lip, A, flat=True)
    return s.mesh()


def fuselage(q=1.0):
    """Skin, wheel wells and the doors that close them (dict of MeshData keyed nose_R, main_L ...)."""
    S = K.body_stations(q)
    h = half_angles(q)
    th = np.concatenate([h, 2 * PI - h[-2::-1]])           # crown, right, keel, left, crown
    n = len(h) - 1
    s = Shell()
    P = K.body(S[1:, None], th[None])
    I = s.verts(P[:, :-1])
    I = np.concatenate([I, I[:, :1]], 1)
    nose = s.verts(np.array([0, K.MID(0.0), -K.HALF]))
    S = S[1:]
    split = int(np.argmin(np.abs(K.body_len(S) - T.L_SPLIT)))
    wells, doors = [], {}
    if q > .6:
        for name, (z0, z1) in (('nose', K.NOSE_WELL), ('main', K.MAIN_WELL)):
            i0, i1 = np.argmin(np.abs(S - z0)), np.argmin(np.abs(S - z1))
            a0, a1 = WELL_ANGLES[name]
            j0, j1 = np.argmin(np.abs(h - a0)), np.argmin(np.abs(h - a1))
            wells.append((name, i0, i1, j0, j1))

    def holed(i, j):
        jj = j if j < n else 2 * n - 1 - j
        return any(i0 <= i < i1 and j0 <= jj < j1 for _, i0, i1, j0, j1 in wells)

    def uv(rows, cols, half):
        return T.body_uv(S[rows][:, None], np.where((cols[-1] > n) & (th[cols] == 0), 2 * PI, th[cols])[None], half)

    for half, rows in ((0, np.arange(0, split + 1)), (1, np.arange(split, len(S)))):
        for cols in (np.arange(0, n + 1), np.arange(n, 2 * n + 1)):
            t = th[cols].copy()
            if cols[0] == n:
                t[0] = PI + 1e-9; t[-1] = 2 * PI
            UV = T.body_uv(S[rows][:, None], t[None], half)
            s.quads(I[np.ix_(rows, cols)], UV, A, flip=True, skip=lambda i, j, r=rows, c=cols: holed(r[i], c[j]))
            if half == 0:
                tip = T.body_uv(np.zeros((1, len(cols))), t[None], 0)
                for j in range(len(cols) - 1):
                    s.face([I[0, cols[j]], nose, I[0, cols[j + 1]]], [UV[0, j], tip[0, j], UV[0, j + 1]], A)
    # well boxes, seen from outside only through the opening
    for name, i0, i1, j0, j1 in wells:
        for side in (1, -1):
            c = np.arange(j0, j1 + 1) if side > 0 else 2 * n - np.arange(j0, j1 + 1)
            edge = P[i0:i1 + 1][:, c % len(th)]
            top = edge.copy()
            top[..., 1] = -1.30 if name == 'nose' else -.42
            if name == 'main':
                top[..., 0] *= .86
            W = Shell()
            a, b = W.verts(edge), W.verts(top)
            f = side < 0
            W.plain(b, 'a', 'well', A, flip=f)
            for u, v, g in ((a[0], b[0], f), (a[-1], b[-1], not f), (a[:, 0], b[:, 0], not f), (a[:, -1], b[:, -1], f)):
                if name == 'nose' and u is a[:, -1]:
                    continue
                W.plain(np.stack([u, v]), 'a', 'well', A, flip=not g, flat=True)
            m = W.mesh()
            base = len(s.v)
            s.v.extend(m.v); s.f.extend([[k + base for k in f_] for f_ in m.f]); s.uv.extend(m.uv); s.mi.extend(m.mi)
            s.flat.extend(m.sharp)
            tt = np.where(th[c] <= PI, th[c], th[c]) if side > 0 else 2 * PI - h[j0:j1 + 1]
            tt = np.where(np.abs(tt - PI) < 1e-9, PI + side * -1e-9, tt)
            UVd = T.body_uv(S[i0:i1 + 1][:, None], tt[None], 0 if i1 <= split else 1)
            doors[f"{name}_{'R' if side > 0 else 'L'}"] = dict(P=edge, UV=UVd, side=side)
    return s.mesh(), doors


def door_mesh(d, rows=slice(None)):
    P, UV = d['P'][rows], d['UV'][rows]
    if d['side'] < 0:
        P, UV = P[:, ::-1], UV[:, ::-1]
    return _patch(None, None, P, UV)


# ------------------------------------------------------------------ wing and tail: skins with cut-out control surfaces
class Panel:
    """A lifting surface along span s, chord fraction t; `cut(s)` is the fraction where movable surfaces begin."""

    def __init__(self, fn, uv, stations, cut, nose, tail, movable, sheet_mat=B, spoil=None):
        self.fn, self.uv, self.s, self.cut, self.mat = fn, uv, np.asarray(stations, float), cut, sheet_mat
        self.movable, self.spoil = movable, spoil or []
        self.nose, self.tail = np.asarray(nose), np.asarray(tail)

    def cols(self, s):
        """Chord fractions at span s: nose spacing up to the cut, then the tail."""
        c = float(self.cut(s))
        a = self.nose * c
        if self.spoil:
            f = float(self.spoil_line(s)) / c
            k = np.argmin(np.abs(self.nose - .86))
            a = np.concatenate([self.nose[:k] / self.nose[k] * f, 1 + (self.nose[k:] - 1) / (self.nose[k] - 1) * (f - 1)]) * c
        return np.concatenate([a, c + (1 - c) * self.tail[1:]])

    def spoil_line(self, s):
        c = K.wing_te(s) - K.wing_le(s)
        return self.cut(s) - .80 / c

    def in_any(self, s, spans):
        return next((k for k, (a, b) in enumerate(spans) if a - 1e-6 <= s[0] and s[1] <= b + 1e-6), None)

    def build(self, close_tip=True, close_root=False):
        s, nc = self.s, len(self.nose)
        t = np.array([self.cols(x) for x in s])
        ss = np.repeat(s[:, None], t.shape[1], 1)
        U, L = self.fn(ss, t, True), self.fn(ss, t, False)
        nose = (U[:, 0] + L[:, 0]) / 2
        U[:, 0] = L[:, 0] = nose
        te = (U[:, -1] + L[:, -1]) / 2
        sh = Shell()
        Iu, Il = sh.verts(U), sh.verts(L)
        Il[:, 0] = Iu[:, 0]
        V = np.array(sh.v)
        for i in range(len(s)):
            sh.v[Iu[i, -1]] = te[i]
        Il[:, -1] = Iu[:, -1]
        UVu, UVl = self.uv(ss, t, True), self.uv(ss, t, False)
        kf = int(np.argmin(np.abs(self.nose - .86))) if self.spoil else None

        def skip(upper):
            def f(i, j):
                span = (s[i], s[i + 1])
                if j >= nc - 1 and self.in_any(span, self.movable) is not None:
                    return True
                return bool(upper and self.spoil and kf <= j < nc - 1 and self.in_any(span, self.spoil) is not None)
            return f
        sh.quads(Iu, UVu, self.mat, skip=skip(True))
        sh.quads(Il, UVl, self.mat, flip=True, skip=skip(False))
        sheet = 'b' if self.mat == B else 'a'
        # cove behind the cut, side walls of the gaps
        for a, b in self.movable:
            rows = [i for i in range(len(s)) if a - 1e-6 <= s[i] <= b + 1e-6]
            sh.plain(np.stack([Iu[rows, nc - 1], Il[rows, nc - 1]], 1), sheet, 'dark', self.mat, flat=True)
            for r, f in ((rows[0], True), (rows[-1], False)):
                k = np.stack([Iu[r, nc - 1:], Il[r, nc - 1:]], 1)
                sh.plain(k, sheet, 'paint', self.mat, flip=f, flat=True)
        for a, b in self.spoil:                                # shallow bay under the spoilers
            rows = [i for i in range(len(s)) if a - 1e-6 <= s[i] <= b + 1e-6]
            top = np.array(sh.v)[Iu[np.ix_(rows, range(kf, nc))]]
            F = sh.verts(top - [0, .07, 0])
            sh.plain(F, sheet, 'zinc', self.mat)
            for u, v, f in ((Iu[rows, kf], F[:, 0], True), (Iu[rows, nc - 1], F[:, -1], False),
                            (Iu[rows[0], kf:nc], F[0], False), (Iu[rows[-1], kf:nc], F[-1], True)):
                sh.plain(np.stack([u, v]), sheet, 'zinc', self.mat, flip=f, flat=True)
        for on, r, f in ((close_tip, -1, False), (close_root, 0, True)):
            if on:
                sh.quads(np.stack([Iu[r], Il[r]], 1), np.stack([UVu[r], UVl[r]], 1), self.mat, flip=f)
        self.V, self.Iu, self.Il, self.t, self.UVu, self.UVl = np.array(sh.v), Iu, Il, t, UVu, UVl
        self.nc, self.kf = nc, kf
        return sh.mesh()

    def surface(self, a, b, tuck=0.0, gap=.012, nose_n=5):
        """Closed movable surface over span a..b with a round leading edge; tuck extends it forward inside the wing."""
        s, nc = self.s, self.nc
        rows = [i for i in range(len(s)) if a - 1e-6 <= s[i] <= b + 1e-6]
        ss = s[rows].copy()
        ss[0] += gap; ss[-1] -= gap
        cut = np.array([float(self.cut(x)) for x in ss])
        t = cut[:, None] + (1 - cut[:, None]) * self.tail[None]
        S2 = np.repeat(ss[:, None], t.shape[1], 1)
        c0 = np.linalg.norm(self.fn(ss, np.zeros(len(ss)), True) - self.fn(ss, np.ones(len(ss)), True), axis=1)
        t[:, 0] += .004 / c0
        U, L = self.fn(S2, t, True), self.fn(S2, t, False)
        te = (U[:, -1] + L[:, -1]) / 2
        U[:, -1] = L[:, -1] = te
        UVu, UVl = self.uv(S2, t, True), self.uv(S2, t, False)
        hinge = (U[:, 0] + L[:, 0]) / 2
        half = np.linalg.norm(U[:, 0] - L[:, 0], axis=1) / 2
        fwd = (hinge - te); fwd /= np.linalg.norm(fwd, axis=1)[:, None]
        up = (U[:, 0] - L[:, 0]); up /= np.linalg.norm(up, axis=1)[:, None]
        sh = Shell()
        Iu, Il = sh.verts(U), sh.verts(L)
        Il[:, -1] = Iu[:, -1]
        sh.quads(Iu, UVu, self.mat)
        sh.quads(Il, UVl, self.mat, flip=True)
        sheet = 'b' if self.mat == B else 'a'
        ang = np.linspace(0, PI, nose_n + 2)[1:-1]
        N = [Iu[:, 0]]
        depth = np.maximum(half * .9, tuck)
        for g in ang:
            N.append(sh.verts(hinge + fwd * (depth * math.sin(g))[:, None] + up * (half * .92 * math.cos(g))[:, None]))
        N.append(Il[:, 0])
        N = np.stack(N, 1)
        sh.plain(N, sheet, 'paint', self.mat, flip=True)
        for r, f in ((0, False), (-1, True)):                  # end caps
            ringi = list(N[r][::-1]) + list(Iu[r][1:]) + list(Il[r][1:-1][::-1])
            sh.face(ringi[::-1] if not f else ringi, [T.swatch(sheet, 'paint')] * len(ringi), self.mat, True)
        d = hinge[-1] - hinge[0]
        return sh.mesh(), hinge.mean(0), d / np.linalg.norm(d), up.mean(0)

    def spoiler(self, a, b, gap=.010):
        rows = [i for i in range(len(self.s)) if a - 1e-6 <= self.s[i] <= b + 1e-6]
        ss = self.s[rows].copy(); ss[0] += gap; ss[-1] -= gap
        t0 = np.array([float(self.spoil_line(x)) for x in ss]); t1 = np.array([float(self.cut(x)) for x in ss])
        k = np.linspace(.008, .995, 5)
        t = t0[:, None] + (t1 - t0)[:, None] * k
        S2 = np.repeat(ss[:, None], 5, 1)
        U = self.fn(S2, t, True)
        sh = Shell()
        I = sh.verts(U); J = sh.verts(U - np.array([0, .022, 0]) * np.linspace(1, .35, 5)[None, :, None])
        sh.quads(I, self.uv(S2, t, True), self.mat)
        sh.plain(J, 'b', 'zinc', self.mat, flip=True)
        for u, v, f in ((I[:, 0], J[:, 0], False), (I[:, -1], J[:, -1], True), (I[0], J[0], True), (I[-1], J[-1], False)):
            sh.plain(np.stack([u, v]), 'b', 'paint', self.mat, flip=f, flat=True)
        d = U[-1, 0] - U[0, 0]
        return sh.mesh(), U[:, 0].mean(0), d / np.linalg.norm(d), np.array([0, 1.0, 0])


def _spans(edges, step):
    out = []
    for a, b in zip(edges[:-1], edges[1:]):
        n = max(1, int(round((b - a) / step)))
        out.extend(np.linspace(a, b, n + 1)[:-1])
    return np.array(out + [edges[-1]])


NOSE_T = np.array([0, .004, .014, .034, .068, .12, .19, .28, .38, .49, .60, .70, .79, .86, .93, 1.0])
NOSE_LOW = np.array([0, .02, .10, .30, .60, .86, 1.0])
TAIL_T = np.array([0, .22, .5, .78, 1.0])


def wing_uv(s, t, upper):
    r = T.WING['up' if upper else 'low']
    return r.uv(s - K.W_ROOT, t * (K.wing_te(s) - K.wing_le(s)))


def wing_cut(s):
    """Chord fraction of the movable surfaces' leading edge, continuous along the span."""
    pts = []
    for d in (K.FLAP_IN, K.AIL_IN, K.FLAP_OUT, K.AIL_OUT):
        for e in d['s']:
            pts.append((e, (float(d['cut'](e)) - float(K.wing_le(e))) / float(K.wing_te(e) - K.wing_le(e))))
    x, y = zip(*pts)
    s = np.asarray(s, float)
    c = np.interp(s, x, y)
    inner = (K.FLAP_IN['cut'](np.minimum(s, 3.62)) - K.wing_le(s)) / (K.wing_te(s) - K.wing_le(s))
    return np.where(s < 3.62, inner, c)


SPOILERS = [(4.05, 5.44), (5.44, 6.83), (9.80, 11.28), (11.28, 12.76)]


def wing_panel(q=1.0):
    e = [K.W_ROOT, 1.8, 2.4, 3.0, 3.62, 4.05, 5.44, 6.83, 7.22, 7.29, 9.03, 9.10, 9.80, 11.28, 12.76, 13.13, 13.22, 17.96, 19.2, 19.45,
         19.65, 19.8, 19.89, 19.94]
    if q > .6:
        st = _spans(e, .75)
        mv = [d['s'] for d in (K.FLAP_IN, K.AIL_IN, K.FLAP_OUT, K.AIL_OUT)]
        return Panel(K.wing, wing_uv, st, wing_cut, NOSE_T, TAIL_T, mv, spoil=SPOILERS)
    return Panel(K.wing, wing_uv, [1.2, 2.0, 2.8, 3.9, 9, 14.5, 19.3, 19.75, 19.94], wing_cut, NOSE_LOW, np.array([0, 1.0]), [])


def stab_uv(s, t, upper):
    return T.STAB['up' if upper else 'low'].uv(s - K.STAB_ROOT, t * (K.stab_te(s) - K.stab_le(s)))


def stab_panel(q=1.0):
    d = K.ELEVATOR
    cut = lambda s: (d['cut'](s) - K.stab_le(s)) / (K.stab_te(s) - K.stab_le(s))          # noqa: E731
    cutc = lambda s: np.clip(cut(np.minimum(s, 5.75)), .5, .9)                            # noqa: E731
    if q > .6:
        st = _spans([K.STAB_ROOT, d['s'][0], d['s'][1], 5.80, 5.90, 5.98, 6.02, K.STAB_TIP], .62)
        return Panel(K.stab, stab_uv, st, cutc, NOSE_T, TAIL_T, [d['s']])
    return Panel(K.stab, stab_uv, [.3, 3, 5.7, 5.95, 6.045], cutc, NOSE_LOW, np.array([0, 1.0]), [])


def fin_side(y, t, left):
    return K.fin(y, t, not left)


def fin_uv(y, t, left):
    return T.FIN['l' if left else 'r'].uv(y - K.FIN_ROOT, t * (K.fin_te(y) - K.FIN_LE(y)))


def fin_panel(q=1.0):
    d = K.RUDDER
    cut = lambda y: np.clip((d['cut'](y) - K.FIN_LE(y)) / (K.fin_te(y) - K.FIN_LE(y)), .3, .93)   # noqa: E731
    if q > .6:
        st = np.concatenate([[1.45, 1.6, 1.75, 1.86], _spans([1.98, 2.35, 3.0, 3.8, 5.5, 7.66, 7.95, 8.5, K.FIN_TIP], .42)])
        return Panel(fin_side, fin_uv, st, cut, NOSE_T, TAIL_T, [d['y']])
    return Panel(fin_side, fin_uv, [1.45, 1.9, 2.4, 3.1, 3.9, 8.8], cut, NOSE_LOW, np.array([0, 1.0]), [])


# ------------------------------------------------------------------ engines
def nacelle(e, q=1.0):
    n = 40 if q > .6 else 10
    d_out = [0, .015, .05, .12, .28, .6, 1.05, 1.6, 2.2, 2.8, 3.3, 3.75, 4.05, K.NAC_LEN]
    d_in = [1.50, 1.12, .9, .55, .3, .13, .05, .015]
    if q < .6:
        d_out, d_in = [0, .1, .6, 1.6, 2.8, K.NAC_LEN], [1.1, .3, .05]
    a = np.linspace(0, 2 * PI, n + 1)
    c = np.array([e['x'], e['y'], e['S'] - K.HALF])

    def rings(ds, prof):
        ds = np.array(ds)[:, None]
        r = K.nacelle_r(ds, a[None], prof(ds)) if prof is K.NAC_OUT else np.broadcast_to(prof(ds), (len(ds), n + 1))
        return np.stack([c[0] + r * np.sin(a), c[1] + r * np.cos(a), np.broadcast_to(c[2] + ds, r.shape)], -1)

    P = np.concatenate([rings(d_in, K.NAC_IN), rings(d_out, K.NAC_OUT)])
    run = np.concatenate([1.52 - np.array(d_in), 1.60 + np.array(d_out)])
    UV = T.NAC.uv(a[None] * 1.15, run[:, None])
    s = Shell()
    I = s.verts(P[:, :-1]); I = np.concatenate([I, I[:, :1]], 1)
    s.quads(I, UV, B, flip=True)
    out = [s.mesh()]
    ax = (0, 0, 1)

    def turn(prof, col, m=n):
        md = part('lathe', prof, n=m, origin=c, axis=ax, ref=(0, 1, 0), col=col)
        return md
    # fan duct, core cowl, core nozzle, plug
    if q > .6:
        out += [turn([(.783, 4.219), (.760, 4.215), (.80, 3.7), (.82, 3.2)], 'dark'),
                turn([(.82, 3.2), (.60, 3.2)], 'black'),
                turn([(.60, 3.2), (.60, 3.7), (.565, 4.1), (.51, 4.45), (.452, 4.76), (.438, 4.80)], 'hot'),
                turn([(.438, 4.80), (.425, 4.795), (.44, 4.4), (.45, 3.9)], 'dark'),
                turn([(.45, 3.9), (.20, 3.9)], 'black'),
                turn([(.27, 3.9), (.285, 4.3), (.265, 4.62), (.19, 4.98), (.095, 5.24), (.055, 5.33), (.045, 5.46), (0, 5.48)],
                     'bronze', 28),
                turn([(0.01, 1.40), (.30, 1.40), (K.FAN_R + .012, 1.40), (K.FAN_R + .012, 1.12)], 'black')]
        # strake and the starter / drain blisters
        for sx in (1, -1):
            out.append(part('box', c + [sx * 1.02, .66, 1.9], (.02, .20, .9), axes=_rot_z(-sx * .95), col='paint'))
    else:
        out += [turn([(.77, 4.2), (.55, 4.2), (.44, 4.8)], 'hot', 8), turn([(.44, 4.8), (.2, 4.6), (0.01, 5.4)], 'bronze', 8),
                turn([(.01, 1.1), (.84, 1.1)], 'fan', 10)]
    m = join(*out)
    return m


def _rot_z(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, s, 0], [-s, c, 0], [0, 0, 1.0]])


def fan(e, blades=44):
    """Fan disc with twisted blades and the spiral spinner, spinning about its own axis."""
    c = np.array([e['x'], e['y'], e['S'] - K.HALF + K.FAN_D])
    s = Shell()
    rr = np.array([.27, .45, .66, K.FAN_R])
    for k in range(blades):
        a = 2 * PI * k / blades
        le, te = [], []
        for r in rr:
            f = (r - .27) / (K.FAN_R - .27)
            pitch = math.radians(28 + 34 * f)
            ch = .105 + .035 * f
            u = np.array([math.sin(a), math.cos(a), 0]); w = np.array([math.cos(a), -math.sin(a), 0])
            d = w * math.sin(pitch) * ch + np.array([0, 0, 1]) * math.cos(pitch) * ch
            sweep = .06 * f * f
            le.append(c + u * r - d / 2 + [0, 0, sweep]); te.append(c + u * r + d / 2 + [0, 0, sweep])
        P = np.stack([le, te], 1)
        s.plain(s.verts(P), 'b', 'fan', B)
        s.plain(s.verts(P + [0, 0, .004]), 'b', 'fan', B, flip=True)
    prof = [(0, -.40), (.035, -.385), (.085, -.33), (.15, -.235), (.21, -.12), (.255, -.02), (.272, .06), (.272, .12)]
    sp = mk.lathe(prof, n=24, origin=c, axis=(0, 0, 1), ref=(0, 1, 0))
    v = np.array(sp.v) - c
    uv = []
    for f in sp.f:
        for i in f:
            r = np.hypot(v[i, 0], v[i, 1])
            uv.append(tuple(T.SPIN.uv(.29 + v[i, 0], .29 + v[i, 1])))
    sp.uv = uv; sp.mi = [B] * len(sp.f)
    return join(s.mesh(), sp), c


def pylon(k, e, q=1.0):
    """Fairing from the top of the nacelle over the wing's leading edge, and its tail under the wing."""
    x = e['x']
    le = float(K.wing_le(x)) - K.HALF
    n0 = e['S'] - K.HALF
    top_n = e['y'] + 1.15
    z = np.array([n0 + 1.35, n0 + 1.45, n0 + 1.65, n0 + 2.0, n0 + 2.6, n0 + 3.3, n0 + 4.1, le - .25, le + .15, le + .6, le + 1.1, le + 1.6,
                  le + 2.2, le + 2.9, le + 3.5])
    order = np.argsort(z); z = z[order]
    if q < .6:
        z = z[[0, 2, 4, 6, 8, 10, 14]]

    def wy(zz, up):
        c = float(K.wing_te(x) - K.wing_le(x))
        t = np.clip((zz - le) / c, 0, 1)
        return float(K.wing(np.array([x]), np.array([t]), up)[0, 1])
    yle = float(K.wing_y(x))
    rows = []
    m = 14 if q > .6 else 8
    for zz in z:
        d = zz - n0
        f = np.clip((zz - (n0 + 1.35)) / (le - n0 - 1.35), 0, 1)
        t = (top_n - .10) + (.17 + (yle + .10 - top_n) * f) * math.sin(min(1, (zz - n0 - 1.35) / 1.3) * PI / 2) ** .8
        if zz > le:
            t = wy(zz, True) + .055 * (1 - min(1, (zz - le) / 1.5)) - .05 * max(0, (zz - le - 1.1))
            t = min(t, yle + .34)
        b = e['y'] + .35 if d < 4.0 else None
        if b is None:
            g = np.clip((zz - (n0 + 4.0)) / (le + 3.5 - n0 - 4.0), 0, 1)
            b0 = e['y'] + .50
            b = b0 + (wy(le + 3.5, False) - .02 - b0) * g ** .85
        if zz > le:
            t = max(t, b + .05)
        w = .27 * math.sin(np.clip((zz - n0 - 1.30) / 1.1, .0, 1) * PI / 2) ** .7
        w *= 1 - .78 * np.clip((zz - le - .6) / 2.9, 0, 1) ** 1.3
        c = ((t + b) / 2)
        rows.append(ring((x, c, zz), max(w, .012), max((t - b) / 2, .03), m, 3.2 if d > 1.9 else 2.4))
    R = np.array(rows)
    z0 = n0 + 1.3
    yt = e['y'] + 1.75
    reg = T.PYLON[k]

    def uv(i):
        r = np.concatenate([R[i], R[i, :1]])
        return reg.uv(r[:, 2] - z0, yt - r[:, 1])
    return section_tube(R, uv, B, close=(True, True), flip=False)


# ------------------------------------------------------------------ boom (its own frame: pivot at 0, tube along +z)
def boom_tube(q=1.0):
    pts = np.array(K.BOOM_TUBE)
    zs = np.unique(np.concatenate([pts[:, 0], np.linspace(4.9, 8.65, 26 if q > .6 else 5)]))
    n = 28 if q > .6 else 8
    prof = [K.Pchip(pts[:, [0, k]]) for k in (1, 2, 3)]
    rows, along = [], []
    for z in zs:
        w, h, y = (float(p(z)) for p in prof)
        r = ring((0, y, z), w, h, n, 2.0)
        k = K.smooth(7.5, 8.65, z)
        r[:, 2] += .20 * k * (r[:, 1] - y) / h                       # scarfed mouth, upper lip longest
        rows.append(r); along.append(z)
    R = np.array(rows)
    per = np.linspace(0, T.BOOM_CIRC, n + 1)

    def uv(i):
        zc = np.concatenate([R[i, :, 2], R[i, :1, 2]])
        return T.BOOM.uv(per, zc + .2)
    skin = section_tube(R, uv, A, close=(True, False))
    # inside of the mouth
    c = R[-1].mean(0)
    rows = [R[-1], c + (R[-1] - c) * .93 + [0, 0, -.006]]
    for d, k in ((.5, .86), (1.1, .62)):
        rr = c + (R[-1] - c) * k; rr[:, 2] = K.BOOM_MOUTH - d; rows.append(rr)
    inner = section_tube(rows, lambda i: np.tile(T.swatch('a', 'zinc'), (n + 1, 1)), A, close=(False, True))
    out = [skin, inner]
    if q > .6:
        # yoke cheeks and the hoist cable fitting
        for sx in (1, -1):
            out.append(part('tube', (sx * .19, .02, .05), (sx * .27, .02, .05), .13, n=16, ref=(0, 1, 0), sheet='a', col='paint'))
        out.append(part('box', (0, .20, 4.55), (.09, .10, .26), sheet='a', col='paint'))
        out.append(part('tube', (0, .24, 4.62), (0, .31, 4.66), .022, n=8, ref=(1, 0, 0), sheet='a', col='steel'))
        for sx in (1, -1):                                             # ruddevator root pads
            u = np.array([sx * math.cos(K.RUDD_DIHEDRAL), math.sin(K.RUDD_DIHEDRAL), 0])
            o = np.array([0, -.02, K.RUDD_Z])
            out.append(part('tube', o + u * .20, o + u * .345, .12, .10, n=16, ref=(0, 0, 1), sheet='a', col='paint'))
    return join(*out)


def ruddevator(side, q=1.0):
    """Black control vane, straight chord, round tip; built in the boom frame."""
    u = np.array([side * math.cos(K.RUDD_DIHEDRAL), math.sin(K.RUDD_DIHEDRAL), 0])     # span
    n_up = np.array([-side * math.sin(K.RUDD_DIHEDRAL), math.cos(K.RUDD_DIHEDRAL), 0])
    o = np.array([0, -.02, K.RUDD_Z])
    sp = np.array([.34, .42, .8, 1.2, 1.55, 1.68, 1.75, 1.78]) if q > .6 else np.array([.34, 1.78])
    t = np.array([0, .006, .025, .07, .15, .28, .45, .65, .85, 1.0]) if q > .6 else np.array([0, .25, 1.0])
    s = Shell()

    def pos(r, tt, up):
        le = -.25 * K.RUDD_C + .16 * (r - .3) - .02 + .13 * np.clip((r - 1.62) / .16, 0, 1) ** 2
        te = le + K.RUDD_C - .16 * (r - .3) * .35 - .10 * np.clip((r - 1.66) / .12, 0, 1) ** 2 - .23 * np.clip((.62 - r) / .28, 0, 1)
        c = te - le
        tc = .12 * (1 - .55 * np.clip((r - 1.6) / .18, 0, 1) ** 2)
        y = K.foil(tt, tc, 0, up, .32) * c
        return o + u * r[..., None] + n_up * y[..., None] + np.array([0, 0, 1.0]) * (le + tt * c)[..., None], c
    rr, tt = np.meshgrid(sp, t, indexing='ij')
    U, c = pos(rr, tt, True); L, _ = pos(rr, tt, False)
    Iu, Il = s.verts(U), s.verts(L)
    Il[:, 0], Il[:, -1] = Iu[:, 0], Iu[:, -1]
    f = side < 0
    zc = U[..., 2] - (K.RUDD_Z - .30)
    s.quads(Iu, T.RUDD['up'].uv(zc, rr - .2), A, flip=f)
    s.quads(Il, T.RUDD['low'].uv(zc, rr - .2), A, flip=not f)
    for k, g in ((0, f), (-1, not f)):
        s.plain(np.stack([Iu[k], Il[k]], 1), 'a', 'black', A, flip=g, flat=True)
    return s.mesh(), o, u, n_up


def boom_inner(q=1.0):
    """Telescoping tube with its nozzle; origin at the fixed tube's mouth centre, the tip at z = NOZZLE."""
    y = K.BOOM_TUBE[-1][3]
    L = 6.35
    n = 24 if q > .6 else 8
    r = .092
    tip = -.10
    end = tip - 1.02                                                 # the painted tube ends where the nozzle starts
    zs = np.linspace(end - L, end, 9 if q > .6 else 2)
    R = np.array([ring((0, y, z), r, r, n) for z in zs])
    per = np.linspace(0, T.INNER_CIRC, n + 1)
    tube = section_tube(R, lambda i: T.INNER.uv(per, np.full(n + 1, L - (end - zs[i]))), A)
    o = (0, y, 0)

    def turn(prof, col, m=n):
        return part('lathe', prof, n=m, origin=o, axis=(0, 0, 1), ref=(0, 1, 0), sheet='a', col=col)
    e = end
    if q < .6:
        return join(tube, turn([(r, e), (.12, e + .1), (.09, tip), (0.0, tip)], 'white', 8))
    out = [tube,
           turn([(r, e - .01), (.122, e), (.126, e + .03), (.126, e + .15), (.115, e + .17)], 'dark'),
           turn([(.115, e + .17), (.106, e + .19), (.106, e + .30), (.112, e + .31)], 'steel'),
           turn([(.112, e + .31), (.135, e + .32), (.139, e + .35), (.139, e + .43), (.13, e + .45), (.13, e + .47), (.139, e + .485),
                 (.139, e + .53), (.125, e + .55)], 'white'),
           turn([(.125, e + .55), (.112, e + .57), (.105, e + .60), (.112, e + .635)], 'red'),
           turn([(.112, e + .635), (.121, e + .645), (.121, e + .69), (.104, e + .71)], 'bare'),
           turn([(.104, e + .71), (.092, e + .73), (.088, e + .86), (.091, e + .865), (.091, e + .90), (.084, e + .905), (.080, tip - .02),
                 (.074, tip), (.060, tip + .002)], 'chrome'),
           turn([(.060, tip + .002), (.056, tip - .02), (.056, tip - .12)], 'dark'), turn([(.056, tip - .10), (0.0, tip - .09)], 'black')]
    # latches, clamps and the wiring that runs over the joint
    for k in range(3):
        a = 2 * PI * k / 3 + .5
        u = np.array([math.sin(a), math.cos(a), 0])
        out.append(part('box', np.array(o) + u * .094 + [0, 0, e + .80], (.034, .022, .10), axes=_rot_z(-a), sheet='a', col='steel'))
    for k in range(6):
        a = 2 * PI * k / 6
        u = np.array([math.sin(a), math.cos(a), 0])
        out.append(part('tube', np.array(o) + u * .137 + [0, 0, e + .345], np.array(o) + u * .137 + [0, 0, e + .46], .012, n=6, sheet='a', col='steel'))
    path = np.array([[.05, .125, e + .02], [.06, .16, e + .16], [.045, .172, e + .32], [.03, .165, e + .5], [.02, .145, e + .66], [.01, .108, e + .74]])
    path = path + [0, y, 0]
    prof = np.array([[math.cos(t), math.sin(t)] for t in np.linspace(0, 2 * PI, 6, endpoint=False)]) * .012
    out.append(tint(mk.sweep(prof, path, up=(1, 0, 0)), 'a', 'hose'))
    out.append(part('box', (0, y + .138, e + .09), (.10, .045, .16), sheet='a', col='steel'))
    return join(*out)
