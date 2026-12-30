"""New-feature fields (src/core/flight-stats.js: livery, fuel mode, flares, smoke, cockpit share, crash context) in
tools/analytics/report.py against synthetic CloudFront access-log lines: the per-session rows (forged values folded
away), the text section, the day records (additive, JSON round trip, records from before the fields) and the dashboard
snapshot rules of the ingest contract v1. Run by tests/analytics-report.test.mjs (npm test); boto3 is stubbed."""
import contextlib
import datetime as dt
import gzip
import io
import json
import re
import sys
import tempfile
import types
import unittest
from pathlib import Path
from urllib.parse import urlencode

sys.modules.setdefault('boto3', types.ModuleType('boto3'))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import report as R  # noqa: E402

FIELDS = ['date', 'time', 'x-edge-location', 'sc-bytes', 'c-ip', 'cs-method', 'cs(Host)', 'cs-uri-stem', 'sc-status', 'cs(Referer)',
          'cs(User-Agent)', 'cs-uri-query', 'cs(Cookie)', 'x-edge-result-type', 'x-edge-request-id', 'x-host-header', 'cs-protocol',
          'cs-bytes', 'time-taken', 'x-forwarded-for']
UA_MAC = 'Mozilla/5.0%20(Macintosh;%20Intel%20Mac%20OS%20X%2010_15_7)%20AppleWebKit/537.36%20(KHTML,%20like%20Gecko)%20Chrome/131.0.0.0%20Safari/537.36'
UA_WIN = 'Mozilla/5.0%20(Windows%20NT%2010.0;%20Win64;%20x64)%20AppleWebKit/537.36%20(KHTML,%20like%20Gecko)%20Chrome/131.0.0.0%20Safari/537.36'
UA_IPHONE = 'Mozilla/5.0%20(iPhone;%20CPU%20iPhone%20OS%2018_0%20like%20Mac%20OS%20X)%20AppleWebKit/605.1.15%20(KHTML,%20like%20Gecko)%20Version/18.0%20Mobile/15E148%20Safari/604.1'
UA_TEST = 'Mozilla/5.0%20HeadlessChrome/131.0.0.0'
DAY = dt.date(2026, 12, 5)
rows_out, results = [], []


def check(name, ok, detail=''):
    results.append((name, bool(ok), detail))


def line(at, ip, ua, uri, q=None):
    vals = {'date': at.strftime('%Y-%m-%d'), 'time': at.strftime('%H:%M:%S'), 'x-edge-location': 'IST50-P1', 'sc-bytes': '500', 'c-ip': ip,
            'cs-method': 'GET', 'cs(Host)': 'x.cloudfront.net', 'cs-uri-stem': uri, 'sc-status': '204' if uri == '/_e' else '200',
            'cs(Referer)': '-', 'cs(User-Agent)': ua, 'cs-uri-query': urlencode(q) if q else '-', 'cs(Cookie)': '-',
            'x-edge-result-type': 'Miss', 'x-edge-request-id': 'id', 'x-host-header': 'game.example', 'cs-protocol': 'https',
            'cs-bytes': '100', 'time-taken': '0.001', 'x-forwarded-for': '-'}
    rows_out.append('\t'.join(vals[f] for f in FIELDS))


def at(h, m=0, s=0):   # Türkiye time on DAY → UTC
    return dt.datetime(DAY.year, DAY.month, DAY.day, h, m, s, tzinfo=R.IST).astimezone(dt.timezone.utc)


def session(ip, ua, sid, t0, fly, events):
    """events: [(seconds after t0, {beacon fields})]; n counts like the client."""
    line(t0, ip, ua, '/')
    n = 0

    def b(when, **q):
        nonlocal n
        line(when, ip, ua, '/_e', {'s': sid, 'n': str(n), 'm': '0.1', 'v': 'test', **q})
        n += 1
    b(t0, t='open', w='1440', h='900', q='high', dc='desktop/mac/apple-pro')
    b(t0 + dt.timedelta(seconds=5), t='fly', sp='KSFO-28R', lt='3.2', q='high', **fly)
    for s, q in events:
        b(t0 + dt.timedelta(seconds=s), **q)


# F-16 SoloTürk, limited flares, real fuel: 2 flights, one crash (stall, phase man, stall warning, 7.2 g), salvos 4 / 0
session('10.0.0.1', UA_MAC, 'a1', at(10), {'ac': 'f16', 'lv': 'soloturk', 'fu': 'r', 'fm': 'l'},
        [(30, {'t': 'takeoff', 'ac': 'f16'}), (200, {'t': 'crash', 'ac': 'f16', 'r': 'stall', 'ph': 'man', 'stw': '1', 'gx': '7.2', 'fs': '4', 'smk': '1', 'ck': '60'}),
         (400, {'t': 'end', 'a': '6', 'lv': 'soloturk', 'fu': 'r', 'fs': '4', 'smk': '1', 'ck': '55'})])
session('10.0.0.2', UA_MAC, 'a2', at(11), {'ac': 'f16', 'lv': 'soloturk', 'fu': 'r', 'fm': 'l'},
        [(30, {'t': 'takeoff'}), (300, {'t': 'land', 'rw': '1', 'fs': '0', 'smk': '0', 'ck': '0'})])
# A320neo standard, unlimited fuel, a hard-landing crash in the landing phase; a forged livery and cause; out of fuel
session('10.0.0.3', UA_MAC, 'b1', at(12), {'ac': 'a320neo', 'lv': 'std', 'fu': 'u'},
        [(30, {'t': 'takeoff'}), (500, {'t': 'crash', 'r': 'hard', 'ph': 'ldg', 'stw': '0', 'gx': '1.4', 'ck': '100'})])
session('10.0.0.4', UA_MAC, 'b2', at(13), {'ac': 'a320neo', 'lv': '<script>', 'fu': 'r'},
        [(30, {'t': 'takeoff'}), (900, {'t': 'crash', 'r': 'zzz', 'ph': 'bogus', 'gx': '99', 'fo': '1', 'ck': '400'})])
session('10.0.0.5', UA_MAC, 'b3', at(14), {'ac': 'a320neo', 'lv': 'std', 'fu': 'r', 'mi': 'm1'},
        [(30, {'t': 'takeoff'}), (900, {'t': 'land', 'fo': '1', 'ck': '20'})])
# Codex (aday-44): a resumed flight (rs=1, counted on its first page), a lost `fly` (end fallback, aircraft from hb),
# a forged aircraft id with an unknown fuel value
session('10.0.0.7', UA_MAC, 'rs', at(16), {'ac': 'f16', 'lv': 'std', 'fu': 'r', 'rs': '1'}, [(60, {'t': 'crash', 'r': 'stall'})])
session('10.0.0.8', UA_MAC, 'nofly', at(17), {'ac': 'b737', 'lv': 'std', 'fu': 'r'},
        [(60, {'t': 'hb', 'a': '1', 'ac': 'b737'}), (90, {'t': 'end', 'a': '1', 'lv': 'std', 'fu': 'r', 'mi': '1', 'ck': '10'})])
session('10.0.0.9', UA_MAC, 'forged', at(18), {'ac': 'x' * 40, 'lv': 'std', 'fu': 'zz'}, [])
rows_out[:] = [r for r in rows_out if not ('s=nofly' in r and 't=fly' in r)]   # (its `fly` was lost)
# an old build (no lv on fly): not in the feature tables
session('10.0.0.6', UA_MAC, 'old', at(15), {'ac': 'f16'}, [(60, {'t': 'crash', 'r': 'stall'})])

with tempfile.TemporaryDirectory() as tmp:
    folder = Path(tmp)
    with gzip.open(folder / 'E1.2026-12-05-10.a.gz', 'wt', encoding='utf-8') as f:
        f.write('#Version: 1.0\n#Fields: ' + ' '.join(FIELDS) + '\n' + '\n'.join(rows_out) + '\n')
    now = dt.datetime(2026, 12, 6, 12, tzinfo=dt.timezone.utc)
    d = R.load(folder, dt.datetime(2026, 12, 3, tzinfo=dt.timezone.utc), 'production', key_salt='test-salt', mine=set())

    rows = {f['sid']: f for f in R.feature_flights(d.beacons, d.visitors)}
    check('feature rows: only pages with lv (old build left out)', set(rows) == {'a1', 'a2', 'b1', 'b2', 'b3', 'nofly', 'forged', 'rs'}, list(rows))
    check('lost fly: the end fallback (livery, fuel, mission) and the aircraft from another beacon', rows['nofly']['ac'] == 'b737' and rows['nofly']['fu'] == 'r'
          and rows['nofly']['mi'] and rows['nofly']['ck'] == 10, rows['nofly'])
    check('resumed page: flagged, no summary of its own', rows['rs']['rs'] and rows['rs']['ck'] is None and len(rows['rs']['cr']) == 1, rows['rs'])
    check('forged aircraft id and fuel: other / ? in the feature rows, other in the sessions', rows['forged']['ac'] == 'other' and rows['forged']['fu'] == '?'
          and not any(s['aircraft'] and s['aircraft'] not in R.AIRCRAFT and s['aircraft'] != 'other' for s in d.real))
    check('median of 0.5 g bins: 1 and 9 g → 5.25, a 15 g value stays 15, odd count → the middle bin',
          R.gx_median({'2': 1, '18': 1}) == 5.25 and R.gx_median({'30': 1}) == 15.0 and R.gx_median({'2': 1, '4': 1, '30': 1}) == 2.25)
    check('summary from the last land / crash / end (end after the crash wins)', rows['a1']['ck'] == 55 and rows['a1']['fs'] == 4, rows['a1'])
    b2 = rows['b2']
    check('forged values: livery → other, cause → other, phase → ?, gx and ck clamped', b2['lv'] == 'other' and b2['cr'][0]['r'] == 'other'
          and b2['cr'][0]['ph'] == '?' and b2['cr'][0]['gx'] == 15 and b2['ck'] == 100, b2)

    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        R.report_features(d.beacons, d.visitors, lambda c, n=8: str(c.most_common(n)))
    txt = buf.getvalue()
    check('text report: the section with aircraft × livery and causes', 'Yeni özellikler' in txt and 'SoloTürk' in txt and 'stall 1' in txt, txt[:300])

    # how the assisted approaches ended (aa / rd / hn / eo of src/core/flight-stats.js): approaches, not events; players, not pages
    V = {**{f'v{i}': {'who': ''} for i in range(40)}, 'me': {'who': 'sen'}}
    crash, land = (lambda **q: {'t': 'crash', 'ac': 'f16', 'hn': '0', 'aa': 'final', 'rd': '0-2', **q}), (lambda **q: {'t': 'land', 'ac': 'f16', 'hn': '0', 'aa': '1', **q})
    minute = dt.timedelta(minutes=1)
    def said(pages, report=R.report_approach_crashes):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            report({f's{i}': [(now + k * minute * 2 if not isinstance(q, tuple) else now + q[0] * minute, q[1] if isinstance(q, tuple) else q, vid)
                                                 for k, q in enumerate(evs)] for i, (vid, evs) in enumerate(pages)}, V)
        return out.getvalue()
    each = lambda first, n, *evs: [(f'v{first + i}', list(evs)) for i in range(n)]
    pages = each(0, 6, crash(hn='l')) + each(6, 14, land()) + each(20, 5, crash(eo='a', aa='<b>', rd='<b>', hn='<b>')) + each(25, 5, land(eo='a', hn='s'))
    x = said(pages)
    check('approaches: stages, distance and hands of 11 crashes; forged codes say diğer', 'son yaklaşmada 6 · diğer 5' in x and '0-2 6 · diğer 5' in x
          and 'düşenlerde: gaz kolu 6 · diğer 5' in x and 'inenlerde: çubuğa ve gaza dokunulmamış 14 · çubuk 5' in x and '<b>' not in x, x)
    check('approaches by engines: 6 of 20 running, 5 of 10 all stopped, one stopped not written (none)', 'motorlar çalışıyor: 20 yaklaşma, %30 düştü' in x
          and 'bütün motorlar durmuş: 10 yaklaşma, %50 düştü' in x and 'bir motor' not in x and 'biteli' not in x, x)
    old = [(v, [{k: w for k, w in q.items() if k != 'hn'} for q in evs]) for v, evs in each(6, 30, land(), land(), land())]
    check('landings of the builds that do not tell crashes are left out', said(pages + old) == x, said(pages + old))
    y = said(each(0, 5, (0, land()), (.1, land()), (.4, crash(aa='rollout'))) + each(5, 5, (0, land()), (.2, land()), (3, land())))
    check('a touchdown, its bounce and a crash in the roll-out are one approach that crashed; the next approach is another', 'motorlar çalışıyor: 15 yaklaşma, %33 düştü' in y, y)
    y = said(each(0, 5, crash(aa='off')) + each(5, 15, land(aa='')) + each(20, 10, land()))
    check('ended before the impact or the touchdown: apart from the help flying', 'biteli 30 sn olmamış: 20 yaklaşma, %25 düştü' in y and 'motorlar çalışıyor: 10 yaklaşma, %0 düştü' in y, y)
    y = said(each(0, 5, crash()) + each(5, 3, crash(aa='in', eo='a')) + each(8, 6, land(eo='a')) + [('v0', [crash(aa='gate')] * 9)])
    check('fewer than 5 players: the code folded or left out, no share', 'hizalanırken' not in y and 'gidiyor' not in y and 'yaklaşmaya giderken' not in y
          and 'bütün motorlar durmuş: 9 yaklaşma, düşen ya da inen 5 kişiden az' in y, y)
    y = said(each(0, 6, crash(ac='uh60', aa='descend', rd='')) + each(6, 6, land(ac='uh60')))
    check('helicopters: no hands line (their lever is not looked at)', 'alçalırken (helikopter) 6' in y and 'kumanda' not in y and 'helikopter (askıda alçalma da sayılır): 12 yaklaşma, %50 düştü' in y and 'motorlar' not in y, y)
    y = said(each(0, 6, (0, crash()), (50 / 60, land())))
    check('a crash ends its approach: the landing 50 s later is another one', 'motorlar çalışıyor: 12 yaklaşma, %50 düştü' in y, y)
    y = said(each(0, 6, *[(k * .75, crash()) for k in range(6)]) + each(6, 6, land()))
    check('six crashes 45 s apart are six', 'motorlar çalışıyor: 42 yaklaşma, %86 düştü' in y, y)
    y = said(each(0, 6, (0, land(n='7')), (0, crash(n='6'))))
    check('the same second: the page\'s own order', 'motorlar çalışıyor: 12 yaklaşma, %50 düştü' in y, y)
    y = said(each(0, 6, (0, land()), (.75, crash(aa='in'))) + each(6, 6, (0, land()), (2 / 60, crash())))
    check('a landing and a crash on the next approach are two; a crash at the touchdown is the outcome', 'motorlar çalışıyor: 18 yaklaşma, %67 düştü' in y, y)
    y = said(each(0, 6, (0, land()), (25 / 60, crash(aa='off'))))
    check('an assisted landing, power up and a crash after the help had ended: the landing stays', 'motorlar çalışıyor: 6 yaklaşma, %0 düştü' in y and 'biteli 30 sn olmamış: 6 yaklaşma, %100 düştü' in y, y)
    y = said(each(0, 6, crash()) + each(6, 34, land(ac='uh60')))
    check('hover landings of the helicopter do not make the aeroplanes look good', 'motorlar çalışıyor: 6 yaklaşma, %100 düştü' in y and 'helikopter (askıda alçalma da sayılır): 34 yaklaşma, %0 düştü' in y, y)
    y = said(each(0, 6, crash(hn='sa')) + each(6, 6, land(hn='a')) + each(12, 6, land()))
    check('approaches the autopilot flew: apart', 'otopilot uçururken: 12 yaklaşma, %50 düştü' in y and 'motorlar çalışıyor: 6 yaklaşma, %0 düştü' in y, y)
    drops = lambda pages: said(pages, R.report_approach_drops)
    ev = lambda st, **q: {'t': 'assist', 'st': st, 'ac': 'f16', **q}
    y = drops(each(0, 6, ev('app', via='button'), ev('drop', aa='in', rd='5-15')) + each(6, 5, ev('off', via='chip', aa='final', rd='2-5')) + each(12, 6, ev('off', via='chip')) + each(20, 4, ev('drop', aa='out', rd='15+')))
    check('dropped approaches: the ✕ and the switch apart, with stage and distance; the switch outside an approach not', 'bırakılan yaklaşmalar: aşama: hizalanırken 6 · piste km: 5-15 6\n' in y and 'destekli uçuş: aşama: son yaklaşmada 5 · piste km: 2-5 5\n' in y and '10' not in y and '15+' not in y and 'uzaklaşırken' not in y, y)
    check('dropped approaches: fewer than 5 players, forged codes', not drops(each(0, 4, ev('drop', aa='in'), ev('drop', aa='in'))) and 'x<b>' not in drops(each(0, 6, ev('drop', aa='x<b>', rd='x<b>'))))
    y = said(each(0, 9, crash()) + each(20, 1, land()))
    check('one player on the other side of a share: no share', '10 yaklaşma, düşen ya da inen 5 kişiden az' in y and '%' not in y, y)
    check('nothing: one player with nine crashes, crashes without the help, our own flights', not said([('v1', [crash()] * 9)])
          and not said(each(0, 9, {'t': 'crash', 'r': 'stall'})) and not said([('me', [crash()])] * 9))

    payload, state = R.feed_snapshot(d, now)
    T = {t['id']: t for t in payload['tables']}
    check('snapshot: the six feature tables', all(k in T for k in ('feat_ac', 'feat_fuel', 'feat_flare', 'feat_smoke', 'feat_crash', 'feat_cockpit')), list(T))
    ac = {(r[0], r[1]): r for r in T['feat_ac']['rows']}
    f16 = ac[('F-16', 'SoloTürk')]
    check('Uçak × boya: F-16 SoloTürk 2 flights, 1 with a crash (50 %), cause stall', f16[2] == 2 and f16[3] == 1 and f16[4] == 50.0 and f16[8] == 'stall 1', f16)
    fu = {(r[0], r[1]): r for r in T['feat_fuel']['rows']}
    check('fuel: unlimited 1, real free flight 3 (+ the resumed page: its crash, no flight), unknown 1, missions 2 (1 fuel-out landing)',
          fu[('sınırsız', 'serbest uçuş')][2] == 1 and fu[('gerçekçi', 'serbest uçuş')][2] == 3 and fu[('gerçekçi', 'serbest uçuş')][4] == 3
          and fu[('bilinmiyor', 'serbest uçuş')][2] == 1 and fu[('gerçekçi', 'görev')][2] == 2 and fu[('gerçekçi', 'serbest uçuş')][5] == 1
          and fu[('gerçekçi', 'görev')][6] == 1, T['feat_fuel']['rows'])
    fl = T['feat_flare']['rows']
    check('flares: limited on desktop, 2 flights, 50 % fired, 4 salvos on average', fl == [['sınırlı', 'masaüstü', 2, 2, 50.0, 4.0]], fl)
    check('smoke: SoloTürk 2 reported, 50 % switched it on', T['feat_smoke']['rows'] == [['SoloTürk', 2, 50.0]], T['feat_smoke']['rows'])
    cr = {r[0]: r for r in T['feat_crash']['rows']}
    cols = T['feat_crash']['columns']
    check('crash context: 4 crashes (one on a resumed page); stall warning share of crashes with the field (1 of 2); manoeuvre 1/4',
          cr['Tümü'][1] == 4 and cr['Tümü'][cols.index('Stall uyarısı (%)')] == 50.0 and cr['Tümü'][cols.index('manevra (%)')] == 25.0, cr['Tümü'])
    std16 = ac[('F-16', 'Standart')]
    check('Uçak × boya: a crash on a resumed page counts, its flight and crashed flight do not (its first page has them)', std16[2] == 0 and std16[3] == 0 and std16[5] == 1, std16)
    check('assisted-flight funnel and hourly flights: a resumed page is no second flight', not any(f['sid'] == 'rs' for fl in R.assist_flights(d.beacons, d.visitors).values() for f in fl)
          and sum(c['fly'] for c in R.hourly_counts(d.beacons, d.visitors, d.requests).c.values()) == 7)   # (a1 a2 b1 b2 b3 old forged)
    ck = {r[0]: r for r in T['feat_cockpit']['rows']}
    check('cockpit: F-16 mean (55 + 0) / 2, half or more in the cockpit 50 %', ck['F-16'][1] == 2 and ck['F-16'][2] == 27.5 and ck['F-16'][3] == 50.0, ck['F-16'])
    acrow = {r[0] for r in T['aircraft']['rows']}
    check('the existing Uçaklar table: the forged id folded into "diğer"', 'diğer' in acrow and not any(len(str(x)) > 20 for x in acrow), acrow)
    state2 = json.loads(gzip.decompress(R.dump_state(state)))
    state2['days']['2026-12-03'] = {'c': {'ses': 1, 'fl': 1, 'act': 3, 'min': 3.0, 'ac': {'<b>forged</b>': [1, 3]}, 'mp': {'sf': [1, 3]}, 'pf': {'desktop/macOS': [1, 3]},
                                          'ev': {}, 'as': {}, 'ret': {}, 'api': {}}, 'p': {'zz': {'f': 1, 'ac': ['<b>forged</b>']}}, 'final': True}   # (stored before the fold)
    p3 = R.build_payload(state2['days'], now)
    check('a stored record with a forged aircraft id: folded at build time', all('<b>' not in json.dumps(t, ensure_ascii=False) for t in p3['tables']))
    del state2['days']['2026-12-03']
    state2['days']['2026-12-04'] = {'c': {'ses': 1, 'fl': 1, 'act': 3, 'min': 3.0, 'ac': {'f16': [1, 3]}, 'mp': {'sf': [1, 3]}, 'pf': {'desktop/macOS': [1, 3]},
                                          'ev': {}, 'as': {}, 'ret': {}, 'api': {}}, 'p': {}, 'final': True}   # (before the feature fields)
    p2 = {t['id']: t for t in R.build_payload(state2['days'], now)['tables']}
    bad = [(k, T[k]['rows'], p2[k]['rows']) for k in T if k.startswith('feat_') and p2[k]['rows'] != T[k]['rows']]
    check('JSON round trip and a record without feat give the same feature tables', not bad, bad)
    ok_types = all(c is None or isinstance(c, (bool, int, float)) or (isinstance(c, str) and len(c) <= 500) for t in payload['tables'] for r in t['rows'] for c in r)
    check('ingest contract: tabs, row widths, cell types, unique ids, ≤ 50 tables',
          all(t['tab'] in ('genel', 'saatlik', 'gunluk', 'haftalik', 'toplam') for t in payload['tables'])
          and all(len(r) == len(t['columns']) for t in payload['tables'] for r in t['rows']) and ok_types
          and len({t['id'] for t in payload['tables']}) == len(payload['tables']) <= 50)

# only old beacons: no feature tables, no section
rows_out.clear()
session('10.0.1.1', UA_MAC, 'o1', at(10), {'ac': 'f16'}, [(60, {'t': 'crash', 'r': 'stall'})])
with tempfile.TemporaryDirectory() as tmp:
    folder = Path(tmp)
    with gzip.open(folder / 'E1.2026-12-05-10.a.gz', 'wt', encoding='utf-8') as f:
        f.write('#Version: 1.0\n#Fields: ' + ' '.join(FIELDS) + '\n' + '\n'.join(rows_out) + '\n')
    d = R.load(folder, dt.datetime(2026, 12, 3, tzinfo=dt.timezone.utc), 'production', key_salt='test-salt', mine=set())
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        R.report_features(d.beacons, d.visitors, None)
    payload, _ = R.feed_snapshot(d, dt.datetime(2026, 12, 6, 12, tzinfo=dt.timezone.utc))
    check('only old beacons: no feature section and no feature tables', buf.getvalue() == '' and not any(t['id'].startswith('feat_') for t in payload['tables']))

# the report's fixed lists follow the game's: every aircraft the game can fly, and the F-4E 2020's paints
ids = re.findall(r"'(\w+)'", re.search(r'AIRCRAFT_IDS = \[(.*?)\]', (R.ROOT / 'src/sim/schema.js').read_text(encoding='utf-8')).group(1))
check('every aircraft of the game has a name in the report', len(ids) >= 9 and all(R.known_ac(a) == a and R.ac_name(a) != a for a in ids),
      [a for a in ids if a not in R.AIRCRAFT])
paints = ['panterler', '50yil', 'ataturk', '60yil', 'nato70', 'panter', 'kamuflaj']
visitor = {'v': {'who': '', 'system': 'macOS'}}
seen = [R.feature_flights({p: [(dt.datetime(2026, 12, 22, tzinfo=dt.timezone.utc), {'t': 'fly', 'ac': 'f4', 'lv': p, 'fu': 'r'}, 'v')]}, visitor)[0] for p in paints + ['yok']]
check('F-4E 2020 paints: each its own row, an unknown one other', [(f['ac'], f['lv']) for f in seen] == [('f4', p) for p in paints] + [('f4', 'other')]
      and len({R.LIVERY_TR[p] for p in paints}) == 7, [f['lv'] for f in seen])
# the F-16C's paints: each its own row
paints16 = ['kaplan2016', 'ayyildiz', 'soloturkgri', 'gri', 'kaplan2014', 'kaplan2014mavi', 'atmaca']
seen = [R.feature_flights({p: [(dt.datetime(2026, 12, 22, tzinfo=dt.timezone.utc), {'t': 'fly', 'ac': 'f16', 'lv': p, 'fu': 'r'}, 'v')]},
                          {'v': {'who': '', 'system': 'macOS'}})[0]['lv'] for p in paints16]
check('F-16C paints: each its own row', seen == paints16 and len({R.LIVERY_TR[p] for p in paints16}) == 7, seen)

failed = 0
print('\n=== analytics report: new-feature fields ' + '=' * 40)
for name, ok, detail in results:
    failed += not ok
    print(f"{'PASS' if ok else 'FAIL'}  {name:<110} {'' if ok else detail}")
print(f'\n{len(results) - failed}/{len(results)} passed' + (f', {failed} FAILED' if failed else ''))
# This script is the gameplay report entry point used by tests/analytics-report.test.mjs.
legs = unittest.defaultTestLoader.loadTestsFromName('test_report_legs')
leg_result = unittest.TextTestRunner(verbosity=2).run(legs)
sys.exit(1 if failed or not leg_result.wasSuccessful() else 0)
