"""İstanbul A-group unique silhouettes (non-kit landmarks), parametric from OSM footprints + published figures.

Run:  blender -b -P blender/landmarks_ist/silhouettes_a.py [-- <id> ...]
Ids (group "a", loaded by the game only with ?lm=a, see tools/geo/landmarks_ist_index.py / src/world-sf/landmarks.js):
  1 Boğaz palaces / fortress:  beylerbeyi_sarayi ciragan_sarayi kuleli anadolu_hisari kucuksu_kasri
  2 Üsküdar / Galata:          selimiye_kislasi galataport fener_rum_lisesi
  3 Tarihi Yarımada:           aya_irini valens sirkeci_gari ahirkapi_feneri beyazit_kulesi
Outputs: assets/ist/landmarks/<id>{,_lod1,_lod2}.glb + <id>.json ("group": "a").  Frames / footprints / ground:
blender/landmarks_ist/layout_sil_a.json (tools/geo/landmarks_ist_sil_a.py: OSM from the Geofabrik extract, ground from
the game's own terrain height tiles).

Figures (sources also in CONTRACTS-IST.md §6.L; "tahmin" = estimated from the footprint / storeys / photos):
- Beylerbeyi Sarayı (1863–65, Sarkis Balyan): rectangular masonry block on a high basement + 2 storeys, the roof hidden
  by a balustrade running round every facade, three projecting bays on the sea and side facades, two sea pavilions
  (Harem / Selamlık sahil köşkü) with flared tent roofs (TR Wikipedia after Batur 1994, Milli Saraylar). Heights:
  basement 4.5 + 2 × 6.5 m → cornice ≈ 18 m, parapet 1.4 m, low lead hip behind it (tahmin).
- Çırağan Sarayı (1863–71, Balyan; burnt 1910, restored 1987–92): coloured-marble outer walls, wooden roof, garden
  wall to the street, marble bridge (Çırağan Sarayı Geçidi) over Çırağan Caddesi to Yıldız (EN/TR Wikipedia).
  Basement + 2 storeys ≈ 19 m to the parapet (tahmin).
- Kuleli Askerî Lisesi (1871, Garabed Amira Balyan; "towers on both sides" give the name; masonry walls, 2 storeys
  on a high ground floor): TR/EN Wikipedia; flag 43 m (TR Wikipedia, 2006). Block ≈ 17 m, the two end towers
  ≈ 38 m to the spire tip (tahmin).
- Anadolu Hisarı (1395, Bayezid I; reinforced by Mehmed II): 7 000 m², main castle walls 65 m (E–W) × 80 m (N–S),
  2.5 m thick, inner walls 3 m thick, rectangular 4-storey keep 25 m (TR / EN Wikipedia). Walls 9 m (tahmin).
- Küçüksu Kasrı (1856–57, Nigoğos Balyan): 15 × 27 m, a ≈ 3 m high basement + 2 storeys, sea facade in three parts
  (middle flat, sides convex), horseshoe double marble stair with a pool, a parapet hiding the roof (TR / EN Wikipedia).
  Cornice ≈ 14 m (tahmin).
"""
import math
import os
import sys
import json

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from istkit import (Build, export_landmark, loft, ring, extrude, cone, dome, alem, gable_hip, obb, ccw, V, np,  # noqa: E402
                    reset_scene, material, lin, mats, tx, texture, srgb, fbm, rng, hip_roof)
from monuments import (set_anchor, anchored, palace_mats, ribbon_wall, simplify_line, point_in, tree)  # noqa: E402

LAY = json.load(open(os.path.join(HERE, 'layout_sil_a.json')))['sites']
GROUP = 'a'


def site(k):
    s = LAY[k]
    return s, (s['origin']['x'], s['origin']['z']), s['heading']


# ================================================================================================ materials
def _tile_tex(name, size, base, seed, rows, **k):
    return texture(name, lambda: _masonry(size, base, seed, rows, **k), 'jpg')


def _masonry(size, base, seed, rows, mortar='#8E8679', brick=False, bands=None):
    """Masonry tile array: `rows` courses per tile, staggered blocks (bricks when `brick`), optional horizontal colour
    bands [(v0, v1, hex)] (Sirkeci's red / white stone banding)."""
    r = rng(seed)
    h = w = size
    img = np.zeros((h, w, 3)) + srgb(base)[None, None, :]
    rh = h / rows
    for k in range(rows):
        y0, y1 = int(k * rh), int((k + 1) * rh)
        L = w / (8 if brick else 4)
        off = (k % 2) * L / 2
        x = -off
        while x < w:
            xa, xb = max(int(x), 0), min(int(x + L), w)
            img[y0:y1, xa:xb] *= 1 + r.uniform(-0.09, 0.09)
            img[y0:y1, max(xb - 1, 0):xb] = srgb(mortar)
            x += L
        img[y0:y0 + max(1, int(rh * 0.12)), :] = srgb(mortar)
    if bands:
        for v0, v1, c in bands:
            img[int(h * (1 - v1)):int(h * (1 - v0))] *= (srgb(c) / srgb(base))[None, None, :]
    img *= (1 + 0.05 * fbm(h, w, seed + 3, 4, 4))[:, :, None]
    return img


def _window_wall(name, size, wall_img, cols, rows, win_w, win_h, glass='#252B31', frame=None, arch=True, y_center=0.5,
                 seed=0):
    """Windows (round-arched when `arch`) cut into a wall texture image (cols x rows per tile)."""
    def f():
        img = np.array(wall_img(), float)
        h, w = img.shape[:2]
        yy, xx = np.mgrid[0:h, 0:w]
        cw, ch = w / cols, h / rows
        u = (xx % cw) / cw - 0.5
        v = 1 - (yy % ch) / ch
        y0 = y_center - win_h / 2
        y1 = y_center + win_h / 2 - (win_w / 2 if arch else 0)
        win = (np.abs(u) < win_w / 2) & (v > y0) & (v < y1)
        if arch:
            win |= (v >= y1) & (np.hypot(u, v - y1) < win_w / 2)
        grow = np.zeros_like(win)
        for d in (-2, -1, 1, 2):
            grow |= np.roll(win, d, axis=0) | np.roll(win, d, axis=1)
        if frame:
            img = np.where((grow & ~win)[:, :, None], srgb(frame)[None, None, :], img)
        g = srgb(glass)[None, None, :] * (1 + 0.12 * fbm(h, w, seed + 9, 3, 8))[:, :, None]
        return np.where(win[:, :, None], g, img)
    return texture(name, f, 'jpg')


def sa_mats():
    """Materials of this group added to the shared per-LOD sets (textures only in the GLBs that use them):
      palace      white marble palace facade, tall windows (monuments.palace_mats)
      brick       red brick with arched windows (Fener Rum Lisesi, Aya İrini upper walls)
      brick_plain red brick, no windows
      banded      Sirkeci: buff stone with red bands and arched windows
      cream       pale ochre plaster with windows in 3 rows (Selimiye, Kuleli)
      rooftile    red clay roof tiles
      whitewash   white plaster, no windows (lighthouse, keeper's house)
    """
    palace_mats()
    for lod in (0, 1, 2):
        M = mats(lod)
        if 'brick' in M:
            continue
        p = f'ist{lod}_'
        if lod == 2:
            M['brick'] = material(p + 'brick_emit', color=lin('#9A4E3A'), rough=0.85, emissive=lin('#FFC890'), emissive_strength=0.18)
            M['brick_plain'] = material(p + 'brick_plain', color=lin('#94503D'), rough=0.85)
            M['banded'] = material(p + 'banded_emit', color=lin('#C9B08E'), rough=0.85, emissive=lin('#FFD9A8'), emissive_strength=0.2)
            M['cream'] = material(p + 'cream_emit', color=lin('#E2D3B0'), rough=0.85, emissive=lin('#FFD9A8'), emissive_strength=0.18)
            M['rooftile'] = material(p + 'rooftile', color=lin('#A0523A'), rough=0.8)
            M['whitewash'] = material(p + 'whitewash', color=lin('#F2F0EA'), rough=0.75)
            continue
        size = 512 if lod == 0 else 128
        bk = dict(mortar='#B9AA94', brick=True)
        bp = _tile_tex(f'ist_sa_brick{lod}', size, '#A4543E', 501, 32, **bk)
        M['brick_plain'] = material(p + 'brick_plain', albedo=bp, rough=0.85)
        br = _window_wall(f'ist_sa_brickwin{lod}', size, lambda: _masonry(size, '#A4543E', 501, 32, **bk), 1, 1, 0.32, 0.6,
                          frame='#D9CDB6', seed=503)
        M['brick'] = material(p + 'brick_emit', albedo=br, rough=0.85, emissive_img=br, emissive_strength=0.2)
        bd = dict(mortar='#B8A483', bands=[(0.05, 0.12, '#A65A44'), (0.88, 0.95, '#A65A44')])
        ban = _window_wall(f'ist_sa_banded{lod}', size, lambda: _masonry(size, '#D2BC98', 511, 10, **bd), 2, 1, 0.26, 0.62,
                           frame='#A65A44', seed=513)
        M['banded'] = material(p + 'banded_emit', albedo=ban, rough=0.85, emissive_img=ban, emissive_strength=0.22)
        cr = _window_wall(f'ist_sa_cream{lod}', size, lambda: _masonry(size, '#E4D5B2', 521, 2, mortar='#D9C8A2'), 3, 2, 0.34,
                          0.56, frame='#F1E8D4', arch=False, seed=523)
        M['cream'] = material(p + 'cream_emit', albedo=cr, rough=0.85, emissive_img=cr, emissive_strength=0.2)
        rt = _rooftile_tex(f'ist_sa_rooftile{lod}', 256 if lod == 0 else 64, 531)
        M['rooftile'] = material(p + 'rooftile', albedo=rt, rough=0.8)
        ww = _tile_tex(f'ist_sa_whitewash{lod}', 256 if lod == 0 else 64, '#F1EEE7', 541, 1, mortar='#E8E4DA')
        M['whitewash'] = material(p + 'whitewash', albedo=ww, rough=0.75)


def _rooftile_tex(name, size, seed):
    def f():
        h = w = size
        img = np.zeros((h, w, 3)) + srgb('#A9583E')[None, None, :]
        rows = 16
        for k in range(rows):
            y0 = int(k * h / rows)
            img[y0:y0 + max(1, h // 96)] *= 0.72
        cols = 24
        xx = np.arange(w)
        ridge = 0.85 + 0.15 * np.cos((xx % (w / cols)) / (w / cols) * 2 * np.pi)
        img *= ridge[None, :, None]
        img *= (1 + 0.08 * fbm(h, w, seed, 5, 4))[:, :, None]
        return img
    return texture(name, f, 'jpg')


# ================================================================================================ geometry helpers
def offset_poly(P, d):
    """Mitred offset of a closed polygon (CCW: d > 0 grows it)."""
    P = ccw([tuple(p[:2]) for p in P])
    n = len(P)
    out = []
    for i in range(n):
        a, c, e = np.array(P[i - 1]), np.array(P[i]), np.array(P[(i + 1) % n])
        d0, d1 = c - a, e - c
        n0 = np.array([d0[1], -d0[0]]) / max(np.hypot(*d0), 1e-9)
        n1 = np.array([d1[1], -d1[0]]) / max(np.hypot(*d1), 1e-9)
        m = n0 + n1
        m = m / max(np.hypot(*m), 1e-9)
        k = 1.0 / max(0.35, float(np.dot(m, n1)))
        q = c + m * d * k
        out.append((float(q[0]), float(q[1])))
    return out


def poly_area(P):
    n = len(P)
    return abs(sum(P[i][0] * P[(i + 1) % n][1] - P[(i + 1) % n][0] * P[i][1] for i in range(n))) / 2


def simp(P, tol):
    """Douglas–Peucker on a closed 2-D outline (keeps at least 4 points): the ring is split at the vertex farthest from
    P[0] and the two open halves are simplified separately (one closed polyline has equal end points: DP keeps nothing)."""
    P = [tuple(p[:2]) for p in P]
    k = max(range(len(P)), key=lambda i: math.dist(P[0], P[i]))
    A = simplify_line([(x, y, 0) for x, y in P[:k + 1]], tol)
    B = simplify_line([(x, y, 0) for x, y in P[k:] + [P[0]]], tol)
    Q = [q[:2] for q in A] + [q[:2] for q in B[1:-1]]
    return Q if len(Q) >= 4 else P


def ring_wall(mb, P, z0, z1, t, ts=4.0):
    """Thin wall (parapet / balustrade) along a closed outline: outer face on P, inner face t inside, top cap."""
    P = ccw(P)
    Q = offset_poly(P, -t)
    n = len(P)
    for i in range(n):
        j = (i + 1) % n
        a, b, c, d = P[i], P[j], Q[j], Q[i]
        mb.quad((a[0], a[1], z0), (b[0], b[1], z0), (b[0], b[1], z1), (a[0], a[1], z1), ts)
        mb.quad((c[0], c[1], z0), (d[0], d[1], z0), (d[0], d[1], z1), (c[0], c[1], z1), ts)
        mb.quad((a[0], a[1], z1), (b[0], b[1], z1), (c[0], c[1], z1), (d[0], d[1], z1), ts)


def facade_detail(b, P, g, lod, z0, z1, courses=(), bay=None, mat='stone_plain', depth=0.3, width=0.9):
    """Relief on a block's walls: string courses (stone bands round the outline at the heights g + c, LOD0/1) and
    pilasters every `bay` m along each edge longer than 1.5 bays (LOD0)."""
    if lod >= 2:
        return
    M = anchored(b, mat)
    for c in courses:
        extrude(M, offset_poly(P, depth), g + c - 0.25, g + c + 0.25, 4, 4, top=True, bottom=True)
    if not bay or lod > 0:
        return
    Q = ccw(P)
    n = len(Q)
    for i in range(n):
        a, e = np.array(Q[i], float), np.array(Q[(i + 1) % n], float)
        L = float(np.hypot(*(e - a)))
        if L < 1.5 * bay:
            continue
        d = (e - a) / L
        nrm = np.array([d[1], -d[0]])
        k = int(round(L / bay))
        for q in range(k + 1):
            p = a + d * (q * L / k) + nrm * (depth / 2)
            if q in (0, k):
                p = p + d * (width / 2 if q == 0 else -width / 2)
            M.obox(V(p[0], p[1], (z0 + z1) / 2), V(-d[0], -d[1], 0), V(nrm[0], nrm[1], 0), V(0, 0, 1), width / 2, depth / 2 + 0.02,
                   (z1 - z0) / 2, faces='xXY')


def block(b, P, g, H, lod, wall='palace', ts=(6.0, 6.0), cornice=True, parapet=1.3, roof='lead', roof_h=None,
          roof_kind='hip', below=4.0, tol=None, plinth=0.0, plinth_mat='stone_plain', meta=True, courses=(),
          pilasters=None):
    """Masonry block on the outline P (model frame) standing on design ground g: walls (wall texture from v = g),
    stone cornice, parapet / balustrade (Balyan palaces: hides the roof from the street, not from the air), and behind
    it a low roof: 'hip' = hipped over the oriented box when the outline fills it, else flat; 'flat'; 'gable_hip'
    (eaves, no parapet).  Returns (cx, cy, ang, hl, hs, top)."""
    tol = tol if tol is not None else {0: 0.6, 1: 1.6, 2: 3.5}[lod]
    Ps = simp(P, tol)
    cx, cy, ang, hl, hs = obb(Ps)
    W = anchored(b, wall)
    if plinth > 0 and lod < 2:
        extrude(anchored(b, plinth_mat), offset_poly(Ps, 0.12), g - below, g + plinth, 4, 4, top=False)
        extrude(W, Ps, g + plinth, g + H, ts[0], ts[1], top=False, v0=g + plinth)
    else:
        extrude(W, Ps, g - below, g + H, ts[0], ts[1], top=False, v0=g + plinth)
    top = g + H
    facade_detail(b, Ps, g, lod, z0=g + plinth, z1=g + H - 0.7, courses=courses, bay=pilasters)
    if lod < 2 and cornice:
        extrude(anchored(b, 'stone_plain'), offset_poly(Ps, 0.45), g + H - 0.7, g + H, 4, 4, top=False, bottom=True)
    par = parapet if lod < 2 else 0.0
    if par > 0:
        ring_wall(anchored(b, 'stone_plain'), offset_poly(Ps, 0.2), g + H, g + H + par, 0.35)
        top = g + H + par
    fill = poly_area(Ps) / max(4 * hl * hs, 1e-6)
    rh = roof_h if roof_h is not None else min(3.5, hs * 0.35)
    if roof_kind in ('hip', 'gable_hip') and rh > 0.2 and fill > 0.8 and hl < 90:
        e = 0.6 if roof_kind == 'gable_hip' else -0.4
        anchored(b, roof).polygon([(p[0], p[1], g + H - 0.05) for p in ccw(Ps)])
        gable_hip(anchored(b, roof), cx, cy, ang, hl + e, hs + e, g + H - 0.05, rh)
        top = max(top, g + H + rh)
    else:
        anchored(b, roof).polygon([(p[0], p[1], g + H - 0.05) for p in ccw(Ps)])
    if b.meta and meta:
        b.meta.box((cx - hl, cy - hs, g - below), (cx + hl, cy + hs, top), b.name, ang)
    return cx, cy, ang, hl, hs, top


def sea_side(P, sea_dir):
    """Index i of the outline edge (P[i] -> P[i+1], CCW) whose outward normal points most toward sea_dir (2-D)."""
    P = ccw(P)
    best, bi = -9, 0
    for i in range(len(P)):
        a, c = np.array(P[i]), np.array(P[(i + 1) % len(P)])
        d = c - a
        L = np.hypot(*d)
        if L < 3:
            continue
        nrm = np.array([d[1], -d[0]]) / L
        s = float(np.dot(nrm, sea_dir)) * min(1.0, L / 20)
        if s > best:
            best, bi = s, i
    return P, bi


def tent_roof(mb, P, z, h, eave=0.8, flare=0.35):
    """Flared tent (pavilion) roof: a shallow eave ring, then a steeper pyramid to the apex."""
    P = ccw(P)
    E = offset_poly(P, eave)
    cx = sum(p[0] for p in P) / len(P)
    cy = sum(p[1] for p in P) / len(P)
    M = [(cx + (p[0] - cx) * 0.62, cy + (p[1] - cy) * 0.62) for p in P]
    zm = z + h * flare
    n = len(P)
    for i in range(n):
        j = (i + 1) % n
        mb.quad((E[i][0], E[i][1], z), (E[j][0], E[j][1], z), (M[j][0], M[j][1], zm), (M[i][0], M[i][1], zm))
        mb.tri((M[i][0], M[i][1], zm), (M[j][0], M[j][1], zm), (cx, cy, z + h))
    mb.polygon([(p[0], p[1], z) for p in E[::-1]])


def ring_roof(mb, O, I, z, h):
    """Ridged roof over a courtyard wing ring: outer outline O (eaves, z) -> ridge (mid ring, z + h) -> inner I (z).
    O and I must have the same vertex count (I = offset_poly(O, -depth))."""
    M = [((o[0] + i[0]) / 2, (o[1] + i[1]) / 2) for o, i in zip(O, I)]
    n = len(O)
    for k in range(n):
        j = (k + 1) % n
        mb.quad((O[k][0], O[k][1], z), (O[j][0], O[j][1], z), (M[j][0], M[j][1], z + h), (M[k][0], M[k][1], z + h))
        mb.quad((M[k][0], M[k][1], z + h), (M[j][0], M[j][1], z + h), (I[j][0], I[j][1], z), (I[k][0], I[k][1], z))


def merlons_on(mb, P, z, t=0.9, w=1.1, gap=1.3, h=1.1, closed=True):
    """Crenellation along an outline (boxes on the wall top), LOD0 detail."""
    n = len(P)
    for i in range(n if closed else n - 1):
        a, c = np.array(P[i][:2], float), np.array(P[(i + 1) % n][:2], float)
        L = float(np.hypot(*(c - a)))
        if L < w:
            continue
        d = (c - a) / L
        k = int(L // (w + gap))
        for q in range(k):
            p = a + d * ((q + 0.5) * L / k)
            mb.obox(V(p[0], p[1], z + h / 2), V(d[0], d[1], 0), V(-d[1], d[0], 0), V(0, 0, 1), w / 2, t / 2, h / 2,
                    faces='xXyYZ')


def export_a(lid, name, fn, base='absolute', dists=(1500, 7000), footprint=None, extra=None):
    """export_landmark with the group tag (index_a.json, ?lm=a) and the site frame from layout_sil_a.json."""
    s, o, h = site(lid)
    ex = {'group': GROUP}
    if base == 'absolute':
        ex['anchored'] = True
    ex.update(extra or {})
    return export_landmark(lid, name, fn, o, h, base=base, footprint=footprint, dists=dists, extra=ex)


# ================================================================================================ group 1: Boğaz
def build_beylerbeyi(lod):
    """Beylerbeyi Sarayı: marble block on a high basement, 2 storeys, balustrade round the roof, low lead hip behind
    it; the two sea pavilions (Harem / Selamlık sahil köşkü) with flared tent roofs."""
    s, o, h = site('beylerbeyi_sarayi')
    b = Build('beylerbeyi_sarayi', 'Beylerbeyi Sarayı', lod)
    main, *pav = s['buildings']
    set_anchor(b, *np.mean(np.array(main['poly']), axis=0), main['g'])
    block(b, main['poly'], main['g'], 17.5, lod, wall='palace', ts=(7.5, 13.0), parapet=1.4, roof_h=3.2, plinth=4.5,
          courses=(4.5, 11.0), pilasters=7.5)
    for p in pav:
        set_anchor(b, *np.mean(np.array(p['poly']), axis=0), p['g'])
        cx, cy, ang, hl, hs, top = block(b, p['poly'], p['g'], 7.0, lod, wall='palace', ts=(7.5, 13.0), parapet=0,
                                         roof_kind='none', plinth=1.5, meta=False, courses=(1.5,))
        tent_roof(anchored(b, 'lead'), simp(p['poly'], 0.8), p['g'] + 7.0, 4.2, eave=1.0 if lod < 2 else 0.4)
        b.cbox((cx - hl - 1, cy - hs - 1, p['g'] - 4), (cx + hl + 1, cy + hs + 1, p['g'] + 11.2), ang)
    return b


def build_ciragan(lod):
    """Çırağan Sarayı: the long marble palace (basement + 2 storeys, parapet, low roof behind it), the marble bridge
    over Çırağan Caddesi to the Yıldız park (Geçidi) and the high garden wall along the street."""
    s, o, h = site('ciragan_sarayi')
    b = Build('ciragan_sarayi', 'Çırağan Sarayı', lod)
    main, gate = s['buildings']
    set_anchor(b, *np.mean(np.array(main['poly']), axis=0), main['g'])
    block(b, main['poly'], main['g'], 19.0, lod, wall='palace', ts=(6.0, 15.0), parapet=1.5, roof_h=3.5, plinth=4.0,
          courses=(4.0, 11.5), pilasters=6.0)
    # bridge: deck slab spanning the street (underside ≈ 6 m over the road), parapets
    g = gate['g']
    gx, gy = np.mean(np.array(gate['poly']), axis=0)
    set_anchor(b, gx, gy, g)
    P = simp(gate['poly'], 0.5)
    extrude(anchored(b, 'white'), P, g + 6.0, g + 9.5, 4, 4, top=True, bottom=True)
    if lod < 2:
        ring_wall(anchored(b, 'white'), P, g + 9.5, g + 10.7, 0.4)
    if b.meta:
        cx, cy, ang, hl, hs = obb(P)
        b.meta.box((cx - hl, cy - hs, g + 6.0), (cx + hl, cy + hs, g + 10.7), b.name, ang)
    # garden wall along Çırağan Caddesi (≈ 7 m, tahmin), each vertex on its own ground
    w = s['wall'] if lod == 0 else simplify_line(s['wall'], 3.0)
    ribbon_wall(b, 'white', w, 7.0, 1.4)
    return b


def build_kuleli(lod):
    """Kuleli Askerî Lisesi: courtyard block (OSM outline; the wing depth from the OSM courtyard), red-tile ridged
    roof round the court, the two towers at the ends of the Boğaz facade with tall pointed lead spires."""
    s, o, h = site('kuleli')
    b = Build('kuleli', 'Kuleli Askerî Lisesi', lod)
    g = s['g']
    depth = (poly_area(s['outer']) - poly_area(s['inner'])) / sum(
        math.dist(s['outer'][i], s['outer'][(i + 1) % len(s['outer'])]) for i in range(len(s['outer'])))
    depth = min(max(depth, 12.0), 22.0)
    # the courtyard ring = the outline offset inward by the wing depth: simplify the outline until no inner edge flips
    # (short outline edges against a 12–22 m offset make bow-ties)
    for tol in ({0: 1.5, 1: 3.0, 2: 6.0}[lod], 3.0, 6.0, 10.0, 15.0):
        O = ccw(simp(s['outer'], tol))
        I = offset_poly(O, -depth)
        n = len(O)
        if all(np.dot(np.subtract(O[(k + 1) % n], O[k]), np.subtract(I[(k + 1) % n], I[k])) > 0 for k in range(n)):
            break
    H = 17.0                         # high ground floor + 2 storeys (tahmin)
    cx, cy = np.mean(np.array(O), axis=0)
    set_anchor(b, cx, cy, g)
    extrude(anchored(b, 'cream'), O, g - 4.0, g + H, 8.0, 11.0, top=False, v0=g)
    # courtyard walls face inward: the inner outline reversed
    W = anchored(b, 'cream')
    n = len(I)
    per = 0.0
    for i in range(n):
        a, c = I[(i + 1) % n], I[i]
        L = math.dist(a, c)
        W.quad((a[0], a[1], g - 1.0), (c[0], c[1], g - 1.0), (c[0], c[1], g + H), (a[0], a[1], g + H),
               uv=[(per / 8, -1 / 11), ((per + L) / 8, -1 / 11), ((per + L) / 8, H / 11), (per / 8, H / 11)])
        per += L
    facade_detail(b, O, g, lod, z0=g, z1=g + H - 0.7, courses=(5.5, 11.0), bay=8.0)
    if lod < 2:
        extrude(anchored(b, 'stone_plain'), offset_poly(O, 0.45), g + H - 0.7, g + H, 4, 4, top=False, bottom=True)
        ring_roof(anchored(b, 'rooftile'), offset_poly(O, 0.6), offset_poly(I, -0.6), g + H, 5.0)
    else:
        from lmkit import polygon_hole
        polygon_hole(anchored(b, 'rooftile'), O, I[::-1], g + H)
    # towers at the two ends of the sea (west) facade
    P, i = sea_side(O, np.array([-1.0, 0.0]))
    ends = [np.array(P[i]), np.array(P[(i + 1) % len(P)])]
    a = 5.0
    for e in ends:
        inward = np.array([cx, cy]) - e
        inward /= np.hypot(*inward)
        c = e + inward * (a * 0.9)
        nt = 8 if lod < 2 else 4
        sq = [(c[0] - a, c[1] - a), (c[0] + a, c[1] - a), (c[0] + a, c[1] + a), (c[0] - a, c[1] + a)]
        extrude(anchored(b, 'cream'), sq, g - 4.0, g + 27.0, 8.0, 11.0, top=False, v0=g)
        if lod < 2:
            extrude(anchored(b, 'stone_plain'), offset_poly(sq, 0.5), g + 26.2, g + 27.4, 4, 4, top=True, bottom=True)
        cone(anchored(b, 'lead'), (c[0], c[1], g + 27.4), a * 1.05, 11.0, n=nt, u_turns=4, smooth=False)
        if lod < 2:
            alem(b, c[0], c[1], g + 38.2, h=2.2, r=0.12)
        b.ccap((c[0], c[1], g - 4.0), (c[0], c[1], g + 38.4), a * 1.3, solid=True)
    if b.meta:
        # one box per wing (the courtyard stays open)
        for k in range(len(O)):
            p0, p1 = np.array(O[k]), np.array(O[(k + 1) % len(O)])
            L = float(np.hypot(*(p1 - p0)))
            if L < 4:
                continue
            d = (p1 - p0) / L
            nrm = np.array([d[1], -d[0]])
            m = (p0 + p1) / 2 - nrm * depth / 2
            b.meta.box((m[0] - L / 2, m[1] - depth / 2, g - 4.0), (m[0] + L / 2, m[1] + depth / 2, g + H + 5.0), b.name,
                       math.atan2(d[1], d[0]))
    return b


def build_anadolu(lod):
    """Anadolu Hisarı: the 25 m keep (OSM castle outline), the curtain walls (OSM city_wall areas → centrelines,
    2.5 m thick), the OSM defensive tower (20 m), crenellations at LOD0."""
    s, o, h = site('anadolu_hisari')
    b = Build('anadolu_hisari', 'Anadolu Hisarı', lod)
    k = s['keep']
    g = k['g']
    P = simp(k['poly'], {0: 0.6, 1: 1.2, 2: 3.0}[lod])
    cx, cy, ang, hl, hs = obb(P)
    set_anchor(b, cx, cy, g)
    extrude(anchored(b, 'rubble'), P, g - 4.0, g + 25.0, 4, 4, top=True)
    if lod == 0:
        merlons_on(anchored(b, 'rubble'), offset_poly(P, -0.45), g + 25.0)
    if b.meta:
        b.meta.box((cx - hl, cy - hs, g - 4.0), (cx + hl, cy + hs, g + 26.1), b.name, ang)
    for wl in s['walls']:
        pts = wl['pts'] if lod == 0 else simplify_line(wl['pts'], 1.5 if lod == 1 else 4.0)
        if len(pts) < 2:
            continue
        ribbon_wall(b, 'rubble', pts, 9.0, 2.5)
        if lod == 0:
            mb = b['rubble']
            for (xa, ya, ga), (xb, yb, gb) in zip(pts[:-1], pts[1:]):
                mb.anchor = (float((xa + xb) / 2), float(min(ga, gb)), float(-(ya + yb) / 2))
                merlons_on(mb, [(xa, ya), (xb, yb)], min(ga, gb) + 9.0, t=0.8, closed=False)
            mb.anchor = None
    for t in s['towers']:
        Pt = t['poly']
        tx_, ty_ = np.mean(np.array(Pt), axis=0)
        r = math.sqrt(poly_area(Pt) / math.pi)
        Ht = t['height'] or 20.0
        set_anchor(b, tx_, ty_, t['g'])
        n = {0: 16, 1: 10, 2: 6}[lod]
        loft(anchored(b, 'rubble'), [ring(r + 0.4, n, c=(tx_, ty_)), ring(r, n, c=(tx_, ty_))], [t['g'] - 4.0, t['g'] + Ht], 4, 4,
             cap_top=True)
        if lod == 0:
            merlons_on(anchored(b, 'rubble'), ring(r - 0.4, n, c=(tx_, ty_)), t['g'] + Ht, w=0.9, gap=0.9)
        b.ccap((tx_, ty_, t['g'] - 4.0), (tx_, ty_, t['g'] + Ht + 1.1), r, solid=True)
    return b


def build_kucuksu(lod):
    """Küçüksu Kasrı: 15 × 27 m, ≈3 m basement + 2 storeys, cornice and parapet hiding a low roof, the sea facade
    with two convex side bays and the horseshoe double stair (terrain base: z = 0 at the lowest ground)."""
    s, o, h = site('kucuksu_kasri')
    b = Build('kucuksu_kasri', 'Küçüksu Kasrı', lod)
    P = simp(s['outline'], 0.8 if lod < 2 else 2.0)
    P, i = sea_side(P, np.array([-1.0, 0.0]))
    block(b, P, 0.0, 14.0, lod, wall='palace', ts=(4.5, 11.0), parapet=1.2, roof_h=2.2, plinth=3.0, below=3.0,
          courses=(3.0, 8.5), pilasters=4.5)
    a, c = np.array(P[i]), np.array(P[(i + 1) % len(P)])
    L = float(np.hypot(*(c - a)))
    d = (c - a) / L
    nrm = np.array([d[1], -d[0]])
    if lod < 2:
        # convex side bays on the sea facade (half-octagons, full height) + the marble double stair to the 1st floor
        for t in (0.16, 0.84):
            m = a + d * (L * t)
            arc = [m + d * (2.6 * math.cos(q)) + nrm * (1.9 * math.sin(q)) for q in np.linspace(0, math.pi, 5)]
            bay = [tuple(p) for p in arc[::-1]]
            extrude(b['palace'], bay, -3.0, 14.0, 4.5, 11.0, top=False, v0=3.0)
            b['stone_plain'].polygon([(p[0], p[1], 14.0) for p in ccw(bay)])
        m = a + d * (L / 2)
        for sg in (-1, 1):
            p0 = m + nrm * 1.0 + d * (sg * 2.0)
            p1 = m + nrm * 6.5 + d * (sg * 4.5)
            u = (p1 - p0) / np.hypot(*(p1 - p0))
            Ls = float(np.hypot(*(p1 - p0)))
            mid = (p0 + p1) / 2
            b['stone_plain'].obox(V(mid[0], mid[1], 0.9), V(u[0], u[1], 0), V(-u[1], u[0], 0), V(0, 0, 1), Ls / 2, 1.2, 1.9,
                                  faces='xXyYZ')
    return b


G1 = {
    'beylerbeyi_sarayi': lambda: export_a('beylerbeyi_sarayi', 'Beylerbeyi Sarayı', build_beylerbeyi, dists=(1500, 6500)),
    'ciragan_sarayi': lambda: export_a('ciragan_sarayi', 'Çırağan Sarayı', build_ciragan, dists=(1500, 6500)),
    'kuleli': lambda: export_a('kuleli', 'Kuleli Askerî Lisesi', build_kuleli, dists=(1500, 7000)),
    'anadolu_hisari': lambda: export_a('anadolu_hisari', 'Anadolu Hisarı', build_anadolu, dists=(1200, 5000)),
    'kucuksu_kasri': lambda: export_a('kucuksu_kasri', 'Küçüksu Kasrı', build_kucuksu, base='terrain', dists=(1000, 4500),
                                      footprint=[tuple(p) for p in site('kucuksu_kasri')[0]['outline']] + [(0.0, 0.0)],
                                      extra={'minY': 1.0}),
}
LANDMARKS = {**G1}


def main():
    reset_scene()
    sa_mats()
    names = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else list(LANDMARKS)
    for n in names:
        LANDMARKS[n]()


if __name__ == '__main__':
    main()
