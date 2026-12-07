"""İstanbul A-group mosques (docs/map/harita-v2.md "Simge yapılar"): 13 Ottoman mosques from the parametric kit.

Run:  blender -b -P blender/landmarks_ist/mosques_a.py [-- fatih_camii yavuz_selim sehzade bayezid nuruosmaniye laleli
      mihrimah_edirnekapi ortakoy_camii dolmabahce_camii nusretiye kilic_ali_pasa mihrimah_uskudar yeni_valide]
      then  python3 tools/geo/mosques_a_index.py
Outputs: assets/ist/landmarks_a/<id>{,_lod1,_lod2}.glb + <id>.json + index_a.json — a folder of their own, so the live
index (tools/geo/landmarks_ist_index.py globs assets/ist/landmarks/) never picks them up; the game shows them only with
?lm=a (src/world-sf/landmarks_a.js). Frames / outlines: blender/landmarks_ist/layout_mosques_a.json
(tools/geo/mosques_a_layout.py, OSM footprints from the Geofabrik extract, tools/geo/mosques_a_pbf.py).

Frame (as istkit.mosque): origin = centre of the main dome on the ground, +Y toward the qibla wall, +X to the right.
None of the 13 has building:part / dome / minaret tags in OSM (tools/mapexp/lm_coverage.py), so every spec is the OSM
footprint (frame, hall / courtyard extent) + published dimensions; minaret positions follow the published plan
(courtyard / portico corners) and are not surveyed. "tahmin" = estimate (no published figure found), from the
footprint's proportions and comparable mosques.

Published figures (sources: TDV İslâm Ansiklopedisi [TDV], ArchNet [AN], Wikipedia EN/TR [ENW/TRW], Fatih Kaymakamlığı
[FK], Vakıflar Restorasyon Yıllığı 9 [VGM], restoration reports; full list in CONTRACTS-IST.md §6.L):
  Fatih Camii (1463–70 Atik Sinan; rebuilt 1767–71 Mehmed Tahir Ağa): dome Ø26 m [FK, ENW, Kültür Portalı]; 4 semi-domes
    + 4 corner domes [AN, TDV]; hall ≈ courtyard size [AN]; courtyard 22 domes on 18 columns, the 7-dome son cemaat
    portico taller [FK]; 2 minarets × 2 şerefe at the portico ends [FK, TDV]. Crown 44 m, minarets 60 m: tahmin.
  Yavuz Selim (1522, Acem Ali): dome Ø24.5 m, crown 32.5 m [AN, ENW (Goodwin)]; hall 24.35 × 24.30 m [TDV]; no semi-dome;
    a tabhane wing of 9 domed bays on each side [AN, FK]; 2 minarets × 1 şerefe at the wing / courtyard corners, 38 m
    [FK]; courtyard 22 domes on 18 columns [TRW] (20 [FK]).
  Şehzade (1544–48, Sinan): dome Ø19 m [ENW (Kuban), AN], crown 37 m [ENW, AN]; 4 semi-domes + 4 corner domes; hall and
    courtyard each 42 m square [AN]; courtyard 16 domes (5 per side) [FK, ENW]; lateral galleries ≈3 m deep [AN];
    2 minarets × 2 şerefe at the hall / courtyard corners, 55 m [ENW].
  Bayezid (1500–06): dome Ø16.78 m [TDV (A. Yüksel), FK]; crown 40 m tahmin (AN gives 44 m, read here as to the
    finial); 2 semi-domes on the qibla axis, 4 small
    domes per side aisle [TDV, AN]; hall ≈40 × 40 m outside [ENW]; courtyard 38.2 m square inside, 24 domes [FK, TDV];
    tabhane wings projecting at the courtyard end, 2 minarets × 1 şerefe at their outer ends 79 m apart [TDV, TRW].
    Minaret height 50 m: tahmin. (Beyazıt Kulesi is a separate landmark.)
  Nuruosmaniye (1748–55, Simeon Kalfa): dome Ø25.4 m [ENW (Rüstem)], crown 43.5 m [ENW, AN]; no semi-dome, dome on 4
    great arches, polygonal mihrab apse [TDV]; horseshoe courtyard ≈ hall size, no şadırvan [AN]; raised platform over a
    vaulted basement [TDV]; 2 minarets × 2 şerefe at the portico ends, 60 m [MCID Columbia]. Platform 4 m: tahmin.
  Laleli (1760–64, Mehmed Tahir Ağa): dome Ø12.5 m, crown 24.5 m [ENW (Rüstem 2019)]; on a high terrace over vaulted
    shops [ENW, TDV]; courtyard ≈2× the hall, 18 domes [TDV, FK]; 2 minarets × 1 şerefe at the portico corners [TDV].
    Terrace 6 m, minarets 40 m: tahmin.
  Mihrimah Sultan, Edirnekapı (c. 1563–70, Sinan): dome Ø20 m, crown 37 m [ENW, VGM 2014]; no semi-dome, four tympanum
    walls with three window rows, 4 polygonal corner towers [AN, TDV]; side aisles of 3 domed bays [AN]; courtyard
    57 × 21.5 m with 36 domes [TDV, AN]; 1 minaret × 1 şerefe at the west end of the portico [TDV]. Minaret 47 m: tahmin.
  Ortaköy / Büyük Mecidiye (1854–56, Nikoğos Balyan): dome Ø13.85 m, rise 5.90 m, drum springing 19.70 m, top 25.60 m
    [Ersen–Koçak 2014 restoration report]; hall 13.0 m square [same]; no courtyard; U-shaped 2-storey royal pavilion on the
    entrance side holding the 2 minarets × 1 şerefe [TDV]; raised ≈2 m above the quay. Minarets 37 m: tahmin.
  Dolmabahçe / Bezm-i Âlem Valide Sultan (1853–55, Garabet Balyan): hall 25 × 25 m [AN, Özel 2010 (İTÜ)]; dome on 4
    arches, rectangular corner weight towers [TDV]; 2-storey royal pavilion across the front with L wings; 2 minarets ×
    1 şerefe at the pavilion corners, 40.25 m [ENW (Brebbia & Binda)]; courtyard walls demolished c. 1948. Dome Ø17 m,
    crown 30 m: tahmin.
  Nusretiye (1823–26, Krikor Balyan): dome Ø15 m, inner height 29 m, hall 15.5 m square [TRW]; pear-shaped weight
    towers, 5-sided half-domed mihrab apse [TDV]; outer side arcades [AN]; 3-dome portico flanked by a two-winged royal
    pavilion; no courtyard; high base; 2 very slender minarets × 2 şerefe at the W and E corners [TDV]. Minarets 46 m,
    base 2.5 m: tahmin.
  Kılıç Ali Paşa (1578–80, Sinan): dome Ø12.7 m [TDV, ENW]; 2 semi-domes on the qibla axis (Ayasofya-like), small
    mihrab apse [TDV, AN]; 31.5 × 26 m without the portico [AN]; 5-dome inner portico + sloping-roofed outer portico on
    3 sides [ENW, TDV]; walled forecourt, no arcaded courtyard; 1 minaret × 1 şerefe at the west corner [TDV]. Crown 26 m,
    minaret 45 m: tahmin.
  Mihrimah Sultan, Üsküdar / İskele (1543–48, Sinan): dome Ø11.4 m outer [ENW, TRW], crown 24.2 m [ENW, Yeni Rehber
    Ans.]; 3 semi-domes (qibla + both sides) [TDV, AN]; ≈27.3 × 21.8 m [Yeni Rehber Ans.]; double portico: 5-dome inner
    + wooden-roofed outer on 3 sides; ≈2 m above the road; 2 minarets × 1 şerefe at the entrance corners [AN]. Minarets
    42 / 44 m: tahmin.
  Yeni Valide, Üsküdar (1708–11): octagonal support system with 4 corner exedrae, 8 round weight towers, 24 drum windows
    [TDV, Gündoğdu 2014]; courtyard longer than the hall, 17 domes on 3 sides [kulturenvanteri, Gündoğdu]; 2 minarets ×
    2 şerefe at the portico ends, 56 m [kulturenvanteri]. Dome Ø15 m, crown 32 m: tahmin.
"""
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import istkit  # noqa: E402
import lmkit  # noqa: E402
from istkit import (Build, export_landmark, loft, ring, extrude, dome, half_dome, minaret, mosque, alem, gable_hip,  # noqa: E402
                    V, np, reset_scene)

# own output folder (see the docstring): export_landmark reads istkit.OUT / URL, Meta.save reads lmkit.OUT at call time
OUT_A = os.path.join(lmkit.REPO, 'assets', 'ist', 'landmarks_a')
istkit.OUT = OUT_A
istkit.URL = 'assets/ist/landmarks_a/'
lmkit.OUT = OUT_A

LAYOUT_A_PATH = os.path.join(HERE, 'layout_mosques_a.json')
LAYOUT_A = json.load(open(LAYOUT_A_PATH)) if os.path.exists(LAYOUT_A_PATH) else {'sites': {}}
DEG = math.pi / 180


def site(k):
    s = LAYOUT_A['sites'][k]
    return s, (s['origin']['x'], s['origin']['z']), s['heading']


# ================================================================================================ helpers
def lift(b, marks, dz):
    """Raise everything added to b since `marks` (vertex counts per material key, collision count) by dz."""
    if not dz:
        return
    vmarks, cmark = marks
    for k, mb in b.mb.items():
        i0 = vmarks.get(k, 0)
        mb.v[i0:] = [(x, y, z + dz) for x, y, z in mb.v[i0:]]
    if b.meta:
        for e in b.meta.d['collision'][cmark:]:
            if e['t'] == 'box':
                e['c'][1] = round(e['c'][1] + dz, 3)
            else:
                e['a'][1] = round(e['a'][1] + dz, 3)
                e['b'][1] = round(e['b'][1] + dz, 3)


def mark(b):
    return {k: len(mb.v) for k, mb in b.mb.items()}, (len(b.meta.d['collision']) if b.meta else 0)


def rect(x0, x1, y0, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


def block(b, x0, x1, y0, y1, z0, z1, wall='wall', roof='lead', ts=8.0):
    """Walled block with windows (wall texture), flat lead roof slab, collision box."""
    P = rect(x0, x1, y0, y1)
    extrude(b[wall], P, z0, z1, ts_u=ts, ts_v=max(2.0, (z1 - max(z0, 0.0)) / 2.6), top=False, v0=max(z0, 0.0))
    b[roof].polygon([(p[0], p[1], z1) for p in P])
    b.cbox((x0, y0, z0), (x1, y1, z1))


def platform(b, x0, x1, y0, y1, h):
    """Raised stone platform / substructure (mosque floor at z = h), skirt down to -4 m."""
    P = rect(x0, x1, y0, y1)
    extrude(b['rubble'], P, -4.0, h, 4, 4, top=False)
    b['stone_plain'].polygon([(p[0], p[1], h) for p in P])
    b.cbox((x0, y0, -4.0), (x1, y1, h))


def dome_row(b, xa, ya, xb, yb, n, z, r, lod, h_ratio=0.8):
    """n small lead domes evenly along a line (porticoes, tabhane bays, side aisles); LOD0/1 only."""
    if lod >= 2 or n <= 0:
        return
    for k in range(n):
        t = (k + 0.5) / n
        dome(b['lead'], (xa + (xb - xa) * t, ya + (yb - ya) * t, z), r, r * h_ratio, seg=8 if lod == 0 else 6, rings_n=2)


def domed_block(b, x0, x1, y0, y1, z0, h, nx, ny, lod, wall='wall'):
    """Low block roofed by an nx × ny grid of small domes (tabhane wings, side aisles)."""
    block(b, x0, x1, y0, y1, z0, z0 + h, wall=wall)
    if lod >= 2:
        return
    sx, sy = (x1 - x0) / nx, (y1 - y0) / ny
    r = min(sx, sy) * 0.42
    for i in range(nx):
        for j in range(ny):
            dome(b['lead'], (x0 + sx * (i + 0.5), y0 + sy * (j + 0.5), z0 + h), r, r * 0.75, seg=8 if lod == 0 else 6, rings_n=2)


def portico(b, x0, x1, y0, y1, z0, h, n, lod, along='x'):
    """Son cemaat portico: open arcade (window texture on the outer face), lead slab, a row of n domes."""
    block(b, x0, x1, y0, y1, z0, z0 + h)
    if along == 'x':
        dome_row(b, x0, (y0 + y1) / 2, x1, (y0 + y1) / 2, n, z0 + h, min((x1 - x0) / n, y1 - y0) * 0.42, lod)
        portico_columns(b, x0, x1, y0 - 0.5, n, h, lod, z0)
    else:
        dome_row(b, (x0 + x1) / 2, y0, (x0 + x1) / 2, y1, n, z0 + h, min((y1 - y0) / n, x1 - x0) * 0.42, lod)


def lean_to(b, x0, x1, y0, y1, z0, h, roof_h, lod, wall='wall'):
    """Low outer portico / pavilion wing with a hipped lead roof (Kılıç Ali Paşa, Mihrimah Üsküdar outer porticoes)."""
    extrude(b[wall], rect(x0, x1, y0, y1), z0 - 3.0, z0 + h, ts_u=6.0, ts_v=h, top=False, v0=z0)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    hl, hs = (x1 - x0) / 2, (y1 - y0) / 2
    ang = 0.0
    if hs > hl:
        hl, hs, ang = hs, hl, math.pi / 2
    gable_hip(b['lead'], cx, cy, ang, hl + 0.4, hs + 0.4, z0 + h, roof_h)
    b.cbox((x0, y0, z0 - 3.0), (x1, y1, z0 + h + roof_h))


def apse(b, y, w, h, lod, z0=0.0):
    """Polygonal mihrab apse projecting from the qibla wall at y (half-octagon walls + half dome)."""
    r = w / 2
    n = 4 if lod < 2 else 2
    pts = [(r * math.cos(math.pi * i / n), y + r * math.sin(math.pi * i / n)) for i in range(n + 1)]
    for (xa, ya), (xb, yb) in zip(pts[:-1], pts[1:]):
        b['wall'].quad((xa, ya, z0 - 3.0), (xb, yb, z0 - 3.0), (xb, yb, z0 + h), (xa, ya, z0 + h), ts=4.0)
    half_dome(b['lead'], (0, y, z0 + h), r, r * 0.8, math.pi / 2, seg=6 if lod < 2 else 4, rings_n=2 if lod < 2 else 1)
    b.cbox((-r, y, z0 - 3.0), (r, y + r, z0 + h + r * 0.8))


def court_u(b, pts_out, pts_in, h, n_domes, lod, z0=0.0):
    """Non-rectangular courtyard (Nuruosmaniye's horseshoe): outer wall ring, lead portico roof between the outer and
    inner outlines (same vertex count, both open and clockwise as horseshoe() returns them; faces are wound for that),
    dome per portico bay, stone floor."""
    W, L = b['wall'], b['lead']
    extrude(W, pts_out, z0 - 3.0, z0 + h, ts_u=6.0, ts_v=h, top=False, v0=z0)
    n = len(pts_out)
    for i in range(n - 1):
        a0, a1, b0, b1 = pts_out[i], pts_out[i + 1], pts_in[i], pts_in[i + 1]
        L.quad((a1[0], a1[1], z0 + h), (a0[0], a0[1], z0 + h), (b0[0], b0[1], z0 + h), (b1[0], b1[1], z0 + h))
        if lod < 2:
            W.quad((b0[0], b0[1], z0), (b1[0], b1[1], z0), (b1[0], b1[1], z0 + h), (b0[0], b0[1], z0 + h),
                   uv=[(0, 0), (math.hypot(b1[0] - b0[0], b1[1] - b0[1]) / 5, 0),
                       (math.hypot(b1[0] - b0[0], b1[1] - b0[1]) / 5, 1.0), (0, 1.0)])
    if lod < 2:
        mids = [((pts_out[i][0] + pts_in[i][0] + pts_out[i + 1][0] + pts_in[i + 1][0]) / 4,
                 (pts_out[i][1] + pts_in[i][1] + pts_out[i + 1][1] + pts_in[i + 1][1]) / 4) for i in range(n - 1)]
        step = max(1, (n - 1) // max(1, n_domes))
        for k, (mx, my) in enumerate(mids[::step][:n_domes]):
            dome(L, (mx, my, z0 + h), 2.6, 2.1, seg=8 if lod == 0 else 6, rings_n=2)
    b['stone_plain'].polygon([(p[0], p[1], z0 + 0.05) for p in pts_in[::-1]])
    xs = [p[0] for p in pts_out]
    ys = [p[1] for p in pts_out]
    b.cbox((min(xs), min(ys), z0 - 3.0), (max(xs), max(ys), z0 + h + 1.5))


def tower(b, x, y, z0, z1, r, lod, sides=8):
    """Weight tower / corner turret with a small lead dome (or a pear-shaped cap when `pear`)."""
    n = sides if lod < 2 else 4
    loft(b['stone'], [ring(r, n, c=(x, y)), ring(r, n, c=(x, y))], [z0, z1], 3, 3)
    dome(b['lead'], (x, y, z1), r * 1.05, r * 1.2, seg=n, rings_n=2 if lod < 2 else 1)
    if lod < 2:
        alem(b, x, y, z1 + r * 1.15, h=1.6, r=0.1)


def tympana(b, R, zb, z_top, lod):
    """Mihrimah Edirnekapı: the four great tympanum walls (window rows, wall texture) rising above the aisle roofs to the
    drum, each crowned by a shallow stone arch band."""
    sq = R * 1.02 + 0.06
    for i in range(4):
        a = i * math.pi / 2
        c, s = math.cos(a), math.sin(a)
        p0 = (sq * c - sq * s, sq * s + sq * c)
        p1 = (sq * c + sq * s, sq * s - sq * c)
        W = b['wall']
        W.quad((p1[0], p1[1], zb), (p0[0], p0[1], zb), (p0[0], p0[1], z_top), (p1[0], p1[1], z_top),
               uv=[(0, 0), (7, 0), (7, 3), (0, 3)])


def minarets(b, M, lod, z0=0.0, balcony=None, cap_ratio=0.18):
    """[x, y, H, şerefe, r (, z0)] — LOD2 minarets get 4 sides (budget)."""
    for m in M:
        x, y, H, sh, r = m[:5]
        zz = m[5] if len(m) > 5 else z0
        minaret(b, x, y, zz, H, r=r, sherefe=sh, sides={0: 16, 1: 10, 2: 4}[lod], balcony=balcony, cap_ratio=cap_ratio)


def columns(b, pts, r, h, lod, z0=0.0):
    """Arcade columns (LOD0 only): marble shafts with a cap block at each point."""
    if lod > 0:
        return
    for x, y in pts:
        b['stone_plain'].cylinder((x, y, z0), r, h - 0.5, sides=8, cap_top=False)
        b['stone_plain'].box((x - r * 1.4, y - r * 1.4, z0 + h - 0.5), (x + r * 1.4, y + r * 1.4, z0 + h))


def court_columns(b, court, lod, pw=7.0):
    """Columns along the inner face of a mosque() courtyard (one per portico bay)."""
    if lod > 0 or not court:
        return
    cw, cd, ccy, ch, nl, ns = court
    ix, iy = cw / 2 - pw, cd / 2 - pw
    pts = []
    for k in range(nl + 1):
        x = -ix + 2 * ix * k / nl
        pts += [(x, ccy - iy), (x, ccy + iy)]
    for k in range(1, ns):
        y = ccy - iy + 2 * iy * k / ns
        pts += [(-ix, y), (ix, y)]
    columns(b, pts, 0.38, ch - 1.2, lod)


def portico_columns(b, x0, x1, y, n, h, lod, z0=0.0):
    columns(b, [(x0 + (x1 - x0) * k / n, y) for k in range(n + 1)], 0.4, h, lod, z0)


def lod_spec(spec, lod):
    """Per-LOD mosque() spec: finer domes at LOD0/1 (budget A: LOD0 15–25k, LOD1 4–6k), no turrets / corner domes at
    LOD2, minarets built separately (minarets())."""
    s = dict(spec)
    s.pop('minarets', None)
    s.setdefault('seg', {0: 40, 1: 24, 2: 10}[lod])
    s.setdefault('rings', {0: 10, 1: 6, 2: 3}[lod])
    if lod == 2:
        s['turrets'] = False
        s['corner_domes'] = []
        s['exedrae'] = {}
    return s


def kit(b, spec, lod):
    """istkit.mosque() at this LOD + courtyard arcade columns."""
    mosque(b, lod_spec(spec, lod))
    court_columns(b, spec.get('court'), lod)


def dome_z(crown, rise, drum):
    """(zb, dh): drum springing height and drum height for a dome of outer rise `rise` reaching `crown`."""
    return crown - rise - drum, drum


def new(lid, lod):
    s = site(lid)[0]
    return Build(lid, s['name'], lod), s


# ================================================================================================ Tarihi Yarımada
def build_fatih(lod):
    b, s = new('fatih_camii', lod)
    zb, dh = dome_z(44.0, 10.0, 4.0)
    spec = {'hall': [52.0, 51.8, 20.0, 0.0], 'dome': [26.0, zb, dh, 44.0], 'semis': ['+y', '-y', '+x', '-x'],
            'turrets': True, 'turret_r': 2.4,
            'corner_domes': [[sx * 19.6, sy * 19.6, 10.0, 24.0] for sx in (-1, 1) for sy in (-1, 1)],
            # courtyard to the outline's far end (OSM inner ring 37.4 × 27.5 m); 22 domes: 7 + 7 + 4 + 4 [FK]; its hall-side
            # row is the son cemaat portico (taller in reality: not modelled)
            'court': [51.4, 44.8, -48.3, 9.0, 7, 4]}
    kit(b, spec, lod)
    minarets(b, [[sx * 27.4, -27.6, 60.0, 2, 2.0] for sx in (-1, 1)], lod)
    return b


def build_yavuz(lod):
    b, s = new('yavuz_selim', lod)
    zb, dh = dome_z(32.5, 7.5, 2.0)
    spec = {'hall': [30.0, 30.0, 22.0, 0.0], 'dome': [24.5, zb, dh, 32.5], 'semis': [], 'turrets': True, 'turret_r': 1.6,
            'drum_windows': 20, 'court': [42.4, 38.2, -34.1, 9.0, 6, 5]}
    kit(b, spec, lod)
    # tabhane wings, 9 domed bays each (3 × 3) [AN, FK]
    for sx in (-1, 1):
        x0, x1 = sorted((sx * 15.0, sx * 31.6))
        domed_block(b, x0, x1, -14.5, 14.5, -3.0, 13.0, 3, 3, lod)
    minarets(b, [[sx * 23.0, -16.6, 38.0, 1, 1.9] for sx in (-1, 1)], lod)
    return b


def build_sehzade(lod):
    b, s = new('sehzade', lod)
    zb, dh = dome_z(37.0, 8.0, 4.5)
    spec = {'hall': [42.0, 42.0, 16.0, 0.0], 'dome': [19.0, zb, dh, 37.0], 'semis': ['+y', '-y', '+x', '-x'],
            'turrets': True, 'turret_r': 2.3,
            'corner_domes': [[sx * 14.2, sy * 14.2, 7.6, 20.0] for sx in (-1, 1) for sy in (-1, 1)],
            # lateral galleries ≈3 m deep hiding the buttresses [AN]
            'side_galleries': [[-24.0, -21.0, -19.0, 19.0, 8.0, 0], [21.0, 24.0, -19.0, 19.0, 8.0, 0]],
            'court': [42.0, 40.0, -41.0, 9.0, 5, 3]}
    kit(b, spec, lod)
    minarets(b, [[sx * 22.6, -22.2, 55.0, 2, 2.0] for sx in (-1, 1)], lod)
    return b


def build_bayezid(lod):
    b, s = new('bayezid', lod)
    zb, dh = dome_z(40.0, 7.0, 4.0)
    spec = {'hall': [40.0, 41.8, 18.0, 0.0], 'dome': [16.8, zb, dh, 40.0], 'semis': ['+y', '-y'],
            'exedrae': {'+y': 2}, 'turrets': True, 'turret_r': 1.8,
            # 4 small domes over each side aisle [TDV, AN]
            'corner_domes': [[sx * 15.0, y, 7.0, 21.5] for sx in (-1, 1) for y in (-15.0, -5.0, 5.0, 15.0)],
            'court': [40.0, 42.7, -42.4, 9.0, 7, 5]}
    kit(b, spec, lod)
    # tabhane wings projecting at the courtyard end, minarets at their outer ends 79 m apart [TDV, TRW]
    for sx in (-1, 1):
        x0, x1 = sorted((sx * 20.0, sx * 37.5))
        domed_block(b, x0, x1, -26.0, -8.0, -3.0, 11.0, 3, 2, lod)
    minarets(b, [[sx * 39.5, -17.0, 50.0, 1, 1.9] for sx in (-1, 1)], lod)
    return b


def horseshoe(hw, y_front, y_far, n_arc):
    """U outline (CW seen from +Z, from the right front corner): straight sides from y_front, semicircular end
    reaching y_far."""
    cy = y_far + hw
    pts = [(hw, y_front), (hw, cy)]
    for i in range(1, n_arc):
        t = math.pi * i / n_arc
        pts.append((hw * math.cos(t), cy - hw * math.sin(t)))
    pts += [(-hw, cy), (-hw, y_front)]
    return pts


def build_nuruosmaniye(lod):
    b, s = new('nuruosmaniye', lod)
    pz = 4.0                                    # platform over the vaulted basement (tahmin)
    platform(b, -21.0, 21.0, -56.0, 22.0, pz)
    m = mark(b)
    zb, dh = dome_z(43.5, 10.0, 4.0)
    spec = {'hall': [34.0, 35.6, 24.0, 0.0], 'dome': [25.4, zb, dh, 43.5], 'semis': [], 'turrets': True, 'turret_r': 2.4,
            'drum_windows': 32}
    kit(b, spec, lod)
    apse(b, 17.8, 11.0, 15.0, lod)
    # horseshoe courtyard (OSM inner ring ≈17.8 m wide, reaching 42.7 m out) with its portico, no şadırvan [AN]
    n_arc = 12 if lod < 2 else 4          # 14 portico segments → 14 domes [FK]
    court_u(b, horseshoe(16.5, -17.8, -51.5, n_arc), horseshoe(8.9, -24.8, -42.7, n_arc), 9.0, 14, lod)
    portico(b, -16.5, 16.5, -24.8, -17.8, 0.0, 11.0, 5, lod)
    lift(b, m, pz)
    # minarets at the portico ends (OSM man_made=tower nodes ≈ (-18, -18) / (21, -27): placed symmetric)
    minarets(b, [[sx * 19.0, -20.5, 60.0, 2, 2.0, pz] for sx in (-1, 1)], lod)
    return b


def build_laleli(lod):
    b, s = new('laleli', lod)
    pz = 6.0                                    # terrace over the vaulted shops (tahmin)
    platform(b, -17.0, 17.0, -44.0, 14.0, pz)
    m = mark(b)
    zb, dh = dome_z(24.5, 5.5, 3.0)
    spec = {'hall': [28.4, 22.4, 12.0, 0.0], 'dome': [12.5, zb, dh, 24.5], 'semis': ['+y', '-y'], 'turrets': True,
            'turret_r': 1.4, 'drum_windows': 24, 'drum_buttresses': False,
            'corner_domes': [[sx * 10.5, -7.5, 5.0, 14.0] for sx in (-1, 1)],
            'court': [28.4, 30.6, -26.5, 7.0, 5, 4]}
    kit(b, spec, lod)
    lift(b, m, pz)
    minarets(b, [[sx * 15.6, -12.4, 40.0, 1, 1.6, pz] for sx in (-1, 1)], lod)
    return b


def build_mihrimah_e(lod):
    b, s = new('mihrimah_edirnekapi', lod)
    zb, dh = dome_z(37.0, 7.5, 3.5)
    hh = 14.0
    spec = {'hall': [42.0, 30.0, hh, 0.0], 'dome': [20.0, zb, dh, 37.0], 'semis': [], 'turrets': True, 'turret_r': 2.6,
            'drum_windows': 24,
            # side aisles of 3 domed bays ≈6 m [AN]
            'corner_domes': [[sx * 15.7, y, 5.6, hh + 1.5] for sx in (-1, 1) for y in (-9.5, 0.0, 9.5)],
            # courtyard 57 × 21.5 m inside, madrasa porticoes with 36 domes [TDV, AN]
            'court': [70.0, 40.0, -35.0, 8.0, 11, 7]}
    kit(b, spec, lod)
    tympana(b, 10.0, hh, zb, lod)
    minarets(b, [[22.6, -16.8, 47.0, 1, 1.7]], lod)
    return b


# ================================================================================================ export
BUILDERS = {
    'fatih_camii': (build_fatih, (2200, 9000)),
    'yavuz_selim': (build_yavuz, (1800, 8000)),
    'sehzade': (build_sehzade, (1800, 8000)),
    'bayezid': (build_bayezid, (1800, 8000)),
    'nuruosmaniye': (build_nuruosmaniye, (1800, 8000)),
    'laleli': (build_laleli, (1300, 6000)),
    'mihrimah_edirnekapi': (build_mihrimah_e, (1800, 8000)),
}


def export(lid):
    fn, dists = BUILDERS[lid]
    s, o, h = site(lid)
    ol = s['outline']
    step = max(1, len(ol) // 24)
    fp = [tuple(p) for p in ol[::step]] + [(0.0, 0.0)]
    export_landmark(lid, s['name'], fn, o, h, base='terrain', footprint=fp, dists=dists,
                    extra={'group': 'A', 'osm': s['osm']})


def main():
    reset_scene()
    names = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else list(BUILDERS)
    for n in names:
        export(n)


if __name__ == '__main__':
    main()
