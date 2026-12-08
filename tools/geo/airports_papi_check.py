"""PAPI / approach-light check of the İstanbul airport configs (writes nothing): runs each build_ltXX() config through
Airport.build_runways() on data/ist/runways.json and checks the generated lights (~10 s). build_ltfm() reads its OSM
terminal before handing over the config, so the raw OSM caches of airports_fetch.py must exist.

Usage: GEO_REGION=ist .venv/bin/python tools/geo/airports_papi_check.py     (exit 1 on a failed check)

Checks:
  - PAPI unit angles per landing end = a + (0.5, 0.17, -0.17, -0.5), a = the runways.json end's `glideslope` (3.5 deg on
    LTFJ 06L / 24R / 24L, 3.2 on LTBA 23), else 3.0
  - an eye on the end's glide path (aim point THR + 300 m, its `glideslope`) 2-8 km out sees 2 white / 2 red (the
    runtime rule of src/world-sf/airports_lights.js: white when the elevation angle to the unit > its angle); 1 km out
    too unless the runway rises > 0.5 % from the threshold
  - LTBA 23 ALS: ALSF-2 cut at 420 m (last station 1300 ft = 396 m, flashers 305-396 m)
  - LTFM backup runways 16L/34R, 17R/35L: no centreline or TDZ lights; LTFJ 24R no TDZ
"""
import math
import os
import sys

os.environ.setdefault('GEO_REGION', 'ist')
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import airports_build as B  # noqa: E402
from airports_lib import RunwayFrame, EndFrame  # noqa: E402

FT = 0.3048
EXPECT_GS = {('LTFJ', '06L'): 3.5, ('LTFJ', '24R'): 3.5, ('LTFJ', '24L'): 3.5, ('LTBA', '23'): 3.2}


class _Cfg(Exception):
    pass


def config_of(fn):
    """The (icao, cfg) a build_ltXX() hands to its airport builder (stops there: no build, no output)."""
    got = {}

    def grab(icao, cfg, *a, **k):
        got['icao'], got['cfg'] = icao, cfg
        raise _Cfg

    saved = (B.ist_airport, B.osm_airport)
    B.ist_airport, B.osm_airport = grab, grab
    try:
        fn()
    except _Cfg:
        pass
    finally:
        B.ist_airport, B.osm_airport = saved
    return got['icao'], got['cfg']


def main():
    fails = []

    def check(ok, msg):
        print(('ok   ' if ok else 'FAIL ') + msg)
        if not ok:
            fails.append(msg)

    for fn in (B.build_ltfm, B.build_ltfj, B.build_ltba):
        icao, cfg = config_of(fn)
        ap = B.Airport(icao, cfg)
        ap.build_runways()
        papi = [lt for lt in ap.lights if lt[3] == B.L_PAPI]
        for r in ap.apt['runways']:
            rf = RunwayFrame(r)
            for which, end in enumerate(r['ends']):
                c = ap.end_cfg(end['ident'])
                if not c.get('papi'):
                    continue
                ef = EndFrame(rf, which)
                disp = c.get('disp', 0.0)
                want = EXPECT_GS.get((icao, end['ident']), 3.0)
                gs = B.end_glideslope(end)
                # this end's 4 units around THR + papi_s on its side (units at hw + 15 + 9 j)
                side = -1 if c['papi'] == 'L' else 1
                cx, cz = ef.P(disp + c.get('papi_s', 330.0), side * (rf.w / 2 + 28.5))
                units = sorted((lt for lt in papi if math.hypot(lt[0] - cx, lt[1] - cz) < 20),
                               key=lambda lt: abs(rf.st(lt[0], lt[1])[1]))
                angs = [round(lt[5], 2) for lt in units]
                exp = [round(gs + d, 2) for d in (0.5, 0.17, -0.17, -0.5)]
                check(gs == want and angs == exp,
                      f'{icao} {end["ident"]} PAPI {c["papi"]} units {angs} (glideslope {gs}, expected {exp})')
                # eye on the glide path: THR elevation + (d + 300) tan(gs); unit on the sloped runway + its height
                oth = r['ends'][1 - which]
                e_thr = end.get('elevation', r['elevation'])
                slope = (oth.get('elevation', r['elevation']) - e_thr) / rf.L
                seen = []
                for d in (1000.0, 2000.0, 4000.0, 8000.0):
                    ex, ez = ef.P(disp - d, 0.0)
                    ey = e_thr + (d + 300.0) * math.tan(math.radians(gs))
                    white = 0
                    for lt in units:
                        s = rf.st(lt[0], lt[1])[0]
                        s_u = s if which == 0 else rf.L - s
                        uy = e_thr + slope * s_u + lt[2]
                        el = math.degrees(math.atan2(ey - uy, math.hypot(ex - lt[0], ez - lt[1])))
                        white += el > lt[5]
                    seen.append(white)
                # 2-8 km must read 2 / 2. At 1 km an uphill runway (LTFM north ends land up a ~0.9 % slope) lifts the
                # unit at THR + 330 m ~3 m above the THR and the path reads 1 white (slightly low): reported, not failed
                # (the PAPI distance is not corrected for runway slope; pre-existing, see docs/map/havalimani-denetim.md)
                note = f'  (1 km: {seen[0]} white, runway slope {slope * 100:+.2f} %)' if seen[0] != 2 else ''
                check(all(w == 2 for w in seen[1:]) and (seen[0] == 2 or slope > 0.005),
                      f'{icao} {end["ident"]} on its {gs} deg path 1/2/4/8 km out: white units {seen}{note}')
        if icao == 'LTBA':
            thr = next(e for r in ap.apt['runways'] for e in r['ends'] if e['ident'] == '23')

            def dist(x, z):
                return math.hypot(x - thr['x'], z - thr['z'])
            st = [dist(s['x'] + ap.origin[0], s['z'] + ap.origin[1]) for a in ap.als for s in a['stations']]
            far = max(d for d in st if d < 1000)
            fl = sorted(round(dist(lt[0], lt[1])) for lt in ap.lights if lt[3] == B.L_SFL and dist(lt[0], lt[1]) < 1000)
            check(cfg['ends']['23'].get('als') == 'ALSF2' and abs(far - 1300 * FT) < 1 and fl == [305, 335, 366, 396],
                  f'LTBA 23 ALS {cfg["ends"]["23"].get("als")} last station {far:.0f} m, flashers {fl} m')
        if icao == 'LTFM':
            for rid in ('16L/34R', '17R/35L'):
                r = next(r for r in ap.apt['runways'] if r['id'] == rid)
                rf = RunwayFrame(r)
                n = 0
                for lt in ap.lights:
                    if lt[3] in (B.L_CL_W, B.L_CL_R, B.L_TDZ):
                        s, t = rf.st(lt[0], lt[1])
                        n += abs(t) < 15 and 0 < s < rf.L
                check(n == 0, f'LTFM {rid} centreline / TDZ lights: {n}')
        if icao == 'LTFJ':
            check(not cfg['ends']['24R'].get('tdz'), 'LTFJ 24R no TDZ')
    print('all checks passed' if not fails else f'{len(fails)} failed')
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    main()
