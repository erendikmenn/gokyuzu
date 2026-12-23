"""Well known buildings of İstanbul that had only a generic block: stadiums, halls, Taksim, hotels.

Run:  blender -b -P blender/landmarks_ist/hundred.py [-- tupras_stadi akm ...]
Outlines and ground: layout_hundred.json (tools/geo/landmarks_ist_hundred.py, OpenStreetMap + the game's terrain).
No textures: flat vertex colours and lit windows as geometry, so a building is one or two draw calls at every distance.
Heights are metres over the sea; base absolute. Each spec says where its figures come from ("tahmin" = estimate).
"""
import json
import math
import os
import random
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from istkit import Build, ccw, dome, export_landmark, lin, material, mats, minaret, np, reset_scene  # noqa: E402
from lmkit import MB  # noqa: E402
from ships import C, ship_mats  # noqa: E402

LAY = json.load(open(os.path.join(HERE, 'layout_hundred.json')))['sites']
GRASS, GRASS2, LINE, DARK = '#4F8A3A', '#5C9A44', '#EEF2EA', '#20262B'


def hundred_mats():
    for lod in (0, 1, 2):                               # stone, tiles and lead are matt (the ships' paint is not): no white roofs against the sun
        mats(lod).setdefault('flat', material(f'ist{lod}_flat', color=(1, 1, 1), rough=0.96))
    ship_mats()
    for lod in (0, 1, 2):
        M = mats(lod)
        M.setdefault('flood', material(f'ist{lod}_flood_emit', color=(1, 1, 1), rough=0.8, emissive=lin('#FFD9A8'), emissive_strength=0.22))
        M.setdefault('opera', material(f'ist{lod}_opera_emit', color=(1, 1, 1), rough=0.5, emissive=lin('#C23A22'), emissive_strength=0.5))
        M.setdefault('field', material(f'ist{lod}_field_emit', color=(1, 1, 1), rough=0.9, emissive=lin('#6FB256'), emissive_strength=0.38))
        M.setdefault('spot', material(f'ist{lod}_spot_emit', color=lin('#DDE6EA'), rough=0.4, emissive=lin('#EAF4FF'), emissive_strength=2.2))


# ================================================================================================ helpers
def ray(poly, c, a):
    """Farthest crossing of the ray from c at angle a with the outline."""
    dx, dy, best = math.cos(a), math.sin(a), 0.0
    for (x0, y0), (x1, y1) in zip(poly, poly[1:] + poly[:1]):
        ex, ey = x1 - x0, y1 - y0
        d = dx * ey - dy * ex
        if abs(d) < 1e-9:
            continue
        t = ((x0 - c[0]) * ey - (y0 - c[1]) * ex) / d
        u = ((x0 - c[0]) * dy - (y0 - c[1]) * dx) / d
        if t > 0 and -1e-6 <= u <= 1 + 1e-6:
            best = max(best, t)
    return best


def center(P):
    A = sx = sy = 0.0
    for (x0, y0), (x1, y1) in zip(P, P[1:] + P[:1]):
        k = x0 * y1 - x1 * y0
        A, sx, sy = A + k, sx + (x0 + x1) * k, sy + (y0 + y1) * k
    return sx / (3 * A), sy / (3 * A)


def scaled(P, k, c=None):
    c = c or center(P)
    return [(c[0] + (x - c[0]) * k, c[1] + (y - c[1]) * k) for x, y in P]


def inset(P, d):
    """Outline moved inwards by d (mitred; for simple outlines and small d)."""
    P = ccw(P)
    out = []
    for i, p in enumerate(P):
        a, b = np.array(P[i - 1]), np.array(P[(i + 1) % len(P)])
        q = np.array(p)
        e, f = q - a, b - q
        e, f = e / (np.linalg.norm(e) or 1), f / (np.linalg.norm(f) or 1)
        n = np.array([-e[1] - f[1], e[0] + f[0]])
        s = max(0.35, float(np.dot(n / (np.linalg.norm(n) or 1), (-e[1], e[0]))))
        out.append(tuple(q + n / (np.linalg.norm(n) or 1) * d / s))
    return out


def shade(h, k):
    c = C(h)
    key = f'{h}*{k:.2f}'
    from ships import _C
    _C[key] = tuple(min(1.0, v * k) for v in c)
    return key


def windows(b, P, z0, z1, floors, w=1.9, gap=1.5, h=0.62, lit=0.35, glass='#33424D', off=0.06, seed=1, skip=(), edge=1.2, sill=0.2):
    """Windows on every wall of the outline: single ones near, one ribbon per floor (every second floor) far."""
    P, rnd = ccw(P), random.Random(seed)
    fh = (z1 - z0) / floors
    for i, (p, q) in enumerate(zip(P, P[1:] + P[:1])):
        p, q = np.array(p), np.array(q)
        L = float(np.linalg.norm(q - p))
        if L < 3.2 or i in skip:
            continue
        t = (q - p) / L
        o = np.array([t[1], -t[0]]) * off
        n = max(1, int((L - 2 * edge + gap) / (w + gap)))
        pitch = (L - 2 * edge + gap) / n
        step = 1 if b.lod == 0 else 2 if floors > 5 else 1
        if b.lod == 2 and floors > 5:
            step = 4
        for k in range(0, floors, step):
            a, z = z0 + fh * (k + sill), z0 + fh * (k + sill + h)
            if b.lod == 0:
                cells = [(edge + pitch * j, edge + pitch * j + pitch - gap, rnd.random() < lit) for j in range(n)]
            else:           # far: same share of light, longer pieces
                cut = L * (1 - lit) * rnd.uniform(0.8, 1.1)
                cells = [(edge, max(edge + 0.5, min(L - edge - 0.5, cut)), False), (max(edge + 0.5, min(L - edge - 0.5, cut)), L - edge, True)]
            for s0, s1, on in cells:
                A, B = p + t * s0 + o, p + t * s1 + o
                b['win' if on else 'flat'].quad((*A, a), (*B, a), (*B, z), (*A, z), col=C('#4A5058' if on else glass))


def block(b, P, z0, z1, col, roof='#8F8D88', parapet=0.8, hit=True, flood=False, behind=(), low=None):
    """Extruded building with a parapet; collision = boxes along the longest direction. Walls along an edge of one of the
    outlines `behind` end at `low`: another building stands there, and two walls in one plane flicker."""
    P = ccw(P)
    m = b['flood' if flood else 'flat']
    taken = {e for Q in map(ccw, behind) for e in zip(Q, Q[1:] + Q[:1])}
    if taken:
        for p, q in zip(P, P[1:] + P[:1]):
            z = low if (p, q) in taken else z1
            m.quad((*p, z0), (*q, z0), (*q, z), (*p, z), col=C(col))
    else:
        m.prism(P, z0, z1, top=False, col=C(col))
    if parapet and b.lod < 2:
        Q = inset(P, 0.35)
        for (a, c), (d, e) in zip(zip(P, P[1:] + P[:1]), zip(Q, Q[1:] + Q[:1])):
            m.quad((*a, z1), (*c, z1), (*e, z1), (*d, z1), col=C(col))
            m.quad((*d, z1), (*e, z1), (*e, z1 - parapet), (*d, z1 - parapet), col=C(shade(col, 0.8)))
        b['flat'].polygon([(*p, z1 - parapet) for p in Q], col=C(roof))
    else:
        b['flat'].polygon([(*p, z1) for p in P], col=C(roof))
    if hit and b.meta:
        solid(b, P, z0, z1)


def axis_of(P):
    """Unit vector along the longest edge."""
    e = max(((np.array(q) - np.array(p)) for p, q in zip(P, P[1:] + P[:1])), key=lambda v: float(np.linalg.norm(v)))
    return e / np.linalg.norm(e)


def solid(b, P, z0, z1, slab=9.0):
    """Collision boxes for an outline: slices across its long axis, each as wide as the outline is there."""
    u = axis_of(P)
    v = np.array([-u[1], u[0]])
    S = np.array([(np.dot(p, u), np.dot(p, v)) for p in P])
    lo, hi = S[:, 0].min(), S[:, 0].max()
    n = max(1, min(14, int(round((hi - lo) / slab))))
    rows = []
    for k in range(n):
        s = lo + (hi - lo) * (k + 0.5) / n
        X = [a[1] + (s - a[0]) / (c[0] - a[0]) * (c[1] - a[1]) for a, c in zip(S, np.roll(S, -1, axis=0)) if (a[0] - s) * (c[0] - s) < 0]
        rows.append((min(X), max(X)))
    k = 0
    while k < n:            # join slices of about the same width
        j = k
        while j + 1 < n and abs(rows[j + 1][0] - rows[k][0]) < 2.5 and abs(rows[j + 1][1] - rows[k][1]) < 2.5:
            j += 1
        s0, s1 = lo + (hi - lo) * k / n, lo + (hi - lo) * (j + 1) / n
        t0, t1 = min(r[0] for r in rows[k:j + 1]), max(r[1] for r in rows[k:j + 1])
        c = u * (s0 + s1) / 2 + v * (t0 + t1) / 2
        b.meta.obox((c[0], c[1], (z0 + z1) / 2), tuple(u), (t1 - t0) / 2, (s1 - s0) / 2, (z1 - z0) / 2, b.name)
        k = j + 1


# ================================================================================================ stadiums
def bowl(b, S, s):
    """Stadium: pitch, tiers of seats, outer wall and a roof ring between the pitch outline and the outer outline."""
    F, W = b['flat'], b['win']
    pitch, outer = ccw(S['poly']['pitch']), ccw(S['poly']['outer'])
    c = center(pitch)
    u = axis_of(pitch)
    v = np.array([-u[1], u[0]])
    ext = np.array([(abs(np.dot(np.array(p) - c, u)), abs(np.dot(np.array(p) - c, v))) for p in pitch]).max(0)
    A, B = ext[0] + s.get('margin', 7), ext[1] + s.get('margin', 7)
    n = {0: 120, 1: 60, 2: 30}[b.lod]
    pz, top = s['pitch'], s['top']
    ang = [2 * math.pi * i / n for i in range(n)]
    a0 = math.atan2(u[1], u[0])
    rin = [1 / (abs(math.cos(a - a0) / A) ** 6 + abs(math.sin(a - a0) / B) ** 6) ** (1 / 6) for a in ang]
    rout = [max(ray(outer, c, a), r + 9) for a, r in zip(ang, rin)]
    pt = lambda i, f, z: (c[0] + math.cos(ang[i % n]) * (rin[i % n] + (rout[i % n] - rin[i % n]) * f), c[1] + math.sin(ang[i % n]) * (rin[i % n] + (rout[i % n] - rin[i % n]) * f), z)  # noqa: E731
    side = lambda i: abs(math.sin(ang[i % n] - a0))       # 0 behind the goals, 1 at the long sides
    # pitch: mown stripes, lines; 'match' = floodlit at night
    uu, vv = u * ext[0] * s.get('play', 0.94), v * ext[1] * s.get('play', 0.92)
    F.polygon([pt(i, 0, pz - 0.12) for i in range(n)], col=C(s.get('apron', '#3E6B34')))
    k = 12 if b.lod < 2 else 4
    for i in range(k):
        p, q = -1 + 2 * i / k, -1 + 2 * (i + 1) / k
        Q = [np.array(c) + uu * a + vv * w for a, w in ((p, -1), (q, -1), (q, 1), (p, 1))]
        b['field' if s.get('match') else 'flat'].quad_facing(*[(*x, pz) for x in Q], outward=(0, 0, 1), col=C(GRASS if i % 2 else GRASS2))
    if b.lod == 0:
        def line(p, q):
            F.beam((*(np.array(c) + uu * p[0] + vv * p[1]), pz + 0.05), (*(np.array(c) + uu * q[0] + vv * q[1]), pz + 0.05), 0.3, 0.06, col=C(LINE))
        for p, q in (((-1, -1), (1, -1)), ((1, -1), (1, 1)), ((1, 1), (-1, 1)), ((-1, 1), (-1, -1)), ((0, -1), (0, 1))):
            line(p, q)
        for e in (1, -1):
            for p, q in (((e, -0.6), (e * 0.69, -0.6)), ((e * 0.69, -0.6), (e * 0.69, 0.6)), ((e * 0.69, 0.6), (e, 0.6))):
                line(p, q)
        for i in range(20):
            p, q = [(9.15 * math.cos(2 * math.pi * j / 20) / ext[0], 9.15 * math.sin(2 * math.pi * j / 20) / ext[1]) for j in (i, i + 1)]
            line(p, q)
    # tiers
    seats, low = s['seats'], s.get('low')
    for f0, z0, f1, z1 in s['tiers']:
        rows = {0: 5, 1: 2, 2: 1}[b.lod]
        for i in range(n):
            j = i + 1
            m = 0.5 * (side(i) + side(j))
            h = (lambda i: 1.0) if not low else (lambda i: low(ang[i % n]))
            if low and low(0.5 * (ang[i] + ang[i] + 2 * math.pi / n)) < 0.05:
                continue
            col = seats(i * 120 // n, m, f0)
            for r in range(rows):
                g0, g1 = r / rows, (r + 1) / rows
                y0, y1 = z0 + (z1 - z0) * g0, z0 + (z1 - z0) * g1
                q = [pt(i, f0 + (f1 - f0) * g0, pz + (y0 - pz) * h(i)), pt(i, f0 + (f1 - f0) * g1, pz + (y1 - pz) * h(i)),
                     pt(j, f0 + (f1 - f0) * g1, pz + (y1 - pz) * h(j)), pt(j, f0 + (f1 - f0) * g0, pz + (y0 - pz) * h(j))]
                stair = b.lod == 0 and i % 6 == 0
                F.quad_facing(*q, outward=(0, 0, 1), col=C(shade('#A9A9A4' if stair else col, 1.0 - 0.10 * (r % 2))))
            F.quad(pt(j, f0, pz + (z0 - pz) * h(j)), pt(i, f0, pz + (z0 - pz) * h(i)), pt(i, f0, pz + (z0 - 3.2 - pz) * h(i) if f0 > 0.05 else pz - 0.2),
                   pt(j, f0, pz + (z0 - 3.2 - pz) * h(j) if f0 > 0.05 else pz - 0.2), col=C(s.get('fascia', '#D8DADA')))
    f_end, z_end = s['tiers'][-1][2:]
    # outer wall
    fac, g = s['wall'], s['ground']
    wt = s.get('wall_top', top)
    for i in range(n):
        j = i + 1
        h0, h1 = (1, 1) if not low else (low(ang[i]), low(ang[j % n]))
        t0, t1 = g + (wt - g) * max(0.12, h0), g + (wt - g) * max(0.12, h1)
        F.quad(pt(i, 1, g - 14), pt(j, 1, g - 14), pt(j, 1, g + 5), pt(i, 1, g + 5), col=C(s.get('base', '#5E6468')))
        F.quad(pt(i, 1, g + 5), pt(j, 1, g + 5), pt(j, 1, t1), pt(i, 1, t0), col=C(fac[(i * 120 // n) % len(fac)]))
        F.quad_facing(pt(i, f_end, pz + (z_end - pz) * h0), pt(j, f_end, pz + (z_end - pz) * h1), pt(j, 1, t1), pt(i, 1, t0), outward=(0, 0, 1), col=C('#9A9C9A'))
        if b.lod < 2 and i % 2 == 0 and h0 > 0.6:       # lit glass between the panels
            for zz in s.get('glass', ()):
                q = [pt(i, 1.012, g + zz), pt(j, 1.012, g + zz), pt(j, 1.012, g + zz + 2.0), pt(i, 1.012, g + zz + 2.0)]
                W.quad(*q, col=C('#4A5A66'))
    # roof ring
    R = s.get('roof')
    if R:
        gone = R.get('gone', lambda a: False)
        for i in range(n):
            j = i + 1
            if gone(ang[i] + math.pi / n):
                continue
            rg = lambda i: R.get('ridge', 0) * (1 if i % 2 else -1) if b.lod == 0 else 0      # noqa: E731
            zo, zi, fi = R['out'], R['in'], R['f']
            O0, O1, I0, I1 = pt(i, R.get('fo', 1.02), zo + rg(i)), pt(j, R.get('fo', 1.02), zo + rg(j)), pt(i, fi, zi + rg(i)), pt(j, fi, zi + rg(j))
            cols = R['cols']
            F.quad_facing(O0, O1, I1, I0, outward=(0, 0, 1), col=C(cols[(i * 120 // n) % len(cols)]))
            d = R.get('d', 1.4)
            dn = lambda p: (p[0], p[1], p[2] - d)       # noqa: E731
            if b.lod < 2:
                F.quad_facing(dn(O0), dn(O1), dn(I1), dn(I0), outward=(0, 0, -1), col=C(shade(cols[0], 0.55)))
            F.quad(I0, I1, dn(I1), dn(I0), col=C(R.get('edge', '#EDEFEF')))       # faces the pitch
            F.quad(dn(O0), dn(O1), O1, O0, col=C(R.get('edge', '#EDEFEF')))
            if b.lod < 2 and i % 2 == 0:                # floodlights under the inner edge
                q0, q1 = pt(i, fi + 0.02, zi - d - 0.2), pt(j, fi + 0.02, zi - d - 0.2)
                b['spot'].quad(q0, q1, (q1[0], q1[1], q1[2] - 0.7), (q0[0], q0[1], q0[2] - 0.7))
            if b.lod == 0 and R.get('truss'):           # white space truss along the inner edge
                t = R['truss']
                up = lambda p, z: (p[0], p[1], p[2] - d - z)      # noqa: E731
                F.beam(up(I0, 0), up(I1, 0), 0.5, 0.5, col=C('#F2F3F2'), caps=False)
                F.beam(up(I0, t), up(I1, t), 0.6, 0.6, col=C('#F2F3F2'), caps=False)
                F.beam(up(I0, 0 if i % 2 else t), up(I1, t if i % 2 else 0), 0.35, 0.35, col=C('#F2F3F2'), caps=False)
        if b.lod < 2:
            for i in range(0, n, R.get('mast_step', 10) * n // 120 or 1):     # posts carrying the roof
                if not gone(ang[i]):
                    F.beam(pt(i, 1.0, g), pt(i, 1.0, R['out']), 1.1, 1.1, up=(0, 1, 0), col=C(R.get('post', '#C9CDCF')), caps=False)
    if b.meta:
        m = 24
        for k in range(m):
            i = int((k + 0.5) * n / m)
            a = ang[i]
            if low and low(a) < 0.05:
                continue
            r0, r1 = rin[i], rout[i]
            wide = math.pi * (r0 + r1) / m * 0.62
            d = (math.cos(a), math.sin(a))
            hh = low(a) if low else 1.0
            for f0, f1, z0, z1 in ((0.0, 0.5, g - 6, pz + (s['tiers'][0][3] - pz) * hh), (0.5, 1.0, g - 6, g + (wt - g) * hh)):
                rm = r0 + (r1 - r0) * (f0 + f1) / 2
                b.meta.obox((c[0] + d[0] * rm, c[1] + d[1] * rm, (z0 + z1) / 2), d, wide, (r1 - r0) * (f1 - f0) / 2, (z1 - z0) / 2, b.name)
            if R and not R.get('gone', lambda a: False)(a):
                rm = r0 + (r1 - r0) * (R['f'] + 1) / 2
                b.meta.obox((c[0] + d[0] * rm, c[1] + d[1] * rm, (R['in'] + R['out']) / 2 - 0.7), d, wide, (r1 - r0) * (1 - R['f']) / 2, 1.2 + abs(R['in'] - R['out']) / 2, b.name)
    return c, u, v, rin, rout, ang


def two(a, b2, k=7):
    return lambda i, m, f: a if (i // k) % 2 else b2


def tupras_stadi(b, S):
    # < 32 m high, looped cable membrane roof, the east stand lower (Wikipedia); black and white seats, light grey facade
    c0 = center(S['poly']['pitch'])
    old = center(S['poly']['old'])
    ae = math.atan2(old[1] - c0[1], old[0] - c0[0])
    lo = lambda a: 1.0 - 0.45 * max(0.0, math.cos(a - ae)) ** 4       # noqa: E731
    seats = lambda i, m, f: '#1C1E20' if (i // 5) % 3 else '#E9EAEA'     # noqa: E731
    bowl(b, S, dict(match=True, pitch=11.2, ground=7.0, top=36.0, wall_top=33.0, seats=seats, low=lo, tiers=[(0, 12.2, 0.42, 20.5), (0.46, 22.5, 0.9, 32.5)],
                    wall=['#D4D6D6', '#C2C6C8', '#D4D6D6', '#3A3E42'], glass=(6.5, 11.5), base='#4B5054',
                    roof=dict(out=35.0, f=0.12, **{'in': 38.5}, cols=['#F1F2F0', '#E2E4E3'], ridge=0.35, d=0.8, edge='#C7CBCC', post='#DADDDE')))


def saracoglu(b, S):
    # two tiers, white space truss roof (photos saracoglu_1-4); navy and yellow; height 35 m tahmin
    seats = lambda i, m, f: '#E8C32E' if (f < 0.1 and m < 0.62) or (i // 4) % 5 == 0 else '#1D2B5C'      # noqa: E731
    bowl(b, S, dict(match=True, pitch=4.6, ground=4.0, top=39.0, wall_top=35.0, seats=seats, tiers=[(0, 5.8, 0.42, 14.5), (0.47, 18.0, 0.9, 32.0)], margin=6,
                    wall=['#22356E', '#22356E', '#DDE0E2', '#22356E', '#E8C32E', '#22356E'], glass=(6.0, 12.0, 18.0), base='#58616A',
                    roof=dict(out=38.0, f=0.16, **{'in': 37.0}, cols=['#E9ECEE', '#DADFE2'], truss=4.2, edge='#F4F5F4')))
    for role, z, col in (('shop', 13.0, '#22356E'), ('tv', 12.0, '#C9CED2')):
        block(b, inset(S['poly'][role], 0.2), 1.0, z, col, roof='#8D9298')
        windows(b, S['poly'][role], 5.0, z - 1, 2, w=5, gap=1.0, h=0.6, lit=0.6, seed=4)


def rams_park(b, S):
    # 51 m (OSM), top row 36 m over the pitch (Wikipedia); red and yellow seats, silver facade with red
    seats = lambda i, m, f: '#E2A41F' if (i // 5) % 4 == 0 else '#A21C26'      # noqa: E731
    bowl(b, S, dict(pitch=72.0, ground=66.0, top=114.0, wall_top=106.0, seats=seats, margin=8, tiers=[(0, 73.5, 0.3, 82.0), (0.33, 86.0, 0.55, 93.0), (0.58, 96.5, 0.9, 108.0)],
                    wall=['#B9C0C5', '#A8B0B6', '#B9C0C5', '#A21C26', '#B9C0C5', '#C9CED2'], glass=(8.0, 16.0, 24.0, 32.0), base='#5A6066',
                    roof=dict(out=112.0, f=0.06, **{'in': 116.0}, cols=['#DDE1E4', '#CDD3D7', '#DDE1E4', '#E8EBED'], truss=5.0, d=2.0, edge='#9FA8AE')))


def olimpiyat(b, S):
    # two steel roofs: the west crescent on two concrete shafts 196 m apart (Wikipedia); heights over the pitch tahmin
    F = b['flat']
    seats = lambda i, m, f: ['#C9CED2', '#3F6EA3', '#C9CED2', '#B4463B'][(i // 6) % 4]        # noqa: E731
    c, u, v, rin, rout, ang = bowl(b, S, dict(pitch=88.0, ground=88.0, top=110.0, wall_top=106.0, seats=seats, margin=36, play=0.95, apron='#A5523F',
                                              tiers=[(0, 89.2, 0.45, 95.5), (0.5, 97.0, 0.94, 105.5)], wall=['#BDBBB4', '#A9A7A0'], glass=(7.0,), base='#8C8A84'))
    if b.lod < 2:                                       # green inside the running track
        T = [(c[0] + math.cos(a) * r * 0.80, c[1] + math.sin(a) * r * 0.80, 87.93) for a, r in zip(ang, rin)]
        F.polygon(T, col=C('#4A7D38'))
    for role, z0, z1, n in (('west', 131.0, 122.0, 2), ('east', 121.0, 114.0, 4)):
        P = ccw(S['poly'][role])
        D = [math.hypot(p[0] - c[0], p[1] - c[1]) for p in P]
        lo, hi = min(D), max(D)
        zf = [z1 + (z0 - z1) * (d - lo) / (hi - lo) for d in D]
        F.polygon([(*p, z) for p, z in zip(P, zf)], col=C('#E8EAEA'))
        F.polygon([(*p, z - 2.6) for p, z in reversed(list(zip(P, zf)))], col=C('#A7ADB1'))
        for i in range(len(P)):
            j = (i + 1) % len(P)
            F.quad((*P[i], zf[i] - 2.6), (*P[j], zf[j] - 2.6), (*P[j], zf[j]), (*P[i], zf[i]), col=C('#F3F4F3'))
        ends = sorted(range(len(P)), key=lambda i: math.atan2(P[i][1] - c[1], (P[i][0] - c[0]) * (1 if role == 'east' else -1)))
        for k in range(n):                              # supports under the outer edge
            i = ends[int((k + 0.5 if n > 2 else (0.14 if k == 0 else 0.86) * 1) * (len(ends) / n if n > 2 else len(ends) - 1))]
            p = np.array(P[i]) + (np.array(c) - P[i]) * 0.07
            r = 5.0 if role == 'west' else 2.2
            F.cylinder((p[0], p[1], 80.0), r, zf[i] - 82.0, sides=12 if b.lod == 0 else 6, col=C('#B4B1A9'))
            if b.meta:
                b.meta.capsule((p[0], p[1], 80.0), (p[0], p[1], zf[i] - 2), r, b.name, solid=True)
        if b.meta:
            u2 = axis_of([P[ends[0]], P[ends[-1]], P[ends[0]]])
            for k in range(6):
                i0, i1 = ends[k * (len(ends) - 1) // 6], ends[(k + 1) * (len(ends) - 1) // 6]
                m = (np.array(P[i0]) + P[i1]) / 2
                m = m + (np.array(c) - m) * 0.10
                b.meta.obox((m[0], m[1], (z0 + z1) / 2 - 1), tuple(u2), 16, max(8, float(np.linalg.norm(np.array(P[i1]) - P[i0])) / 2 + 4), 5.0, b.name)
        if b.lod < 2:
            I = [i for i in range(len(P)) if D[i] < lo + (hi - lo) * 0.45]
            for i in I[::2]:
                b['spot'].box((P[i][0] - 2, P[i][1] - 2, zf[i] - 3.6), (P[i][0] + 2, P[i][1] + 2, zf[i] - 2.8))
    block(b, S['poly']['back'], 84.0, 97.0, '#BDBBB4')


def fatih_terim(b, S):
    # one covered ring of seats; orange and navy; height 26 m tahmin
    seats = lambda i, m, f: '#1E2F55' if (i // 6) % 4 == 0 else '#E0722B'      # noqa: E731
    bowl(b, S, dict(pitch=169.0, ground=166.0, top=194.0, wall_top=188.0, seats=seats, margin=6, tiers=[(0, 170.0, 0.9, 185.5)],
                    wall=['#EEEFEF', '#EEEFEF', '#E0722B', '#EEEFEF', '#1E2F55'], glass=(6.0, 11.0), base='#5F666B',
                    roof=dict(out=191.5, f=0.1, **{'in': 193.0}, cols=['#EEF0F1', '#DFE3E5'], truss=2.8)))


def shell(b, P, z0, rise, col, n=6, col2=None, k0=1.0):
    """Shallow dome over an outline."""
    P = ccw(P)
    n = {0: n, 1: max(3, n // 2), 2: 2}[b.lod]
    c, rings = center(P), []
    for k in range(n + 1):
        t = 1 - k / n                       # a flat spherical cap: height falls with the square of the distance
        rings.append([(x, y, z0 + rise * (1 - t * t)) for x, y in scaled(P, k0 * t, c)])
    for k in range(n):
        for i in range(len(P)):
            j = (i + 1) % len(P)
            q = [rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]]
            cc = C(col2 if col2 and i % 4 == 0 else col)
            if k == n - 1:
                b['flat'].tri(q[0], q[1], (*c, z0 + rise), col=cc)
            else:
                b['flat'].quad(*q, col=cc)


def sinan_erdem(b, S):
    # spherical shell 112 x 154 m on six twin columns (Wikipedia); shell top 25 m (OSM), here 2 m more: the terrain keeps the dome
    P = S['poly']
    block(b, P['outer'], 4.0, 19.5, '#C8CBCB', parapet=0, behind=(P['side1'], P['side2']), low=6.0)
    windows(b, P['outer'], 11.0, 19.0, 1, w=4, gap=0.8, h=0.6, lit=0.7, seed=3)
    for r in ('side1', 'side2'):
        block(b, P[r], 6.0, 27.0, '#D9DCDC')
    R = ccw(P['roof'])
    b['flat'].prism(scaled(R, 0.96), 10.0, 26.0, top=False, col=C('#7E8A92'))
    b['flat'].prism(R, 25.0, 26.6, bottom=b.lod < 2, col=C('#F0F1F0'))
    shell(b, R, 26.6, 10.5, '#E4E7E8', n=8, col2='#CBD1D4')
    windows(b, scaled(R, 0.965), 20.5, 25.0, 1, w=6, gap=0.6, h=0.7, lit=0.8, seed=5)
    if b.meta:
        solid(b, scaled(R, 0.8), 20.0, 34.0)


def ulker_arena(b, S):
    # round hall; navy and white panels; height 30 m tahmin
    P = ccw(S['poly']['outer'])
    block(b, P, 52.0, 88.0, '#E3E6E8', parapet=0)
    n = len(P)
    for i in range(0, n, 2):
        p, q = P[i], P[(i + 1) % n]
        c = center(P)
        o = lambda p: (c[0] + (p[0] - c[0]) * 1.006, c[1] + (p[1] - c[1]) * 1.006)      # noqa: E731
        b['flat'].quad((*o(p), 70.0), (*o(q), 70.0), (*o(q), 86.5), (*o(p), 86.5), col=C('#22356E'))
    windows(b, scaled(P, 1.004), 64.0, 70.0, 1, w=5, gap=0.4, h=0.75, lit=0.75, seed=8, edge=0.2)
    shell(b, P, 88.0, 5.5, '#C9CFD3', col2='#AEB6BB')


# ================================================================================================ Taksim, hotels
def ball(mb, c, r, col, n=16):
    P = [(r * math.cos(t), r * math.sin(t)) for t in np.linspace(-math.pi / 2, math.pi / 2, n // 2 + 1)]
    for (r0, z0), (r1, z1) in zip(P[:-1], P[1:]):
        for i in range(n):
            a, e = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
            q = [(c[0] + rr * math.cos(t), c[1] + rr * math.sin(t), c[2] + z) for rr, t, z in ((r0, a, z0), (r0, e, z0), (r1, e, z1), (r1, a, z1))]
            if r0 < 1e-6:
                mb.tri(q[0], q[2], q[3], col=col)
            elif r1 < 1e-6:
                mb.tri(q[0], q[1], q[2], col=col)
            else:
                mb.quad(*q, col=col)


def akm(b, S):
    # transparent front with the red tiled sphere of the opera hall behind it (Wikipedia); 25 m (OSM)
    P, g, top = S['poly']['outer'], 80.0, 105.5
    P = ccw(P)
    block(b, P, 70.0, top, '#A9B2B3', roof='#8FA39C')
    # the front looks west to the square: the edge from the south west to the north west corner
    k = min(range(len(P)), key=lambda i: (P[i][0] + P[(i + 1) % len(P)][0]) if math.dist(P[i], P[(i + 1) % len(P)]) > 40 else 1e9)
    p, q = np.array(P[k]), np.array(P[(k + 1) % len(P)])
    L = float(np.linalg.norm(q - p))
    t = (q - p) / L
    o = np.array([t[1], -t[0]])
    A, B = p + o * 7.0 + t * 0.5, q + o * 7.0 - t * 0.5
    F, W = b['flat'], b['win']
    W.quad((*(p + o * 0.1), g + 0.5), (*(q + o * 0.1), g + 0.5), (*(q + o * 0.1), top - 1.5), (*(p + o * 0.1), top - 1.5), col=C('#5F6E74'))
    F.quad((*A, top - 1.6), (*B, top - 1.6), (*q, top - 0.2), (*p, top - 0.2), col=C('#9FB0AC'))
    F.quad((*p, top - 1.7), (*q, top - 1.7), (*B, top - 1.7), (*A, top - 1.7), col=C('#C9CCC8'))
    F.quad((*p, g), (*A, g), (*B, g), (*q, g), col=C('#B8B5AC'))
    F.quad((*A, 70.0), (*B, 70.0), (*B, g), (*A, g), col=C('#8A8780'))
    m = p + t * L * 0.5 + o * 1.0
    n = 18 if b.lod == 0 else 10 if b.lod == 1 else 6
    ball(b['opera'], (*m, g + 11.5), 8.6, C('#B8321F'), n)
    if b.lod < 2:                                       # mullions and floors of the glass front
        for i in range(0, 17, 1 if b.lod == 0 else 2):
            x = A + (B - A) * i / 16
            F.beam((*x, g), (*x, top - 1.6), 0.3, 0.6, up=(*o, 0), col=C('#C5CBCB'), caps=False)
        for z in (5.0, 10.0, 15.0, 20.0):
            F.beam((*A, g + z), (*B, g + z), 0.5, 0.35, col=C('#C5CBCB'), caps=False)
    windows(b, P, g + 1, top - 2, 5, w=2.2, gap=2.4, lit=0.3, seed=6, skip=(k,))


def taksim_camii(b, S):
    # dome top 33 m, two minarets of 64.8 m (Wikipedia); white walls, beige arches, dark eaves and dome (photos taksim_camii_1-4)
    F, L = b['flat'], b['flood']
    P, g = S['poly'], 77.0
    WHITE, BEIGE, EAVE = '#E9E6DF', '#C49A6A', '#4B5450'
    block(b, P['outer'], 70.0, g + 11, WHITE, roof='#77807C', flood=True)
    n = {0: 24, 1: 12, 2: 8}[b.lod]
    hall = []
    for role, z, rise in (('mid', 21.0, 11.5), ('end1', 15.0, 5.5), ('end2', 15.0, 5.5)):
        Q = ccw(P[role])
        c = center(Q)
        r = min(ray(Q, c, a) for a in np.linspace(0, 2 * math.pi, 24))
        O = [(c[0] + r * 1.02 * math.cos(math.pi / 8 + k * math.pi / 4), c[1] + r * 1.02 * math.sin(math.pi / 8 + k * math.pi / 4)) for k in range(8)]
        L.prism(O, 70.0, g + z, top=False, col=C(WHITE))
        hall.append((c, r, z))
        for i in range(8):                              # tall arched windows in beige frames
            a, e = np.array(O[i]), np.array(O[(i + 1) % 8])
            t = (e - a) / np.linalg.norm(e - a)
            o = np.array([t[1], -t[0]])
            w = float(np.linalg.norm(e - a))
            for mb, s, z0, z1, d, col in ((L, 0.30, 1.0, z - 4.0, 0.1, BEIGE), (b['win'], 0.21, 2.0, z - 5.0, 0.2, '#4A5A5A')):
                m = (a + e) / 2 + o * d
                A = [(*(m - t * w * s), g + z0), (*(m + t * w * s), g + z0), (*(m + t * w * s), g + z1), (*(m + t * w * s * 0.6), g + z1 + w * s * 0.8), (*m, g + z1 + w * s),
                     (*(m - t * w * s * 0.6), g + z1 + w * s * 0.8), (*(m - t * w * s), g + z1)]
                for k in range(1, len(A) - 1):
                    mb.tri(A[0], A[k], A[k + 1], col=C(col))
        E = scaled(O, 1.16, c)
        F.prism(E, g + z, g + z + 0.7, bottom=b.lod < 2, col=C(EAVE))
        T = MB()
        dome(T, (*c, g + z + 0.7), r * 0.94, rise, seg=n, rings_n=max(3, n // 4))
        T.col = [C('#59625F')] * len(T.v)
        F.merge(T)
        F.beam((*c, g + z + rise), (*c, g + z + rise + 3.0), 0.25, 0.25, up=(0, 1, 0), col=C('#C9A447'))
    c, r, _ = hall[0]
    ax = np.array(hall[1][0]) - np.array(hall[2][0])
    ax = ax / np.linalg.norm(ax)
    for s in (1, -1):                                   # one minaret on each side of the main dome's street front
        m = np.array(c) + ax * s * (r + 3.0) + np.array([ax[1], -ax[0]]) * -2.0
        white_minaret(b, m[0], m[1], g, 64.8, WHITE, EAVE)


def white_minaret(b, x, y, z, H, col, cap, r=1.7, balconies=(0.45, 0.66)):
    L, n = b['flood'], {0: 12, 1: 8, 2: 5}[b.lod]
    L.cylinder((x, y, z - 6), r * 1.35, 6 + H * 0.24, sides=n, col=C(col), cap_top=True)
    zt = z + H * 0.80
    L.cylinder((x, y, z + H * 0.24), r, zt - z - H * 0.24, sides=n, r_top=r * 0.86, col=C(col), cap_top=False)
    if b.lod < 2:
        for f in balconies:
            L.cylinder((x, y, z + H * f - 1.6), r * 0.95, 1.6, sides=n, r_top=r * 1.75, col=C(col), cap_top=True)
            L.cylinder((x, y, z + H * f), r * 1.75, 1.1, sides=n, col=C(col), cap_top=False)
            b['win'].cylinder((x, y, z + H * f + 1.15), r * 1.2, 0.25, sides=n, cap_top=False, col=C('#FFFFFF'))
    b['flat'].cylinder((x, y, zt), r * 1.05, H * 0.17, sides=n, r_top=0.05, col=C(cap), cap_top=False)
    b['flat'].beam((x, y, zt + H * 0.165), (x, y, z + H), 0.2, 0.2, up=(0, 1, 0), col=C('#C9A447'))
    if b.meta:
        b.meta.capsule((x, y, z), (x, y, z + H * 0.95), r * 1.3, b.name, solid=True)


def marmara_otel(b, S):
    # 85 m, 28 floors (Wikipedia); beige concrete, bronze glass
    P, g = S['poly'], 82.0
    block(b, P['outer'], 68.0, g + 13, '#B9AA94', roof='#8B867C')
    windows(b, P['outer'], g + 1, g + 13, 3, w=3.0, gap=0.8, h=0.6, lit=0.5, glass='#4A3F36', seed=2)
    T = ccw(max((P['p1'], P['p2']), key=lambda Q: abs(sum(a[0] * c[1] - c[0] * a[1] for a, c in zip(Q, Q[1:] + Q[:1])))))
    block(b, T, g + 10, g + 82, '#C2B49E')
    windows(b, T, g + 13, g + 81, 25, w=2.4, gap=1.1, h=0.55, lit=0.38, glass='#4A3F36', seed=12)
    block(b, scaled(T, 0.5), g + 80, g + 85, '#A89C88', parapet=0)
    if b.meta:
        c = center(T)
        b.light((c[0], c[1], g + 87))


def long_tower(P, frac=0.0):
    return ccw(P)


def slab_at(c, u, L, W, s=0.0, t=0.0):
    v = np.array([-u[1], u[0]])
    m = np.array(c) + np.array(u) * s + v * t
    return [tuple(m + np.array(u) * a * L / 2 + v * w * W / 2) for a, w in ((-1, -1), (1, -1), (1, 1), (-1, 1))]


def intercontinental(b, S):
    # 93 m, 25 floors (Wikipedia); the tower stands in the middle of the podium outline (OSM has no part: place tahmin)
    P, g = S['poly']['outer'], 79.0
    block(b, P, 66.0, g + 11, '#CFC9BC', roof='#8E8B83')
    windows(b, P, g + 1, g + 11, 2, w=3.4, gap=1.0, lit=0.5, seed=21)
    c, u = center(P), np.array([0.29, -0.957])
    T = slab_at(c, u, 66, 20, 0, 6)
    block(b, T, g + 9, g + 90, '#D8D2C4')
    windows(b, T, g + 12, g + 89, 25, w=2.6, gap=1.2, h=0.55, lit=0.36, glass='#3C4A54', seed=22)
    block(b, slab_at(c, u, 18, 12, 0, 6), g + 88, g + 93, '#BDB6A6', parapet=0)
    if b.meta:
        b.light((c[0], c[1], g + 95))


def hilton(b, S):
    # 11 floors, 21 x 100 m slab (Wikipedia), white grid of balconies; 38 m tahmin (3.4 m a floor)
    P, g = S['poly'], 75.0
    block(b, P['outer'], 62.0, g + 6, '#DAD7CE', roof='#A7A69C', hit=True)
    windows(b, P['outer'], g + 1, g + 6, 1, w=4, gap=0.8, h=0.6, lit=0.6, seed=31)
    T = ccw(P['block'])
    block(b, T, 62.0, g + 40, '#EDEBE4')
    windows(b, T, g + 5, g + 38, 10, w=3.0, gap=0.7, h=0.66, lit=0.4, glass='#4E5C62', seed=32)
    c, u = center(T), axis_of(T)
    block(b, slab_at(c, u, 24, 13), g + 39, g + 44, '#E4E1D8', parapet=0)
    if b.lod == 0:                                      # floor slabs in front of the balconies
        v = np.array([-u[1], u[0]])
        hl, hw = max(abs(np.dot(np.array(p) - c, u)) for p in T), max(abs(np.dot(np.array(p) - c, v)) for p in T)
        for k in range(11):
            for s in (1, -1):
                a, e = np.array(c) - u * hl + v * s * (hw + 0.7), np.array(c) + u * hl + v * s * (hw + 0.7)
                b['flat'].beam((*a, g + 5 + 3.3 * k), (*e, g + 5 + 3.3 * k), 1.4, 0.3, col=C('#F4F2EC'))
    block(b, P['hall'], 62.0, g + 14, '#D9D5CB')


def tarabya_oteli(b, S):
    # curved white slab over the bay; no figure found: 9 floors, 34 m tahmin
    P, g = S['poly'], 4.0
    block(b, P['low'], -1.0, g + 9, '#D6D2C8', roof='#8F9A86')
    windows(b, P['low'], g + 1, g + 9, 2, w=3.2, gap=1.0, lit=0.5, seed=41)
    T = ccw(P['outer'])
    block(b, T, -1.0, g + 34, '#F0EFEA')
    windows(b, T, g + 2, g + 33, 9, w=2.8, gap=0.8, h=0.64, lit=0.42, glass='#47565E', seed=42)
    block(b, scaled(T, 0.35), g + 33, g + 37, '#DEDBD3', parapet=0)


DISTS = {'tupras_stadi': (1300, 3600), 'saracoglu': (1300, 3600), 'rams_park': (1400, 4000), 'olimpiyat': (1500, 4500), 'fatih_terim': (1200, 3400)}


def run(fns, anchored=(), dists=DISTS):
    """Build and export the sites named after -- (all of fns without names)."""
    reset_scene()
    hundred_mats()
    names = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else list(fns)
    for sid in names:
        S = {**LAY[sid], 'poly': {k: [tuple(p) for p in v] for k, v in LAY[sid]['poly'].items()}}

        def build(lod, S=S, sid=sid):
            b = Build(sid, S['name'], lod)
            fns[sid](b, S)
            return b
        export_landmark(sid, S['name'], build, (S['origin']['x'], S['origin']['z']), 0.0, base='absolute', dists=dists.get(sid, (1000, 2800)), draco_bits=16,
                        extra={'anchored': True} if sid in anchored else None)


if __name__ == '__main__':
    run({f.__name__: f for f in (tupras_stadi, saracoglu, rams_park, olimpiyat, fatih_terim, ulker_arena, sinan_erdem, akm, taksim_camii, marmara_otel,
                                 intercontinental, hilton, tarabya_oteli)})
