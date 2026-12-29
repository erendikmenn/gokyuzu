"""Airport layout pipeline (W4): OSM + data/sf/runways.json -> assets/sf/airports/<icao>.json + <icao>.bin

Usage: .venv/bin/python tools/geo/airports_build.py [ksfo] [koak] [kngz]   (default: all)
       GEO_REGION=ist .venv/bin/python tools/geo/airports_build.py [ltfm] [ltfj] [ltba]
       (İstanbul: data/ist/runways.json from tools/geo/airports_runways.py, OSM from airports_fetch.py; the İstanbul
       models -- LTFM terminal / piers / tulip tower, SAW terminals and tower, LTBA towers, maintenance-hangar
       lettering -- go to assets/ist/airports/_cache/models_<icao>.json (tools/geo/airports_ist_models.py) and are
       built by tools/geo/airports_ist_blender.py, which runs blender/airports/build_buildings.py unchanged:
         .venv/bin/python tools/geo/airports_ist_atlas.py
         GEO_REGION=ist Blender -b -P tools/geo/airports_ist_blender.py -- ltfm|ltfj|ltba
         node tools/assets/textures.mjs --only assets/ist/airports)

Per airport it produces
  surfaces  (draped meshes, x/z relative to the airport origin; runtime samples terrain heights per vertex)
            runway (attr e = (t, s, dA, dB): lateral, along, distance past each landing threshold), blast, shoulder,
            taxiway, apron, (kngz) pad
  markings  one mesh, attr c = colour class, e = runway coords (dA < -1000 on non-runway paint)
  lights    x, z, h, type, heading, param, mode
  json      buildings (footprints for collisions + Blender), jet bridges, stands, ALS stations, signs, props, exclusions
"""
import sys, os, math, json, random
import numpy as np
sys.path.insert(0, os.path.dirname(__file__))
from shapely.geometry import Polygon, MultiPolygon, LineString, Point, box, MultiLineString
from shapely.ops import unary_union, nearest_points, substring
from shapely import affinity
from airports_lib import *
import airports_osm as osm
if REGION_ID == 'ist':
    import airports_ist_models as IM
    from geo import lonlat_to_local

RUNWAYS = json.load(open(os.path.join(DATA_DIR, 'runways.json')))
with open(os.path.join(os.path.dirname(__file__), '..', '..', 'data', 'world', 'apron-masts.json')) as source:
    APRON_MASTS = json.load(source)

# ---------------------------------------------------------------- light types (runtime table in airports_lights.js)
L_EDGE_W, L_EDGE_Y, L_CL_W, L_CL_R, L_TDZ, L_THR_G, L_END_R, L_APP_W, L_APP_R, L_SFL, L_PAPI, L_TWY_B, L_TWY_G, \
    L_RGL, L_OBS, L_BEACON, L_FLOOD, L_STOP, L_HELI_Y, L_HELI_G, L_OBS_FL, L_EDGE_WD = range(22)
M_GROUND, M_ABS, M_MAX = 0, 1, 2      # light height mode: above ground / absolute / max(abs, ground + 0.05)

TR = {  # Turkish names used by collisions
    'terminal': 'terminal binası', 'pier': 'terminal', 'hangar': 'hangar', 'garage': 'otopark binası', 'tower': 'kule',
    'office': 'bina', 'industrial': 'bina', 'service': 'bina', 'hotel': 'otel', 'station': 'istasyon', 'cargo': 'kargo binası',
    'fire': 'itfaiye binası', 'jetbridge': 'yolcu köprüsü', 'tower_cab': 'kule', 'has': 'sığınak (HAS)', 'tank': 'yakıt tankı', 'wall': 'patlama duvarı',
}


def end_glideslope(end):
    """Approach angle (deg) of a runways.json end: its optional `glideslope` when finite and 2.5-4.5, else 3.0 (the
    rule of src/flight/fixedwing-autopilot.js endGlideslopeDeg and the Rust runway_ends_from_json). Only a JSON number
    counts: a string such as "3.5" or a boolean is not a glide slope there (Number.isFinite / as_f64), so not here."""
    g = end.get('glideslope')
    if isinstance(g, bool) or not isinstance(g, (int, float)):
        return 3.0
    g = float(g)
    return g if math.isfinite(g) and 2.5 <= g <= 4.5 else 3.0


def nz_ident(ident, keep_zero):
    return ident if keep_zero else ident.lstrip('0')


class Airport:
    def __init__(self, icao, cfg):
        self.icao = icao
        self.apt = next(a for a in RUNWAYS['airports'] if a['icao'] == icao)
        self.cfg = cfg
        c = self.apt['center']
        self.origin = (round(c['x']), round(c['z']))
        self.elev = self.apt['elevation']
        self.rf = [RunwayFrame(r) for r in self.apt['runways']]
        self.surf = {k: Mesh(('e',) if k in ('runway', 'runway2') else ()) for k in ('runway', 'runway2', 'blast', 'shoulder', 'taxiway', 'apron', 'pad', 'road')}
        self.marks = Mesh(('c', 'e'))
        self.white = []          # painted runway markings, as polygons
        self.lights = []
        self.als = []            # approach light stations (structures)
        self.buildings = []      # dicts
        self.jetbridges = []
        self.stands = []
        self.signs = []
        self.props = []          # {type, x, z, hdg}
        self.structures = []     # special Blender structures {kind, ...}
        self.rw_polys = {}
        self.exclude_ids = []
        self.rng = random.Random(sum(map(ord, icao)) * 7919)
        self.lines_extra = {}
        self.fixtures, self.papi_units, self.cable_lines, self.blast_polys = [], [], [], []
        self.floods = []

    # ------------------------------------------------------------ helpers
    NORUB = (0.0, -1.0, -5000.0, -5000.0)

    def mark(self, poly, cls, e=None):
        self.marks.add_polygon(poly, c=cls, e=e or self.NORUB)

    def mark_rw(self, poly, cls, rf, dispA, dispB):
        def ef(x, z):
            s, t = rf.st(x, z)
            return (t, s, s - dispA, rf.L - s - dispB)
        self.marks.add_polygon(poly, c=cls, e=ef)
        if cls == WHITE:
            self.white += polys_of(poly)

    def light(self, x, z, h, typ, hdg=None, param=0.0, mode=M_GROUND):
        self.lights.append((float(x), float(z), float(h), typ, float('nan') if hdg is None else float(hdg), float(param), mode))

    def end_cfg(self, ident):
        """Per-end lighting / marking config: disp (m), als ('ALSF2' | 'MALSR' | ICAO Annex 14 'CALVERT' | 'SIMPLE'),
        als_len (m, cuts the ALS short), als_flash (sequenced flashers, default True), vasis (three-bar VASIS on both
        sides instead of a PAPI), lit (False: a runway without any lights, either end counts for both), als_side_rows (ALSF-2 red side rows, default True), ils (LOC / GP masts, default = has an ALS), papi ('L' | 'R'),
        papi_angle (deg, default the runways.json end's `glideslope` when finite and 2.5-4.5, else 3.0), papi_s (m past
        the threshold, 330), gp_side ('L' | 'R', default opposite the PAPI), tdz, cl (centreline lights, default True;
        False on either end drops them for the runway), thr_lights, designation, marking, blast."""
        return self.cfg['ends'].get(ident, {})

    # ------------------------------------------------------------ runways
    def build_runways(self, stopways=None):
        cfg = self.cfg
        prio = cfg.get('priority', [r.id for r in self.rf])
        order = sorted(self.rf, key=lambda r: prio.index(r.id))
        keep0 = cfg.get('leading_zero', False)
        dominant = []
        stopways = stopways or {}
        all_rw = []
        for rf in order:
            poly = rf.poly()
            self.rw_polys[rf.id] = poly
            clip = unary_union(dominant) if dominant else None
            A, B = rf.r['ends']
            cA, cB = self.end_cfg(A['ident']), self.end_cfg(B['ident'])
            dA, dB = cA.get('disp', 0.0), cB.get('disp', 0.0)
            surf = poly.difference(clip) if clip is not None else poly

            def ef(x, z, rf=rf, dA=dA, dB=dB):
                s, t = rf.st(x, z)
                return (t, s, s - dA, rf.L - s - dB)
            add_draped(self.surf[cfg.get('runway_layer', {}).get(rf.id, 'runway')], surf, cell=cfg.get('cell', 30.0), e=ef)
            # --- markings (clip region for secondary runways: dominant runway rectangles + 1 m)
            mclip = clip.buffer(1.0) if clip is not None else None
            self._runway_markings(rf, cA, cB, dA, dB, keep0, mclip)
            if cA.get('lit', True) and cB.get('lit', True):
                self._runway_lights(rf, A, B, cA, cB, dA, dB, clip)
            dominant.append(poly)
            all_rw.append(poly)
            # blast pads / stopways
            for which, end, c in ((0, A, cA), (1, B, cB)):
                ln = stopways.get(end['ident'], c.get('blast', 0.0))
                if ln > 1:
                    ef_ = EndFrame(rf, which)
                    bp = ef_.rect(-ln, 0.0, -rf.w / 2, rf.w / 2)
                    self.blast_polys.append(bp)
                    self._blast_markings(ef_, rf.w, ln)
        self.rw_union = unary_union(all_rw)
        self.blast_union = unary_union(self.blast_polys) if self.blast_polys else Polygon()
        if self.cfg.get('land') is not None:
            self.blast_union = self.blast_union.intersection(self.cfg['land'])
        bl = self.blast_union.difference(self.rw_union)
        add_draped(self.surf['blast'], bl, cell=30)

    blast_polys = []

    def _runway_markings(self, rf, cA, cB, dA, dB, keep0, mclip):
        w, hw = rf.w, rf.w / 2
        prec = self.cfg.get('marking', 'P')
        polys_white = []
        # side stripes (continuous, 0.9 m, full length)
        if w >= 30:
            sw = 0.9
            polys_white.append(rf.rect(0.2, rf.L - 0.2, hw - sw - 0.15, hw - 0.15))
            polys_white.append(rf.rect(0.2, rf.L - 0.2, -hw + 0.15, -hw + sw + 0.15))
        ends = rf.r['ends']
        cl_bounds = []
        for which, (end, c, disp) in enumerate(((ends[0], cA, dA), (ends[1], cB, dB))):
            ef = EndFrame(rf, which)
            p = c.get('marking', prec)
            n_str = 16 if w >= 58 else 12 if w >= 44 else 8 if w >= 29 else 6 if w >= 22 else 4
            thr0 = 6.1
            if disp > 1:
                # threshold bar + arrowheads + centreline arrows in the displaced area
                polys_white.append(ef.rect(disp - 3.05, disp, -hw + 1.2, hw - 1.2))
                n_head = 4 if w < 50 else 6
                span = w - 12
                for k in range(n_head):
                    t = -span / 2 + span * (k + 0.5) / n_head
                    polys_white.append(self._arrowhead(ef, disp - 4.5, t, 13.7, 3.4))
                s = disp - 4.5 - 13.7 - 24.0
                while s > 20:
                    polys_white.append(self._arrow(ef, s, 0.0, 36.6))
                    s -= 61.0
                thr0 = disp + 6.1
            # threshold stripes (all runways with instrument markings; visual runways get them too at big fields)
            if p in ('P', 'NP') or w >= 23:
                half = n_str // 2
                for k in range(half):
                    t0 = 1.75 + 3.5 * k
                    for sg in (1, -1):
                        polys_white.append(ef.rect(thr0, thr0 + 45.7, sg * t0, sg * (t0 + 1.75)))
                s_des = thr0 + 45.7 + 6.1
            else:
                s_des = thr0 + 6.1
            # designation: letter nearest the threshold, number beyond it
            ident = nz_ident(end['ident'], keep0)
            num = ''.join(ch for ch in ident if ch.isdigit())
            let = ''.join(ch for ch in ident if ch.isalpha())
            sc = 1.0 if w >= 29 else 0.6
            gh = GH * sc
            s = s_des
            if let:
                tp, tw = text_polygon(let, h=gh)
                if c.get('designation', True):
                    polys_white.append(ef.to_poly(tp, s, -tw / 2))
                s += gh + 4.6 * sc
            tp, tw = text_polygon(num, h=gh, gap=3.0 * sc)
            if c.get('designation', True):       # (a departure-only runway's far end has no designator: LTFM 09)
                polys_white.append(ef.to_poly(tp, s, -tw / 2))
            s += gh
            cl_bounds.append(s + 12.2)
            # aiming point + touchdown zone
            if w >= 29 and p in ('P', 'NP') and rf.L > 1200:
                ai, aw = (10.97, 9.1) if w >= 44 else (6.0, 6.1)
                s_aim = disp + 310.9
                if s_aim + 45.7 < rf.L / 2:
                    for sg in (1, -1):
                        polys_white.append(ef.rect(s_aim, s_aim + 45.7, sg * ai, sg * (ai + aw)))
                if p == 'P':
                    for dist_ft, nb in ((500, 3), (1500, 2), (2000, 2), (2500, 1), (3000, 1)):
                        s0 = disp + dist_ft * FT
                        if s0 + 22.9 > rf.L / 2 - 30:
                            break
                        for b in range(nb):
                            t0 = ai + b * (1.83 + 1.52)
                            for sg in (1, -1):
                                polys_white.append(ef.rect(s0, s0 + 22.9, sg * t0, sg * (t0 + 1.83)))
            # arresting gear (military): yellow discs across the runway at the cable
            for cab in c.get('cables', []):
                s0 = cab
                for k in range(-int(hw // 9.1), int(hw // 9.1) + 1):
                    t = k * 9.1
                    if abs(t) > hw - 3:
                        continue
                    self.mark_rw(Point(*ef.P(s0, t)).buffer(1.52, 16), YELLOW, rf, dA, dB)
                self.cable_lines.append((tuple(ef.P(s0, -hw - 4)), tuple(ef.P(s0, hw + 4))))
        # centreline stripes between the two designations (120 ft stripes, 80 ft gaps), centred pattern
        s0 = cl_bounds[0]
        s1 = rf.L - cl_bounds[1]
        cw = 0.9 if prec == 'P' else 0.45
        if s1 - s0 > 60:
            period = 36.6 + 24.4
            n = int((s1 - s0 + 24.4) // period)
            off = s0 + ((s1 - s0) - (n * period - 24.4)) / 2
            for k in range(n):
                a = off + k * period
                polys_white.append(rf.rect(a, a + 36.6, -cw / 2, cw / 2))
        g = unary_union(polys_white)
        if mclip is not None:
            g = g.difference(mclip)
        self.mark_rw(g, WHITE, rf, dA, dB)

    cable_lines = []

    def _arrow(self, ef, s, t, length):
        shaft = ef.rect(s, s + length - 6.0, t - 0.45, t + 0.45)
        head = Polygon([tuple(ef.P(s + length, t)), tuple(ef.P(s + length - 7.5, t - 2.1)), tuple(ef.P(s + length - 7.5, t + 2.1))])
        return unary_union([shaft, head])

    def _arrowhead(self, ef, s_tip, t, length, width):
        # chevron-style arrowhead (V shape with 0.9 m stroke) pointing +s
        a = LineString([tuple(ef.P(s_tip - length, t - width)), tuple(ef.P(s_tip, t)), tuple(ef.P(s_tip - length, t + width))])
        return a.buffer(0.45, cap_style='flat', join_style='mitre')

    def _blast_markings(self, ef, w, ln):
        hw = w / 2
        polys = [ef.rect(-0.9, 0.0, -hw + 0.3, hw - 0.3)]      # demarcation bar
        sp = 30.5 if ln > 120 else 15.2
        s = -sp / 2
        while s > -ln + 4:
            # chevron pointing towards the runway (apex on the centreline)
            for sg in (1, -1):
                ls = LineString([tuple(ef.P(s, 0.0)), tuple(ef.P(s - hw * 0.9, sg * hw * 0.9))])
                polys.append(ls.buffer(0.45, cap_style='flat'))
            s -= sp
        g = unary_union(polys).intersection(ef.rect(-ln, 0, -hw, hw))
        if self.cfg.get('land') is not None:
            g = g.intersection(self.cfg['land'].buffer(-2))
        self.mark(g, YELLOW)

    def _runway_lights(self, rf, A, B, cA, cB, dA, dB, clip):
        hw = rf.w / 2
        L = rf.L
        hA = A['headingTrue']      # direction of flight landing/departing from end A (toward B)
        hB = B['headingTrue']
        inside_clip = (lambda x, z: clip is not None and clip.contains(Point(x, z)))
        # edge lights every 60 m (last 610 m yellow toward the approaching aircraft)
        n = max(2, int(round(L / 60.0)))
        for k in range(n + 1):
            s = L * k / n
            for sg in (1, -1):
                x, z = rf.P(s, sg * (hw + 1.0))
                if inside_clip(x, z):
                    continue
                # seen by aircraft moving A->B (light faces toward A, i.e. heading hB)
                self.light(x, z, 0.35, L_EDGE_Y if (L - s) < 610 and s > dA else L_EDGE_WD, hB)
                self.light(x, z, 0.35, L_EDGE_Y if s < 610 and (L - s) > dB else L_EDGE_WD, hA)
                self.fixtures.append((x, z, 0))
        # centreline lights every 15 m (offset 0.6 m), colour coded by distance remaining; precision runways >= 44 m
        # wide unless an end says `cl: False` (runway-level: the AIP lists RCL per runway, both ends agree)
        prec = self.cfg.get('marking', 'P') == 'P'
        if prec and rf.w >= 44 and cA.get('cl', True) and cB.get('cl', True):
            n = int(L // 15.24)
            for k in range(1, n):
                s = k * 15.24 + (L - n * 15.24) / 2
                x, z = rf.P(s, 0.6)
                if inside_clip(x, z):
                    continue
                for rem, hdg in ((L - s, hB), (s, hA)):
                    # remaining distance ahead for an aircraft moving toward the light's far end
                    if rem < 305:
                        typ = L_CL_R
                    elif rem < 914:
                        typ = L_CL_R if (k % 2) else L_CL_W
                    else:
                        typ = L_CL_W
                    self.light(x, z, 0.05, typ, hdg)
        # thresholds / ends / TDZ / PAPI / ALS per end
        for which, (end, oth, c, disp) in enumerate(((A, B, cA, dA), (B, A, cB, dB))):
            ef = EndFrame(rf, which)
            h_land = end['headingTrue']            # landing direction on this end
            h_back = oth['headingTrue']
            # runway end lights (red, facing along the runway toward approaching roll-out) at physical end
            nl = int(rf.w // 3.0)
            for k in range(nl + 1):
                t = -hw + 1.0 + (rf.w - 2.0) * k / nl
                x, z = ef.P(0.3, t)
                self.light(x, z, 0.1, L_END_R, h_back)
                if disp <= 1 and c.get('thr_lights', True):
                    self.light(x, z, 0.1, L_THR_G, (h_land + 180) % 360)
            if disp > 1:
                # green wing bars at the displaced threshold
                for sg in (1, -1):
                    for k in range(5):
                        x, z = ef.P(disp, sg * (hw + 2.0 + 3.0 * k))
                        self.light(x, z, 0.3, L_THR_G, (h_land + 180) % 360)
                # in-pavement green threshold lights across the displaced threshold too
                for k in range(nl + 1):
                    t = -hw + 1.0 + (rf.w - 2.0) * k / nl
                    x, z = ef.P(disp, t)
                    self.light(x, z, 0.05, L_THR_G, (h_land + 180) % 360)
            facing = (h_land + 180) % 360       # toward the approaching aircraft
            if c.get('tdz'):
                for k in range(1, 31):
                    s = disp + k * 30.48
                    if s > L / 2:
                        break
                    for sg in (1, -1):
                        for j in range(3):
                            x, z = ef.P(s, sg * (10.97 + 1.52 * j))
                            self.light(x, z, 0.05, L_TDZ, facing)
            if c.get('papi'):
                side = -1 if c['papi'] == 'L' else 1
                s = disp + c.get('papi_s', 330.0)
                # unit angles around the approach angle (3.0 -> 3.5 / 3.17 / 2.83 / 2.5): the end's `papi_angle`, else
                # its runways.json `glideslope` (same rule as JS endGlideslope / Rust: finite and 2.5-4.5), else 3.0
                pa = float(c['papi_angle']) if 'papi_angle' in c else end_glideslope(end)
                for j, ang in enumerate((pa + 0.5, pa + 0.17, pa - 0.17, pa - 0.5)):
                    x, z = ef.P(s, side * (hw + 15.0 + 9.0 * j))
                    self.light(x, z, 0.9, L_PAPI, facing, ang)
                    self.papi_units.append((x, z, facing))
            if c.get('vasis'):
                # VASIS: wing bars of three units on both sides; each bar is white above its own angle, red below it
                # (between the two angles: red over white, on the slope)
                pa = end_glideslope(end)
                for s, ang in ((disp + 150.0, pa - 0.25), (disp + 360.0, pa + 0.25)):
                    for sg in (1, -1):
                        for j in range(3):
                            x, z = ef.P(s, sg * (hw + 15.0 + 4.5 * j))
                            self.light(x, z, 0.9, L_PAPI, facing, ang)
                            self.papi_units.append((x, z, facing))
            als = c.get('als')
            if als:
                self._als(ef, rf, disp, als, facing, end.get('elevation'), length=c.get('als_len'),
                          side_rows=c.get('als_side_rows', True), flash=c.get('als_flash', True))
            if c.get('ils', bool(als)):
                # ILS: localizer array beyond the far (stop) end on the centreline, glideslope mast beside the TDZ
                # (`ils`: default = the end has an ALS; False keeps the ALS without LOC / GP masts)
                far = EndFrame(rf, 1 - which)
                lx, lz = far.P(-(self.cfg.get('loc_dist', 300.0)), 0.0)
                self.structures.append({'kind': 'localizer', 'x': round(lx - self.origin[0], 2), 'z': round(lz - self.origin[1], 2),
                                        'h': round(h_land % 360, 2), 'w': 42.0 if rf.w > 50 else 30.0})
                if c.get('gp_side'):                                    # 'L' / 'R' (AIP GP antenna side)
                    side = -1 if c['gp_side'] == 'L' else 1
                else:
                    side = 1 if c.get('papi', 'L') == 'L' else -1      # default: glideslope opposite the PAPI
                gx, gz = ef.P(disp + 300.0, side * (hw + 120.0))
                self.structures.append({'kind': 'glideslope', 'x': round(gx - self.origin[0], 2), 'z': round(gz - self.origin[1], 2),
                                        'h': round(h_land % 360, 2)})
                self.light(gx, gz, 16.2, L_OBS)

    fixtures = []
    papi_units = []

    def _als(self, ef, rf, disp, kind, facing, end_elev=None, length=None, side_rows=True, flash=True):
        """Approach lighting system measured from the landing threshold (s = disp) outward (s decreasing).
        end_elev: the runway end's own elevation where runways.json has one (sloped runways), else the airport's.
        length (m, the end's `als_len`): stations and flashers farther out are left out (both layouts reach 2400 ft =
        731.5 m; a longer value changes nothing). side_rows (`als_side_rows`): False drops the ALSF-2 red side rows
        (barrette CAT I layouts). flash: False drops the sequenced flashers.
        CALVERT (ICAO Annex 14 distance coded centre line): 30 m stations to 900 m with one, two, three lights in the
        inner, middle and outer 300 m, crossbars at 150 / 300 / 450 / 600 / 750 m whose ends lie on two lines that meet
        the centre line 300 m inside the threshold (30 m wide at 300 m). SIMPLE: 60 m stations to 420 m, one 30 m
        crossbar at 300 m."""
        y = (self.elev if end_elev is None else end_elev) + 0.6
        st = []
        if kind in ('CALVERT', 'SIMPLE'):
            return self._als_icao(ef, disp, kind, facing, y, length, flash)
        if kind == 'ALSF2':
            stations = [k * 100 for k in range(1, 25)]
            flashers = [d for d in stations if d >= 1000]
        else:   # MALSR / SSALR
            stations = [k * 200 for k in range(1, 8)]
            flashers = [1600, 1800, 2000, 2200, 2400]
        if length is not None:
            stations = [d for d in stations if d * FT <= length]
            flashers = [d for d in flashers if d * FT <= length]
        if not flash:
            flashers = []
        rows = kind == 'ALSF2' and side_rows
        for d_ft in stations:
            s = disp - d_ft * FT
            ypos = y + max(0.0, d_ft * FT * 0.004)
            lights = [(t, L_APP_W) for t in (-2.1, -1.05, 0.0, 1.05, 2.1)]
            width = 5.0
            if d_ft == 1000:
                for sg in (1, -1):
                    for j in range(8 if kind == 'ALSF2' else 5):
                        lights.append((sg * (4.6 + 1.52 * j), L_APP_W))
                width = 2 * (4.6 + 1.52 * 7) + 1 if kind == 'ALSF2' else 2 * (4.6 + 1.52 * 4) + 1
            if kind == 'ALSF2' and d_ft == 500:
                for sg in (1, -1):
                    for j in range(4):
                        lights.append((sg * (4.6 + 1.52 * j), L_APP_W))
                width = 2 * (4.6 + 1.52 * 3) + 1
            if rows and d_ft <= 900:
                for sg in (1, -1):
                    for j in range(3):
                        lights.append((sg * (10.97 + 1.52 * j), L_APP_R))
            for t, typ in lights:
                x, z = ef.P(s, t)
                self.light(x, z, ypos, typ, facing, 0.0, M_MAX)
            x, z = ef.P(s, 0.0)
            on_pavement = s > 0
            st.append({'x': round(x - self.origin[0], 2), 'z': round(z - self.origin[1], 2), 'y': round(ypos, 2),
                       'w': round(width, 1), 'h': round(facing, 2), 'pave': on_pavement,
                       'side': 1 if (rows and d_ft <= 900) else 0})
        n = len(flashers)
        for i, d_ft in enumerate(sorted(flashers, reverse=True)):
            s = disp - d_ft * FT
            x, z = ef.P(s, 0.0)
            ypos = y + d_ft * FT * 0.004 + 0.5
            self.light(x, z, ypos, L_SFL, facing, i / max(1, n), M_MAX)
            if d_ft * FT > disp + 50 and not any(abs(d_ft - s2) < 1 for s2 in stations):
                st.append({'x': round(x - self.origin[0], 2), 'z': round(z - self.origin[1], 2), 'y': round(ypos, 2), 'w': 1.0,
                           'h': round(facing, 2), 'pave': False, 'side': 0})
        # catwalk from the runway end to the farthest station
        far = max(stations + flashers, default=0) * FT
        a = ef.P(-2.0, 0.0)
        b = ef.P(disp - far, 0.0)
        self.als.append({'stations': st, 'walk': [round(a[0] - self.origin[0], 2), round(a[1] - self.origin[1], 2),
                                                  round(b[0] - self.origin[0], 2), round(b[1] - self.origin[1], 2)],
                         'y': round(y - 0.9, 2)})

    def _als_icao(self, ef, disp, kind, facing, y, length, flash):
        step, reach = (30.0, length or 900.0) if kind == 'CALVERT' else (60.0, length or 420.0)
        st = []
        for k in range(1, int(reach / step + 0.01) + 1):
            d = k * step
            if kind == 'CALVERT':
                n = 1 if d <= 300 else 2 if d <= 600 else 3
                bar = 30.0 * (d + 300.0) / 600.0 if d % 150 == 0 and d < 900 else 0.0
            else:
                n, bar = 1, 30.0 if d == 300 else 0.0
            ts = [1.5 * (j - (n - 1) / 2) for j in range(n)]
            if bar:
                m = int(bar / 2 // 2.7)
                ts += [sg * (bar / 2 - 2.7 * j) for sg in (1, -1) for j in range(m) if bar / 2 - 2.7 * j > 1.5 * n / 2 + 1]
            ypos = y + d * 0.004
            for t in ts:
                x, z = ef.P(disp - d, t)
                self.light(x, z, ypos, L_APP_W, facing, 0.0, M_MAX)
            x, z = ef.P(disp - d, 0.0)
            st.append({'x': round(x - self.origin[0], 2), 'z': round(z - self.origin[1], 2), 'y': round(ypos, 2),
                       'w': round(bar or 1.5 * n, 1), 'h': round(facing, 2), 'pave': disp - d > 0, 'side': 0})
        if not st:
            return
        if flash and kind == 'CALVERT':
            far = [k * step for k in range(int(reach / step + 0.01), 0, -1) if k * step >= 300]
            for i, d in enumerate(far):
                x, z = ef.P(disp - d, 0.0)
                self.light(x, z, y + d * 0.004 + 0.4, L_SFL, facing, i / len(far), M_MAX)
        a, b = ef.P(-2.0, 0.0), ef.P(disp - len(st) * step, 0.0)
        self.als.append({'stations': st, 'walk': [round(a[0] - self.origin[0], 2), round(a[1] - self.origin[1], 2),
                                                  round(b[0] - self.origin[0], 2), round(b[1] - self.origin[1], 2)],
                         'y': round(y - 0.9, 2)})

    # ------------------------------------------------------------ taxiways, aprons, shoulders
    def build_ground(self, taxi_lines, aprons, extra_taxi_area=None, fillet=10.0):
        """taxi_lines: list of (LineString, width, ref); aprons: list of Polygon."""
        rw = self.rw_union
        bl = self.blast_union
        parts = [ln.buffer(w / 2, cap_style='round', join_style='round', quad_segs=6) for ln, w, _ in taxi_lines]
        if extra_taxi_area is not None:
            parts.append(extra_taxi_area)
        taxi_raw = unary_union(parts)
        taxi_area = taxi_raw.buffer(fillet, quad_segs=6).buffer(-fillet, quad_segs=6)
        apron = unary_union(aprons).buffer(0) if aprons else Polygon()
        if self.cfg.get('gap_fill', 22.0) and not apron.is_empty:
            # close narrow unpaved slivers between aprons and taxiways (real ramps are paved wall to wall)
            gf = self.cfg.get('gap_fill', 22.0)
            core = unary_union([apron, taxi_area])
            closed = core.buffer(gf, quad_segs=4).buffer(-gf, quad_segs=4)
            fill = closed.difference(core).difference(rw.buffer(40)).difference(bl.buffer(20))
            fill = unary_union([p for p in polys_of(fill) if p.area > 30 and p.intersects(apron.buffer(1))])
            apron = unary_union([apron, fill]).buffer(0)
        apron_s = apron.difference(rw).difference(bl)
        taxi_s = taxi_area.difference(rw).difference(apron).difference(bl)
        paved = unary_union([rw, bl, taxi_area, apron])
        rw_sh = unary_union([rw, bl]).buffer(7.5, cap_style='flat', join_style='mitre')
        tw_sh = taxi_area.buffer(7.0, quad_segs=4)
        shoulder = unary_union([rw_sh, tw_sh]).difference(paved)
        if self.cfg.get('city') is not None:                       # (houses of the city beside an old taxiway stand on the grass)
            shoulder = shoulder.difference(self.cfg['city'].buffer(1.5))
        self.paved = paved
        self.taxi_area = taxi_area
        self.apron = apron
        rot = self.cfg.get('grid_rot', 0.0)
        add_draped(self.surf['apron'], apron_s, cell=40)
        add_draped(self.surf['taxiway'], taxi_s, cell=40)
        add_draped(self.surf['shoulder'], shoulder.buffer(0), cell=40)
        # --- taxiway markings
        rwbuf = rw.buffer(1.5)
        no_edge = unary_union([apron.buffer(2.0), rw.buffer(3.0), bl.buffer(3.0)])
        edge = unary_union([
            taxi_area.buffer(-0.12).difference(taxi_area.buffer(-0.27)),
            taxi_area.buffer(-0.42).difference(taxi_area.buffer(-0.57)),
        ]).difference(no_edge)
        self.mark(edge, YELLOW)
        cl_polys = []
        self.twy_cl = []
        # lead-on / lead-off lines: the part of a taxiway line that ends on a runway (entry/exit) is painted onto the
        # runway up to 3 m short of its centreline; lines that cross a runway are interrupted.
        le = self.cfg.get('lead_end', 0.0)      # m from a runway's end that stay without them (the threshold bar is there)
        rw_core = unary_union([rf.poly(-le, -le, -1.0) for rf in self.rf])
        for ln, w, ref in taxi_lines:
            inside = ln.intersection(rw_core)
            ends = [Point(ln.coords[0]), Point(ln.coords[-1])]
            for part in lines_of(inside):
                if part.length < 4:
                    continue
                if not any(part.distance(e) < 0.5 for e in ends):
                    continue           # crossing: no paint across the runway
                # stop 3 m before the runway centreline
                cut = part
                for rf in self.rf:
                    cl = LineString([tuple(rf.P(-50, 0)), tuple(rf.P(rf.L + 50, 0))])
                    if cut.distance(cl) < 3.5:
                        cut = cut.difference(cl.buffer(3.0, cap_style='flat'))
                if self.cfg.get('line_gaps') and self.white:      # interrupted 0.9 m before the threshold bars, numbers, edge line
                    cut = cut.difference(unary_union([p for p in self.white if p.distance(cut) < 1]).buffer(0.9))
                for piece in lines_of(cut):
                    if piece.length > 3:
                        cl_polys.append(piece.buffer(0.15, cap_style='flat', join_style='round'))
        for ln, w, ref in taxi_lines:
            g = ln.difference(rw.buffer(0.5))
            for part in lines_of(g):
                if part.length < 3:
                    continue
                self.twy_cl.append((part, w, ref))
                cl_polys.append(part.buffer(0.15, cap_style='flat', join_style='round'))
        self.mark(unary_union(cl_polys), YELLOW)
        # taxiway centreline lights (green, 30 m) and edge lights (blue, ~50 m on the taxiway edge)
        for part, w, ref in self.twy_cl if self.cfg.get('taxi_cl_lights', True) else ():
            if part.intersects(apron) and part.difference(apron.buffer(-5)).length < 5:
                continue      # taxilanes inside aprons: no centreline lights
            L = part.length
            n = int(L // 30)
            for k in range(n + 1):
                p = part.interpolate(min(L, 15 + k * 30))
                if rw.buffer(3).contains(p) or apron.buffer(-3).contains(p):
                    continue
                self.light(p.x, p.y, 0.05, L_TWY_G)
        for ring in lines_of(taxi_area.buffer(1.2).boundary) if self.cfg.get('taxi_lights', True) else ():
            seg = ring.difference(unary_union([apron.buffer(6), rw.buffer(10), bl.buffer(10)]))
            for part in lines_of(seg):
                L = part.length
                n = max(1, int(L // 55))
                for k in range(n + 1):
                    p = part.interpolate(L * k / n)
                    self.light(p.x, p.y, 0.35, L_TWY_B)
                    self.fixtures.append((p.x, p.y, 1))

    # ------------------------------------------------------------ holding positions
    def build_holds(self, hold_ways, hold_nodes):
        rw = self.rw_union
        items = []
        for ln, tags in hold_ways:
            items.append((ln, tags))
        for (x, z), tags in hold_nodes:
            # perpendicular line across the taxiway through the node
            best, bd = None, 1e9
            for part, w, ref in self.twy_cl:
                d = part.distance(Point(x, z))
                if d < bd:
                    bd, best = d, (part, w)
            if best is None or bd > 8:
                continue
            part, w = best
            s = part.project(Point(x, z))
            p0 = part.interpolate(max(0, s - 2))
            p1 = part.interpolate(min(part.length, s + 2))
            dx, dz = p1.x - p0.x, p1.y - p0.y
            ln_ = math.hypot(dx, dz) or 1
            nx, nz = -dz / ln_, dx / ln_
            hw = w / 2 + 1.0
            items.append((LineString([(x - nx * hw, z - nz * hw), (x + nx * hw, z + nz * hw)]), tags))
        seen = []
        for ln, tags in items:
            mid = ln.interpolate(0.5, normalized=True)
            if any(mid.distance(m) < 6 for m in seen):
                continue
            seen.append(mid)
            # nearest runway centreline
            best, bd = None, 1e9
            for rf in self.rf:
                cl = LineString([tuple(rf.P(0, 0)), tuple(rf.P(rf.L, 0))])
                d = cl.distance(mid)
                if d < bd:
                    bd, best = d, (rf, cl)
            if best is None or bd > 400:
                continue
            rf, cl = best
            q = nearest_points(cl, mid)[0]
            to_rw = np.array([q.x - mid.x, q.y - mid.y])
            to_rw /= (np.linalg.norm(to_rw) + 1e-9)
            typ = tags.get('holding_position:type', 'runway' if bd < 130 else 'ILS')
            self._hold_marking(ln, to_rw, typ)
            if typ == 'runway':
                self._hold_extras(ln, to_rw, rf, mid)

    def _hold_marking(self, ln, to_rw, typ):
        # extend the line slightly beyond the taxiway edges, clip to paved area
        coords = np.asarray(ln.coords)
        a, b = coords[0], coords[-1]
        d = b - a
        L = np.linalg.norm(d)
        if L < 1:
            return
        u = d / L
        a2, b2 = a - u * 1.5, b + u * 1.5
        base = LineString([tuple(a2), tuple(b2)])
        # make sure 'to_rw' is perpendicular component
        n = np.array([-u[1], u[0]])
        if n @ to_rw < 0:
            n = -n
        polys = []
        if typ == 'ILS':
            for off in (0.0, 1.5):
                polys.append(affinity.translate(base, *(n * (off + 0.15))).buffer(0.15, cap_style='flat'))
            Lb = base.length
            k = 0.0
            while k <= Lb:
                p = np.array(base.interpolate(k).coords[0])
                polys.append(LineString([tuple(p), tuple(p + n * 1.8)]).buffer(0.15, cap_style='flat'))
                k += 3.0
        else:
            # hold side (away from runway): two solid lines; runway side: two dashed lines. 0.3 m lines, 0.3 m gaps
            for j, off in enumerate((-1.95, -1.35, -0.75, -0.15)):
                seg = affinity.translate(base, *(n * off))
                if j < 2:
                    polys.append(seg.buffer(0.15, cap_style='flat'))
                else:
                    Lb = seg.length
                    k = 0.0
                    while k < Lb:
                        polys.append(substring(seg, k, min(Lb, k + 0.9)).buffer(0.15, cap_style='flat'))
                        k += 1.8
        g = unary_union(polys).intersection(self.paved.buffer(0.3))
        self.mark(g, YELLOW)

    def _hold_extras(self, ln, to_rw, rf, mid):
        """Runway guard lights + painted holding position sign + mandatory sign."""
        coords = np.asarray(ln.coords)
        a, b = coords[0], coords[-1]
        u = (b - a) / (np.linalg.norm(b - a) + 1e-9)
        n = np.array([-u[1], u[0]])
        if n @ to_rw < 0:
            n = -n
        away = -n                                   # direction toward the holding aircraft
        hdg_face = (math.degrees(math.atan2(away[0], -away[1]))) % 360      # heading pointing toward holding aircraft
        L = np.linalg.norm(b - a)
        for end, sgn in ((a, -1), (b, 1)):
            p = end + u * sgn * 3.0 + away * 3.0
            self.light(p[0], p[1], 0.6, L_RGL, hdg_face, 0.0 if sgn < 0 else 0.5)
            self.fixtures.append((p[0], p[1], 2))
        # runway designations as seen from the holding aircraft: left = runway direction to the left
        A, B = rf.r['ends']
        dirA = np.array(hdg_vec(A['headingTrue'])[0])   # direction of flight when using end A (toward B)
        # aircraft faces -away (toward runway); its left vector:
        fwd = -away
        left = np.array([fwd[1], -fwd[0]])
        # the designation on the left is the runway end whose landing direction points to the left side... use the
        # direction of travel: arriving from the right toward the left means heading "left"; FAA shows the runway
        # number for the direction to the left on the left.
        keep0 = self.cfg.get('leading_zero', False)
        if dirA @ left > 0:
            txt = f"{nz_ident(B['ident'], keep0)}-{nz_ident(A['ident'], keep0)}"
        else:
            txt = f"{nz_ident(A['ident'], keep0)}-{nz_ident(B['ident'], keep0)}"
        # correct convention: left number = runway end located to the left (you'd take off to the right from it)
        c = np.array(mid.coords[0])
        # painted surface sign on the hold side, left of the centreline
        sign_c = c + away * 8.0 + left * 4.5 * 0 - left * 0.0
        self._painted_sign(sign_c, fwd, txt)
        # mandatory sign (red, white text) beside the taxiway on the left, ~ at the hold line
        p = c - u * 0 + left * (L / 2 + 6.0) + away * 1.0
        if L < 5:
            p = c + left * 18.0 + away * 1.0
        hdg = (math.degrees(math.atan2(away[0], -away[1]))) % 360
        self.signs.append({'x': round(p[0] - self.origin[0], 2), 'z': round(p[1] - self.origin[1], 2), 'h': round(hdg, 1),
                           't': txt, 's': 'mand'})
        # taxiway location sign (yellow on black) outboard of the mandatory sign
        ref = ''
        bd = 1e9
        for part, w, r in getattr(self, 'twy_cl', []):
            dd = part.distance(mid)
            if dd < bd and r:
                bd, ref = dd, r
        if ref and bd < 20:
            q = p + left * 3.2
            self.signs.append({'x': round(q[0] - self.origin[0], 2), 'z': round(q[1] - self.origin[1], 2), 'h': round(hdg, 1),
                               't': ref, 's': 'loc'})

    def _painted_sign(self, c, fwd, txt):
        """Red rectangle with white characters painted on the pavement, readable by the approaching aircraft."""
        gh = 3.6
        tp, tw = text_polygon(txt, h=gh * 0.72, gap=0.3)
        W, H = tw + 1.6, gh
        right = np.array([-fwd[1], fwd[0]])
        def P(x, y):  # x lateral (right), y along fwd
            q = c + right * x + fwd * y
            return (q[0], q[1])
        rect = Polygon([P(-W / 2, -H / 2), P(W / 2, -H / 2), P(W / 2, H / 2), P(-W / 2, H / 2)])
        # text in local coords then mapped
        from shapely.ops import transform
        def f(x, y, z=None):
            xx = np.asarray(x) - tw / 2
            yy = np.asarray(y) - gh * 0.36
            return c[0] + right[0] * xx + fwd[0] * yy, c[1] + right[1] * xx + fwd[1] * yy
        text = transform(f, tp)
        self.mark(rect.difference(text).intersection(self.paved), RED)
        self.mark(text.intersection(self.paved), WHITE)

    # ------------------------------------------------------------ stands, gates, jet bridges
    def build_stands(self, stand_lines, jet_lines, terminals, occupancy=0.72, wide_refs=(), jb_boost=True, idle=None):
        """idle: area (local m) whose stands stay empty (LTBA: the disused passenger terminals' aprons); decided after
        the random draw, so every other stand keeps its occupancy."""
        term = unary_union(terminals) if terminals else Polygon()
        jet_ends = []
        for ln, tags, wid in jet_lines:
            c = list(ln.coords)
            p0, p1 = Point(c[0]), Point(c[-1])
            # start = end nearest to the terminal
            if p1.distance(term) < p0.distance(term):
                c = c[::-1]
            jet_ends.append({'coords': c, 'ref': tags.get('ref', ''), 'id': wid})
        stops = []
        for ln, tags, wid in stand_lines:
            c = list(ln.coords)
            p0, p1 = Point(c[0]), Point(c[-1])
            d0, d1 = p0.distance(term), p1.distance(term)
            # nearest jet bridge end
            if d0 < d1 and not tags.get('oriented'):
                c = c[::-1]
            end = np.array(c[-1])
            lc = LineString(c)
            prev = np.array(lc.interpolate(max(0, lc.length - 8)).coords[0])
            dvec = end - prev
            if np.linalg.norm(dvec) < 1e-3:
                continue
            dvec /= np.linalg.norm(dvec)
            stops.append({'p': end, 'd': dvec, 'line': LineString(c), 'ref': tags.get('ref', ''), 'id': wid, 'dist_term': min(d0, d1)})
        # lead-in lines (yellow 0.15 m) + stop bars
        polys = []
        for s in stops:
            polys.append(s['line'].buffer(0.15, cap_style='flat'))
            n = np.array([-s['d'][1], s['d'][0]])
            a = s['p'] - n * 2.0
            b = s['p'] + n * 2.0
            polys.append(LineString([tuple(a), tuple(b)]).buffer(0.3, cap_style='flat'))
        self.mark(unary_union(polys).intersection(self.paved.buffer(1)), YELLOW)
        # classify stand size by neighbour spacing
        pts = np.array([s['p'] for s in stops]) if stops else np.zeros((0, 2))
        for i, s in enumerate(stops):
            if len(pts) > 1:
                d = np.linalg.norm(pts - s['p'], axis=1)
                d[i] = 1e9
                nn = d.min()
            else:
                nn = 99
            ref = s['ref']
            wide = nn > self.cfg.get('wide_min', 60) or any(ref.startswith(w) for w in wide_refs)
            s['cls'] = 'wide' if wide else 'narrow'
            if nn < 30 or s['dist_term'] > 120:
                s['cls'] = 'remote' if nn >= 30 else 'small'
        # jet bridges -> which stand they serve
        for jb in jet_ends:
            e = np.array(jb['coords'][-1])
            best, bd = None, 1e9
            for s in stops:
                d = np.linalg.norm(s['p'] - e)
                if d < bd:
                    bd, best = d, s
            jb['stand'] = best if bd < 45 else None
        # MARS gates: lead-in lines closer than 30 m form one cluster -> either one widebody on the centre line or
        # narrowbodies on the outer lines (never overlapping aircraft)
        n = len(stops)
        parent = list(range(n))
        def find(a):
            while parent[a] != a:
                parent[a] = parent[parent[a]]
                a = parent[a]
            return a
        for i in range(n):
            for j in range(i + 1, n):
                if np.linalg.norm(pts[i] - pts[j]) < 30:
                    parent[find(i)] = find(j)
        clusters = {}
        for i in range(n):
            clusters.setdefault(find(i), []).append(i)
        for members in clusters.values():
            r = self.rng.random()
            if len(members) == 1:
                i = members[0]
                has_jb = any(jb['stand'] is stops[i] for jb in jet_ends)
                stops[i]['occ'] = (stops[i]['cls'] != 'small') and self.rng.random() < (occupancy if has_jb and jb_boost else occupancy * 0.8)
                continue
            for i in members:
                stops[i]['occ'] = False
            if r > occupancy:
                continue
            P = np.array([stops[i]['p'] for i in members])
            c = P.mean(axis=0)
            if len(members) >= 3 and self.rng.random() < 0.45:
                i = members[int(np.argmin(np.linalg.norm(P - c, axis=1)))]
                stops[i]['occ'] = True
                stops[i]['cls'] = 'wide'
            else:
                D = np.linalg.norm(P[:, None] - P[None], axis=2)
                a, b = np.unravel_index(np.argmax(D), D.shape)
                for k in ((a, b) if D[a, b] >= 36 else (a,)):
                    stops[members[k]]['occ'] = True
                    stops[members[k]]['cls'] = 'narrow'
        if idle is not None and not idle.is_empty:
            for s in stops:
                if idle.contains(Point(*s['p'])):
                    s['occ'] = False
        for i, s in enumerate(stops):
            has_jb = any(jb['stand'] is s for jb in jet_ends)
            hdg = (math.degrees(math.atan2(s['d'][0], -s['d'][1]))) % 360
            self.stands.append({'x': round(s['p'][0] - self.origin[0], 2), 'z': round(s['p'][1] - self.origin[1], 2),
                                'h': round(hdg, 1), 'cls': s['cls'], 'occ': bool(s['occ']), 'ref': s['ref'], 'jb': has_jb})
        # apron floodlight masts behind the parked aircraft, between adjacent stands (on the apron, clear of taxilanes)
        cl = unary_union([p.buffer(14) for p, w, r in getattr(self, 'twy_cl', [])]) if getattr(self, 'twy_cl', None) else Polygon()
        placed = []
        for i, s in enumerate(stops):
            if len(pts) < 2:
                break
            d = np.linalg.norm(pts - s['p'], axis=1)
            d[i] = 1e9
            j = int(np.argmin(d))
            if not (30 < d[j] < 110):
                continue
            mid = (s['p'] + stops[j]['p']) / 2
            back = -(s['d'] + stops[j]['d'])
            nb = np.linalg.norm(back)
            if nb < 1e-3:
                continue
            m = mid + back / nb * 58.0
            pt = Point(*m)
            if not self.apron.buffer(-4).contains(pt) or cl.contains(pt) or any(np.linalg.norm(m - q) < 70 for q in placed):
                continue
            placed.append(m)
        # Resolve the one wing conflict after spacing the whole layout so
        # no other mast is removed or newly generated by the correction.
        rule = APRON_MASTS.get(self.icao)
        for m in placed:
            # A7 return and 34R taxi paths need space for the whole wing.
            # Only match the old generator's local coordinate and origin.
            if rule and list(self.origin) == rule['origin'] and [round(dx, 2) for dx in m - self.origin] == rule['from']:
                target = np.array(rule['to']) + self.origin
                foot = Point(*target)
                if self.apron.buffer(-4).contains(foot) and not cl.contains(foot) and all(q is m or np.linalg.norm(target - q) >= 70 for q in placed):
                    m = target
            self.props.append({'t': 'floodlight', 'x': round(m[0] - self.origin[0], 2), 'z': round(m[1] - self.origin[1], 2), 'h': 0})
            self.light(m[0], m[1], 25.0, L_FLOOD)
            self.light(m[0], m[1], 26.4, L_OBS)
            self.floods.append([round(m[0] - self.origin[0], 2), round(m[1] - self.origin[1], 2), 25.0])
        for jb in jet_ends:
            s = jb['stand']
            occ = bool(s is not None and s['occ'])
            wide = s is not None and s['cls'] == 'wide'
            c = jb['coords']
            sh = None
            if s is not None:
                sh = round((math.degrees(math.atan2(s['d'][0], -s['d'][1]))) % 360, 1)
            self.jetbridges.append({'c': [[round(x - self.origin[0], 2), round(z - self.origin[1], 2)] for x, z in c],
                                    'occ': occ, 'wide': wide, 'ref': jb['ref'], 'sh': sh,
                                    'sp': [round(s['p'][0] - self.origin[0], 2), round(s['p'][1] - self.origin[1], 2)] if s is not None else None})
        self._stops = stops

    # ------------------------------------------------------------ buildings
    def add_building(self, poly, h, kind, name=None, minh=0.0, osm_id=None, roof='flat', extra=None):
        for p in polys_of(poly):
            if p.area < (4 if kind in ('blast_wall',) else 20):
                continue
            p = p.simplify(0.3)
            c = p.representative_point()
            b = {'id': osm_id or f'b{len(self.buildings)}', 'kind': kind, 'h': round(float(h), 2), 'minh': round(float(minh), 2),
                 'roof': roof, 'name': name or TR.get(kind, 'bina'),
                 'anchor': [round(c.x - self.origin[0], 2), round(c.y - self.origin[1], 2)],
                 'poly': [[round(x - self.origin[0], 2), round(z - self.origin[1], 2)] for x, z in list(p.exterior.coords)[:-1]],
                 'holes': [[[round(x - self.origin[0], 2), round(z - self.origin[1], 2)] for x, z in list(r.coords)[:-1]] for r in p.interiors]}
            # oriented bounding box: [cx, cz, L (long side), W, heading of the long axis (deg)]
            # Axis-aligned rectangles are already minimal. GEOS can emit
            # divide-by-zero warnings for a vertical edge in oriented_envelope.
            mrr = p if len(p.exterior.coords) == 5 and p.equals(p.envelope) else p.minimum_rotated_rectangle
            cc = list(mrr.exterior.coords)[:4]
            e0 = np.subtract(cc[1], cc[0]); e1 = np.subtract(cc[2], cc[1])
            if np.linalg.norm(e1) > np.linalg.norm(e0):
                e0, e1 = e1, e0
            hd = math.degrees(math.atan2(e0[0], -e0[1])) % 180
            mc = mrr.centroid
            b['obb'] = [round(mc.x - self.origin[0], 2), round(mc.y - self.origin[1], 2), round(float(np.linalg.norm(e0)), 2),
                        round(float(np.linalg.norm(e1)), 2), round(hd, 2)]
            if roof == 'flat' and p.area > 150 and kind not in ('tower_cab',):
                ins = p.buffer(-0.35, join_style='mitre')
                if isinstance(ins, Polygon) and not ins.is_empty and len(ins.interiors) == len(p.interiors):
                    b['inset'] = [[round(x - self.origin[0], 2), round(z - self.origin[1], 2)] for x, z in list(ins.exterior.coords)[:-1]]
                    b['inset_holes'] = [[[round(x - self.origin[0], 2), round(z - self.origin[1], 2)] for x, z in list(r.coords)[:-1]] for r in ins.interiors]
            if kind in ('hangar', 'cargo') and getattr(self, 'paved', None) is not None:
                ring = list(p.exterior.coords)
                best, bl = -1, 0.0
                for k in range(len(ring) - 1):
                    a, c = np.array(ring[k]), np.array(ring[k + 1])
                    d = c - a
                    L = float(np.linalg.norm(d))
                    if L < 12:
                        continue
                    nrm = np.array([d[1], -d[0]]) / L        # right-hand normal (outward for CCW-in-xz rings)
                    mid = (a + c) / 2
                    ok = [self.paved.contains(Point(*(mid + sg * nrm * 20))) for sg in (1, -1)]
                    if any(ok) and L > bl:
                        best, bl = k, L
                b['door_edge'] = best
            if extra:
                b.update(extra)
            self.buildings.append(b)

    # ------------------------------------------------------------ export
    def export(self):
        os.makedirs(OUT, exist_ok=True)
        bw = BinWriter()
        stats = {}
        for k, m in self.surf.items():
            if not m.p:
                continue
            dedupe(m)
            bw.add_mesh('surf.' + k, m, self.origin)
            stats[k] = (len(m.p), len(m.i) // 3)
        dedupe(self.marks)
        # runway coords of the paint (t, s, dA, dB) quantised to int16: 1 cm, 12.5 cm, 20 cm, 20 cm steps
        e = np.asarray(self.marks.attrs.pop('e'), dtype=np.float64)
        bw.add_mesh('marks', self.marks, self.origin, {'c': np.uint8})
        E16_SCALE = np.array([0.01, 0.125, 0.2, 0.2])
        bw.add('marks.e16', np.clip(np.round(e / E16_SCALE), -32767, 32767), np.int16)
        self.marks.attrs['e'] = e.tolist()
        stats['marks'] = (len(self.marks.p), len(self.marks.i) // 3)
        if self.lights:
            L = np.array(self.lights, dtype=np.float64)
            L[:, 0] -= self.origin[0]
            L[:, 1] -= self.origin[1]
            bw.add('lights.pos', L[:, 0:3], np.float32)
            bw.add('lights.type', L[:, 3], np.uint8)
            hd = np.where(np.isnan(L[:, 4]), -1.0, L[:, 4])
            bw.add('lights.hdg', hd, np.float32)
            bw.add('lights.param', L[:, 5], np.float32)
            bw.add('lights.mode', L[:, 6], np.uint8)
        if self.fixtures:
            F = np.array(self.fixtures, dtype=np.float64)
            F[:, 0] -= self.origin[0]
            F[:, 1] -= self.origin[1]
            bw.add('fixtures', F, np.float32)
        man = bw.write(os.path.join(OUT, f'{self.icao.lower()}.bin'))
        meta = {
            'icao': self.icao, 'name': self.apt['name'], 'origin': list(self.origin), 'elevation': self.elev,
            'bin': f'{self.icao.lower()}.bin', 'arrays': man,
            'military': self.apt.get('military', False),
            'papi': [[round(x - self.origin[0], 2), round(z - self.origin[1], 2), round(h, 1)] for x, z, h in self.papi_units],
            'als': self.als, 'stands': self.stands, 'jetbridges': self.jetbridges, 'signs': self.signs, 'props': self.props,
            'buildings': self.buildings, 'structures': self.structures,
            'cables': [[[round(a[0] - self.origin[0], 2), round(a[1] - self.origin[1], 2)], [round(b[0] - self.origin[0], 2), round(b[1] - self.origin[1], 2)]] for a, b in self.cable_lines],
            'radius': self.cfg.get('radius', 3000),
            'floods': self.floods,
            'e16Scale': [0.01, 0.125, 0.2, 0.2],
        }
        meta.update(self.lines_extra)
        save_json(os.path.join(OUT, f'{self.icao.lower()}.json'), meta)
        print(self.icao, 'surfaces', stats, 'lights', len(self.lights), 'buildings', len(self.buildings), 'stands', len(self.stands),
              'jetbridges', len(self.jetbridges), 'signs', len(self.signs), 'bin', os.path.getsize(os.path.join(OUT, f'{self.icao.lower()}.bin')) // 1024, 'KB')


# ==================================================================== SFO / OAK (from OSM)
def classify_building(t, name):
    b = t.get('building', 'yes')
    a = t.get('aeroway')
    n = (name or '').lower()
    if a == 'terminal' or b == 'terminal':
        return 'pier' if 'boarding' in n or t.get('building:part') else 'terminal'
    if b == 'hangar' or a == 'hangar' or 'hangar' in n or 'superbay' in n:
        return 'hangar'
    if t.get('amenity') == 'parking' or 'garage' in n or t.get('parking'):
        return 'garage'
    if t.get('amenity') == 'fire_station' or 'fire' in n:
        return 'fire'
    if b in ('hotel',) or 'hotel' in n or 'hyatt' in n:
        return 'hotel'
    if b in ('train_station', 'transportation'):
        return 'station'
    if 'cargo' in n or b in ('warehouse',):
        return 'cargo'
    if b in ('industrial',):
        return 'industrial'
    if b in ('office', 'commercial', 'college', 'government'):
        return 'office'
    if b in ('service', 'shed', 'garage', 'roof', 'kiosk'):
        return 'service'
    return 'industrial'


def height_of(t, kind, area):
    try:
        h = float(str(t.get('height', '')).replace('m', '').strip())
        try:
            lv = float(t.get('building:levels'))
            if h < lv * 2.6:          # inconsistent tags (e.g. 6-level garage tagged 10 m): trust the levels
                h = lv * 3.1
        except (TypeError, ValueError):
            pass
        if kind == 'hangar':
            h = max(h, 28.0 if area > 3000 else 16.0)
        return h
    except ValueError:
        pass
    if kind == 'hangar':
        return 30.0 if area > 8000 else 26.0 if area > 2000 else 14.0
    lv = t.get('building:levels')
    try:
        lv = float(lv)
        return lv * (5.0 if kind in ('terminal', 'pier') else 3.2 if kind in ('garage',) else 3.8)
    except (TypeError, ValueError):
        pass
    return {'terminal': 20, 'pier': 18, 'hangar': 22 if area > 4000 else 14, 'garage': 18, 'fire': 9, 'hotel': 30,
            'station': 16, 'cargo': 12, 'industrial': 10, 'office': 12, 'service': 5}.get(kind, 8)


def osm_airport(icao, cfg):
    el = osm.load(icao.lower())
    ap = Airport(icao, cfg)
    # stopways from OSM: assign to nearest runway end
    stop = {}
    for ln, t, wid in osm.lines(el, lambda t: t.get('aeroway') == 'stopway'):
        mid = ln.interpolate(0.5, normalized=True)
        best, bd = None, 1e9
        for rf in ap.rf:
            for k, e in enumerate(rf.r['ends']):
                d = math.hypot(e['x'] - mid.x, e['z'] - mid.y)
                if d < bd:
                    bd, best = d, e['ident']
        if bd < 250:
            stop[best] = max(stop.get(best, 0), round(ln.length, 1))
    ap.build_runways(stop)
    rw = ap.rw_union
    # taxiways
    wdef = cfg.get('taxi_width', 23.0)
    taxi = []
    for ln, t, wid in osm.lines(el, lambda t: t.get('aeroway') in ('taxiway', 'taxilane')):
        if cfg.get('taxi_clip') is not None and not cfg['taxi_clip'].intersects(ln):
            continue
        w = cfg.get('taxilane_width', 16.0) if t.get('aeroway') == 'taxilane' else wdef
        if cfg.get('width_fn'):
            w = cfg['width_fn'](ln, t, w)
        taxi.append((ln, w, t.get('ref', '')))
    aprons = [g for g, t, i, ty in osm.polygons(el, lambda t: t.get('aeroway') == 'apron')]
    if cfg.get('apron_clip') is not None:
        aprons = [a.intersection(cfg['apron_clip']) for a in aprons]
    ap.build_ground(taxi, aprons)
    hw = [(ln, t) for ln, t, i in osm.lines(el, lambda t: t.get('aeroway') == 'holding_position')]
    hn = [(p, t) for p, t, i in osm.nodes(el, lambda t: t.get('aeroway') == 'holding_position')]
    ap.build_holds(hw, hn)
    # terminals (for stand orientation)
    terms = [g for g, t, i, ty in osm.polygons(el, lambda t: t.get('aeroway') == 'terminal' or t.get('building') == 'terminal')]
    stands = list(osm.lines(el, lambda t: t.get('aeroway') == 'parking_position'))
    jets = list(osm.lines(el, lambda t: t.get('aeroway') == 'jet_bridge'))
    if cfg.get('extra_jets'):          # İstanbul: bridges derived from the terminal's fixed links + stands
        jets += cfg['extra_jets'](el, terms, stands, jets)
    idle = None
    if cfg.get('idle_areas'):
        # aprons whose stands stay empty: idle_areas [(pred(tags, osm id), buffer m), ...] minus idle_keep (same form:
        # parts of those aprons that keep their parked aircraft)
        apr = [(g, t, i) for g, t, i, ty in osm.polygons(el, lambda t: t.get('aeroway') == 'apron')]
        idle = unary_union([g.buffer(buf) for pred, buf in cfg['idle_areas'] for g, t, i in apr if pred(t, i)])
        keep = [g.buffer(buf) for pred, buf in cfg.get('idle_keep', ()) for g, t, i in apr if pred(t, i)]
        if keep:
            idle = idle.difference(unary_union(keep))
    ap.build_stands(stands, jets, terms, wide_refs=cfg.get('wide_refs', ()), jb_boost=cfg.get('jb_boost', True), idle=idle)
    return ap, el


def airport_zone(ap, extra=()):
    z = unary_union([ap.paved.buffer(120)] + list(extra))
    return z


def collect_buildings(ap, el, zone, skip_ids=(), overrides=None):
    overrides = overrides or {}
    zp = zone
    n = 0
    for g, t, oid, typ in osm.polygons(el, lambda t: ('building' in t or t.get('aeroway') in ('terminal', 'hangar')) and
                                       t.get('building') not in ('residential', 'house', 'detached', 'semidetached_house', 'apartments', 'terrace', 'houseboat')):
        key = f'{typ[0]}{oid}'
        if oid in skip_ids:
            ap.exclude_ids.append(key)
            continue
        c = g.representative_point()
        if not zp.contains(c):
            continue
        if t.get('building:part') and t.get('aeroway') != 'terminal':
            continue
        name = t.get('name')
        kind = classify_building(t, name)
        h = height_of(t, kind, g.area)
        minh = 0.0
        try:
            minh = float(t.get('min_height', 0))
        except ValueError:
            pass
        if oid in overrides:
            o = overrides[oid]
            kind = o.get('kind', kind)
            h = o.get('h', h)
            minh = o.get('minh', minh)
            name = o.get('name', name)
        if int(t.get('layer', 0) or 0) >= 1 and minh == 0 and kind not in ('terminal', 'pier', 'garage', 'station', 'hotel', 'office'):
            pass
        base = TR.get(kind, 'bina')
        disp = name if kind == 'tower_cab' else (f'{base} ({name})' if name else base)
        ap.add_building(g, h, kind, name=disp, minh=minh, osm_id=key, roof=t.get('roof:shape', 'flat'))
        ap.exclude_ids.append(key)
        n += 1
    return n


def build_ksfo():
    cfg = {
        'priority': ['10L/28R', '10R/28L', '01R/19L', '01L/19R'],
        'marking': 'P',
        'ends': {
            '28R': {'disp': 96.0, 'als': 'ALSF2', 'papi': 'L', 'tdz': True},
            '28L': {'disp': 90.0, 'als': 'ALSF2', 'papi': 'L', 'tdz': True},
            '10L': {'papi': 'L', 'tdz': False},
            '10R': {'papi': 'L', 'tdz': False},
            '19L': {'als': 'MALSR', 'papi': 'L', 'tdz': True},
            '01R': {'disp': 171.0, 'papi': 'L'},
            '01L': {'disp': 205.0, 'papi': 'L'},
            '19R': {'papi': 'R'},
        },
        'taxi_width': 23.0, 'taxilane_width': 18.0,
        'wide_refs': ('A', 'G'),
        'radius': 3500,
    }
    ap, el = osm_airport('KSFO', cfg)
    # SFO special structures
    ap.structures.append({'kind': 'sfo_tower'})
    zone = airport_zone(ap)
    # include the terminal core (garages, AirTrain station, hotel) and the maintenance base
    core = Polygon([(-1900, -700), (-1250, -1100), (-300, -1450), (400, -1300), (300, 900), (-1200, 1500), (-2000, 900)])
    zone = unary_union([zone, core]).intersection(box(-2300, -2100, 2400, 1700))
    overrides = {
        554547693: {'kind': 'tower_cab', 'name': 'SFO kulesi'},
    }
    n = collect_buildings(ap, el, zone, overrides=overrides)
    for g, t, oid, typ in osm.polygons(el, lambda t: t.get('aeroway') == 'tower'):
        ap.add_building(g, float(t.get('height', 67.36)), 'tower_cab', name='SFO kulesi', minh=float(t.get('min_height', 60)), osm_id=f'w{oid}')
        ap.exclude_ids.append(f'w{oid}')
    for b in ap.buildings:
        if b['kind'] == 'tower_cab':
            pts = np.array(b['poly'])
            area = Polygon(pts).area
            cx, cz = Polygon(pts).centroid.coords[0]
            twr = next(st for st in ap.structures if st['kind'] == 'sfo_tower')
            twr.update({'x': round(cx, 2), 'z': round(cz, 2), 'r': round(math.sqrt(area / math.pi), 2),
                                     'cab0': b['minh'], 'top': b['h'], 'collide': [round(cx, 2), round(cz, 2), 7.0, b['minh']],
                                     'name': 'SFO kulesi'})
            ap.light(cx + ap.origin[0], cz + ap.origin[1], b['h'] + 6.5, L_OBS_FL)
            ap.light(cx + ap.origin[0] + 1.2, cz + ap.origin[1], b['h'] + 4.0, L_BEACON)
    # AirTrain guideway (elevated monorail)
    air = []
    for ln, t, wid in osm.lines(el, lambda t: t.get('railway') == 'monorail'):
        air.append([[round(x - ap.origin[0], 2), round(z - ap.origin[1], 2)] for x, z in ln.coords])
    ap.lines_extra['airtrain'] = air
    # windsocks near runway ends + the OSM one
    for p, t, i in osm.nodes(el, lambda t: t.get('aeroway') == 'windsock'):
        ap.props.append({'t': 'windsock', 'x': round(p[0] - ap.origin[0], 2), 'z': round(p[1] - ap.origin[1], 2), 'h': 0})
    add_windsocks(ap, ('28R', '28L', '19L', '01R'))
    ap.structures_zone = zone
    return ap


def add_windsocks(ap, idents):
    for rf in ap.rf:
        for which, e in enumerate(rf.r['ends']):
            if e['ident'] in idents:
                ef = EndFrame(rf, which)
                x, z = ef.P(300.0, -(rf.w / 2 + 75))
                ap.props.append({'t': 'windsock', 'x': round(x - ap.origin[0], 2), 'z': round(z - ap.origin[1], 2), 'h': 0})
                ap.light(x, z, 6.5, L_OBS)


def build_koak():
    cfg = {
        'priority': ['12/30', '10R/28L', '10L/28R', '15/33'],
        'marking': 'P',
        'ends': {
            '30': {'als': 'ALSF2', 'papi': 'L', 'tdz': True},
            '12': {'papi': 'L', 'als': 'MALSR', 'tdz': True},
            '28R': {'papi': 'L', 'marking': 'NP'}, '10L': {'papi': 'L', 'marking': 'NP'},
            '28L': {'papi': 'L', 'marking': 'NP', 'als': 'MALSR'}, '10R': {'papi': 'L', 'marking': 'NP'},
            '15': {'marking': 'V'}, '33': {'marking': 'V'},
        },
        'taxi_width': 23.0, 'taxilane_width': 15.0,
        'radius': 3000,
    }
    def wfn(ln, t, w):
        c = ln.centroid
        return 15.0 if c.y < -11600 and t.get('aeroway') == 'taxiway' else w   # north field (GA): narrower
    cfg['width_fn'] = wfn
    ap, el = osm_airport('KOAK', cfg)
    zone = airport_zone(ap)
    collect_buildings(ap, el, zone)
    for g, t, oid, typ in osm.polygons(el, lambda t: t.get('aeroway') == 'tower'):
        top = float(t.get('height', 72))
        c = g.centroid
        r = max(4.5, math.sqrt(g.area / math.pi))
        cx, cz = c.x - ap.origin[0], c.y - ap.origin[1]
        ap.structures.append({'kind': 'tower_generic', 'x': round(cx, 2), 'z': round(cz, 2), 'r': round(r, 2), 'cab0': round(top - 7.5, 2),
                              'top': top, 'collide': [round(cx, 2), round(cz, 2), 4.5, top], 'name': 'Oakland kulesi'})
        ap.exclude_ids.append(f'w{oid}')
        ap.light(c.x, c.y, top + 4.5, L_OBS_FL)
        ap.light(c.x + 1.0, c.y, top + 2.5, L_BEACON)
    add_windsocks(ap, ('30', '28L'))
    return ap


# ==================================================================== İstanbul (GEO_REGION=ist): LTFM, LTFJ, LTBA from OSM
def grid_rot(ap):
    """Apron / taxiway texture grid rotation (radians, like the runtime's San Francisco constants) =
    -(main runway heading mod 90 deg); src/world-sf/airports.js reads meta.gridRot."""
    h = ap.rf[0].r['ends'][0]['headingTrue']
    return round(math.radians(-(h % 90.0)), 5)


def osm_tower(ap, el, name, oid=None, default_h=60.0):
    """Control tower from an OSM man_made=tower / aeroway=tower polygon -> 'tower_generic' structure (+ lights)."""
    best = None
    for g, t, i, ty in osm.polygons(el, lambda t: t.get('man_made') == 'tower' or t.get('aeroway') == 'tower'):
        if oid is not None and i != oid:
            continue
        h = None
        try:
            h = float(str(t.get('height', '')).replace('m', '').strip())
        except ValueError:
            pass
        if best is None or (h or 0) > (best[1] or 0):
            best = (g, h, i)
    if best is None:
        return
    g, h, i = best
    top = h or default_h
    c = g.centroid
    r = max(4.5, min(9.0, math.sqrt(g.area / math.pi)))
    cx, cz = c.x - ap.origin[0], c.y - ap.origin[1]
    ap.structures.append({'kind': 'tower_generic', 'x': round(cx, 2), 'z': round(cz, 2), 'r': round(r, 2), 'cab0': round(top - 9.0, 2),
                          'top': top, 'collide': [round(cx, 2), round(cz, 2), r, top], 'name': name})
    ap.exclude_ids.append(f'w{i}')
    ap.light(c.x, c.y, top + 4.5, L_OBS_FL)
    ap.light(c.x + 1.0, c.y, top + 2.5, L_BEACON)
    return i


def fixed_link_jets(el, terms, stands, jets, max_d=62.0):
    """Jet bridges at the contact stands of a terminal whose OSM data maps the fixed links (building:part corridors
    from the pier, min_height > 0, long and narrow) but not the bridges (LTFM: 69 links, 1 bridge). Each link's outer
    end is the rotunda; the bridge goes to the L1 door of the stand whose nose-in lead-in line ends nearest with the
    rotunda on the aircraft's left (the side of the passenger doors). Returns OSM-like (LineString, tags, id) tuples for
    build_stands: pier end -> rotunda -> parked cab near the door."""
    if not terms:
        return []
    term = unary_union(terms)
    cand = []
    for g, t, oid, typ in osm.polygons(el, lambda t: t.get('building:part') and t.get('min_height')):
        if g.intersects(term):
            cand.append((g, t, oid, typ))
    # the terminal body without its fixed links (OSM's terminal outline includes them)
    term = term.difference(unary_union([c[0] for c in cand]).buffer(0.3)) if cand else term
    links = []
    for g, t, oid, typ in cand:
        try:
            if float(t.get('min_height', 0)) < 4:
                continue
        except ValueError:
            continue
        mrr = g.minimum_rotated_rectangle
        c = list(mrr.exterior.coords)[:4]
        e0, e1 = np.subtract(c[1], c[0]), np.subtract(c[2], c[1])
        if np.linalg.norm(e1) > np.linalg.norm(e0):
            ends = (np.add(c[0], c[1]) / 2, np.add(c[2], c[3]) / 2)
            L, W = np.linalg.norm(e1), np.linalg.norm(e0)
        else:
            ends = (np.add(c[1], c[2]) / 2, np.add(c[3], c[0]) / 2)
            L, W = np.linalg.norm(e0), np.linalg.norm(e1)
        if not (20 < L < 90 and W < 14):
            continue
        a, b = ends
        if Point(*a).distance(term) > Point(*b).distance(term):
            a, b = b, a
        if Point(*a).distance(term) > 3 or Point(*b).distance(term) < 15:
            continue
        links.append((np.array(a), np.array(b), oid))
    # stand stop points and heading (same convention as build_stands: end nearest the terminal, last 8 m)
    stops = []
    for ln, tags, wid in stands:
        c = list(ln.coords)
        if Point(c[0]).distance(term) < Point(c[-1]).distance(term):
            c = c[::-1]
        lc = LineString(c)
        end = np.array(c[-1])
        prev = np.array(lc.interpolate(max(0, lc.length - 8)).coords[0])
        d = end - prev
        if np.linalg.norm(d) < 1e-3 or Point(*end).distance(term) > 70:
            continue
        stops.append((end, d / np.linalg.norm(d), wid))
    # stands that already have an OSM bridge
    taken = set()
    for ln, tags, wid in jets:
        e = np.array(ln.coords[-1]) if Point(ln.coords[0]).distance(term) < Point(ln.coords[-1]).distance(term) else np.array(ln.coords[0])
        best = min(stops, key=lambda s: np.linalg.norm(s[0] - e), default=None)
        if best is not None and np.linalg.norm(best[0] - e) < 45:
            taken.add(best[2])
    out, used = [], {}
    for a, q, oid in sorted(links, key=lambda l: l[2]):
        best, bd = None, max_d
        for p, f, wid in stops:
            v = q - p
            left = np.array([f[1], -f[0]])                # left of the direction of travel (x east, z south)
            if v @ left < 8 or v @ f < -20:
                continue
            dd = float(np.linalg.norm(v)) + 25.0 * used.get(wid, 0)
            if dd < bd and wid not in taken:
                best, bd = (p, f, wid, left), dd
        if best is None:
            # no stand on its left: a parked bridge pointing out of the link (drawn, never docked)
            d = (q - a) / max(1e-6, np.linalg.norm(q - a))
            out.append((LineString([tuple(a), tuple(q), tuple(q + d * 14.0)]), {'ref': f'fl{oid}x'}, f'fl{oid}'))
            continue
        p, f, wid, left = best
        k = used.get(wid, 0)
        used[wid] = k + 1
        # parked cab: beside the L1 door (a second bridge on the same stand: the L2 door of a wide-body, 20 m aft)
        e = p - f * (3.0 + 20.0 * k) + left * 3.4
        out.append((LineString([tuple(a), tuple(q), tuple(e)]), {'ref': f'fl{oid}' + ('b' if k else '')}, f'fl{oid}'))
    print(f'fixed-link jet bridges: {len(out)} of {len(links)} links, {sum(1 for v in used.values() if v > 1)} stands with two')
    return out


def ist_airport(icao, cfg, tower_name, tower_id=None, core=None, skip=(), overrides=None):
    ap, el = osm_airport(icao, cfg)
    ap.el = el
    zone = airport_zone(ap)
    ad = [g for g, t, i, ty in osm.polygons(el, lambda t: t.get('aeroway') == 'aerodrome')]
    if core is not None:
        zone = unary_union([zone, core])
    if ad:
        # terminal / cargo / maintenance areas inside the aerodrome fence (not the neighbourhoods around it)
        zone = unary_union([zone, unary_union(ad).buffer(0).intersection(ap.paved.buffer(700))])
    tid = osm_tower(ap, el, tower_name, tower_id)
    collect_buildings(ap, el, zone, skip_ids=((tid,) if tid else ()) + tuple(skip), overrides=overrides)
    # the generic blocks (OSM building=yes / industrial) are built in the 'service' style (same walls and roof, a lower
    # parapet, no rooftop units): the rooftop boxes cost more triangles than the terminal models add (phones)
    for b in ap.buildings:
        if b['kind'] == 'industrial':
            b['kind'] = 'service'

    for p, t, i in osm.nodes(el, lambda t: t.get('aeroway') == 'windsock'):
        ap.props.append({'t': 'windsock', 'x': round(p[0] - ap.origin[0], 2), 'z': round(p[1] - ap.origin[1], 2), 'h': 0})
    ap.lines_extra['gridRot'] = grid_rot(ap)
    ap.structures_zone = zone
    return ap


def ist_tower_models(ap, design=None):
    """The airport's control tower(s) as İstanbul models (tools/geo/airports_ist_models.py) in place of the shared
    builder's tower_generic: position / height from the 'tower_generic' structures osm_tower() made; cab floor / top /
    radius written back (tower camera, collider). design: {structure name: callable(name, centre, top) -> (FM, dims)}."""
    out = []
    for st in ap.structures:
        if st['kind'] != 'tower_generic':
            continue
        c = (st['x'] + ap.origin[0], st['z'] + ap.origin[1])
        fn = (design or {}).get(st['name'])
        if fn:
            fm, dims = fn(f'tower_ist_{len(out)}', c, st['top'])
        else:
            fm, dims = IM.generic_tower(f'tower_ist_{len(out)}', c, st['top'])
        st.update({'cab0': dims['cab0'], 'top': dims['top'], 'r': dims['r'],
                   'collide': [st['x'], st['z'], round(dims.get('collide_r', min(dims['r'], 9.0)), 2), dims['top']]})
        if dims.get('collide_extra'):       # rings off the axis (a flared / leaning shaft, an offset tray): [dx, dz, r, base, top]
            st['collide_extra'] = [[round(st['x'] + dx, 2), round(st['z'] + dz, 2), r, b0, b1] for dx, dz, r, b0, b1 in dims['collide_extra']]
        out.append(fm)
    return out


# The airline maintenance (MRO) hangars, by OSM way: LTFM 849830032 (base-maintenance hangars opened Oct 2020) and
# 639777798 (line-maintenance hangar on the AIP aerodrome chart); LTFJ 403537679 / 403537677 (AIP ADC Apron 5 / MRO
# apron); LTBA 120681429, 120681440, 315036879 (AIP ADC maintenance hangars, Aircraft Maintenance Aprons 1 and 2).
# Their apron faces get lettering over the doors (a wordmark on the door header, as painted on such hangars): the
# atlas strip 'mro_dark' of tools/geo/airports_ist_atlas.py, neutral text unless the local brand file
# airport_lettering.json replaces it (blender/common/brand.py). The same seven hangars as the earlier OSM-name match.
MRO_HANGARS = {'w849830032', 'w639777798', 'w403537679', 'w403537677', 'w120681429', 'w120681440', 'w315036879'}


def mro_signs(ap):
    out = []
    for b in ap.buildings:
        if b['kind'] == 'hangar' and b['id'] in MRO_HANGARS:
            out.append(IM.hangar_signs(b, ap.origin, 'mro_dark'))
    print(f'{ap.icao}: maintenance-hangar lettering on {len(out)} hangars')
    return out


def all_ends(icao, **kw):
    apt = next(a for a in RUNWAYS['airports'] if a['icao'] == icao)
    out = {}
    for r in apt['runways']:
        for e in r['ends']:
            c = dict(kw)
            if e.get('displaced'):
                c['disp'] = e['displaced']
            out[e['ident']] = c
    return out


def build_ltfm():
    apt = next(a for a in RUNWAYS['airports'] if a['icao'] == 'LTFM')
    cfg = {
        'priority': [r['id'] for r in apt['runways']],
        'marking': 'P', 'leading_zero': True,
        # CAT II/III ILS on every runway end (ALSF-2 is the closest approach-light layout the runtime draws)
        'ends': all_ends('LTFM', als='ALSF2', papi='L', tdz=True),
        'taxi_width': 23.0, 'taxilane_width': 18.0,
        'radius': 5500,
    }
    # the backup runways 16L/34R and 17R/35L (AIP AD 2.14 / 2.19): barrette CAT I 900 m approach lights without side
    # rows, TDZ and RCL "-", no ILS -> no TDZ, no centreline lights, no red side rows, no LOC / GP masts (the ALS
    # stays; its sequenced flashers are kept too). 18/36 are Calvert CAT III in the AIP (drawn as ALSF-2 until the
    # runtime has a Calvert layout).
    for e in ('16L', '34R', '17R', '35L'):
        cfg['ends'][e].update(tdz=False, cl=False, als_side_rows=False, ils=False)
    # AIP AD 2.19 GP antenna left of the centreline (the default puts the mast opposite the left PAPI, i.e. right)
    for e in ('34L', '35R', '18'):
        cfg['ends'][e]['gp_side'] = 'L'
    # RWY 09 (AIP AD 2.14 / ADC): departures only, no approach lights, no PAPI, no threshold lights ("THR LGT NIL");
    # centreline and edge lights, red end lights. The AIP has no "27": that end gets no designator.
    cfg['ends']['09'] = {'thr_lights': False}
    cfg['ends']['27'] = {'thr_lights': False, 'designation': False, 'marking': 'V'}
    el = osm.load('ltfm')
    # the terminal: OSM maps the whole outline (aeroway=terminal, with the fixed links) and its building:parts (main
    # hall 45 m, landside canopy 36-45 m, three piers 27 m); the model is built from the parts, the outline only
    # keeps the city away
    outline = max(osm.polygons(el, lambda t: t.get('aeroway') == 'terminal'), key=lambda r: r[0].area)
    zone_t = outline[0].buffer(80)
    parts = [(g, t, i, ty) for g, t, i, ty in osm.polygons(el, lambda t: t.get('building:part') and t.get('height'))
             if zone_t.contains(g.representative_point())]
    fh = lambda t, k: float(str(t.get(k, 0)).replace('m', '').strip() or 0)
    hall = max((r for r in parts if fh(r[1], 'height') >= 40 and not fh(r[1], 'min_height')), key=lambda r: r[0].area)
    canopy = [r for r in parts if fh(r[1], 'min_height') >= 20 and r[0].area > 5000]
    piers = [r for r in parts if 20 <= fh(r[1], 'height') < 40 and not fh(r[1], 'min_height') and r[0].area > 15000]
    cfg['extra_jets'] = fixed_link_jets
    cfg['jb_boost'] = False      # the derived bridges do not fill more stands: parked aircraft exactly as before
    ap = ist_airport('LTFM', cfg, 'İstanbul Havalimanı kulesi', 572703385, skip=(outline[2],))
    add_windsocks(ap, ('34R', '35L', '16L', '17R'))
    remove = []
    for g, t, i, ty in [hall] + canopy + piers:
        kind = 'terminal' if (g, t, i, ty) in [hall] + canopy else 'pier'
        key = f'{ty[0]}{i}'
        ap.add_building(g, fh(t, 'height') - 0.5, kind, name='terminal binası (İstanbul Havalimanı)', minh=fh(t, 'min_height'), osm_id=key)
        ap.exclude_ids.append(key)
        remove.append(f'{kind}_{key}')
    # the landside multi-storey car parks are mapped as building:parts only (collect_buildings skips parts)
    for g, t, i, ty in osm.polygons(el, lambda t: t.get('building:part') and (t.get('parking') or t.get('building') == 'garages')):
        key = f'{ty[0]}{i}'
        if key in ap.exclude_ids:
            continue
        lv = fh(t, 'building:levels') or 3
        ap.add_building(g, lv * 3.2 + 0.8, 'garage', name='otopark binası', osm_id=key)
        ap.exclude_ids.append(key)
    # jet bridges from the fixed links: a second bridge on a stand serves a wide-body's L2 door, else stays parked
    for jb in ap.jetbridges:
        if jb['ref'].startswith('fl') and ((jb['ref'].endswith('b') and not jb['wide']) or jb['ref'].endswith('x')):
            jb['occ'] = False
            if jb['ref'].endswith('x'):
                jb['sp'] = jb['sh'] = None
    docked = {tuple(jb['sp']) for jb in ap.jetbridges if jb.get('sp')}
    for st in ap.stands:
        st['jb'] = (st['x'], st['z']) in docked
    models = IM.ltfm_terminal(hall[0], canopy[0][0] if canopy else Polygon(), [r[0] for r in piers])
    # TWR-1 (the tulip, OSM way 572703385, 90 m, mid-field between the 16/34 and 17/35 pairs; AIP ADC "TWR-1"):
    # elliptical plan from the OSM outline. TWR-2 (OSM way 596215849, east of the terminal next to pier F/G; ADC
    # "TWR-2"): 45 m (tr.wikipedia İstanbul Havalimanı), a plain concrete tower on its technical block.
    twr1 = next(g for g, t, i, ty in osm.polygons(el, lambda t: t.get('man_made') == 'tower') if i == 572703385)
    mrr = twr1.minimum_rotated_rectangle
    cc = list(mrr.exterior.coords)[:4]
    e = max(((cc[k], cc[k + 1]) for k in range(3)), key=lambda ab: math.dist(*ab))
    rot = math.atan2(-(e[1][1] - e[0][1]), e[1][0] - e[0][0])          # long axis in Blender XY (y = -z)
    # the outline fixes the axis only up to 180°, which decides the side the wing (and its dark slot) faces: take the
    # turn that shows the slot rising to the right on the face seen from the south-east apron, as on the Commons photo
    # 'Istanbul Airport "Lalekule"' (the ref_compare pose ltfm_tower)
    rot = rot % math.pi
    L2, W2 = math.dist(*e) / 2, min(math.dist(cc[k], cc[k + 1]) for k in range(3)) / 2
    # its elliptical podium (OSM way 572703382, 85.5 x 35.2 m) is part of the model; the tower is centred on it
    pod = None
    base = next((g for g, t, i, ty in osm.polygons(el, lambda t: 'building' in t) if i == 572703382), None)
    if base is not None:
        mb = base.minimum_rotated_rectangle
        cb = list(mb.exterior.coords)[:4]
        eb = max(((cb[k], cb[k + 1]) for k in range(3)), key=lambda ab: math.dist(*ab))
        pod = ((math.dist(*eb) / 2, min(math.dist(cb[k], cb[k + 1]) for k in range(3)) / 2),
               math.atan2(-(eb[1][1] - eb[0][1]), eb[1][0] - eb[0][0]),
               (base.centroid.x - twr1.centroid.x, -(base.centroid.y - twr1.centroid.y)))
        remove += [f'{b["kind"]}_{b["id"]}' for b in ap.buildings if b['id'] == 'w572703382']
        t1 = next(st for st in ap.structures if st.get('name') == 'İstanbul Havalimanı kulesi')
        for b in ap.buildings:
            if b['id'] == 'w572703382':
                b['h'] = 12.0                     # = the tulip podium's roof (airports_ist_models.tulip_tower): mesh and collider
                b['anchor'] = [t1['x'], t1['z']]  # ground from the tower's anchor, as the podium mesh and the rings
    twr2 = next((g for g, t, i, ty in osm.polygons(el, lambda t: t.get('man_made') == 'tower') if i == 596215849), None)
    if twr2 is not None:
        c2 = twr2.centroid
        ap.structures.append({'kind': 'tower_generic', 'x': round(c2.x - ap.origin[0], 2), 'z': round(c2.y - ap.origin[1], 2), 'r': 5.0,
                              'cab0': 37.0, 'top': 45.0, 'collide': [round(c2.x - ap.origin[0], 2), round(c2.y - ap.origin[1], 2), 5.0, 45.0],
                              'name': 'İstanbul Havalimanı kulesi 2'})
        ap.exclude_ids.append('w596215849')
        ap.light(c2.x, c2.y, 49.5, L_OBS_FL)
        ap.light(c2.x + 1.0, c2.y, 47.5, L_BEACON)
    models += mro_signs(ap)
    models += ist_tower_models(ap, {
        'İstanbul Havalimanı kulesi': lambda n, c, top: IM.tulip_tower(n, c, top, plan=(L2, W2), rot=rot, podium=pod),
        'İstanbul Havalimanı kulesi 2': lambda n, c, top: IM.generic_tower(n, c, top, r_cab=5.0),
    })
    IM.write('LTFM', models, ap.origin, remove=remove, remove_prefix=('tower_generic',))
    return ap


def build_ltfj():
    apt = next(a for a in RUNWAYS['airports'] if a['icao'] == 'LTFJ')
    cfg = {
        'priority': ['06R/24L', '06L/24R'],
        'marking': 'P', 'leading_zero': True,
        # AIP AD 2.14: 06R barrette CAT II/III 720 m, 24L barrette CAT II/III 900 m (ALSF-2), 06L / 24R as drawn;
        # 24R TDZ "-". AIP AD 2.19 GP antenna left on 24R (-144 m) and 24L (-120 m). PAPI angles (06L / 24R / 24L
        # 3.5 deg) come from the runways.json `glideslope`.
        'ends': {'06R': {'als': 'ALSF2', 'papi': 'L', 'tdz': True, 'als_len': 720.0},
                 '24L': {'als': 'ALSF2', 'papi': 'L', 'tdz': True, 'gp_side': 'L'},
                 '06L': {'als': 'ALSF2', 'papi': 'L', 'tdz': True},
                 '24R': {'als': 'MALSR', 'papi': 'L', 'tdz': False, 'gp_side': 'L'}},
        'taxi_width': 23.0, 'taxilane_width': 16.0,
        'radius': 3500,
    }
    ap = ist_airport('LTFJ', cfg, 'Sabiha Gökçen kulesi', 1159751665)
    add_windsocks(ap, ('06L', '24R'))
    el = ap.el
    models, remove = [], []
    # terminals: Terminal 2 (2009, OSM way 595327339, glass facades under a long-span arched roof: Commons "Sabiha
    # Gökçen Airport Terminal.jpg") and the renovated Terminal 1 (2001, OSM way 75842803 roof:shape=round, three arched
    # shells: Commons "Sabiha Gökcen - panoramio.jpg"); heights are not published: 18 m eaves, 8 m rise (T1 12 + 5 m)
    for oid, (eave, rise, seg) in {595327339: (18.0, 8.0, None), 75842803: (12.0, 5.0, 3)}.items():
        g = next((g for g, t, i, ty in osm.polygons(el, lambda t: t.get('aeroway') == 'terminal') if i == oid), None)
        b = next((b for b in ap.buildings if b['id'] == f'w{oid}'), None)
        if g is None or b is None:
            continue
        c = g.representative_point()
        fm = IM.FM(f'terminal_ist_saw{oid}', (c.x, c.y), kind='terminal')
        mrr = g.minimum_rotated_rectangle
        cc = list(mrr.exterior.coords)[:4]
        e = max(((cc[k], cc[k + 1]) for k in range(3)), key=lambda ab: math.dist(*ab))
        ang = math.atan2(-(e[1][1] - e[0][1]), e[1][0] - e[0][0])
        IM.barrel_roof(fm, IM.to_b(g.simplify(0.8), fm), ang, eave, rise, segments=seg)
        models.append(fm)
        remove.append(f'{b["kind"]}_{b["id"]}')
        b['h'] = eave + rise
    models += mro_signs(ap)
    models += ist_tower_models(ap, {'Sabiha Gökçen kulesi': lambda n, c, top: IM.steel_frame_tower(n, c, top, r_cab=9.0)})
    IM.write('LTFJ', models, ap.origin, remove=remove, remove_prefix=('tower_generic',))
    return ap


def build_ltba():
    cfg = {
        'priority': ['05/23'],
        'marking': 'P', 'leading_zero': True,
        'ends': all_ends('LTBA', papi='L', tdz=True),
        'taxi_width': 23.0, 'taxilane_width': 16.0,
        'radius': 3000,
    }
    cfg['ends']['05']['als'] = 'ALSF2'
    # today's Atatürk: no scheduled passenger traffic since 2019 (terminals disused, see below), so the passenger aprons
    # stay empty -- domestic terminal N / R and the unnamed apron in front of it (OSM way 83147381), international
    # terminal S and the remote aprons T / L south of it; 60 m around them, as the contact stands' stop points lie
    # ~35 m beyond the apron outline at the international terminal's face. OSM way 83147381 is the main ~1.6 x 1.85 km
    # apron and contains N, R and the MRO apron P (Turkish Technic / MNG) too, so P + 30 m is taken out of the idle
    # area again. Parked aircraft stay on P (4 stands), the general-aviation apron V (16) and 2 single stands north.
    cfg['idle_areas'] = [
        (lambda t, i: t.get('ref') in ('N', 'R', 'S', 'T', 'L') or i == 83147381, 60.0),
    ]
    cfg['idle_keep'] = [(lambda t, i: t.get('ref') == 'P', 30.0)]
    # AIP AD 2.14 / 2.19: 05 PAPI right (MEHT 65 ft), GP antenna right (+121 m), ALS barrette CAT III 780 m; 23 PAPI
    # left 3.2 deg (runways.json `glideslope`), GP antenna left (THR + 293 m, -119 m), ALS "Precision APP barrette CAT
    # II 420 m, of which 120 m flashing": ALSF-2 cut at 420 m -> stations to 1300 ft (396 m), flashers 1000-1300 ft
    # (305-396 m). als_len is a cut, not rounded to the nearest station (1400 ft = 427 m would be closer here, but the
    # same rule would bring back LTFJ 06R's 2400 ft = 731.5 m station for its 720 m).
    cfg['ends']['05'].update(papi='R', gp_side='R', als_len=780.0)
    cfg['ends']['23'].update(als='ALSF2', als_len=420.0, gp_side='L')
    # the old terminals stand disused (international: "Terminal İstanbul" technology hub since 2025, domestic: empty):
    # terminal buildings, not generic blocks (international 20 m, domestic 3 storeys)
    ov = {7400912: {'kind': 'terminal', 'h': 20.0}, 288197552: {'kind': 'terminal', 'h': 15.0},
          508352324: {'kind': 'tower_cab', 'h': 18.5, 'minh': 15.0, 'name': 'Atatürk apron kulesi'}}
    # no OSM element is the ATC tower (way 245003917 is a communication tower south of RWY 05): the tower stands at the
    # west end of the international terminal beside the AIS/MET building (AIP ADC AMDT 06/26 "TWR (309')", chart
    # position 40.9772 N 28.8173 E +-50 m), 309 ft = 94.2 m top elevation on ~32.5 m ground -> 62 m
    ap = ist_airport('LTBA', cfg, 'Atatürk kulesi', -1, overrides=ov)
    add_windsocks(ap, ('05', '23'))
    tx, tz = lonlat_to_local(28.8173, 40.9772)
    ap.structures.append({'kind': 'tower_generic', 'x': round(tx - ap.origin[0], 2), 'z': round(tz - ap.origin[1], 2), 'r': 9.0,
                          'cab0': 51.3, 'top': 62.0, 'collide': [round(tx - ap.origin[0], 2), round(tz - ap.origin[1], 2), 8.0, 62.0],
                          'name': 'Atatürk kulesi'})
    ap.light(tx, tz, 66.0, L_OBS_FL)
    ap.light(tx + 1.0, tz, 64.0, L_BEACON)
    models = mro_signs(ap)
    # the small apron tower (OSM way 508352324 "Kule": cab 15-18.5 m)
    k = next((b for b in ap.buildings if b['id'] == 'w508352324'), None)
    if k is not None:
        kx, kz = k['anchor'][0] + ap.origin[0], k['anchor'][1] + ap.origin[1]
        fm, _ = IM.generic_tower('tower_ist_apron', (kx, kz), 18.5, r_cab=4.0, cab_h=3.0)
        models.append(fm)
    models += ist_tower_models(ap, {'Atatürk kulesi': lambda n, c, top: IM.octagon_tower(n, c, top)})
    IM.write('LTBA', models, ap.origin, remove_prefix=('tower_generic',))
    return ap


# ==================================================================== main
def main():
    default = ['ksfo', 'koak', 'kngz'] if REGION_ID == 'sf' else [a['icao'].lower() for a in RUNWAYS['airports']]
    which = [a.lower() for a in sys.argv[1:]] or default
    excl = {}
    ex_path = os.path.join(OUT, 'exclusions.json')
    if os.path.exists(ex_path):
        excl = json.load(open(ex_path)).get('airports', {})
    for w in which:
        if w == 'ksfo':
            ap = build_ksfo()
        elif w == 'koak':
            ap = build_koak()
        elif w == 'kngz':
            import airports_kngz
            ap = airports_kngz.build(Airport)
        elif w in ('ltfm', 'ltfj', 'ltba'):
            ap = {'ltfm': build_ltfm, 'ltfj': build_ltfj, 'ltba': build_ltba}[w]()
        else:
            continue
        ap.export()
        zone = getattr(ap, 'structures_zone', None) or ap.paved.buffer(60)
        zone = zone.simplify(5)
        excl[ap.icao] = {'osmIds': sorted(set(ap.exclude_ids)),
                         'zones': [[[round(x, 1), round(z, 1)] for x, z in p.exterior.coords] for p in polys_of(zone)]}
    # which aircraft-agent LOD files exist (the runtime skips missing ones instead of producing 404s)
    man_p = os.path.join(OUT, 'manifest.json')
    man = json.load(open(man_p)) if os.path.exists(man_p) else {}
    man['lods'] = {aid: os.path.exists(os.path.join(ROOT, 'assets', 'aircraft', aid, f'{aid}_lod.glb'))
                   for aid in ('a320neo', 'b737', 'f16', 'f22', 'uh60')}
    if REGION_ID != 'sf':
        # other maps reuse San Francisco's generic ground textures and props (same files: one download, one cache entry)
        man['airports'] = [a['icao'].lower() for a in RUNWAYS['airports']]
        man['tex'] = 'assets/sf/airports/tex/'
        man['props'] = 'assets/sf/airports/props.glb'
    json.dump(man, open(man_p, 'w'), indent=1)
    save_json(ex_path, {'note': 'W4 airports: generic city buildings must not be generated for these OSM ids (w=way, r=relation) '
                                'or with a centroid inside these local-coordinate polygons (airside + modelled airport buildings).',
                        'airports': excl})


if __name__ == '__main__':
    main()
