"""İstanbul A-group unique silhouettes (non-kit landmarks), parametric from OSM footprints + published figures.

Run:  blender -b -P blender/landmarks_ist/silhouettes_a.py [-- <id> ...]
Ids (live since 2026-12-22: index.json through tools/geo/landmarks_ist_index.py):
  1 Boğaz palaces / fortress:  beylerbeyi_sarayi ciragan_sarayi kuleli anadolu_hisari kucuksu_kasri
  2 Üsküdar / Galata:          selimiye_kislasi galataport fener_rum_lisesi
  3 Tarihi Yarımada:           aya_irini valens sirkeci_gari ahirkapi_feneri beyazit_kulesi
Outputs: assets/ist/landmarks/<id>{,_lod1,_lod2}.glb + <id>.json.  Frames / footprints / ground:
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
  ≈ 46 m to the alem (tahmin).
- Anadolu Hisarı (1395, Bayezid I; reinforced by Mehmed II): 7 000 m², main castle walls 65 m (E–W) × 80 m (N–S),
  2.5 m thick, inner walls 3 m thick, rectangular 4-storey keep 25 m (TR / EN Wikipedia). Walls 9 m (tahmin).
- Küçüksu Kasrı (1856–57, Nigoğos Balyan): 15 × 27 m, a ≈ 3 m high basement + 2 storeys, sea facade in three parts
  (middle flat, sides convex), horseshoe double marble stair with a pool, a parapet hiding the roof (TR / EN Wikipedia).
  Cornice ≈ 14 m (tahmin).
- Selimiye Kışlası (1800 / rebuilt 1825–28, corner towers 1842–50): ≈200 × 267 m round a court, 3 storeys (the east wing
  2 on the higher ground), 7-storey corner towers (TR/EN Wikipedia). OSM: two ways, frame = their minimum rectangle
  (192 × 258 m). Eaves ≈ mean corner ground + 17 m, towers + 13 m, pyramid 6 m + spire 7.5 m (tahmin).
- Galataport: Paket Postanesi (1907–11), Galata / Karaköy Yolcu Salonu (1937–40) with its clock tower, the Antrepo,
  İstanbul Modern (2023), Tophane Saat Kulesi (1847–48), the low new blocks over the underground cruise terminal (TR
  Wikipedia, OSM levels). Heights from the OSM levels; tower / cupola sizes tahmin.
- Fener Rum Lisesi (1881–83, Konstantinos Dimadis): red brick, 6 levels, central dome (EN/TR Wikipedia); OSM height
  40 m = dome top over the downhill foot. Parapet 26 m, drum Ø14 m, corner turrets (tahmin).
- Aya İrini: main dome Ø15 m, 20 drum windows, 35 m (EN/TR Wikipedia); OSM Simple-3D parts for body / arms / west dome.
- Valens Su Kemeri: ≈921 m surviving, top ≈63 m MSL, 1:1000, max 29 m over the ground, piers 3.70 m, spans ≈8 m
  (EN/TR Wikipedia); the gap between the two OSM ways bridged (tahmin).
- Sirkeci Garı (1888–90, August Jasmund): OSM 96 × 21 m; ≈12 m, clock towers ≈21 m (tahmin).
- Ahırkapı Feneri (1857): 26 m, focal height 36 m, white flash every 6 s (TR/EN Wikipedia).
- Beyazıt Kulesi (1828 / 1849 / 1889): 85 m with the 13 m pole (OSM / TR Wikipedia); shaft Ø tahmin.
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
GROUP = ''      # live since 2026-12-22 (index.json); a name here would put them back into index_<name>.json (?lm=<name>)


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
        ring_wall(M, offset_poly(P, depth), g + c - 0.25, g + c + 0.25, depth + 0.05)   # band + ledge, no caps over the plan
    if not bay:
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
          pilasters=None, bays=None, cols=None, chim=None, balusters=True):
    """Masonry block on the outline P (model frame) standing on design ground g: walls (wall texture from v = g),
    stone cornice, parapet / balustrade (Balyan palaces: hides the roof from the street, not from the air), and behind
    it a low roof: 'hip' = hipped over the oriented box when the outline fills it, else flat; 'flat'; 'gable_hip'
    (eaves, no parapet).  LOD0 / LOD1 relief: string courses, pilasters (LOD0), `bays` = facade_bays kwargs (projecting
    bays), `cols` = [(z0, z1, step)] engaged columns on every edge (LOD0), `chim` = chimney spacing on the roof.
    Returns (cx, cy, ang, hl, hs, top)."""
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
        if lod == 0:
            extrude(anchored(b, 'stone_plain'), offset_poly(Ps, 0.25), g + H - 1.3, g + H - 0.7, 4, 4, top=False, bottom=True)
    if bays is not None:            # one coarse outline for every LOD (the bays must not appear / vanish between LODs)
        facade_bays(b, simp(P, 3.5), g, g - below, H, lod, wall=wall, ts=ts, **bays)
    if cols and lod < 2:
        for z0c, z1c, step in cols:
            colonnade(anchored(b, 'stone_plain'), ccw(Ps), g + z0c, g + z1c, step, lod=lod)
    par = parapet if lod < 2 else 0.0
    if par > 0:
        if lod == 0 and balusters:
            balustrade(anchored(b, 'stone_plain'), offset_poly(Ps, 0.2), g + H, par)
        elif lod == 1 and balusters:
            balustrade(anchored(b, 'stone_plain'), offset_poly(Ps, 0.2), g + H, par, step=2.6, post=0.2)
        else:
            ring_wall(anchored(b, 'stone_plain'), offset_poly(Ps, 0.2), g + H, g + H + par, 0.35)
        top = g + H + par
    fill = poly_area(Ps) / max(4 * hl * hs, 1e-6)
    rh = roof_h if roof_h is not None else min(3.5, hs * 0.35)
    if roof_kind == 'mansard' and rh > 0.2:
        # mansard on any outline: steep slopes to the outline inset by `rh` * 0.7, flat deck on top
        R_ = anchored(b, roof)
        O_ = ccw(simp(P, max(tol, 2.0)))
        I_ = offset_poly(O_, -rh * 0.7)
        n_ = len(O_)
        for q in range(n_):
            j = (q + 1) % n_
            R_.quad((O_[q][0], O_[q][1], g + H), (O_[j][0], O_[j][1], g + H), (I_[j][0], I_[j][1], g + H + rh),
                    (I_[q][0], I_[q][1], g + H + rh))
        R_.polygon([(p[0], p[1], g + H + rh) for p in I_])
        top = max(top, g + H + rh)
        if chim and lod < 2:
            chimneys(anchored(b, 'stone_plain'), cx, cy, ang, hl * 0.8, hs * 0.5, g + H + rh - 0.5, every=chim, h=1.8)
    elif roof_kind in ('hip', 'gable_hip') and rh > 0.2 and fill > 0.8 and hl < 90:
        e = 0.6 if roof_kind == 'gable_hip' else -0.4
        anchored(b, roof).polygon([(p[0], p[1], g + H - 0.05) for p in ccw(Ps)])
        gable_hip(anchored(b, roof), cx, cy, ang, hl + e, hs + e, g + H - 0.05, rh)
        top = max(top, g + H + rh)
        if chim and lod < 2:
            chimneys(anchored(b, 'stone_plain'), cx, cy, ang, hl, hs * 0.75, g + H + rh * 0.4, every=chim, h=rh * 0.6 + 1.8)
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


def _edges(P, closed=True):
    """(a, d, nrm, L) per edge of a CCW outline (nrm = outward normal)."""
    n = len(P)
    for i in range(n if closed else n - 1):
        a, e = np.array(P[i][:2], float), np.array(P[(i + 1) % n][:2], float)
        L = float(np.hypot(*(e - a)))
        if L < 1e-6:
            continue
        d = (e - a) / L
        yield a, d, np.array([d[1], -d[0]]), L


def balustrade(mb, P, z, h=1.2, step=0.65, closed=True, post=0.13):
    """Balustrade along an outline: square balusters every `step` m (4 sides), plinth + top rail (LOD0)."""
    for a, d, nrm, L in _edges(P, closed):
        k = max(1, int(L // step))
        for q in range(k + 1):
            p = a + d * (q * L / k)
            mb.obox(V(p[0], p[1], z + h / 2), V(-d[0], -d[1], 0), V(nrm[0], nrm[1], 0), V(0, 0, 1), post, post, h / 2 - 0.15,
                    faces='xXyY')
        for z0, z1 in ((z - 0.05, z + 0.2), (z + h - 0.2, z + h)):
            c = a + d * (L / 2)
            mb.obox(V(c[0], c[1], (z0 + z1) / 2), V(-d[0], -d[1], 0), V(nrm[0], nrm[1], 0), V(0, 0, 1), L / 2, 0.22, (z1 - z0) / 2,
                    faces='yYZ')


def colonnade(mb, P, z0, z1, step, r=0.35, sides=12, closed=True, inset=0.0, skip_short=6.0, lod=0):
    """Engaged columns along the outline (a cylinder every `step` m, just proud of the wall), square base and abacus
    (LOD0); LOD1: hexagonal shafts only."""
    if lod == 1:
        sides = 6
    for a, d, nrm, L in _edges(P, closed):
        if L < skip_short:
            continue
        k = max(1, int(round(L / (step * (1.3 if lod == 1 else 1.0)))))
        for q in range(k):
            p = a + d * ((q + 0.5) * L / k) + nrm * (r * 0.6 - inset)
            mb.cylinder((p[0], p[1], z0 + (0.3 if lod == 0 else 0)), r, z1 - z0 - (0.65 if lod == 0 else 0), sides=sides,
                        cap_top=False)
            if lod == 0:
                for zc in (z0 + 0.15, z1 - 0.175):
                    mb.obox(V(p[0], p[1], zc), V(-d[0], -d[1], 0), V(nrm[0], nrm[1], 0), V(0, 0, 1), r * 1.35, r * 1.35,
                            0.175, faces='xXyYZ')


def chimneys(mb, cx, cy, ang, hl, hs, z, every=11.0, h=2.6):
    """Rows of masonry chimneys on a low roof (two rows along the long axis), each with a cap slab."""
    u = np.array([math.cos(ang), math.sin(ang)])
    v = np.array([-u[1], u[0]])
    k = max(1, int(2 * hl * 0.8 // every))
    for s in (-0.45, 0.45):
        for q in range(k):
            t = (q + 0.5) / k * 2 * hl * 0.8 - hl * 0.8
            p = np.array([cx, cy]) + u * t + v * (s * hs)
            mb.obox(V(p[0], p[1], z + h / 2), V(u[0], u[1], 0), V(v[0], v[1], 0), V(0, 0, 1), 0.9, 0.45, h / 2, faces='xXyY')
            mb.obox(V(p[0], p[1], z + h + 0.12), V(u[0], u[1], 0), V(v[0], v[1], 0), V(0, 0, 1), 1.15, 0.65, 0.12,
                    faces='xXyYZz')


def risalit(b, a, d, nrm, t, w, dep, g, z0, H, lod, wall='palace', ts=(6.0, 6.0), cols=None, pediment=0.0, par=1.2):
    """Projecting facade bay centred at a + d·t: a box `w` wide, `dep` deep from z0 to g + H (its own cornice, balustrade
    or a triangular pediment, columns on its face)."""
    c = a + d * t
    q0, q1 = c - d * (w / 2), c + d * (w / 2)
    Q = [tuple(q0 - nrm * 0.5), tuple(q1 - nrm * 0.5), tuple(q1 + nrm * dep), tuple(q0 + nrm * dep)]
    Q = ccw(Q)
    extrude(anchored(b, wall), Q, z0, g + H, ts[0], ts[1], top=True, v0=g)
    if lod >= 2:
        return
    S = anchored(b, 'stone_plain')
    extrude(S, offset_poly(Q, 0.35), g + H - 0.6, g + H + 0.15, 4, 4, top=True, bottom=True)
    if pediment > 0:
        f0, f1 = q0 + nrm * (dep + 0.3), q1 + nrm * (dep + 0.3)
        m = (f0 + f1) / 2
        S.tri((f0[0], f0[1], g + H + 0.15), (f1[0], f1[1], g + H + 0.15), (m[0], m[1], g + H + 0.15 + pediment))
        b0, b1 = q0 - nrm * 0.5, q1 - nrm * 0.5
        mb_ = b0 + (b1 - b0) / 2
        S.tri((b1[0], b1[1], g + H + 0.15), (b0[0], b0[1], g + H + 0.15), (mb_[0], mb_[1], g + H + 0.15 + pediment))
        L_ = anchored(b, 'lead')
        L_.quad((f1[0], f1[1], g + H + 0.15), (b1[0], b1[1], g + H + 0.15), (mb_[0], mb_[1], g + H + 0.15 + pediment),
                (m[0], m[1], g + H + 0.15 + pediment))
        L_.quad((b0[0], b0[1], g + H + 0.15), (f0[0], f0[1], g + H + 0.15), (m[0], m[1], g + H + 0.15 + pediment),
                (mb_[0], mb_[1], g + H + 0.15 + pediment))
    elif par > 0:
        balustrade(S, offset_poly(Q, 0.15), g + H + 0.15, par, step=0.65 if lod == 0 else 2.6)
    if cols:
        n_, zc0, zc1 = cols
        n_ = max(2, min(n_, int(w / 3.0)))
        face = [tuple(q0 + nrm * dep), tuple(q1 + nrm * dep)]
        colonnade(S, face, zc0, zc1, w / n_, closed=False, skip_short=0, r=0.45, lod=lod)


def facade_bays(b, P, g, z0, H, lod, sea_dir=None, wall='palace', ts=(6.0, 6.0), dep=2.2, cols=None, pediment=0.0,
                min_len=40.0, side=True):
    """Projecting bays on every long edge: a centre bay (wider, columns, pediment / balustrade) and, on edges > 70 m,
    two end bays; edges facing `sea_dir` get the fullest treatment."""
    for a, d, nrm, L in _edges(ccw(P)):
        if L < min_len:
            continue
        sea = sea_dir is not None and float(np.dot(nrm, sea_dir)) > 0.6
        if not sea and not side:
            continue
        wc = min(0.28 * L, 30.0)
        risalit(b, a, d, nrm, L / 2, wc, dep, g, z0, H + 1.0, lod, wall, ts, cols=cols if sea or L > 60 else None,
                pediment=pediment if sea else 0.0)
        if L > 70:
            for t in (0.09 * L, 0.91 * L):
                risalit(b, a, d, nrm, t, min(0.12 * L, 14.0), dep * 0.6, g, z0, H + 0.5, lod, wall, ts)


def quay(b, A, B, g_top, out, lod, depth=3.5, gates=0, rail=True, anchor=True):
    """Quay (rıhtım) along the shore line A -> B (model frame, sea on the right of A->B... i.e. along `out`): a stone
    platform `out` m wide at g_top, its sea wall down to -depth, an iron / stone railing and `gates` sea gates (two
    piers + an arched lintel) spread along it."""
    A, B = np.array(A, float), np.array(B, float)
    d = (B - A) / float(np.hypot(*(B - A)))
    if float(np.dot(np.array([d[1], -d[0]]), out)) < 0:     # keep (−d, nrm, z) right-handed: swap the ends
        A, B = B, A
    L = float(np.hypot(*(B - A)))
    d = (B - A) / L
    nrm = np.array([d[1], -d[0]])
    m = (A + B) / 2
    saved = getattr(b, '_anchor', None)
    if anchor:                      # absolute + anchored sites: the quay keeps its own design ground
        set_anchor(b, m[0], m[1], g_top)
    if lod == 2:                    # no extra material at LOD2 (collision only)
        if b.meta:
            Q = ccw([tuple(A), tuple(B), tuple(B + nrm * 6.0), tuple(A + nrm * 6.0)])
            cx, cy, ang, hl, hs = obb(Q)
            b.meta.box((cx - hl, cy - hs, -depth), (cx + hl, cy + hs, g_top + 1.0), b.name, ang)
        if anchor and saved is not None:
            _restore_anchor(b, saved)
        return
    S = anchored(b, 'stone_plain') if anchor else b['stone_plain']
    Q = ccw([tuple(A), tuple(B), tuple(B + nrm * 6.0), tuple(A + nrm * 6.0)])
    extrude(S, Q, -depth, g_top, 4, 4, top=True)
    if lod < 2 and rail:
        e0, e1 = A + nrm * 5.8, B + nrm * 5.8
        if lod == 0:
            balustrade(S, [tuple(e0), tuple(e1)], g_top, 1.0, step=1.6, closed=False, post=0.12)
        else:
            c = (e0 + e1) / 2
            S.obox(V(c[0], c[1], g_top + 0.5), V(-d[0], -d[1], 0), V(nrm[0], nrm[1], 0), V(0, 0, 1), L / 2, 0.15, 0.5,
                   faces='yYZ')
    if lod < 2 and gates:
        for k in range(gates):
            p = A + d * ((k + 0.5) * L / gates) + nrm * 3.0
            for sg in (-1, 1):
                c = p + d * (sg * 3.2)
                S.obox(V(c[0], c[1], g_top + 3.5), V(-d[0], -d[1], 0), V(nrm[0], nrm[1], 0), V(0, 0, 1), 0.9, 0.9, 3.5,
                       faces='xXyYZ')
            S.obox(V(p[0], p[1], g_top + 7.4), V(-d[0], -d[1], 0), V(nrm[0], nrm[1], 0), V(0, 0, 1), 4.4, 1.0, 0.4,
                   faces='xXyYZz')
            if lod == 0:
                ar = [p + d * (2.3 * math.cos(t)) for t in np.linspace(0, math.pi, 9)]
                zz = [g_top + 5.2 + 1.8 * math.sin(t) for t in np.linspace(0, math.pi, 9)]
                for (p0, z0), (p1, z1) in zip(zip(ar[:-1], zz[:-1]), zip(ar[1:], zz[1:])):
                    for s in (-1, 1):
                        o0, o1 = p0 + nrm * (s * 0.9), p1 + nrm * (s * 0.9)
                        Qa = [(o0[0], o0[1], z0), (o1[0], o1[1], z1), (o1[0], o1[1], g_top + 7.0), (o0[0], o0[1], g_top + 7.0)]
                        S.quad(*(Qa[::-1] if s > 0 else Qa))   # arch runs along -d
    if b.meta:
        cx, cy, ang, hl, hs = obb(Q)
        b.meta.box((cx - hl, cy - hs, -depth), (cx + hl, cy + hs, g_top + (7.8 if gates else 1.0 if rail else 0)), b.name, ang)
    if anchor and saved is not None:
        _restore_anchor(b, saved)


def _restore_anchor(b, a):
    """Put back an anchor saved from b._anchor (Three local (x, g, z)) for the builders' later geometry / collision."""
    set_anchor(b, a[0], -a[2], a[1])


def export_a(lid, name, fn, base='absolute', dists=(1500, 7000), footprint=None, extra=None, anchored=True):
    """export_landmark (with a group tag while GROUP is set) and the site frame from layout_sil_a.json."""
    s, o, h = site(lid)
    ex = {'group': GROUP} if GROUP else {}
    if base == 'absolute' and anchored:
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
    g = main['g']
    sea = np.array([-1.0, 0.0])
    block(b, main['poly'], g, 17.5, lod, wall='palace', ts=(7.5, 13.0), parapet=1.4, roof_h=3.2, plinth=4.5,
          courses=(4.5, 11.0), pilasters=7.5, chim=9.0, cols=[(4.5, 11.0, 3.75), (11.0, 16.8, 3.75)],
          bays=dict(sea_dir=sea, cols=(6, g + 4.5, g + 17.0), min_len=30.0))
    fronts = []
    for p in pav:
        set_anchor(b, *np.mean(np.array(p['poly']), axis=0), p['g'])
        cx, cy, ang, hl, hs, top = block(b, p['poly'], p['g'], 7.0, lod, wall='palace', ts=(7.5, 13.0), parapet=0,
                                         roof_kind='none', plinth=1.5, meta=False, courses=(1.5,),
                                         cols=[(1.5, 7.0, 2.4)])
        tent_roof(anchored(b, 'lead'), simp(p['poly'], 0.8), p['g'] + 7.0, 4.2, eave=1.0 if lod < 2 else 0.4)
        if lod < 2:
            alem(b, cx, cy, p['g'] + 11.2, h=1.4, r=0.1)
        b.cbox((cx - hl - 1, cy - hs - 1, p['g'] - 4), (cx + hl + 1, cy + hs + 1, p['g'] + 11.2), ang)
        Pp, i = sea_side(p['poly'], sea)
        fronts.append((np.array(Pp[i]) + np.array(Pp[(i + 1) % len(Pp)])) / 2)
    if len(fronts) == 2:
        # quay (rıhtım) along the shore between the two sea pavilions, a sea gate in the middle (tahmin: 1.5 m MSL)
        A, B = fronts
        u = (B - A) / np.hypot(*(B - A))
        quay(b, A - u * 18, B + u * 18, 1.5, sea, lod, gates=1)
    return b


def build_ciragan(lod):
    """Çırağan Sarayı: the long marble palace (basement + 2 storeys, parapet, low roof behind it), the marble bridge
    over Çırağan Caddesi to the Yıldız park (Geçidi) and the high garden wall along the street."""
    s, o, h = site('ciragan_sarayi')
    b = Build('ciragan_sarayi', 'Çırağan Sarayı', lod)
    main, gate = s['buildings']
    set_anchor(b, *np.mean(np.array(main['poly']), axis=0), main['g'])
    sea = np.array([0.42, -0.91])       # the sea facade faces SE (OSM outline: three edges, the long 122 m one is the street)
    gm = main['g']
    block(b, main['poly'], gm, 19.0, lod, wall='palace', ts=(6.0, 15.0), parapet=1.5, roof_h=3.5, plinth=4.0,
          courses=(4.0, 11.5), pilasters=6.0, chim=10.0, cols=[(4.0, 11.5, 3.0), (11.5, 18.3, 3.0)],
          bays=dict(sea_dir=sea, cols=(8, gm + 4.0, gm + 19.0), min_len=30.0))
    # the marble quay in front of the sea facade with three sea gates (Çırağan's famous gates, 1.5 m MSL tahmin)
    cx, cy, ang, hl, hs = obb(main['poly'])
    u = np.array([math.cos(ang), math.sin(ang)])
    v = np.array([-u[1], u[0]])
    if hs > hl:
        u, v, hl, hs = v, -u, hs, hl
    if float(np.dot(v, sea)) < 0:
        v = -v
    c = np.array([cx, cy]) + v * (hs + 2.5)
    quay(b, c - u * (hl + 10), c + u * (hl + 10), 1.5, sea, lod, gates=3)
    # bridge: deck slab spanning the street (underside ≈ 6 m over the road), parapets
    g = gate['g']
    gx, gy = np.mean(np.array(gate['poly']), axis=0)
    set_anchor(b, gx, gy, g)
    P = simp(gate['poly'], 0.5)
    extrude(anchored(b, 'white' if lod < 2 else 'palace'), P, g + 6.0, g + 9.5, 4, 4, top=True, bottom=True)
    if lod < 2:
        ring_wall(anchored(b, 'white'), P, g + 9.5, g + 10.7, 0.4)
    if b.meta:
        cx, cy, ang, hl, hs = obb(P)
        b.meta.box((cx - hl, cy - hs, g + 6.0), (cx + hl, cy + hs, g + 10.7), b.name, ang)
    # garden wall along Çırağan Caddesi (≈ 7 m, tahmin), each vertex on its own ground
    w = s['wall'] if lod == 0 else simplify_line(s['wall'], 3.0)
    ribbon_wall(b, 'white' if lod < 2 else 'palace', w, 7.0, 1.4)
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
    sea = np.array([-1.0, 0.0])
    facade_bays(b, O, g, g - 4.0, H, lod, sea_dir=sea, wall='cream', ts=(8.0, 11.0), pediment=3.5, min_len=50.0,
                side=False)
    if lod < 2:
        colonnade(anchored(b, 'stone_plain'), O, g + 5.5, g + H - 0.7, 4.0, r=0.3, lod=lod)
    if lod < 2:
        extrude(anchored(b, 'stone_plain'), offset_poly(O, 0.45), g + H - 0.7, g + H, 4, 4, top=False, bottom=False)   # no cap: it would close the courtyard
        ring_roof(anchored(b, 'rooftile'), offset_poly(O, 0.6), offset_poly(I, -0.6), g + H, 5.0)
    else:
        from lmkit import polygon_hole
        polygon_hole(anchored(b, 'rooftile'), O, I[::-1], g + H)
    # towers at the two ends of the sea (west) facade
    P, i = sea_side(O, np.array([-1.0, 0.0]))
    ends = [np.array(P[i]), np.array(P[(i + 1) % len(P)])]
    # square shaft to 29 m, an octagonal belvedere stage with arched openings to 34 m, a tall lead cone to ≈46 m + alem
    a = 5.0
    for e in ends:
        inward = np.array([cx, cy]) - e
        inward /= np.hypot(*inward)
        c = e + inward * (a * 0.9)
        nt = {0: 16, 1: 8, 2: 4}[lod]
        sq = [(c[0] - a, c[1] - a), (c[0] + a, c[1] - a), (c[0] + a, c[1] + a), (c[0] - a, c[1] + a)]
        extrude(anchored(b, 'cream'), sq, g - 4.0, g + 29.0, 8.0, 11.0, top=False, v0=g)
        top = g + 29.0
        if lod < 2:
            S = anchored(b, 'stone_plain')
            facade_detail(b, sq, g, lod, z0=g, z1=g + 28.3, courses=(5.5, 11.0, 17.5, 23.5), bay=3.3)
            extrude(S, offset_poly(sq, 0.5), g + 28.2, g + 29.4, 4, 4, top=True, bottom=True)
            if lod == 0:
                balustrade(S, offset_poly(sq, 0.3), g + 29.4, 1.0, step=1.1)
            oc = ring(a * 0.82, 8, a0=math.pi / 8, c=(c[0], c[1]))
            extrude(anchored(b, 'cream'), [tuple(p[:2]) for p in oc], g + 29.4, g + 34.0, 4.0, 4.6, top=False, v0=g + 29.4)
            if lod == 0:
                colonnade(S, [tuple(p[:2]) for p in oc], g + 29.4, g + 34.0, 2.0, r=0.22, sides=6, skip_short=0)
            extrude(S, offset_poly([tuple(p[:2]) for p in oc], 0.4), g + 34.0, g + 34.6, 4, 4, top=True, bottom=True)
            top = g + 34.6
        cone(anchored(b, 'lead' if lod < 2 else 'rooftile'), (c[0], c[1], top), a * (0.9 if lod < 2 else 1.05), 12.0, n=nt, u_turns=4, smooth=lod < 2)
        if lod < 2:
            alem(b, c[0], c[1], top + 11.8, h=2.4, r=0.14)
        b.ccap((c[0], c[1], g - 4.0), (c[0], c[1], top + 12.0), a * 1.3, solid=True)
    # the quay along the Boğaz front (1.2 m MSL, tahmin) with the landing gate
    A, B = np.array(P[i]), np.array(P[(i + 1) % len(P)])
    u = (B - A) / np.hypot(*(B - A))
    nrm = np.array([u[1], -u[0]])
    quay(b, A + nrm * 3.0 - u * 25, B + nrm * 3.0 + u * 25, 1.2, sea, lod, gates=1)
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
    # the OSM castle outline (≈23 × 22 m) = the inner ward: its walls 13 m (tahmin) round the 25 m keep (≈11 m square,
    # tahmin from photos) standing in the middle; crenellations on both
    R = anchored(b, 'rubble')
    if lod < 2:
        for tol in (0.6 if lod == 0 else 1.2, 1.5, 2.5, 4.0):        # no inverted inner edges at the rounded corners
            P = ccw(simp(k['poly'], tol))
            Qi = offset_poly(P, -2.0)
            n_ = len(P)
            if all(np.dot(np.subtract(P[(q + 1) % n_], P[q]), np.subtract(Qi[(q + 1) % n_], Qi[q])) > 0 for q in range(n_)):
                break
        ring_wall(R, P, g - 4.0, g + 13.0, 2.0)
        R.polygon([(p[0], p[1], g + 0.5) for p in ccw(P)])
    else:
        extrude(R, P, g - 4.0, g + 13.0, 4, 4, top=True)
    u = np.array([math.cos(ang), math.sin(ang)])
    v = np.array([-u[1], u[0]])
    kq = [tuple(np.array([cx, cy]) + u * sx * 5.5 + v * sy * 5.5) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    extrude(R, kq, g - 4.0, g + 25.0, 4, 4, top=True)
    if lod < 2:
        extrude(anchored(b, 'stone_plain'), offset_poly(kq, 0.35), g + 24.2, g + 24.7, 4, 4, top=False, bottom=True)
    if lod == 0:
        merlons_on(R, offset_poly(kq, -0.4), g + 25.0, w=0.9, gap=0.9)
        for a_, d_, n_, L_ in _edges(ccw(kq)):          # corbel course under the keep's parapet
            for q in range(int(L_ // 0.9)):
                p_ = a_ + d_ * ((q + 0.5) * L_ / int(L_ // 0.9)) + n_ * 0.2
                R.obox(V(p_[0], p_[1], g + 23.6), V(-d_[0], -d_[1], 0), V(n_[0], n_[1], 0), V(0, 0, 1), 0.2, 0.25, 0.35,
                       faces='xXYz')
        merlons_on(R, offset_poly(P, -0.5), g + 13.0)
    if b.meta:
        b.meta.box((cx - hl, cy - hs, g - 4.0), (cx + hl, cy + hs, g + 14.1), b.name, ang)
        b.meta.box((cx - 5.5, cy - 5.5, g - 4.0), (cx + 5.5, cy + 5.5, g + 26.1), b.name, ang)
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
        n = {0: 32, 1: 12, 2: 6}[lod]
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
          courses=(3.0, 8.5), pilasters=4.5, cols=[(3.0, 8.5, 2.25), (8.5, 13.3, 2.25)], chim=6.0)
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
        # horseshoe double stair: a landing at the first-floor door (3 m), two curving flights of 14 steps down to the
        # garden, balustrades on both
        m = a + d * (L / 2)
        S = b['stone_plain']
        S.obox(V(*(m + nrm * 1.6), 1.5), V(-d[0], -d[1], 0), V(nrm[0], nrm[1], 0), V(0, 0, 1), 2.4, 1.6, 1.5, faces='xXyYZ')
        if lod == 0:
            balustrade(S, [tuple(m + nrm * 3.1 - d * 2.3), tuple(m + nrm * 3.1 + d * 2.3)], 3.0, 1.0, step=0.5,
                       closed=False, post=0.08)
        for sg in (-1, 1):
            ns = 14 if lod == 0 else 5
            for k in range(ns):
                t = (k + 0.5) / ns
                ang = t * math.pi * 0.55
                p = m + d * (sg * (2.4 + 4.2 * math.sin(ang))) + nrm * (1.6 + 4.6 * (1 - math.cos(ang)) + 1.2 * t)
                tan = d * (sg * math.cos(ang)) + nrm * math.sin(ang)
                tan /= np.hypot(*tan)
                zt = 3.0 * (1 - t)
                S.obox(V(p[0], p[1], zt / 2 - 0.3), V(tan[0], tan[1], 0), V(-tan[1], tan[0], 0), V(0, 0, 1),
                       0.55 if lod == 0 else 1.3, 1.1, zt / 2 + 0.3, faces='xXyYZ')
        # pool between the flights, quay with an iron railing along the shore (tahmin)
        if lod == 0:
            pc = m + nrm * 6.0
            S.cylinder((pc[0], pc[1], -0.3), 1.8, 0.8, sides=16)
    P2, j = sea_side(P, np.array([-1.0, 0.0]))
    A, B = np.array(P2[j]), np.array(P2[(j + 1) % len(P2)])
    u = (B - A) / np.hypot(*(B - A))
    quay(b, A + nrm * 11.0 - u * 25, B + nrm * 11.0 + u * 25, -0.4, np.array([-1.0, 0.0]), lod, gates=0, anchor=False)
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
# ================================================================================================ group 2: Üsküdar / Galata
def courtyard(b, O, I, z0, E, lod, wall='cream', ts=(8.0, 11.0), roof='rooftile', roof_h=5.0, v0=None):
    """Courtyard block: outer walls on O, courtyard walls on I (same vertex count, I inside O), eaves at E, a ridged
    ring roof (LOD0/1) or a flat ring (LOD2)."""
    v0 = z0 if v0 is None else v0
    extrude(anchored(b, wall), O, z0, E, ts[0], ts[1], top=False, v0=v0)
    W = anchored(b, wall)
    n = len(I)
    per = 0.0
    for i in range(n):
        a, c = I[(i + 1) % n], I[i]
        L = math.dist(a, c)
        W.quad((a[0], a[1], z0), (c[0], c[1], z0), (c[0], c[1], E), (a[0], a[1], E),
               uv=[(per / ts[0], (z0 - v0) / ts[1]), ((per + L) / ts[0], (z0 - v0) / ts[1]), ((per + L) / ts[0], (E - v0) / ts[1]),
                   (per / ts[0], (E - v0) / ts[1])])
        per += L
    if lod < 2:
        extrude(anchored(b, 'stone_plain'), offset_poly(O, 0.45), E - 0.7, E, 4, 4, top=False, bottom=False)   # no cap: it would close the courtyard
        ring_roof(anchored(b, roof), offset_poly(O, 0.6), offset_poly(I, -0.6), E, roof_h)
    else:
        from lmkit import polygon_hole
        polygon_hole(anchored(b, roof), O, I[::-1], E)


def build_selimiye(lod):
    """Selimiye Kışlası: the 4-wing courtyard barracks (≈200 × 267 m, OSM: two ways → their minimum rectangle), cream
    walls under red tile ridged roofs, the sea (west) facade 3 storeys on a basement, the east wing 2 storeys on the
    higher ground (one eaves level over the slope), the four corner towers (added 1842–50) rising above the roofs with
    pyramidal lead roofs and slender spires; a pedimented centre bay on the sea facade."""
    s, o, h = site('selimiye_kislasi')
    b = Build('selimiye_kislasi', 'Selimiye Kışlası', lod)
    C = [tuple(c[:2]) for c in s['corners']]
    gs = [c[2] for c in s['corners']]
    O = ccw(C)
    gmin = min(gs)
    E = round(float(np.mean(gs)) + 17.0, 1)          # eaves: ≈24 m over the lowest corner, ≈10 m over the highest
    depth = 24.0                                     # wing depth (OSM north wing 25 m)
    I = offset_poly(O, -depth)
    cx, cy = np.mean(np.array(O), axis=0)
    set_anchor(b, cx, cy, float(np.mean(gs)))
    z0 = gmin - 4.0
    courtyard(b, O, I, z0, E, lod, v0=gmin)
    facade_detail(b, O, gmin, lod, z0=gmin, z1=E - 0.7, courses=(E - gmin - 12.0, E - gmin - 6.5), bay=8.0)
    sea = np.array([-1.0, 0.0])
    facade_bays(b, O, gmin, z0, E - gmin, lod, sea_dir=sea, wall='cream', ts=(8.0, 11.0), pediment=4.0, min_len=150.0,
                side=False)
    if lod < 2:
        colonnade(anchored(b, 'stone_plain'), O, E - 12.0, E - 0.7, 5.0, r=0.3, lod=lod)
    # corner towers: 16 m square (tahmin), to E + 13, a pyramidal lead roof 6 m + a slender spire 7.5 m
    a = 8.0
    roofk = 'lead' if lod < 2 else 'rooftile'
    for k_, ((px, py), gc) in enumerate(zip(C, gs)):
        # square aligned with the wings: corner + (a − 1.2) along both wing directions (projecting 1.2 m)
        p_ = np.array([px, py])
        e1 = np.array(C[(k_ + 1) % 4]) - p_
        e2 = np.array(C[k_ - 1]) - p_
        e1 /= np.hypot(*e1)
        e2 /= np.hypot(*e2)
        c = p_ + (e1 + e2) * (a - 1.2)
        set_anchor(b, c[0], c[1], gc)
        sq = ccw([tuple(c + e1 * sx * a + e2 * sy * a) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
        T = E + 13.0
        extrude(anchored(b, 'cream'), sq, gc - 4.0, T, 8.0, 11.0, top=False, v0=gc)
        if lod < 2:
            facade_detail(b, sq, gc, lod, z0=gc, z1=T - 0.7, courses=(T - gc - 6.0, T - gc - 12.0), bay=5.3)
            extrude(anchored(b, 'stone_plain'), offset_poly(sq, 0.5), T - 0.8, T + 0.3, 4, 4, top=False, bottom=True)
        hip_roof(anchored(b, roofk), offset_poly(sq, 0.6), T, 6.0)
        cone(anchored(b, roofk), (c[0], c[1], T + 5.5), 0.9, 7.5, n=8 if lod < 2 else 4)
        if lod < 2:
            alem(b, c[0], c[1], T + 12.9, h=1.8, r=0.1)
        b.ccap((c[0], c[1], gc - 4.0), (c[0], c[1], T + 13.0), a * 1.2, solid=True)
    set_anchor(b, cx, cy, float(np.mean(gs)))
    if b.meta:
        for k in range(4):
            p0, p1 = np.array(O[k]), np.array(O[(k + 1) % 4])
            L = float(np.hypot(*(p1 - p0)))
            d = (p1 - p0) / L
            nrm = np.array([d[1], -d[0]])
            m = (p0 + p1) / 2 - nrm * depth / 2
            b.meta.box((m[0] - L / 2, m[1] - depth / 2, z0), (m[0] + L / 2, m[1] + depth / 2, E + 5.0), b.name,
                       math.atan2(d[1], d[0]))
    return b


def _gp_block(b, B, H, lod, wall, ts=(6.0, 6.0), **kw):
    set_anchor(b, *np.mean(np.array(B['poly']), axis=0), B['g'])
    return block(b, B['poly'], B['g'], H, lod, wall=wall, ts=ts, **kw)


def _clock_faces(b, P, z, half=1.2):
    """Square white clock faces centred on each edge of the outline P at height z (LOD0/1)."""
    for a_, d_, n_, L_ in _edges(ccw(P)):
        p = a_ + d_ * (L_ / 2) + n_ * 0.08
        anchored(b, 'whitewash').obox(V(p[0], p[1], z), V(-d_[0], -d_[1], 0), V(n_[0], n_[1], 0), V(0, 0, 1), half, 0.06,
                                      half, faces='Y')


def build_galataport(lod):
    """Galataport (Karaköy–Salıpazarı quay): the historic and new buildings over the underground cruise terminal.
    Paket Postanesi (1907–11): long 4-storey stone block, dark mansard, corner cupolas; Galata (Karaköy) Yolcu Salonu
    (1937–40): 2-storey hall with its clock tower; the Antrepo; İstanbul Modern (2023): white block with vertical fins;
    Tophane Saat Kulesi (1847–48): small square clock tower with a pointed lead cap; the low new blocks: 2 storeys,
    flat roofs."""
    s, o, h = site('galataport')
    b = Build('galataport', 'Galataport', lod)
    sea = np.array([0.7, -0.7])
    for B in s['buildings']:
        r = B['role']
        g = B['g']
        if r == 'paket':
            cx, cy, ang, hl, hs, top = _gp_block(b, B, 18.0, lod, 'palace', ts=(6.0, 13.0), parapet=0.0, roof_kind='mansard',
                                                 roof_h=5.5, plinth=1.5, courses=(4.5, 9.0, 13.5), pilasters=6.0,
                                                 cols=[(1.5, 4.5, 3.0)], chim=12.0, meta=False)
            # corner cupolas: square drum + lead dome + finial over the four outermost convex corners of the outline
            # (inset along the corner bisector so the drum stands on the walls below)
            Pc = ccw(simp(B['poly'], 3.0))
            ctr = np.mean(np.array(Pc), axis=0)
            corners = []
            for q_ in range(len(Pc)):
                a_, c_, e_ = np.array(Pc[q_ - 1]), np.array(Pc[q_]), np.array(Pc[(q_ + 1) % len(Pc)])
                d0, d1 = (c_ - a_) / np.hypot(*(c_ - a_)), (e_ - c_) / np.hypot(*(e_ - c_))
                if d0[0] * d1[1] - d0[1] * d1[0] > 0.3:             # convex, not a near-straight vertex
                    bis = (d1 - d0) / max(np.hypot(*(d1 - d0)), 1e-6)
                    corners.append((float(np.hypot(*(c_ - ctr))), c_ + bis * 5.5, d1))
            for _, c, u in sorted(corners, key=lambda t: -t[0])[:4]:
                v = np.array([-u[1], u[0]])
                q = [tuple(c + u * px * 3.8 + v * py * 3.8) for px, py in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
                extrude(anchored(b, 'palace'), q, g + 17.0, g + 22.5, 6.0, 13.0, top=False, v0=g + 17.0)
                dome(anchored(b, 'lead'), (c[0], c[1], g + 22.5), 4.2, 4.0, seg={0: 20, 1: 10, 2: 6}[lod],
                     rings_n={0: 6, 1: 3, 2: 2}[lod])
                if lod < 2:
                    alem(b, c[0], c[1], g + 26.4, h=1.5, r=0.1)
            if b.meta:
                b.meta.box((cx - hl, cy - hs, g - 4.0), (cx + hl, cy + hs, g + 23.5), b.name, ang)
        elif r == 'yolcu':
            cx, cy, ang, hl, hs, top = _gp_block(b, B, 12.0, lod, 'cream', ts=(8.0, 11.0), parapet=1.0, roof_kind='flat',
                                                 courses=(5.5,), pilasters=5.0, balusters=False)
            # clock tower (≈30 m, tahmin) on the land-side corner
            P = ccw(B['poly'])
            far = np.array(min(P, key=lambda p: float(np.dot(np.array(p), sea))))
            w = np.array([cx, cy]) - far
            c = far + w / np.hypot(*w) * 5.0
            u = np.array([math.cos(ang), math.sin(ang)])
            v = np.array([-u[1], u[0]])
            q = [tuple(c + u * px * 3.5 + v * py * 3.5) for px, py in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            extrude(anchored(b, 'cream'), q, g - 2.0, g + 30.0, 8.0, 11.0, top=False, v0=g)
            if lod < 2:
                _clock_faces(b, q, g + 26.5, 1.4)
                extrude(anchored(b, 'stone_plain'), offset_poly(q, 0.4), g + 29.6, g + 30.6, 4, 4, top=False, bottom=True)
            hip_roof(anchored(b, 'lead'), offset_poly(q, 0.3), g + 30.5, 3.0)
            b.cbox((c[0] - 3.5, c[1] - 3.5, g - 2.0), (c[0] + 3.5, c[1] + 3.5, g + 33.5), ang)
        elif r == 'antrepo':
            _gp_block(b, B, 15.0, lod, 'cream', ts=(8.0, 11.0), parapet=1.0, roof_kind='flat', courses=(5.0, 10.0), pilasters=6.0, balusters=False)
        elif r == 'modern':
            # İstanbul Modern: white volume (≈20 m, tahmin) with dense vertical fins and a flat roof
            _gp_block(b, B, 20.0, lod, 'whitewash' if lod < 2 else 'palace', ts=(4.0, 4.0), parapet=0.0, roof_kind='flat', cornice=False)
            if lod < 2:
                facade_detail(b, simp(B['poly'], 0.6), g, 0, z0=g + 4.0, z1=g + 20.0, bay=1.6 if lod == 0 else 4.0,
                              mat='stone_plain', depth=0.6, width=0.25)
        elif r == 'saat':
            P = ccw(simp(B['poly'], 0.3))
            cx, cy, ang, hl, hs = obb(P)
            set_anchor(b, cx, cy, g)
            extrude(anchored(b, 'cream'), P, g - 2.0, g + 16.0, 4.0, 4.0, top=False, v0=g)
            if lod < 2:
                facade_detail(b, P, g, lod, z0=g, z1=g + 15.3, courses=(4.0, 8.0, 12.0))
                extrude(anchored(b, 'stone_plain'), offset_poly(P, 0.4), g + 15.3, g + 16.3, 4, 4, top=False, bottom=True)
                _clock_faces(b, P, g + 13.8, 1.2)
            hip_roof(anchored(b, 'lead'), offset_poly(P, 0.4), g + 16.2, 5.0)
            if lod < 2:
                alem(b, cx, cy, g + 21.0, h=1.5, r=0.1)
            b.cbox((cx - hl, cy - hs, g - 2.0), (cx + hl, cy + hs, g + 21.5), ang)
        else:
            _gp_block(b, B, 10.0, lod, 'cream', ts=(8.0, 11.0), parapet=1.0, roof_kind='flat', courses=(5.0,),
                      pilasters=8.0, balusters=False)
    return b


def build_fener(lod):
    """Fener Rum Lisesi (Kırmızı Mektep, 1881–83, Konstantinos Dimadis): red-brick castle-like block on the slope over
    the Haliç, 6 levels, crenellated parapets, the central drum and dome (observatory) whose top is the OSM height 40 m
    over the downhill foot (terrain base: z = 0 at the lowest ground); round corner turrets (tahmin)."""
    s, o, h = site('fener_rum_lisesi')
    b = Build('fener_rum_lisesi', 'Fener Rum Lisesi', lod)
    P = ccw(simp(s['outline'], {0: 0.5, 1: 1.2, 2: 3.0}[lod]))
    up = s['g_max'] - s['g']                       # slope across the footprint (≈6 m)
    Htop = s.get('height') or 40.0
    H = 26.0                                       # parapet base over the downhill foot (6 levels on the slope, tahmin)
    extrude(anchored(b, 'brick'), P, -4.0, H, 5.0, 6.5, top=False, v0=0.0)
    cx, cy, ang, hl, hs = obb(P)
    if lod < 2:
        facade_detail(b, P, 0.0, lod, z0=0.0, z1=H - 0.6, courses=(up + 0.5, up + 6.5, up + 12.5), bay=4.0,
                      mat='brick_plain', depth=0.45, width=0.8)
        extrude(anchored(b, 'stone_plain'), offset_poly(P, 0.35), H - 0.6, H, 4, 4, top=False, bottom=True)
        ring_wall(anchored(b, 'brick_plain'), offset_poly(P, 0.2), H, H + 1.0, 0.4)
        if lod == 0:
            merlons_on(anchored(b, 'brick_plain'), offset_poly(P, 0.05), H + 1.0, t=0.5, w=0.9, gap=0.9, h=0.9)
    anchored(b, 'brick_plain' if lod < 2 else 'brick').polygon([(p[0], p[1], H - 0.05) for p in P])
    if lod < 2:
        # round corner turrets at the sharp convex corners (Ø4.6 m, to H + 4.5)
        n = len(P)
        sharp = []
        for i in range(n):
            a_, c_, e_ = np.array(P[i - 1]), np.array(P[i]), np.array(P[(i + 1) % n])
            d0, d1 = c_ - a_, e_ - c_
            if float(d0[0] * d1[1] - d0[1] * d1[0]) > 0 and min(np.hypot(*d0), np.hypot(*d1)) > 4.0:
                sharp.append(c_)
        nt = 12 if lod == 0 else 6
        for c_ in sorted(sharp, key=lambda p_: -float(np.hypot(p_[0] - cx, p_[1] - cy)))[:4]:
            inw = np.array([cx, cy]) - c_
            inw /= np.hypot(*inw)
            t = tuple(c_ + inw * 2.2)
            loft(anchored(b, 'brick'), [ring(2.3, nt, c=t), ring(2.3, nt, c=t)], [H - 3.0, H + 4.5], 5.0, 6.5, cap_top=True)
            if lod == 0:
                merlons_on(anchored(b, 'brick_plain'), ring(2.1, nt, c=t), H + 4.5, t=0.4, w=0.7, gap=0.5, h=0.8)
    # central drum + dome (top at the OSM height over the downhill foot)
    nd = {0: 24, 1: 12, 2: 8}[lod]
    # drum radius ≤ 7 m and inside the outline (re-entrant corners near the centre)
    dmin = min(abs((np.array(P[(q + 1) % len(P)]) - np.array(P[q]))[0] * (cy - P[q][1]) -
                   (np.array(P[(q + 1) % len(P)]) - np.array(P[q]))[1] * (cx - P[q][0])) /
               max(math.dist(P[q], P[(q + 1) % len(P)]), 1e-6) for q in range(len(P)))
    rd = max(4.0, min(7.0, dmin - 0.6))
    loft(anchored(b, 'brick'), [ring(rd, nd, c=(cx, cy)), ring(rd, nd, c=(cx, cy))], [H - 1.0, Htop - 6.5], 5.0, 6.5,
         cap_top=False, v0=0.0)
    if lod < 2:
        extrude(anchored(b, 'stone_plain'), offset_poly(ring(rd, nd, c=(cx, cy)), 0.4), Htop - 7.0, Htop - 6.3, 4, 4, top=False,
                bottom=True)
        colonnade(anchored(b, 'brick_plain'), ring(rd, nd, c=(cx, cy)), H + 1.0, Htop - 7.0, 1.9, r=0.28, skip_short=0, lod=lod)
    dome(anchored(b, 'lead'), (cx, cy, Htop - 6.5), rd + 0.2, 6.0, seg=nd, rings_n={0: 7, 1: 4, 2: 2}[lod])
    if lod < 2:
        alem(b, cx, cy, Htop - 0.5, h=1.6, r=0.1)
    if b.meta:
        b.meta.box((cx - hl, cy - hs, -4.0), (cx + hl, cy + hs, H + 1.0), b.name, ang)
    b.ccap((cx, cy, H), (cx, cy, Htop), rd + 0.2, solid=True)
    return b


G2 = {
    'selimiye_kislasi': lambda: export_a('selimiye_kislasi', 'Selimiye Kışlası', build_selimiye, dists=(1800, 8000)),
    'galataport': lambda: export_a('galataport', 'Galataport', build_galataport, dists=(1500, 6000)),
    'fener_rum_lisesi': lambda: export_a('fener_rum_lisesi', 'Fener Rum Lisesi', build_fener, base='terrain', dists=(1500, 7000),
                                         footprint=[tuple(p) for p in site('fener_rum_lisesi')[0]['outline']],
                                         extra={'minY': 0.0}),
}
# ================================================================================================ group 3: Tarihi Yarımada
def build_aya_irini(lod):
    """Aya İrini: brick basilica (OSM Simple-3D parts): the 15 m body, the two gabled cross arms (22 m), the main
    (east) dome Ø15 m on a drum with 20 windows to 35 m (published), the lower west dome (OSM 24 m → 26 m, tahmin), the
    atrium round its court (9 m, tahmin). Heights over the body's ground (the church stands in a hollow)."""
    s, o, h = site('aya_irini')
    b = Build('aya_irini', 'Aya İrini', lod)
    Pt = s['parts']
    g0 = Pt['base']['g']
    O = ccw(simp(s['outer'], {0: 0.5, 1: 1.2, 2: 2.5}[lod]))
    I = ccw(s['inner'])
    cx, cy = np.mean(np.array(O), axis=0)
    set_anchor(b, cx, cy, g0)
    # atrium + aisles: outline walls to 9 m, a lead roof ring round the court, the court walls facing inward
    extrude(anchored(b, 'brick_plain'), O, g0 - 6.0, g0 + 9.0, 5.0, 6.5, top=False, v0=g0)
    W = anchored(b, 'brick_plain')
    n = len(I)
    for i in range(n):
        a, c = I[(i + 1) % n], I[i]
        W.quad((a[0], a[1], g0 - 1.0), (c[0], c[1], g0 - 1.0), (c[0], c[1], g0 + 9.0), (a[0], a[1], g0 + 9.0), 5.0)
    from lmkit import polygon_hole
    polygon_hole(anchored(b, 'lead'), O, I[::-1], g0 + 9.0)
    # body (15 m) and the two gabled arms (22 m + 4 m roof)
    block(b, Pt['base']['poly'], g0, 15.0, lod, wall='brick', ts=(5.0, 6.5), parapet=0.0, roof_kind='flat', below=6.0,
          courses=(9.0,), meta=True, pilasters=4.2)
    # the apse on the east end: a half-round wall (r 7 m, tahmin) with a semi-dome
    Pb, i = sea_side(ccw(simp(Pt['base']['poly'], 1.0)), np.array([1.0, 0.0]))
    a, e = np.array(Pb[i]), np.array(Pb[(i + 1) % len(Pb)])
    d = (e - a) / np.hypot(*(e - a))
    nrm = np.array([d[1], -d[0]])
    m = (a + e) / 2
    na = {0: 12, 1: 6, 2: 4}[lod]
    ra = 7.0
    arc = [m + d * (ra * math.cos(t)) + nrm * (ra * math.sin(t)) for t in np.linspace(0, math.pi, na + 1)]
    apse = [tuple(p) for p in arc[::-1]]
    extrude(anchored(b, 'brick'), apse, g0 - 6.0, g0 + 12.0, 5.0, 6.5, top=False, v0=g0)
    L_ = anchored(b, 'lead')
    for k in range(na):
        t0, t1 = math.pi * k / na, math.pi * (k + 1) / na
        p0 = m + d * (ra * math.cos(t0)) + nrm * (ra * math.sin(t0))
        p1 = m + d * (ra * math.cos(t1)) + nrm * (ra * math.sin(t1))
        L_.tri((p1[0], p1[1], g0 + 12.0), (p0[0], p0[1], g0 + 12.0), (m[0], m[1], g0 + 15.0))
    if lod < 2:
        facade_detail(b, apse, g0, lod, z0=g0, z1=g0 + 11.5, courses=(6.0,), bay=3.0 if lod == 0 else None)
    for k in ('arm_w', 'arm_e'):
        block(b, Pt[k]['poly'], g0, 18.0, lod, wall='brick', ts=(5.0, 6.5), parapet=0.0, roof_kind='gable_hip', roof_h=4.0,
              below=-14.0, courses=(), meta=False, pilasters=3.5)
    # domes on windowed drums
    nd = {0: 28, 1: 14, 2: 8}[lod]
    for k, z_drum, r_d, rise, nwin in (('dome_e', 9.0, 7.5, 8.0, 20), ('dome_w', 2.5, 7.8, 5.5, 0)):
        P = np.array(Pt[k]['poly'])
        c = P.mean(axis=0)
        zb = g0 + 18.0
        loft(anchored(b, 'brick'), [ring(r_d + 0.4, nd, c=tuple(c)), ring(r_d + 0.4, nd, c=tuple(c))], [zb, zb + z_drum], 5.0, 6.5,
             cap_top=False, v0=g0)
        if lod < 2:
            extrude(anchored(b, 'stone_plain'), ring(r_d + 0.8, nd, c=tuple(c)), zb + z_drum - 0.4, zb + z_drum + 0.1, 4, 4,
                    top=True, bottom=False)
            if nwin:
                colonnade(anchored(b, 'brick_plain'), ring(r_d + 0.4, nwin, c=tuple(c)), zb + 0.8, zb + z_drum - 0.6,
                          2 * math.pi * (r_d + 0.4) / nwin, r=0.35, sides=6, skip_short=0, lod=lod)
        dome(anchored(b, 'lead'), (c[0], c[1], zb + z_drum + 0.1), r_d + 0.6, rise, seg=nd, rings_n={0: 7, 1: 4, 2: 2}[lod])
        b.ccap((c[0], c[1], zb), (c[0], c[1], zb + z_drum + rise), r_d + 0.6, solid=True)
    return b


def build_valens(lod):
    """Valens (Bozdoğan) Su Kemeri: the surviving aqueduct bridge along its OSM centreline. Top 63.3 m MSL at the
    western end falling 1:1000 eastward (published: top ≈63 m, max 29 m over the ground, slope 1:1000), piers 3.70 m
    along the line, spans ≈8 m (bays 11.9 m), ≈4.2 m wide; two arch tiers where the bridge is higher than 16 m;
    piers buried 9 m; bays whose top is < 2 m over the ground are left out (the conduit is underground there).
    Absolute heights, no ground anchors: the arches must not follow the street level."""
    s, o, h = site('valens')
    b = Build('valens', 'Valens Su Kemeri', lod)
    R = b['rubble']
    S_ = b['stone_plain'] if lod < 2 else b['rubble']
    W, PL, BAY = 4.2, 3.7, 11.9
    x_west = min(p[0] for L in s['lines'] for p in L)
    nseg = {0: 8, 1: 3, 2: 0}[lod]
    for L in s['lines']:
        A = np.array([p[:2] for p in L], float)
        G = np.array([p[2] for p in L], float)
        seg = np.hypot(*(A[1:] - A[:-1]).T)
        cum = np.concatenate([[0.0], np.cumsum(seg)])
        tot = float(cum[-1])
        nb = max(1, int(round(tot / BAY)))
        sp = np.linspace(0, tot, nb + 1)

        def at(t):
            x = np.interp(t, cum, A[:, 0])
            y = np.interp(t, cum, A[:, 1])
            return np.array([x, y])

        def ground(t0, t1):
            m = (cum >= t0) & (cum <= t1)
            return float(G[m].min()) if m.any() else float(np.interp((t0 + t1) / 2, cum, G))

        for i in range(nb):
            t0, t1 = sp[i], sp[i + 1]
            p0, p1 = at(t0), at(t1)
            d = (p1 - p0) / max(np.hypot(*(p1 - p0)), 1e-6)
            nrm = np.array([d[1], -d[0]])
            top = 63.3 - 0.001 * (float((p0[0] + p1[0]) / 2) - x_west)
            gb = ground(t0 - 2, t1 + 2)
            H = top - gb
            if H < 2.0:
                continue
            Lb = float(np.hypot(*(p1 - p0)))
            w = Lb - PL
            tiers = []
            if lod == 2 or nseg == 0 or H < 6.0:      # LOD2 / low bays: a solid wall
                tiers = []
            elif H > 16.0:
                zmid = top - H * 0.45
                tiers = [(gb - 9.0, zmid - 1.2 - w / 2, zmid), (zmid, top - 1.5 - w / 2, top)]
            else:
                tiers = [(gb - 9.0, max(gb - 1.0, top - 1.8 - w / 2), top)]
            if not tiers:
                c = (p0 + p1) / 2
                R.obox(V(c[0], c[1], (gb - 9.0 + top) / 2), V(-d[0], -d[1], 0), V(nrm[0], nrm[1], 0), V(0, 0, 1), Lb / 2, W / 2,
                       (top - gb + 9.0) / 2, faces='xXyYZ')
            # bay ends: close the pier where the neighbouring bay is missing (line ends, skipped bays)
            prev_open = i > 0 and (63.3 - 0.001 * (float(at(sp[i - 1])[0] + p0[0]) / 2 - x_west)) - ground(sp[i - 1] - 2, t0 + 2) >= 2.0
            next_open = i < nb - 1 and (63.3 - 0.001 * (float(p1[0] + at(sp[i + 2])[0]) / 2 - x_west)) - ground(t1 - 2, sp[i + 2] + 2) >= 2.0
            for pc, sg, is_open in ((p0, -1, prev_open), (p1, 1, next_open)):
                if is_open or not tiers:
                    continue
                f0, f1 = pc - nrm * (W / 2), pc + nrm * (W / 2)
                q = [(f0[0], f0[1], gb - 9.0), (f1[0], f1[1], gb - 9.0), (f1[0], f1[1], top), (f0[0], f0[1], top)]
                R.quad(*(q[::-1] if sg > 0 else q))
            for z_bot, z_s, z_top in tiers:
                # piers at both ends of the bay (each bay owns half of each pier)
                for pc, sg in ((p0, 1), (p1, -1)):
                    c = pc + d * (sg * PL / 4)
                    R.obox(V(c[0], c[1], (z_bot + z_top) / 2), V(-d[0], -d[1], 0), V(nrm[0], nrm[1], 0), V(0, 0, 1), PL / 4,
                           W / 2, (z_top - z_bot) / 2, faces='yY')
                a_, b_ = p0 + d * (PL / 2), p1 - d * (PL / 2)
                for pc in (a_, b_):      # the pier faces toward the opening (springing height only)
                    sg = 1 if pc is a_ else -1
                    f0, f1 = pc - nrm * (W / 2), pc + nrm * (W / 2)
                    q = [(f0[0], f0[1], z_bot), (f1[0], f1[1], z_bot), (f1[0], f1[1], z_s), (f0[0], f0[1], z_s)]
                    R.quad(*(q[::-1] if sg > 0 else q))   # facing the opening
                # arch: intrados + the two spandrel faces up to the tier top
                cm = (a_ + b_) / 2
                ts_ = np.linspace(math.pi, 0, nseg + 1)
                arc = [(cm + d * (w / 2 * math.cos(t)), z_s + w / 2 * math.sin(t)) for t in ts_]
                for (q0, z0), (q1, z1) in zip(arc[:-1], arc[1:]):
                    for side in (1, -1):
                        e0, e1 = q0 + nrm * (side * W / 2), q1 + nrm * (side * W / 2)
                        quad = [(e0[0], e0[1], z0), (e1[0], e1[1], z1), (e1[0], e1[1], z_top), (e0[0], e0[1], z_top)]
                        R.quad(*(quad if side > 0 else quad[::-1]))
                    i0, i1 = q0 - nrm * (W / 2), q0 + nrm * (W / 2)
                    j0, j1 = q1 - nrm * (W / 2), q1 + nrm * (W / 2)
                    R.quad((i0[0], i0[1], z0), (j0[0], j0[1], z1), (j1[0], j1[1], z1), (i1[0], i1[1], z0))   # faces down
                if z_top < top:                 # floor of the upper openings (LOD0/1)
                    e0, e1, e2, e3 = a_ - nrm * (W / 2), a_ + nrm * (W / 2), b_ + nrm * (W / 2), b_ - nrm * (W / 2)
                    R.quad((e0[0], e0[1], z_top), (e1[0], e1[1], z_top), (e2[0], e2[1], z_top), (e3[0], e3[1], z_top))
                if lod == 0 and z_top < top:    # string course between the tiers
                    S_.obox(V(cm[0], cm[1], z_top + 0.2), V(-d[0], -d[1], 0), V(nrm[0], nrm[1], 0), V(0, 0, 1), Lb / 2,
                            W / 2 + 0.25, 0.25, faces='yYZz')
            if tiers:
                f = [p0 - nrm * (W / 2), p0 + nrm * (W / 2), p1 + nrm * (W / 2), p1 - nrm * (W / 2)]
                S_.quad(*[(q[0], q[1], top) for q in f])   # f runs −nrm → +nrm → along d: faces up
            if b.meta:
                c = (p0 + p1) / 2
                b.meta.box((c[0] - Lb / 2, c[1] - W / 2, gb - 2.0), (c[0] + Lb / 2, c[1] + W / 2, top), b.name,
                           math.atan2(d[1], d[0]))
    return b


def build_sirkeci(lod):
    """Sirkeci Garı (1888–90, August Jasmund): the long station building (OSM 96 × 21 m) in banded stone, 2 storeys
    (≈12 m, tahmin); the entrance pavilion on the north side under a curved (barrel) roof, flanked by the two short
    clock towers (≈21 m, tahmin), end pavilions."""
    s, o, h = site('sirkeci_gari')
    b = Build('sirkeci_gari', 'Sirkeci Garı', lod)
    g = s['g']
    P = s['outline']
    set_anchor(b, *np.mean(np.array(P), axis=0), g)
    cx, cy, ang, hl, hs, top = block(b, P, g, 12.0, lod, wall='banded', ts=(5.0, 6.0), parapet=0.9, roof_kind='hip',
                                     roof_h=2.5, courses=(5.5,), pilasters=5.0, balusters=False,
                                     bays=dict(sea_dir=np.array([0.0, 1.0]), min_len=40.0, side=True))
    Ps = ccw(simp(P, 1.0))
    Pn, i = sea_side(Ps, np.array([0.0, 1.0]))
    a, e = np.array(Pn[i]), np.array(Pn[(i + 1) % len(Pn)])
    L = float(np.hypot(*(e - a)))
    d = (e - a) / L
    nrm = np.array([d[1], -d[0]])
    m = a + d * (L / 2)
    # entrance pavilion: 22 m wide, 4 m proud, 15 m, a barrel roof along its depth
    wp, dp = 22.0, 4.0
    q0, q1 = m - d * (wp / 2), m + d * (wp / 2)
    Q = ccw([tuple(q0 - nrm * 8.0), tuple(q1 - nrm * 8.0), tuple(q1 + nrm * dp), tuple(q0 + nrm * dp)])
    extrude(anchored(b, 'banded'), Q, g - 2.0, g + 15.0, 5.0, 6.0, top=False, v0=g)
    nb_ = {0: 10, 1: 5, 2: 2}[lod]
    Lr = anchored(b, 'lead')
    for k in range(nb_):
        t0, t1 = math.pi * k / nb_, math.pi * (k + 1) / nb_
        u0 = -math.cos(t0) * wp / 2
        u1 = -math.cos(t1) * wp / 2
        z0, z1 = g + 15.0 + 5.0 * math.sin(t0), g + 15.0 + 5.0 * math.sin(t1)
        A0, A1 = m + d * u0, m + d * u1
        f0, f1, b0, b1 = A0 + nrm * dp, A1 + nrm * dp, A0 - nrm * 8.0, A1 - nrm * 8.0
        Lr.quad((f0[0], f0[1], z0), (f1[0], f1[1], z1), (b1[0], b1[1], z1), (b0[0], b0[1], z0))
    if lod < 2:
        S = anchored(b, 'banded')
        for zf in (dp, -8.0):           # the two lunette end walls under the barrel
            arc = [m + d * (-math.cos(t) * wp / 2) + nrm * zf for t in np.linspace(0, math.pi, nb_ + 1)]
            zz = [g + 15.0 + 5.0 * math.sin(t) for t in np.linspace(0, math.pi, nb_ + 1)]
            mid = m + nrm * zf
            for (p0_, z0_), (p1_, z1_) in zip(list(zip(arc, zz))[:-1], list(zip(arc, zz))[1:]):
                tri_ = [(mid[0], mid[1], g + 15.0), (p0_[0], p0_[1], z0_), (p1_[0], p1_[1], z1_)]
                S.tri(*(tri_[::-1] if zf > 0 else tri_))   # vertical: a fan (polygon() triangulates in plan)
    # the two clock towers flanking the pavilion (5.5 m square, to 21 m, pyramid caps)
    for sg in (-1, 1):
        c = m + d * (sg * (wp / 2 + 2.75)) + nrm * (dp - 2.0)
        q = [tuple(c + d * px * 2.75 + nrm * py * 2.75) for px, py in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        extrude(anchored(b, 'banded'), q, g - 2.0, g + 21.0, 5.0, 6.0, top=False, v0=g)
        if lod < 2:
            _clock_faces(b, q, g + 18.5, 1.1)
            extrude(anchored(b, 'stone_plain'), offset_poly(q, 0.35), g + 20.6, g + 21.3, 4, 4, top=False, bottom=False)
        hip_roof(anchored(b, 'lead'), offset_poly(q, 0.3), g + 21.2, 4.0)
        b.cbox((c[0] - 2.75, c[1] - 2.75, g - 2.0), (c[0] + 2.75, c[1] + 2.75, g + 25.2), math.atan2(d[1], d[0]))
    return b


def build_ahirkapi(lod):
    """Ahırkapı Feneri (1857): 26 m masonry tower (published), square base with a balcony, slightly conical white shaft
    with a black band, corbelled gallery, glazed lantern and cap; keeper's house next to it; the light flashes white
    every 6 s (period 6 s, duty 0.1)."""
    s, o, h = site('ahirkapi_feneri')
    b = Build('ahirkapi_feneri', 'Ahırkapı Feneri', lod)
    t, hs_ = s['tower'], s['house']
    g = t['g']
    c = np.mean(np.array(t['poly']), axis=0)
    set_anchor(b, c[0], c[1], g)
    n = {0: 20, 1: 10, 2: 6}[lod]
    Wt = anchored(b, 'whitewash')
    q = [tuple(c + np.array([px, py]) * 2.6) for px, py in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    extrude(Wt, q, g - 2.0, g + 5.0, 4.0, 4.0, top=True)
    if lod < 2:
        balustrade(anchored(b, 'stone_plain'), offset_poly(q, -0.1), g + 5.0, 0.9, step=0.6 if lod == 0 else 1.5, post=0.07)
    zb = g + 5.0
    loft(Wt, [ring(2.1, n, c=tuple(c)), ring(1.7, n, c=tuple(c))], [zb, g + 22.0], 4.0, 4.0, cap_top=True)
    # black band round the middle of the shaft
    loft(anchored(b, 'lead'), [ring(1.98, n, c=tuple(c)), ring(1.91, n, c=tuple(c))], [g + 12.0, g + 15.0], 4.0, 4.0)
    if lod < 2:
        loft(Wt, [ring(1.75, n, c=tuple(c)), ring(2.6, n, c=tuple(c))], [g + 21.6, g + 22.4], 4.0, 4.0, cap_top=True)
        balustrade(anchored(b, 'lead'), ring(2.5, n, c=tuple(c)), g + 22.4, 1.0, step=0.5 if lod == 0 else 1.2, post=0.05)
    loft(anchored(b, 'glass' if lod < 2 else 'lead'), [ring(1.3, n, c=tuple(c)), ring(1.3, n, c=tuple(c))], [g + 22.0, g + 24.6],
         4.0, 4.0)
    cone(anchored(b, 'lead'), (c[0], c[1], g + 24.6), 1.6, 1.4, n=n)
    if lod < 2:
        alem(b, c[0], c[1], g + 25.6, h=0.5, r=0.06)
    b.ccap((c[0], c[1], g - 2.0), (c[0], c[1], g + 26.0), 2.6, solid=True)
    b.light((c[0], c[1], g + 23.5), '#fff4d6', size=3.0, period=6.0, duty=0.1, kind='nav')
    # keeper's house: 1 storey, tile roof
    set_anchor(b, *np.mean(np.array(hs_['poly']), axis=0), hs_['g'])
    block(b, hs_['poly'], hs_['g'], 4.5, lod, wall='whitewash', ts=(4.0, 4.0), parapet=0.0, roof='rooftile' if lod < 2 else 'lead',
          roof_kind='gable_hip', roof_h=2.2, below=2.0)
    return b


def build_beyazit(lod):
    """Beyazıt Kulesi (1828, Senekerim Balyan; 1849 the three octagonal floors; 1889 the 13 m iron pole): 85 m (OSM /
    TR Wikipedia). Stone shaft tapering to ≈48 m on a plinth (the OSM outline, Ø≈13 m, read as the base: the shaft
    Ø≈11 → 9 m), corbel ring, the watch room with 13 round-arched windows, three stepped octagonal floors with
    cornices, the iron pole (signal mast). Proportions tahmin."""
    s, o, h = site('beyazit_kulesi')
    b = Build('beyazit_kulesi', 'Beyazıt Kulesi', lod)
    t = s['tower']
    g = t['g']
    c = tuple(np.mean(np.array(t['poly']), axis=0))
    rp = math.sqrt(poly_area(t['poly']) / math.pi)     # OSM outline: the plinth
    r0 = min(rp, 5.4)
    set_anchor(b, c[0], c[1], g)
    n = {0: 26, 1: 13, 2: 8}[lod]
    Wt = anchored(b, 'whitewash')
    S = anchored(b, 'stone_plain')
    Htot = t['height'] or 85.0
    loft(Wt, [ring(r0 + 0.3, n, c=c), ring(r0 + 0.3, n, c=c), ring(r0 - 0.8, n, c=c)], [g - 3.0, g + 3.0, g + 48.0], 4.0, 4.0)
    loft(S if lod < 2 else Wt, [ring(rp, n, c=c), ring(rp, n, c=c)], [g - 2.0, g + 3.0], 4.0, 4.0, cap_top=True)
    if lod < 2:                         # string courses on the shaft
        for zc_, rc_ in ((g + 18.0, r0 - 0.05), (g + 33.0, r0 - 0.45)):
            loft(S, [ring(rc_, n, c=c), ring(rc_ + 0.25, n, c=c), ring(rc_ + 0.25, n, c=c), ring(rc_, n, c=c)],
                 [zc_ - 0.3, zc_ - 0.15, zc_ + 0.15, zc_ + 0.3], 4.0, 4.0)
    # corbel ring under the watch room
    loft(S if lod < 2 else Wt, [ring(r0 - 0.8, n, c=c), ring(r0 + 0.5, n, c=c)], [g + 48.0, g + 50.0], 4.0, 4.0)
    # watch room (13 round-arched windows): drum + cornice
    loft(Wt, [ring(r0 + 0.3, n, c=c), ring(r0 + 0.3, n, c=c)], [g + 50.0, g + 56.0], 4.0, 4.0, cap_top=True)
    if lod < 2:
        colonnade(S, ring(r0 + 0.3, 13, c=c), g + 50.4, g + 55.4, 2 * math.pi * (r0 + 0.3) / 13, r=0.3, sides=6, skip_short=0,
                  lod=lod)
        loft(S, [ring(r0 + 0.9, n, c=c), ring(r0 + 0.9, n, c=c)], [g + 55.6, g + 56.4], 4.0, 4.0, cap_top=True)
    # three stepped octagonal floors (1849)
    z = g + 56.4
    for k, (r, hh) in enumerate(((r0 - 1.4, 5.0), (r0 - 2.3, 4.5), (r0 - 3.1, 4.0))):
        oc = ring(r, 8, a0=math.pi / 8, c=c)
        extrude(Wt, oc, z, z + hh, 3.0, 3.0, top=True, v0=z)
        if lod < 2:
            extrude(S, offset_poly(oc, 0.4), z + hh - 0.4, z + hh + 0.15, 4, 4, top=True, bottom=False)
            if lod == 0:
                colonnade(S, oc, z + 0.4, z + hh - 0.5, 1.5, r=0.14, sides=4, skip_short=0)
        z += hh + 0.15
    cone(anchored(b, 'lead'), (c[0], c[1], z), max(r0 - 3.8, 1.2), 1.6, n=8)
    # iron signal pole to the full height
    zt = g + Htot
    anchored(b, 'lead').cylinder((c[0], c[1], z + 1.5), 0.22, zt - z - 1.5, sides=6 if lod < 2 else 4)
    if lod < 2:
        for zz in (zt - 9.0, zt - 4.0):
            anchored(b, 'lead').obox(V(c[0], c[1], zz), V(1, 0, 0), V(0, 1, 0), V(0, 0, 1), 1.4, 0.06, 0.06, faces='xXyYzZ')
    b.ccap((c[0], c[1], g - 3.0), (c[0], c[1], z), r0 + 0.3, solid=True)
    b.ccap((c[0], c[1], z), (c[0], c[1], zt), 0.4, solid=True)
    b.light((c[0], c[1], zt + 0.3), '#ff2a14', size=3.0, period=0)
    return b


G3 = {
    'aya_irini': lambda: export_a('aya_irini', 'Aya İrini', build_aya_irini, dists=(900, 4500)),
    'valens': lambda: export_a('valens', 'Valens Su Kemeri', build_valens, dists=(1500, 6000), anchored=False),
    'sirkeci_gari': lambda: export_a('sirkeci_gari', 'Sirkeci Garı', build_sirkeci, dists=(900, 4500)),
    'ahirkapi_feneri': lambda: export_a('ahirkapi_feneri', 'Ahırkapı Feneri', build_ahirkapi, dists=(800, 4000)),
    'beyazit_kulesi': lambda: export_a('beyazit_kulesi', 'Beyazıt Kulesi', build_beyazit, dists=(1500, 8000)),
}
LANDMARKS = {**G1, **G2, **G3}


def main():
    reset_scene()
    sa_mats()
    names = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else list(LANDMARKS)
    for n in names:
        LANDMARKS[n]()


if __name__ == '__main__':
    main()
