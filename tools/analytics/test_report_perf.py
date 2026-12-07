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
