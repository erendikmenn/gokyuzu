"""İstanbul A-group mosques (docs/map/harita-v2.md "Simge yapılar"): 13 Ottoman mosques from the parametric kit.

Run:  blender -b -P blender/landmarks_ist/mosques_a.py [-- fatih_camii yavuz_selim sehzade bayezid nuruosmaniye laleli
      mihrimah_edirnekapi ortakoy_camii dolmabahce_camii nusretiye kilic_ali_pasa mihrimah_uskudar yeni_valide]
      then  GEO_REGION=ist .venv/bin/python tools/geo/landmarks_ist_index.py --groups-only
Outputs: assets/ist/landmarks/<id>{,_lod1,_lod2}.glb + <id>.json with "group": "a": the index builder writes them to
index_a.json (not index.json), the game loads them only with ?lm=a and then sinks the city buildings inside their
zones in data/ist/landmarks-exclude-a.json (written by mosques_a_layout.py). Frames / outlines:
blender/landmarks_ist/layout_mosques_a.json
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
    [Ersen–Koçak 2014 restoration report]; inner square 13.0 m [same] (outer 21 m square: OSM); no courtyard; U-shaped 2-storey royal pavilion on the
    entrance side holding the 2 minarets × 1 şerefe [TDV]; raised ≈2 m above the quay. Minarets 37 m: tahmin.
  Dolmabahçe / Bezm-i Âlem Valide Sultan (1853–55, Garabet Balyan): hall 25 × 25 m [AN, Özel 2010 (İTÜ)]; dome on 4
    arches, rectangular corner weight towers [TDV]; 2-storey royal pavilion across the front with L wings; 2 minarets ×
    1 şerefe at the pavilion corners, 40.25 m [ENW (Brebbia & Binda)]; courtyard walls demolished c. 1948. Dome Ø20 m
    (nearly filling the square on its four arches), crown 30 m: tahmin.
  Nusretiye (1823–26, Krikor Balyan): dome Ø15 m, inner height 29 m, hall 15.5 m square [TRW]; pear-shaped weight
    towers, 5-sided half-domed mihrab apse [TDV]; outer side arcades [AN]; 3-dome portico flanked by a two-winged royal
    pavilion; no courtyard; high base; 2 very slender minarets × 2 şerefe at the W and E corners [TDV]. Minarets 46 m,
    base 2.5 m: tahmin.
  Kılıç Ali Paşa (1578–80, Sinan): dome Ø12.7 m [TDV, ENW]; 2 semi-domes on the qibla axis (Ayasofya-like), small
    mihrab apse [TDV, AN]; 31.5 × 26 m without the portico [AN]; 5-dome inner portico + sloping-roofed outer portico on
    3 sides [ENW, TDV] (modelled across the front only, as mapped); walled forecourt, no arcaded courtyard; 1 minaret × 1 şerefe on its OSM base at the portico's north corner. Crown 26 m,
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
from istkit import (Build, export_landmark, loft, ring, extrude, dome, half_dome, minaret, mosque, alem, gable_hip,  # noqa: E402
                    V, np, reset_scene)
from lmkit import polygon_hole  # noqa: E402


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


def platform(b, x0, x1, y0, y1, h, shops=False, lod=0):
    """Raised stone platform / substructure (mosque floor at z = h), skirt down to -4 m. shops: arched openings
    (window texture + LOD0 surrounds, one row) for the vaulted shops under Laleli's terrace."""
    P = rect(x0, x1, y0, y1)
    if shops:
        extrude(b['wall'], P, -4.0, h, ts_u=8.0, ts_v=h, top=False, v0=0.0)
        window_frames(b, P, 8.0, h, 0.0, h, lod, margin=1.0)
    else:
        extrude(b['rubble'], P, -4.0, h, 4, 4, top=False)
    b['stone_plain'].polygon([(p[0], p[1], h) for p in P])
    b.cbox((x0, y0, -4.0), (x1, y1, h))


def dome_row(b, xa, ya, xb, yb, n, z, r, lod, h_ratio=0.8):
    """n small lead domes evenly along a line (porticoes, tabhane bays, side aisles); LOD0/1 only."""
    if lod >= 2 or n <= 0:
        return
    for k in range(n):
        t = (k + 0.5) / n
        dome(b['lead'], (xa + (xb - xa) * t, ya + (yb - ya) * t, z), r, r * h_ratio, seg=20 if lod == 0 else 10, rings_n=5 if lod == 0 else 3)


def domed_block(b, x0, x1, y0, y1, z0, h, nx, ny, lod, wall='wall'):
    """Low block roofed by an nx × ny grid of small domes (tabhane wings, side aisles)."""
    block(b, x0, x1, y0, y1, z0, z0 + h, wall=wall)
    if lod >= 2:
        return
    sx, sy = (x1 - x0) / nx, (y1 - y0) / ny
    r = min(sx, sy) * 0.42
    for i in range(nx):
        for j in range(ny):
            dome(b['lead'], (x0 + sx * (i + 0.5), y0 + sy * (j + 0.5), z0 + h), r, r * 0.75, seg=20 if lod == 0 else 10, rings_n=5 if lod == 0 else 3)


def portico(b, x0, x1, y0, y1, z0, h, n, lod, along='x', cols=True):
    """Son cemaat portico: open arcade (window texture on the outer face), lead slab, a row of n domes. cols=False
    when an outer portico (lean_to) stands in front of it."""
    block(b, x0, x1, y0, y1, z0 - 3.0, z0 + h)          # skirt for sloping ground
    if along == 'x':
        dome_row(b, x0, (y0 + y1) / 2, x1, (y0 + y1) / 2, n, z0 + h, min((x1 - x0) / n, y1 - y0) * 0.42, lod)
        if cols:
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
        if lod == 1:
            W.quad((b0[0], b0[1], z0), (b1[0], b1[1], z0), (b1[0], b1[1], z0 + h), (b0[0], b0[1], z0 + h),
                   uv=[(0, 0), (math.hypot(b1[0] - b0[0], b1[1] - b0[1]) / 5, 0),
                       (math.hypot(b1[0] - b0[0], b1[1] - b0[1]) / 5, 1.0), (0, 1.0)])
        elif lod == 0:
            # open arcade: spandrel band above the springing, columns at the bay lines, arches between them
            # (the ring is clockwise, so arch(q, p) faces the court)
            zc = z0 + h * 0.55
            S = b['stone_plain']
            S.quad((b0[0], b0[1], zc), (b1[0], b1[1], zc), (b1[0], b1[1], z0 + h), (b0[0], b0[1], z0 + h))
            S.quad((b0[0], b0[1], z0 + h), (b1[0], b1[1], z0 + h), (b1[0], b1[1], zc), (b0[0], b0[1], zc))
            L_ = math.hypot(b1[0] - b0[0], b1[1] - b0[1])
            k_n = max(1, round(L_ / 4.0))
            pts = [(b0[0] + (b1[0] - b0[0]) * k / k_n, b0[1] + (b1[1] - b0[1]) * k / k_n) for k in range(k_n + 1)]
            columns(b, pts[:-1] if i < n - 2 else pts, 0.38, h * 0.55, lod, z0)
            # portico width = perpendicular distance from the outer vertex to this inner edge
            depth = abs((a0[0] - b0[0]) * (b1[1] - b0[1]) - (a0[1] - b0[1]) * (b1[0] - b0[0])) / L_ * 0.9
            for p_, q_ in zip(pts[:-1], pts[1:]):
                arch(b, q_, p_, zc, lod, depth=depth, rise=z0 + h - zc - 0.15)
    if lod < 2:
        mids = [((pts_out[i][0] + pts_in[i][0] + pts_out[i + 1][0] + pts_in[i + 1][0]) / 4,
                 (pts_out[i][1] + pts_in[i][1] + pts_out[i + 1][1] + pts_in[i + 1][1]) / 4) for i in range(n - 1)]
        step = max(1, (n - 1) // max(1, n_domes))
        for k, (mx, my) in enumerate(mids[::step][:n_domes]):
            dome(L, (mx, my, z0 + h), 2.6, 2.1, seg=20 if lod == 0 else 10, rings_n=5 if lod == 0 else 3)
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
        minaret(b, x, y, zz, H, r=r, sherefe=sh, sides={0: 24, 1: 12, 2: 4}[lod], balcony=balcony, cap_ratio=cap_ratio)


def columns(b, pts, r, h, lod, z0=0.0):
    """Arcade columns (LOD0 only): marble shafts with a cap block at each point."""
    if lod > 0:
        return
    for x, y in pts:
        b['stone_plain'].cylinder((x, y, z0), r, h - 0.5, sides=12, cap_top=False)
        b['stone_plain'].box((x - r * 1.4, y - r * 1.4, z0 + h - 0.5), (x + r * 1.4, y + r * 1.4, z0 + h))


def window_frames(b, poly, ts_u, ts_v, v0, z_top, lod, win_w=0.30, win_h=0.62, yc=0.48, out=0.16, margin=1.5,
                  arched=False):
    """LOD0: projecting stone surrounds (jambs, sill, lintel) on the painted windows of a wall extruded by
    istkit.extrude(poly, ..., ts_u, ts_v, v0) with the 'wall' texture (arched_window_tex: one window per tile, centre
    u 0.5 / v yc, width win_w, height win_h), so they sit exactly on the texture's openings. arched: jambs stop at the
    springing and an arch() band crowns each window (19th-century round-arched windows)."""
    if lod > 0:
        return
    from istkit import ccw
    S = b['stone_plain']
    P = ccw(poly)
    ww, wh = win_w * ts_u, win_h * ts_v
    per = 0.0
    for i in range(len(P)):
        a, c = P[i], P[(i + 1) % len(P)]
        L = math.hypot(c[0] - a[0], c[1] - a[1])
        if L < 1e-3:
            continue
        ux, uy = (c[0] - a[0]) / L, (c[1] - a[1]) / L
        nx, ny = uy, -ux                                   # outward normal of a CCW ring
        k0 = math.ceil(per / ts_u - 0.5)
        k = k0
        while (k + 0.5) * ts_u < per + L:
            s = (k + 0.5) * ts_u - per
            k += 1
            if s < margin + ww / 2 or s > L - margin - ww / 2:
                continue
            x, y = a[0] + ux * s, a[1] + uy * s
            j = 0
            while v0 + (j + yc + win_h / 2) * ts_v < z_top - 0.4:
                zc = v0 + (j + yc) * ts_v
                j += 1
                if zc - wh / 2 < 0.3:
                    continue
                c0 = V(x + nx * out / 2, y + ny * out / 2, 0.0)
                ax_u, ax_n, ax_z = V(ux, uy, 0), V(nx, ny, 0), V(0, 0, 1)
                t = 0.22                                    # frame band width
                parts = [(-(ww / 2 + t / 2), 0.0, t / 2, wh / 2 + t),       # jambs
                         ((ww / 2 + t / 2), 0.0, t / 2, wh / 2 + t),
                         (0.0, -(wh / 2 + t / 2), ww / 2 + t * 1.6, t / 2),   # sill
                         (0.0, wh / 2 + t, ww / 2 + t, t)]                  # lintel / hood
                if arched:
                    zs = wh / 2 - ww / 2                    # springing (relative to zc)
                    jz, jh = (zs - wh / 2 - t) / 2, (zs + wh / 2 + t) / 2
                    parts = [(-(ww / 2 + t / 2), jz, t / 2, jh), ((ww / 2 + t / 2), jz, t / 2, jh), parts[2]]
                    r = ww / 2 + t / 2
                    pa = (x + ux * r + nx * out, y + uy * r + ny * out)
                    pb = (x - ux * r + nx * out, y - uy * r + ny * out)
                    arch(b, pa, pb, zc + zs, lod, depth=out, n=8)        # faces outward (left of pa -> pb)
                for du, dz, hu, hz in parts:
                    S.obox(c0 + ax_u * du + V(0, 0, zc + dz), -ax_u, ax_n, ax_z, hu, out / 2, hz, faces='xXYzZ')  # right-handed
        per += L


def arch(b, p0, p1, z_spring, lod, depth=0.7, n=8, rise=None):
    """Arcade arch (LOD0): a semicircular stone band between two column heads p0 -> p1 (on the arcade line), facing
    outward on the left of p0 -> p1, with its soffit. rise: max height above the springing (wide bays get a
    segmental-looking, vertically squashed arch so it stays under the portico roof)."""
    if lod > 0:
        return
    S = b['stone_plain']
    dx, dy = p1[0] - p0[0], p1[1] - p0[1]
    L = math.hypot(dx, dy)
    ux, uy = dx / L, dy / L
    nx, ny = -uy, ux                                  # outward normal (left of the direction)
    r = L / 2
    cx, cy = (p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2
    band = 0.45
    kz = 1.0 if rise is None else min(1.0, rise / (r + band))
    for i in range(n):
        t0, t1 = math.pi * i / n, math.pi * (i + 1) / n
        pts = []
        for t in (t0, t1):
            for rr in (r, r + band):
                pts.append((cx - ux * rr * math.cos(t), cy - uy * rr * math.cos(t), z_spring + rr * math.sin(t) * kz))
        (a_in, a_out, b_in, b_out) = pts
        off = (nx * 0.02, ny * 0.02, 0.0)
        f = [tuple(p[k] + off[k] for k in range(3)) for p in (a_in, b_in, b_out, a_out)]
        sof = [(a_in[0], a_in[1], a_in[2]), (a_in[0] - nx * depth, a_in[1] - ny * depth, a_in[2]),
               (b_in[0] - nx * depth, b_in[1] - ny * depth, b_in[2]), (b_in[0], b_in[1], b_in[2])]
        for q in (f, sof):            # both windings: single-sided materials, seen from the court and the portico
            S.quad(*q)
            S.quad(*q[::-1])


def court(b, court_spec, lod, pw=7.0, hall=None):
    """Portico courtyard (as istkit.mosque()'s, finer for the A budget): outer wall, lead portico roof, inner arcade
    (window texture + LOD0 columns and arches), nl / ns domes per long / short side, şadırvan, stone floor.
    court_spec: [w, d, cy, h, nl, ns (, pw (, trim))]. hall (x0, x1, y0, y1): the prayer hall rect; where the court's
    +y wall lies on the hall front, its inner face is left out over the hall's width (coplanar with the hall wall)."""
    cw, cd, ccy, ch, nl, ns = court_spec[:6]
    if len(court_spec) > 6:                     # optional 7th value: portico width
        pw = court_spec[6]
    trim = len(court_spec) > 7 and court_spec[7]   # 8th: dome rows of the side and hall-side porticoes stay
    #                                                 within the inner ring (narrow porticoes: no merged corner domes)
    W, L = b['wall'], b['lead']
    ax, ay = cw / 2, cd / 2
    outer = [(-ax, ccy - ay), (ax, ccy - ay), (ax, ccy + ay), (-ax, ccy + ay)]
    inner = [(-ax + pw, ccy - ay + pw), (ax - pw, ccy - ay + pw), (ax - pw, ccy + ay - pw), (-ax + pw, ccy + ay - pw)]
    extrude(W, outer, -3.0, ch, ts_u=6.0, ts_v=ch, top=False, v0=0.0)
    for i in range(4):
        a0, a1 = outer[i], outer[(i + 1) % 4]
        b0, b1 = inner[i], inner[(i + 1) % 4]
        L.quad((a0[0], a0[1], ch), (a1[0], a1[1], ch), (b1[0], b1[1], ch), (b0[0], b0[1], ch))
    if lod < 2:
        for i in range(4):
            a0, a1 = inner[i], inner[(i + 1) % 4]
            ln = math.hypot(a1[0] - a0[0], a1[1] - a0[1])
            W.quad((a1[0], a1[1], ch * 0.55), (a0[0], a0[1], ch * 0.55), (a0[0], a0[1], ch), (a1[0], a1[1], ch),
                   uv=[(0, 0.55), (ln / 5, 0.55), (ln / 5, 1.0), (0, 1.0)])
        for i in range(4):            # back of the portico: the outer wall seen from inside
            a0, a1 = outer[i], outer[(i + 1) % 4]
            segs = [(a0, a1)]
            if i == 2 and hall is not None and abs(ccy + ay - hall[2]) < 0.05:
                # +y side (a0.x = ax -> a1.x = -ax) on the hall front: keep only the parts beyond the hall's width
                y = ccy + ay
                segs = [(p, q) for p, q in (((ax, y), (min(ax, hall[1]), y)), ((max(-ax, hall[0]), y), (-ax, y)))
                        if p[0] - q[0] > 0.05]
            for p, q in segs:
                ln = math.hypot(q[0] - p[0], q[1] - p[1])
                W.quad((q[0], q[1], 0.0), (p[0], p[1], 0.0), (p[0], p[1], ch), (q[0], q[1], ch),
                       uv=[(0, 0), (ln / 6, 0), (ln / 6, 1.0), (0, 1.0)])
        rr = pw * 0.42
        hx_, y0_, y1_ = ax - pw / 2, ccy - ay + pw / 2, ccy + ay - pw / 2
        hb, s0, s1 = (ax - pw, ccy - ay + pw, ccy + ay - pw) if trim else (hx_, y0_, y1_)
        sides = (((-hx_, y0_), (hx_, y0_), nl), ((-hb, y1_), (hb, y1_), nl),
                 ((-hx_, s0), (-hx_, s1), ns), ((hx_, s0), (hx_, s1), ns))
        for (xa, ya), (xb, yb), n in sides:
            r_ = min(rr, math.hypot(xb - xa, yb - ya) / n * 0.47) if trim else rr
            dome_row(b, xa, ya, xb, yb, n, ch, r_, lod)
        # şadırvan
        S = b['stone']
        loft(S, [ring(3.2, 16 if lod == 0 else 8, c=(0, ccy))] * 2, [0, 3.0], 3, 3)
        dome(L, (0, ccy, 3.0), 3.6, 2.2, seg=20 if lod == 0 else 10, rings_n=5 if lod == 0 else 3)
        if lod == 0:
            # inner arcade: columns at the bay lines, arches between them (the inner ring is CCW: arches face left,
            # into the court)
            zc = ch * 0.55
            for i in range(4):
                a0, a1 = inner[i], inner[(i + 1) % 4]
                n = nl if i % 2 == 0 else ns
                pts = [(a0[0] + (a1[0] - a0[0]) * k / n, a0[1] + (a1[1] - a0[1]) * k / n) for k in range(n + 1)]
                columns(b, pts[:-1], 0.38, zc, lod)
                for p, q in zip(pts[:-1], pts[1:]):
                    arch(b, p, q, zc, lod, depth=pw, rise=ch - zc - 0.15)
    b['stone_plain'].polygon([(p[0], p[1], 0.05) for p in inner])
    b.cbox((-ax, ccy - ay, -3.0), (ax, ccy + ay, ch + 1.5))


def portico_columns(b, x0, x1, y, n, h, lod, z0=0.0):
    columns(b, [(x0 + (x1 - x0) * k / n, y) for k in range(n + 1)], 0.4, h, lod, z0)


def lod_spec(spec, lod):
    """Per-LOD mosque() spec: finer domes at LOD0/1 (budget A: LOD0 15–25k, LOD1 4–6k), no turrets / corner domes at
    LOD2, minarets built separately (minarets())."""
    s = dict(spec)
    s.pop('minarets', None)
    if spec.get('court'):                         # semi-dome skirts beyond the hall front stop on the portico roof
        s['skirt_floor'] = {'-y': spec['court'][3]}
    s.pop('court', None)
    for k in ('lod0', 'lod1', 'lod2'):
        s.pop(k, None)
    s.update(spec.get(f'lod{lod}', {}))          # per-LOD overrides (e.g. a coarser LOD1 for the domiest plans)
    s.setdefault('seg', {0: 64, 1: 40, 2: 10}[lod])
    s.setdefault('rings', {0: 16, 1: 10, 2: 3}[lod])
    s.setdefault('tympana', True)                # A group: semi-dome tympana on (istkit.mosque default is off)
    if lod == 2:
        s['turrets'] = False
        s['corner_domes'] = []
        s['exedrae'] = {}
    return s


def kit(b, spec, lod):
    """istkit.mosque() at this LOD, with this module's finer courtyard."""
    mosque(b, lod_spec(spec, lod))
    w, d, hh, cy = spec['hall']
    window_frames(b, rect(-w / 2, w / 2, cy - d / 2, cy + d / 2), 8.0, hh / 2.6, 0.0, hh, lod,
                  arched=spec.get('arched_windows', False))
    if spec.get('court'):
        court(b, spec['court'], lod, hall=(-w / 2, w / 2, cy - d / 2, cy + d / 2))
        cw, cd, ccy, ch = spec['court'][:4]
        window_frames(b, rect(-cw / 2, cw / 2, ccy - cd / 2, ccy + cd / 2), 6.0, ch, 0.0, ch, lod, margin=1.0)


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
            'turrets': True, 'turret_r': 2.4, 'lod1': {'seg': 36, 'rings': 9},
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
    spec = {'hall': [30.0, 30.0, 22.0, 0.0], 'dome': [24.5, zb, dh, 32.5], 'semis': [], 'turrets': True, 'turret_r': 1.6, 'lod1': {'seg': 48, 'rings': 12},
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
            'exedrae': {'+y': 2}, 'turrets': True, 'turret_r': 1.8, 'lod1': {'seg': 28, 'rings': 7},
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
            'drum_windows': 32, 'lod0': {'seg': 128, 'rings': 26}, 'lod1': {'seg': 64, 'rings': 14}}
    kit(b, spec, lod)
    apse(b, 17.8, 11.0, 15.0, lod)
    # horseshoe courtyard (OSM inner ring ≈17.8 m wide, reaching 42.7 m out) with its portico, no şadırvan [AN]
    n_arc = 12 if lod < 2 else 4          # 14 portico segments → 14 domes [FK]
    court_u(b, horseshoe(16.5, -17.8, -51.5, n_arc), horseshoe(8.9, -24.8, -42.7, n_arc), 9.0, 14, lod)
    portico(b, -16.5, 16.5, -24.8, -17.8, 0.0, 11.0, 5, lod)
    # L-shaped three-storey royal pavilion (hünkâr kasrı) with its ramp on the north-east (-X) side [TDV]: size tahmin
    block(b, -27.0, -17.0, -4.0, 14.0, 0.0, 14.0)
    block(b, -27.0, -20.0, -14.0, -4.0, 0.0, 10.0)
    for P in (rect(-27.0, -17.0, -4.0, 14.0), rect(-27.0, -20.0, -14.0, -4.0)):   # rubble base down to the street
        extrude(b['rubble'], P, -pz - 3.0, 0.0, 4, 4, top=False)
    b.cbox((-27.0, -14.0, -pz - 3.0), (-17.0, 14.0, 0.0))
    gable_hip(b['lead'], -22.0, 5.0, math.pi / 2, 9.4, 5.4, 14.0, 3.2)
    window_frames(b, rect(-27.0, -17.0, -4.0, 14.0), 8.0, 14.0 / 2.6, 0.0, 14.0, lod)
    extrude(b['stone_plain'], rect(-31.0, -27.0, -12.0, 12.0), -pz - 3.0, -0.3, 4, 4)     # ramp up to the platform
    b.cbox((-31.0, -12.0, -pz - 3.0), (-27.0, 12.0, -0.3))
    lift(b, m, pz)
    # minarets at the portico ends (OSM man_made=tower nodes ≈ (-18, -18) / (21, -27): placed symmetric)
    minarets(b, [[sx * 19.0, -20.5, 60.0, 2, 2.0, pz] for sx in (-1, 1)], lod)
    return b


def build_laleli(lod):
    b, s = new('laleli', lod)
    pz = 6.0                                    # terrace over the vaulted shops (tahmin)
    platform(b, -17.0, 17.0, -44.0, 14.0, pz, shops=True, lod=lod)
    m = mark(b)
    zb, dh = dome_z(24.5, 5.5, 3.0)
    spec = {'hall': [28.4, 22.4, 12.0, 0.0], 'dome': [12.5, zb, dh, 24.5], 'semis': ['+y', '-y'], 'turrets': True,
            'turret_r': 1.4, 'drum_windows': 24, 'drum_buttresses': False, 'lod0': {'seg': 80, 'rings': 20},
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
    spec = {'hall': [42.0, 30.0, hh, 0.0], 'dome': [20.0, zb, dh, 37.0], 'semis': [], 'turrets': True, 'turret_r': 2.6, 'lod2': {'seg': 16, 'rings': 4},
            'drum_windows': 24,
            # side aisles of 3 domed bays ≈6 m [AN]
            'corner_domes': [[sx * 15.7, y, 5.6, hh + 1.5] for sx in (-1, 1) for y in (-9.5, 0.0, 9.5)],
            # courtyard 57 × 21.5 m inside, madrasa porticoes with 36 domes [TDV, AN]
            'court': [70.0, 40.0, -35.0, 8.0, 11, 7]}
    kit(b, spec, lod)
    tympana(b, 10.0, hh, zb, lod)
    minarets(b, [[22.6, -16.8, 47.0, 1, 1.7]], lod)
    return b


# ================================================================================================ Boğaz / Galata
def pavilion(b, x0, x1, y0, y1, h, lod, roof_h=2.4, z0=0.0, frames=True):
    """Two-storey royal pavilion / wing (19th-c. Balyan mosques): windowed walls, hipped lead roof, LOD0 surrounds."""
    block(b, x0, x1, y0, y1, z0 - 3.0, z0 + h)
    hl, hs, ang = (x1 - x0) / 2, (y1 - y0) / 2, 0.0
    if hs > hl:
        hl, hs, ang = hs, hl, math.pi / 2
    gable_hip(b['lead'], (x0 + x1) / 2, (y0 + y1) / 2, ang, hl + 0.3, hs + 0.3, z0 + h, roof_h)
    b.cbox((x0, y0, z0 + h), (x1, y1, z0 + h + roof_h))
    if frames:
        window_frames(b, rect(x0, x1, y0, y1), 8.0, max(2.0, h / 2.6), z0, z0 + h, lod, margin=1.0, arched=True)


def sq_towers(b, pts, a, z0, z1, lod, cap=True):
    """Square corner (weight) towers of side a, with a cornice and a small lead dome cap."""
    for x, y in pts:
        P = rect(x - a / 2, x + a / 2, y - a / 2, y + a / 2)
        extrude(b['stone'], P, z0, z1, 3, 3)
        if lod < 2:
            extrude(b['stone_plain'], rect(x - a / 2 - 0.3, x + a / 2 + 0.3, y - a / 2 - 0.3, y + a / 2 + 0.3),
                    z1 - 0.5, z1, 2, 2)
        if cap and lod < 2:
            dome(b['lead'], (x, y, z1), a * 0.42, a * 0.55, seg=16 if lod == 0 else 8, rings_n=4 if lod == 0 else 2)
            alem(b, x, y, z1 + a * 0.55, h=1.4, r=0.08)
        b.cbox((x - a / 2, y - a / 2, z0), (x + a / 2, y + a / 2, z1 + a * 0.55))


def balustrade(b, poly, z, lod, step=1.6, h=1.1, th=0.25):
    """Baroque / Empire roof parapet (Balyan mosques) on the edge of a flat roof `poly` (CCW rect): a stone rail ring
    th thick (outer + inner faces, top), and at LOD0 urn-topped posts every `step` m and a top rail."""
    from istkit import ccw
    S = b['stone_plain']
    P = ccw(poly)
    xs, ys = [p[0] for p in P], [p[1] for p in P]
    I = rect(min(xs) + th, max(xs) - th, min(ys) + th, max(ys) - th)

    def rail(z0, z1):
        extrude(S, P, z0, z1, 2, 2, top=False)
        n = len(I)
        for i in range(n):                           # inner faces (toward the roof): reversed winding
            (xa, ya), (xb, yb) = I[i], I[(i + 1) % n]
            S.quad((xb, yb, z0), (xa, ya, z0), (xa, ya, z1), (xb, yb, z1))
        polygon_hole(S, P, I, z1)

    rail(z, z + h * 0.25)
    if lod > 0:
        return
    rail(z + h - 0.12, z + h)
    M = rect(min(xs) + th / 2, max(xs) - th / 2, min(ys) + th / 2, max(ys) - th / 2)     # rail centre line
    n = len(M)
    for i in range(n):
        (xa, ya), (xb, yb) = M[i], M[(i + 1) % n]
        L = math.hypot(xb - xa, yb - ya)
        k_n = max(1, round(L / step))
        for k in range(k_n):
            x, y = xa + (xb - xa) * k / k_n, ya + (yb - ya) * k / k_n
            S.cylinder((x, y, z), 0.16, h, sides=6, cap_top=False)
            dome(S, (x, y, z + h), 0.2, 0.32, seg=6, rings_n=2)


def facade_arches(b, hx, y0, y1, z_spring, span, lod, sides='xXyY', n=12):
    """LOD0: one great stone arch band (with soffit) on each named facade of the hall rect x ±hx, y0..y1 — the
    19th-century 'dome on four arches' face (Ortaköy, Dolmabahçe). Arch rise = span / 2."""
    if lod > 0:
        return
    cy = (y0 + y1) / 2
    h = span / 2
    if 'Y' in sides:
        arch(b, (-h, y1), (h, y1), z_spring, lod, depth=0.8, n=n)
    if 'y' in sides:
        arch(b, (h, y0), (-h, y0), z_spring, lod, depth=0.8, n=n)
    if 'X' in sides:
        arch(b, (hx, cy + h), (hx, cy - h), z_spring, lod, depth=0.8, n=n)
    if 'x' in sides:
        arch(b, (-hx, cy - h), (-hx, cy + h), z_spring, lod, depth=0.8, n=n)


def build_ortakoy(lod):
    b, s = new('ortakoy_camii', lod)
    pz = 2.0                                    # quay platform ≈2 m
    platform(b, -18.2, 18.2, -30.4, 11.0, pz)
    m = mark(b)
    hh = 18.0                                   # walls rise to the four great arches (OSM outline 21.2 m square)
    spec = {'hall': [21.2, 21.0, hh, 0.0], 'dome': [13.85, 19.2, 0.5, 25.6], 'semis': [], 'turrets': False,
            'drum_windows': 16, 'drum_buttresses': False, 'arched_windows': True,
            'lod0': {'seg': 128, 'rings': 28}, 'lod1': {'seg': 96, 'rings': 16}}
    kit(b, spec, lod)
    facade_arches(b, 10.6, -10.5, 10.5, 9.5, 13.0, lod, sides='xXY')
    balustrade(b, rect(-10.6, 10.6, -10.5, 10.5), hh, lod, step=1.1)
    sq_towers(b, [(sx * 10.6, sy * 10.5) for sx in (-1, 1) for sy in (-1, 1)], 3.0, -3.0, 21.5, lod)
    # U-shaped two-storey royal pavilion on the entrance side (OSM), its open court between the wings
    for sx in (-1, 1):
        pavilion(b, min(sx * 7.4, sx * 17.7), max(sx * 7.4, sx * 17.7), -29.9, -16.4, 10.0, lod)
    pavilion(b, -7.4, 7.4, -19.9, -16.4, 10.0, lod)
    pavilion(b, -15.0, 15.0, -16.4, -10.5, 8.0, lod, roof_h=1.6)
    lift(b, m, pz)
    # 2 slender minarets × 1 şerefe at the pavilion / hall junction [TDV]; 37 m tahmin
    minarets(b, [[sx * 13.2, -14.0, 37.0, 1, 1.15, pz] for sx in (-1, 1)], lod, balcony=0.6, cap_ratio=0.16)
    return b


def build_dolmabahce(lod):
    b, s = new('dolmabahce_camii', lod)
    hh = 18.0
    zb, dh = dome_z(30.0, 8.0, 1.0)             # dome Ø20 / crown 30 m: tahmin (sits on the four façade arches)
    spec = {'hall': [23.2, 26.1, hh, 0.0], 'dome': [20.0, zb, dh, 30.0], 'semis': [], 'turrets': False,
            'drum_windows': 20, 'drum_buttresses': False, 'arched_windows': True,
            'lod0': {'seg': 128, 'rings': 28}, 'lod1': {'seg': 96, 'rings': 16}}
    kit(b, spec, lod)
    facade_arches(b, 11.6, -13.05, 13.05, 8.0, 18.0, lod, sides='xXY')
    balustrade(b, rect(-11.6, 11.6, -13.05, 13.05), hh, lod)
    # rectangular corner weight towers rising above the roof [TDV]
    sq_towers(b, [(sx * 11.0, sy * 12.4) for sx in (-1, 1) for sy in (-1, 1)], 3.4, -3.0, 25.0, lod)
    # two-storey royal pavilion across the front with L wings (OSM)
    pavilion(b, -27.2, 27.2, -21.25, -13.05, 11.0, lod)
    for sx in (-1, 1):
        pavilion(b, min(sx * 8.2, sx * 19.2), max(sx * 8.2, sx * 19.2), -28.6, -21.25, 11.0, lod)
    # 2 minarets × 1 şerefe at the outer pavilion corners, 40.25 m [ENW]
    minarets(b, [[sx * 25.4, -17.1, 40.25, 1, 1.3] for sx in (-1, 1)], lod, balcony=0.7, cap_ratio=0.16)
    return b


def build_nusretiye(lod):
    b, s = new('nusretiye', lod)
    pz = 2.5                                    # high base: tahmin
    platform(b, -18.9, 14.2, -20.4, 9.5, pz)
    platform(b, 13.7, 28.9, -10.1, -0.4, pz)    # under the hünkâr kasrı wing
    m = mark(b)
    zb, dh = dome_z(31.0, 6.5, 2.5)             # inner height 29 m [TRW] -> outer crown ≈31
    spec = {'hall': [18.0, 23.0, 15.5, -2.5], 'dome': [15.0, zb, dh, 31.0], 'semis': [], 'turrets': True,
            'turret_r': 1.3, 'drum_windows': 20, 'drum_buttresses': False, 'arched_windows': True,
            'lod0': {'seg': 128, 'rings': 28}, 'lod1': {'seg': 96, 'rings': 16}}
    kit(b, spec, lod)
    apse(b, 9.0, 18.0, 8.0, lod)                                        # half-domed mihrab apse [TDV], OSM r ≈ 9
    balustrade(b, rect(-9.0, 9.0, -14.0, 9.0), 15.5, lod, step=0.9)
    for x0, x1 in ((-13.7, -9.0), (9.0, 13.7)):                         # outer side arcades [AN]
        block(b, x0, x1, -14.0, 6.4, -3.0, 8.0)
        window_frames(b, rect(x0, x1, -14.0, 6.4), 8.0, 8.0 / 2.6, 0.0, 8.0, lod, margin=1.0, arched=True)
    pavilion(b, -18.4, -13.6, -14.4, -0.8, 10.0, lod, roof_h=1.6)      # pavilion wings
    pavilion(b, 13.7, 28.4, -9.6, -0.9, 10.0, lod, roof_h=2.0)         # hünkâr kasrı wing
    pavilion(b, -13.6, -5.7, -19.2, -14.0, 10.0, lod, roof_h=1.8)
    pavilion(b, 7.3, 13.7, -19.2, -14.0, 10.0, lod, roof_h=1.8)
    portico(b, -5.7, 7.3, -19.2, -14.0, 0.0, 9.0, 3, lod)               # 3-dome portico [TDV]
    lift(b, m, pz)
    # 2 very slender minarets × 2 şerefe at the hall's front corners [TDV]; 46 m tahmin
    minarets(b, [[sx * 9.6, -14.6, 46.0, 2, 1.05, pz] for sx in (-1, 1)], lod, balcony=0.55, cap_ratio=0.15)
    return b


def build_kilic(lod):
    b, s = new('kilic_ali_pasa', lod)
    zb, dh = dome_z(26.0, 5.5, 2.5)             # crown 26 m: tahmin
    spec = {'hall': [13.4, 25.9, 16.0, 0.0], 'dome': [12.7, zb, dh, 26.0], 'semis': ['+y', '-y'],
            'exedrae': {'+y': 2}, 'turrets': True, 'turret_r': 0.7,
            'lod0': {'seg': 128, 'rings': 28}, 'lod1': {'seg': 64, 'rings': 14}}
    kit(b, spec, lod)
    # two-storey side aisles under lower domed roofs [AN] (OSM: out to x ≈ ±13.9)
    for x0, x1, y0 in ((-13.9, -6.7, -13.0), (6.7, 13.9, -9.2)):
        block(b, x0, x1, y0, 12.9, -3.0, 11.0)
        dome_row(b, (x0 + x1) / 2, -13.0, (x0 + x1) / 2, 12.9, 3, 11.0, 2.6, lod)
        window_frames(b, rect(x0, x1, y0, 12.9), 8.0, 11.0 / 2.6, 0.0, 11.0, lod)
    block(b, 6.7, 12.0, -13.0, -9.2, -3.0, 11.0)                        # east edge steps in (OSM)
    apse(b, 12.9, 8.4, 9.0, lod)
    portico(b, -13.9, 12.0, -18.5, -13.0, 0.0, 10.0, 5, lod, cols=False)  # 5-dome inner portico [ENW, TDV]
    # sloping-roofed outer portico across the front (OSM; its return along the sides is not mapped)
    lean_to(b, -13.9, 10.0, -24.7, -18.5, 0.0, 6.0, 2.0, lod)
    portico_columns(b, -13.9, 10.0, -24.4, 7, 6.0, lod)
    # 1 minaret × 1 şerefe on the OSM base at the portico's north corner; 45 m tahmin
    minarets(b, [[-15.6, -13.4, 45.0, 1, 1.6]], lod)
    return b


# ================================================================================================ Üsküdar
def sadirvan(b, x, y, r, h, lod, roof_r=None, z0=0.0):
    """Octagonal ablution fountain (şadırvan) under a broad lead roof: stone basin ring, LOD0 posts, roof cone."""
    n = 16 if lod == 0 else 8
    loft(b['stone'], [ring(r, n, c=(x, y))] * 2, [z0 - 3.0, z0 + 1.2], 3, 3, cap_top=True)
    rr = roof_r or r * 1.6
    if lod == 0:
        columns(b, [(x + rr * 0.85 * math.cos(2 * math.pi * k / 8), y + rr * 0.85 * math.sin(2 * math.pi * k / 8))
                    for k in range(8)], 0.22, h, lod, z0)
    if lod < 2:
        loft(b['lead'], [ring(rr, n, c=(x, y)), ring(rr * 0.25, n, c=(x, y))], [z0 + h, z0 + h + rr * 0.45], 3, 3, cap_top=True)
        alem(b, x, y, z0 + h + rr * 0.45, h=1.2, r=0.08)
    b.cbox((x - rr, y - rr, z0 - 3.0), (x + rr, y + rr, z0 + h + rr * 0.45))


def build_mihrimah_u(lod):
    b, s = new('mihrimah_uskudar', lod)
    pz = 2.0                                    # raised ≈2 m above the road [AN]
    platform(b, -23.5, 25.3, -27.4, -6.6, pz)   # follows the OSM outline (front / side porticoes, hall)
    platform(b, -15.7, 15.7, -6.6, 11.8, pz)
    platform(b, 15.7, 25.3, -6.6, -2.5, pz)
    platform(b, -5.6, 8.7, -34.8, -27.4, pz)    # projection with the şadırvan (OSM)
    m = mark(b)
    zb, dh = dome_z(24.2, 5.7, 2.5)             # dome Ø11.4 outer, crown 24.2 m [ENW, Yeni Rehber]
    spec = {'hall': [30.4, 18.4, 14.0, 2.1], 'dome': [11.4, zb, dh, 24.2], 'semis': ['+y', '+x', '-x'],
            'turrets': True, 'turret_r': 0.9,
            'corner_domes': [[sx * 12.6, -4.4, 4.4, 14.0] for sx in (-1, 1)],
            'lod0': {'seg': 96, 'rings': 20}, 'lod1': {'seg': 48, 'rings': 10}}
    kit(b, spec, lod)
    portico(b, -12.4, 12.4, -13.0, -7.1, 0.0, 10.0, 5, lod, cols=False)   # 5-dome inner portico [AN]
    # wooden-roofed outer portico wrapping the front and both sides (OSM outline) [AN, TDV]
    lean_to(b, -22.4, 24.0, -26.3, -13.0, 0.0, 6.5, 2.4, lod)
    lean_to(b, -23.0, -12.4, -13.0, -7.1, 0.0, 6.5, 1.6, lod)     # (the minarets stand in these corner bays)
    lean_to(b, 12.4, 24.8, -13.0, -3.0, 0.0, 6.5, 1.6, lod)
    portico_columns(b, -22.4, 24.0, -26.7, 10, 6.5, lod)
    sadirvan(b, 1.6, -30.4, 2.6, 5.5, lod, roof_r=3.2)               # şadırvan in front of the portico (OSM)
    lift(b, m, pz)
    # 2 minarets × 1 şerefe at the entrance corners, on the OSM man_made=tower nodes; 42 / 44 m tahmin
    minarets(b, [[14.35, -11.8, 44.0, 1, 1.5, pz], [-14.36, -10.79, 42.0, 1, 1.5, pz]], lod)
    return b


def build_yeni_valide(lod):
    b, s = new('yeni_valide', lod)
    zb, dh = dome_z(32.0, 7.5, 3.0)             # dome Ø15 / crown 32 m: tahmin
    spec = {'hall': [30.0, 24.2, 15.0, 0.0], 'dome': [15.0, zb, dh, 32.0], 'semis': [], 'turrets': False,
            'drum_windows': 24,
            # corner bays of the octagonal system [TDV, Gündoğdu 2014]
            'corner_domes': [[sx * 11.0, sy * 8.8, 5.6, 15.0] for sx in (-1, 1) for sy in (-1, 1)],
            # courtyard 17 domes on 3 sides, its 4th (hall) side the son cemaat portico [kulturenvanteri, Gündoğdu];
            # OSM inner ring x ±9.5, y −39.2..−18.1 -> portico width 5.5
            'court': [30.0, 32.6, -28.4, 8.0, 5, 6, 5.5, True],
            'lod0': {'seg': 80, 'rings': 18}, 'lod1': {'seg': 40, 'rings': 8}}
    kit(b, spec, lod)
    # 8 round weight towers around the drum (octagonal system) [TDV]
    if lod < 2:
        for k in range(8):
            a = math.radians(22.5 + 45 * k)
            tower(b, 8.8 * math.cos(a), 8.8 * math.sin(a), 15.0, 23.3, 1.2, lod)
            b.ccap((8.8 * math.cos(a), 8.8 * math.sin(a), 15.0), (8.8 * math.cos(a), 8.8 * math.sin(a), 24.5), 1.2,
                   solid=True)
    # 2 minarets × 2 şerefe at the portico ends, 56 m [kulturenvanteri]
    minarets(b, [[sx * 13.4, -13.5, 56.0, 2, 1.8] for sx in (-1, 1)], lod)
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
    'ortakoy_camii': (build_ortakoy, (1300, 6000)),
    'dolmabahce_camii': (build_dolmabahce, (1500, 7000)),
    'nusretiye': (build_nusretiye, (1500, 7000)),
    'kilic_ali_pasa': (build_kilic, (1300, 6000)),
    'mihrimah_uskudar': (build_mihrimah_u, (1300, 6000)),
    'yeni_valide': (build_yeni_valide, (1500, 7000)),
}


def export(lid):
    fn, dists = BUILDERS[lid]
    s, o, h = site(lid)
    ol = s['outline']
    step = max(1, len(ol) // 24)
    fp = [tuple(p) for p in ol[::step]] + [(0.0, 0.0)] + [tuple(p) for p in (s.get('annex') or [])]
    export_landmark(lid, s['name'], fn, o, h, base='terrain', footprint=fp, dists=dists,
                    extra={'group': 'a', 'osm': s['osm']})


def main():
    reset_scene()
    names = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else list(BUILDERS)
    for n in names:
        export(n)


if __name__ == '__main__':
    main()
