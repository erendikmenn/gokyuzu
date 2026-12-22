"""Mosques, churches, monuments and old public buildings of İstanbul, one model per quarter.

Run:  blender -b -P blender/landmarks_ist/quarters.py [-- beyoglu eyup_sultan ...]
Outlines and ground: layout_hundred.json (tools/geo/landmarks_ist_hundred.py). Every building stands on its own ground anchor.
No textures: flat vertex colours, lit windows as geometry, one or two draw calls per site.
Figures (tr / en.wikipedia; everything else is an estimate from the outline and the usual proportions):
  Barbaros Hayrettin Paşa Camii: dome 44 m high, minarets 2 x 79 m and 2 x 92 m, two half domes    Eyüp Sultan: 2 minarets
  Rüstem Paşa: octagonal support, 1 minaret    Küçük Ayasofya: 16-part umbrella dome, 1 minaret     Şemsi Paşa: dome 8.2 m, 1 minaret
  Kariye: dome 7.7 m, 6 domes, 1 minaret       Theodosius obelisk 25.6 m with its base, Örme Dikilitaş 32 m, Çemberlitaş 34.8 m
  Aya Triada: large dome, 2 bell towers        Tekfur Sarayı: 3 storeys of red brick and white marble
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hundred import C, axis_of, block, ccw, center, dome, inset, np, run, scaled, shade, slab_at, solid, white_minaret, windows  # noqa: E402
from istkit import half_dome  # noqa: E402
from lmkit import MB  # noqa: E402
from old_city import anchor, gable, lead_dome  # noqa: E402

LEAD, LIME, BRICK, CREAM, WHITE, TILE, SLATE, GOLD = '#7C858B', '#CFC8B8', '#A3614A', '#DCCFB2', '#E8E5DC', '#94604E', '#565E64', '#C9A447'
QIBLA = math.radians(90 - 151.6)        # direction of prayer in the model frame (azimuth 151.6 degrees: great circle from 41.0082 N 28.9784 E to the Kaaba, 21.4225 N 39.8262 E)


def rot(a):
    return np.array([math.cos(a), math.sin(a)])


def toward(P, a):
    """Axis of the outline (along or across its long side) nearest to the angle a."""
    u = axis_of(P)
    V = [u, -u, np.array([-u[1], u[0]]), np.array([u[1], -u[0]])]
    return max(V, key=lambda v: float(np.dot(v, rot(a))))


def paint(b, key, T, col):
    m = b[key]
    T.col = [C(col)] * len(T.v)
    T.anc = [m.anchor] * len(T.v)
    m.merge(T)


def big_dome(b, c, z, r, h, col=LEAD, ribs=0):
    n = {0: 32, 1: 16, 2: 8}[b.lod]
    T = MB()
    dome(T, (*c, z), r, h, seg=n, rings_n={0: 7, 1: 4, 2: 3}[b.lod])
    paint(b, 'flat', T, col)
    if b.lod == 0:
        b['flat'].beam((*c, z + h - 0.2), (*c, z + h + r * 0.28), 0.22, 0.22, up=(0, 1, 0), col=C(GOLD))
        for i in range(ribs):
            t = 2 * math.pi * i / ribs
            P = [(c[0] + r * 1.01 * math.cos(t) * math.cos(a), c[1] + r * 1.01 * math.sin(t) * math.cos(a), z + h * 1.01 * math.sin(a)) for a in np.linspace(0.02, 1.35, 6)]
            for p, q in zip(P, P[1:]):
                b['flat'].beam(p, q, 0.5, 0.4, col=C(shade(col, 0.82)), caps=False)


def drum(b, c, z, r, h, col, lit=0.7):
    n = {0: 24, 1: 12, 2: 8}[b.lod]
    b['flood'].cylinder((*c, z), r, h, sides=n, col=C(col), cap_top=False)
    if b.lod == 0:
        for i in range(n):
            t = 2 * math.pi * (i + 0.5) / n
            o, e = rot(t), rot(t + math.pi / 2)
            p = np.array(c) + o * (r * math.cos(math.pi / n) + 0.05)
            w = r * math.pi / n * 0.42
            b['win'].quad((*(p - e * w), z + h * 0.22), (*(p + e * w), z + h * 0.22), (*(p + e * w), z + h * 0.82), (*(p - e * w), z + h * 0.82), col=C('#3C464C'))


def camii(b, c, q, g, a, d, H1, top, col=LIME, halves=(), octagon=False, turrets=True, porch=5, court=0.0, minarets=(), cap=LEAD, ribs=0, hd=3.0, lead=LEAD, mr=1.6, depth=None):
    """Classical mosque: square hall of side a (depth along q), dome of diameter d with its top at `top`, half domes towards
    `halves` (0 = qibla, 1 = left, 2 = back, 3 = right), a domed porch and court at the back. Heights over the ground g."""
    c = np.array(c, float)
    r = np.array([q[1], -q[0]])
    L, F = b['flood'], b['flat']
    dp = depth or a
    P = [tuple(c + r * s * a / 2 + q * t * dp / 2) for s, t in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    block(b, P, g - 5, g + H1, col, roof=lead, parapet=0, flood=True)
    windows(b, P, g + 0.8, g + H1 - 0.8, 2 if H1 < 16 else 3, w=1.5, gap=2.0, h=0.52, lit=0.75, seed=int(a * 10), edge=2.0)
    if b.lod < 2:
        for p, e in zip(ccw(P), ccw(P)[1:] + ccw(P)[:1]):
            L.beam((*p, g + H1), (*e, g + H1), 1.0, 0.7, col=C(shade(col, 0.9)))
    rd = d / 2
    zb = g + H1 + 2.4                                   # octagonal base between hall and drum
    k = 8 if octagon or b.lod else 12
    O = [tuple(c + (rot(2 * math.pi * (i + 0.5) / k)[0] * r + rot(2 * math.pi * (i + 0.5) / k)[1] * q) * rd * 1.16) for i in range(k)]
    L.prism(ccw(O), g + H1 - 0.5, zb, col=C(col))
    drum(b, c, zb, rd * 1.03, hd, col)
    big_dome(b, c, zb + hd, rd, g + top - zb - hd, lead, ribs)
    dirs = [q, -r, -q, r]
    for i in halves:
        v = dirs[i]
        rh = min(rd * 0.92, a / 2 * 0.78)
        T = MB()
        half_dome(T, (*(c + v * rd * 0.98), g + H1 + 0.3), rh, rh * 0.62, math.atan2(v[1], v[0]), seg={0: 12, 1: 7, 2: 4}[b.lod], rings_n={0: 5, 1: 3, 2: 2}[b.lod], cap=False)
        paint(b, 'flat', T, lead)
    if turrets and b.lod < 2:
        e = (a - d) / 4 + d / 2 * 0.98
        for s in (-1, 1):
            for t in (-1, 1):
                p = c + r * s * min(e, a / 2 - 2) + q * t * min(e, dp / 2 - 2)
                lead_dome(b, *p, g + H1, max(1.6, (a - d) * 0.17), max(1.2, (a - d) * 0.12), 1.2)
    z1 = g + H1 * 0.46
    if porch:
        w = a / porch
        m = c - q * (dp / 2 + w / 2)
        F.obox((*m, z1 + 0.4), (*r, 0), (*q, 0), (0, 0, 1), a / 2, w / 2, 0.8, faces='xXyYZz', col=C(shade(col, 0.95)))
        for i in range(porch):
            p = m + r * (i + 0.5 - porch / 2) * w
            if b.lod < 2:
                lead_dome(b, *p, z1 + 1.1, w * 0.42, w * 0.27, 0.3)
        for i in range(porch + 1):
            p = m - q * w * 0.45 + r * (i - porch / 2) * w * 0.98
            if b.lod < 2:
                L.cylinder((*p, g - 2), 0.42, z1 - g + 2, sides=6, col=C('#D9D5CC'), cap_top=False)
        if b.meta:
            b.meta.obox((*m, (g + z1) / 2 + 1), tuple(q), a / 2, w / 2, (z1 - g) / 2 + 1.5, b.name)
        if court:
            n = max(3, round(court / w))
            for s in (-1, 1):
                p = c - q * (dp / 2 + w + court / 2) + r * s * (a / 2 - w / 2)
                L.obox((*p, (g - 4 + z1) / 2), (*r, 0), (*q, 0), (0, 0, 1), w / 2, court / 2, (z1 - g + 4) / 2, col=C(col))
                for i in range(n if b.lod < 2 else 0):
                    lead_dome(b, *(p + q * (i + 0.5 - n / 2) * court / n), z1, w * 0.4, w * 0.26, 0.4)
                if b.meta:
                    b.meta.obox((*p, (g + z1) / 2), tuple(q), w / 2, court / 2, (z1 - g) / 2 + 1, b.name)
            p = c - q * (dp / 2 + w * 1.5 + court)
            L.obox((*p, (g - 4 + z1) / 2 + 0.5), (*r, 0), (*q, 0), (0, 0, 1), a / 2, w / 2, (z1 - g + 5) / 2, col=C(col))
            for i in range(porch if b.lod < 2 else 0):
                lead_dome(b, *(p + r * (i + 0.5 - porch / 2) * w), z1 + 1, w * 0.4, w * 0.26, 0.4)
            if b.meta:
                b.meta.obox((*p, (g + z1) / 2), tuple(q), a / 2, w / 2, (z1 - g) / 2 + 1.5, b.name)
    for s, t, H, nb in minarets:                        # place in halves of the hall: s to the right, t towards the qibla
        p = c + r * s * a / 2 + q * t * dp / 2
        white_minaret(b, *p, g, H, col, cap, r=mr, balconies=[(0.62,), (0.5, 0.66), (0.42, 0.55, 0.68)][nb - 1])


def hip(b, P, z, d, h, col):
    """Sloping roof: from the outline to the outline moved in by d, h higher."""
    P = ccw(P)
    E, Q = inset(P, -0.6), inset(P, d)
    F = b['flat']
    for i in range(len(P)):
        j = (i + 1) % len(P)
        F.quad((*E[i], z), (*E[j], z), (*Q[j], z + h), (*Q[i], z + h), col=C(col if i % 2 else shade(col, 0.94)))
    F.polygon([(*p, z + h) for p in Q], col=C(shade(col, 0.88)))


def historic(b, P, g, H, floors, col, roof='hip', rcol=TILE, d=4.0, h=2.6, w=1.4, gap=1.7, lit=0.35, seed=1, trim=None, low=None):
    """Old public building: plinth, storeys of tall windows, string courses, cornice, sloping or flat roof; floodlit."""
    P = ccw(P)
    anchor(b, *center(P), g)
    block(b, P, g - 6, g + H, col, parapet=0 if roof == 'hip' else 0.9, flood=True)
    windows(b, P, g + 0.8, g + H - 0.6, floors, w=w, gap=gap, h=0.6, lit=lit, seed=seed, glass='#3A444B')
    t = trim or shade(col, 1.12)
    if b.lod == 0:
        for k in range(floors + 1):
            z = g + 0.6 + (H - 0.8) * k / floors
            for p, q in zip(P, P[1:] + P[:1]):
                b['flood'].beam((*p, z), (*q, z), 0.5 if k < floors else 1.2, 0.35 if k < floors else 0.7, col=C(t), caps=False)
    if roof == 'hip':
        hip(b, P, g + H + 0.3, d, h, rcol)
    elif low and b.lod < 2:                             # low sheet roof behind the parapet
        hip(b, inset(P, 1.9), g + H - 0.9, 5.0, 1.7, low)


def turret(b, p, g, H, r, col, cap, hc, n=8):
    """Slim tower with a pointed or domed cap."""
    b['flood'].cylinder((*p, g - 4), r, H + 4, sides=n if b.lod < 2 else 4, col=C(col), cap_top=True, smooth=False)
    b['flat'].cylinder((*p, g + H), r * 1.12, hc, sides=n if b.lod < 2 else 4, r_top=0.05, col=C(cap), cap_top=False, smooth=False)
    if b.meta:
        b.meta.capsule((*p, g), (*p, g + H), r, b.name, solid=True)


def square_tower(b, c, u, w, g, H, col, bands=3):
    v = np.array([-u[1], u[0]])
    L = b['flood']
    L.obox((*c, g + H / 2 - 2.5), (*u, 0), (*v, 0), (0, 0, 1), w / 2, w / 2, H / 2 + 2.5, col=C(col))
    P = slab_at(c, u, w, w)
    if b.lod < 2:
        windows(b, P, g + H * 0.25, g + H - 0.5, bands, w=w * 0.34, gap=w * 0.3, h=0.6, lit=0.6, seed=3, edge=w * 0.18)
        for k in range(1, bands + 1):
            z = g + H * (0.25 + 0.75 * k / bands)
            L.obox((*c, z), (*u, 0), (*v, 0), (0, 0, 1), w / 2 + 0.35, w / 2 + 0.35, 0.3, col=C(shade(col, 1.1)))
    if b.meta:
        b.meta.obox((*c, g + H / 2), tuple(u), w / 2, w / 2, H / 2, b.name)


# ================================================================================================ sites
def beyoglu(b, S):
    P, G = S['poly'], S['g']
    # Pera Palas: cream blocks, 6 floors
    historic(b, P['pera'], G['pera'][1], 24.0, 6, '#D8CCB4', roof='flat', w=1.5, gap=2.0, lit=0.55, seed=51, low='#7E8286')
    # Sent Antuan: red brick, neo-Gothic: nave with a steep roof, gabled front with a rose window
    g = G['antuan'][1]
    Q = P['antuan']
    historic(b, Q, g, 14.0, 2, '#A0563F', rcol='#6E4A3C', d=3.2, h=3.0, w=1.2, gap=2.6, seed=52, trim='#D9CDB8')
    c, u = np.array(center(Q)), toward(Q, math.radians(163))
    F, L = b['flat'], b['flood']
    L.obox((*c, g + 8), (*u, 0), (-u[1], u[0], 0), (0, 0, 1), 22, 6.5, 12, col=C('#A0563F'))
    gable(b, *c, g + 20, math.degrees(math.atan2(u[1], u[0])), 44, 13, 7.0, '#6E4A3C', wall='#A0563F')
    if b.meta:
        b.meta.obox((*c, g + 13), tuple(u), 6.5, 22, 13, b.name)
    v = np.array([-u[1], u[0]])
    for e in (1, -1):
        f = c + u * e * 22.4
        if b.lod < 2:
            T = [f + v * 2.6 * math.cos(t) for t in np.linspace(0, 2 * math.pi, 13)[:-1]]
            pts = [(*p, g + 18.5 + 2.6 * math.sin(t)) for p, t in zip(T, np.linspace(0, 2 * math.pi, 13)[:-1])]
            for i in range(1, 11):
                b['win'].tri_facing(pts[0], pts[i], pts[i + 1], outward=(*(u * e), 0), col=C('#50606A'))
        for s in (1, -1):
            turret(b, f - u * e * 1.5 + v * s * 7.2, g, 23.0, 1.5, '#A0563F', '#5F676B', 6.0)
    # Aya Triada: large dome, two bell towers on the entrance front
    g = G['triada'][1]
    Q = P['triada']
    historic(b, Q, g, 14.0, 2, '#C9C2B3', rcol=LEAD, d=3.0, h=1.2, w=1.6, gap=2.6, seed=53)
    c = np.array(center(Q))
    u = toward(Q, math.radians(172))                    # the front looks to the west (İstiklal side)
    v = np.array([-u[1], u[0]])
    drum(b, c, g + 14.5, 6.6, 5.5, '#C9C2B3')
    big_dome(b, c, g + 20.0, 6.6, 6.4, '#8C9398', ribs=12)
    for s in (1, -1):
        t = c + u * 14.5 + v * s * 9.0
        square_tower(b, t, u, 5.4, g, 27.0, '#C9C2B3')
        lead_dome(b, *t, g + 27.0, 2.7, 3.0, 0.6)


def sirkeci(b, S):
    P, G = S['poly'], S['g']
    g = G['postane'][1]
    historic(b, P['postane'], g, 21.0, 4, '#C8BCA4', roof='flat', w=1.9, gap=1.7, lit=0.35, seed=61, low='#7E8286')
    # Büyük Postane: two domed corner towers on the entrance front (north-east side)
    Q = P['postane']
    c, u = np.array(center(Q)), axis_of(Q)
    v = np.array([-u[1], u[0]])
    v = v if v[1] > 0 else -v
    S2 = np.array([(np.dot(np.array(p) - c, u), np.dot(np.array(p) - c, v)) for p in Q])
    hu, hv = np.abs(S2[:, 0]).max(), S2[:, 1].max()
    for s in (1, -1):
        t = c + u * s * (hu * 0.62) + v * (hv - 5.5)
        square_tower(b, t, u, 7.5, g, 26.0, '#CFC4AD')
        lead_dome(b, *t, g + 26.0, 3.8, 3.6, 0.8)
    # Arkeoloji Müzesi: long neoclassical block with two columned porches
    g = G['muze'][1]
    Q = P['muze']
    historic(b, Q, g, 15.0, 2, '#D5CBB8', roof='flat', w=1.8, gap=2.0, lit=0.2, seed=62, low=TILE)
    # Rüstem Paşa on its terrace over the shops
    g, Q = G['rustem'][1], P['rustem']
    anchor(b, *center(Q), g)
    block(b, inset(Q, 0.5), g - 5, g + 6.0, '#B5A88E', roof='#8E8878')
    windows(b, Q, g + 0.5, g + 5.5, 1, w=2.6, gap=1.2, h=0.7, lit=0.5, seed=63)
    q = toward(Q, QIBLA)
    camii(b, np.array(center(Q)) + q * 4, q, g + 6.0, 23.0, 15.2, 11.0, 21.5, octagon=True, halves=(), porch=5, minarets=((1.02, -1.0, 40.0, 1),))


def hipodrom(b, S):
    P, G = S['poly'], S['g']
    F, L = b['flat'], b['flood']

    def shaft(c, g, u, w0, w1, z0, z1, col, mb=L):
        v = np.array([-u[1], u[0]])
        A = [np.array(c) + (u * s + v * t) * w0 / 2 for s, t in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        B = [np.array(c) + (u * s + v * t) * w1 / 2 for s, t in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        for i in range(4):
            j = (i + 1) % 4
            mb.quad((*A[i], g + z0), (*A[j], g + z0), (*B[j], g + z1), (*B[i], g + z1), col=C(col))
        mb.polygon([(*p, g + z1) for p in B], col=C(col))
    for role, top, col in (('dikili', 25.6, '#B9887A'), ('orme', 32.0, '#A79C88')):
        c, g = center(P[role]), G[role][1]
        u = axis_of(P[role])
        anchor(b, *c, g)
        shaft(c, g, u, 7.0, 6.4, -3, 1.0, '#A9A396')
        base = 25.6 - 19.6 if role == 'dikili' else 3.0
        shaft(c, g, u, 3.6 if role == 'dikili' else 5.0, 3.4 if role == 'dikili' else 4.6, 1.0, base, '#C9C2B4')
        shaft(c, g, u, 2.4 if role == 'dikili' else 3.2, 1.7, base, top - 1.6, col)
        shaft(c, g, u, 1.7, 0.1, top - 1.6, top, col)
        if b.meta:
            b.meta.capsule((*c, g), (*c, g + top - 1), 1.8, 'Dikilitaş', solid=True)
    # Yılanlı Sütun between them
    p = (np.array(center(P['dikili'])) + center(P['orme'])) / 2
    anchor(b, *p, G['dikili'][1])
    F.cylinder((*p, G['dikili'][1] - 1), 0.45, 6.3, sides=8, r_top=0.35, col=C('#3F5A50'))
    # Çemberlitaş: porphyry drums with iron rings on a stone base
    c, g = center(P['cember']), G['cember'][1]
    anchor(b, *c, g)
    u = axis_of(P['cember'])
    shaft(c, g, u, 8.4, 7.0, -3, 5.0, '#A79C88')
    shaft(c, g, u, 5.6, 4.2, 5.0, 9.0, '#A79C88')
    n = {0: 14, 1: 8, 2: 5}[b.lod]
    for k in range(7):
        z = 9.0 + 3.3 * k
        L.cylinder((*c, g + z), 1.5, 3.3, sides=n, col=C('#6E4742' if k < 6 else '#A79C88'), cap_top=k == 6)
        if b.lod < 2:
            L.cylinder((*c, g + z + 2.9), 1.68, 0.4, sides=n, col=C('#3A3733'))
    shaft(c, g, u, 3.6, 3.9, 32.1, 34.8, '#B5AB98')
    if b.meta:
        b.meta.capsule((*c, g + 2), (*c, g + 33), 2.2, 'Çemberlitaş', solid=True)
    # Küçük Ayasofya: brick, wide octagonal hall under a ribbed dome
    Q, g = P['kucuk'], G['kucuk'][1]
    anchor(b, *center(Q), g)
    q = toward(Q, math.radians(-14))
    r = np.array([q[1], -q[0]])
    c = np.array(center(Q)) + q * 4
    camii(b, c, q, g, 28.0, 17.0, 11.5, 21.0, col='#A48D7A', octagon=True, turrets=False, porch=5, ribs=16, hd=3.6, minarets=((1.05, -1.0, 34.0, 1),), mr=1.3)


def beyazit_kapisi(b, S):
    # Seraskerlik kapısı: Moorish gate with a tall horseshoe arch between two pavilions
    P, G = S['poly'], S['g']
    c = []
    for role in ('sol', 'sag'):
        Q, g = P[role], G[role][1]
        historic(b, Q, g, 10.0, 2, '#D2C6AE', roof='flat', w=1.3, gap=1.9, lit=0.4, seed=71)
        c.append(np.array(center(Q)))
    m, u = (c[0] + c[1]) / 2, (c[1] - c[0]) / np.linalg.norm(c[1] - c[0])
    v, g = np.array([-u[1], u[0]]), (G['sol'][1] + G['sag'][1]) / 2
    anchor(b, *m, g)
    L = b['flood']
    for s, w, H in ((-1, 5.0, 17.0), (1, 5.0, 17.0)):
        t = m + u * s * 7.2
        L.obox((*t, g + H / 2 - 2), (*u, 0), (*v, 0), (0, 0, 1), w / 2, 3.0, H / 2 + 2, col=C('#D9CDB6'))
        if b.lod < 2:
            windows(b, slab_at(t, u, w, 6.0), g + 1, g + H - 1, 2, w=1.6, gap=1.0, h=0.7, lit=0.5, seed=72, edge=1.0)
        for e in (1, -1):
            turret(b, t + u * s * 1.9 + v * e * 2.4, g + H, 2.6, 0.5, '#D9CDB6', LEAD, 1.4, 6)
        if b.meta:
            b.meta.obox((*t, g + H / 2), tuple(u), 3.0, w / 2, H / 2, b.name)
    n = {0: 14, 1: 8, 2: 4}[b.lod]                      # arch: ring of stones and the wall over it
    A = [(5.0 * math.cos(t), 7.6 + 4.6 * math.sin(t)) for t in np.linspace(0, math.pi, n + 1)]
    for (x0, z0), (x1, z1) in zip(A, A[1:]):
        for e in (1, -1):
            p, q = m + u * x0 + v * e * 2.2, m + u * x1 + v * e * 2.2
            L.quad_facing((*p, g + z0), (*q, g + z1), (*q, g + 17.0), (*p, g + 17.0), outward=(*(v * e), 0), col=C('#D9CDB6'))
        p, q = m + u * x0, m + u * x1
        L.quad_facing((*(p - v * 2.2), g + z0), (*(q - v * 2.2), g + z1), (*(q + v * 2.2), g + z1), (*(p + v * 2.2), g + z0), outward=(0, 0, -1), col=C('#B7A88D'))
    L.obox((*m, g + 17.4), (*u, 0), (*v, 0), (0, 0, 1), 9.8, 3.3, 0.5, col=C('#E2D8C4'))
    if b.meta:
        b.meta.obox((*m, g + 15.2), tuple(u), 2.4, 5.0, 2.6, b.name)


def kariye(b, S):
    P, G = S['poly'], S['g']
    # Kariye: striped brick and stone, domes of several sizes, minaret on the south-west corner
    Q, g = P['kariye'], G['kariye'][1]
    historic(b, Q, g, 8.5, 1, '#A8917E', roof='flat', w=1.2, gap=2.6, lit=0.4, seed=81)
    c = np.array(center(Q))
    q = toward(Q, math.radians(-13))
    r = np.array([q[1], -q[0]])
    block(b, slab_at(c + q * 3, q, 13, 12), g + 7, g + 12.5, '#A8917E', parapet=0, flood=True)
    drum(b, c + q * 3, g + 12.5, 4.1, 3.4, '#A8917E')
    big_dome(b, c + q * 3, g + 15.9, 3.95, 3.2, ribs=16)
    for s, t, w in ((-11, 0, 2.3), (-11, -8, 2.0), (-11, 8, 1.9), (2, 12, 2.6), (10, 11, 1.8)):
        lead_dome(b, *(c + q * s + r * t), g + 8.4, w, w * 0.75, 1.8)
    white_minaret(b, *(c - q * 15 + r * 13), g, 30.0, LIME, LEAD, r=1.2, balconies=(0.62,))
    # Tekfur Sarayı: three storeys of brick and marble, wooden roof
    Q, g = P['tekfur'], G['tekfur'][1]
    anchor(b, *center(Q), g)
    u = axis_of(Q)
    v = np.array([-u[1], u[0]])
    S2 = np.array([(np.dot(p, u), np.dot(p, v)) for p in Q])
    t = u * (S2[:, 0].min() + 12) + v * (S2[:, 1].min() + S2[:, 1].max()) / 2
    T = slab_at(t, u, 20, 13)
    block(b, T, g - 5, g + 16.5, '#AD6B52', parapet=0, flood=True)
    windows(b, T, g + 0.5, g + 16.0, 3, w=1.7, gap=1.3, h=0.62, lit=0.3, seed=82)
    if b.lod < 2:
        for k in range(7):                              # marble courses between the bricks
            for p, e in zip(ccw(T), ccw(T)[1:] + ccw(T)[:1]):
                b['flood'].beam((*p, g + 0.6 + 2.6 * k), (*e, g + 0.6 + 2.6 * k), 0.24, 0.5, col=C('#DAD4C6'), caps=False)
    hip(b, T, g + 16.6, 5.5, 3.2, TILE)
    block(b, inset(Q, 0.3), g - 5, g + 6.5, '#A79C88', parapet=0)
    # Hırka-i Şerif: octagonal hall, two slim minarets
    Q, g = P['hirka'], G['hirka'][1]
    historic(b, Q, g, 9.0, 2, '#DDD6C8', roof='flat', seed=83)
    q = toward(Q, QIBLA)
    c = np.array(center(Q))
    camii(b, c, q, g, 17.0, 12.0, 13.0, 22.0, col='#DDD6C8', octagon=True, porch=0, turrets=False, minarets=((0.95, -1.5, 36.0, 1), (-0.95, -1.5, 36.0, 1)), mr=1.0)


def demir_kilise(b, S):
    P, G = S['poly'], S['g']
    # Sveti Stefan: white and gold cast-iron church, three aisles, bell tower over the entrance
    Q, g = P['stefan'], G['stefan'][1]
    W = '#EAE8E1'
    historic(b, Q, g, 11.0, 2, W, rcol='#8D979B', d=2.6, h=1.6, w=1.3, gap=1.7, lit=0.5, seed=91, trim='#D9C48E')
    c = np.array(center(Q))
    u = toward(Q, math.radians(44))                     # entrance towards the park; the apse looks to the Golden Horn
    anchor(b, *c, g)
    b['flood'].obox((*c, g + 9), (*u, 0), (-u[1], u[0], 0), (0, 0, 1), 12.5, 3.8, 6.5, col=C(W))
    gable(b, *c, g + 15.5, math.degrees(math.atan2(u[1], u[0])), 25, 7.6, 3.2, '#8D979B', wall=W)
    t = c + u * 9.5
    square_tower(b, t, u, 5.2, g, 28.0, W, 4)
    b['flat'].cylinder((*t, g + 28.0), 2.9, 3.4, sides=8, r_top=1.5, col=C('#8D979B'))
    b['flat'].cylinder((*t, g + 31.4), 1.3, 4.6, sides=8, r_top=0.05, col=C(GOLD))
    lead_dome(b, *(c - u * 5), g + 17.5, 2.2, 2.4, 2.0)
    # Patrikhane: plain basilica with a tiled roof
    Q, g = P['patrik'], G['patrik'][1]
    historic(b, Q, g, 10.0, 2, '#CFC5B0', rcol=TILE, d=8.0, h=4.6, seed=92)


def eyup_sultan(b, S):
    Q, g = S['poly']['outer'], S['g']['outer'][1]
    anchor(b, *center(Q), g)
    q = toward(Q, QIBLA)
    c = np.array(center(Q)) + q * 11
    camii(b, c, q, g, 32.0, 17.5, 13.0, 25.0, col='#D6D0C2', halves=(0, 1, 2, 3), octagon=True, porch=6, court=16.0, minarets=((1.03, -1.0, 52.0, 2), (-1.03, -1.0, 52.0, 2)))


def barbaros_camii(b, S):
    Q, g = S['poly']['outer'], S['g']['outer'][1]
    anchor(b, *center(Q), g)
    block(b, inset(Q, 0.5), g - 8, g + 4.0, '#C9C4B8', roof='#B5B1A6', parapet=0)
    q = toward(Q, QIBLA)
    c = np.array(center(Q)) + q * 14
    camii(b, c, q, g + 4.0, 48.0, 29.0, 20.0, 40.0, col=WHITE, halves=(0, 2), porch=7, court=30.0, hd=4.0, mr=2.0,
          minarets=((1.06, -1.0, 88.0, 3), (-1.06, -1.0, 88.0, 3), (1.0, -2.55, 75.0, 2), (-1.0, -2.55, 75.0, 2)))


def mimar_sinan_camii(b, S):
    Q, g = S['poly']['outer'], S['g']['outer'][1]
    anchor(b, *center(Q), g)
    block(b, inset(Q, 0.5), g - 8, g + 2.0, '#C4BFB2', roof='#B5B1A6', parapet=0)
    q = toward(Q, QIBLA)
    c = np.array(center(Q)) + q * 17
    camii(b, c, q, g + 2.0, 42.0, 27.0, 18.0, 38.0, col='#DAD5C9', halves=(0, 1, 2, 3), porch=7, court=24.0, hd=3.6, mr=1.9,
          minarets=((1.05, -1.0, 70.0, 3), (-1.05, -1.0, 70.0, 3), (1.05, 1.0, 70.0, 3), (-1.05, 1.0, 70.0, 3)))


def semsi_pasa(b, S):
    Q, g = S['poly']['outer'], S['g']['outer'][1]
    anchor(b, *center(Q), g)
    q = toward(Q, QIBLA)
    camii(b, center(Q), q, g, 11.0, 8.2, 7.5, 13.5, col='#CBC4B4', octagon=True, turrets=False, porch=3, hd=1.6, minarets=((1.1, -0.9, 24.0, 1),), mr=0.95)


def misir_konsoloslugu(b, S):
    # Valide Paşa yalısı in Bebek: white art nouveau palace with slate mansard roofs and corner turrets
    Q, g = S['poly']['outer'], S['g']['outer'][1]
    historic(b, Q, g, 15.0, 3, '#ECE8DE', rcol=SLATE, d=3.4, h=5.0, w=1.6, gap=1.6, lit=0.5, seed=101)
    c, u = np.array(center(Q)), axis_of(Q)
    v = np.array([-u[1], u[0]])
    for s in (1, -1):
        for e in (1, -1):
            p = c + u * s * 25 + v * e * 10
            turret(b, p, g, 19.0, 3.0, '#ECE8DE', SLATE, 7.5)


def huber(b, S):
    # Huber Köşkü: wooden mansion with a shingled roof and an onion-capped turret, in the woods over the shore
    Q, g = S['poly']['outer'], S['g']['outer'][1]
    historic(b, Q, g, 12.5, 3, '#E9E2D2', rcol=SLATE, d=5.0, h=5.5, w=1.3, gap=1.5, lit=0.5, seed=102)
    c, u = np.array(center(Q)), axis_of(Q)
    turret(b, c + u * 17 + np.array([-u[1], u[0]]) * 5, g, 17.0, 2.6, '#E9E2D2', SLATE, 8.0)


def buyukada(b, S):
    P, G = S['poly'], S['g']
    # Rum Yetimhanesi: Europe's largest wooden building, dark weathered timber, up to five floors
    historic(b, P['yetimhane'], G['yetimhane'][1], 20.0, 5, '#6B5848', rcol='#7A5A49', d=5.5, h=3.6, w=1.2, gap=1.8, lit=0.0, seed=111, trim='#5A4A3D')
    # Splendid Palas: white wood, red shutters, two silver domes on the street front
    Q, g = P['splendid'], G['splendid'][1]
    historic(b, Q, g, 15.0, 4, '#EDEAE2', roof='flat', w=1.3, gap=1.5, lit=0.5, seed=112, trim='#A8453A', low='#8A8780')
    c, u = np.array(center(Q)), axis_of(Q)
    v = np.array([-u[1], u[0]])
    v = v if v[1] > 0 else -v
    for s in (1, -1):
        lead_dome(b, *(c + u * s * 17 + v * 10), g + 15.0, 3.6, 4.4, 2.0)


def heybeliada(b, S):
    # Ruhban Okulu on Ümit Tepesi: pale stone, three floors, tiled roof, stairs and a pediment on the front
    Q, g = S['poly']['ruhban'], S['g']['ruhban'][1]
    historic(b, Q, g, 16.0, 3, '#D9CBB0', rcol=TILE, d=5.0, h=3.0, w=1.6, gap=1.8, lit=0.25, seed=121)


def haldun_taner(b, S):
    # former market hall by the pier: ochre, one and a half floors, tiled roofs
    Q, g = S['poly']['outer'], S['g']['outer'][1]
    historic(b, Q, g, 11.0, 2, '#CBB083', rcol=TILE, d=5.0, h=3.4, w=2.0, gap=1.6, lit=0.6, seed=131, trim='#EFE6D2')


FNS = {f.__name__: f for f in (beyoglu, sirkeci, hipodrom, beyazit_kapisi, kariye, demir_kilise, eyup_sultan, barbaros_camii, mimar_sinan_camii, semsi_pasa,
                               misir_konsoloslugu, huber, buyukada, heybeliada, haldun_taner)}

if __name__ == '__main__':
    run(FNS, anchored=set(FNS), dists={'barbaros_camii': (1200, 3400), 'mimar_sinan_camii': (1200, 3400)})
