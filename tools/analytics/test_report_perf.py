"""Performance fields in tools/analytics/report.py (CONTRACTS-SF.md §11 "Performance fields") against synthetic CloudFront
access-log lines: old beacons (no performance fields) next to new ones (hb grids, pl, dev, gfx lost), the text report
section, the day records (additive, JSON round trip, records from before the fields) and the dashboard snapshot rules of
the private dashboard's ingest contract v1 (tabs, row widths, cell types, ≤ 50 tables, unique ids, < 2 MB).
Run by tests/analytics-report.test.mjs (npm test); needs no AWS: boto3 is stubbed (it is only used to download logs)."""
import contextlib
import datetime as dt
import gzip
import io
import json
import re
import sys
import tempfile
import types
from collections import defaultdict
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


def session(ip, ua, sid, t0, opn, minutes, hb_extra=None, pl=None, dev=None, lost=False):
    line(t0, ip, ua, '/')
    n = 0

    def b(when, **q):
        nonlocal n
        line(when, ip, ua, '/_e', {'s': sid, 'n': str(n), 'm': '0.1', 'v': 'test', **q})
        n += 1
    b(t0, t='open', **opn)
    b(t0 + dt.timedelta(seconds=5), t='fly', ac='f16', sp='KSFO-28R', lt='3.2', q=opn.get('q', 'high'))
    for i in range(minutes):
        b(t0 + dt.timedelta(minutes=i + 1), t='hb', a=str(i + 1), ac='f16', fps='58', cap='0', pr='1.00', vw='e', **(hb_extra or {}))
    if pl:
        b(t0 + dt.timedelta(seconds=40), t='pl', **pl)
    if dev:
        b(t0 + dt.timedelta(seconds=30), t='dev', **dev)
    if lost:
        b(t0 + dt.timedelta(minutes=minutes, seconds=10), t='gfx', ev='lost', q='high')
    b(t0 + dt.timedelta(minutes=minutes, seconds=20), t='end', a=str(minutes))


HB = {'fh': '0.0.3000.20.0.0.0.0.0.10.5', 'fr': '3000.20.10.5', 'hs': '1500.1500.20', 'hr': '0.0.400.2600.30', 'hg': '0.0.0.16.60.29.2',
      'j50': '15', 'j100': '5', 'gb': '4', 'jc': '2.1.12', 'sm': '0.71', 'rm': '2.47', 'dcl': '444', 'tri': '2733', 'md': '58.0.0',
      'q': 'high', 'sw': '1', 'hz': '60', 'ub': '50', 'mpx': '1.25', 'prg': '65', 'geo': '829', 'tx': '411', 'gm': '1240', 'hp': '290',
      'sq': '8.0', 'cp': '28.2'}
PL = {'lw': '0.9', 'la': '0.1', 'lp': '1.1', 'lt': '2.1', 'h30': '3', 'm30': '83', 'pg': '4', 'p0': '58', 'q': 'high', 'gk': 'gl', 'bt': '75', 'ch': '1'}
DEV = {'mt': '16', 'ct': 'bpreav', 'tq': '1', 'psc': '1', 'cbf': '1', 'hc': '9+', 'dm': '8', 'net': '4g', 'dl': '1-10', 'pso': '1', 'gk': 'gl',
       'wg': '1', 'wa': '1', 'wv': 'apple', 'war': 'metal-3', 'wf': 'tbeahfsdr', 'wcf': 'b', 'wd': '1'}
OPEN_MAC = {'w': '1440', 'h': '900', 'dpr': '2.00', 'q': 'high', 'gpu': 'Apple M4 Max', 'dc': 'desktop/mac/apple-pro'}
OPEN_WIN = {'w': '1920', 'h': '1080', 'dpr': '1.00', 'q': 'low', 'gpu': 'Intel UHD Graphics 620', 'dc': 'desktop/windows/integrated'}

# 6 Mac players with every new field (30 minutes each), 1 with a context loss; 3 Windows iGPU players without WebGPU;
# 2 old-build pages (no performance fields, no dc); a headless test browser (left out)
for i in range(6):
    session(f'10.0.0.{i}', UA_MAC, f'mac{i}', at(10 + i), OPEN_MAC, 30, HB, PL, DEV, lost=(i == 0))
for i in range(3):
    session(f'10.0.1.{i}', UA_WIN, f'win{i}', at(12, 10 * i), OPEN_WIN, 25, {**HB, 'fh': '0.0.100.200.300.400.500.300.200.100.50.10', 'hg': ''},
            {**PL, 'lt': '14.5', 'gk': 'none'}, {**DEV, 'wg': '0', 'wa': '', 'wv': '', 'war': '', 'wf': '', 'wd': '', 'tq': '0'})
for i in range(2):
    session(f'10.0.2.{i}', UA_IPHONE, f'old{i}', at(15, 5 * i), {'w': '390', 'h': '844', 'q': 'low', 'gpu': 'Apple GPU'}, 5)
session('10.0.3.1', UA_TEST, 'headless', at(16), OPEN_MAC, 30, HB, PL, DEV)

with tempfile.TemporaryDirectory() as tmp:
    folder = Path(tmp)
    with gzip.open(folder / 'E1.2026-12-05-10.a.gz', 'wt', encoding='utf-8') as f:
        f.write('#Version: 1.0\n#Fields: ' + ' '.join(FIELDS) + '\n' + '\n'.join(rows_out) + '\n')
    since = dt.datetime(2026, 12, 3, tzinfo=dt.timezone.utc)
    now = dt.datetime(2026, 12, 6, 12, tzinfo=dt.timezone.utc)
    d = R.load(folder, since, 'production', key_salt='test-salt', mine=set())

    # text report
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        R.report_perf(d.beacons, d.visitors)
    text = buf.getvalue()
    check('text report: "Performans" section with both device classes, load stages and WebGPU groups',
          'Performans' in text and 'apple-pro' in text and 'integrated' in text and 'WebGPU hazırlığı' in text and 'dünya ' in text and 'ilk kare ' in text, text[:300])
    check('text report: the headless test browser is left out (6 Mac pages in the WebGPU table)',
          re.search(r'macOS · Apple M Pro/Max/Ultra\s+6\s', text) is not None, text.split('WebGPU')[-1][:200])

    pf, wg, env = R.perf_tables(R.perf_events(d.beacons, d.visitors))
    mac = R.perf_row(pf['desktop/apple-pro'])
    check('grids are summed over minutes: 180 Mac minutes, p50 inside the 12–17 ms bin, p99 in the 17–20 ms bin',
          mac['min'] == 180 and 12 < mac['f50'] <= 17 and 17 < mac['f99'] <= 20, f"{mac['min']} {mac['f50']} {mac['f99']}")
    check('long frames per minute of drawn flight time (md), late share, GPU p95 from the timer grid, context loss counted',
          mac['j50m'] == round(15 * 60 / 58, 2) and mac['late'] == round(100 * 35 / 3035, 1) and 4 < mac['g95'] <= 6 and pf['desktop/apple-pro']['lost'] == 1,
          f"{mac['j50m']} {mac['late']} {mac['g95']}")
    win = R.perf_row(pf['desktop/integrated'])
    check('a class without GPU timer queries has no GPU ms; its load p50 comes from pl', win['g50'] is None and 12 < win['lt'] <= 20, f"{win['g50']} {win['lt']}")
    check('WebGPU flags per group (pages): Mac all, Windows none', wg['macOS · Apple M Pro/Max/Ultra']['wa'] == 6 and wg['Windows · Intel UHD / HD']['wg'] == 0
          and wg['Windows · Intel UHD / HD']['n'] == 3, json.dumps(wg, default=list)[:200])
    check('old beacons (no performance fields) form no class of their own', not any(k.startswith('phone/') for k in pf), list(pf))
    check('environment counters: battery bucket, charging, network', env.get('pil 75–100 %') == 9 and env.get('şarjda') == 9 and env.get('ağ: 4g') == 9, dict(env))

    # day records, JSON round trip, a record from before the fields, the dashboard snapshot
    payload, state = R.feed_snapshot(d, now)
    rec = state['days'][DAY.isoformat()]
    check('day record: perf per class and wg per group', set(rec['c']['perf']) == {'desktop/apple-pro', 'desktop/integrated'} and rec['c']['wg']['macOS · Apple M Pro/Max/Ultra']['n'] == 6)
    state2 = json.loads(R.dump_state(state) and gzip.decompress(R.dump_state(state)))
    state2['days']['2026-12-04'] = {'c': {'ses': 1, 'fl': 1, 'act': 3, 'min': 3.0, 'ac': {'f16': [1, 3]}, 'mp': {'sf': [1, 3]}, 'pf': {'desktop/macOS': [1, 3]},
                                          'ev': {}, 'as': {}, 'ret': {}, 'api': {}}, 'p': {'abcdef': {'f': 1, 'pv': ['desktop/macOS']}}, 'final': True}   # (written before the performance fields)
    p2 = R.build_payload(state2['days'], now)
    t1 = {t['id']: t for t in payload['tables']}
    t2 = {t['id']: t for t in p2['tables']}
    check('builds that do not say what the GPU memory is made of: no line, no table', 'nelerden oluşuyor' not in text and 'perf_memory' not in t1)
    check('snapshot: the five performance tables', all(k in t1 for k in ('perf_device', 'perf_frames', 'perf_load', 'webgpu', 'perf_daily')), list(t1))
    check('records before the fields and the JSON round trip give the same performance tables',
          all(t1[k]['rows'] == t2[k]['rows'] for k in ('perf_device', 'perf_frames', 'perf_load', 'webgpu', 'perf_daily')))
    dev_rows = {r[0]: r for r in t1['perf_device']['rows']}
    check('perf_device: Tümü row sums every class (255 minutes); context loss per 100 flights', dev_rows['Tümü'][1] == 255
          and dev_rows['masaüstü · apple-pro'][19] == round(100 / 6, 1), json.dumps(dev_rows['Tümü']))
    wg_rows = {r[0]: r for r in t1['webgpu']['rows']}
    check('webgpu: persons row (9 people, 6 with an adapter), small groups folded into "diğer"', wg_rows['Tümü (kişi)'][1] == 9
          and wg_rows['Tümü (kişi)'][3] == round(100 * 6 / 9, 1) and any(k.startswith('diğer') for k in wg_rows), list(wg_rows))
    ok_types = all(c is None or isinstance(c, (bool, int, float)) or (isinstance(c, str) and len(c) <= 500)
                   for t in payload['tables'] for r in t['rows'] for c in r)
    check('ingest contract: tabs, row widths, cell types, unique ids, ≤ 50 tables, < 2 MB',
          all(t['tab'] in ('genel', 'saatlik', 'gunluk', 'haftalik', 'toplam') for t in payload['tables'])
          and all(len(r) == len(t['columns']) for t in payload['tables'] for r in t['rows']) and ok_types
          and len({t['id'] for t in payload['tables']}) == len(payload['tables']) <= 50 and len(R.dump_payload(payload).encode()) < 2_000_000)

# builds since 22 Dec 2026: stutter details, page health, crash places, dogfight rounds; next to pages of an older build
rows_out.clear()
NEW = {**HB, 'jc': '2.0.1.4.1.6.6', 'fz': '1', 'fzm': '2', 'fzc': '0.0.0.0.0.0.1', 'sc': '600.1200.1200.0.600', 'sl': '6.240.12.0.60', 'il': '3.1', 'lk': '50', 'prn': '0.6', 'dof': '3', 'md': '60.0.0'}
session('10.1.0.1', UA_WIN, 'new1', at(10), OPEN_WIN, 20, NEW, {**PL, 'js': '0.8', 'mb': '60'})
session('10.1.0.2', UA_WIN, 'mid1', at(11), OPEN_WIN, 20, HB, PL)
UA, IP = UA_WIN, '10.1.0.1'
for i, q in enumerate(({'t': 'open', **OPEN_WIN}, {'t': 'dead', 'prev': 'new1', 'after': '900', 'pv': 'test'}, {'t': 'dead', 'prev': 'gone', 'after': '9', 'bg': '1'},
                       {'t': 'err', 'e': 'x is undefined'}, {'t': 'err', 'e': 'y', 'x': 'foreign'}, {'t': 'ld', 'ph': 'world', 'sec': '12'},
                       {'t': 'crash', 'ac': 'f16', 'r': 'dive', 'ap': 'LTFJ', 'ad': '15+'}, {'t': 'duel', 'st': 'start', 'lv': 'easy', 'ar': 'ist'},
                       {'t': 'ap', 'st': 'off', 'why': 'pilot', 'md': 'hdg', 'sec': '42', 'dv': '2', 'dh': '1'}, {'t': 'ap', 'st': 'unstable'},
                       {'t': 'refuel', 'st': 'start', 'ac': 'f16'}, {'t': 'refuel', 'st': 'contact', 'ac': 'f16', 'as': '1', 'sec': '95'}, {'t': 'refuel', 'st': 'end', 'ac': 'f16', 'why': 'full', 'as': '0', 'sec': '180', 'cn': '2', 'lo': '1'},
                       {'t': 'duel', 'st': 'win', 'lv': 'easy', 'ar': 'ist', 'sec': '95'}, {'t': 'end', 'mo': 'load', 'ts': 'throttle', 'gt': '40', 'thr': '25'})):
    line(at(12, i), IP, UA, '/_e', {'s': 'new2', 'n': str(i), 'm': '0.1', 'v': 'test', **q})
with tempfile.TemporaryDirectory() as tmp:
    folder = Path(tmp)
    with gzip.open(folder / 'E1.2026-12-05-16.a.gz', 'wt', encoding='utf-8') as f:
        f.write('#Version: 1.0\n#Fields: ' + ' '.join(FIELDS) + '\n' + '\n'.join(rows_out) + '\n')
    d = R.load(folder, dt.datetime(2026, 12, 3, tzinfo=dt.timezone.utc), 'production', key_salt='test-salt', mine=set())
    top = lambda c, n=8: ' · '.join(f'{k} {v}' for k, v in c.most_common(n)) or '-'
    pf, _, _ = R.perf_tables(R.perf_events(d.beacons, d.visitors))
    r = R.perf_row(pf['desktop/integrated'])
    check('stutter details: 20 new + 20 old minutes → causes, freezes per hour, lock, late frames by scene, late keys',
          r['jc'] == [R.share(x, 700) for x in (80, 20, 260, 80, 20, 120, 120, 0)] and round(r['fzh'], 1) == 30.5 and 25 <= r['lk'] <= 26
          and r['scl'] == [1.0, 20.0, 1.0, None, 10.0] and r['dof'] == [50.0, 50.0] and 20 <= r['il10'] <= 21, json.dumps({k: r[k] for k in ('jc', 'fzh', 'lk', 'scl', 'dof', 'il10')}))
    check('30 fps minutes: held by the game (lock share, or the page also flew at 60), chosen by the player, or unknown in old builds',
          [R.cap_reason(*x) for x in (({'cap': '30', 'sc': '1', 'lk': '80'}, 'integrated', {'30'}), ({'cap': '30', 'sc': '1'}, 'integrated', {'30'}), ({'cap': '30'}, 'low', {'30'}),
                                      ({'cap': '30'}, 'integrated', {'30', '60'}), ({'cap': '30'}, 'integrated', {'30'}))] == ['held', 'chosen', 'chosen', 'held', '?'])
    a, b = R.new_perf(), R.new_perf()
    R.perf_add_hb(a, {'fz': '2', 'fzc': '1.0.0.0.0.1'}); R.perf_add_hb(b, {'fz': '1', 'fzc': '0.0.0.0.0.1'}); R.perf_add_hb(b, {'fz': '1', 'j50': 'inf', 'gb': 'nan', 'lk': 'inf', 'jc': '²', 'fzc': '².' + '1' * 5000 + '.x'})
    m = R.perf_merge(a, b)
    check('freeze causes of two days add up; forged ones count as none and stop nothing', m['fz'] == 4 and m['fzc'][:6] == [1, 0, 0, 0, 0, 2] and not sum(m['jc']), str((m['fz'], m['fzc'], m['jc'])))
    h = R.health(d.beacons, d.visitors)
    check('page health: a death joined with its page (last memory), one unknown; errors per build without foreign ones; left while loading',
          h['dead'] == [{'cls': 'desktop/integrated', 'min': 0.1, 'last': 'end', 'gm': 1240.0, 'gs': None, 'hp': 290.0, 'ac': 'f16'}] and h['dead_lost'] == 1 and h['dead_bg'] == 1 and h['err']['test'] == [2, 1, 1]
          and h['ld'] == [('world', 12.0)] and h['cap'] == [40, 20] and h['cap30'] == {'held': 20} and h['gt'] == [(40.0, 25)] and h['mo'] == {'load': 1} and h['ts'] == {'throttle': 1}, json.dumps(h, default=str))
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        R.report_perf(d.beacons, d.visitors); R.report_perf_by(d.beacons, d.visitors); R.report_health(d.beacons, d.visitors, top); R.report_places(d.beacons, d.visitors, top)
    text = buf.getvalue()
    check('text report: stutter, by aircraft / map / build, health, crash places and dogfight lines',
          all(x in text for x in ('Takılma ayrıntısı', '(en uzun 2 sn+; GPU 20)', 'Uçak F-16', 'Harita sf', 'Sürüm test', 'Sayfa sağlığı', 'Yüklenirken bırakılan sayfa: 1', 'Kaza yerleri', 'LTFJ 15+', 'Çaylak 1 tur (kazanan', 'Otopilot: 1 kullanım, medyan 42 sn', 'oturmayan yaklaşma 1', 'pilot kapattı 1', 'Yakıt ikmali: 1 kişi, 1 çağrı, bağlanan %100 (medyan 95 sn) · elle uçan %100 · kopan bağlantı 1', 'Nasıl bitti: 5 kişiden az', 'hız: hedefte %0, üstünde %0, çok üstünde %100')), text[-900:])
    # paints and places (src/core/flight-log.js): pairs, full stops and touch-and-goes, places in people, forged values, small groups
    def trips(*pages):
        out, now = io.StringIO(), dt.datetime(2026, 12, 25, tzinfo=dt.timezone.utc)
        with contextlib.redirect_stdout(out):
            R.report_trips({f's{i}': [(now, {'n': str(n), **q}, f'v{i}') for n, q in enumerate(evs)][::-1] for i, evs in enumerate(pages)}, defaultdict(lambda: {'who': ''}))
        return out.getvalue()
    fly = lambda lv='soloturk', **q: {'t': 'fly', 'ac': 'f16', 'lv': lv, **q}
    end = {'t': 'end', 'km': '50-150', 'air': '5-15', 'mxa': '10-20', 'mxs': '400-600', 'fe': 's', 'ap': 'LTFJ', 'ad': '0-2', 'vp': 'LTFM.istanbul.bogazici', 'ub': 'bogazici'}
    up, down, stop = {'t': 'takeoff', 'ap': 'LTFM', 'rwy': '35L'}, {'t': 'land', 'ap': 'LTFJ', 'rwy': '06', 'fr': 'LTFM'}, {'t': 'stop', 'ap': 'LTFJ', 'rwy': '06'}
    x = trips(*[[fly(lp='f16.soloturk_f16.ataturk'), up, down, up, {**down, 'fr': ''}, stop, end, end]] * 6, *[[fly('std'), up, down, {**stop, 'go': '1'}, {**down, 'ap': 'LTBA', 'rwy': None, 'ad': '15+', 'fr': 'LTFJ'}, {**end, 'fe': 'r', 'ub': ''}]] * 5,
              *[[{'t': 'end', 'mo': 'menu', 'lp': 'f16.kaplan2014'}]] * 5, *[[fly('gri'), {**end, 'vp': 'KSFO', 'km': '0', 'fe': 'g'}]] * 4)
    check('paints and places: aircraft and paint, looked at but never flown, from where to where, stops, places, bridges, steps', all(y in x for y in (
        'Uçak ve boya: F-16 SoloTürk 6 kişi / 6 · F-16 Standart 5 kişi / 5\n', 'bakılan boya: F-16 Atatürk 6 kişi / 6 · F-16 SoloTürk 6 kişi / 6 · F-16 Kaplan 2014, kırmızı 5 kişi / 5\n', 'hiç uçmayan: F-16 Atatürk 6 kişi / 6 · F-16 Kaplan',
        'iniş: LTFM → LTFJ 11 kişi / 11 · LTFJ → meydan dışı 5 kişi / 5\n', 'İnişten sonra: tam durdu 6 · dokunup kalktı 5 · durmadan bitti 5\n', 'durulan meydan (5 km yakını da): LTFJ 6 kişi / 6\n',
        'yerler: 15 Temmuz Köprüsü 11 kişi / 11 · İstanbul 11 kişi / 11 · İstanbul Havalimanı (LTFM) 11 kişi / 11\n', 'köprüler: 15 Temmuz Köprüsü 10 kişi / 10\n', 'yol (km): kalanlar 15\n', 'bittiği yer: LTFJ 15 kişi / 15\n')) and 'KSFO' not in x and '192 Filo' not in x, x)
    x = trips(*[[fly('<b>', lp='<b>.<i>_f16.²_x_._f16.std'), {'t': 'land', 'ap': '<b>', 'ad': '9'}, {'t': 'stop', 'ap': '<i>'}, {'t': 'takeoff', 'ap': 'LTFM', 'ad': '<b>'}, {**end, 'km': '7', 'vp': '<b>..LTFM.LTFM', 'fe': '<b>', 'ap': 'x', 'air': '²'}]] * 5)
    check('paints and places: forged values are not shown and stop nothing', '<' not in x and '²' not in x and 'F-16 diğer 5 kişi' in x and '(LTFM) 5 kişi / 5\n' in x and 'None' not in x, x)
    x = trips(*[[fly(), {**down, 'fr': 'air'}, stop, end]] * 5, *[[fly(rs='1'), {**down, 'fr': 'air'}, stop, end]] * 5, *[[fly('std'), {**down, 'fr': 'x', 'ap': 'LTFM'}, {**stop, 'ap': 'LTFM'}, {'t': 'crash'}, {**end, 'ap': 'LTFM'}]])
    check('paints and places: the second page of a flight begins nowhere; one stop elsewhere is not to be had by subtraction', all(y in x for y in ('iniş: yazılmadı (gerisi 5 kişiden az)\n', 'tam durdu 11\n', 'yakını da): yazılmadı (gerisi 5 kişiden az)\n', 'Uçulan yol (km): 50-150 6\n')), x)
    x = trips(*[[fly(lp='f16.soloturk'), end]] * 2, *[[fly('std', lp='f16.soloturk'), end]] * 5, [{'t': 'fly', 'ac': 'f16'}])
    y = trips(*[[fly(), up, down, {**stop, 'go': '2'}, up, {'t': 'crash'}, end]] * 6, *[[fly('std'), down, end]] * 5)
    check('paints and places: R while still rolling is no full stop, and the later crash is not of that landing', 'İnişten sonra: durmadan yeniden başlattı 6 · durmadan bitti 5\n' in y and 'yakını da)' not in y, y)
    check('paints and places: who took the paint after all is no group to be had by subtraction', 'bakılan boya: F-16 SoloTürk 7 kişi / 7\n' in x and 'hiç uçmayan' not in x, x)
    # refuelling since 24 Dec 2026: fuel left, distance, fuel taken, asked in vain; next to an older build's call, forged values, a small group
    def refuel(*pages):
        out, now = io.StringIO(), dt.datetime(2026, 12, 25, tzinfo=dt.timezone.utc)
        with contextlib.redirect_stdout(out):
            R.report_refuel({f's{i}': [(now, {'t': 'refuel', 'ac': 'f16', **q}, f'v{i}') for q in evs] for i, evs in enumerate(pages)}, defaultdict(lambda: {'who': ''}), top)
        return out.getvalue()
    call = lambda fl, dk='5-10', tk='60': [{'st': 'start', 'fu': 'r', 'fl': fl, 'dk': dk}, {'st': 'contact', 'as': '1', 'sec': '90'}, {'st': 'end', 'why': 'full', 'as': '1', 'cn': '1', 'lo': '0', 'tk': tk}]
    x = refuel(*[call('10')] * 6, *[call('90', tk='0')] * 5, *[call('50', '20+')] * 2, call('<b>', '7', '101'), [{'st': 'start'}], *[[{'st': 'start', 'fu': 'u', 'dk': '20+'}]] * 5,
               *[[{'st': 'no', 'why': 'ac'}]] * 7, *[[{'st': 'no', 'why': 'ground'}, {'st': 'no', 'why': 'mission'}]] * 5, *[[{'st': 'no', 'why': 'wait'}]] * 3, *[[{'st': 'no', 'why': 'load'}]] * 5, *[[{'st': 'no', 'why': '<b>'}]] * 2, *[[{'st': 'end', 'why': 'quit', 'as': '1', 'cn': '0', 'lo': '0', 'tk': '0'}]] * 5)
    check('refuelling: calls of every build, the fuel left and taken and the distance where they are told, asked in vain apart',
          all(y in x for y in ('20 kişi, 20 çağrı (5 sınırsız yakıtla, prova), bağlanan %70', 'bitti: depo doldu 14 · iptal 5\n', 'kalan yakıt: %0–20 6 · kalanlar 7\n', 'km: 5-10 11 · 20+ 7\n', 'aldığı yakıt: %0–20 5 · %50–80 8\n',
                                'kez): uçak alamıyor 7 · yerde 5 · görevde 5 · yüklenemedi 5 · kalanlar 5\n')) and '<b>' not in x, x)
    x = refuel([*call('10') * 6, {'st': 'start', 'fu': 'u'}, {'st': 'no', 'why': 'load'}, {'st': 'no', 'why': 'ac'}], *[call('90')] * 5)
    check('refuelling: people are counted, not calls, and no group under five is named or left over', '6 kişi, 12 çağrı (5 kişiden azı sınırsız yakıtla, prova)' in x and 'kalan yakıt: kalanlar 11\n' in x and 'bir kez): 5 kişiden az\n' in x, x)
    forged = [{'st': 'start', 'fl': '²', 'dk': '5-10'}, {'st': 'start', 'fl': '0' * 5000}, {'st': 'contact', 'sec': 'inf'}, {'st': 'contact', 'sec': '-1'}, {'st': 'end', 'why': '<b>', 'cn': 'inf', 'lo': 'inf', 'tk': '²'}, {'st': 'end', 'lo': '1e300', 'cn': '1', 'tk': '1' * 5000}, {'st': 'end', 'lo': 'nan'}]
    x = refuel(*[forged] * 5)
    check('refuelling: forged values are not read and stop nothing', 'kopan bağlantı 0\n' in x and 'yakıt:' not in x and '<b>' not in x and 'inf' not in x, x)
    end = lambda **q: [{'st': 'start'}, {'st': 'end', 'as': '0', 'cn': '0', 'lo': '0', **q}]
    x = refuel(*[end(why='crash', nr='5-20', hr='100-500', hit='hull', vr='30-60')] * 6, *[end(why='quit', nr='0-5', hr='100-500', cn='2', lo='2', lr='left')] * 5, *[end(why='quit', nr='100-500', hr='2000+')] * 5,
               *[end(why='quit', nr='<b>', hr='²', lr='<i>', hit='x', vr='9')] * 5, [{'st': 'end', 'as': '1', 'why': 'quit', 'cn': '0', 'lo': '0', 'nr': '2000+'}])
    check('refuelling: from where players fly themselves, how near they come, why the boom lets go, what they hit and how fast',
          all(y in x for y in ('aldığında uzaklık (m): 100-500 11 · 2000+ 5\n', 'geldiği yer (m): 5-20 6 · 100-500 5\n', 'neden ayrıldı: sola kaydı 5\n', 'Tankere çarpan: gövdeye 6\n', 'hız farkı (kt): 30-60 6\n')) and '<' not in x, x)
    x = refuel([{'st': 'start'}, {'st': 'end', 'why': 'quit', 'as': '0', 'cn': '0', 'lo': '0'}])
    check('refuelling, only an older build: no empty lines', 'Yakıt ikmali: 1 kişi, 1 çağrı, bağlanan %0' in x and x.count('\n') == 3 and not refuel(), x)
    payload, _ = R.feed_snapshot(d, dt.datetime(2026, 12, 6, 12, tzinfo=dt.timezone.utc))
    tb = {x['id']: x for x in payload['tables']}
    check('snapshot: stutter table and eight causes, every row as wide as its columns', tb['perf_stutter']['rows'][0][2] == 30.51 and len(tb['perf_load']['columns']) == 17
          and all(len(x) == len(y['columns']) for y in payload['tables'] for x in y['rows']), json.dumps(tb['perf_stutter']['rows'][:1]))

# phones since 23 Dec 2026: parts of the step, processor class, places, the ten seconds before a graphics loss; two builds
rows_out.clear()
UA_ANDROID = 'Mozilla/5.0%20(Linux;%20Android%2014;%20K)%20AppleWebKit/537.36%20(KHTML,%20like%20Gecko)%20Chrome/131.0.0.0%20Mobile%20Safari/537.36'
PHONE = {'w': '800', 'h': '360', 'q': 'low', 'gpu': 'Adreno (TM) 619', 'dc': 'phone/android/mobile'}
SLOW = {**HB, 'q': 'low', 'fh': '0.0.0.0.0.100.800.200.100.50.10', 'fr': '900.200.100.60', 'jc': '0.0.0.40.10.0.0.10', 'jp': '10.30', 'pf': '600.600.60', 'pj': '30.12',
        'pm': '20.60.30.15.5', 'p9': '40.140.80.30.10', 'j50': '60', 'md': '60.0.0'}
FAST = {**SLOW, 'fh': '0.0.0.0.0.300.900.60.10', 'fr': '1200.60.10', 'j50': '6', 'pm': '20.30.30.15.5'}
n_ = [0]


def phone(ip, build, hb, minutes, opn=PHONE, gfx=()):
    sid = f'ph{n_[0]}'
    n_[0] += 1
    b = lambda when, k, **q: line(when, ip, UA_ANDROID, '/_e', {'s': sid, 'n': str(k), 'm': '0.1', 'v': build, **q})
    t0 = at(9) + dt.timedelta(minutes=3 * n_[0])
    line(t0, ip, UA_ANDROID, '/')
    b(t0, 0, t='open', **opn)
    b(t0, 1, t='fly', ac='f16', sp='x', q=opn['q'])
    b(t0, 2, t='pl', **{**PL, 'cpu': '2'})
    for i in range(minutes):
        b(t0 + dt.timedelta(minutes=i + 1), 3 + i, t='hb', a=str(i + 1), ac='f16', fps='28', cap='30', pr='0.60', vw='e', **hb)
    for i, q in enumerate(gfx):
        b(t0 + dt.timedelta(minutes=minutes, seconds=i + 1), 90 + i, t='gfx', q='low', **q)


for i in range(5):
    phone(f'10.2.0.{i}', '2026-12-20-aaa1111', SLOW, 6, gfx=({'ev': 'lost', 'wb': '3', 'wh': '60', 'wu': '10', 'wl': 'world' if i else 'fly', 'wp': '5', 'ws': '12' if i else '0', 'sv': '27.2', 'sf': '1180'}, {'ev': 'restored', 'gp': '1' if i else '0'}))
    phone(f'10.2.1.{i}', '2026-12-24-bbb2222', FAST, 12, gfx=({'ev': 'back', 'sec': '5'},) if i < 2 else ())
for i in range(4):   # four people: too few to be shown
    phone(f'10.2.2.{i}', '2026-12-24-bbb2222', FAST, 12, {**PHONE, 'gpu': 'Mali-G57 MC2'})
with tempfile.TemporaryDirectory() as tmp:
    folder = Path(tmp)
    with gzip.open(folder / 'E1.2026-12-05-17.a.gz', 'wt', encoding='utf-8') as f:
        f.write('#Version: 1.0\n#Fields: ' + ' '.join(FIELDS) + '\n' + '\n'.join(rows_out) + '\n')
    d = R.load(folder, dt.datetime(2026, 12, 3, tzinfo=dt.timezone.utc), 'production', key_salt='test-salt', mine=set())
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        R.report_phones(d.beacons, d.visitors)
        R.report_compare(d.beacons, d.visitors, 'aaa1111', 'bbb2222')
    text = buf.getvalue()
    check('chip families', [R.chip_family(g) for g in ('Adreno (TM) 619', 'Adreno 740', 'Mali-G57 MC2', 'Mali-G76', 'Mali-G610', 'Mali-T830', 'Apple GPU', 'Intel UHD Graphics 620')]
          == ['Adreno 6xx', 'Adreno 7xx', 'Mali G3x/G5x', 'Mali G6x/G7x', 'Mali G3xx–G7xx', 'Mali T', 'Apple GPU (Safari)', 'Intel UHD / HD'])
    check('phones: chip × preset and minute of the flight; a group of four people is left out', all(x in text for x in ('telefon · android · Adreno 6xx · low', 'android · dk 1–2', 'dk 11–20'))
          and 'Mali' not in text, text)
    check('phones: parts of the step, the part of the long frames, places, processor class', 'dünya akışı 4.0/14.0' in text and 'dünya akışı 75 %' in text
          and 'şehir 50.0' in text and 'işlemci 0.10' in text, text)
    check('phones: what happened before a graphics loss, and the flights that came back', '5 kayıp · arkadaydı %100 · boyut / yön %100 · yüklenen 10–50 MB %100 · geri gelen uçuş 2 (medyan 5 sn+)' in text, text)
    check('phones: where the game was at the loss, and the programs built before it', 'nerede: yükleme: dünya %80 · uçuş %20 · derlenen gölgelendirici 5–19 %100' in text, text)
    check('phones: a card that did not answer', 'kayıptan hemen önce: kart yanıt vermedi (12 sn+ donma) %80 · donma yok %20' in text)
    check('phones: whether the whole graphics process went, and the Safari and iPad families', 'geri gelen bağlamda: tarayıcının grafik süreci kapandı %80 · yalnız oyunun bağlamı %20' in text and 'tarayıcı ve ekran: Safari 27.2 ekran 1180 %100' in text, text)
    rows, total = R.compare_builds(d.beacons, d.visitors, 'aaa1111', 'bbb2222')
    check('two builds side by side: one group, 30 and 60 minutes, fewer long frames, no loss after', len(rows) == 1 and rows[0][1]['min'] == 30 and rows[0][2]['min'] == 60
          and (rows[0][1]['j50m'], rows[0][2]['j50m']) == (60.0, 6.0) and (rows[0][1]['loss'], rows[0][2]['loss']) == (100.0, 0.0) and total['j50m'] == (60.0, 6.0), json.dumps(rows, default=str))

# what the GPU memory is made of (hb gs), whether the picture was back at the reload (gfx reload bk), the start gate (gate)
check('gs: three whole numbers or nothing', [R.memory_parts({'gs': x}) for x in ('320.110.40', '0.0.0', '', None, '320', '320.110', '1.2.3.4', 'a.b.c', '-5.1.1', '1e3.1.1', '²²².1.1', '99999999.1.1')]
      == [[320, 110, 40], [0, 0, 0]] + [None] * 10)
rows_out.clear()
n_[0] = 0
TABLET = {'w': '1180', 'h': '820', 'q': 'medium', 'gpu': 'Adreno 740', 'dc': 'tablet/android/mobile'}
LOST = {'ev': 'lost', 'wb': '0', 'wu': '0', 'wl': 'fly'}
for i in range(5):   # pages ph0–ph4: 6 minutes each, one of them with a reload that did not wait for the picture
    phone(f'10.3.0.{i}', 'new', {**SLOW, 'q': 'medium', 'gm': '470', 'gs': '320.110.40'}, 6, TABLET, gfx=(LOST, {'ev': 'reload', 'next': 'low', 'bk': '1' if i else '0'}))
for i in range(5):   # an older build on the same class, and malformed values: neither counts
    phone(f'10.3.1.{i}', 'old', {**SLOW, 'q': 'medium', 'gm': '470', **({'gs': '320.110'} if i else {})}, 6, TABLET, gfx=({'ev': 'reload', 'next': 'low', **({'bk': '7'} if i else {})},))
for i in range(5):   # phones: a forged value ends in the last bin; four reloads that say how: too few to be shown
    phone(f'10.3.2.{i}', 'new', {**SLOW, 'gs': '999999.0.10'}, 6, gfx=(LOST, {'ev': 'reload', 'bk': '1'}) if i < 4 else (LOST,))
for i in range(5):   # the tablets' next pages report the deaths
    line(at(20, i), f'10.3.0.{i}', UA_ANDROID, '/_e', {'s': f'dead{i}', 'n': '0', 'm': '0.1', 'v': 'new', 't': 'dead', 'prev': f'ph{i}', 'after': '400'})


def gate(k, opening, *more):
    for i, q in enumerate((opening, *more)):   # (such a page sends no `open`, and mostly an empty version)
        line(at(18, k % 60) + dt.timedelta(seconds=i), f'10.4.0.{k}', UA_IPHONE, '/_e', {'s': f'gate{k}', 'n': str(i), 'm': '0', 'v': '', 't': 'gate', **q})


for k in range(10):   # ten after a loss, eight of them went on by themselves, one without a known time
    gate(k, {'r': 'webgl2', 'al': '60' if k else '2'}, *([{'r': 'webgl2', 'x': 'auto', **({'al': '60'} if k else {})}] if k < 8 else [{'r': 'webgl2', 'x': 'copy'}]))
for k in range(10, 20):   # no recent loss, an older build, a value off the list
    gate(k, {'r': 'webgl2', **({'al': '61'} if k == 10 else {})})
for k in range(20, 24):   # four: too few
    gate(k, {'r': 'memory', 'dev': 'phone'})
for k in range(24, 30):   # forced by a test address; an unknown reason once
    gate(k, {'r': 'webgl2', 'dev': 'test'} if k < 29 else {'r': '<b>'})
with tempfile.TemporaryDirectory() as tmp:
    folder = Path(tmp)
    with gzip.open(folder / 'E1.2026-12-05-18.a.gz', 'wt', encoding='utf-8') as f:
        f.write('#Version: 1.0\n#Fields: ' + ' '.join(FIELDS) + '\n' + '\n'.join(rows_out) + '\n')
    d = R.load(folder, dt.datetime(2026, 12, 3, tzinfo=dt.timezone.utc), 'production', key_salt='test-salt', mine=set())
    out = {}
    for name, fn in (('perf', lambda: R.report_perf(d.beacons, d.visitors)), ('phones', lambda: R.report_phones(d.beacons, d.visitors)),
                     ('gate', lambda: R.report_gate(d.beacons, d.visitors)), ('health', lambda: R.report_health(d.beacons, d.visitors, top))):
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            fn()
        out[name] = buf.getvalue()
    line_of = lambda text, *words: next((x for x in text.split('\n') if all(w in x for w in words)), '')
    tab = R.perf_row(R.perf_tables(R.perf_events(d.beacons, d.visitors))[0]['tablet/android'])
    check('gs: medians of the parts from the 30 of 60 minutes that sent them', tab['min'] == 60 and tab['gsn'] == 30 and [300 < tab['gs'][0] <= 350, 100 < tab['gs'][1] <= 120, 20 < tab['gs'][2] <= 40] == [True] * 3, tab['gs'])
    check('text report: the parts of the GPU memory per class, and per chip and preset on phones and tablets',
          'doku 325 · köşe verisi 110 · hedef 30 (30 dk)' in line_of(out['perf'], 'tablet · android', 'doku')
          and line_of(out['phones'], 'Adreno 7xx · medium', 'doku 325') and 'doku 3000' in line_of(out['phones'], 'telefon · android · Adreno 6xx · low', 'doku'), out['perf'] + out['phones'])
    check('text report: the pages that died in flight, what their memory was made of', 'GPU 470 MB, JS 290 MB · GPU belleğinde doku 320 · köşe verisi 110 · hedef 40 MB' in out['health'], out['health'])
    check('reload: how many (values off the list and older builds not counted; four reloads not shown); one player on a side: no shares',
          'sayfa yeniden başlarken (5): dağılım yazılmadı' in out['phones'] and out['phones'].count('sayfa yeniden başlarken') == 1, out['phones'])
    check('gate: reasons (test pages left out, four and an unknown one together), pages after a loss, those that went on by themselves',
          'WebGL 2 yok 20 · diğer 5' in out['gate'] and '25' not in out['gate'] and 'bellek' not in out['gate'] and '<b>' not in out['gate']
          and '20 sayfa · son 10 dk içinde görüntü kaybı en az %50' in line_of(out['gate'], 'hepsi')
          and 'kendiliğinden' not in out['gate'] and '%10' not in out['gate'], out['gate'])   # (one page and two players: not told)
    # enough players on both sides: the shares
    def gates(n, **q):
        return [[{'t': 'gate', 'r': 'webgl2', **q}] for _ in range(n)]
    pages = [[*p, {'t': 'gate', 'r': 'webgl2', 'x': 'auto', 'al': '60' if i < 6 else '300'}] for i, p in enumerate(gates(12, al='60'))] + gates(8, al='2') + gates(20)
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        R.report_gate({f'p{i}': [(at(12), q, f'p{i}') for q in evs] for i, evs in enumerate(pages)}, {f'p{i}': {'who': '', 'browser': 'Chrome', 'system': 'Windows'} for i in range(40)})
    check('gate, enough players: after a loss, and those that went on by themselves', '40 sayfa · son 10 dk içinde görüntü kaybı en az %50 (kayıptan sonra: 1–5 dk %60 · 2–5 sn %40)'
          ' · bunlardan kendiliğinden devam eden %60 (kayıptan sonra: 1–5 dk %50 · 5 dk+ %50)' in line_of(buf.getvalue(), 'hepsi'), buf.getvalue())
    check('shares by people: both sides from 5 up, else nothing', R.shares_by_people([(i, 'a' if i < 15 else 'b') for i in range(20)]) == 'a %75 · b %25' and R.shares_by_people([(i, 'a') for i in range(5)]) == 'a %100' and not R.shares_by_people([(i, 'a') for i in range(4)]) and R.shares_by_people([(i, 'a' if i < 16 else 'b') for i in range(20)]) == '')
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        R.report_gate({k: v for k, v in d.beacons.items() if k in ('gate0', 'gate1', 'gate20', 'gate21')}, d.visitors)
        R.report_gate({}, d.visitors)
    check('gate: four pages are not written', buf.getvalue() == '', buf.getvalue())
    now = dt.datetime(2026, 12, 6, 12, tzinfo=dt.timezone.utc)
    payload, state = R.feed_snapshot(d, now)
    mem = next((x for x in payload['tables'] if x['id'] == 'perf_memory'), {'rows': [], 'columns': []})
    rows = {r[0]: r for r in mem['rows']}
    check('snapshot: a table of the parts, as wide as its columns', rows.get('tablet · android', [0] * 8)[1:3] == [30, 325] and rows.get('Tümü', [0] * 2)[1] == 60 and rows['telefon · android'][2] == 3000
          and all(len(r) == len(mem['columns']) == 8 for r in mem['rows']) and len(payload['tables']) <= 50, json.dumps(mem))
    days = json.loads(gzip.decompress(R.dump_state(state)))['days']
    old = json.loads(json.dumps(days['2026-12-05']))
    for c in old['c']['perf'].values():   # (a record written before the field)
        for k in ('gst', 'gsv', 'gsr'):
            del c['v'][k]
    both = {t['id']: t for t in R.build_payload({**days, '2026-12-04': old}, now)['tables']}
    alone = {t['id']: t for t in R.build_payload({'2026-12-05': old}, now)['tables']}
    check('a day record without the field next to one with it: the same parts, twice the minutes; alone: no table', both['perf_memory']['rows'] == mem['rows']
          and next(r for r in both['perf_device']['rows'] if r[0] == 'Tümü')[1] == 180 and 'perf_memory' not in alone and 'perf_device' in alone, json.dumps(both.get('perf_memory')))

# the first two seconds apart from the rest: by card family on Windows with Chrome / Edge, small groups together, no name for fewer than five people
rows_out.clear()
def first_seconds(k, gpu, ua=UA_WIN, m2='200', w2='15', mr='60', pages=1):
    for j in range(pages):
        session(f'10.1.{k // 200}.{k % 200}', ua, f'fs{k}-{j}', at(9 + j, k % 60), {**OPEN_WIN, 'gpu': gpu}, 1, HB, {**PL, 'm2': m2, 'w2': w2, 'mr': mr} if m2 else PL)
for k in range(6):
    first_seconds(k, 'Intel UHD Graphics 620', m2=str(100 + 40 * k), w2=str(10 + k), mr=('0', '40', '50', '60', '110', '120')[k], pages=2)
for k in range(10, 15):
    first_seconds(k, 'NVIDIA GeForce RTX 3060' if k < 13 else 'AMD Radeon RX 6600', m2='90', w2='80', mr='120')
for k in range(20, 24):   # (four people, eight pages)
    first_seconds(k, 'Intel Iris Xe Graphics', pages=2)
first_seconds(30, 'Intel Iris Xe Graphics', m2=None)       # a build from before the field
first_seconds(31, 'Intel UHD Graphics 620', ua=UA_TEST, m2='999')
def start_text():
    with tempfile.TemporaryDirectory() as tmp:
        with gzip.open(Path(tmp) / 'E1.2026-12-05-09.a.gz', 'wt', encoding='utf-8') as f:
            f.write('#Version: 1.0\n#Fields: ' + ' '.join(FIELDS) + '\n' + '\n'.join(rows_out) + '\n')
        d = R.load(Path(tmp), dt.datetime(2026, 12, 3, tzinfo=dt.timezone.utc), 'production', key_salt='test-salt', mine=set())
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            R.report_start(d.beacons, d.visitors)
        return buf.getvalue()
text = start_text()
row = lambda name: next((x.split(name)[1].split() for x in text.splitlines() if name in x), None)
check('first two seconds: the UHD row (people, pages, median, p90, share from 100 ms, own work; later without the page that had no frame there)',
      row('Intel UHD / HD') == ['6', '12', '200', '296', '100', '12', '60', '40'], text)
check('first two seconds: every discrete card in one row', row('ayrı kart') == ['5', '5', '90', '90', '0', '80', '120', '100'], text)
check('first two seconds: four people with Iris are not named, nor is the test browser', 'Iris' not in text and 'diğer' not in text and '999' not in text, text)
first_seconds(40, 'AMD Radeon(TM) Graphics')
text = start_text()
check('first two seconds: small groups together once they are five people', row('diğer (küçük gruplar birlikte)') and row('diğer (küçük gruplar birlikte)')[:2] == ['5', '9'] and 'Iris' not in text and 'APU' not in text, text)
rows_out.clear()
for k in range(60, 66):   # six people, but one with a frame in the first seconds and one with a later one: their own figures are nobody's business
    first_seconds(k, 'Intel UHD Graphics 620', m2='187' if k == 60 else '0', w2='23', mr='431' if k == 61 else '0')
text = start_text()
check('first two seconds: a column fewer than five people have a figure for stays empty', row('Intel UHD / HD') == ['6', '6'] + ['-'] * 6, text)
rows_out.clear()
for k in range(70, 75):   # Edge; Arc stands with Intel; no own work known; impossible values are no frames
    first_seconds(k, 'Intel(R) Arc(TM) 140V GPU (16GB)', ua=UA_WIN + '%20Edg/131.0.0.0', m2='150', w2='', mr='70')
for k, bad in enumerate(('1e30', '-50', 'abc', 'nan', '1001')):
    first_seconds(80 + k, 'Intel(R) Arc(TM) 140V GPU (16GB)', m2=bad)
text = start_text()
check('first two seconds: Edge and Arc in the Intel row, own work unknown = empty, impossible values left out',
      row('Intel (diğer)') == ['5', '5', '150', '150', '100', '-', '70', '0'], text)
check('first two seconds: the report prints the table', 'report_start(beacons, visitors)' in Path(R.__file__).read_text(encoding='utf-8').split('def main')[1])
rows_out.clear()
first_seconds(50, 'Intel UHD Graphics 620', m2=None)
check('first two seconds: builds before the field: no section', start_text() == '')

# only old beacons: no performance section, no performance tables (backwards compatible)
rows_out.clear()
session('10.0.2.9', UA_IPHONE, 'old9', at(15), {'w': '390', 'h': '844', 'q': 'low', 'gpu': 'Apple GPU'}, 5)
with tempfile.TemporaryDirectory() as tmp:
    folder = Path(tmp)
    with gzip.open(folder / 'E1.2026-12-05-15.a.gz', 'wt', encoding='utf-8') as f:
        f.write('#Version: 1.0\n#Fields: ' + ' '.join(FIELDS) + '\n' + '\n'.join(rows_out) + '\n')
    d = R.load(folder, dt.datetime(2026, 12, 3, tzinfo=dt.timezone.utc), 'production', key_salt='test-salt', mine=set())
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        R.report_perf(d.beacons, d.visitors)
    payload, _ = R.feed_snapshot(d, dt.datetime(2026, 12, 6, 12, tzinfo=dt.timezone.utc))
    check('only old beacons: no performance section and no performance tables', buf.getvalue() == ''
          and not any(t['id'].startswith(('perf_', 'webgpu')) for t in payload['tables']))

failed = 0
print('\n=== analytics report: performance fields ' + '=' * 40)
for name, ok, detail in results:
    failed += not ok
    print(f"{'PASS' if ok else 'FAIL'}  {name:<110} {'' if ok else detail}")
print(f'\n{len(results) - failed}/{len(results)} passed' + (f', {failed} FAILED' if failed else ''))
sys.exit(1 if failed else 0)
