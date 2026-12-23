"""The land walls of Theodosius with Yedikule, Kapalıçarşı and Mısır Çarşısı.

Run:  blender -b -P blender/landmarks_ist/old_city.py [-- yedikule kapali_carsi ...]
Lines, outlines, ground: layout_hundred.json (tools/geo/landmarks_ist_hundred.py). Every wall piece, tower and roof has its
own ground anchor (_ANCHOR), so the walls follow the terrain the player sees. No textures, one draw call per site.
Land walls (en.wikipedia "Walls of Constantinople"): inner wall 12 m high and 4.5-6 m thick with 96 towers of 15-20 m,
10-12 m wide, 40-60 m apart; outer wall 8.5-9 m high, 2 m thick, towers 12-14 m high and about 4 m wide. Limestone with bands
of brick. Which tower is a ruin is invented (seeded), about a third of them.
Kapalıçarşı: one storey under tiled roofs, İç Bedesten 43.3 x 29.5 m with 15 domes, Sandal Bedesteni 40.2 x 42.2 m with
20 domes (tr.wikipedia). Heights of the bazaars and of Yedikule's towers are estimates.
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hundred import C, LAY, axis_of, ccw, center, dome, np, run, scaled, shade  # noqa: E402
from lmkit import MB, earcut  # noqa: E402

STONE, STONE2, BRICK, INNER, TILE, TILE2, LEAD, PLASTER = '#A09A8D', '#948D7F', '#87604F', '#857E70', '#94604E', '#80523F', '#7C858B', '#BDB4A2'


def anchor(b, x, y, g):
    a = (float(x), float(g), float(-y))
    for mb in b.mb.values():
        mb.anchor = a
    b._anchor = a
    if b.meta:
        b.meta.anchor = a


def aquad(mb, P, col):
    """Quad whose corners (x, y, height over ground, ground) keep their own anchors."""
    i = []
    for x, y, h, g in P:
        mb.anchor = (float(x), float(g), float(-y))
        i.append(mb.add_verts([(x, y, g + h)], C(col)))
    mb.face(tuple(i), [(0, 0)] * 4)


def bands(h, lod, z0=-5.0):
    """Stone with brick courses: [(z0, z1, colour)]."""
    if lod or h < 5:
        return [(z0, h, STONE)]
    out, z = [], z0
    for k in range(9):
        t = 2.0 + 0.45 * k
        if t + 0.7 > h - 0.8:
            break
        if k % 5 == 0:
            out += [(z, t, STONE if len(out) % 4 else STONE2), (t, t + 0.6, BRICK)]
            z = t + 0.6
    return out + [(z, h, STONE)]


def line(b, pts, H, T, rnd, ruin=0.3, merlon=True, inner=INNER):
    """Wall along [x, y, ground]: outside on the left. ruin = share of pieces with a broken crest."""
    P = np.array(pts)
    n = len(P)
    seg = P[1:, :2] - P[:-1, :2]
    L = np.linalg.norm(seg, axis=1)
    nor = np.stack([-seg[:, 1], seg[:, 0]], 1) / L[:, None]
    off = np.array([nor[min(i, n - 2)] + nor[max(i - 1, 0)] for i in range(n)])
    off = off / np.maximum(np.linalg.norm(off, axis=1), 1e-6)[:, None] * T / 2
    broken = [rnd.random() < ruin for _ in range(n)]
    h = [H * rnd.uniform(0.55, 0.86) if q else H for q in broken]
    F = b['flat']
    step = {0: 1, 1: 1, 2: 3}[b.lod]
    I = list(range(0, n - 1, step)) + [n - 1]
    for i, j in zip(I, I[1:]):
        (ax, ay), (bx, by) = P[i, :2] + off[i], P[j, :2] + off[j]
        (cx, cy), (dx, dy) = P[i, :2] - off[i], P[j, :2] - off[j]
        ga, gb = P[i, 2], P[j, 2]
        lo = min(h[i], h[j])
        for z0, z1, col in bands(lo, b.lod):
            top = z1 >= lo
            aquad(F, [(bx, by, z0, gb), (ax, ay, z0, ga), (ax, ay, h[i] if top else z1, ga), (bx, by, h[j] if top else z1, gb)], col)
        aquad(F, [(cx, cy, -5, ga), (dx, dy, -5, gb), (dx, dy, h[j], gb), (cx, cy, h[i], ga)], inner)
        aquad(F, [(ax, ay, h[i], ga), (cx, cy, h[i], ga), (dx, dy, h[j], gb), (bx, by, h[j], gb)], STONE2)
        if merlon and b.lod == 0 and not broken[i] and not broken[j]:
            m = int(np.linalg.norm(P[j, :2] - P[i, :2]) / 3.0)
            for k in range(m):
                t = (k + 0.5) / m
                x, y, g = ax + (bx - ax) * t, ay + (by - ay) * t, ga + (gb - ga) * t
                F.anchor = (float(x), float(g), float(-y))
                u = seg[i] / L[i]
                F.obox((x - nor[i][0] * 0.4, y - nor[i][1] * 0.4, g + H + 0.7), (*u, 0), (*nor[i], 0), (0, 0, 1), 0.85, 0.35, 0.75, faces='xXyYZ', col=C(STONE))
    if b.meta:
        for i in range(n - 1):
            m = (P[i] + P[i + 1]) / 2
            b.meta.anchor = (float(m[0]), float(m[2]), float(-m[1]))
            top = max(h[i], h[i + 1])
            b.meta.obox((m[0], m[1], m[2] + (top - 4) / 2), tuple(seg[i] / L[i]), T / 2, L[i] / 2 + 0.3, (top + 4) / 2, b.name)


def tower(b, x, y, g, u, v, w, d0, d1, H, rnd, ruin=False, sides=4, merlon=True, hit=True, back=0.0):
    """Tower on the wall axis at (x, y): w wide along u, from d0 inside (-) to d1 outside along v. back: its inner side stands this
    much further in, where that is the wall's own inner face (two colours in one plane)."""
    anchor(b, x, y, g)
    F = b['flat']
    c = np.array([x, y]) + v * (d0 + d1) / 2
    if sides == 4:
        P = [c + u * a * w / 2 + v * (e * (d1 - d0) / 2 - (back if e < 0 else 0)) for a, e in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    else:
        P = [c + (u * math.cos(t) + v * math.sin(t)) * w * 0.56 for t in np.arange(sides) * 2 * math.pi / sides + math.pi / sides]
    P = ccw([tuple(p) for p in P])
    hs = [H * (rnd.uniform(0.45, 0.95) if ruin else 1) for _ in P]
    lo = min(hs)
    for i, (p, q) in enumerate(zip(P, P[1:] + P[:1])):
        j = (i + 1) % len(P)
        for z0, z1, col in bands(lo, b.lod):
            top = z1 >= lo
            F.quad((*p, g + z0), (*q, g + z0), (*q, g + (hs[j] if top else z1)), (*p, g + (hs[i] if top else z1)), col=C(col))
        if b.lod == 0 and lo > 11 and (sides == 4 or i % 2 == 0):         # arched openings of the upper room
            m, t = (np.array(p) + q) / 2, (np.array(q) - p) / np.linalg.norm(np.array(q) - p)
            o = np.array([t[1], -t[0]]) * 0.06
            for s in ((-0.22, 0.22) if sides == 4 else (0,)):
                a = m + t * s * np.linalg.norm(np.array(q) - p) + o
                F.quad((*(a - t * 0.6), g + lo - 5.2), (*(a + t * 0.6), g + lo - 5.2), (*(a + t * 0.6), g + lo - 2.8), (*(a - t * 0.6), g + lo - 2.8), col=C('#2A2723'))
        if merlon and not ruin and b.lod == 0:
            Lq = np.linalg.norm(np.array(q) - p)
            t = (np.array(q) - p) / Lq
            o = np.array([t[1], -t[0]])
            m = max(2, int(Lq / 2.6))
            for k in range(m):
                a = np.array(p) + t * Lq * (k + 0.5) / m - o * 0.4
                F.obox((*a, g + H + 0.7), (*t, 0), (*o, 0), (0, 0, 1), 0.7, 0.35, 0.75, faces='xXyYZ', col=C(STONE))
    k = lo - 1.0 if ruin else H - 0.3
    F.polygon([(*p, g + k) for p in P], col=C('#7F7561'))
    if hit and b.meta:
        b.meta.obox((*c, g + (max(hs) - 4) / 2), tuple(u), (d1 - d0) / 2 if sides == 4 else w * 0.5, w / 2, (max(hs) + 4) / 2, b.name)


def at(pts, s):
    """Point, ground, direction at length s of [x, y, g]."""
    for p, q in zip(pts, pts[1:]):
        L = math.dist(p[:2], q[:2])
        if s <= L:
            t = s / L
            u = (np.array(q[:2]) - p[:2]) / L
            return p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t, u
        s -= L
    return None


def walls(b, S, seed):
    for k, W in enumerate(S['walls']):
        rnd = random.Random(seed * 100 + k)
        P = W['in']
        L = sum(math.dist(p[:2], q[:2]) for p, q in zip(P, P[1:]))
        if b.meta:                                      # no trees on the walls and the terrace
            for A in ([p[:2] for p in P], [p[:2] for p in W['out'] or []]):
                for p, q in zip(A[::3], A[3::3] + [A[-1]] if A else []):
                    d = np.array(q) - p
                    if np.linalg.norm(d) > 1:
                        o = np.array([-d[1], d[0]]) / np.linalg.norm(d)
                        b.meta.clear([np.array(p) - o * 8, np.array(q) - o * 8, np.array(q) + o * 12, np.array(p) + o * 12])
        if W['kind'] == 'land':
            line(b, P, 12.0, 5.0, rnd, 0.3)
            line(b, W['out'], 8.0, 2.0, rnd, 0.35)
            n = max(1, round(L / 52))
            for i in range(n):
                x, y, g, u = at(P, L * (i + 0.5) / n)
                v = np.array([-u[1], u[0]])
                r = rnd.random() < 0.33
                tower(b, x, y, g, u, v, rnd.uniform(10, 12), -3.0, 8.5, 18.0, rnd, r, 8 if rnd.random() < 0.2 else 4)
            LO = sum(math.dist(p[:2], q[:2]) for p, q in zip(W['out'], W['out'][1:]))
            for i in range(1, n):
                x, y, g, u = at(W['out'], LO * i / n)
                tower(b, x, y, g, u, np.array([-u[1], u[0]]), 5.0, -1.0, 4.5, 12.5, rnd, rnd.random() < 0.35, merlon=False, back=0.05)
        elif W['kind'] == 'sea':
            line(b, P, 9.5, 3.0, rnd, 0.45)
            n = max(1, round(L / 75))
            for i in range(n):
                x, y, g, u = at(P, L * (i + 0.5) / n)
                tower(b, x, y, g, u, np.array([-u[1], u[0]]), 9.0, -2.0, 5.5, 14.0, rnd, rnd.random() < 0.5)
        else:
            line(b, P, 12.0, 4.5, rnd, 0.0)


def round_tower(b, P, H, col=STONE):
    """Big tower on its own outline, with a crenellated crown."""
    P = ccw(P)
    F = b['flat']
    g = b.g
    if b.lod:
        P = P[::2 if b.lod == 1 else 3]
    c = center(P)
    anchor(b, *c, g)
    for p, q in zip(P, P[1:] + P[:1]):
        for z0, z1, cc in bands(H, b.lod):
            F.quad((*p, g + z0), (*q, g + z0), (*q, g + z1), (*p, g + z1), col=C(col if cc == STONE else cc))
        if b.lod == 0 and math.dist(p, q) > 1.2:
            m, t = (np.array(p) + q) / 2, (np.array(q) - p) / math.dist(p, q)
            F.obox((*m, g + H + 0.8), (*t, 0), (t[1], -t[0], 0), (0, 0, 1), math.dist(p, q) * 0.3, 0.4, 0.8, faces='xXyYZ', col=C(col))
    F.polygon([(*p, g + H - 0.3) for p in P], col=C('#7F7561'))
    if b.meta:
        r = sum(math.dist(p, c) for p in P) / len(P)
        b.meta.capsule((*c, g + r * 0.9), (*c, g + H - r * 0.9), r * 0.95, b.name, solid=True)


def yedikule(b, S):
    walls(b, S, 7)
    for role, H in (('t1', 24.0), ('t2', 24.0), ('t3', 24.0), ('t4', 19.0)):
        b.g = S['g'][role][1]
        round_tower(b, S['poly'][role], H)
    M = '#A9A394'                                       # Golden Gate: two marble pylons, three blocked arches between them
    c = []
    for role in ('gate1', 'gate2'):
        g = S['g'][role][1]
        P = ccw(S['poly'][role])
        c.append((np.array(center(P)), g))
        anchor(b, *center(P), g)
        b['flat'].prism(P, g - 5, g + 19.0, top=False, col=C(M))
        b['flat'].prism(scaled(P, 1.05), g + 18.2, g + 19.2, bottom=b.lod == 0, col=C(shade(M, 0.92)))
        if b.meta:
            u = axis_of(P)
            r = math.sqrt(abs(sum(a[0] * e[1] - e[0] * a[1] for a, e in zip(P, P[1:] + P[:1]))) / 2) / 2
            b.meta.obox((*center(P), g + 7), tuple(u), r, r, 12, b.name)
    (p, g), (q, _) = c
    m, u = (p + q) / 2, (q - p) / np.linalg.norm(q - p)
    v, L = np.array([u[1], -u[0]]), float(np.linalg.norm(q - p))
    anchor(b, *m, g)
    F = b['flat']
    F.obox((*m, g + 5), (*u, 0), (*v, 0), (0, 0, 1), L / 2, 2.2, 10, col=C(M))
    for s, w, h in ((-0.3, 2.4, 7.0), (0, 3.6, 10.0), (0.3, 2.4, 7.0)):
        for e in (1, -1):
            a = m + u * s * L * 0.62 + v * e * 2.27
            Q = [(*(a - u * w * e), g), (*(a + u * w * e), g), (*(a + u * w * e), g + h), (*(a - u * w * e), g + h)]
            F.quad_facing(*Q, outward=(*(v * e), 0), col=C('#8E8572'))


def grown(P, d):
    """Outline (counter-clockwise) moved outwards by d, corners mitred."""
    out = []
    for a, p, c in zip(P[-1:] + P[:-1], P, P[1:] + P[:1]):
        n = [np.array([t[1] - s[1], s[0] - t[0]]) / max(math.dist(s, t), 1e-6) for s, t in ((a, p), (p, c))]
        out.append(tuple(np.array(p) + (n[0] + n[1]) * d / max(1 + float(np.dot(*n)), 0.4)))
    return out


def area_wall(b, P, G, H, top=True, proud=0.0):
    """Thick wall given as an area: sides and top, every corner on its own ground. proud: the sides stand this much outside the outline."""
    F = b['flat']
    A = sum(a[0] * e[1] - e[0] * a[1] for a, e in zip(P, P[1:] + P[:1]))
    if A < 0:
        P, G = P[::-1], G[::-1]
    n = len(P)
    Q = grown([tuple(p) for p in P], proud) if proud else P
    for i in range(n):
        j = (i + 1) % n
        for z0, z1, col in bands(H, b.lod):
            aquad(F, [(*Q[i], z0, G[i]), (*Q[j], z0, G[j]), (*Q[j], z1, G[j]), (*Q[i], z1, G[i])], col)
    i0 = []
    for (x, y), g in zip(P, G) if top else ():
        F.anchor = (float(x), float(g), float(-y))
        i0.append(F.add_verts([(x, y, g + H)], C(STONE2)))
    for a, c, d in earcut([tuple(p) for p in P]) if top else ():
        F.face((i0[a], i0[c], i0[d]), [(0, 0)] * 3)
    if b.meta:
        for i in range(n):
            p, q = np.array(P[i]), np.array(P[(i + 1) % n])
            L = float(np.linalg.norm(q - p))
            if L > 4:
                m, u, g = (p + q) / 2, (q - p) / L, (G[i] + G[(i + 1) % n]) / 2
                m = m - np.array([u[1], -u[0]]) * 1.2
                b.meta.anchor = (float(m[0]), float(g), float(-m[1]))
                b.meta.obox((*m, g + H / 2 - 2), tuple(u), 1.2, L / 2, H / 2 + 2, b.name)


def surlar_ayvansaray(b, S):
    for r, H in (('a1', 13.0), ('a2', 14.0), ('a3', 13.0)):
        area_wall(b, S['poly'][r], S['gv'][r], H)


# ================================================================================================ bazaars
def gable(b, x, y, z, ang, L, W, h, col, wall=None, over=0.35):
    """Gabled roof centred on (x, y): L along the ridge."""
    a = math.radians(ang)
    u, v = np.array([math.cos(a), math.sin(a)]), np.array([-math.sin(a), math.cos(a)])
    c = np.array([x, y])
    F = b['flat']
    P = lambda s, t, k: (*(c + u * s * L / 2 + v * t * (W / 2 + (over if k == 0 else 0))), z + k * h)      # noqa: E731
    F.quad(P(-1, -1, 0), P(1, -1, 0), P(1, 0, 1), P(-1, 0, 1), col=C(col))
    F.quad(P(1, 1, 0), P(-1, 1, 0), P(-1, 0, 1), P(1, 0, 1), col=C(shade(col, 0.93)))
    F.tri(P(1, -1, 0), P(1, 1, 0), P(1, 0, 1), col=C(wall or PLASTER))
    F.tri(P(-1, 1, 0), P(-1, -1, 0), P(-1, 0, 1), col=C(wall or PLASTER))


def lead_dome(b, x, y, z, r, h, drum=0.8):
    n = {0: 12, 1: 6, 2: 4}[b.lod]
    F = b['flat']
    if b.lod < 2:
        F.cylinder((x, y, z), r * 1.05, drum, sides=n, col=C(PLASTER), cap_top=False)
    T = MB()
    dome(T, (x, y, z + drum), r, h, seg=n, rings_n={0: 4, 1: 2, 2: 2}[b.lod])
    T.col = [C(LEAD)] * len(T.v)
    T.anc = [F.anchor] * len(T.v)
    F.merge(T)


def bedesten(b, P, g, H, nu, nv):
    """Stone hall under a grid of lead domes."""
    P = ccw(P)
    c = np.array(center(P))
    u = axis_of(P)
    v = np.array([-u[1], u[0]])
    anchor(b, *c, g)
    F = b['flat']
    F.prism(P, g - 5, g + H, col=C('#A79A84'))
    S = np.array([(np.dot(np.array(p) - c, u), np.dot(np.array(p) - c, v)) for p in P])
    hu, hv = np.abs(S).max(0)
    for i in range(nu):
        for j in range(nv):
            x, y = c + u * hu * (2 * (i + 0.5) / nu - 1) * 0.94 + v * hv * (2 * (j + 0.5) / nv - 1) * 0.94
            lead_dome(b, x, y, g + H, min(hu / nu, hv / nv) * 0.86, min(hu / nu, hv / nv) * 0.62)
    if b.meta:
        b.meta.obox((*c, g + H / 2), tuple(u), hv, hu, H / 2 + 2, b.name)


def kapali_carsi(b, S):
    P, G, H = S['poly']['outer'], S['gv']['outer'], 6.2
    area_wall(b, P, G, H, top=False, proud=0.08)      # (rooms and flat roofs end in the outline: two colours in one plane)
    F = b['flat']
    F.col = [C(PLASTER)] * len(F.col)
    for g, Q in S['flats']:
        anchor(b, *center([tuple(p) for p in Q]), g)
        F.prism(ccw([tuple(p) for p in Q]), g - 3, g + H - 0.7, col=C(TILE2 if len(Q) % 2 else '#7F7A71'))
    for k, (x, y, g, L, W, a) in enumerate(S['cells']):
        if b.lod == 2 and k % 2:
            continue
        anchor(b, x, y, g)
        w2 = b.lod == 2
        t = math.radians(a)
        F.obox((x, y, g + H / 2 - 1.8), (math.cos(t), math.sin(t), 0), (-math.sin(t), math.cos(t), 0), (0, 0, 1), L / 2, W / 2, H / 2 + 1.2, faces='xXyY', col=C(TILE2))
        gable(b, x, y, g + H - 0.6, a, L, W * (1.0 if not w2 else 1.05), 3.0, TILE if k % 3 else shade(TILE, 0.9), wall=TILE2)
        if b.lod == 0:                                  # skylights in the slopes
            t = math.radians(a)
            u, v = np.array([math.cos(t), math.sin(t)]), np.array([-math.sin(t), math.cos(t)])
            for s in (-0.25, 0.25):
                for e in (1, -1):
                    c = np.array([x, y]) + u * s * L + v * e * W * 0.25
                    F.obox((*c, g + H + 0.95), (*u, 0), (*v, 0), (0, 0, 1), 0.7, 0.6, 0.35, faces='xXyYZ', col=C('#59636A'))
        if b.meta:
            t = math.radians(a)
            b.meta.obox((x, y, g + H / 2 + 0.6), (math.cos(t), math.sin(t)), W / 2, L / 2, H / 2 + 1.8, b.name)
    bedesten(b, S['poly']['ic'], S['g']['ic'][1], 10.5, 5, 3)
    bedesten(b, S['poly']['sandal'], S['g']['sandal'][1], 10.5, 5, 4)


def misir_carsisi(b, S):
    P, G = S['poly']['outer'], S['gv']['outer']
    area_wall(b, P, G, 7.0)
    F = b['flat']
    F.col = [C('#8C877C') if c == C(STONE2) else C(shade(STONE, 1.05)) if c == C(STONE) else c for c in F.col]
    g0 = float(np.median(G))
    for A, B in S['naves']:                             # raised nave with a gabled roof, lead domes on both sides
        A, B = np.array(A), np.array(B)
        L = float(np.linalg.norm(B - A))
        u = (B - A) / L
        v = np.array([-u[1], u[0]])
        c = (A + B) / 2
        anchor(b, *c, g0)
        F.obox((*c, g0 + 8.0), (*u, 0), (*v, 0), (0, 0, 1), L / 2, 5.0, 3.6, col=C(PLASTER))
        gable(b, *c, g0 + 11.6, math.degrees(math.atan2(u[1], u[0])), L, 10.4, 3.0, TILE)
        if b.lod < 2:
            n = int(L / 6.2)
            for i in range(n):
                for e in (1, -1):
                    q = A + u * L * (i + 0.5) / n + v * e * 9.6
                    lead_dome(b, *q, g0 + 6.9, 2.5, 1.7, 0.6)
                    if b.lod == 0:
                        w = A + u * L * (i + 0.5) / n + v * e * 5.06
                        F.quad_facing((*(w - u * 0.7), g0 + 9.4), (*(w + u * 0.7), g0 + 9.4), (*(w + u * 0.7), g0 + 10.9), (*(w - u * 0.7), g0 + 10.9), outward=(*(v * e), 0), col=C('#2D3338'))
        if b.meta:
            b.meta.obox((*c, g0 + 6), tuple(u), 13, L / 2, 8.0, b.name)
        q = B - u * 3 if A is not None else B           # gate block at the end of the wing
        F.obox((*q, g0 + 6), (*u, 0), (*v, 0), (0, 0, 1), 5.0, 9.0, 7.5, col=C(shade(STONE, 1.05)))
        gable(b, *q, g0 + 13.5, math.degrees(math.atan2(v[1], v[0])), 18, 10, 2.6, TILE)
        for e in (1, -1):
            lead_dome(b, *(q + v * e * 6.0), g0 + 13.5, 2.6, 2.0, 1.0)


FNS = {'yedikule': yedikule, 'surlar_ayvansaray': surlar_ayvansaray, 'kapali_carsi': kapali_carsi, 'misir_carsisi': misir_carsisi}
for _i, _k in enumerate(k for k in LAY if k.startswith('surlar') and k not in FNS):
    FNS[_k] = lambda b, S, seed=_i + 11: walls(b, S, seed)

if __name__ == '__main__':
    run(FNS, anchored=set(FNS), dists={k: (1100, 3200) for k in FNS})
