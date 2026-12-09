"""İstanbul bridges (Boğaz + Haliç): parametric suspension / hybrid / cable-stayed / girder / bascule generator.

Run:  blender -b -P blender/landmarks_ist/bridges.py [-- bogazici fsm yss halic_metro halic_bridge galata_bridge ataturk_bridge]
Outputs: assets/ist/landmarks/<id>{,_lod1,_lod2}.glb + <id>.json (collision, lights, traffic lanes, LODs, and a `bridge`
block with the deck-underside profile that tools/geo/landmarks_ist_index.py copies into data/ist/bridges.json).

Frame: origin = main-span centre at mean sea level (straight bridges: midpoint of the two towers from OSM), +Y along the
axis toward the eastern / Asian end (layout.json heading), +X to the right, +Z up (m MSL). Positions, axes, deck ends
and the ground profile under the deck come from OSM + Copernicus DEM (tools/geo/landmarks_ist_layout.py).

Public figures used (see CONTRACTS-IST.md §6 Landmarks for sources):
  15 Temmuz Şehitler (Boğaziçi) 1973: main span 1074 m, side spans on piers (Ortaköy 40+3×45+56 = 231 m, Beylerbeyi
    4×63.75 = 255 m; steel box girders on columns, not suspended), steel towers 165 m, legs 5.2→3.0 × 7.0 m, 3 portal
    beams (48–55 / 102–109 / 152.5–159.5 m MSL, estimated from the photographed deck, plinth and saddle), deck box 28 × 3 m +
    walkways = 33.4 m, clearance 64 m at mid-span on a 17 900 m crest curve (≈56 m at the towers), cables 0.58 m, sag
    93 m (≈1:11.5), anchor blocks at the ends of the side viaducts (≈50 m elevation), 59 clamps at 17.9 m per cable.
    Hangers: VERTICAL since the 2013–2019 IHI retrofit (the 1973 inclined zig-zag hangers were re-hung vertically: TR /
    JA Wikipedia, MLIT JAPAN Construction International Award 2021) — twin ropes per clamp. Light grey-white paint.
  Fatih Sultan Mehmet 1988: main span 1090 m (only the main span suspended), towers on the slopes (base ≈ deck level,
    top ≈ 165 m MSL; 98 m above the road), legs 5.0→3.0 × 4.0 m, 2 portal beams (mid-height above the deck and the
    top, none under the deck), deck box 33.8 × 3 m + walkways = 39.4 m, clearance 64 m, vertical twin hangers (76 mm)
    at 17.92 m, anchorages 210 m behind the towers (1510 m between anchorages) (KGM project sheets, DE Wikipedia).
  Yavuz Sultan Selim 2016: 378 + 1408 + 378 m hybrid cable-stayed suspension, A-shaped concrete towers ≈330 m MSL,
    crossbeam at 61 m, upper steel beam ≈268 m, deck 58.5 m wide, 5.5 m deep (underside ≈73 m at mid-span, ≈70 m at
    the towers), 22 + 22 stays per leg anchored 208–304 m, main cable saddles 307 m, low point ≈90 m. The 176 stays reach 548 m into the span, with 68 vertical
    suspenders in two planes 13.5 m apart, 24 m stations and a double-track rail reservation.
  Haliç Metro 2014: 180 m main span, 90 m side spans, two "horn" pylons 65 m, 9 harp stays per side, deck 12.6 × 4.45 m
    (rail ≈13 m), 120 m swing span.   Haliç (O-1) 1974/1998: 995 m girder viaduct, road ≈24 m.
  Galata 1994: 490 m (OSM ≈462 m), 42 m wide, bascule 80 m with 6 m clearance, lower restaurant level.
  Atatürk (Unkapanı) 1940: 477 × 25 m steel deck on pontoons.

Reference photographs (Wikimedia Commons; viewing and local photo/render comparisons):
  Bosphorus Bridge in October 2023.jpg — Adem, CC BY 4.0. https://commons.wikimedia.org/wiki/File:Bosphorus_Bridge_in_October_2023.jpg
  Bosphorus Bridge 20250825.jpg — mike, CC BY-SA 4.0. https://commons.wikimedia.org/wiki/File:Bosphorus_Bridge_20250825.jpg
  İstanbul - Boğaziçi Köprüsü 0855.jpg — Phyrexian, CC BY-SA 4.0. https://commons.wikimedia.org/wiki/File:%C4%B0stanbul_-_Bo%C4%9Fazi%C3%A7i_K%C3%B6pr%C3%BCs%C3%BC_0855.jpg
  15 July Martyrs Bridge.jpg — Mohmmadgolammaola, CC BY-SA 4.0. https://commons.wikimedia.org/wiki/File:15_July_Martyrs_Bridge.jpg
  Bosphorus Bridge 20250709 (3).jpg — Zafer, CC BY 4.0. https://commons.wikimedia.org/wiki/File:Bosphorus_Bridge_20250709_(3).jpg
  Fatih Sultan Mehmet Bridge in 2026 01.jpg — Joseolgon, CC BY 4.0. https://commons.wikimedia.org/wiki/File:Fatih_Sultan_Mehmet_Bridge_in_2026_01.jpg
  20131206 Istanbul 102.jpg — Mark Ahsmann, CC BY-SA 3.0. https://commons.wikimedia.org/wiki/File:20131206_Istanbul_102.jpg
  MotorwayO-2FSMBridge.JPG — CeeGee, CC BY-SA 4.0. https://commons.wikimedia.org/wiki/File:MotorwayO-2FSMBridge.JPG
  Istanbul PB096559raw (4118715561).jpg — Javier Losa, CC BY 2.0. https://commons.wikimedia.org/wiki/File:Istanbul_PB096559raw_(4118715561).jpg
  Fatih Sultan Mehmet Bridge Night.jpg — Karaahmet, CC BY-SA 4.0. https://commons.wikimedia.org/wiki/File:Fatih_Sultan_Mehmet_Bridge_Night.jpg
  FSM Köprüsü,Ocak 2025.jpg — BEKOEC, CC0. https://commons.wikimedia.org/wiki/File:FSM_K%C3%B6pr%C3%BCs%C3%BC,Ocak_2025.jpg
  Yavuz Sultan Selim Bridge 1.jpg — Joseolgon, CC BY 4.0. https://commons.wikimedia.org/wiki/File:Yavuz_Sultan_Selim_Bridge_1.jpg
  Yavuz Sultan Selim Bridge 20210703 192210.jpg — Jelican9, CC BY-SA 4.0. https://commons.wikimedia.org/wiki/File:Yavuz_Sultan_Selim_Bridge_20210703_192210.jpg
  Yavuz sultan selim köprüsü.jpg — Ezzeldin.Elbaksawy, CC BY-SA 4.0. https://commons.wikimedia.org/wiki/File:Yavuz_sultan_selim_k%C3%B6pr%C3%BCs%C3%BC.jpg
  Yavuz Sultan Selim Bridge IMG 3026.jpg — VikiPicture, CC BY-SA 4.0. https://commons.wikimedia.org/wiki/File:Yavuz_Sultan_Selim_Bridge_IMG_3026.jpg
  Yavuz Sultan Selim Bridge IMG 3036.jpg — VikiPicture, CC BY-SA 4.0. https://commons.wikimedia.org/wiki/File:Yavuz_Sultan_Selim_Bridge_IMG_3036.jpg
  Yavuz Sultan Selim Bridge IMG 3024.jpg — VikiPicture, CC BY-SA 4.0. https://commons.wikimedia.org/wiki/File:Yavuz_Sultan_Selim_Bridge_IMG_3024.jpg
  Yavuz Sultan Selim Bridge 20210703 210932.jpg — Jelican9, CC BY-SA 4.0. https://commons.wikimedia.org/wiki/File:Yavuz_Sultan_Selim_Bridge_20210703_210932.jpg
  Newistanbulbridge.jpg — Metuboy, CC BY-SA 4.0. https://commons.wikimedia.org/wiki/File:Newistanbulbridge.jpg
"""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from istkit import Build, export_landmark, LAYOUT, extrude, V, np, reset_scene, hip_roof, loft  # noqa: E402
from bridgekit import DeckPath, box_girder, column  # noqa: E402
from bosphorus_details import (  # noqa: E402
    BridgeBuild, anchorage, approach_grades, bridge_led, deck_collision, deck_surface, main_wire, ribbon,
    round_plinth_collision, shore_platform, socket, steel_leg, steel_portal, street_lamps,
)

BR = LAYOUT['bridges']
AO = (0.5, 0.5, 0.52)          # vertex-colour shade of girder webs / undersides (sky occlusion)


def ground_fn(br):
    g = np.array(br['ground'], float)
    return lambda s: float(np.interp(s, g[:, 0], g[:, 1]))


def stations(s0, s1, step):
    n = max(1, int(math.ceil((s1 - s0) / step)))
    return [s0 + (s1 - s0) * i / n for i in range(n + 1)]


# ================================================================================================ generic parts
class Deck:
    """A deck along a model-frame path: road top z(s), box girder under it. path: DeckPath of (x, y=s, z_top) whose
    station parameter is shifted to the model Y of the first point (straight decks: s == Y)."""

    def __init__(self, pts, road_half, walk_half, depth, bot_half=None, lanes=6, dz_top=-0.8):
        self.path = DeckPath(pts)
        self.path.s = self.path.s + self.path.p[0][1]
        self.road_half, self.walk_half, self.depth = road_half, walk_half, depth
        self.bot_half = bot_half if bot_half is not None else road_half * 0.8
        self.lanes = lanes
        self.dz_top = dz_top          # girder top below the road surface; underside = road + dz_top - depth

    def edge(self, mb, x, dz_lo, dz_hi, outward, i0=0, i1=None, ts=4.0):
        """Vertical strip at offset x between dz_lo and dz_hi, facing +X (outward=+1) or -X (-1)."""
        if outward > 0:
            self.path.strip(mb, x, x, dz_hi, dz_lo, i0=i0, i1=i1, ts=ts)
        else:
            self.path.strip(mb, x, x, dz_lo, dz_hi, i0=i0, i1=i1, ts=ts)

    def build(self, b, i0=0, i1=None, girder='paint', railing=True, split=0.0):
        """split > 0: two carriageways with a central gap of `split` m (open median, e.g. Haliç O-1)."""
        P, lod = self.path, b.lod
        i1 = len(P) - 1 if i1 is None else i1
        rh, wh = self.road_half, self.walk_half
        halves = [(-wh, -split / 2, -rh, -split / 2), (split / 2, wh, split / 2, rh)] if split else [(-wh, wh, -rh, rh)]
        dzt = self.dz_top if lod < 2 else 0.0
        for (w0, w1, r0, r1) in halves:
            P.strip(b['road'], r0, r1, 0.0, uv='road', ts=12.0, i0=i0, i1=i1)
            if w0 < r0:
                P.strip(b['concrete'], w0, r0, 0.2, i0=i0, i1=i1, ts=4.0)
            if w1 > r1:
                P.strip(b['concrete'], r1, w1, 0.2, i0=i0, i1=i1, ts=4.0)
            # fascia on both outer faces of this carriageway
            self.edge(b[girder], w0, dzt, 0.2, -1, i0, i1)
            self.edge(b[girder], w1, dzt, 0.2, +1, i0, i1)
            c, hw = (w0 + w1) / 2, (w1 - w0) / 2
            bh = hw * 0.8 if split else self.bot_half
            box_girder(b[girder], _Shift(P, c), hw - 0.3, bh, self.depth, col=AO, i0=i0, i1=i1, dz_top=dzt)
            if railing and lod == 0:
                for x in (w0 + 0.15, w1 - 0.15):
                    P.rail(b['rail'], x, 0.2, 1.4, ts=2.0, i0=i0, i1=i1)
                for x in (r0, r1):
                    if abs(x) < wh - 0.3:
                        P.strip(b['concrete'], x, x, 0.0, 0.9, i0=i0, i1=i1, ts=4.0)
                        P.strip(b['concrete'], x, x, 0.9, 0.0, i0=i0, i1=i1, ts=4.0)

    def collision(self, b, s0=None, s1=None, step=30.0, top_extra=1.4):
        if not b.meta:
            return
        P = self.path
        s0 = P.s[0] if s0 is None else s0
        s1 = P.s[-1] if s1 is None else s1
        st = stations(s0, s1, step)
        for a, c in zip(st[:-1], st[1:]):
            pa, pc = P.at(a), P.at(c)
            zt = max(pa[2], pc[2]) + top_extra
            zb = min(pa[2], pc[2]) + self.dz_top - self.depth
            m = (pa + pc) / 2
            d = pc - pa
            L = float(np.hypot(d[0], d[1]))
            b.meta.obox((m[0], m[1], (zt + zb) / 2), (d[0], d[1]), self.walk_half, L / 2 + 0.6, (zt - zb) / 2, b.name)

    def top(self, s):
        return self.path.z_at(s)

    def bottom(self, s):
        return self.path.z_at(s) + self.dz_top - self.depth


class _Shift:
    """DeckPath view with a lateral offset (for per-carriageway girders)."""

    def __init__(self, P, dx):
        self.P, self.dx = P, dx
        self.s = P.s

    def __len__(self):
        return len(self.P)

    def pt(self, i, x=0.0, dz=0.0):
        return self.P.pt(i, x + self.dx, dz)


def tube(mb, pts, r, sides):
    if len(pts) >= 2:
        mb.tube(pts, r, sides=sides, ts=4.0)


def cable_caps(b, pts, r, step_n=4):
    """Collision capsules along a cable polyline (merging every step_n points)."""
    if not b.meta:
        return
    idx = list(range(0, len(pts) - 1, step_n)) + [len(pts) - 1]
    for i, j in zip(idx[:-1], idx[1:]):
        b.ccap(pts[i], pts[j], r)


def pier(b, x, y, z_top, ground, w=4.0, d=4.0, mat='concrete', cap=None, yaw=0.0):
    column(b[mat], (x, y, 0), w, d, ground - 25.0, z_top, taper=0.0, yaw=yaw, ts=6.0)
    if b.meta:
        b.meta.box((x - w / 2, y - d / 2, ground - 25.0), (x + w / 2, y + d / 2, z_top), b.name, yaw)


def lamp_row(b, deck, s0, s1, step, x, h=10.0, arm=1.8, mat='paint'):
    """Street lamps along a deck edge: slim post + emissive head (LOD0) and glow lights (all LODs via meta)."""
    for s in np.arange(s0 + step / 2, s1, step):
        p = deck.path.at(s, x, 0.2)
        sgn = -1 if x > 0 else 1
        if b.lod == 0:
            b[mat].box((p[0] - 0.12, p[1] - 0.12, p[2]), (p[0] + 0.12, p[1] + 0.12, p[2] + h))
            b[mat].box((min(p[0], p[0] + sgn * arm) - 0.08, p[1] - 0.08, p[2] + h - 0.15),
                       (max(p[0], p[0] + sgn * arm) + 0.08, p[1] + 0.08, p[2] + h))
            b['lamp'].box((p[0] + sgn * arm - 0.35, p[1] - 0.2, p[2] + h - 0.35), (p[0] + sgn * arm + 0.35, p[1] + 0.2, p[2] + h - 0.15))
        b.light((p[0] + sgn * arm, p[1], p[2] + h - 0.3), '#ffc27a', size=5.0, period=0, intensity=0.7, kind='lamp')


def lanes(b, deck, s0, s1, n_per_dir, lane_w=3.6, x0=1.2, speed=22.0, step=12.0):
    """Traffic lanes (right-hand traffic): +Y on x > 0, -Y on x < 0."""
    if not b.meta:
        return
    st = stations(s0, s1, step)
    for k in range(n_per_dir):
        x = x0 + lane_w * (k + 0.5)
        b.meta.lane([deck.path.at(s, x, 0.0) for s in st], speed=speed - 2 * k)
        b.meta.lane([deck.path.at(s, -x, 0.0) for s in st[::-1]], speed=speed - 2 * k)


def bridge_block(br, deck, s_lo, s_hi, half, tower_top, step=25.0):
    """The `bridge` metadata block for data/ist/bridges.json (world position = main-span centre)."""
    h = br['heading']
    ox, oz = br['origin']['x'], br['origin']['z']
    cs = (s_lo + s_hi) / 2
    P = deck.path
    c = P.at(cs)
    cx = ox + c[0] * math.cos(h) + c[1] * math.sin(h)
    cz = oz + c[0] * math.sin(h) - c[1] * math.cos(h)
    deck_pts = []
    lo, hi = P.s[0] - cs, P.s[-1] - cs
    ss = [lo] + [k * step for k in range(int(math.ceil(lo / step)), int(math.floor(hi / step)) + 1) if lo < k * step < hi] + [hi]
    for sr in ss:
        s = sr + cs
        deck_pts.append({'s': round(sr, 1), 'bottom': round(deck.bottom(s), 2), 'top': round(deck.top(s) + 1.4, 2)})
    lim = max(half - 40, half * 0.5)
    mid = [d['bottom'] for d in deck_pts if abs(d['s']) <= lim]
    return {'x': round(cx, 2), 'z': round(cz, 2), 'axis': round(math.degrees(h) % 360, 3), 'half': round(half, 1),
            'deck': deck_pts, 'towerTop': round(tower_top, 1) if tower_top else None,
            'clear': round(min(mid), 1) if mid else None}


# ================================================================================================ suspension bridges
class Suspension:
    """Classic box-girder suspension bridge (15 Temmuz, FSM). spec keys: see SPEC_*."""

    def __init__(self, key, spec, lod, phone=False):
        self.key, self.spec, self.lod = key, spec, lod
        self.br = BR[key]
        self.g = ground_fn(self.br)
        self.b = BridgeBuild(key, spec['name'], lod, phone=phone)
        half = spec['half']
        self.grades = approach_grades(self.br, half, spec['top_mid']-half**2/(2*spec['crest_R']))

    def road(self, s):
        sp = self.spec
        H = sp['half']
        if abs(s) <= H:
            return sp['top_mid'] - s * s / (2 * sp['crest_R'])
        return float(np.interp(s, *self.grades))

    def build(self):
        sp, b, lod, br = self.spec, self.b, self.lod, self.br
        H = sp['half']
        s0, s1 = br['s0'], br['s1']
        step = {0: 6.0, 1: 18.0, 2: 45.0, 3: 90.0}[lod]
        deck = Deck(
            [(0.0, s, self.road(s)) for s in sorted(set(stations(s0, s1, step)) | set(self.grades[0]) | {0.0})],
            sp['road_half'],
            sp['walk_half'],
            sp['depth'] - 0.65,
            sp['bot_half'],
            sp['lanes'],
            dz_top=-0.65,
        )
        self.deck = deck
        tm = sp.get('tower_mat', 'paint')
        n = sp['lanes'] // 2
        lane_width = 3.8 if n == 3 else 3.7
        inner = 0.65
        deck_surface(b, deck, n, n * lane_width, inner)
        deck_collision(b, deck)
        # ---- towers: tapered steel box legs (light grey-white paint), portal beams, saddle housings
        XL = sp['leg_x']
        for sc in (-H, H):
            gz = self.g(sc)
            # KGM-F measures 102.10 m from the plinth. KGM-B measures 165 m from the foundation.
            base = sp['tower_top'] - 102.1 if n == 4 else 2.0
            for sx in (-1, 1):
                x = sx * XL
                if n == 3 and sc < 0:
                    # The L8 terrain reaches 3.54 m on the higher rim of the two circular bases.
                    base = 4.5
                steel_leg(b, x, sc, base, sp['tower_top'], sp['leg_w'], sp['leg_d'], 8 if n == 4 else 10)
                low = min(gz, base) - 6
                if lod < 3:
                    if n == 3 and sc < 0:
                        b['concrete'].cylinder((x, sc, low), 9.0, base - low, sides=24 if lod == 0 else 10)
                        round_plinth_collision(b, x, sc, 9.0, low, base)
                    else:
                        w, d = (14, 18) if n == 4 else (15, 19)
                        b['concrete'].box((x - w / 2, sc - d / 2, low), (x + w / 2, sc + d / 2, base))
                        b.cbox((x - w / 2, sc - d / 2, low), (x + w / 2, sc + d / 2, base))
                for sy in (-1, 1):
                    b.light((x, sc + sy * sp['leg_d'] * 0.4, sp['tower_top'] + 1.5), size=5, period=1.5)
            for z0, z1 in sp['portals']:
                steel_portal(b, XL, sc, sp['leg_d'] * 0.43, z0, z1)
        # ---- main cables + backstays (the smooth sag is what reads from afar; beyond the runtime's rope widening
        # (≈4 km) the far LODs carry a slightly fatter tube so the curve stays about a pixel wide)
        sides = {0: 16, 1: 12, 2: 4, 3: 3}[lod]
        csteps = {0: 8.0, 1: 24.0, 2: 48.0, 3: 90.0}[lod]
        cr = {0: sp['cable_r'], 1: sp['cable_r'], 2: max(sp['cable_r'], 0.8), 3: 1.5}[lod]
        zs, zlow = sp['saddle'], sp['cable_low']
        a_s0, a_s1 = sp['anchor_s']
        for sx in (-1, 1):
            xc = sx * sp['cable_x']
            def x_at(s):
                return sx * (sp['hanger_x'] + (sp['cable_x'] - sp['hanger_x']) * (s / H) ** 2)
            pts = [V(x_at(s), s, zlow + (zs - zlow) * (s / H) ** 2) for s in stations(-H, H, csteps)]
            main_wire(b, pts, cr, sides)
            cable_caps(b, pts, cr, 2)
            for sc, sa in ((-H, a_s0), (H, a_s1)):
                za = self.anchor_z(sa)
                bs = [V(xc, sc, zs), V(xc, sa, za)]
                main_wire(b, bs, cr * 1.03, sides)
                b.ccap(bs[0], bs[1], cr * 1.03)
        for sa in sp['anchor_s']:
            anchorage(b, sa, self.g, sp['cable_x'], self.anchor_z(sa), (35, 40) if n == 3 else (50, 60))
        # KGM clamp grid and the IHI retrofit: each saddle band carries two vertical ropes.
        bays = round(2 * H / sp['hanger_step'])
        if b.meta and n == 3:
            stations_led = (np.arange(1, bays) - bays / 2) * sp['hanger_step']
            lengths = [zlow + (zs-zlow)*(s/H)**2 - self.road(s) - 0.18 for s in stations_led]
            # 880 modules on each side. Allocate in proportion to actual suspender length.
            lamp_counts = np.diff(np.rint(880*np.cumsum([0, *lengths])/sum(lengths))).astype(int)
        for i in range(1, bays):
            s = (i - bays / 2) * sp['hanger_step']
            for sx in (-1, 1):
                x = sx * (sp['hanger_x'] + (sp['cable_x'] - sp['hanger_x']) * (s / H) ** 2)
                top = V(x, s, zlow + (zs - zlow) * (s / H) ** 2)
                foot = V(x, s, self.road(s) + 0.18)
                if lod == 0:
                    b[tm].tube([top - V(0, 0.43, 0), top + V(0, 0.43, 0)], cr + 0.12, sides=10)
                if b.meta and n == 3:
                    count = lamp_counts[i-1]
                    for h in foot[2] + (np.arange(count)+0.5)*(top[2]-foot[2])/max(count, 1):
                        bridge_led(b, V(x, s, h), '#e9e9ff', size=0.9)
                if b.meta and n == 4:
                    bridge_led(b, V(sx*deck.walk_half, s, self.road(s)-0.25), '#d8caff')
                for off in (-0.15, 0.15) if lod == 0 else (0,):
                    shift = V(0, off, 0)
                    ribbon(b, foot + shift, top + shift, sp['hanger_r'], far=i % 2 == 1)
                    socket(b, foot + shift, top + shift, 0.15, 1.45, tm)
                    b.ccap(foot + shift, top + shift, sp['hanger_r'])
        # ---- side spans: box girder on piers (not suspended; only the backstays pass over them)
        for sp_s in sp.get('piers', []) if lod < 3 else []:
            gz = self.g(sp_s)
            zt = deck.bottom(sp_s)
            if n == 3 and sp_s < 0:
                # KGM Ø1.50 m steel columns under twin boxes. L8 DEM samples at x = ±7 m,
                # not at the road centre. The bearing end stays fixed to the bridge datum.
                for x, foot in zip((-7, 7), ORTAKOY_FEET[sp_s]):
                    bearing = deck.top(sp_s)-4.2
                    b['paint'].cylinder((x, sp_s, foot-1.6), 0.75, bearing-foot+1.6,
                                        sides=16 if lod == 0 else 8)
                    b.ccap((x, sp_s, foot-1.6), (x, sp_s, bearing-0.75), 0.75, solid=True)
                    # Only the independent base shoe follows streamed terrain, including its collider.
                    anchor = (x, foot, -sp_s)
                    b['concrete'].anchor = anchor
                    if b.meta:
                        b.meta.anchor = anchor
                    b['concrete'].cylinder((x, sp_s, foot-1.0), 1.65, 1.45, sides=12)
                    round_plinth_collision(b, x, sp_s, 1.65, foot-1.0, foot+0.45)
                    b['concrete'].anchor = None
                    if b.meta:
                        b.meta.anchor = None
                continue
            if zt - gz < 2.0:
                continue
            for sx in (-1, 1):
                x = sx * sp['road_half'] * 0.55
                b['paint'].cylinder((x, sp_s, gz - 2), 0.75, zt - gz + 2, sides=10 if lod == 0 else 6)
                b.ccap((x, sp_s, gz - 2), (x, sp_s, zt - 0.75), 0.75, solid=True)
            b['concrete'].box((-sp['walk_half'] + 1, sp_s - 1.6, zt - 2.2), (sp['walk_half'] - 1, sp_s + 1.6, zt))
            b.cbox((-sp['walk_half'] + 1, sp_s - 1.6, zt - 2.2), (sp['walk_half'] - 1, sp_s + 1.6, zt))
        # ---- abutments at the deck ends
        for se in (s0, s1):
            gz = self.g(se)
            zt = deck.bottom(se)
            if n == 3 and se == s0:
                # Stepped abutment on the cross-slope (L8 DEM at the outer corners).
                for x0, x1, ground in [(-16.7,-7,46.12),(-7,7,42.78),(7,16.7,39.76)]:
                    lo, hi = (x0,se-0.8,ground-1.0), (x1,se+0.8,deck.top(se)-0.23)
                    b['concrete'].box(lo, hi)
                    b.cbox(lo, hi)
                continue
            if zt > gz:
                b['concrete'].box((-sp['walk_half'], se - 6, gz - 20), (sp['walk_half'], se + 6, zt))
                b.cbox((-sp['walk_half'], se - 6, gz - 20), (sp['walk_half'], se + 6, zt))
        # ---- lamps + traffic
        street_lamps(b, deck)
        lanes(b, deck, s0, s1, n, x0=inner, lane_w=lane_width)
        return b

    def anchor_z(self, sa):
        return max(self.g(sa), 0.0) + 6.0

    def meta_extra(self):
        sp = self.spec
        data = bridge_block(self.br, self.deck, -sp['half'], sp['half'], sp['half'], sp['tower_top'])
        if self.key == 'bogazici':
            for row in data['deck']:
                if row['s'] < -sp['half']:
                    row['bottom'] = round(self.deck.top(row['s']) - 4.2, 2)
            return {'bridge': data, 'anchored': True}
        return {'bridge': data}


ORTAKOY_FEET = {-593: (11.48,9.66), -638: (25.24,25.15), -683: (36.11,35.01), -728: (43.69,40.62)}

SPEC_BOGAZICI = dict(
    id='bogazici',
    name='15 Temmuz Şehitler Köprüsü',
    half=537.0,
    top_mid=67.0,
    crest_R=17900.0,
    depth=3.0,
    road_half=14.0,
    walk_half=16.7,
    bot_half=9.0,
    lanes=6,
    leg_x=16.8,
    leg_w=(5.2, 3.0),
    leg_d=7.0,
    tower_top=165.0,
    # KGM gives the count; photo 02 gives flange levels. The OSM middle part at 120 m sits too high.
    portals=[(48.0, 55.0), (102.0, 109.0), (152.5, 159.5)],
    saddle=164.0,
    cable_low=71.0,
    cable_x=16.5,
    cable_r=0.29,
    anchor_s=(-770.0, 795.0),
    hanger_step=17.9,
    hanger_x=15.3,
    hanger_r=0.04,
    tower_mat='paint_w',
    # Ortaköy side 40+3×45+56 (from the European tower), Beylerbeyi side 4×63.75
    piers=[-593.0, -638.0, -683.0, -728.0, 600.75, 664.5, 728.25, 792.0],
)
SPEC_FSM = dict(
    id='fsm',
    name='Fatih Sultan Mehmet Köprüsü',
    half=545.0,
    top_mid=67.0,
    crest_R=37000.0,
    depth=3.0,
    road_half=16.9,
    walk_half=19.7,
    bot_half=11.9,
    lanes=8,
    leg_x=19.7,
    leg_w=(5.0, 3.0),
    leg_d=4.0,
    tower_top=165.0,
    portals=[(104.0, 113.0), (150.0, 159.0)],
    saddle=164.0,
    cable_low=70.5,
    cable_x=19.4,
    cable_r=0.385,
    anchor_s=(-755.0, 755.0),
    hanger_step=17.92,
    hanger_x=17.6,
    hanger_r=0.038,
    piers=[],
)


def build_suspension(key, spec):
    holder = {}

    def fn(lod):
        s = Suspension(key, spec, lod)
        s.build()
        if lod == 0:
            holder['s'] = s
        return s.b

    br = BR[key]
    # LOD0 is built first by export_landmark; its `bridge` block is known once LOD0 exists -> write after
    meta = export_landmark(
        spec['id'],
        spec['name'],
        fn,
        (br['origin']['x'], br['origin']['z']),
        br['heading'],
        base='absolute',
        dists=(1800, 4200, 14000),
        draco_bits=19,
        lods=(0, 1, 2, 3),
    )
    meta.d.update(holder['s'].meta_extra())
    meta.save()


# ================================================================================================ Yavuz Sultan Selim
class YSS:
    """Hybrid cable-stayed suspension bridge with A-shaped concrete towers (T-ingénierie / Virlogeux design)."""

    H = 704.0
    TOP = 329.9
    SADDLE = 307.0
    LOW = 90.0
    HANG = 408.0  # hangers in |s| < HANG
    DEPTH = 5.5
    WH = 29.25  # deck half width (58.5 m)
    LEG_T = 6.75
    LEG_B = LEG_T + SADDLE * math.tan(math.radians(6))

    def __init__(self, lod, phone=False):
        self.lod = lod
        self.br = BR['yss']
        self.g = ground_fn(self.br)
        self.grades = approach_grades(self.br, self.H, 75.5)
        self.b = BridgeBuild('yss', 'Yavuz Sultan Selim Köprüsü', lod, phone=phone)

    def road(self, s):
        a = abs(s)
        if a <= self.H:
            return 78.5 - 3.0 * (a / self.H) ** 2
        return float(np.interp(s, *self.grades))

    def leg_x(self, z):
        return self.LEG_B + (self.LEG_T - self.LEG_B) * min(max(z, 0.0), self.SADDLE) / self.SADDLE

    def cable_z(self, s):
        a = abs(s)
        k = 0.0005365
        if a <= self.HANG:
            return self.LOW + k * a * a
        z1 = self.LOW + k * self.HANG**2
        if a <= self.H:
            return z1 + (self.SADDLE - z1) * (a - self.HANG) / (self.H - self.HANG)
        return None

    def build(self):
        b, lod, br = self.b, self.lod, self.br
        s0, s1 = br['s0'], br['s1']
        step = {0: 8.0, 1: 24.0, 2: 60.0, 3: 165.0}[lod]
        deck = Deck(
            [(0.0, s, self.road(s)) for s in sorted(set(stations(s0, s1, step)) | set(self.grades[0]) | {0.0})],
            22.0,
            self.WH,
            self.DEPTH - 1.0,
            20.0,
            lanes=8,
            dz_top=-1.0,
        )
        self.deck = deck
        deck_surface(b, deck, 4, 15.6, 8.9)
        deck_collision(b, deck)
        # ---- A towers
        for sc in (-self.H, self.H):
            shore_platform(b, sc)
            for sx in (-1, 1):
                # Truncated triangular section, point outboard. T-ingénierie gives ~18 m at the base.
                base = 8.0 if sc < 0 else 12.0
                levels = [base, 61.0, 208.0, 268.0, 304.6, self.TOP - 9.0]
                width_levels = [base, 208, 304.6, self.TOP]
                widths = [18, 11.4, 7.2, 4.8]
                rings = []
                for h in levels:
                    x = self.leg_x(h)
                    width = float(np.interp(h, width_levels, widths))
                    depth = width * 1.08
                    outline = [
                        (-0.44, -0.49),
                        (-0.31, -0.52),
                        (0.56, -0.11),
                        (0.56, 0.11),
                        (-0.31, 0.52),
                        (-0.44, 0.49),
                    ]
                    ring = [(sx * (x + u * width), sc + v * depth) for u, v in outline]
                    rings.append(ring if sx > 0 else ring[::-1])
                crown = 'crown' if lod < 2 else 'tower'
                loft(b['tower'], rings[:-1], levels[:-1], ts_u=7.0, ts_v=6.0)
                loft(b[crown], rings[-2:], levels[-2:], ts_u=4.0, ts_v=5.0)
                if lod == 0:
                    # Cast lifts break the grazing light on all six faces. Keep seams shallow.
                    for j in range(len(levels)-1):
                        a, c = levels[j:j+2]
                        lines = np.arange(a+4.5,c-0.18,4.5) if c <= 304.6 else np.linspace(a+2,c-2,5)
                        for h in lines:
                            t = (h-a)/(c-a)
                            ring = (1-t)*np.array(rings[j])+t*np.array(rings[j+1])
                            centre = ring.mean(axis=0)
                            lip = centre+(ring-centre)*1.012
                            loft(b['tower' if c <= 304.6 else crown], [lip,ring], [h,h+0.13], ts_u=7, ts_v=6)
                # Two cut-away steel caps leave the characteristic fork above the saddle.
                bottom = [V(x, y, levels[-1]) for x, y in rings[-1]]
                edges = [min(sx*x for x, _, _ in bottom), max(sx*x for x, _, _ in bottom)]
                cap = [V(x, y, np.interp(sx*x, edges, [self.TOP-8.6, self.TOP])) for x, y, _ in bottom]
                for j in range(len(cap)):
                    k = (j + 1) % len(cap)
                    b[crown].quad(bottom[j], bottom[k], cap[k], cap[j], ts=4)
                b[crown].polygon(cap)
                for k in range(3):
                    x = sx * (self.LEG_T + (k - 1) * 1.38)
                    b.cbox((x - 0.69, sc - 1.6, levels[-1]), (x + 0.69, sc + 1.6, self.TOP - 7.5 + 2.61 * k))
                # Short slices approximate the inclined triangular envelope without filling the A opening.
                if b.meta:
                    for za, zb in zip(levels[:-1], levels[1:]):
                        cuts = stations(za, zb, 4)
                        for a, c in zip(cuts[:-1], cuts[1:]):
                            h = (a + c) / 2
                            w = np.interp(h, width_levels, widths)
                            for u, halfdepth in [(-0.28, 0.49), (0.05, 0.35), (0.38, 0.19)]:
                                x = sx * (self.leg_x(h) + w * u)
                                b.cbox(
                                    (x - w / 6, sc - w * 1.08 * halfdepth, a), (x + w / 6, sc + w * 1.08 * halfdepth, c)
                                )
                x = sx * self.leg_x(base)
                b['concrete'].cylinder(
                    (x, sc, min(base, self.g(sc)) - 12),
                    10,
                    base - min(base, self.g(sc)) + 12,
                    sides=18 if lod < 2 else 8,
                )
                round_plinth_collision(b, x, sc, 10, min(base, self.g(sc)) - 12, base)
                b.light((sx * edges[1], sc, self.TOP+0.4), size=6.0, period=1.5)
                for h in (102, 201):
                    outer = self.leg_x(h) + 0.56*np.interp(h, width_levels, widths)
                    b.light((sx*(outer+0.2), sc, h),size=5.0,period=1.5)
            # Variable-depth lower beam. Its bottom follows the haunch at either leg.
            xs = np.linspace(-self.leg_x(61), self.leg_x(61), 13 if lod < 2 else 5)
            for x0, x1 in zip(xs[:-1], xs[1:]):
                z0, z1 = (61 - (6.5 + 4.5 * (abs(x) / xs[-1]) ** 1.65) for x in (x0, x1))
                for y, sgn in [(sc - 5, -1), (sc + 5, 1)]:
                    b['concrete'].quad_facing((x0, y, z0), (x1, y, z1), (x1, y, 61), (x0, y, 61), (0, sgn, 0))
                b['concrete'].quad((x0, sc - 5, z0), (x0, sc + 5, z0), (x1, sc + 5, z1), (x1, sc - 5, z1))
                b['concrete'].quad((x0, sc - 5, 61), (x1, sc - 5, 61), (x1, sc + 5, 61), (x0, sc + 5, 61))
                b.cbox((x0, sc - 5, (z0 + z1) / 2), (x1, sc + 5, 61))
            if lod < 2:
                for x in (-19,19):
                    # Bearing stools carry the box from the crossbeam to its soffit.
                    column(b['concrete'], (x,sc,0), 5.0, 6.5, 61, deck.bottom(sc)-0.7,
                           w_top=3.4, d_top=4.3, chamfer=0.30)
                    b['paint'].box((x-1.8,sc-2.3,deck.bottom(sc)-0.7),(x+1.8,sc+2.3,deck.bottom(sc)))
                    b.cbox((x-2.1,sc-2.7,61),(x+2.1,sc+2.7,deck.bottom(sc)))
            steel_portal(b, self.leg_x(268) - 1.8, sc, 2.8, 268, self.SADDLE + 3, mat=crown)
        # ---- stays: 22 main-span + 22 land-side per leg (anchored 208–304 m on the leg)
        count = {0: 22, 1: 22, 2: 12, 3: 6}[lod]
        for sc in (-self.H, self.H):
            inward = 1 if sc < 0 else -1
            for sx in (-1, 1):
                for k in np.linspace(0, 21, count).round().astype(int):
                    t = k / 21
                    za = 208 + 96 * t
                    for side in (1, -1):
                        s = sc + inward * (44 + 24 * k) if side == 1 else sc - inward * (26 + 246 * t)
                        x = sx * (self.WH - 1.3 if side == 1 else 7.05)
                        face = 0.37 * 1.08 * np.interp(za,[208,304.6],[11.4,7.2])
                        top = V(sx * self.leg_x(za), sc + side * inward * face, za)
                        foot = V(x, s, self.road(s) + 0.20)
                        radius = 0.113
                        if lod < 2:
                            ribbon(b, foot, top, radius)
                            socket(b, foot, top, 0.30, 2.4)
                            socket(b, top, foot, 0.28, 1.5)
                            if lod == 0:
                                # Paired anchor cheeks at the deck and a steel bearing plate at the pylon.
                                seat = foot + (top - foot) / np.linalg.norm(top - foot) * 3
                                for dy in (-0.75, 0.75):
                                    b['paint'].beam(foot + V(0, dy, 0), seat, 0.28, 0.34)
                                column(b['paint'], (top[0], top[1], 0), 1.40, 0.78, za - 0.62, za + 0.62, chamfer=0.12)
                        else:
                            main_wire(b, [foot, top], 0.57 if lod == 2 else 0.85, 3)
                        b.ccap(foot, top, radius)
        # ---- main cables (planes x = ±6.75 m, saddles at 307 m MSL) + backstays to the deck ends
        sides_c = {0: 16, 1: 12, 2: 4, 3: 3}[lod]
        cst = {0: 8.0, 1: 24.0, 2: 60.0, 3: 120.0}[lod]
        crr = {0: 0.3615, 1: 0.3615, 2: 0.9, 3: 1.5}[lod]
        backstay_radius = 0.376 if lod < 2 else crr
        for sx in (-1, 1):
            pts = []
            for s in stations(-self.H, self.H, cst):
                x = sx * 6.75
                pts.append(V(x, s, self.cable_z(s)))
            main_wire(b, pts, crr, sides_c)
            if b.meta:
                for s in stations(-self.H, self.H, 12):
                    bridge_led(b, V(sx * 6.75, s, self.cable_z(s)), '#ff4343', 2.8)
                for s in stations(s0, s1, 18):
                    bridge_led(b, V(sx*self.WH, s, self.road(s)-0.32), '#ff3938', 2.1)
            cable_caps(b, pts, crr, 2)
            for sc, se in ((-self.H, s0 + 12.0), (self.H, s1 - 12.0)):
                bs = [V(sx * self.LEG_T, sc, self.SADDLE), V(sx * 6.75, se, self.road(se) + 2.0)]
                main_wire(b, bs, backstay_radius, sides_c)
                b.ccap(bs[0], bs[1], backstay_radius)
                if lod < 2:
                    x = sx * 6.75
                    z = self.road(se)
                    b['concrete'].box((x - 1.5, se - 4, z), (x + 1.5, se + 4, z + 2.6))
                    b.cbox((x - 1.5, se - 4, z), (x + 1.5, se + 4, z + 2.6))
            # 17 stations per half per plane: 68 individual hangers across the whole bridge.
            for i, s in enumerate(np.arange(-396, 397, 24)):
                foot, top = V(sx * 6.75, s, self.road(s)), V(sx * 6.75, s, self.cable_z(s))
                ribbon(b, foot, top, 0.085, far=i % 2 == 1)
                socket(b, foot, top, 0.19, 1.6)
                b.ccap(foot, top, 0.085)
        # ---- side-span piers (concrete counterweight decks)
        for sgn in (-1, 1) if lod < 3 else ():
            for offset in (47, 107, 167, 212):
                s = sgn * (self.H + offset)
                if not (s0 + 20 < s < s1 - 20):
                    continue
                gz = self.g(s)
                zt = deck.bottom(s)
                if zt - gz < 3:
                    continue
                for px in (-14.0, 14.0):
                    pier(b, px, s, zt, gz, w=6.0, d=5.0)
                b['concrete'].box((-self.WH + 2, s - 3, zt - 3), (self.WH - 2, s + 3, zt))
                b.cbox((-self.WH + 2, s - 3, zt - 3), (self.WH - 2, s + 3, zt))
        for se in (s0, s1):
            gz = self.g(se)
            zt = deck.bottom(se)
            if zt > gz:
                b['concrete'].box((-self.WH, se - 8, gz - 20), (self.WH, se + 8, zt))
                b.cbox((-self.WH, se - 8, gz - 20), (self.WH, se + 8, zt))
        street_lamps(b, deck)
        lanes(b, deck, s0, s1, 4, x0=8.9, lane_w=3.9)
        return b


def build_yss():
    holder = {}

    def fn(lod):
        y = YSS(lod)
        y.build()
        if lod == 0:
            holder['y'] = y
        return y.b

    br = BR['yss']
    meta = export_landmark(
        'yss',
        'Yavuz Sultan Selim Köprüsü',
        fn,
        (br['origin']['x'], br['origin']['z']),
        br['heading'],
        base='absolute',
        dists=(1800, 4200, 15000),
        draco_bits=19,
        lods=(0, 1, 2, 3),
    )
    y = holder['y']
    meta.d['bridge'] = bridge_block(br, y.deck, -YSS.H, YSS.H, YSS.H, YSS.TOP)
    meta.save()


# ================================================================================================ Haliç bridges
def path_pts(br, zfun, step):
    """Model-frame centreline (x, y, z_top) of a path bridge resampled every `step` m."""
    P = np.array(br['path'], float)          # [[X, Y], ...] (Y = s along the chord)
    ys = stations(P[0, 1], P[-1, 1], step)
    xs = np.interp(ys, P[:, 1], P[:, 0])
    return [(float(x), float(y), zfun(y)) for x, y in zip(xs, ys)]


class HalicMetro:
    """Haliç Metro Köprüsü: cable-stayed (two horn pylons, harp stays) + swing span + approach viaducts."""
    DECK_TOP = 12.5
    DEPTH = 4.45

    def __init__(self, lod):
        self.lod = lod
        self.br = BR['halic_metro']
        self.g = ground_fn(self.br)
        self.b = Build('halic_metro', 'Haliç Metro Köprüsü', lod)
        g = np.array(self.br['ground'])
        wet = g[g[:, 1] < 0.5, 0]
        self.w0, self.w1 = float(wet.min()), float(wet.max())      # water along the path
        self.sw0 = self.w0 - 5.0                                    # swing span from the south-west shore
        self.sw1 = self.sw0 + 120.0
        self.p0 = self.sw1 + 90.0                                   # pylons: side span 90, main span 180
        self.p1 = self.p0 + 180.0
        s0, s1 = self.br['s0'], self.br['s1']
        self.e0 = (s0, max(self.g(s0), 0) + 4.0)
        self.e1 = (s1, max(self.g(s1), 0) + 4.0)

    def road(self, s):
        a, b = self.sw0 - 60, self.p1 + 90 + 40
        if s < a:
            return self.DECK_TOP + (self.e0[1] - self.DECK_TOP) * (a - s) / (a - self.e0[0])
        if s > b:
            return self.DECK_TOP + (self.e1[1] - self.DECK_TOP) * (s - b) / (self.e1[0] - b)
        return self.DECK_TOP

    def build(self):
        b = self.b
        self.build_deck()
        self.build_pylons()
        self.build_station()
        self.build_piers()
        return b

    def build_deck(self):
        b, lod, br = self.b, self.lod, self.br
        step = {0: 6.0, 1: 15.0, 2: 40.0}[lod]
        pts = path_pts(br, self.road, step)
        deck = Deck(pts, 5.2, 6.3, self.DEPTH, 4.0, lanes=2)
        self.deck = deck
        P = deck.path
        P.strip(b['concrete'], -5.2, 5.2, 0.0, ts=4.0)
        if lod < 2:
            for x in (-3.0, -1.6, 1.6, 3.0):
                P.strip(b['cable'], x - 0.07, x + 0.07, 0.15, ts=4.0)
            P.strip(b['concrete'], -6.3, -5.2, 0.6, ts=4.0)
            P.strip(b['concrete'], 5.2, 6.3, 0.6, ts=4.0)
        if lod == 0:
            for x in (-6.2, 6.2):
                P.rail(b['rail'], x, 0.6, 1.8, ts=2.0)
        deck.edge(b['paint_w'], -6.3, -0.8, 0.6, -1)
        deck.edge(b['paint_w'], 6.3, -0.8, 0.6, +1)
        box_girder(b['paint_w'], P, 6.2, 3.6, self.DEPTH - 0.8, col=AO, dz_top=-0.8)
        deck.collision(b, top_extra=2.0)

    def pylon_pier(self, c, t):
        b = self.b
        b['concrete'].box((c[0] - 9.5, c[1] - 5, -12.0), (c[0] + 9.5, c[1] + 5, self.DECK_TOP - self.DEPTH - 0.8))
        b.cbox((c[0] - 9.5, c[1] - 5, -12.0), (c[0] + 9.5, c[1] + 5, self.DECK_TOP - self.DEPTH - 0.8))

    def build_pylons(self):
        b, lod, P = self.b, self.lod, self.deck.path
        # ---- pylons: two slim curved horns per pylon position (x = ±7.6), 65 m above the water
        for sp in (self.p0, self.p1):
            c = P.at(sp)
            t = P.tangent_at(sp)
            nrm = V(t[1], -t[0], 0)
            for sx in (-1, 1):
                segs = 8 if lod == 0 else 4
                prev = None
                for k in range(segs + 1):
                    z = -6.0 + 71.0 * k / segs
                    off = 7.6 + 2.6 * max(0.0, z / 65.0) ** 2
                    p = V(c[0], c[1], 0) + nrm * (sx * off) + V(0, 0, z)
                    if prev is not None:
                        wa = 3.4 - 2.0 * (k - 1) / segs
                        wb = 3.4 - 2.0 * k / segs
                        column(b['paint_w'], (prev[0], prev[1], 0), wa, wa * 1.3, prev[2], p[2], w_top=wb, d_top=wb * 1.3,
                               c_top=(p[0], p[1], 0), ts=4.0, yaw=math.atan2(t[1], t[0]) - math.pi / 2, top=k == segs)
                        b.ccap(prev, p, wa * 0.7, solid=True)
                    prev = p
                b.light((prev[0], prev[1], prev[2] + 0.8), '#ff2a14', size=4.0, period=1.5)
            # pier under the pylon
            self.pylon_pier(c, t)
            # harp stays: 9 per side per horn, parallel, highest anchor at 47 m
            n = 9 if lod < 2 else 3
            for side in (-1, 1):
                for k in range(n):
                    za = 47.0 - 27.0 * k / max(1, n - 1)
                    dist = (za - self.DECK_TOP) * 1.9
                    for sx in (-1, 1):
                        off = 7.6 + 2.6 * (za / 65.0) ** 2
                        top = V(c[0], c[1], 0) + nrm * (sx * (off - 0.8)) + V(0, 0, za)
                        foot = P.at(sp + side * dist, sx * 6.0, 0.8)
                        b['cable'].tube([foot, top], 0.08 if lod < 2 else 0.25, sides=4 if lod == 0 else 3, ts=4.0)
                        b.ccap(foot, top, 0.35)

    def build_station(self):
        b, lod, P = self.b, self.lod, self.deck.path
        mid = (self.p0 + self.p1) / 2
        # ---- station canopy on the main span (≈90 m roof)
        if lod < 2:
            for s in stations(mid - 45, mid + 45, 15.0 if lod == 0 else 45.0)[:-1]:
                a, c2 = P.at(s, -8.5, 7.0), P.at(s + (15.0 if lod == 0 else 45.0), -8.5, 7.0)
                d2, e2 = P.at(s + (15.0 if lod == 0 else 45.0), 8.5, 7.0), P.at(s, 8.5, 7.0)
                b['paint_w'].quad(a, c2, d2, e2)
                b['paint_w'].quad(e2, d2, c2, a)
        # platforms either side of the tracks along the station
        for sx in (-1, 1):
            P.strip(b['concrete'], sx * 6.3 if sx > 0 else -9.0, 9.0 if sx > 0 else -6.3, 1.0, ts=4.0,
                    i0=P.index_at(mid - 45), i1=P.index_at(mid + 45))

    def build_piers(self):
        b, lod, br, P = self.b, self.lod, self.br, self.deck.path
        # ---- swing span pivot pier + approach piers
        piv = (self.sw0 + self.sw1) / 2
        c = P.at(piv)
        b['concrete'].cylinder((c[0], c[1], -10.0), 8.0, self.road(piv) - self.DEPTH - 0.8 + 10.0, sides=12 if lod < 2 else 8)
        if b.meta:
            b.meta.box((c[0] - 8, c[1] - 8, -10.0), (c[0] + 8, c[1] + 8, self.road(piv) - self.DEPTH - 0.8), b.name)
        stops = [self.sw0, self.sw1, self.p1 + 90]
        for s in list(np.arange(br['s0'] + 30, self.sw0 - 10, 40.0)) + list(np.arange(self.p1 + 90 + 40, br['s1'] - 10, 40.0)) + stops:
            c = P.at(s)
            gz = self.g(s)
            zt = self.road(s) - self.DEPTH - 0.8
            if zt - gz < 1.5:
                continue
            pier(b, c[0], c[1], zt, max(gz, -2.0), w=3.2, d=3.2)
        lamp_row(b, self.deck, P.s[0], P.s[-1], 45.0, 6.0, h=6.0, arm=0.8)


class HalicMetroTy(HalicMetro):
    """The _ty rebuild (group 'ty', replaces halic_metro), after the Commons photo "Golden Horn Metro Bridge in 2026"
    (Joseolgon, CC BY 4.0): one white horn pylon per pylon position on the deck's axis (between the tracks), tapering to
    a needle 65 m above the water; two fans of 9 stays per side from its upper half (28-58 m) to the deck edges (to
    outriggers beside the station on the main span); the dark station tube over the main span; Λ-leg piers under the
    pylons. Deck, swing span and approach piers as the live model (data/ist/bridges.json stays valid)."""
    TIP = 66.5
    # pylon section (z, half-width across the deck, half-length along it)
    HORN = [(0.0, 1.45, 2.7), (12.5, 1.45, 2.7), (30.0, 1.35, 2.6), (45.0, 1.15, 2.2), (55.0, 0.85, 1.6), (61.0, 0.45, 0.8),
            (64.5, 0.12, 0.2), (66.5, 0.02, 0.02)]
    ST_HALF, ST_H = 9.6, 6.6                     # station tube: half width, height above the deck top

    def __init__(self, lod):
        super().__init__(lod)
        self.b = Build('halic_metro_ty', 'Haliç Metro Köprüsü', lod)
        self.st0, self.st1 = self.p0 + 14.0, self.p1 - 14.0

    def pylon_pier(self, c, t):
        """Λ-leg pier: two steep white legs, apart at the footing in the water, meeting under the deck."""
        b, lod = self.b, self.lod
        zb = self.DECK_TOP - self.DEPTH - 0.8
        b['concrete'].box((c[0] - 4.5, c[1] - 4.5, -10.0), (c[0] + 4.5, c[1] + 4.5, 0.6))
        b.cbox((c[0] - 4.5, c[1] - 4.5, -10.0), (c[0] + 4.5, c[1] + 4.5, 0.6))
        tv = V(t[0], t[1], 0)
        foot = V(c[0], c[1], 0.6)
        for sgn in (-1, 1):
            head = V(c[0], c[1], zb) + tv * (sgn * 1.4)         # Λ: the legs splay out towards the water (photo)
            b['paint_w'].beam(foot + tv * (sgn * 3.4), head, 4.0, 2.0, up=(0.0, 0.0, 1.0), ts=4.0)
            b.ccap(foot + tv * (sgn * 3.4), head, 1.6, solid=True)

    def build_pylons(self):
        b, lod, P = self.b, self.lod, self.deck.path
        sides = 12 if lod == 0 else 8 if lod == 1 else 6
        zb = self.DECK_TOP - self.DEPTH - 0.8
        for sp in (self.p0, self.p1):
            c = P.at(sp)
            t = P.tangent_at(sp)
            ang = math.atan2(t[1], t[0])
            ca, sa = math.cos(ang), math.sin(ang)

            def sec(wx, ly):
                # ellipse: long axis (ly) along the deck, short (wx) across it
                return [(c[0] + ly * math.cos(q) * ca - wx * math.sin(q) * sa, c[1] + ly * math.cos(q) * sa + wx * math.sin(q) * ca)
                        for q in (2 * math.pi * i / sides for i in range(sides))]
            prof = [(zb, 1.45, 2.7)] + [p for p in self.HORN if p[0] > zb]
            if lod == 2:
                prof = [prof[0], prof[3], prof[5], prof[-1]]
            loft(b['paint_w'], [sec(wx, ly) for _, wx, ly in prof], [z for z, _, _ in prof], ts_u=4.0, ts_v=6.0, smooth=True)
            b.ccap((c[0], c[1], zb), (c[0], c[1], 45.0), 1.6, solid=True)
            b.ccap((c[0], c[1], 45.0), (c[0], c[1], self.TIP), 0.8, solid=True)
            b.light((c[0], c[1], self.TIP + 0.4), '#ff2a14', size=4.0, period=1.5)
            self.pylon_pier(c, t)
            # stays: 2 planes x 9 per side, a semi-fan from 28-58 m on the pylon to the deck edges 18-92 m away
            n = 9 if lod < 2 else 3
            r = {0: 0.22, 1: 0.3, 2: 0.55}[lod]
            for side in (-1, 1):
                for k in range(n):
                    f = k / max(1, n - 1)                     # 0: the outermost (highest) stay
                    za = 58.0 - 30.0 * f
                    dist = 86.0 - 68.0 * f                    # the top stays of the two pylons meet short of mid-span
                    s_foot = sp + side * dist
                    on_station = self.st0 - 2.0 <= s_foot <= self.st1 + 2.0
                    for sx in (-1, 1):
                        # P.at's +x is the right-hand normal (t_y, -t_x): the anchor on the pylon on the same side
                        top = V(c[0], c[1], 0) + V(sa, -ca, 0) * (sx * 0.55) + V(0, 0, za)
                        foot = P.at(s_foot, sx * (self.ST_HALF + 2.0 if on_station else 6.0), 0.8)
                        b['paint_w'].tube([foot, top], r, sides=4 if lod == 0 else 3, ts=4.0)   # white-sheathed stays
                        b.ccap(foot, top, 0.35)

    def station_stations(self):
        """Exact stations st0..st1: the tube's end rings sit at st0 / st1 at every LOD (not on the sample grid)."""
        P = self.deck.path
        return [self.st0] + [float(x) for x in P.s if self.st0 + 0.5 < x < self.st1 - 0.5] + [self.st1]

    def build_station(self):
        """Dark barrel-vaulted tube (glazed sides, metal roof) over the main span, on outrigger platforms. Every face is
        wound against a reference point (the tube axis / the platform's outside), so the winding does not depend on the
        path's handedness."""
        b, lod, P = self.b, self.lod, self.deck.path
        ss = self.station_stations()
        OUT = self.ST_HALF + 2.6                                  # outrigger edge (the stays' feet are at ST_HALF+2.0)

        def face(mb, q, toward, ts=4.0):
            q = [V(x) for x in q]
            nv = np.cross(q[1] - q[0], q[2] - q[0])
            if len(q) == 4:
                nv = nv + np.cross(q[2] - q[0], q[3] - q[0])
            c = sum(q, V(0, 0, 0)) / len(q)
            if float(np.dot(nv, V(toward) - c)) > 0:          # normal must point away from `toward`
                q = q[::-1]
            (mb.quad(*q, ts) if len(q) == 4 else mb.tri(*q))

        m = {0: 10, 1: 6, 2: 2}[lod]
        arc = [(math.pi * j / m) for j in range(m + 1)]       # 0 (right side) .. π (left side)
        prof = [(self.ST_HALF * math.cos(q), 1.0 + self.ST_H * math.sin(q) ** 0.8) for q in arc]
        for sa_, sb_ in zip(ss, ss[1:]):
            mid = (sa_ + sb_) / 2
            for sx in (-1, 1):
                x0, x1 = sorted((sx * 6.3, sx * OUT))
                face(b['concrete'], [P.at(sa_, x0, 1.0), P.at(sb_, x0, 1.0), P.at(sb_, x1, 1.0), P.at(sa_, x1, 1.0)],
                     P.at(mid, sx * 8.0, -5.0))                                          # deck (up)
                face(b['paint_w'], [P.at(sa_, x0, -1.2), P.at(sb_, x0, -1.2), P.at(sb_, x1, -1.2), P.at(sa_, x1, -1.2)],
                     P.at(mid, sx * 8.0, 5.0))                                           # soffit (down)
                face(b['paint_w'], [P.at(sa_, sx * OUT, -1.2), P.at(sb_, sx * OUT, -1.2), P.at(sb_, sx * OUT, 1.0),
                                    P.at(sa_, sx * OUT, 1.0)], P.at(mid, 0.0, 0.0))     # outer fascia
            for j in range(m):
                q = (arc[j] + arc[j + 1]) / 2
                mat = 'glass2' if (q < 0.55 or q > math.pi - 0.55) else 'steel'
                (x0, z0), (x1, z1) = prof[j], prof[j + 1]
                face(b[mat], [P.at(sa_, x0, z0), P.at(sb_, x0, z0), P.at(sb_, x1, z1), P.at(sa_, x1, z1)], P.at(mid, 0.0, 1.0))
        for s_, out in ((ss[0], ss[0] - 10.0), (ss[-1], ss[-1] + 10.0)):            # end walls (glazed), facing out
            pts = [P.at(s_, x, z) for x, z in prof]
            o = P.at(s_, 0.0, 1.0)
            for j in range(m):
                face(b['glass2'], [o, pts[j], pts[j + 1]], P.at(out + (s_ - out) * 2, 0.0, 3.0))
            for sx in (-1, 1):                                                          # platform end faces
                face(b['paint_w'], [P.at(s_, sx * 6.3, -1.2), P.at(s_, sx * OUT, -1.2), P.at(s_, sx * OUT, 1.0),
                                    P.at(s_, sx * 6.3, 1.0)], P.at(out + (s_ - out) * 2, sx * 8.0, 0.0))
        if b.meta:
            # the tube and its outriggers: one oriented box per <= 30 m segment (the deck box covers only +-6.3 m)
            for s0 in stations(self.st0, self.st1, 30.0)[:-1]:
                s1 = min(s0 + 30.0, self.st1)
                pa, pc = P.at(s0), P.at(s1)
                d = pc - pa
                c3 = P.at((s0 + s1) / 2, 0.0, (1.0 + self.ST_H - 1.2) / 2)
                b.meta.obox((c3[0], c3[1], c3[2]), (d[0], d[1]), OUT, float(np.hypot(d[0], d[1])) / 2 + 0.3,
                            (self.ST_H + 2.2) / 2, b.name)


class Girder:
    """Straight / curved girder or pontoon bridges (Haliç O-1, Galata, Atatürk)."""

    def __init__(self, key, lid, name, lod, road_top, depth, road_half, walk_half, pier_step, split=0.0, pontoon=False,
                 bascule=None, lower=False, lamp_h=9.0, ty=False):
        self.key, self.lod, self.ty = key, lod, ty
        self.br = BR[key]
        self.g = ground_fn(self.br)
        self.b = Build(lid, name, lod)
        self.top, self.depth = road_top, depth
        self.rh, self.wh, self.pier_step, self.split = road_half, walk_half, pier_step, split
        self.pontoon, self.bascule, self.lower, self.lamp_h = pontoon, bascule, lower, lamp_h
        g = np.array(self.br['ground'])
        wet = g[g[:, 1] < 0.5, 0]
        self.w0, self.w1 = (float(wet.min()), float(wet.max())) if len(wet) else (0.0, 0.0)

    def road(self, s):
        br = self.br
        s0, s1 = br['s0'], br['s1']
        e0, e1 = max(self.g(s0), 0.0) + 0.5, max(self.g(s1), 0.0) + 0.5
        ramp = 90.0
        if s < s0 + ramp:
            t = (s - s0) / ramp
            return e0 + (self.top - e0) * min(max(t, 0.0), 1.0) if e0 < self.top else self.top
        if s > s1 - ramp:
            t = (s1 - s) / ramp
            return e1 + (self.top - e1) * min(max(t, 0.0), 1.0) if e1 < self.top else self.top
        return self.top

    def build(self):
        b, lod, br = self.b, self.lod, self.br
        step = {0: 6.0, 1: 15.0, 2: 40.0}[lod]
        if 'path' in br:
            pts = path_pts(br, self.road, step)
        else:
            pts = [(0.0, s, self.road(s)) for s in stations(br['s0'], br['s1'], step)]
        deck = Deck(pts, self.rh, self.wh, self.depth, self.wh * 0.75, lanes=4)
        self.deck = deck
        deck.build(b, girder='paint_w' if self.ty else 'paint', split=self.split, railing=not self.ty)
        P = deck.path
        if self.ty and lod < 2:
            for x in (-self.wh + 0.15, self.wh - 0.15):           # pale teal railings (photo)
                P.rail(b['rail_teal'], x, 0.2, 1.5, ts=2.0)
        # collision: grounded when the underside is near the water (pontoons / low decks), floating otherwise
        deck.collision(b, top_extra=1.4)
        # piers
        if self.pier_step:
            s = P.s[0] + self.pier_step
            while s < P.s[-1] - 20:
                c = P.at(s)
                gz = self.g(s)
                zt = self.road(s) - self.depth - 0.8
                in_gap = self.ty and self.bascule and abs(s - self.bascule[0]) < self.bascule[1] + 1.0   # open water
                if zt - gz > 1.5 and not in_gap:
                    t = P.tangent_at(s)
                    yaw = math.atan2(t[1], t[0]) - math.pi / 2
                    offs = [-self.wh * 0.5, self.wh * 0.5] if not self.split else [-(self.split / 2 + (self.wh - self.split / 2) / 2),
                                                                                  self.split / 2 + (self.wh - self.split / 2) / 2]
                    for xo in offs:
                        q = P.at(s, xo, 0)
                        pier(b, q[0], q[1], zt, max(gz, -4.0), w=4.0, d=5.0, yaw=yaw)
                s += self.pier_step
        # pontoons (Atatürk): floating boxes under the deck in the water
        if self.pontoon:
            for s in np.arange(self.w0 + 10, self.w1 - 5, 22.0):
                c = P.at(s)
                b['paint'].box((c[0] - self.wh + 1, c[1] - 7, -1.5), (c[0] + self.wh - 1, c[1] + 7, self.road(s) - self.depth))
        # bascule towers (Galata): four small control houses with pyramid roofs at the bascule ends
        if self.bascule and self.ty:
            self.ty_towers()
        elif self.bascule:
            bc, half = self.bascule
            for sy in (bc - half, bc + half):
                for sx in (-1, 1):
                    q = P.at(sy, sx * (self.wh + 3.2), 0)
                    extrude(b['stone_plain'], [(q[0] - 3.2, q[1] - 3.2), (q[0] + 3.2, q[1] - 3.2), (q[0] + 3.2, q[1] + 3.2), (q[0] - 3.2, q[1] + 3.2)],
                            -4.0, 16.0, 4, 4, top=False)
                    hip_roof(b['lead'], [(q[0] - 3.6, q[1] - 3.6), (q[0] + 3.6, q[1] - 3.6), (q[0] + 3.6, q[1] + 3.6), (q[0] - 3.6, q[1] + 3.6)], 16.0, 4.5)
                    b.cbox((q[0] - 3.4, q[1] - 3.4, -4.0), (q[0] + 3.4, q[1] + 3.4, 20.5))
        # lower level (Galata): restaurant arcades under both deck edges, from the shores to the bascule
        if self.lower and lod < 2 and self.ty:
            self.ty_lower()
        elif self.lower and lod < 2:
            bc, half = self.bascule
            for a, c in ((P.s[0] + 25, bc - half - 4), (bc + half + 4, P.s[-1] - 25)):
                for sx in (-1, 1):
                    x0, x1 = sorted((sx * (self.wh - 0.5), sx * (self.wh - 9.0)))
                    i0, i1 = P.index_at(a), P.index_at(c)
                    P.strip(b['wall'], x1 if sx > 0 else x0, x1 if sx > 0 else x0, 1.0 - self.top, -self.depth - 0.9,
                            i0=i0, i1=i1, ts=6.0, flip=sx > 0)
                    P.strip(b['concrete'], x0, x1, 1.0 - self.top, i0=i0, i1=i1, ts=4.0)
        if self.lower and b.meta:
            # the restaurant level under both deck edges is solid down to the water (only the bascule is open below)
            bc, half = self.bascule
            for a, c in ((P.s[0] + 25, bc - half - 4), (bc + half + 4, P.s[-1] - 25)):
                for s0 in stations(a, c, 30.0)[:-1]:
                    s1 = min(c, s0 + 30.0)
                    pa, pc = P.at(s0), P.at(s1)
                    m, d = (pa + pc) / 2, pc - pa
                    L = float(np.hypot(d[0], d[1]))
                    for sx in (-1, 1):
                        q = m + V(-d[1], d[0], 0) / max(L, 1e-6) * 0.0
                        off = P.at((s0 + s1) / 2, sx * (self.wh - 4.75), 0) - P.at((s0 + s1) / 2)
                        c3 = q + off
                        b.meta.obox((c3[0], c3[1], 1.5), (d[0], d[1]), 4.75, L / 2 + 0.5, 3.5, b.name)
        # lamps
        lamp_row(b, deck, P.s[0], P.s[-1], 30.0, self.wh - 0.3, h=self.lamp_h)
        lamp_row(b, deck, P.s[0] + 15, P.s[-1], 30.0, -self.wh + 0.3, h=self.lamp_h)
        lanes(b, deck, P.s[0], P.s[-1], 2, x0=1.0 + self.split / 2, lane_w=3.4, speed=14.0)
        return b

    # -- Galata _ty -------------------------------------------------------------------------------------------------
    def ty_towers(self):
        """Four pale control towers at the bascule's ends, astride the deck edges, ~13 m over the road, each with a tall
        arched opening on its water face (the lower-level promenade runs through it) and a dark window band."""
        b, lod, P = self.b, self.lod, self.deck.path
        bc, half = self.bascule
        z_top = self.top + 13.0
        for sy, inward in ((bc - half - 5.0, -1), (bc + half + 5.0, 1)):
            t = P.tangent_at(sy)
            tv = V(t[0], t[1], 0)
            for sx in (-1, 1):
                c = P.at(sy, sx * (self.wh + 1.0), 0)
                c = V(c[0], c[1], 0.0)                               # absolute heights below (P.at carries the road z)
                nv = P.at(sy, sx * 10.0, 0) - P.at(sy, 0.0, 0)
                nv = V(nv[0], nv[1], 0) / max(float(np.hypot(nv[0], nv[1])), 1e-6)       # outward (to the water)
                sq = [c + tv * u + nv * w for u, w in ((-4.5, -4.0), (4.5, -4.0), (4.5, 4.0), (-4.5, 4.0))]
                extrude(b['paint_w'], [(q[0], q[1]) for q in sq], -3.0, z_top, 4, 4, top=True)
                b.cbox((c[0] - 4.5, c[1] - 4.5, -3.0), (c[0] + 4.5, c[1] + 4.5, z_top + 0.6))
                if lod >= 2:
                    continue
                extrude(b['steel'], [(q[0], q[1]) for q in [c + tv * u + nv * w for u, w in
                                                            ((-4.8, -4.3), (4.8, -4.3), (4.8, 4.3), (-4.8, 4.3))]],
                        z_top, z_top + 0.6, 4, 1, top=True, bottom=True)
                f0 = c + nv * 4.05                                   # water face (proud by 5 cm)
                # arched opening: 5 m wide, 1.0 .. 6.0 m straight jambs, semicircle to 8.5 m (convex: a fan)
                m = 8 if lod == 0 else 4
                ring = [f0 + tv * 2.5 + V(0, 0, 1.0), f0 + tv * 2.5 + V(0, 0, 6.0)]
                ring += [f0 + tv * (2.5 * math.cos(math.pi * k / m)) + V(0, 0, 6.0 + 2.5 * math.sin(math.pi * k / m)) for k in range(1, m)]
                ring += [f0 - tv * 2.5 + V(0, 0, 6.0), f0 - tv * 2.5 + V(0, 0, 1.0)]
                o = f0 + V(0, 0, 4.0)
                for a_, c_ in zip(ring, ring[1:] + ring[:1]):
                    b['dark'].tri_facing(o, a_, c_, nv)
                # window band over the road level, on the water face and on the face towards the bascule channel
                for fc, fn in ((f0, nv), (c - tv * (inward * 4.55), -tv * inward)):
                    side = V(-fn[1], fn[0], 0)
                    hw = 3.6
                    q = [fc - side * hw + V(0, 0, self.top + 5.0), fc + side * hw + V(0, 0, self.top + 5.0),
                         fc + side * hw + V(0, 0, self.top + 7.4), fc - side * hw + V(0, 0, self.top + 7.4)]
                    b['glass2'].tri_facing(q[0], q[1], q[2], fn)
                    b['glass2'].tri_facing(q[0], q[2], q[3], fn)

    def ty_lower(self):
        """Lower level: restaurant fronts (shop texture) 1.8 m in from each deck edge, a white awning over the promenade
        outside them, the promenade floor and its teal railing, from the shores to the bascule."""
        b, P = self.b, self.deck.path
        bc, half = self.bascule
        lo = 1.0 - self.top                                         # lower floor (abs. +1.0 m)
        hi = self.deck.dz_top - self.deck.depth                     # the upper deck's underside
        for a, c in ((P.s[0] + 25, bc - half - 10), (bc + half + 10, P.s[-1] - 25)):
            i0, i1 = max(0, P.index_at(a) - 1), P.index_at(c)     # reach the tower at both ends
            for sx in (-1, 1):
                xf = sx * (self.wh - 1.8)
                P.strip(b['shop'], xf, xf, lo, hi, uv='along', ts=12.0, i0=i0, i1=i1, flip=sx > 0)
                x0, x1 = sorted((sx * (self.wh - 9.0), sx * (self.wh - 0.2)))
                P.strip(b['concrete'], x0, x1, lo, i0=i0, i1=i1, ts=4.0)
                a0, a1 = sorted((xf, sx * (self.wh - 0.5)))
                za, zb = (lo + 3.5, lo + 3.2) if sx > 0 else (lo + 3.2, lo + 3.5)
                P.strip(b['white'], a0, a1, za, zb, i0=i0, i1=i1, ts=4.0)                  # awning (top)
                P.strip(b['white'], a0, a1, za - 0.05, zb - 0.05, i0=i0, i1=i1, ts=4.0, flip=True)   # (underside)
                xv = sx * (self.wh - 0.5)                                                    # valance at its edge
                P.strip(b['white'], xv, xv, lo + 2.5, lo + 3.2, i0=i0, i1=i1, ts=4.0, flip=sx > 0)
                P.strip(b['white'], xv, xv, lo + 2.5, lo + 3.2, i0=i0, i1=i1, ts=4.0, flip=sx < 0)
                P.rail(b['rail_teal'], sx * (self.wh - 0.25), lo, lo + 1.1, ts=2.0, i0=i0, i1=i1)


def build_path_bridge(lid, name, cls_fn, dists=(2500, 9000), span=None, extra=None):
    holder = {}

    def fn(lod):
        o = cls_fn(lod)
        o.build()
        if lod == 0:
            holder['o'] = o
        return o.b
    br = BR[(extra or {}).get('replaces', lid)]        # a _ty variant uses the live bridge's layout
    meta = export_landmark(lid, name, fn, (br['origin']['x'], br['origin']['z']), br['heading'], base='absolute',
                           dists=dists, draco_bits=17, extra=extra)
    o = holder['o']
    s_lo, s_hi = span(o)
    top = getattr(o, 'tower_top', None)
    meta.d['bridge'] = bridge_block(br, o.deck, s_lo, s_hi, (s_hi - s_lo) / 2, top)
    meta.save()


def halic_metro():
    def span(o):
        o.tower_top = 65.0
        return o.p0, o.p1
    build_path_bridge('halic_metro', 'Haliç Metro Köprüsü', HalicMetro, span=span)


def halic_metro_ty():
    def span(o):
        o.tower_top = HalicMetroTy.TIP
        return o.p0, o.p1
    build_path_bridge('halic_metro_ty', 'Haliç Metro Köprüsü', HalicMetroTy, span=span,
                      extra={'group': 'ty', 'replaces': 'halic_metro'})


def halic_bridge():
    def mk(lod):
        return Girder('halic_bridge', 'halic_bridge', 'Haliç Köprüsü', lod, road_top=24.0, depth=4.0, road_half=15.0,
                      walk_half=16.0, pier_step=124.0, split=7.0, lamp_h=10.0)

    def span(o):
        c = (o.w0 + o.w1) / 2
        return c - 62.0, c + 62.0
    build_path_bridge('halic_bridge', 'Haliç Köprüsü', mk, span=span)


def galata_bridge():
    br = BR['galata_bridge']
    g = np.array(br['ground'])
    wet = g[g[:, 1] < 0.5, 0]
    bc = float((wet.min() + wet.max()) / 2)

    def mk(lod):
        return Girder('galata_bridge', 'galata_bridge', 'Galata Köprüsü', lod, road_top=7.8, depth=1.8, road_half=17.5,
                      walk_half=21.0, pier_step=24.0, bascule=(bc, 40.0), lower=True, lamp_h=8.0)

    def span(o):
        return bc - 40.0, bc + 40.0
    build_path_bridge('galata_bridge', 'Galata Köprüsü', mk, dists=(2000, 8000), span=span)


def galata_bridge_ty():
    """The _ty rebuild (group 'ty', replaces galata_bridge) after the Commons photo "Golden Horn - Bosphorous River
    cruise - Istanbul, Turkey (10582808425)" (David Berkowitz, CC BY 2.0): pale fascia, teal railings, the lower level's
    restaurant fronts with coloured signs under a white awning, four pale control towers at the 80 m bascule."""
    br = BR['galata_bridge']
    g = np.array(br['ground'])
    wet = g[g[:, 1] < 0.5, 0]
    bc = float((wet.min() + wet.max()) / 2)

    def mk(lod):
        return Girder('galata_bridge', 'galata_bridge_ty', 'Galata Köprüsü', lod, road_top=7.8, depth=1.8, road_half=17.5,
                      walk_half=21.0, pier_step=24.0, bascule=(bc, 40.0), lower=True, lamp_h=8.0, ty=True)

    def span(o):
        return bc - 40.0, bc + 40.0
    build_path_bridge('galata_bridge_ty', 'Galata Köprüsü', mk, dists=(2000, 8000), span=span,
                      extra={'group': 'ty', 'replaces': 'galata_bridge'})


def ataturk_bridge():
    def mk(lod):
        return Girder('ataturk_bridge', 'ataturk_bridge', 'Atatürk Köprüsü', lod, road_top=5.2, depth=1.6, road_half=10.5,
                      walk_half=12.5, pier_step=0.0, pontoon=True, lamp_h=8.0)

    def span(o):
        c = (o.w0 + o.w1) / 2
        return c - 30.0, c + 30.0
    build_path_bridge('ataturk_bridge', 'Atatürk Köprüsü', mk, dists=(2000, 8000), span=span)


BRIDGES = {
    'bogazici': lambda: build_suspension('bogazici', SPEC_BOGAZICI),
    'fsm': lambda: build_suspension('fsm', SPEC_FSM),
    'yss': build_yss,
    'halic_metro': halic_metro,
    'halic_metro_ty': halic_metro_ty,
    'halic_bridge': halic_bridge,
    'galata_bridge': galata_bridge,
    'galata_bridge_ty': galata_bridge_ty,
    'ataturk_bridge': ataturk_bridge,
}


def main():
    reset_scene()
    names = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [k for k in BRIDGES if not k.endswith('_ty')]
    for n in names:
        BRIDGES[n]()


if __name__ == '__main__':
    main()
