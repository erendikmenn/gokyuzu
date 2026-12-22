"""İstanbul monuments: towers, mosques, palaces, fortress, station, skyscrapers (parametric, OSM-placed).

Run:  blender -b -P blender/landmarks_ist/monuments.py [-- galata_kulesi kiz_kulesi camlica_kulesi camlica_camii sultanahmet
      ayasofya suleymaniye yeni_cami haydarpasa rumeli_hisari topkapi dolmabahce skyline_levent skyline_atasehir skyline_west]
Outputs: assets/ist/landmarks/<id>{,_lod1,_lod2}.glb + <id>.json.  Frames / footprints / minaret positions:
blender/landmarks_ist/layout.json (tools/geo/landmarks_ist_layout.py, OSM + Copernicus DEM).

Placement: single buildings use base 'terrain' (model z = 0 at the lowest ground under the footprint; foundations reach
below); multi-building sites (Topkapı, Dolmabahçe, Rumeli Hisarı walls, skyscraper groups) use base 'absolute' with design
ground heights from the DEM and per-building ground anchors (_ANCHOR), re-snapped to the loaded terrain at runtime.

Public figures (sources in CONTRACTS-IST.md §6.L): Galata Kulesi 62.59 m to the roof tip (66.9 with the finial), Ø16.45 m,
gallery 51.65 m, roof 10.94 m (OSM); Kız Kulesi tower ≈30 m on its islet (OSM parts 17 / 25 m + flagpole 33 m);
Çamlıca Kulesi 369 m (203.5 m concrete + 165.5 m antenna), observation 148.5–153 m, restaurants 175.5–180 m;
Çamlıca Camii dome Ø34 m / 72 m, minarets 4 × 107.1 m (3 şerefe) + 2 × 90 m; Sultanahmet dome Ø23.5 m / 43 m,
4 semi-domes with exedrae, 6 minarets (4 × 64 m / 3 şerefe, 2 × 54 m / 2 şerefe); Ayasofya dome Ø31 m / 55.6 m, 82 × 73 m,
4 minarets ≈60 m; Süleymaniye dome Ø26.5 m / 53 m, 2 semi-domes, minarets 2 × 76 m (3 şerefe) + 2 × 56 m (2 şerefe);
Yeni Cami dome Ø17.5 m / 36 m, 2 minarets 52 m (3 şerefe); Rumeli Hisarı towers Ø23.3 / 23.3 / 26.7 m, 28 / 22 / 21 m;
Dolmabahçe Saat Kulesi 27 m. Skyscrapers: skyline.py (named towers with their own forms, CTBUH / Wikipedia heights).
Topkapı: palace buildings + Adalet Kulesi / Babüsselam / kitchens / Harem roofscape / courtyard trees + the Sur-ı Sultani
land wall, its towers, Bâb-ı Hümâyûn and the sea wall to Sarayburnu (OSM).
"""
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from istkit import (Build, export_landmark, LAYOUT, loft, ring, extrude, cone, dome, half_dome, minaret, mosque, alem,  # noqa: E402
                    gable_hip, obb, ccw, V, np, reset_scene, material, lin, mats, tx)

SITES = LAYOUT['sites']
SKY = LAYOUT.get('skyline', {})
DEG = math.pi / 180


def site(k):
    s = SITES[k]
    return s, (s['origin']['x'], s['origin']['z']), s['heading']


def circle_fp(r, n=8):
    return [(r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n)) for i in range(n)] + [(0.0, 0.0)]


def set_anchor(b, x, y, g):
    """Ground anchor (Three local: x, design ground, z) for the next vertices / collision primitives / lights."""
    a = (float(x), float(g), float(-y))
    for mb in b.mb.values():
        mb.anchor = a
    b._anchor = a
    if b.meta:
        b.meta.anchor = a


def anchored(b, key):
    """Mesh builder with the current anchor applied (created on demand)."""
    mb = b[key]
    mb.anchor = getattr(b, '_anchor', None)
    return mb


# ================================================================================================ Galata Kulesi
def build_galata(lod):
    b = Build('galata_kulesi', 'Galata Kulesi', lod)
    R = 8.23
    n = {0: 28, 1: 16, 2: 10}[lod]
    rb = b['rubble']
    # masonry shaft (slightly battered base)
    loft(rb, [ring(R + 0.5, n), ring(R, n), ring(R, n)], [-6.0, 6.0, 44.0], ts_u=4, ts_v=4, smooth=lod < 2)
    # upper storey with arched windows (restaurant / museum floors under the gallery)
    loft(b['wall'], [ring(R, n), ring(R, n)], [44.0, 50.8], u_turns=16 if lod < 2 else 8, ts_v=6.8, v0=44.0, smooth=lod < 2)
    if lod < 2:
        # corbelled cornice + gallery floor + parapet
        loft(b['stone_plain'], [ring(R, n), ring(R + 1.25, n)], [50.8, 51.65], 4, 4)
        b['stone_plain'].cylinder((0, 0, 51.4), R + 1.25, 0.25, sides=n, cap_top=True)
        loft(b['stone_plain'], [ring(R + 1.25, n), ring(R + 1.25, n)], [51.65, 52.75], 3, 1.2)
        loft(b['stone_plain'], [ring(R + 1.1, n), ring(R + 1.1, n)], [52.75, 51.65], 3, 1.2)
        # glazed wall of the top floor behind the gallery (the roof springs from it)
        loft(b['dark'], [ring(R - 0.6, n), ring(R - 0.6, n)], [51.65, 53.6], 4, 4)
    else:
        b['stone_plain'].cylinder((0, 0, 50.8), R + 1.1, 1.8, sides=n, cap_top=True)
    # conical roof (lead) + finial
    cone(b['lead'], (0, 0, 53.4 if lod < 2 else 52.6), R - 0.2, 62.59 - (53.4 if lod < 2 else 52.6), n=n, u_turns=4)
    if lod < 2:
        alem(b, 0, 0, 62.4, h=4.3, r=0.22)
    b.cbox((-R - 0.5, -R - 0.5, -6.0), (R + 0.5, R + 0.5, 50.8))
    b.cbox((-R - 1.3, -R - 1.3, 50.8), (R + 1.3, R + 1.3, 56.0))
    b.ccap((0, 0, 56.0), (0, 0, 62.6), 5.0, solid=True)
    b.ccap((0, 0, 62.6), (0, 0, 66.9), 0.6, solid=True)
    b.light((0, 0, 67.2), '#ff2a14', size=3.0, period=0)
    return b


# ================================================================================================ Kız Kulesi
def build_kiz(lod):
    s, o, h = site('kiz_kulesi')
    b = Build('kiz_kulesi', 'Kız Kulesi', lod)
    isl = s['islet']
    if isl:
        extrude(b['stone_plain'], [tuple(p) for p in isl], -3.0, 1.6, 4, 4, top=True)
        if b.meta:
            x0, y0 = np.min(np.array(isl), axis=0)
            x1, y1 = np.max(np.array(isl), axis=0)
            b.cbox((x0, y0, -3.0), (x1, y1, 1.6))
    for bl in s['buildings']:
        P = [tuple(p) for p in bl['poly']]
        H = bl['height'] or 6.0
        if bl['id'] in ('w398219280', 'w398210643'):
            continue                      # the tower is built below
        z1 = 1.6 + max(3.0, H - 3.5)
        extrude(b['white'], P, 1.0, z1, 4, 4, top=False)
        cx, cy, ang, hl, hs = obb(P)
        gable_hip(b['lead'], cx, cy, ang, hl + 0.3, hs + 0.3, z1, min(3.2, hs * 0.7))
        b.cbox((cx - hl, cy - hs, 1.0), (cx + hl, cy + hs, z1 + 3.0), yaw=ang)
    # tower: square shaft (OSM part 17 m) -> octagonal drum with windows -> lead dome -> lantern -> flagpole
    a = 3.2
    n = 8 if lod < 2 else 6
    extrude(b['white'], [(-a, -a), (a, -a), (a, a), (-a, a)], 0.0, 17.0, 4, 4, top=True)
    if lod < 2:
        b['stone_plain'].box((-a - 0.35, -a - 0.35, 16.6), (a + 0.35, a + 0.35, 17.2))
    loft(b['drum'], [ring(2.9, n, math.pi / n), ring(2.9, n, math.pi / n)], [17.0, 22.5], u_turns=n, ts_v=5.5, v0=17.0)
    dome(b['lead'], (0, 0, 22.5), 3.1, 3.6, seg=n * 2 if lod < 2 else n, rings_n=3 if lod < 2 else 2)
    if lod < 2:
        loft(b['white'], [ring(0.9, 8), ring(0.9, 8)], [25.8, 27.6], 2, 2)
        cone(b['lead'], (0, 0, 27.6), 1.1, 1.6, n=8)
        b['paint'].cylinder((0, 0, 29.0), 0.08, 4.0, sides=4)
    b.cbox((-a, -a, 0.0), (a, a, 22.5))
    b.ccap((0, 0, 22.5), (0, 0, 29.2), 3.0, solid=True)
    b.ccap((0, 0, 29.2), (0, 0, 33.0), 0.3, solid=True)
    b.light((0, 0, 27.0), '#fff4d6', size=3.0, period=3.0, duty=0.3, kind='nav')
    return b


def rail_band(mb, pts, z0, z1, closed=True, ts=2.0):
    """See-through railing (alpha-clipped 'rail' texture, double sided) along a 2D polyline."""
    n = len(pts)
    u = 0.0
    for i in range(n if closed else n - 1):
        (x0, y0), (x1, y1) = pts[i], pts[(i + 1) % n]
        L = math.hypot(x1 - x0, y1 - y0)
        mb.quad((x0, y0, z0), (x1, y1, z0), (x1, y1, z1), (x0, y0, z1),
                uv=[(u / ts, 0.0), ((u + L) / ts, 0.0), ((u + L) / ts, 1.0), (u / ts, 1.0)])
        u += L


# the _ty rebuild (group 'ty'): proportions measured on the Commons photo "Kız Kulesi Mars 2013" (Arild Vågen,
# CC BY-SA 3.0), scaled to the flagpole top (~31 m above the sea; balcony ~11.7 m, dome base ~17 m): a ~6.7 m square
# ashlar shaft to the balcony, a gallery with a railing, a white octagonal storey with small windows, a bell-shaped
# lead dome, a small railed lantern, a tall flagpole with the flag; low white annexes (eave 2.4-4.3 m) under red-tile hipped
# roofs on a railed stone quay ~1 m above the water. The OSM heights of the annex parts (10-15 m) are building:part
# guesses and would hide the shaft; w398303494 (8 x 8 m, 18 m) is the tower's own base block, built here as the shaft.
KIZ_TOWER_IDS = ('w398219280', 'w398210643', 'w398303494')
KIZ_DOME = [(3.15, 17.7), (3.25, 18.3), (3.05, 19.2), (2.8, 20.1), (2.0, 20.85), (1.2, 21.35)]   # bell: flared foot, waist


def build_kiz_ty(lod):
    s, o, h = site('kiz_kulesi')
    b = Build('kiz_kulesi_ty', 'Kız Kulesi', lod)
    rails = lod < 2
    quay = 1.0
    isl = s['islet']
    if isl:
        P = ccw([tuple(p) for p in isl])
        extrude(b['stone_plain'], P, -3.0, quay, 4, 4, top=True)
        if rails:
            rail_band(b['rail'], P, quay, quay + 1.1)
        if b.meta:
            x0, y0 = np.min(np.array(isl), axis=0)
            x1, y1 = np.max(np.array(isl), axis=0)
            b.cbox((x0, y0, -3.0), (x1, y1, quay))
    for bl in s['buildings']:
        if bl['id'] in KIZ_TOWER_IDS:
            continue
        P = [tuple(p) for p in bl['poly']]
        H = bl['height'] or 6.0
        eave = quay + (4.3 if H >= 12 else 3.2 if H >= 8 else 2.4)          # white plaster, one window row per band
        extrude(b['annex'], P, quay - 0.2, eave, 4, eave - quay, top=False, v0=quay)
        cx, cy, ang, hl, hs = obb(P)
        gable_hip(b['tile_red'], cx, cy, ang, hl + 0.45, hs + 0.45, eave, min(1.5, hs * 0.62))
        b.cbox((cx - hl, cy - hs, quay), (cx + hl, cy + hs, eave + 1.5), yaw=ang)
    a = 3.35
    n = 8 if lod < 2 else 6
    z_bal, z_drum, z_dome = 13.75, 14.05, 17.7          # photo: balcony ~13 m over the quay, dome springing ~16.5 m
    base = next((bl for bl in s['buildings'] if bl['id'] == 'w398210643'), None)
    yaw = obb([tuple(p) for p in base['poly']])[2] if base else 0.0                     # the shaft follows its OSM base
    cy_, sy_ = math.cos(yaw), math.sin(yaw)

    def sq(r):
        return [(x * cy_ - y * sy_, x * sy_ + y * cy_) for x, y in ((-r, -r), (r, -r), (r, r), (-r, r))]
    extrude(b['kiz_stone'], sq(a), 0.0, z_bal - 0.5, 4, 4, top=False)
    extrude(b['white'], sq(a + 0.3), z_bal - 0.5, z_bal - 0.2, 4, 4, top=False, bottom=True)        # cornice
    # the gallery: a square balcony slab 1.1 m out from the shaft on stone corbels, dark iron railing
    extrude(b['stone_plain'], sq(a + 1.1), z_bal - 0.2, z_drum, 4, 4, top=True, bottom=True)
    if lod == 0:
        for i in range(4):
            for f in (-0.6, 0.0, 0.6):
                cx, cy = (a + 0.55) * math.cos(i * math.pi / 2), (a + 0.55) * math.sin(i * math.pi / 2)
                tx_, ty_ = -math.sin(i * math.pi / 2) * f * a, math.cos(i * math.pi / 2) * f * a
                x, y = cx * cy_ - cy * sy_ + tx_ * cy_ - ty_ * sy_, cx * sy_ + cy * cy_ + tx_ * sy_ + ty_ * cy_
                b['stone_plain'].box((x - 0.3, y - 0.3, z_bal - 1.2), (x + 0.3, y + 0.3, z_bal - 0.2))
    if rails:
        rail_band(b['rail_dark'], sq(a + 1.0), z_drum, z_drum + 1.1)
    drum = ring(3.05, n, math.pi / n + yaw)
    loft(b['drum_w'], [drum, drum], [z_drum, z_dome - 0.45], u_turns=n, ts_v=z_dome - 0.45 - z_drum,
         v0=z_drum)
    lip = ring(3.45, n, math.pi / n + yaw)
    loft(b['white'], [lip, lip], [z_dome - 0.45, z_dome], cap_top=True, cap_bottom=True)
    seg = 16 if lod == 0 else 10 if lod == 1 else 6
    loft(b['lead'], [ring(r, seg) for r, _ in KIZ_DOME], [z for _, z in KIZ_DOME], u_turns=8, ts_v=2.0, cap_top=True,
         smooth=lod < 2)
    z_lan = KIZ_DOME[-1][1]
    if lod < 2:
        lan = ring(0.95, 8)
        loft(b['white'], [lan, lan], [z_lan, z_lan + 1.1], cap_top=True)
        rail_band(b['rail_dark'], ring(1.45, 12), z_lan, z_lan + 0.8)
        cone(b['lead'], (0, 0, z_lan + 1.1), 1.15, 0.9, n=8)
    pole0, pole1 = (z_lan + 1.8 if lod < 2 else z_lan), 33.5                  # photo: pole top ~32.5 m over the quay
    b['paint_w'].cylinder((0, 0, pole0), 0.13 if lod < 2 else 0.2, pole1 - pole0, sides=6 if lod < 2 else 4, r_top=0.07)
    if lod < 2:
        b['gold'].cylinder((0, 0, pole1), 0.18, 0.5, sides=6, r_top=0.0)
        fa, fb, fz0, fz1 = (-0.1, 0.0), (-3.3, 0.0), 28.4, 30.5
        b['red'].quad((fa[0], fa[1], fz0), (fb[0], fb[1], fz0), (fb[0], fb[1], fz1), (fa[0], fa[1], fz1))
        b['red'].quad((fb[0], fb[1], fz0), (fa[0], fa[1], fz0), (fa[0], fa[1], fz1), (fb[0], fb[1], fz1))
    b.cbox((-a, -a, 0.0), (a, a, z_dome), yaw=yaw)
    b.cbox((-(a + 1.1), -(a + 1.1), z_bal - 1.2), (a + 1.1, a + 1.1, z_drum + 1.1), yaw=yaw)   # gallery slab + railing
    b.ccap((0, 0, z_dome), (0, 0, z_lan + 1.8), 3.0, solid=True)
    b.ccap((0, 0, z_lan + 1.8), (0, 0, pole1), 0.3, solid=True)
    b.light((0, 0, z_lan + 2.3), '#fff4d6', size=3.0, period=3.0, duty=0.3, kind='nav')   # above the lantern cone
    return b


# ================================================================================================ Çamlıca Kulesi
# Küçük Çamlıca TV-Radyo Kulesi (Melike Altınışık Architects, 2020). Official table (camlicakule.istanbul via TR Wikipedia):
# 203.5 m concrete + 165.5 m steel antenna = 369 m (587 m ASL), 45 floors at 4.5 m, observation 148.5 / 153 m, restaurant
# 175.5–180 m. EN Wikipedia: elliptical core 13 × 16 m shrinking upward; two panoramic lifts in dark glazed slots on
# opposite faces from base to top; GFRC off-white panels; "staggered elliptical levels near the top" (the tulip bud) whose
# two halves bulge at different heights (no helical twist, no flared base: a plain shaft onto a low landscaped podium).
# Half-widths below: measured on side views (Commons) calibrated to the 203.5 m concrete top (±15 %).
TV_PROFILE = [(-8.0, 9.4), (0.0, 9.4), (35.0, 9.2), (38.0, 9.3), (40.0, 12.8), (55.0, 12.8), (56.5, 11.2), (58.0, 12.8),
              (72.0, 12.8), (74.0, 9.4), (80.0, 9.2), (92.0, 8.8), (105.0, 9.1), (115.0, 11.0), (128.0, 14.6),
              (140.0, 16.9), (150.0, 17.8), (160.0, 17.3), (170.0, 16.1), (178.0, 15.0), (185.0, 12.6), (190.0, 8.8),
              (196.0, 6.1), (200.0, 4.2), (203.5, 2.4)]
TV_BUD = (128.0, 197.0)          # floors with dark ribbon windows (observation / restaurant / technical): tvbud texture
TV_COLLAR = (40.0, 72.0)         # louvred technical drums
TV_ELLIPSE = 0.84                # minor / major half-axis (slots at the ends of the major axis, facing E and W)
TV_SHIFT = 5.0                   # the north half's bud sits 5 m higher than the south half's


def tv_half(z, north):
    """Half-width along the major axis at height z for one half of the tower (bud shifted up / down)."""
    zz = z - (TV_SHIFT if north else -TV_SHIFT) * float(np.clip((z - 110.0) / 30.0, 0.0, 1.0))
    zs, rs = [p[0] for p in TV_PROFILE], [p[1] for p in TV_PROFILE]
    return float(np.interp(min(zz, 203.5), zs, rs)) if z < 203.0 else TV_PROFILE[-1][1]


def build_camlica_tv(lod):
    b = Build('camlica_kulesi', 'Çamlıca Kulesi', lod)
    k = {0: 8, 1: 3, 2: 1}[lod]
    dl = 0.075                                     # slot half-angle (rad)
    prof = TV_PROFILE
    if lod == 1:
        prof = [p for p in TV_PROFILE if p[0] not in (-8.0, 35.0, 38.0, 56.5, 74.0, 80.0, 105.0, 160.0, 196.0)]
    elif lod == 2:
        prof = [p for p in TV_PROFILE if p[0] in (0.0, 38.0, 40.0, 72.0, 74.0, 92.0, 115.0, 150.0, 178.0, 190.0, 203.5)]
    # ring: E slot (edge S, recess, edge N), north half samples, W slot, south half samples
    angs = [(-dl, 'S', 1.0), (0.0, 'slot', 0.9), (dl, 'N', 1.0)]
    angs += [(dl + (math.pi - 2 * dl) * (i + 1) / (k + 1), 'N', 1.0) for i in range(k)]
    angs += [(math.pi - dl, 'N', 1.0), (math.pi, 'slot', 0.9), (math.pi + dl, 'S', 1.0)]
    angs += [(math.pi + dl + (math.pi - 2 * dl) * (i + 1) / (k + 1), 'S', 1.0) for i in range(k)]
    n = len(angs)

    def ring_pts(z):
        out = []
        for a, side, f in angs:
            if side == 'slot':
                r = 0.5 * (tv_half(z, True) + tv_half(z, False)) * f
            else:
                r = tv_half(z, side == 'N')
            out.append((r * math.cos(a), r * TV_ELLIPSE * math.sin(a), z))
        return out
    rings = [ring_pts(z) for z, _ in prof]
    dark = (0.16, 0.18, 0.2)
    for j in range(len(rings) - 1):
        za, zb = prof[j][0], prof[j + 1][0]
        zm = (za + zb) / 2
        key = 'tvbud' if (TV_BUD[0] <= zm <= TV_BUD[1] or TV_COLLAR[0] <= zm <= TV_COLLAR[1]) and lod < 2 else 'white'
        per = 0.0
        for i in range(n):
            i2 = (i + 1) % n
            p0, p1, q1, q0 = rings[j][i], rings[j][i2], rings[j + 1][i2], rings[j + 1][i]
            L = math.hypot(p1[0] - p0[0], p1[1] - p0[1])
            slot = angs[i][1] == 'slot' or angs[i2][1] == 'slot'
            col = dark if slot else None
            b['white' if slot else key].quad(p0, p1, q1, q0, uv=[(per / 6, za / 4.5), ((per + L) / 6, za / 4.5), ((per + L) / 6, zb / 4.5),
                                                                   (per / 6, zb / 4.5)], col=col)
            per += L
    b['white'].polygon(rings[-1])
    # low landscaped podium (foyer, café, exhibition) merged into the hill
    if lod < 2:
        pod = [(24.0 * math.cos(t), 19.0 * math.sin(t)) for t in np.linspace(0, 2 * math.pi, {0: 16, 1: 8}[lod] + 1)[:-1]]
        extrude(b['white'], pod, -4.0, 4.5, 6, 6, top=False)
        b['white'].polygon([(x, y, 4.5) for x, y in pod], col=(0.62, 0.7, 0.58))
    # steel antenna (dark grey): lattice cage on the lower part, five ring platforms, thin whip with red / white bands
    st = b['steel']
    sides = {0: 8, 1: 4, 2: 4}[lod]
    segs = [(203.0, 2.2), (250.0, 1.8), (250.0, 1.5), (345.0, 1.1), (345.0, 0.45), (369.0, 0.12)]
    for (za, ra), (zb, rbb) in zip(segs[::2], segs[1::2]):
        st.cylinder((0, 0, za), ra, zb - za, sides=sides, r_top=rbb, cap_top=True, smooth=False)
    if lod == 0:
        for f in (0.15, 0.32, 0.48, 0.64, 0.84):
            z = 203.5 + 165.5 * f
            st.cylinder((0, 0, z - 0.7), 3.2 if f < 0.7 else 2.4, 1.4, sides=sides, cap_top=True, cap_bottom=True, smooth=False)
    if lod < 2:
        for kk in range(3 if lod == 0 else 1):
            z = 350.0 + 6.0 * kk
            r = float(np.interp(z, [345.0, 369.0], [0.45, 0.12])) + 0.04
            b['red'].cylinder((0, 0, z), r, 3.0, sides=4 if lod else 6, r_top=r * 0.9, cap_top=False, smooth=False)
    # collision: capsules along the profile (grounded), the mast
    for (za, ra), (zb, rbb) in zip(TV_PROFILE[1:-1], TV_PROFILE[2:]):
        b.ccap((0, 0, za), (0, 0, zb), max(ra, rbb) + 0.5, solid=True)
    b.ccap((0, 0, 203.5), (0, 0, 369.0), 3.2, solid=True)
    b.cbox((-24.0, -19.0, -4.0), (24.0, 19.0, 4.5))
    for z in (369.5, 342.5, 309.5, 282.5, 228.5, 204.5):
        for ang in ((0.0,) if z > 360 else (0.0, math.pi)):
            r = 0.0 if z > 360 else 3.4
            b.light((r * math.cos(ang), r * math.sin(ang), z), '#ff2a14', size=7.0 if z > 360 else 5.0,
                    period=1.5 if z > 300 else 0, phase=0.0)
    return b


# ================================================================================================ mosques
def minaret_specs(s, r_tall=2.3, r_short=2.1):
    out = []
    Hmax = max(m[2] for m in s['minarets'])
    for x, y, H, sh in s['minarets']:
        out.append([x, y, H, sh, r_tall if H >= Hmax - 1 else r_short])
    return out


def spec_camlica(tymp=False):
    s, o, h = site('camlica_camii')
    M = minaret_specs(s, 2.6, 2.4)
    tall = [m for m in M if m[2] > 100]
    short = [m for m in M if m[2] < 100]
    hx = np.mean([abs(m[0]) for m in tall]) - 3.5
    hy = np.mean([abs(m[1]) for m in tall]) - 3.5
    cy_far = np.mean([m[1] for m in short])
    cw = abs(short[0][0] - short[1][0]) + 6
    court_near = -hy
    court_far = cy_far - 2.5
    return s, o, h, {
        'hall': [2 * hx, 2 * hy, 30.0, 0.0], 'dome': [34.0, 46.0, 8.5, 72.0], 'semis': ['+y', '-y', '+x', '-x'],
        'exedrae': {'+y': 3, '+x': 2, '-x': 2}, 'turrets': True, 'turret_r': 3.2,
        'corner_domes': [[sx * (hx - 9), sy * (hy - 9), 12.0, 30.5] for sx in (-1, 1) for sy in (-1, 1)],
        'court': [cw, abs(court_near - court_far), (court_near + court_far) / 2, 10.0, 7, 5],
        'minarets': M,
        # ?lm=ty variant: with exedra_fit the middle +y (qibla) exedra passes ~1.9 m beyond the hall wall and its skirt
        # would run down to the ground as a windowless tower over the qibla facade; stop it on the hall roof (30 m).
        # The live model has no tympana, so it is unchanged
        **({'skirt_floor': {'+y': 30.0}} if tymp else {}),
    }


def spec_sultanahmet():
    s, o, h = site('sultanahmet')
    M = minaret_specs(s, 2.05, 1.9)
    tall = [m for m in M if m[2] > 60]
    short = [m for m in M if m[2] < 60]
    hx = np.mean([abs(m[0]) for m in tall]) - 2.6
    hy = np.mean([abs(m[1]) for m in tall]) - 2.6
    cy_far = np.mean([m[1] for m in short]) - 1.5
    cw = abs(short[0][0] - short[1][0]) + 3
    return s, o, h, {
        'hall': [2 * hx, 2 * hy, 24.0, 0.0], 'dome': [23.5, 31.0, 5.5, 45.0], 'semis': ['+y', '-y', '+x', '-x'],
        'exedrae': {'+y': 3, '+x': 3, '-x': 3, '-y': 2}, 'turrets': True, 'turret_r': 2.6,
        'corner_domes': [[sx * (hx - 7), sy * (hy - 7), 9.0, 24.5] for sx in (-1, 1) for sy in (-1, 1)],
        'court': [cw, abs(-hy - cy_far), (-hy + cy_far) / 2, 9.0, 6, 5],
        'side_galleries': [[-hx - 7, -hx, -hy + 4, hy - 4, 9.0, 6], [hx, hx + 7, -hy + 4, hy - 4, 9.0, 6]],
        'minarets': M,
    }


def spec_suleymaniye():
    s, o, h = site('suleymaniye')
    M = minaret_specs(s, 2.1, 1.9)
    tall = [m for m in M if m[2] > 70]
    short = [m for m in M if m[2] < 70]
    # the four minarets stand at the courtyard corners; the prayer hall (58 × 58 m) is on the qibla side of it
    c_near = np.mean([m[1] for m in tall])
    c_far = np.mean([m[1] for m in short])
    cw = abs(tall[0][0] - tall[1][0]) - 3
    hall_d = 58.0
    hall_cy = c_near + 1.5 + hall_d / 2
    return s, o, h, {
        'hall': [58.0, hall_d, 26.0, hall_cy - 0.0 * hall_cy], 'dome': [27.0, 37.0, 5.5, 53.0], 'semis': ['+y', '-y'],
        'exedrae': {'+y': 2, '-y': 2}, 'turrets': True, 'turret_r': 2.4,
        'corner_domes': [[sx * 20.0, sy * 20.0, 10.0, 26.5] for sx in (-1, 1) for sy in (-1, 1)],
        'court': [cw, abs(c_near - c_far) - 1.0, (c_near + c_far) / 2, 9.0, 5, 6],
        'side_galleries': [[-37.0, -29.0, -26.0, 26.0, 10.0, 5], [29.0, 37.0, -26.0, 26.0, 10.0, 5]],
        'minarets': M,
    }


def spec_yeni_cami(tymp=False):
    s, o, h = site('yeni_cami')
    L, Wd = s['length'], s['width']
    hall = 41.0
    court_far = -(L - 26.0) + 1.0
    cx, cd = (17.5, 6.0) if tymp else (14.0, 7.0)
    return s, o, h, {
        'hall': [min(Wd, 42.0), hall, 20.0, 26.0 - hall / 2 - 0.5], 'dome': [17.5, 25.0, 3.5, 36.0],
        'semis': ['+y', '-y', '+x', '-x'], 'exedrae': {'+y': 2}, 'turrets': True, 'turret_r': 1.8,
        # with tympana (?lm=ty variant) the corner domes move clear of the ±x semi-dome tympana (istkit.semi_skirt):
        # x 14 -> 17.5, Ø 7 -> 6; the live model keeps 14 / 7
        'corner_domes': [[sx * cx, 26.0 - hall / 2 + sy * 14.0, cd, 20.5] for sx in (-1, 1) for sy in (-1, 1)],
        'court': [min(Wd, 40.0), abs(court_far - (26.0 - hall)), (court_far + 26.0 - hall) / 2, 8.0, 5, 4],
        'minarets': [[sx * (min(Wd, 40.0) / 2 - 1.5), 26.0 - hall - 1.5, 52.0, 3, 1.7] for sx in (-1, 1)],
    }


def build_mosque(lid, name, spec_fn, tymp=False):
    def fn(lod):
        s, o, h, spec = spec_fn()
        if tymp:
            spec = dict(spec, tympana=True, exedra_fit=True)
        b = Build(f'{lid}_ty' if tymp else lid, name, lod)
        mosque(b, spec)
        return b
    return fn


def export_mosque(lid, name, spec_fn, dists=(2200, 9000), tymp=False):
    """tymp=True exports the semi-dome tympanum variant as <lid>_ty (group 'ty', replaces <lid>; the
    game's default on İstanbul, ?lm=old shows <lid>)."""
    s, o, h, spec = spec_fn()
    w, d, hh, cy = spec['hall']
    fp = [(-w / 2, cy - d / 2), (w / 2, cy - d / 2), (w / 2, cy + d / 2), (-w / 2, cy + d / 2), (0.0, 0.0)]
    if tymp:
        export_landmark(f'{lid}_ty', name, build_mosque(lid, name, spec_fn, tymp=True), o, h, base='terrain', footprint=fp,
                        dists=dists, extra={'group': 'ty', 'replaces': lid})
    else:
        export_landmark(lid, name, build_mosque(lid, name, spec_fn), o, h, base='terrain', footprint=fp, dists=dists)


# ---- Ayasofya (Hagia Sophia). Plan and heights: the building parts of OpenStreetMap (w776020481 to w776211441: body 25 m, nave
# core 31 m, central square 41 m, buttress towers 36 m, drum r 19 m, semi-domes r 16.5 m, tombs 17 / 23 m); dome 55.6 m, minarets
# about 60 m. Shape and colour from four photographs (Wikimedia Commons: Hagia Sophia Mars 2013, Aya Sofya, Hagia Sophia (228968325),
# Aya Sophia (7144824757)): faded rose plaster (median sRGB of the sunlit walls 193-211, 149-181, 121-162), pale dome on a dark
# drum of 40 windows between buttresses, round-headed towers beside a red arch north and south, one brick minaret.
# +X = south, +Y = east (apse).
def build_ayasofya(lod):
    s, o, h = site('ayasofya')
    b = Build('ayasofya', 'Ayasofya-i Kebir Camii', lod)
    W, P, L = b['ayaw'], b['aya'], b['aya_lead']      # walls with windows, plain walls, lead
    seg = {0: 40, 1: 20, 2: 12}[lod]

    def tint(mb, i0, col):
        mb.col[i0:] = [col] * (len(mb.v) - i0)

    def block(mb, x0, x1, y0, y1, z0, z1, tv=6.0, roof=True):
        extrude(mb, [(x0, y0), (x1, y0), (x1, y1), (x0, y1)], z0, z1, 6, tv, top=False, v0=z0)
        if roof:
            L.polygon([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)])
        b.cbox((x0, y0, z0), (x1, y1, z1 + 0.3))

    # annexes (madrasa, library, treasury, outer narthex) round the body
    out = [tuple(p) for p in s['outline']]
    extrude(P, out, -6.0, 8.5, 6, 6, top=False)
    L.polygon([(p[0], p[1], 8.5) for p in ccw(out)])
    b.cbox(tuple(np.min(np.array(out), axis=0)) + (-6.0,), tuple(np.max(np.array(out), axis=0)) + (8.8,))
    # aisles and galleries in two rows of windows, narthex with its lean-to roof, nave core, central square
    block(W, -37.5, 37.5, -38.6, 38.6, 8.5, 24.0, 7.75)
    x, y0, y1 = 37.0, -49.6, -38.6
    W.quad_facing((-x, y0, 8.5), (x, y0, 8.5), (x, y0, 16.0), (-x, y0, 16.0), V(0, -1, 0), uv=[(0, 0), (12, 0), (12, 1), (0, 1)])
    for sx in (-1, 1):
        P.quad_facing((sx * x, y0, 8.5), (sx * x, y1, 8.5), (sx * x, y1, 22.0), (sx * x, y0, 16.0), V(sx, 0, 0), 6)
    L.quad_facing((-x, y0, 16.0), (x, y0, 16.0), (x, y1, 22.0), (-x, y1, 22.0), V(0, 0, 1))
    b.cbox((-x, y0, 8.5), (x, y1, 20.0))
    block(W, -22.7, 22.7, -38.5, 38.5, 24.0, 30.5, 6.5)
    block(P, -22.5, 22.5, -20.2, 20.2, 24.0, 40.5)
    # the arch north and south: a red wall set back between the towers
    R, zc, yc, red = 10.3, 27.5, -0.15, (0.95, 0.38, 0.20)
    na = {0: 16, 1: 10, 2: 6}[lod]
    arc = [math.pi * k / na for k in range(na + 1)]
    for sx in (-1, 1):
        f = sx * 22.65
        i0 = len(P.v)
        pts = [V(f, yc + R * math.cos(t), zc + R * math.sin(t)) for t in arc]
        foot = V(f, yc, 24.0)
        for p, q in zip([V(f, yc + R, 24.0)] + pts, pts + [V(f, yc - R, 24.0)]):
            P.tri_facing(foot, p, q, V(sx, 0, 0), 6)
        tint(P, i0, red)
        if lod < 2:                                    # the arch itself stands 1.6 m in front of it
            g = f + sx * 1.6
            for t0, t1 in zip(arc[:-1], arc[1:]):
                e = [(yc + r * math.cos(t), zc + r * math.sin(t)) for r in (R, R + 1.1) for t in (t0, t1)]
                m = V(0, math.cos((t0 + t1) / 2), math.sin((t0 + t1) / 2))
                P.quad_facing((g, *e[0]), (g, *e[1]), (g, *e[3]), (g, *e[2]), V(sx, 0, 0), 6)
                P.quad_facing((f, *e[0]), (f, *e[1]), (g, *e[1]), (g, *e[0]), -m, 6)
                L.quad_facing((f, *e[2]), (f, *e[3]), (g, *e[3]), (g, *e[2]), m)
        if lod == 0:                                   # 7 and 5 windows
            for n, z, w in ((7, 28.2, 2.5), (5, 32.6, 2.3)):
                for k in range(n):
                    yy = yc + (k - (n - 1) / 2) * w
                    b['dark'].quad_facing((f + sx * 0.1, yy - 0.55, z - 1.3), (f + sx * 0.1, yy + 0.55, z - 1.3),
                                          (f + sx * 0.1, yy + 0.55, z + 1.3), (f + sx * 0.1, yy - 0.55, z + 1.3), V(sx, 0, 0))
    # four buttress towers, round-headed
    nb = {0: 10, 1: 6, 2: 3}[lod]
    for sx in (-1, 1):
        for y0, y1 in ((11.1, 18.6), (-18.8, -11.4)):
            x0, x1 = sorted((sx * 22.5, sx * 37.4))
            block(P, x0, x1, y0, y1, 24.0, 33.4, roof=False)
            r, ym = (y1 - y0) / 2, (y0 + y1) / 2
            cs = [(ym + r * math.cos(math.pi * k / nb), 33.4 + r * math.sin(math.pi * k / nb)) for k in range(nb + 1)]
            for (ya, za), (yb, zb) in zip(cs[:-1], cs[1:]):
                L.quad_facing((x0, ya, za), (x1, ya, za), (x1, yb, zb), (x0, yb, zb), V(0, (ya + yb) / 2 - ym, (za + zb) / 2 - 33.4))
                P.tri_facing((sx * 37.4, ym, 33.4), (sx * 37.4, ya, za), (sx * 37.4, yb, zb), V(sx, 0, 0), 6)
            b.cbox((x0, y0, 33.4), (x1, y1, 36.8))
    # drum: dark lead between and over 40 buttresses, then the shallow pale dome
    dark = (0.27, 0.30, 0.33)
    i0 = len(L.v)
    if lod == 0:
        loft(b['dark'], [ring(16.7, seg), ring(16.7, seg)], [40.5, 45.6])
        for k in range(40):
            t = 2 * math.pi * (k + 0.5) / 40
            d = V(math.cos(t), math.sin(t), 0)
            L.obox(d * 17.6 + V(0, 0, 42.9), d, V(-d[1], d[0], 0), V(0, 0, 1), 1.2, 0.75, 2.4)
        loft(L, [ring(17.5, seg), ring(17.0, seg)], [45.0, 46.0])
    else:
        loft(L, [ring(18.3, seg), ring(17.0, seg)], [40.5, 45.8])
    tint(L, i0, dark)
    dome(L, (0, 0, 45.7), 16.9, 55.6 - 45.7, seg=seg, rings_n={0: 6, 1: 4, 2: 3}[lod], ribs=40 if lod == 0 else None)
    alem(b, 0, 0, 55.4, h=3.5, r=0.3)
    b.cbox((-17, -17, 40.5), (17, 17, 55.8))
    # semi-domes east and west, exedrae, apse, two stair turrets
    for sgn in (1, -1):
        a = sgn * math.pi / 2
        half_dome(L, V(0.4, sgn * 19.6, 24.0), 16.4, 15.0, a, seg=seg // 2, rings_n=5 if lod == 0 else 3, cap=False)
        b.cbox((-14, min(sgn * 19.6, sgn * 34), 30.0), (14, max(sgn * 19.6, sgn * 34), 37.5))
        if lod < 2:
            for sx in (-1, 1):
                dome(L, (sx * 14.4, sgn * 27.5, 30.0), 6.2, 3.6, seg=seg // 2, rings_n=3)
            block(P, -26.7 if sgn < 0 else 22.3, -25.3 if sgn < 0 else 24.7, -61.0, -49.6, 0.0, 11.5)
    loft(W, [ring(7.2, 8, math.pi / 8, (0, 37.6)), ring(7.2, 8, math.pi / 8, (0, 37.6))], [8.5, 27.0], 6, 9.25, v0=8.5)
    dome(L, (0, 37.6, 27.0), 7.3, 3.8, seg=8 if lod else 16, rings_n=2 if lod else 4)
    b.cbox((-7, 38.5, 8.5), (7, 44.5, 30.0))
    if lod < 2:
        for sx in (-1, 1):
            P.cylinder((sx * 10.3, -35.3, 30.5), 1.7, 2.4, sides=8)
            dome(L, (sx * 10.3, -35.3, 32.9), 1.9, 1.5, seg=8, rings_n=2)
        for xx in (-12.0, -4.7, 2.6, 9.7):
            block(P, xx - 1.2, xx + 1.2, -61.0, -49.6, 0.0, 11.5)
    # minarets: three of stone on tall square bases, the south-eastern one of brick
    for x, y, H, _sh in s['minarets']:
        brick = y > 0 and x > 0
        zb, w = (19.0, 3.4) if brick else (21.0, 3.7)
        S, r = b['stone_plain'], 1.75 if brick else 2.05
        sq = lambda q: [(x - q, y - q), (x + q, y - q), (x + q, y + q), (x - q, y + q)]      # noqa: E731, B023
        loft(S, [sq(w), sq(w), sq(r * 1.35)], [-5.0, zb, zb + 6.5])
        b.cbox((x - w, y - w, -5.0), (x + w, y + w, zb + 4.0))
        i0 = len(P.v)
        minaret(b, x, y, 0.0, H, r=r, sherefe=1, base_h=zb + 6.0, stone='aya' if brick else 'stone_plain')
        if brick:
            tint(P, i0, (0.74, 0.52, 0.40))
    # the sultans' tombs in the south garden: Mehmed III, Selim II, Murad III, the princes (white, lead domes)
    A = b['annex']
    for x, y, r, zw, top, porch in ((81.9, 33.4, 9.3, 15.5, 22.8, (64.0, 74.0, 27.0, 42.0)), (75.3, 12.4, 9.3, 15.0, 21.5, (57.0, 67.0, 4.0, 20.0)),
                                    (88.8, -5.6, 9.3, 15.5, 22.8, (72.6, 81.0, -12.5, 2.0)), (77.8, -15.9, 4.7, 8.5, 12.0, None)):
        rg = ring(r, 8, math.pi / 8, (x, y))
        loft(A, [rg, rg], [-6.0, zw], ts_v=zw / 2, u_turns=8, v0=0.0)
        L.polygon([(p[0], p[1], zw) for p in rg])
        dome(L, (x, y, zw), r * 0.9, top - zw, seg=max(8, seg // 2), rings_n=2 if lod == 2 else 4)
        b.cbox((x - r * 0.85, y - r * 0.85, -6.0), (x + r * 0.85, y + r * 0.85, top - 1.0))
        if porch:
            x0, x1, y0, y1 = porch
            extrude(A, [(x0, y0), (x1, y0), (x1, y1), (x0, y1)], -6.0, 7.5, 5, 7.5, top=False, v0=0.0)
            L.polygon([(x0, y0, 7.5), (x1, y0, 7.5), (x1, y1, 7.5), (x0, y1, 7.5)])
            b.cbox((x0, y0, -6.0), (x1, y1, 7.8))
    return b


# ================================================================================================ Haydarpaşa Garı
def build_haydarpasa(lod):
    s, o, h = site('haydarpasa')
    b = Build('haydarpasa', 'Haydarpaşa Garı', lod)
    P = [tuple(p) for p in s['outline']]
    H = 24.0
    extrude(b['wall'], P, -4.0, H, 6, 6, top=False, v0=0.0)
    if lod < 2:
        extrude(b['sand'], P, H - 1.2, H, 4, 4, top=False)
    cx, cy, ang, hl, hs = obb(P)
    gable_hip(b['slate'], cx, cy, ang, hl + 0.5, hs + 0.5, H, min(9.0, hs * 0.55))
    b.cbox((cx - hl, cy - hs, -4.0), (cx + hl, cy + hs, H + 9.0), yaw=ang)
    # two round corner turrets with steep conical slate roofs at the ends of the long (sea) facade
    u = V(math.cos(ang), math.sin(ang), 0)
    w = V(-math.sin(ang), math.cos(ang), 0)
    # sea side: the long side whose outward normal points most to the west (model frame = world axes rotated by heading)
    hdg = s['heading']
    west = V(-math.cos(hdg), -math.sin(hdg), 0)          # world -x expressed in the model frame (X axis = (cos h, sin h))
    side = 1.0 if float(np.dot(w, west)) > 0 else -1.0
    n = 12 if lod < 2 else 8
    for sgn in (-1, 1):
        c = V(cx, cy, 0) + u * (sgn * (hl - 3.0)) + w * (side * (hs - 3.0))
        loft(b['sand'], [ring(5.2, n, c=(c[0], c[1])), ring(5.2, n, c=(c[0], c[1]))], [-2.0, 32.0], 4, 4)
        cone(b['slate'], (c[0], c[1], 32.0), 5.8, 11.0, n=n, u_turns=4)
        if lod < 2:
            alem(b, c[0], c[1], 42.8, h=2.0, r=0.12)
        b.ccap((c[0], c[1], -2.0), (c[0], c[1], 43.0), 5.8, solid=True)
    return b


# ================================================================================================ Rumeli Hisarı
RH_TOWERS_BUILT = {}


def build_rumeli(lod):
    s, o, h = site('rumeli_hisari')
    b = Build('rumeli_hisari', 'Rumeli Hisarı', lod)
    wall = s['wall']
    step = {0: 1, 1: 3, 2: 6}[lod]
    pts = wall[::step]
    if pts[-1] != wall[-1]:
        pts.append(wall[-1])
    Hw = 11.0
    for (xa, ya, ga), (xb, yb, gb) in zip(pts[:-1], pts[1:]):
        L = math.hypot(xb - xa, yb - ya)
        if L < 0.3:
            continue
        mx, my, g = (xa + xb) / 2, (ya + yb) / 2, min(ga, gb)
        set_anchor(b, mx, my, g)
        d = V(xb - xa, yb - ya, 0) / L
        mb = anchored(b, 'rubble')
        # wall slab: box along the segment from below ground to the wall top
        c = V(mx, my, (g - 4.0 + g + Hw) / 2)
        mb.obox(c, d, V(-d[1], d[0], 0), V(0, 0, 1), L / 2 + 0.6, 1.5, (Hw + 4.0) / 2, ts=4.0, faces='yYxXZ')
        if lod == 0 and L > 2.5:
            # merlons
            k = int(L // 2.2)
            for i in range(k):
                t = (i + 0.5) / k
                p = V(xa, ya, 0) * (1 - t) + V(xb, yb, 0) * t
                mb.obox(V(p[0], p[1], g + Hw + 0.7), d, V(-d[1], d[0], 0), V(0, 0, 1), 0.55, 1.2, 0.7, ts=4.0, faces='yYxXZ')
        if b.meta:
            yaw = math.atan2(d[1], d[0])
            b.meta.box((mx - L / 2 - 0.6, my - 1.5, g - 4.0), (mx + L / 2 + 0.6, my + 1.5, g + Hw + 1.4), b.name, yaw)
    n = {0: 20, 1: 12, 2: 8}[lod]
    for t in s['towers']:
        x, y, r, H, g = t['x'], t['y'], t['r'], t['h'], t['g']
        set_anchor(b, x, y, g)
        nn = 12 if t['shape'] == 'poly12' else n
        loft(anchored(b, 'rubble'), [ring(r + 0.6, nn, c=(x, y)), ring(r, nn, c=(x, y)), ring(r, nn, c=(x, y))],
             [g - 6.0, g + 3.0, g + H], 4, 4, smooth=t['shape'] != 'poly12' and lod < 2)
        if lod == 0:
            for i in range(nn * 2):
                a = 2 * math.pi * (i + 0.5) / (nn * 2)
                p = V(x + (r - 0.5) * math.cos(a), y + (r - 0.5) * math.sin(a), g + H + 0.7)
                anchored(b, 'rubble').obox(p, V(math.cos(a), math.sin(a), 0), V(-math.sin(a), math.cos(a), 0), V(0, 0, 1), 0.6, 0.8, 0.7,
                                           faces='yYxXZ')
        if t['name'] != 'Zağanos Paşa':
            cone(anchored(b, 'lead'), (x, y, g + H), r - 0.8, r * 0.95, n=nn, u_turns=6)
            top = g + H + r * 0.95
        else:
            anchored(b, 'stone_plain').polygon([(px, py, g + H - 0.4) for px, py in ring(r - 0.8, nn, c=(x, y))])
            top = g + H + 1.4
        if b.meta:
            b.meta.capsule((x, y, g - 6.0), (x, y, top), r, b.name, True)
    return b


# ================================================================================================ palace sites (Topkapı, Dolmabahçe)
def palace_building(b, bl, H, wall='white', roof='lead', roof_h=None, dome_d=None, dome_h=None, ts=(6, 6)):
    P = [tuple(p) for p in bl['poly']]
    g = bl['g']
    cx, cy, ang, hl, hs = obb(P)
    set_anchor(b, cx, cy, g)
    extrude(anchored(b, wall), P, g - 4.0, g + H, ts[0], ts[1], top=False, v0=g)
    rh = roof_h if roof_h is not None else min(5.0, hs * 0.45)
    if rh > 0.2 and hl < 60:
        gable_hip(anchored(b, roof), cx, cy, ang, hl + 0.4, hs + 0.4, g + H, rh)
        anchored(b, roof).polygon([(p[0], p[1], g + H - 0.05) for p in ccw(P)])
    else:
        anchored(b, roof).polygon([(p[0], p[1], g + H) for p in ccw(P)])
    if dome_d:
        dome(anchored(b, 'lead'), (cx, cy, g + H + rh * 0.4), dome_d / 2, dome_h or dome_d * 0.35, seg=16 if b.lod == 0 else 10, rings_n=3)
    if b.meta:
        b.meta.box((cx - hl, cy - hs, g - 4.0), (cx + hl, cy + hs, g + H + rh + (dome_h or 0)), b.name, ang)
    return cx, cy, ang, hl, hs, g


def tower_spire(b, x, y, g, shaft_w, shaft_h, top_h, spire_h, mat='white'):
    """Square stone tower with a windowed top storey and a lead spire (Adalet Kulesi, Saat Kulesi-like)."""
    a = shaft_w / 2
    extrude(anchored(b, mat), [(x - a, y - a), (x + a, y - a), (x + a, y + a), (x - a, y + a)], g - 3.0, g + shaft_h, 4, 4, top=False)
    extrude(anchored(b, 'drum'), [(x - a + 0.3, y - a + 0.3), (x + a - 0.3, y - a + 0.3), (x + a - 0.3, y + a - 0.3), (x - a + 0.3, y + a - 0.3)],
            g + shaft_h, g + shaft_h + top_h, 3, top_h, top=False, v0=g + shaft_h)
    cone(anchored(b, 'lead'), (x, y, g + shaft_h + top_h), a * 1.25, spire_h, n=8, u_turns=4)
    if b.lod < 2:
        alem(b, x, y, g + shaft_h + top_h + spire_h - 0.2, h=2.5, r=0.12)
    top = g + shaft_h + top_h + spire_h
    b.ccap((x, y, g - 3.0), (x, y, top), a * 1.3, solid=True)
    return top


def simplify_line(pts, tol):
    """Douglas–Peucker on [x, y, g] points (x, y only); keeps the ends."""
    if len(pts) < 3 or tol <= 0:
        return list(pts)
    P = np.array([p[:2] for p in pts], float)
    keep = np.zeros(len(P), bool)
    keep[0] = keep[-1] = True
    stack = [(0, len(P) - 1)]
    while stack:
        i, j = stack.pop()
        if j <= i + 1:
            continue
        a, c = P[i], P[j]
        d = c - a
        L = float(np.hypot(*d)) or 1e-9
        dist = np.abs(d[0] * (P[i + 1:j, 1] - a[1]) - d[1] * (P[i + 1:j, 0] - a[0])) / L
        k = int(np.argmax(dist))
        if dist[k] > tol:
            m = i + 1 + k
            keep[m] = True
            stack += [(i, m), (m, j)]
    return [p for p, k in zip(pts, keep) if k]


def ribbon_wall(b, key, pts, h, t, closed=False, zb=-4.0, merlons=False):
    """Continuous masonry wall along [x, y, g] points: outer / inner faces and the wall walk (6 triangles per segment),
    every vertex anchored to its own design ground (the runtime re-snaps each one to the loaded terrain). Collision:
    one box per segment."""
    if closed and pts[0][:2] != pts[-1][:2]:
        pts = list(pts) + [pts[0]]
    P = np.array([p[:2] for p in pts], float)
    n = len(P)
    segd = [P[i + 1] - P[i] for i in range(n - 1)]
    segn = [np.array([-d[1], d[0]]) / max(np.hypot(*d), 1e-6) for d in segd]
    mb = b[key]
    rows = []
    per = 0.0
    for i in range(n):
        if closed and (i == 0 or i == n - 1):
            nv = segn[0] + segn[-1]
        else:
            nv = segn[min(i, n - 2)] + segn[max(i - 1, 0)]
        nv = nv / max(np.hypot(*nv), 1e-6)
        cosh = max(0.5, float(np.dot(nv, segn[min(i, n - 2)])))
        off = nv * (t / 2 / cosh)
        g = pts[i][2]
        mb.anchor = (float(P[i][0]), float(g), float(-P[i][1]))
        if i:
            per += float(np.hypot(*(P[i] - P[i - 1])))
        rows.append((mb.add_verts([(P[i][0] + off[0], P[i][1] + off[1], g + zb), (P[i][0] + off[0], P[i][1] + off[1], g + h),
                                   (P[i][0] - off[0], P[i][1] - off[1], g + h), (P[i][0] - off[0], P[i][1] - off[1], g + zb)]), per, g))
    mb.anchor = None
    for (a, ua, ga), (c, uc, gc) in zip(rows[:-1], rows[1:]):
        u0, u1 = ua / 4.0, uc / 4.0
        vb, vt = zb / 4.0, h / 4.0
        # the side facing the offset normal (left of travel) and the other side, both outward; the walk on top
        mb.face((c, a, a + 1, c + 1), [(u1, vb), (u0, vb), (u0, vt), (u1, vt)])
        mb.face((a + 3, c + 3, c + 2, a + 2), [(u0, vb), (u1, vb), (u1, vt), (u0, vt)])
        mb.face((a + 1, a + 2, c + 2, c + 1), [(u0, 0), (u0, t / 4.0), (u1, t / 4.0), (u1, 0)])
    if b.meta:
        for i in range(n - 1):
            (xa, ya, ga), (xc, yc, gc) = pts[i][:3], pts[i + 1][:3]
            L = math.hypot(xc - xa, yc - ya)
            if L < 0.3:
                continue
            g = min(ga, gc)
            mx, my = (xa + xc) / 2, (ya + yc) / 2
            b.meta.anchor = (float(mx), float(g), float(-my))
            b.meta.box((mx - L / 2, my - t / 2 - 0.2, g + zb), (mx + L / 2, my + t / 2 + 0.2, g + h + 0.8), b.name,
                       math.atan2(yc - ya, xc - xa))
        b.meta.anchor = None


def tree(b, x, y, g, kind, r, lod):
    """Courtyard tree (anchored, 8 triangles): cypress = slender 4-sided spindle, plane tree = broad 4-sided bicone
    crown. Vertex colours tint the shared grass material (dark cypress / fresh plane-tree green)."""
    set_anchor(b, x, y, g)
    mb = anchored(b, 'grass')
    a0 = r.uniform(0, math.pi)
    if kind == 'c':
        H = r.uniform(12.0, 18.0)
        R = H * r.uniform(0.11, 0.14)
        n, zm, zlo, col = 4, g + H * 0.28, g - 0.5, (0.62, 0.72, 0.62)
    else:
        H = r.uniform(13.0, 19.0)
        R = H * r.uniform(0.36, 0.44)
        n, zm, zlo, col = 4, g + H * 0.55, g + 1.5, (1.0, 1.0, 0.8)
    ringp = [(x + R * math.cos(a0 + 2 * math.pi * k / n), y + R * math.sin(a0 + 2 * math.pi * k / n), zm) for k in range(n)]
    T, B = (x, y, g + H), (x, y, zlo)
    for k in range(n):
        p, q = ringp[k], ringp[(k + 1) % n]
        mb.tri(p, q, T, col=col)
        mb.tri(q, p, B, col=tuple(c * 0.7 for c in col))
    set_anchor(b, x, y, g)
    return H


def point_in(poly, x, y):
    ins = False
    n = len(poly)
    for i in range(n):
        (xa, ya), (xb, yb) = poly[i][:2], poly[(i + 1) % n][:2]
        if (ya > y) != (yb > y) and x < xa + (y - ya) * (xb - xa) / (yb - ya + 1e-12):
            ins = not ins
    return ins


def court_trees(s, lod, spacing=15.0, seed=517, cap=48):
    """Trees of the palace courtyards: the mapped ones (OSM) + a deterministic scatter in the courts / gardens away from
    the buildings (2nd court: cypress rows and plane trees; 3rd / 4th courts and gardens: mixed)."""
    r = np.random.default_rng(seed)
    out = [(x, y, g, k) for x, y, g, k in s.get('trees', [])]
    blds = [np.array(bl['poly']) for bl in s['buildings']]
    dens = {'Divan Meydanı': 1.0, 'Enderûn Avlusu': 0.35, 'Sofa-ı Hümâyûn': 0.8, 'Zülüflü Baltacılar Avlusu': 0.3,
            'Fig Garden': 0.9, 'Elephant Garden': 0.9, 'Şimşirlik Bahçesi': 0.6}
    for c in s.get('courts', []):
        if c['name'] not in dens:
            continue
        P = c['poly']
        A = np.array(P)
        x0, y0 = A.min(axis=0)
        x1, y1 = A.max(axis=0)
        for gx in np.arange(x0 + spacing / 2, x1, spacing):
            for gy in np.arange(y0 + spacing / 2, y1, spacing):
                x, y = gx + r.uniform(-4, 4), gy + r.uniform(-4, 4)
                if r.uniform() > dens[c['name']] or not point_in(P, x, y):
                    continue
                if any(point_in(bp, x, y) or np.min(np.hypot(bp[:, 0] - x, bp[:, 1] - y)) < 7.0 for bp in blds):
                    continue
                if any(math.hypot(x - t[0], y - t[1]) < 9.0 for t in out):
                    continue
                out.append((x, y, c['g'], 'c' if r.uniform() < 0.55 else 'p'))
    return out[:cap]


TOPKAPI_DOMES = {   # OSM id -> number of lead domes along the building's long axis (public photos / plans)
    'w32396111': 1,    # Bâbüssaâde (Gate of Felicity): small dome over the gate, broad eaves
    'w103907818': 0,   # Arz Odası: broad-eaved hipped roof
    'w32396231': 1,    # III. Ahmed Kütüphanesi
    'w32396296': 1,    # Bağdat Köşkü
    'w969327995': 1,   # Revan Köşkü
    'w335415776': 1,   # Sünnet Odası
    'w32396205': 4,    # Kutsal Emanetler (Privy Chamber) domes
    'w335402654': 3,   # Fatih Köşkü (Conqueror's pavilion / treasury)
    'w103907772': 3,   # Dîvân-ı Hümâyûn (Kubbealtı): three domed chambers under the broad roof
    'w32396236': 1,    # Ağalar Camii
    'w261826733': 1,   # Beşir Ağa Camii
    'w261824325': 1,   # Sofa Camii
    'w335402652': 4,   # Dîvân-ı Hümâyûn Hazinesi (outer treasury: 8 domes in two rows)
    'w103907804': 2,   # Has Oda Koğuşu
}


def palace_block(b, bl, H, lod, roof_h=None, eave=0.9, n_domes=0, wall='white', dome_scale=0.42):
    """Palace building: whitewashed walls to H, lead hipped roof with eaves (flat lead top for long / irregular ones),
    optional row of lead domes along the long axis."""
    P = [tuple(p) for p in bl['poly']]
    g = bl['g']
    cx, cy, ang, hl, hs = obb(P)
    set_anchor(b, cx, cy, g)
    Ps = simplify_line([(x, y, 0) for x, y in P], 0.8 if lod == 0 else 2.0)
    Ps = [p[:2] for p in Ps] if len(Ps) >= 4 else P
    extrude(anchored(b, wall), Ps, g - 4.0, g + H, 6, 6, top=False, v0=g)
    rh = roof_h if roof_h is not None else min(4.5, hs * 0.45)
    area = abs(sum(Ps[i][0] * Ps[(i + 1) % len(Ps)][1] - Ps[(i + 1) % len(Ps)][0] * Ps[i][1] for i in range(len(Ps)))) / 2
    fill = area / max(4 * hl * hs, 1e-6)
    if rh > 0.2 and hl < 60 and fill > 0.72:
        gable_hip(anchored(b, 'lead'), cx, cy, ang, hl + eave, hs + eave, g + H, rh)
    else:
        anchored(b, 'lead').polygon([(p[0], p[1], g + H) for p in ccw(Ps)])
        rh = 0.0
    top = g + H + rh
    if n_domes:
        u = V(math.cos(ang), math.sin(ang), 0)
        dr = min(hs * dome_scale * 1.6, 2 * hl / n_domes * 0.42)
        for k in range(n_domes):
            p = V(cx, cy, 0) + u * (-hl + (k + 0.5) * 2 * hl / n_domes)
            dome(anchored(b, 'lead'), (p[0], p[1], g + H + rh * 0.35), dr, dr * 0.8, seg=8 if lod == 0 else 6, rings_n=2)
            top = max(top, g + H + rh * 0.35 + dr * 0.8)
    if b.meta:
        b.meta.box((cx - hl, cy - hs, g - 4.0), (cx + hl, cy + hs, top), b.name, ang)
    return cx, cy, ang, hl, hs, g


def build_topkapi(lod):
    """Topkapı Sarayı as read from the air: the palace buildings inside the inner walls with their lead roofs and domes,
    the Tower of Justice (Adalet Kulesi) with its conical spire, the Babüsselam gate towers, the kitchens' row of domes
    and chimneys, the Harem's roofscape of small domes, cypress / plane trees in the courtyards, and the Sur-ı Sultani
    land wall with its towers, the Bâb-ı Hümâyûn and the sea wall down to Sarayburnu."""
    s, o, h = site('topkapi')
    b = Build('topkapi', 'Topkapı Sarayı', lod)
    r = np.random.default_rng(401)
    for bl in s['buildings']:
        nm = bl['name']
        if bl['id'] == s['adalet']:
            # Adalet Kulesi: square stone shaft, windowed belvedere (1840s), lead cornice, tall octagonal lead spire
            cx, cy = np.mean(np.array(bl['poly']), axis=0)
            g = bl['g']
            set_anchor(b, cx, cy, g)
            # (9 × 8 m in plan; no published height: ≈ 36 m to the spire tip from photos of the 2nd court)
            a = 4.3
            extrude(anchored(b, 'stone'), [(cx - a, cy - a), (cx + a, cy - a), (cx + a, cy + a), (cx - a, cy + a)], g - 3.0, g + 19.0, 4, 4, top=False)
            nb = 8 if lod < 2 else 4
            loft(anchored(b, 'drum'), [ring(a * 0.98, nb, math.pi / nb, c=(cx, cy))] * 2, [g + 19.0, g + 27.5], u_turns=nb * 2, ts_v=8.5, v0=g + 19.0)
            if lod < 2:
                anchored(b, 'lead').cylinder((cx, cy, g + 27.5), a * 1.12, 0.8, sides=8, cap_top=True)
            cone(anchored(b, 'lead'), (cx, cy, g + 28.3), a * 0.95, 7.9, n=8 if lod < 2 else 4, u_turns=4, smooth=False)
            if lod < 2:
                anchored(b, 'lead').cylinder((cx, cy, g + 36.0), 0.25, 2.2, sides=4, r_top=0.02, cap_top=False, smooth=False)
            b.ccap((cx, cy, g - 3.0), (cx, cy, g + 38.2), a * 1.3, solid=True)
            b.light((cx, cy, g + 38.6), '#ff2a14', size=3.0, period=0)
            continue
        if bl['id'] == s['babusselam']:
            cx, cy, ang, hl, hs, g = palace_block(b, bl, 12.0, lod, roof_h=2.5, eave=1.5)
            u = V(math.cos(ang), math.sin(ang), 0)
            w = V(-math.sin(ang), math.cos(ang), 0)
            # the two octagonal towers with tall pointed lead caps, flanking the gate on the 1st-courtyard side
            dv = [c for c in s.get('courts', []) if c['name'] == 'Divan Meydanı']
            cc = np.mean(np.array(dv[0]['poly']), axis=0) if dv else np.array([-23.0, -75.0])
            outward = 1.0 if float(np.dot(w[:2], np.array([cx, cy]) - cc)) > 0 else -1.0
            for sgn in (-1, 1):
                c = V(cx, cy, 0) + u * (sgn * 7.5) + w * (outward * (hs - 2.0))
                nt = 8 if lod < 2 else 6
                # (≈18 m of grey ashlar + a ≈10 m steep lead cone, photos; 1st-court side)
                loft(anchored(b, 'stone'), [ring(3.4, nt, c=(c[0], c[1]))] * 2, [g - 2.0, g + 18.0], 3, 3)
                if lod < 2:
                    anchored(b, 'lead').cylinder((c[0], c[1], g + 18.0), 3.8, 0.6, sides=nt, cap_top=True)
                cone(anchored(b, 'lead'), (c[0], c[1], g + 18.5), 3.7, 10.0, n=nt, u_turns=4, smooth=False)
                if lod == 0:
                    anchored(b, 'lead').cylinder((c[0], c[1], g + 28.3), 0.2, 1.8, sides=4, r_top=0.02, cap_top=False, smooth=False)
                b.ccap((c[0], c[1], g - 2.0), (c[0], c[1], g + 28.5), 3.8, solid=True)
            continue
        if bl['id'] == s['kitchens']:
            # Saray Mutfakları: the long kitchen wing on the 2nd courtyard; a row of ten kitchens, each under a pair of
            # lead domes with tall chimneys rising from them
            cx, cy, ang, hl, hs, g = palace_block(b, bl, 8.0, lod, roof_h=0.0)
            u = V(math.cos(ang), math.sin(ang), 0)
            w = V(-math.sin(ang), math.cos(ang), 0)
            n = 10 if lod < 2 else 5
            rows = (-0.25, 0.25) if lod == 0 else (0.0,)
            for k in range(n):
                for wf in rows:
                    p = V(cx, cy, 0) + u * (-hl * 0.92 + (k + 0.5) * 1.84 * hl / n) + w * (wf * 2 * hs * 0.8)
                    if not point_in(bl['poly'], p[0], p[1]):
                        continue
                    dr = min(hs * 0.42, 1.84 * hl / n * 0.44)
                    dome(anchored(b, 'lead'), (p[0], p[1], g + 8.0), dr, dr * 0.75, seg=8 if lod == 0 else 6, rings_n=2)
                    if lod < 2:
                        anchored(b, 'white').cylinder((p[0], p[1], g + 8.0 + dr * 0.55), 0.9, dr * 0.2 + 6.0, sides=4,
                                                      r_top=0.75, cap_top=True, smooth=False)
            continue
        if bl['id'] == 'r4743322':
            # Harem: the dense roofscape of ~300 rooms: base block, then a grid of lead hipped roofs and small domes at
            # varied heights over the footprint, a few chimneys
            P = [tuple(p) for p in bl['poly']]
            g = bl['g']
            cx, cy, ang, hl, hs = obb(P)
            set_anchor(b, cx, cy, g)
            Ps = [p[:2] for p in simplify_line([(x, y, 0) for x, y in P], 1.0 if lod == 0 else 2.5)]
            extrude(anchored(b, 'white'), Ps, g - 4.0, g + 11.0, 6, 6, top=False, v0=g)
            anchored(b, 'lead').polygon([(p[0], p[1], g + 11.0) for p in ccw(Ps)])
            if lod < 2:
                u = V(math.cos(ang), math.sin(ang), 0)
                w = V(-math.sin(ang), math.cos(ang), 0)
                cell = 18.0 if lod == 0 else 34.0
                for i in np.arange(-hl + cell / 2, hl, cell):
                    for j in np.arange(-hs + cell / 2, hs, cell):
                        p = V(cx, cy, 0) + u * i + w * j
                        if not point_in(P, p[0], p[1]):
                            continue
                        q = r.uniform()
                        z0 = g + 11.0 + r.choice([0.0, 2.5, 4.0])
                        if q < 0.45:
                            if z0 > g + 11.1:
                                anchored(b, 'white').box((p[0] - cell * 0.38, p[1] - cell * 0.38, g + 10.5), (p[0] + cell * 0.38, p[1] + cell * 0.38, z0),
                                                         faces='xXyY')
                            gable_hip(anchored(b, 'lead'), p[0], p[1], ang + r.choice([0.0, math.pi / 2]), cell * 0.45, cell * 0.34, z0, 3.2)
                        else:
                            dr = r.uniform(2.6, 4.2)
                            if z0 > g + 11.1:
                                anchored(b, 'white').box((p[0] - dr, p[1] - dr, g + 10.5), (p[0] + dr, p[1] + dr, z0), faces='xXyY')
                            dome(anchored(b, 'lead'), (p[0], p[1], z0), dr, dr * 0.8, seg=6, rings_n=2)
                        if lod == 0 and r.uniform() < 0.3:
                            anchored(b, 'white').box((p[0] + 4.0, p[1] - 0.6, z0), (p[0] + 5.2, p[1] + 0.6, z0 + 4.5), faces='xXyYZ')
            if b.meta:
                b.meta.box((cx - hl, cy - hs, g - 4.0), (cx + hl, cy + hs, g + 18.5), b.name, ang)
            continue
        H = bl['height'] or (bl['levels'] * 4.5 if bl['levels'] else 9.0)
        nd = TOPKAPI_DOMES.get(bl['id'], 0)
        if bl['kind'] == 'mosque' and not nd:
            nd = 1
        if 'Mecidiye' in nm:
            palace_block(b, bl, 11.0, lod, roof_h=1.2, eave=0.4)
        elif bl['area'] < 60:
            palace_block(b, bl, 6.0, lod, roof_h=2.0, eave=0.3)
        else:
            palace_block(b, bl, H, lod, eave=1.2 if nd == 0 else 0.8, n_domes=nd if lod == 0 else min(nd, 2 if lod == 1 else 1))
    # Beşir Ağa / Sofa mosque minarets are city minarets (OSM towers): the inner palace wall along the castle outline
    W = s['walls']
    G = s['wall_g']
    inner = simplify_line([(W[i][0], W[i][1], G[i]) for i in range(len(G))], {0: 2.5, 1: 5.0, 2: 9.0}[lod])
    ribbon_wall(b, 'rubble', inner, 9.0, 2.2, closed=True)
    # Sur-ı Sultani land wall and the sea wall down to Sarayburnu, with their towers
    for wl in s.get('sur', []):
        pts = simplify_line(wl['pts'], {0: 2.5, 1: 6.5, 2: 9.0}[lod])
        ribbon_wall(b, 'rubble', pts, min(wl['height'], 15.0), 3.5)
    for t in s.get('wall_towers', []):
        P = [tuple(p) for p in t['poly']]
        cx, cy, ang, hl, hs = obb(P)
        set_anchor(b, cx, cy, t['g'])
        Ht = t['height'] or 16.0
        c = V(cx, cy, 0)
        u = V(math.cos(ang), math.sin(ang), 0)
        w = V(-math.sin(ang), math.cos(ang), 0)
        anchored(b, 'rubble').obox(c + V(0, 0, t['g'] + (Ht - 4.0) / 2), u, w, V(0, 0, 1), hl, hs, (Ht + 4.0) / 2, faces='xXyYZ')
        if b.meta:
            b.meta.box((cx - hl, cy - hs, t['g'] - 4.0), (cx + hl, cy + hs, t['g'] + Ht), b.name, ang)
    gt = s.get('gate')
    if gt:
        # Bâb-ı Hümâyûn: massive marble gate block with a lead roof line
        palace_block(b, {'poly': gt['poly'], 'g': gt['g']}, 16.0, lod, roof_h=0.0, wall='stone')
    # courtyard trees (LOD0 / LOD1)
    if lod < 2:
        for x, y, g, k in court_trees(s, lod, cap=48 if lod == 0 else 14):
            tree(b, x, y, g, k, r, lod)
    return b


def build_dolmabahce(lod, ty=False):
    """ty: the _ty rebuild (group 'ty', replaces dolmabahce) after the Commons photo "Dolmabahçe Palace from the
    Bosphorus" (Radosław Botev, CC BY 3.0 pl): no dome on the Muayede hall (from the water it reads as a tall block,
    ~27 m to the cornice, under a grey hipped roof), two-storey wings ~15-16 m, and the white quay along the shore."""
    s, o, h = site('dolmabahce')
    b = Build('dolmabahce_ty' if ty else 'dolmabahce', 'Dolmabahçe Sarayı', lod)
    # ty: the wings' eaves level with each other ~19 m (abs.) whatever their own design ground, the Muayede ~11 m above
    g_mu = next(bl['g'] for bl in s['buildings'] if bl['id'] == s['muayede'])
    for bl in s['buildings']:
        nm = bl['name']
        if bl['id'] == s['clock']:
            cx, cy = np.mean(np.array(bl['poly']), axis=0)
            set_anchor(b, cx, cy, bl['g'])
            a = 4.25
            extrude(anchored(b, 'white'), [(cx - 6, cy - 6), (cx + 6, cy - 6), (cx + 6, cy + 6), (cx - 6, cy + 6)], bl['g'] - 2, bl['g'] + 2.0, 4, 4)
            for k, (z0, z1, aa) in enumerate(((2.0, 12.0, a), (12.0, 19.0, a * 0.9), (19.0, 23.5, a * 0.8))):
                extrude(anchored(b, 'palace' if k == 1 else 'white'), [(cx - aa, cy - aa), (cx + aa, cy - aa), (cx + aa, cy + aa), (cx - aa, cy + aa)],
                        bl['g'] + z0, bl['g'] + z1, 4, 4 if k != 1 else 7.0, top=True, v0=bl['g'] + z0)
            dome(anchored(b, 'lead'), (cx, cy, bl['g'] + 23.5), a * 0.75, 3.5, seg=8, rings_n=2)
            if lod < 2:
                alem(b, cx, cy, bl['g'] + 26.8, h=1.5, r=0.1)
            b.ccap((cx, cy, bl['g'] - 2.0), (cx, cy, bl['g'] + 27.5), 5.5, solid=True)
            continue
        if bl['id'] == s['muayede'] and ty:
            muayede_ty(b, bl, lod)
            continue
        if bl['id'] == s['muayede']:
            cx, cy, ang, hl, hs, g = palace_building(b, bl, 26.0, wall='palace', roof_h=2.0)
            # the ceremonial hall's great dome (crown ≈ 36 m) rising over the roof
            dome(anchored(b, 'lead'), (cx, cy, g + 27.0), 17.0, 9.5, seg=24 if lod == 0 else 12, rings_n=4 if lod == 0 else 2)
            if lod < 2:
                loft(anchored(b, 'palace'), [ring(17.2, 24 if lod == 0 else 12, c=(cx, cy))] * 2, [g + 25.0, g + 27.0], 4, 2.0, v0=g + 25.0)
            b.ccap((cx, cy, g + 26.0), (cx, cy, g + 36.5), 17.0)
            continue
        if 'Selamlık' in nm:
            H = 16.0 - (bl['g'] - g_mu) if ty else 22.0
        elif 'Harem' in nm:
            H = 16.0 - (bl['g'] - g_mu) if ty else 19.0
        elif 'Resim' in nm:
            H = 18.0
        elif 'Kapı' in nm:
            H = 14.0
        else:
            H = bl['height'] or (bl['levels'] * 5.0 if bl['levels'] else 10.0)
        if ty:
            # the long white wings: whole storeys of window bays (~6.5 m a storey, bays 1.6 x narrower) whatever the
            # wing's height over its own ground, so the façade rhythm runs on without a plain wall
            nst = max(1, round(H / 6.5))
            palace_building(b, bl, H, wall='palace_ty', roof_h=min(3.0, H * 0.15), ts=(H / nst / 1.6, H / nst))
            continue
        palace_building(b, bl, H, wall='palace' if H >= 14 else 'white', roof_h=min(3.0, H * 0.15))
    if ty:
        dolmabahce_quay(b, lod)
    return b


# the shore in front of the palace (OSM natural=coastline way 4512609, ODbL; model frame), south-west -> north-east
DOLMA_SHORE = [(-318.38, -193.57), (-312.32, -186.74), (158.91, 3.65), (189.88, 16.35), (245.52, 37.95), (284.37, 53.27),
               (342.42, 76.18), (381.71, 91.56)]
DOLMA_GATES = (-235.0, -120.0, -40.0, 60.0, 200.0, 320.0)      # sea gates along the quay (x, model frame)


def muayede_ty(b, bl, lod):
    """The Muayede block as the photo reads it from the water: the footprint at the wings' eave (16 m over its ground,
    so the long white front runs on unbroken), and a central pavilion only a little higher (+6 m), projecting 0.6 m
    from the front, with two tall storeys of bays, a white cornice, an attic parapet with urns and a low hipped roof."""
    cx, cy, ang, hl, hs, g = palace_building(b, bl, 16.0, wall='palace_ty', roof_h=0.0, ts=(5.0, 8.0))
    ca, sa = math.cos(ang), math.sin(ang)
    rect = lambda a_, b_: [(cx + ca * u - sa * v, cy + sa * u + ca * v) for u, v in ((-a_, -b_), (a_, -b_), (a_, b_), (-a_, b_))]
    A, B, H = 21.0, hs + 0.6, 22.0
    extrude(anchored(b, 'palace_ty'), rect(A, B), g - 4.0, g + H, 6.25, 10.0, top=False, v0=g)
    extrude(anchored(b, 'white'), rect(A + 0.5, B + 0.5), g + H, g + H + 0.7, 4, 1, top=True, bottom=True)    # cornice (capped ledge)
    extrude(anchored(b, 'white'), rect(A + 0.2, B + 0.2), g + H + 0.7, g + H + 2.0, 4, 2, top=True)        # attic
    # the ridge along the longer side (gable_hip takes the long half axis first, along `ang`)
    if A >= B:
        gable_hip(anchored(b, 'lead'), cx, cy, ang, A - 0.5, B - 0.5, g + H + 2.0, 3.5)
    else:
        gable_hip(anchored(b, 'lead'), cx, cy, ang + math.pi / 2, B - 0.5, A - 0.5, g + H + 2.0, 3.5)
    if lod == 0:                                                     # urns on the attic, every ~5 m along the front
        for sgn in (-1, 1):
            for k in range(-4, 5):
                u, v = k * 5.0, sgn * (B + 0.2)
                x, y = cx + ca * u - sa * v, cy + sa * u + ca * v
                anchored(b, 'white').box((x - 0.35, y - 0.35, g + H + 2.0), (x + 0.35, y + 0.35, g + H + 2.9))
    if b.meta:
        b.meta.box((cx - A, cy - B, g - 4.0), (cx + A, cy + B, g + H + 5.5), b.name, ang)


def dolmabahce_quay(b, lod):
    """The quay: a level stone edge along the water's line (absolute +1.2 m, NOT re-snapped to the terrain: the runtime
    shifts only anchors on land, so an anchored edge on the shoreline would zigzag between water and land), a white
    parapet with piers, ornate sea gates; behind it a paved apron sloping to a row 16 m inland that is anchored to its
    own design ground (0 m) and follows the terrain, covering its beach / tree strip in front of the façade."""
    Z = 1.2
    step = {0: 10.0, 1: 30.0, 2: 80.0}[lod]               # LOD0: a pier every ~10 m (photo)
    P = []
    for (xa, ya), (xc, yc) in zip(DOLMA_SHORE[:-1], DOLMA_SHORE[1:]):
        n = max(1, int(math.ceil(math.hypot(xc - xa, yc - ya) / step)))
        P += [(xa + (xc - xa) * k / n, ya + (yc - ya) * k / n) for k in range(n)]
    P.append(DOLMA_SHORE[-1])
    nrm = []
    for i in range(len(P)):
        a, c = P[max(0, i - 1)], P[min(len(P) - 1, i + 1)]
        d = np.array(c) - np.array(a)
        d = d / max(np.hypot(*d), 1e-6)
        nrm.append(np.array([-d[1], d[0]]))                         # landward (left of travel: OSM coastline)
    for mb in b.mb.values():
        mb.anchor = None
    b._anchor = None
    if b.meta:
        b.meta.anchor = None
    mb = b['stone_plain']
    rows = []
    offs = ((0.0, Z, False), (7.0, Z, False), (16.0, 0.35, True), (32.0, 0.35, True)) if lod < 2 else ((0.0, Z, False), (16.0, 0.35, True))
    # LOD0/1: the bands 7 -> 16 -> 32 m inland are the palace's garden lawn (photo), not paving; it covers the sandy
    # DSM bump in front of the wings. Visual only (no collision).
    # TODO(terrain grade zone 'dolmabahce_garden', data/ist/terrain_grade.json): once the baked terrain drops the DSM
    # bump here (~8 m -> ~2 m) and the model is re-anchored, the lawn can lie flat again.
    gm = b['garden'] if lod < 2 else mb
    grows = []
    for (x, y), nv in zip(P, nrm):
        row, grow = [], []
        for off, z, anc in offs:
            q = (x + nv[0] * off, y + nv[1] * off)
            mb.anchor = gm.anchor = (float(q[0]), 0.0, float(-q[1])) if anc else None
            row.append(mb.add_verts([(q[0], q[1], z)]))
            if lod < 2 and off > 0:
                grow.append(gm.add_verts([(q[0], q[1], z)]))
        mb.anchor = gm.anchor = None
        row.append(mb.add_verts([(x, y, -2.5)]))                    # quay face down into the water
        rows.append(row)
        grows.append(grow)
    k = len(offs)
    for A, C, GA, GC in zip(rows[:-1], rows[1:], grows[:-1], grows[1:]):
        for j in range(k - 1):                                      # apron (up)
            if lod < 2 and j >= 1:
                gm.face((GA[j - 1], GC[j - 1], GC[j], GA[j]), [(0, 0), (4, 0), (4, 4), (0, 4)])
                continue
            mb.face((A[j], C[j], C[j + 1], A[j + 1]), [(0, 0), (4, 0), (4, 4), (0, 4)])
        mb.face((A[k], C[k], C[0], A[0]), [(0, 0), (4, 0), (4, 1), (0, 1)])   # quay face (seaward)
    # no city trees on the quay and the garden front: the tree data plants a belt along the shore the photo has not
    if b.meta:
        b.meta.clear([(x - nv[0] * 4.0, y - nv[1] * 4.0) for (x, y), nv in zip(P, nrm)]
                     + [(x + nv[0] * 40.0, y + nv[1] * 40.0) for (x, y), nv in reversed(list(zip(P, nrm)))])
    # gate centres: interpolated on the shore polyline at x = gx (rigid, the same at every LOD)
    gates = []
    for gx in DOLMA_GATES:
        for (xa, ya), (xc, yc) in zip(DOLMA_SHORE[:-1], DOLMA_SHORE[1:]):
            if xa <= gx <= xc:
                t = (gx - xa) / (xc - xa)
                d = np.array([xc - xa, yc - ya]) / math.hypot(xc - xa, yc - ya)
                gates.append((np.array([xa + (xc - xa) * t, ya + (yc - ya) * t]), d))
                break
    # the sea railing (photo): a low white plinth Z..Z+0.7 at 0.4 m inland (outer / inner / top faces), a see-through
    # iron railing over it to Z+2.3 and tall white piers with lead caps at the stations; one collision box per segment
    w = b['white']
    zw, zr = Z + 0.7, Z + 2.3
    R = [(np.array(p_) + nv * 0.4, nv) for p_, nv in zip(P, nrm)]
    for (pa, na), (pc, nc) in zip(R[:-1], R[1:]):
        ao, ai, co, ci = pa - na * 0.22, pa + na * 0.22, pc - nc * 0.22, pc + nc * 0.22
        w.quad((ao[0], ao[1], Z), (co[0], co[1], Z), (co[0], co[1], zw), (ao[0], ao[1], zw), 2.0)   # sea side
        w.quad((ci[0], ci[1], Z), (ai[0], ai[1], Z), (ai[0], ai[1], zw), (ci[0], ci[1], zw), 2.0)   # land side
        w.quad((ao[0], ao[1], zw), (co[0], co[1], zw), (ci[0], ci[1], zw), (ai[0], ai[1], zw), 2.0)
        if b.meta:
            m_, d = (pa + pc) / 2, pc - pa
            b.meta.obox((m_[0], m_[1], Z - 1.0), (d[0], d[1]), 0.3, float(np.hypot(*d)) / 2 + 0.1, 3.3, b.name)
    if lod < 2:
        rail_band(b['rail'], [tuple(q) for q, _ in R], zw, zr, closed=False, ts=1.6)
        for (q, nv) in R:                                           # piers at the stations, not in a gateway
            if any(np.hypot(*(q - gc)) < 5.5 for gc, _ in gates):
                continue
            ang = math.atan2(nv[1], nv[0])
            ca, sa = math.cos(ang), math.sin(ang)
            sq = lambda r: [(q[0] + ca * u - sa * v, q[1] + sa * u + ca * v) for u, v in ((-r, -r), (r, -r), (r, r), (-r, r))]
            extrude(w, sq(0.6), Z, Z + 3.0, 2, 2, top=False)
            extrude(w, sq(0.75), Z + 3.0, Z + 3.3, 2, 1, top=True, bottom=True)
            if lod == 0:
                b['dark'].box((q[0] - 0.22, q[1] - 0.22, Z + 3.3), (q[0] + 0.22, q[1] + 0.22, Z + 4.0))     # lantern
    # sea gates: a white pier pair with lead caps and a 'palace' lintel panel over the opening
    for gc, d in gates:
        nv = np.array([-d[1], d[0]])
        c = gc + nv * 0.4
        ang = math.atan2(d[1], d[0])
        for sgn in (-1, 1):
            q = c + d * (sgn * 4.2)
            sq = lambda r: [(q[0] + math.cos(ang) * u - math.sin(ang) * v, q[1] + math.sin(ang) * u + math.cos(ang) * v)
                            for u, v in ((-r, -r), (r, -r), (r, r), (-r, r))]
            extrude(w, sq(1.1), Z, Z + 7.2, 2, 4, top=lod >= 2)
            if lod < 2:
                extrude(b['lead'], sq(1.3), Z + 7.2, Z + 7.8, 2, 1, top=True)
        if lod < 2:
            quad = [c - d * 3.1 - nv * 0.3, c + d * 3.1 - nv * 0.3, c + d * 3.1 + nv * 0.3, c - d * 3.1 + nv * 0.3]
            extrude(b['palace'], [tuple(p_) for p_ in quad], Z + 5.0, Z + 7.0, 6, 2.0, top=True, bottom=True)
        b.cbox((c[0] - 5.3, c[1] - 1.2, Z), (c[0] + 5.3, c[1] + 1.2, Z + 7.8), yaw=ang)


# ================================================================================================ skyscrapers
def skyline_buildings(key):
    """Apply city footprint ownership in map X/Z, before creating any mesh, light or collider."""
    with open(os.path.join(HERE, '../../data/ist/landmarks-exclude.json')) as src:
        owners = json.load(src)['landmarks']
    other = [v for k, v in owners.items() if k != key]
    ids = {osm for owner in other for osm in owner['osmIds']}
    zones = [zone for owner in other for zone in owner['zones']]
    group = SKY[key]

    def owned_elsewhere(part):
        if part['id'] in ids:
            return True
        p = np.asarray(part['poly'])
        q = np.roll(p, -1, axis=0)
        cross = p[:, 0] * q[:, 1] - q[:, 0] * p[:, 1]
        twice_area = cross.sum()
        if abs(twice_area) > 1e-6:
            cx, cy = ((p + q) * cross[:, None]).sum(axis=0) / (3 * twice_area)
        else:
            cx, cy = p.mean(axis=0)
        x, z = group['origin']['x'] + cx, group['origin']['z'] - cy
        return any(point_in(zone, x, z) for zone in zones)

    for index, building in enumerate(group['buildings']):
        if not owned_elsewhere(building):
            yield index, {**building, 'parts': [p for p in building['parts'] if not owned_elsewhere(p)]}


def build_skyline(key):
    """A district's skyscrapers merged into two meshes per LOD (skyline.py): shared tinted curtain-wall glass + solid."""
    import skyline as SK
    s = SKY[key]
    buildings = list(skyline_buildings(key))

    def fn(lod):
        b = Build(key, s['name'], lod)
        for i, bl in buildings:
            P = [tuple(p) for p in bl['poly']]
            H = float(bl['height'])
            g = bl['g']
            cx, cy, ang, hl, hs = obb(P)
            set_anchor(b, cx, cy, g)
            if bl.get('tv'):
                # TV tower (Endem): slim concrete shaft, pod, antenna
                col, grey = SK.hexcol('#E8E8E4'), SK.hexcol('#B8BCBE')
                r0 = max(4.0, min(hs, 9.0))
                n = 12 if lod < 2 else 8
                S = anchored(b, 'sky_solid')
                SK.frustum(S, ring(r0, n, c=(cx, cy)), ring(r0 * 0.6, n, c=(cx, cy)), g - 4, g + H * 0.62, col, uv=False)
                SK.frustum(S, ring(r0 * 0.6, n, c=(cx, cy)), ring(r0 * 1.7, n, c=(cx, cy)), g + H * 0.62, g + H * 0.66, col, uv=False)
                SK.frustum(S, ring(r0 * 1.7, n, c=(cx, cy)), ring(r0 * 1.7, n, c=(cx, cy)), g + H * 0.66, g + H * 0.72, grey, uv=False)
                SK.frustum(S, ring(r0 * 1.7, n, c=(cx, cy)), ring(r0 * 0.5, n, c=(cx, cy)), g + H * 0.72, g + H * 0.75, col, uv=False)
                SK.cap(S, ring(r0 * 0.5, n, c=(cx, cy)), g + H * 0.75, col)
                SK.mast(S, cx, cy, g + H * 0.75, H * 0.25, 1.4, 0.3, 6 if lod < 2 else 4, grey)
                b.ccap((cx, cy, g - 4), (cx, cy, g + H * 0.75), r0 * 1.7, solid=True)
                b.ccap((cx, cy, g + H * 0.75), (cx, cy, g + H), 1.5, solid=True)
                b.light((cx, cy, g + H + 0.5), '#ff2a14', size=6.0, period=1.5)
                continue
            SK.tower(b, bl, lod, i, anchored)
        return b
    export_landmark(key, s['name'], fn, (s['origin']['x'], s['origin']['z']), 0.0, base='absolute', dists=(3500, 16000),
                    extra={'anchored': True})


# ================================================================================================ extra materials
def palace_mats():
    """White palace facade with tall windows (Dolmabahçe) added to the shared sets."""
    for lod in (0, 1, 2):
        M = mats(lod)
        if 'palace' in M:
            continue
        if lod == 2:
            M['palace'] = material(f'ist{lod}_palace_emit', color=lin('#E9E4D8'), rough=0.8, emissive=lin('#FFE2B8'), emissive_strength=0.2)
            continue
        a, o_, n_, e = tx.window_facade(f'ist_palace{lod}', size=512 if lod == 0 else 128, cols=3, rows=2, frame='#EDE8DC',
                                        glass='#2B3238', win_w=0.36, win_h=0.62, seed=381, lit=0.0, recess=False, streaks=0.02,
                                        glass_var=0.05)
        M['palace'] = material(f'ist{lod}_palace_emit', albedo=a, rough=0.75, emissive_img=a, emissive_strength=0.22)


LANDMARKS = {
    'galata_kulesi': lambda: export_landmark('galata_kulesi', 'Galata Kulesi', build_galata, site('galata_kulesi')[1], 0.0,
                                             base='terrain', footprint=circle_fp(8.7), dists=(1500, 7000)),
    'kiz_kulesi': lambda: export_landmark('kiz_kulesi', 'Kız Kulesi', build_kiz, site('kiz_kulesi')[1], 0.0, base='absolute',
                                          dists=(1500, 7000)),
    'camlica_kulesi': lambda: export_landmark('camlica_kulesi', 'Çamlıca Kulesi', build_camlica_tv, site('camlica_kulesi')[1], 0.0,
                                              base='terrain', footprint=circle_fp(12.5), dists=(3000, 15000)),
    'camlica_camii': lambda: export_mosque('camlica_camii', 'Çamlıca Camii', spec_camlica, dists=(2600, 11000)),
    'sultanahmet': lambda: export_mosque('sultanahmet', 'Sultanahmet Camii', spec_sultanahmet),
    'suleymaniye': lambda: export_mosque('suleymaniye', 'Süleymaniye Camii', spec_suleymaniye),
    'yeni_cami': lambda: export_mosque('yeni_cami', 'Yeni Cami', spec_yeni_cami, dists=(1800, 8000)),
    # semi-dome tympanum variants (group 'ty', the game's default; ?lm=old = the live ids above): built only when named
    'camlica_camii_ty': lambda: export_mosque('camlica_camii', 'Çamlıca Camii', lambda: spec_camlica(tymp=True), dists=(2600, 11000),
                                                tymp=True),
    'sultanahmet_ty': lambda: export_mosque('sultanahmet', 'Sultanahmet Camii', spec_sultanahmet, tymp=True),
    'suleymaniye_ty': lambda: export_mosque('suleymaniye', 'Süleymaniye Camii', spec_suleymaniye, tymp=True),
    'yeni_cami_ty': lambda: export_mosque('yeni_cami', 'Yeni Cami', lambda: spec_yeni_cami(tymp=True), dists=(1800, 8000), tymp=True),
    'kiz_kulesi_ty': lambda: export_landmark('kiz_kulesi_ty', 'Kız Kulesi', build_kiz_ty, site('kiz_kulesi')[1], 0.0,
                                             base='absolute', dists=(1500, 7000), extra={'group': 'ty', 'replaces': 'kiz_kulesi'}),
    'ayasofya': lambda: export_landmark('ayasofya', 'Ayasofya-i Kebir Camii', build_ayasofya, site('ayasofya')[1], site('ayasofya')[2],
                                        base='terrain', footprint=[(-33, -38), (33, -38), (33, 38), (-33, 38), (0, 0)], dists=(2200, 9000)),
    'haydarpasa': lambda: export_landmark('haydarpasa', 'Haydarpaşa Garı', build_haydarpasa, site('haydarpasa')[1], site('haydarpasa')[2],
                                          base='terrain', footprint=[tuple(p) for p in site('haydarpasa')[0]['outline']][::4] + [(0, 0)],
                                          dists=(1500, 7000)),
    'rumeli_hisari': lambda: export_landmark('rumeli_hisari', 'Rumeli Hisarı', build_rumeli, site('rumeli_hisari')[1], 0.0,
                                             base='absolute', dists=(1800, 8000), extra={'anchored': True}),
    'topkapi': lambda: export_landmark('topkapi', 'Topkapı Sarayı', build_topkapi, site('topkapi')[1], 0.0, base='absolute',
                                       dists=(1800, 8000), extra={'anchored': True}),
    'dolmabahce': lambda: export_landmark('dolmabahce', 'Dolmabahçe Sarayı', build_dolmabahce, site('dolmabahce')[1], 0.0,
                                          base='absolute', dists=(1800, 8000), extra={'anchored': True}),
    'dolmabahce_ty': lambda: export_landmark('dolmabahce_ty', 'Dolmabahçe Sarayı', lambda lod: build_dolmabahce(lod, ty=True),
                                             site('dolmabahce')[1], 0.0, base='absolute', dists=(1800, 8000),
                                             extra={'anchored': True, 'group': 'ty', 'replaces': 'dolmabahce'}),
}
for _k in SKY:
    LANDMARKS[_k] = (lambda k: (lambda: build_skyline(k)))(_k)


def main():
    reset_scene()
    palace_mats()
    names = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [k for k in LANDMARKS if not k.endswith('_ty')]
    for n in names:
        LANDMARKS[n]()


if __name__ == '__main__':
    main()
