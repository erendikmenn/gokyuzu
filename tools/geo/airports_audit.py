"""Audit of the İstanbul runway data (data/ist/runways.json) against OSM, OurAirports and the published AIP.

  GEO_REGION=ist .venv/bin/python tools/geo/airports_audit.py [--md out.md] [--osm-refresh]

Read only: nothing in data/ or assets/ is changed. Compares every runway end of runways.json
(tools/geo/airports_runways.py) with
  1. AIP Türkiye AD 2 (DHMİ, https://www.dhmi.gov.tr/AIPDocuments/LT_AD_2_<ICAO>_en.pdf): AD 2.12 THR coordinates,
     true bearing, dimensions, THR elevation, displaced threshold; AD 2.13 TORA / LDA; AD 2.14 approach lights and
     PAPI; AD 2.19 ILS category, GP angle, RDH and LLZ / GP antenna sites. The numbers are transcribed below (AIP)
     with the amendment of each page; when the PDFs are cached (data/ist/_cache/audit/aip/, pdftotext text next to
     them) every transcribed coordinate is checked to occur verbatim in the text.
  2. OpenStreetMap aeroway=runway ways (Geofabrik turkey-latest.osm.pbf, pyosmium, cached as
     data/ist/_cache/audit/osm_runways.json). PBF: $AUDIT_PBF or data/ist/_cache/raw/osm/turkey-latest.osm.pbf.
  3. OurAirports runways.csv (public domain, cached in data/ist/_cache/audit/ourairports/; downloaded when missing).
  4. The game's approach constants (3° glide path aimed 300 m past the THR: src/flight/fixedwing-autopilot.js,
     src/flight/assist.js, rust gokyuzu-fdm autopilot.rs / nav/route.rs) and the airport builder's lighting config
     (tools/geo/airports_build.py: PAPI 3.5/3.17/2.83/2.5 = 3.0° on slope, left side, 330 m past the THR).

Tolerances: THR position ≤ 5 m, length ≤ 10 m, width exact, true bearing ≤ 0.1°, THR elevation ≤ 0.5 m.
Lengths and distances are geodesic (WGS84); the game's `length` is a UTM-grid length (scale ≈ 0.99985 at İstanbul,
-0.6 m on 4 km); the tables use the geodesic length between its ends.
"""
import argparse, csv, json, math, os, subprocess, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault('GEO_REGION', 'ist')
from geo import DATA_DIR, local_to_lonlat  # noqa: E402
from pyproj import Geod  # noqa: E402

FT = 0.3048
G = Geod(ellps='WGS84')
CACHE = os.path.join(DATA_DIR, '_cache', 'audit')
TOL = {'pos': 5.0, 'len': 10.0, 'hdg': 0.1, 'elev': 0.5}
BBOX = {   # south, west, north, east (airports_fetch.py)
    'LTFM': (41.215, 28.655, 41.315, 28.800),
    'LTFJ': (40.870, 29.275, 40.920, 29.345),  # 24L threshold and A10/A11
    'LTBA': (40.952, 28.780, 41.000, 28.850),
}

# ---------------------------------------------------------------------------------------------------------- AIP
# Per end: thr (DMS as printed), brg (true), len x w, elev (m when the AIP prints metres) / elev_ft, disp (m),
# tora, lda, als, papi (side or None = not published, angle), ils (category or None), gp (deg), rdh (ft),
# llz / gps (antenna sites, DMS). From the AD 2.12 / 2.13 / 2.14 / 2.19 pages of the cached PDFs.
AIP_SRC = {
    'LTFM': 'AIP AD 2 LTFM: AD 2.12 AIRAC AMDT 11/26, AD 2.13 AMDT 08/26, AD 2.14 AMDT 06/20 + s.12 (29 OCT 26), AD 2.19 AMDT 02/24',
    'LTFJ': 'AIP AD 2 LTFJ: AD 2.12-2.14 AIRAC AMDT 11/24 (26 DEC 24), AD 2.19 AMDT 08/26',
    'LTBA': 'AIP AD 2 LTBA: AD 2.12-2.14 AIRAC AMDT 11/26 (s.6 02 OCT 25), AD 2.19',
}
_E = lambda **k: k
AIP = {
    'LTFM': {
        '16R': _E(thr=('411754.97N', '0284224.31E'), brg=179.15, len=3750, w=60, elev_ft=219, disp=0, tora=3750, lda=3750,
                  als='Barrette CAT III 900 m', papi=(None, 3.0), ils='CAT III', gp=3.0, rdh=55,
                  llz=('411543.1N', '0284226.9E'), gps=('411746.3N', '0284219.3E')),
        '34L': _E(thr=('411553.45N', '0284226.71E'), brg=359.15, len=3750, w=60, elev_ft=325, disp=0, tora=3750, lda=3750,
                  als='Barrette CAT III 900 m', papi=(None, 3.0), ils='CAT III', gp=3.0, rdh=55,
                  llz=('411805.3N', '0284224.1E'), gps=('411605.1N', '0284221.3E')),
        '16L': _E(thr=('411755.07N', '0284233.33E'), brg=179.15, len=3750, w=45, elev_ft=218, disp=0, tora=3750, lda=3750,
                  als='Barrette CAT I 900 m', papi=(None, 3.0), ils=None, gp=None, rdh=None),
        '34R': _E(thr=('411553.55N', '0284235.73E'), brg=359.15, len=3750, w=45, elev_ft=325, disp=0, tora=3750, lda=3750,
                  als='Barrette CAT I 900 m', papi=(None, 3.0), ils=None, gp=None, rdh=None),
        '17R': _E(thr=('411755.69N', '0284328.33E'), brg=179.15, len=4100, w=45, elev_ft=202, disp=0, tora=4100, lda=4100,
                  als='Barrette CAT I 900 m', papi=(None, 3.0), ils=None, gp=None, rdh=None),
        '35L': _E(thr=('411542.82N', '0284330.92E'), brg=359.15, len=4100, w=45, elev_ft=310, disp=0, tora=4100, lda=4100,
                  als='Barrette CAT I 900 m', papi=(None, 3.0), ils=None, gp=None, rdh=None),
        '17L': _E(thr=('411755.79N', '0284337.36E'), brg=179.15, len=4100, w=60, elev_ft=202, disp=0, tora=4100, lda=4100,
                  als='Barrette CAT III 900 m', papi=(None, 3.0), ils='CAT III', gp=3.0, rdh=55,
                  llz=('411532.6N', '0284340.1E'), gps=('411746.9N', '0284332.4E')),
        '35R': _E(thr=('411542.92N', '0284339.94E'), brg=359.15, len=4100, w=60, elev_ft=310, disp=0, tora=4100, lda=4100,
                  als='Barrette CAT III 900 m', papi=(None, 3.0), ils='CAT III', gp=3.0, rdh=55,
                  llz=('411806.1N', '0284337.2E'), gps=('411554.8N', '0284334.5E')),
        '18': _E(thr=('411723.25N', '0284522.24E'), brg=179.15, len=3060, w=45, elev_ft=221, disp=0, tora=3060, lda=3060,
                 als='Calvert CAT III 900 m', papi=('L', 3.0), ils='CAT III', gp=3.0, rdh=55,
                 llz=('411533.8N', '0284524.3E'), gps=('411714.5N', '0284527.6E')),
        '36': _E(thr=('411544.08N', '0284524.12E'), brg=359.15, len=3060, w=45, elev_ft=309, disp=0, tora=3060, lda=3060,
                 als='Calvert CAT III 900 m', papi=('L', 3.0), ils='CAT III', gp=3.0, rdh=55,
                 llz=('411733.6N', '0284522.1E'), gps=('411555.3N', '0284529.1E')),
        '09': _E(thr=('411513.30N', '0284558.58E'), brg=89.15, len=2820, w=45, elev_ft=274, disp=0, tora=2820, lda=None,
                 als=None, papi=None, ils=None, gp=None, rdh=None),
    },
    'LTFJ': {
        '06L': _E(thr=('405333.55N', '0291735.57E'), brg=64.10, len=3000, w=45, elev=89.0, elev_ft=292, disp=0, tora=3000, lda=2910,
                  als='Barrette CAT II/III 900 m', papi=(None, 3.5), ils='CAT I', gp=3.5, rdh=57,
                  llz=('405421.5N', '0291945.7E'), gps=('405334.1N', '0291746.9E')),
        '24R': _E(thr=('405416.01N', '0291930.87E'), brg=244.12, len=3000, w=45, elev=92.7, elev_ft=304, disp=0, tora=3000, lda=3000,
                  als='Simple APP barrette CAT I 900 m', papi=(None, 3.5), ils='CAT I', gp=3.5, rdh=56,
                  llz=('405328.7N', '0291722.5E'), gps=('405407.3N', '0291921.3E')),
        '06R': _E(thr=('405305.45N', '0291809.33E'), brg=64.10, len=3540, w=60, elev=82.2, elev_ft=270, disp=0, tora=3540, lda=3540,
                  als='Barrette CAT II/III 720 m', papi=('L', 3.0), ils='CAT II', gp=3.0, rdh=55,
                  llz=('405400.0N', '0292037.5E'), gps=('405306.5N', '0291823.9E')),
        '24L': _E(thr=('405355.54N', '0292025.38E'), brg=244.12, len=3540, w=60, elev=94.0, elev_ft=308, disp=0, tora=3540, lda=3540,
                  als='Barrette CAT II/III 900 m', papi=('L', 3.5), ils='CAT I', gp=3.5, rdh=55,
                  llz=('405301.0N', '0291757.2E'), gps=('405347.5N', '0292015.3E')),
    },
    'LTBA': {
        '05': _E(thr=('405758.55N', '0284840.75E'), brg=58.57, len=2580, w=60, elev=28.2, elev_ft=93, disp=130, tora=2580, lda=2450,
                 als='Barrette CAT III 780 m', papi=('R', 3.0), ils='CAT III', gp=3.0, rdh=57,
                 llz=('405843.2N', '0285017.2E'), gps=('405801.1N', '0284856.2E')),
        '23': _E(thr=('405839.95N', '0285010.16E'), brg=238.59, len=2580, w=60, elev=27.5, elev_ft=90, disp=0, tora=2580, lda=2580,
                 als='Barrette CAT II 420 m', papi=('L', 3.2), ils='CAT I', gp=3.2, rdh=57,
                 llz=('405753.9N', '0284830.6E'), gps=('405831.7N', '0285002.1E')),
    },
}

# The game's lighting / approach model (tools/geo/airports_build.py build_ltfm / build_ltfj / build_ltba; approach:
# fixedwing-autopilot.js GS_ANGLE / AIM_DIST, rust gokyuzu-fdm autopilot.rs + nav/route.rs gs_tan / AIM)
GAME_GP, GAME_AIM, GAME_PAPI = 3.0, 300.0, ('L', 3.0, 330.0)
GAME_ALS = {'LTFM': {**{i: 'ALSF2' for i in AIP['LTFM']}, '09': None, '27': None},
            'LTFJ': {'06R': 'ALSF2', '24L': 'MALSR', '06L': 'ALSF2', '24R': 'MALSR'},
            'LTBA': {'05': 'ALSF2', '23': 'MALSR'}}
GAME_NO_PAPI = {('LTFM', '09'), ('LTFM', '27')}


def dms(s):
    """'411754.97N' / '0284224.31E' -> decimal degrees."""
    h, v = s[-1], s[:-1]
    d = 2 if h in 'NS' else 3
    x = int(v[:d]) + int(v[d:d + 2]) / 60 + float(v[d + 2:]) / 3600
    return -x if h in 'SW' else x


def ll(pair):
    return dms(pair[1]), dms(pair[0])          # lon, lat


def dist(a, b):
    return G.inv(a[0], a[1], b[0], b[1])[2]


def az(a, b):
    return G.inv(a[0], a[1], b[0], b[1])[0] % 360


def along_lat(thr, brg, p):
    """(along, lateral right +) of point p relative to thr on bearing brg (m, geodesic)."""
    a, _, d = G.inv(thr[0], thr[1], p[0], p[1])
    t = math.radians(a - brg)
    return d * math.cos(t), d * math.sin(t)


def adiff(a, b):
    return (a - b + 180) % 360 - 180


# ---------------------------------------------------------------------------------------------------------- sources
def aip_text_check():
    """Every transcribed DMS string must occur in the cached pdftotext output (when present)."""
    out = []
    for icao, ends in AIP.items():
        pdf = os.path.join(CACHE, 'aip', f'LT_AD_2_{icao}_en.pdf')
        txt = os.path.join(CACHE, 'aip', f'{icao}.txt')
        if not os.path.exists(txt) and os.path.exists(pdf):
            try:
                subprocess.run(['pdftotext', '-layout', pdf, txt], check=True)
            except Exception as ex:
                out.append(f'{icao}: pdftotext failed ({ex})')
                continue
        if not os.path.exists(txt):
            out.append(f'{icao}: AIP PDF not cached, transcription not re-checked')
            continue
        text = open(txt, encoding='utf-8', errors='replace').read()
        for ident, e in ends.items():
            for key in ('thr', 'llz', 'gps'):
                for s in e.get(key) or ():
                    if s not in text:
                        out.append(f'{icao} {ident} {key} {s}: NOT found in the AIP text')
    return out


def ourairports():
    d = os.path.join(CACHE, 'ourairports')
    path = os.path.join(d, 'runways.csv')
    if not os.path.exists(path):
        os.makedirs(d, exist_ok=True)
        subprocess.run(['curl', '-sSL', '-m', '120', '-o', path,
                        'https://davidmegginson.github.io/ourairports-data/runways.csv'], check=True)
    out = {}
    for r in csv.DictReader(open(path, encoding='utf-8')):
        if r['airport_ident'] not in AIP or r['closed'] == '1':
            continue
        for k in ('le', 'he'):
            f = lambda n: float(r[f'{k}_{n}']) if r[f'{k}_{n}'] else None
            out[(r['airport_ident'], r[f'{k}_ident'])] = {
                'lat': f('latitude_deg'), 'lon': f('longitude_deg'), 'elev_ft': f('elevation_ft'),
                'hdg': f('heading_degT'), 'disp_ft': f('displaced_threshold_ft'),
                'len_ft': float(r['length_ft'] or 0), 'w_ft': float(r['width_ft'] or 0)}
    return out


def osm_runways(refresh=False):
    """aeroway=runway ways inside the airport boxes: {pbf, ways: [{id, icao, tags, geom: [(lon, lat)]}]}, cached."""
    path = os.path.join(CACHE, 'osm_runways.json')
    if os.path.exists(path) and not refresh:
        return json.load(open(path))
    pbf = os.environ.get('AUDIT_PBF') or os.path.join(DATA_DIR, '_cache', 'raw', 'osm', 'turkey-latest.osm.pbf')
    if not os.path.exists(pbf):
        print('OSM: no PBF at', pbf, '(set AUDIT_PBF); OSM comparison skipped', file=sys.stderr)
        return None
    import osmium
    ways = []
    fp = osmium.FileProcessor(pbf).with_locations().with_filter(osmium.filter.KeyFilter('aeroway'))
    for o in fp:
        if not o.is_way() or o.tags.get('aeroway') != 'runway':
            continue
        try:
            geom = [(n.lon, n.lat) for n in o.nodes]
        except osmium.InvalidLocationError:
            continue
        lon0 = sum(p[0] for p in geom) / len(geom)
        lat0 = sum(p[1] for p in geom) / len(geom)
        icao = next((k for k, (s, w, n, e) in BBOX.items() if s <= lat0 <= n and w <= lon0 <= e), None)
        if icao:
            ways.append({'id': o.id, 'icao': icao, 'tags': dict(o.tags), 'geom': geom})
    os.makedirs(CACHE, exist_ok=True)
    json.dump({'pbf': os.path.basename(pbf), 'pbf_mtime': os.path.getmtime(pbf), 'ways': ways}, open(path, 'w'), indent=0)
    return json.load(open(path))


def osm_ends(osm, icao, ref):
    """OSM geometry of runway `ref`: main way ends (lon, lat), displaced-threshold pieces at each end, tags."""
    if not osm:
        return None
    ws = [w for w in osm['ways'] if w['icao'] == icao]
    refs = {ref, *ref.split('/')}         # LTFM's departure-only runway is ref=09 in OSM
    main = [w for w in ws if w['tags'].get('ref') in refs and w['tags'].get('runway') != 'displaced_threshold']
    if not main:
        return None
    line = list(main[0]['geom'])
    rest = [list(w['geom']) for w in main[1:]]
    while rest:
        for k, p in enumerate(rest):
            if dist(p[0], line[-1]) < 1: line += p[1:]
            elif dist(p[-1], line[-1]) < 1: line += p[::-1][1:]
            elif dist(p[-1], line[0]) < 1: line = p + line[1:]
            elif dist(p[0], line[0]) < 1: line = p[::-1] + line[1:]
            else: continue
            rest.pop(k)
            break
        else:
            break
    a, b = line[0], line[-1]
    disp = []
    for w in ws:
        if w['tags'].get('runway') != 'displaced_threshold':
            continue
        g = w['geom']
        for idx, end in ((0, a), (1, b)):
            for q0, q1 in ((g[0], g[-1]), (g[-1], g[0])):
                if dist(q0, end) < 2:
                    disp.append((idx, dist(q0, q1), q1, w['id']))
    return {'a': a, 'b': b, 'disp': disp, 'tags': main[0]['tags'], 'ids': [w['id'] for w in main],
            'construction': any(w['tags'].get('construction') for w in main)}


# ---------------------------------------------------------------------------------------------------------- audit
def game_ends():
    d = json.load(open(os.path.join(DATA_DIR, 'runways.json')))
    out = []
    for apt in d['airports']:
        for r in apt['runways']:
            e0, e1 = r['ends']
            p0, p1 = local_to_lonlat(e0['x'], e0['z']), local_to_lonlat(e1['x'], e1['z'])
            Lg = dist(p0, p1)
            for e, pe, po in ((e0, p0, p1), (e1, p1, p0)):
                brg = az(pe, po)
                dsp = e.get('displaced', 0.0)
                thr = tuple(G.fwd(pe[0], pe[1], brg, dsp)[:2]) if dsp else pe
                out.append({'icao': apt['icao'], 'rwy': r['id'], 'ident': e['ident'], 'pave': pe, 'thr': thr, 'brg': brg,
                            'len_json': r['length'], 'len_geo': Lg, 'w': r['width'], 'elev': e.get('elevation'), 'disp': dsp,
                            'landing': e.get('landing', True) and not r.get('departureOnly')})
    return out


def fmt(v, nd=1):
    return '–' if v is None else (f'{v:.{nd}f}' if isinstance(v, float) else str(v))


def flag(ok):
    return '' if ok is None else ('✓' if ok else '**✗**')


def audit(osm, oa):
    rows, devs = [], []
    for e in game_ends():
        icao, ident = e['icao'], e['ident']
        a = AIP.get(icao, {}).get(ident)
        r = {'icao': icao, 'rwy': e['rwy'], 'ident': ident, 'game': e, 'aip': a}
        if a:
            thr = ll(a['thr'])
            r['d_thr'] = dist(e['thr'], thr)
            r['d_len'] = e['len_geo'] - a['len']
            r['d_w'] = e['w'] - a['w']
            r['d_hdg'] = adiff(e['brg'], a['brg'])
            r['aip_elev'] = a.get('elev', round(a['elev_ft'] * FT, 2))
            r['d_elev'] = None if e['elev'] is None else e['elev'] - r['aip_elev']
            r['d_disp'] = e['disp'] - a['disp']
            # published THR-to-THR distance (with the AIP LDA: a displaced THR shows as LDA < RWY length)
            other = next((x for x in e['rwy'].split('/') if x != ident), None)
            r['thr_thr'] = dist(thr, ll(AIP[icao][other]['thr'])) if other in AIP[icao] else None
            for name, v, tol, u in (('THR konumu', r['d_thr'], TOL['pos'], 'm'), ('uzunluk', r['d_len'], TOL['len'], 'm'),
                                    ('genişlik', r['d_w'], 0.0, 'm'), ('rota (true)', r['d_hdg'], TOL['hdg'], '°'),
                                    ('THR irtifası', r['d_elev'], TOL['elev'], 'm'), ('kaydırılmış eşik', r['d_disp'], 1.0, 'm')):
                if v is not None and abs(v) > tol + 1e-9:
                    devs.append((icao, ident, name, f'{v:+.2f} {u} (tol. {tol:g})'))
            r['gp_game'] = GAME_GP if e['landing'] else None
            if a.get('gp') and r['gp_game'] and abs(a['gp'] - r['gp_game']) > 1e-6:
                devs.append((icao, ident, 'ILS GP açısı', f'oyun {r["gp_game"]}°, AIP {a["gp"]}° (RDH {a["rdh"]} ft)'))
            r['papi_game'] = None if (icao, ident) in GAME_NO_PAPI else GAME_PAPI
            if a.get('papi') and r['papi_game']:
                side, ang = a['papi']
                if abs(ang - r['papi_game'][1]) > 1e-6:
                    devs.append((icao, ident, 'PAPI açısı', f'oyun {r["papi_game"][1]}°, AIP {ang}°'))
                if side and side != r['papi_game'][0]:
                    devs.append((icao, ident, 'PAPI tarafı', f'oyun {r["papi_game"][0]}, AIP {side}'))
            if a.get('gps'):
                r['gp_site'] = along_lat(thr, a['brg'], ll(a['gps']))
                r['aim_rdh'] = a['rdh'] * FT / math.tan(math.radians(a['gp']))
            if a.get('llz'):
                r['llz_site'] = along_lat(thr, a['brg'], ll(a['llz']))
        oe = osm_ends(osm, icao, e['rwy'])
        if oe:
            pe = min((oe['a'], oe['b']), key=lambda p: dist(p, e['pave']))
            idx = 0 if pe is oe['a'] else 1
            ext = [d for d in oe['disp'] if d[0] == idx]
            pave = ext[0][2] if ext else pe
            r['osm'] = {'d_pave': dist(pave, e['pave']), 'd_main_thr': dist(pe, e['thr']),
                        'd_main_aip': dist(pe, ll(a['thr'])) if a else None, 'disp': sum(d[1] for d in ext),
                        'len': dist(oe['a'], oe['b']), 'w': oe['tags'].get('width'), 'ids': oe['ids'],
                        'construction': oe['construction']}
        o = oa.get((icao, ident))
        if o and o['lat'] is not None:
            p = (o['lon'], o['lat'])
            r['oa'] = {'d_pave': dist(p, e['pave']), 'elev': o['elev_ft'] * FT if o['elev_ft'] else None,
                       'disp': o['disp_ft'] * FT if o['disp_ft'] else 0.0, 'len': o['len_ft'] * FT, 'w': o['w_ft'] * FT,
                       'd_aip': dist(p, ll(a['thr'])) if a else None}
        rows.append(r)
    return rows, devs


def markdown(rows, devs, notes, osm):
    L = []
    for icao in AIP:
        R = [r for r in rows if r['icao'] == icao]
        L.append(f'\n### {icao}\n\nKaynak: {AIP_SRC[icao]}\n')
        L.append('| Uç | THR farkı (m) | Uzunluk oyun / AIP (m) | Δ (m) | Genişlik oyun / AIP | Rota oyun / AIP (° true) | Δ (°) | '
                 'THR irt. oyun / AIP (m) | Δ (m) | Kayd. eşik oyun / AIP (m) | AIP THR–THR (m) | TORA / LDA (AIP) |')
        L.append('|---|---|---|---|---|---|---|---|---|---|---|---|')
        for r in R:
            g, a = r['game'], r['aip']
            if not a:
                L.append(f"| {r['ident']} | AIP'de yok | {g['len_geo']:.1f} | | {g['w']:.0f} | {g['brg']:.2f} | | {fmt(g['elev'])} | | "
                         f"{g['disp']:.0f} | | – |")
                continue
            L.append(f"| {r['ident']} | {r['d_thr']:.2f} {flag(r['d_thr'] <= TOL['pos'])} | {g['len_geo']:.1f} / {a['len']} | "
                     f"{r['d_len']:+.1f} {flag(abs(r['d_len']) <= TOL['len'])} | {g['w']:.0f} / {a['w']} {flag(r['d_w'] == 0)} | "
                     f"{g['brg']:.2f} / {a['brg']:.2f} | {r['d_hdg']:+.3f} {flag(abs(r['d_hdg']) <= TOL['hdg'])} | "
                     f"{fmt(g['elev'])} / {r['aip_elev']:.1f} | {r['d_elev']:+.2f} {flag(abs(r['d_elev']) <= TOL['elev'])} | "
                     f"{g['disp']:.0f} / {a['disp']} {flag(abs(r['d_disp']) <= 1)} | {fmt(r['thr_thr'])} | {a['tora']} / {fmt(a['lda'])} |")
        L.append('\n| Uç | ALS oyun | ALS AIP | PAPI oyun (taraf, açı, THR+) | PAPI AIP | ILS AIP | GP oyun / AIP (°) | '
                 'RDH AIP → nişan (m; oyun 300) | GP anteni AIP (THR+, yan) | LLZ AIP (THR+) |')
        L.append('|---|---|---|---|---|---|---|---|---|---|')
        for r in R:
            a = r['aip']
            if not a:
                continue
            als_g = GAME_ALS.get(icao, {}).get(r['ident'])
            pg, pa = r.get('papi_game'), a.get('papi')
            gp_ok = None if not (a.get('gp') and r.get('gp_game')) else abs(a['gp'] - r['gp_game']) < 1e-6
            gs, ls = r.get('gp_site'), r.get('llz_site')
            L.append(f"| {r['ident']} | {als_g or 'yok'} | {a.get('als') or 'yok'} | "
                     f"{(pg[0] + ', ' + str(pg[1]) + '°, ' + str(int(pg[2])) + ' m') if pg else 'yok'} | "
                     f"{((pa[0] or 'taraf yayımlanmamış') + ', ' + str(pa[1]) + '°') if pa else 'yok'} | {a.get('ils') or 'yok'} | "
                     f"{fmt(r.get('gp_game'))} / {fmt(a.get('gp'))} {flag(gp_ok)} | "
                     f"{(str(a['rdh']) + ' ft → ' + format(r['aim_rdh'], '.0f')) if a.get('rdh') else '–'} | "
                     f"{(format(gs[0], '.0f') + ' m, ' + format(gs[1], '+.0f') + ' m') if gs else '–'} | "
                     f"{format(ls[0], '.0f') + ' m' if ls else '–'} |")
        L.append('\n| Uç | OSM kaplama ucu ↔ oyun (m) | OSM ana yol ucu ↔ AIP THR (m) | OSM eşik parçası (m) | OSM uzunluk, parçasız (m) | '
                 'OSM genişlik | OurAirports ↔ AIP THR (m) | OA ↔ oyun kaplama ucu (m) | OA irt. (m) | OA kayd. eşik (m) | OA uzunluk × gen. (m) |')
        L.append('|---|---|---|---|---|---|---|---|---|---|---|')
        for r in R:
            o, q = r.get('osm'), r.get('oa')
            L.append(f"| {r['ident']} | {fmt(o and o['d_pave'])} | {fmt(o and o['d_main_aip'])} | {fmt(o and o['disp'])} | "
                     f"{fmt(o and o['len'])} | {(o or {}).get('w') or '–'}{' (construction)' if o and o['construction'] else ''} | "
                     f"{fmt(q and q['d_aip'])} | {fmt(q and q['d_pave'])} | {fmt(q and q['elev'])} | {fmt(q and q['disp'])} | "
                     f"{(format(q['len'], '.0f') + ' × ' + format(q['w'], '.0f')) if q else '–'} |")
    L.append('\n### Tolerans dışı (otomatik)\n')
    L += [f'- {i} {e}: {n} {v}' for i, e, n, v in devs] or ['- yok']
    L.append('\nAIP transkripsiyon kontrolü: ' + ('; '.join(notes) if notes else
             'bütün THR / LLZ / GP koordinatları önbellekteki AIP metninde birebir bulundu.'))
    if osm:
        L.append(f"\nOSM: {osm['pbf']} ({len(osm['ways'])} aeroway=runway yolu üç kutuda).")
    return '\n'.join(L) + '\n'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--md', help='write the markdown tables here (default: stdout)')
    ap.add_argument('--osm-refresh', action='store_true')
    args = ap.parse_args()
    notes = aip_text_check()
    osm = osm_runways(args.osm_refresh)
    rows, devs = audit(osm, ourairports())
    md = markdown(rows, devs, notes, osm)
    if args.md:
        open(args.md, 'w').write(md)
        print('wrote', args.md)
    else:
        print(md)
    print(f'{len(devs)} deviations', file=sys.stderr)


if __name__ == '__main__':
    main()
