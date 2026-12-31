#!/usr/bin/env python3
"""Anonymous usage report for Gökyüzü SF from the CloudFront access logs (CONTRACTS-SF.md §11).

    .venv/bin/python tools/analytics/report.py                    # production, last 7 days
    .venv/bin/python tools/analytics/report.py staging --days 30
    .venv/bin/python tools/analytics/report.py --sessions 50      # longer session list
    .venv/bin/python tools/analytics/report.py --hourly           # hour by hour (Türkiye time) instead of the report
    .venv/bin/python tools/analytics/report.py --hourly --map ist # … only İstanbul flights (beacon columns)

Downloads new log files (profile AWS_PROFILE_ANALYTICS, default "gokyuzu-analytics", read-only on the log bucket
S3_BUCKET_LOGS of the local deploy config ~/.config/gokyuzu/deploy.env, tools/deploy/deploy.env.example) into data/analytics/<target>/
(gitignored; the bucket itself deletes logs after 30 days) and prints players, sessions and minutes played.
Two sources: the game's beacons (/_e, exact: flight start, one heartbeat per active minute, errors) and, for clients
without beacons (versions before telemetry, blocked requests), sessions rebuilt from asset requests (approximate).
Nobody is identified: a visitor is a salted hash of IP + browser (salt in ~/.config/gokyuzu/analytics_salt, never
shared); raw IPs are never printed. Your own IPs (~/.config/gokyuzu/staging_ips) are marked "sen", headless test
browsers "test". Countries come from the free DB-IP Lite database (CC BY 4.0, https://db-ip.com), looked up offline.
Maps (src/maps/index.js): İstanbul beacons carry mp=ist (open / fly / mission / ffc); a session's map is its flight's
(else the page's), minutes and heartbeats follow the session; sessions rebuilt from asset requests go by assets/<map>/.
"Platformlar": per browser / system and per GPU family (the `open` beacon's gpu / dc): reaching a flight, load time,
frame rate against the cap, pixel ratio, dead pages, graphics events; and the visitors whose browser sends no beacon.
"Performans": the performance fields (src/core/perf-telemetry.js: hb grids, pl, dev) per device class: frame interval
percentiles, long frames, GPU-bound share, simulate / render / GPU ms, draw calls, memory, load stages, WebGPU readiness.
"Yeni özellikler": the flight summary fields (src/core/flight-stats.js: lv / fu / fm on `fly`, fs / smk / ck on land / crash /
end, ph / stw / gx / fo on crash): aircraft × livery flights, crash rate and top causes, fuel mode, flares, smoke, crash
context, cockpit share (snapshot tables feat_*, tab Toplam).
"Boyalar ve yerler": which aircraft flew in which paint, from where to where, over what, how far and how long (src/core/flight-log.js).
"Geri dönen oyuncular": retention from the identifier-free visit fields of `open` (d0 / vn / vd / vo,
src/core/telemetry.js), by cohort day and device. --field KEY lists the values of any beacon field by event type
(e.g. --field as: the assisted-flight flag).
--json PATH (- = stdout) writes the dashboard snapshot instead (the owner's private dashboard, ingest contract v1: cards and the
tables Günlük / Haftalık / Toplam / Saatlik, the same definitions as above); --state PATH keeps a per-day history next
to it so days older than the logs still count (the hourly feed in AWS keeps its own, infra/stats-feed/README.md).
--legs-jsonl PATH writes only anonymous flight segments to a new local file from already available logs.
"""
import argparse
import bisect
import ipaddress
import datetime as dt
import gzip
import hashlib
import json
import os
import re
import secrets
import statistics
import sys
from types import SimpleNamespace
from zoneinfo import ZoneInfo
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import parse_qs, unquote

import boto3

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools' / 'deploy'))
import deploy_config  # noqa: E402   (the log bucket is read only when syncing)
CONFIG = Path.home() / '.config' / 'gokyuzu'
SESSION_GAP = dt.timedelta(minutes=15)   # asset requests further apart than this start a new (approximate) session
AIRCRAFT = {'f16': 'F-16', 'f22': 'F-22', 'nf5': 'NF-5', 'a320neo': 'A320neo', 'b737': '737-800', 'uh60': 'UH-60M',
            'kaan': 'KAAN', 'f35': 'F-35', 'f4': 'F-4E 2020', 'a350': 'A350-900'}
MAPS = {'sf': 'San Francisco', 'ist': 'İstanbul', 'tr': 'Türkiye', 'world': 'Dünya'}   # telemetry `mp` (absent = San Francisco)


def known_ac(a):
    """An aircraft id from a beacon or an asset path: one of AIRCRAFT, 'other' for anything else (the beacon endpoint is
    public: a forged value must not become a dashboard column or a state key), None when there is none."""
    return a if a in AIRCRAFT else ('other' if a else None)


def ac_folded(c):
    """A day record's per-aircraft [flights, active min] with unknown ids folded into 'other' (records written before the
    fold may hold forged ones)."""
    out = {}
    for a, (n, act) in c['ac'].items():
        t = out.setdefault(known_ac(a), [0, 0])
        t[0] += n
        t[1] += act
    return out


def ac_name(a):
    return AIRCRAFT.get(a, 'diğer' if a == 'other' else a or '?')


def session_map(evs):
    """Map of a beacon session: its flight's `mp`, else the page's (open), else San Francisco."""
    fly = next((q for _, q, _ in evs if q.get('t') == 'fly'), None)
    if fly is not None:
        return fly.get('mp') or 'sf'
    return next((q.get('mp') for _, q, _ in evs if q.get('t') == 'open' and q.get('mp')), 'sf')
EDGES = {   # CloudFront edge codes start with the nearest airport's IATA code
    'IST': 'İstanbul', 'SAW': 'İstanbul', 'FRA': 'Frankfurt', 'AMS': 'Amsterdam', 'LHR': 'Londra', 'LON': 'Londra',
    'MAN': 'Manchester', 'CDG': 'Paris', 'PAR': 'Paris', 'MRS': 'Marsilya', 'MUC': 'Münih', 'VIE': 'Viyana',
    'WAW': 'Varşova', 'SOF': 'Sofya', 'ATH': 'Atina', 'OTP': 'Bükreş', 'BUD': 'Budapeşte', 'PRG': 'Prag',
    'MXP': 'Milano', 'MIL': 'Milano', 'FCO': 'Roma', 'PMO': 'Palermo', 'MAD': 'Madrid', 'BCN': 'Barselona',
    'LIS': 'Lizbon', 'ZRH': 'Zürih', 'DUS': 'Düsseldorf', 'HAM': 'Hamburg', 'BER': 'Berlin', 'TXL': 'Berlin',
    'CPH': 'Kopenhag', 'ARN': 'Stockholm', 'OSL': 'Oslo', 'HEL': 'Helsinki', 'DUB': 'Dublin', 'BRU': 'Brüksel',
    'ZAG': 'Zagreb', 'TLV': 'Tel Aviv', 'SFO': 'San Francisco', 'SJC': 'San Jose', 'LAX': 'Los Angeles',
    'HIO': 'Hillsboro (Oregon)', 'SEA': 'Seattle', 'IAD': 'Washington', 'JFK': 'New York', 'EWR': 'New York',
    'ORD': 'Chicago', 'DFW': 'Dallas', 'ATL': 'Atlanta', 'MIA': 'Miami', 'BOS': 'Boston', 'DEN': 'Denver',
    'PHX': 'Phoenix', 'YTO': 'Toronto', 'YYZ': 'Toronto', 'YUL': 'Montreal', 'YVR': 'Vancouver',
}
IST = ZoneInfo('Europe/Istanbul')   # the game's day (daily mission) and the retention days
BOT_WORDS = ('bot', 'crawl', 'spider', 'slurp', 'curl', 'wget', 'python', 'go-http', 'scan', 'monitor', 'preview')


def sync(target, profile):
    local = ROOT / 'data' / 'analytics' / target
    local.mkdir(parents=True, exist_ok=True)
    bucket = deploy_config.get('S3_BUCKET_LOGS')
    s3 = boto3.Session(profile_name=profile).client('s3')
    have = {p.name for p in local.iterdir()}
    new = 0
    for page in s3.get_paginator('list_objects_v2').paginate(Bucket=bucket, Prefix=f'{target}/'):
        for obj in page.get('Contents', []):
            name = obj['Key'].split('/')[-1]
            if name not in have:
                s3.download_file(bucket, obj['Key'], str(local / name))
                new += 1
    return local, new


def read_logs(folder, since):
    for path in sorted(folder.glob('*.gz')):
        with gzip.open(path, 'rt', encoding='utf-8', errors='replace') as f:
            fields = []
            for line in f:
                if line.startswith('#Fields:'):
                    fields = line.split()[1:]
                    continue
                if line.startswith('#') or not fields:
                    continue
                row = dict(zip(fields, line.rstrip('\n').split('\t')))
                try:
                    at = dt.datetime.fromisoformat(f"{row['date']}T{row['time']}+00:00")
                except (KeyError, ValueError):
                    continue
                if at.tzinfo is not None and 1 < at.year < 9999 and at >= since:
                    row['at'] = at
                    yield row


def salt():
    p = CONFIG / 'analytics_salt'
    if not p.exists():
        CONFIG.mkdir(parents=True, exist_ok=True)
        p.write_text(secrets.token_hex(16))
        p.chmod(0o600)
    return p.read_text().strip()


def parse_own_ips(text):
    """The owner's IPs from the staging_ips list (one per line, an optional /prefix is dropped): marked "sen"."""
    return {line.strip().split('/')[0] for line in text.splitlines() if line.strip()}


def own_ips():
    p = CONFIG / 'staging_ips'
    return parse_own_ips(p.read_text()) if p.exists() else set()


def client(ua):
    u = ua.lower()
    if 'headless' in u:
        return 'test', 'test'
    if 'twitter' in u:
        browser = 'X uygulaması'
    elif 'instagram' in u:
        browser = 'Instagram uygulaması'
    elif 'fban' in u or 'fbav' in u:
        browser = 'Facebook uygulaması'
    else:
        browser = None
    browser = browser or ('Edge' if 'edg/' in u else 'Opera' if 'opr/' in u else 'Firefox' if 'firefox/' in u
               else 'Chrome' if 'chrome/' in u or 'crios/' in u else 'Safari' if 'safari/' in u else 'diğer')
    system = ('iOS' if 'iphone' in u or 'ipad' in u else 'Android' if 'android' in u else 'Windows' if 'windows' in u
              else 'macOS' if 'mac os x' in u else 'ChromeOS' if 'cros' in u else 'Linux' if 'linux' in u else 'diğer')
    return browser, system


COUNTRIES = {'TR': 'Türkiye', 'US': 'ABD', 'GB': 'Birleşik Krallık', 'DE': 'Almanya', 'NL': 'Hollanda', 'FR': 'Fransa',
             'IT': 'İtalya', 'AT': 'Avusturya', 'GR': 'Yunanistan', 'BG': 'Bulgaristan', 'RO': 'Romanya', 'AZ': 'Azerbaycan',
             'CY': 'Kıbrıs', 'ES': 'İspanya', 'CH': 'İsviçre', 'BE': 'Belçika', 'SE': 'İsveç', 'CA': 'Kanada', 'RU': 'Rusya',
             'UA': 'Ukrayna', 'PL': 'Polonya', 'IE': 'İrlanda', 'DK': 'Danimarka', 'NO': 'Norveç', 'FI': 'Finlandiya'}


class Geo:
    """IP → country from the free DB-IP Lite database (CC BY 4.0), downloaded once a month into data/analytics/geo/."""
    def __init__(self):
        import requests
        folder = ROOT / 'data' / 'analytics' / 'geo'
        folder.mkdir(parents=True, exist_ok=True)
        path = folder / 'dbip-country-lite.csv.gz'
        if not path.exists() or dt.datetime.now().timestamp() - path.stat().st_mtime > 35 * 86400:
            for months_back in (0, 1):
                d = dt.date.today().replace(day=1) - dt.timedelta(days=28 * months_back)
                r = requests.get(f'https://download.db-ip.com/free/dbip-country-lite-{d:%Y-%m}.csv.gz', timeout=60)
                if r.ok:
                    path.write_bytes(r.content)
                    break
        self.v4, self.v6 = ([], []), ([], [])
        with gzip.open(path, 'rt') as f:
            for line in f:
                a, b, cc = line.strip().split(',')
                t = self.v6 if ':' in a else self.v4
                t[0].append(int(ipaddress.ip_address(a)))
                t[1].append((int(ipaddress.ip_address(b)), cc))

    def country(self, ip):
        try:
            addr = ipaddress.ip_address(ip)
        except ValueError:
            return '?'
        starts, ends = self.v6 if addr.version == 6 else self.v4
        i = bisect.bisect_right(starts, int(addr)) - 1
        if i >= 0 and int(addr) <= ends[i][0]:
            return COUNTRIES.get(ends[i][1], ends[i][1])
        return '?'


def edge_city(code):
    return EDGES.get(code[:3], code[:3] or '?')


def query(row):
    q = row.get('cs-uri-query', '-')
    if q in ('-', ''):
        return {}
    if '%25' in q:            # CloudFront re-encodes '%' in logged query strings
        q = unquote(q)
    return {k: v[-1] for k, v in parse_qs(q).items()}


def whole(s):
    """A whole number as the game writes it (anybody can send a beacon: '²' is a digit to Python, and int() refuses it, as it does 5000 digits)."""
    return len(s) < 16 and s.isascii() and s.isdigit()


def num(v):
    try:
        x = float(v)
        return x if abs(x) < float('inf') else None   # (nor nan)
    except (TypeError, ValueError):
        return None


def pct(a, b):
    return f'%{100 * a / b:.0f}' if b else '-'


def real_events(beacons, visitors, types):
    """[(at, visitor, session id, event)] of the given beacon types, players only (not "sen"/"test"), oldest first."""
    out = [(at, vid, sid, q) for sid, evs in beacons.items() for at, q, vid in evs
           if q.get('t') in types and not visitors[vid]['who']]
    return sorted(out, key=lambda e: e[0])


def is_daily(q):
    """src/missions/runtime.js sends d=1 on daily runs (the day is the Istanbul day of the beacon)."""
    return q.get('d') == '1' or bool(q.get('daily') or q.get('day'))


def people(evs, pred=lambda q: True):
    """Distinct visitors among events [(at, vid, sid, q)] matching pred(q)."""
    return {vid for _, vid, _, q in evs if pred(q)}


def med(values, fmt='{:.0f}'):
    v = [x for x in values if x is not None]
    return fmt.format(statistics.median(v)) if v else '-'


def flyers(beacons, visitors):
    """People who started a flight (the `fly` beacon)."""
    return people(real_events(beacons, visitors, {'fly'}))


def report_missions(beacons, visitors, top):
    """Mission mode (§12, §11): `mission` (brief with via, start, done, fail, quit, retry, next, menu) and `mmenu` (the
    main menu's missions tab: open, daily, detail). People = the report's anonymous visitors, not events."""
    evs = real_events(beacons, visitors, {'mission'})
    menu = real_events(beacons, visitors, {'mmenu'})
    print('\nGörevler (görev modu):')
    if menu:
        opened = people(menu, lambda q: q.get('st') == 'open')
        via = Counter(q.get('via') or '?' for *_, q in menu if q.get('st') == 'open')
        details = Counter(q.get('id') or '?' for *_, q in menu if q.get('st') == 'detail')
        print(f"  Menüde Görevler sekmesini açan: {len(opened)} kişi ({sum(via.values())} kez; {top(via, 3)}) · günlük görev kartına bakan "
              f"{len(people(menu, lambda q: q.get('st') == 'daily'))} kişi · ayrıntısına bakılan görevler: {top(details, 6)}")
    else:
        print('  Menüde Görevler sekmesi: henüz sinyal yok.')
    if not evs:
        print('  Görev sinyali yok.')
        return None
    st = lambda *names: (lambda q: q.get('st') in names)
    print(f"  Brifing gören {len(people(evs, st('brief')))} · başlayan {len(people(evs, st('start')))} · bitiren {len(people(evs, st('done')))} · "
          f"başarısız {len(people(evs, st('fail')))} · bırakan {len(people(evs, st('quit')))} kişi · giriş yolu (kişi): "
          + (' · '.join(f"{k} {len(people(evs, lambda q, k=k: q.get('st') == 'brief' and (q.get('via') or '?') == k))}"
                        for k in ('menu', 'daily', 'link', 'ff', 'next') if people(evs, lambda q, k=k: q.get('st') == 'brief' and q.get('via') == k)) or '-'))
    acts = Counter(q.get('st') for *_, q in evs if q.get('st') in ('retry', 'next', 'menu'))
    if acts:
        print(f"  Kart düğmeleri: tekrar dene {acts['retry']} · sonraki görev {acts['next']} · menü {acts['menu']}")
    ids = sorted({q.get('id') or '?' for *_, q in evs}, key=lambda i: -len(people(evs, lambda q, i=i: q.get('id') == i and q.get('st') == 'start')))
    print(f"  {'görev':<14} {'brifing':>7} {'başla':>6} {'bitir':>6} {'başarısız':>9} {'bırak':>6} {'bitirme':>7} {'yıldız':>6} {'süre':>6}  {'puan (medyan/en iyi)':<20} {'günlük/normal':<13} giriş (menü/günlük/bağlantı/ff/sonraki)")
    for i in ids:
        e = [x for x in evs if (x[3].get('id') or '?') == i]
        started, done = people(e, st('start')), people(e, st('done'))
        dn = [q for *_, q in e if q.get('st') == 'done']
        daily_p = len(people(e, lambda q: q.get('st') == 'start' and is_daily(q)))
        vias = [len(people(e, lambda q, k=k: q.get('st') == 'brief' and q.get('via') == k)) for k in ('menu', 'daily', 'link', 'ff', 'next')]
        score = [num(q.get('score')) for q in dn]
        sc = f"{med(score)} / {max(x for x in score if x is not None):.0f}" if any(x is not None for x in score) else '-'
        secs = [num(q.get('sec')) for q in dn]
        print(f"  {i[:14]:<14} {len(people(e, st('brief'))):>7} {len(started):>6} {len(done):>6} {len(people(e, st('fail'))):>9} {len(people(e, st('quit'))):>6} "
              f"{pct(len(started & done), len(started)):>7} {med([num(q.get('stars')) for q in dn]):>6} {(fmt_sec(statistics.median([x for x in secs if x is not None])) if any(x is not None for x in secs) else '-'):>6}  "
              f"{sc:<20} {f'{daily_p}/{len(started) - daily_p}':<13} {'/'.join(map(str, vias))}")

    daily = [(at, vid, q) for at, vid, _, q in evs if is_daily(q)]
    if daily:
        by_day = defaultdict(lambda: {'players': set(), 'done': set()})
        for at, vid, q in daily:
            d = next((x for x in (q.get('day'), q.get('daily')) if x and re.fullmatch(r'\d{8}', x)), at.astimezone(IST).strftime('%Y%m%d'))
            if q.get('st') == 'start':
                by_day[d]['players'].add(vid)
            if q.get('st') == 'done':
                by_day[d]['done'].add(vid)
        return by_day
    print('  Günlük görev: henüz sinyal yok.')
    return None


FFC_NAMES = {'bridge': 'Golden Gate altı', 'lowpass': 'Alçak geçiş', 'baytour': 'Körfez turu', 'climb': 'Dik tırmanış', 'alcatraz': 'Alcatraz pedi',
             'land': 'En iyi iniş', 'eng': 'Motor arızası', 'flameout': 'Alev sönmesi', 'ditch': 'Suya iniş', 'autorot': 'Otorotasyon',
             'lseries': 'İniş serisi', 'dland': 'Günün inişi'}


def report_challenges(beacons, visitors, top):
    """Free-flight challenges (§12.1, §11): `ffp` (panel: open with src, track, untrack, play) and `ffc` (start, done,
    fail, cancel, drop). The bridge and landing entries are instant (done only); the climb starts at every take-off roll
    from a standstill on a runway."""
    panel = real_events(beacons, visitors, {'ffp'})
    evs = real_events(beacons, visitors, {'ffc'})
    print('\nSerbest uçuş görevleri:')
    if not panel and not evs:
        print('  Henüz sinyal yok.')
        return
    flew = flyers(beacons, visitors)
    opened = people(panel, lambda q: q.get('st') == 'open')
    src = Counter(q.get('src') or '?' for *_, q in panel if q.get('st') == 'open')
    plays = [q for *_, q in panel if q.get('st') == 'play']
    via_ff = people(real_events(beacons, visitors, {'mission'}), lambda q: q.get('st') == 'brief' and q.get('via') == 'ff')
    print(f"  Paneli açan: {len(opened)} kişi (uçanların {pct(len(opened & flew) if flew else len(opened), len(flew))}; {sum(src.values())} kez: "
          f"{top(src, 4)}) · takip eden {len(people(panel, lambda q: q.get('st') == 'track'))} kişi · \"Görev olarak oyna\": {len(plays)} tık "
          f"({len(people(panel, lambda q: q.get('st') == 'play'))} kişi; {top(Counter(FFC_NAMES.get(q.get('id'), q.get('id')) for q in plays), 4)}) → görev brifingine gelen {len(via_ff)} kişi")
    if not evs:
        return
    st = lambda name: (lambda q: q.get('st') == name)
    ids = sorted({q.get('id') or '?' for *_, q in evs} | {q.get('id') for *_, q in panel if q.get('st') == 'track' and q.get('id')},
                 key=lambda i: -len(people(evs, lambda q, i=i: q.get('id') == i and q.get('st') in ('start', 'done'))))
    print(f"  {'görev':<16} {'takip':>5} {'başla':>6} {'bitir':>6} {'başarısız':>9} {'vazgeç':>6} {'yarım':>6}  {'puan (medyan/en iyi)':<20} uçak (bitirenler)")
    for i in ids:
        e = [x for x in evs if x[3].get('id') == i]
        dn = [q for *_, q in e if q.get('st') == 'done']
        score = [num(q.get('score')) for q in dn]
        sc = f"{med(score)} / {max(x for x in score if x is not None):.0f}" if any(x is not None for x in score) else '-'
        tracked = people(panel, lambda q, i=i: q.get('st') == 'track' and q.get('id') == i)
        start = '-' if i in ('bridge', 'land') else len(people(e, st('start')))
        print(f"  {FFC_NAMES.get(i, i)[:16]:<16} {len(tracked):>5} {start:>6} {len(people(e, st('done'))):>6} {len(people(e, st('fail'))):>9} "
              f"{len(people(e, st('cancel'))):>6} {len(people(e, st('drop'))):>6}  {sc:<20} {top(Counter(ac_name(known_ac(q.get('ac'))) for q in dn), 5)}")
    drops = Counter(q.get('why') or '?' for *_, q in evs if q.get('st') == 'drop')
    if drops:
        print(f"  Yarım kalma nedeni: {top(drops, 4)} (time: süre sınırı · gap: kapılar arası çok uzun · far: çok uzaklaştı · landed: 10.000 ft'ten önce indi)")


def lb_base(b):
    """A leaderboard's base board: the assisted variant (as-<board>, w-<yyyyww>-as-<base>) on the base board's line."""
    return re.sub(r'^(w-\d{6}-)?as-', r'\1', b or '?')


def report_lb(beacons, visitors, top):
    """Leaderboard use in the game (§11 `lb`): tables shown, scores submitted (with or without a nickname; the nickname
    itself is never sent), failed submissions; split into the manual ("Elle") and the assisted ("Destekli", as=1: boards
    as-<board> / w-<yyyyww>-as-<base>) lists; per board (the assisted variant on the base board's line)."""
    evs = real_events(beacons, visitors, {'lb'})
    if not evs:
        print('\nSıralama tablosu: henüz sinyal yok.')
        return
    st = lambda name: (lambda q: q.get('st') == name)
    shown, sub = people(evs, st('show')), people(evs, st('submit'))
    named = people(evs, lambda q: q.get('st') == 'submit' and q.get('nm') == '1')
    ranks = [num(q.get('r')) for *_, q in evs if q.get('st') == 'submit']
    print(f"\nSıralama tablosu: gören {len(shown)} kişi · skor gönderen {len(sub)} kişi (takma adla {len(named)}) · gönderilemeyen "
          f"{sum(1 for *_, q in evs if q.get('st') == 'fail')} · sıra medyanı {med(ranks)} · rekorunu geliştiren "
          f"{sum(1 for *_, q in evs if q.get('st') == 'submit' and q.get('im') == '1')} gönderim")
    for name, pred in (('Elle', lambda q: q.get('as') != '1'), ('Destekli', lambda q: q.get('as') == '1')):
        e = [x for x in evs if pred(x[3])]
        subs = [q for *_, q in e if q.get('st') == 'submit']
        print(f"  {name:<8} görüntüleme {sum(1 for *_, q in e if q.get('st') == 'show')} ({len(people(e, st('show')))} kişi) · gönderim {len(subs)} "
              f"({len(people(e, st('submit')))} kişi) · sıra medyanı {med([num(q.get('r')) for q in subs])}")
    base = lb_base
    boards = Counter(base(q.get('b')) for *_, q in evs if q.get('st') in ('show', 'submit'))
    for b, n in boards.most_common(12):
        e = [x for x in evs if base(x[3].get('b')) == b]
        sub_m = sum(1 for *_, q in e if q.get('st') == 'submit' and q.get('as') != '1')
        sub_a = sum(1 for *_, q in e if q.get('st') == 'submit' and q.get('as') == '1')
        print(f"  {b:<22} görüntüleme {sum(1 for *_, q in e if q.get('st') == 'show')} ({len(people(e, st('show')))} kişi) · gönderim elle {sub_m} / destekli {sub_a} "
              f"({len(people(e, st('submit')))} kişi) · sıra medyanı {med([num(q.get('r')) for *_, q in e if q.get('st') == 'submit'])}"
              + (' · günlük' if any(q.get('d') == '1' for *_, q in e) else ''))


def tried_or_done(beacons, visitors):
    """People who tried (mission start, challenge start / done / fail) and who completed (mission / challenge done); the
    landing entry is left out (every runway landing counts for it)."""
    ev = real_events(beacons, visitors, {'mission', 'ffc'})
    tried = people(ev, lambda q: (q.get('t') == 'mission' and q.get('st') == 'start')
                   or (q.get('t') == 'ffc' and q.get('st') in ('start', 'done', 'fail') and q.get('id') != 'land'))
    done = people(ev, lambda q: q.get('st') == 'done' and (q.get('t') == 'mission' or q.get('id') != 'land'))
    return tried, done


def report_funnel(beacons, visitors):
    flew = flyers(beacons, visitors)
    if not flew:
        return
    opened = people(real_events(beacons, visitors, {'ffp', 'mmenu'}), lambda q: q.get('st') == 'open')
    tried, done = tried_or_done(beacons, visitors)
    f = lambda group: f'{len(group & flew)} ({pct(len(group & flew), len(flew))})'
    print(f"\nHuni (kişi, uçanlara göre): uçan {len(flew)} → görev paneli / menü sekmesi açan {f(opened)} → en az bir görev deneyen {f(tried)} "
          f"→ en az birini bitiren {f(done)}  (görev modu + serbest uçuş; iniş puanı hariç)")


def report_daily(by_day, days_seen, visitors):
    """Daily-mission participation: players of each day's mission / all players seen that day."""
    if not by_day:
        return
    active = defaultdict(set)
    for vid, days in days_seen.items():
        if not visitors[vid]['who']:
            for d in days:
                active[d.strftime('%Y%m%d')].add(vid)
    print('Günlük görev katılımı (gün: oynayan / o gün gelen tekil ziyaretçi · bitiren):')
    print('  ' + ' · '.join(f"{d[6:]}.{d[4:6]}: {len(v['players'])}/{len(active.get(d, ()))} ({pct(len(v['players']), len(active.get(d, ())))})"
                            f" · {len(v['done'])} bitti" for d, v in sorted(by_day.items())[-14:]))


def fmt_sec(s):
    return f'{int(s // 60)}:{int(s % 60):02d}'


def report_landings(beacons, visitors, top):
    """`land` beacons: stars (st) and sink rate (fpm; older builds only send vs in m/s)."""
    lands = [q for *_, q in real_events(beacons, visitors, {'land'})]
    if not lands:
        return
    fpm = []
    for q in lands:
        f = num(q.get('fpm'))
        if f is None and num(q.get('vs')) is not None:
            f = abs(num(q.get('vs'))) * 196.85
        if f is not None:
            fpm.append(abs(f))
    stars = Counter(int(q['st']) for q in lands if whole(q.get('st', '')))
    edges = [(0, 120, '<120'), (120, 240, '120-240'), (240, 360, '240-360'), (360, 600, '360-600'), (600, 1e9, '600+')]
    dist = ' · '.join(f'{label} {sum(1 for f in fpm if lo <= f < hi)}' for lo, hi, label in edges)
    runway = sum(1 for q in lands if q.get('rw') == '1')
    print(f'\nİnişler: {len(lands)} (pistte {runway}, {pct(runway, len(lands))})')
    if stars:
        print(f"  Yıldız (puanlanan {sum(stars.values())}): " + ' · '.join(f'{k}★ {stars[k]}' for k in (3, 2, 1, 0)))
    if fpm:
        print(f'  Dikey hız ft/dk (medyan {statistics.median(fpm):.0f}): {dist}')
    cl = [abs(num(q['cl'])) for q in lands if num(q.get('cl')) is not None]
    tdz = [num(q['tdz']) for q in lands if num(q.get('tdz')) is not None]
    parts = ([f'merkez hattından sapma medyan {statistics.median(cl):.1f} m'] if cl else []) + \
        ([f'eşikten temas noktası medyan {statistics.median(tdz):.0f} m'] if tdz else [])
    if parts:
        print('  ' + ' · '.join(parts).capitalize())


def report_shares(beacons, visitors, top):
    shares = real_events(beacons, visitors, {'share'})
    if shares:
        sessions = {sid for _, _, sid, _ in shares}
        print(f"\nPaylaşım: {len(shares)} ({len(sessions)} oturum) · kanal: {top(Counter(q.get('via') or '?' for *_, q in shares), 6)}"
              f" · görev: {top(Counter(q.get('id') or '?' for *_, q in shares), 6)}")


def report_failures(beacons, visitors, top):
    """Failure beacons from the flight models' failure system (kind, on, random), and crashes that followed one."""
    evs = real_events(beacons, visitors, {'failure', 'fl', 'flr'})
    starts = [(at, sid, q) for at, _, sid, q in evs if q.get('on', '1') in ('1', 'true')]
    if not starts:
        return
    kind = Counter(q.get('kind') or q.get('k') or '?' for *_, q in starts)
    rnd = sum(1 for *_, q in starts if q.get('random') in ('1', 'true') or q.get('rnd') == '1')
    crashes = defaultdict(list)
    for at, _, sid, _ in real_events(beacons, visitors, {'crash'}):
        crashes[sid].append(at)
    after = sum(1 for at, sid, _ in starts if any(c >= at for c in crashes.get(sid, [])))
    print(f'\nArızalar: {len(starts)} ({rnd} rastgele) · türler: {top(kind, 8)} · ardından kaza: {after} ({pct(after, len(starts))})')


# settings beacons (src/ui/settings-live.js): `set` with k = setting, v2 = bucketed value (volumes 0/25/50/75/100, switches
# 1/0, valert 2 all / 1 critical / 0 off); default volume buckets: master .9 → 100, engine / voice 1 → 100, atc / ambient .8 → 75
VOLUME_DEFAULT = {'master': 100, 'engine': 100, 'voice': 100, 'atc': 75, 'ambient': 75}


def volume_lowered(q):
    k = q.get('k')
    return k in VOLUME_DEFAULT and num(q.get('v2')) is not None and num(q.get('v2')) < VOLUME_DEFAULT[k]


SETTING_GROUPS = {   # `set` beacon groups counted in people: report_settings and the feed's "Ayarlar" table
    'mute': ('Sesi kapatan', lambda q: q.get('k') == 'mute' and q.get('v2') == '1'),
    'lower': ('Sesi kısan (varsayılanın altı)', volume_lowered),
    'zero': ('Genel sesi sıfıra çeken', lambda q: q.get('k') == 'master' and q.get('v2') == '0'),
    'assist': ('Destekli uçuşu kapatan', lambda q: q.get('k') == 'assist' and q.get('v2') == '0'),
    'assiston': ('Destekli uçuşu açan', lambda q: q.get('k') == 'assist' and q.get('v2') == '1'),
    'crit': ('Sesli uyarılar: sadece kritik', lambda q: q.get('k') == 'valert' and q.get('v2') == '1'),
    'voff': ('Sesli uyarıları kapatan', lambda q: q.get('k') == 'valert' and q.get('v2') == '0'),
    'chime': ('Uyarı çanını kapatan', lambda q: q.get('k') == 'chime' and q.get('v2') == '0'),
    'hud': ('Ekran uyarılarını kapatan', lambda q: q.get('k') == 'hudwarn' and q.get('v2') == '0'),
    'calm': ('Yanıp sönmeyi azaltan', lambda q: q.get('k') == 'calm' and q.get('v2') == '1'),
}


def report_settings(beacons, visitors, top):
    """How many people mute the sound, lower a volume, turn off assisted flight or the spoken warnings."""
    evs = real_events(beacons, visitors, {'set'})
    if not evs:
        return
    base = len(flyers(beacons, visitors)) or len({vid for _, vid, _, _ in evs})

    def who(group):
        return len(people(evs, SETTING_GROUPS[group][1]))

    muted, lower, zero, assist = who('mute'), who('lower'), who('zero'), who('assist')
    crit, voff, chime, hud, calm = who('crit'), who('voff'), who('chime'), who('hud'), who('calm')
    print(f'\nAyarlar (kişi; uçanların oranı): sesi kapatan {muted} ({pct(muted, base)}) · sesi kısan {lower} ({pct(lower, base)};'
          f' genel sesi sıfıra çeken {zero}) · destekli uçuşu kapatan {assist} ({pct(assist, base)}) · sesli uyarıları kısan'
          f' {crit + voff} ({pct(crit + voff, base)}; sadece kritik {crit}, kapalı {voff}) · uyarı çanı kapalı {chime}'
          f' · ekran uyarıları kapalı {hud} · yanıp sönme azaltılmış {calm}')
    print('  değiştirilen ayarlar (kişi):', top(Counter(k for k, _ in {(q.get('k') or '?', vid) for _, vid, _, q in evs}), 10))


def report_leaderboard(api, api_time, api_own, top):
    if not api and not api_own:
        return
    post = Counter({s: c for (m, p, s), c in api.items() if m == 'POST' and p == '/api/score'})
    gets = sum(c for (m, p, s), c in api.items() if m == 'GET' and p == '/api/top')
    hits = len(api_time.get('GET hit', []))
    print(f"\nLider tablosu: gönderilen skor {post.get('200', 0)} kabul · geçersiz {post.get('400', 0)} · "
          f"sınır (429) {post.get('429', 0)} · diğer {sum(c for s, c in post.items() if s not in ('200', '400', '429'))} · "
          f'tablo görüntüleme {gets} (önbellekten {pct(hits, gets)})'
          + (f" · sen/test: {api_own['/api/score']} gönderim, {api_own['/api/top']} görüntüleme (sayılmadı)" if api_own else ''))
    t = ' · '.join(f'{k} {statistics.median(v) * 1000:.0f} ms' for k, v in sorted(api_time.items()) if v)
    if t:
        print(f'  CloudFront yanıt süresi (medyan): {t}')


def report_retention(days_seen, visitors, beacons, since, target):
    """D1 / D7 return rates of first-time visitors (salted IP + browser hash), overall and for mission players."""
    real = {v: d for v, d in days_seen.items() if not visitors[v]['who']}
    if not real:
        return
    today = dt.datetime.now(IST).date()
    last = today - dt.timedelta(days=1)                       # last complete day
    first_log = since.astimezone(IST).date() + dt.timedelta(days=1)   # the window's first day is partial: no cohort
    first = {v: min(d) for v, d in real.items()}
    played = defaultdict(set)                                 # visitor -> days with a mission start
    daily_played = defaultdict(set)
    for at, vid, _, q in real_events(beacons, visitors, {'mission'}):
        if q.get('st') == 'start':
            played[vid].add(at.astimezone(IST).date())
            if is_daily(q):
                daily_played[vid].add(at.astimezone(IST).date())

    def rate(k, group=None):
        cohort = [v for v, d0 in first.items() if first_log <= d0 and d0 + dt.timedelta(days=k) <= last and (group is None or group(v, d0))]
        back = [v for v in cohort if first[v] + dt.timedelta(days=k) in real[v]]
        return len(back), len(cohort)

    def rolling(k):
        cohort = [v for v, d0 in first.items() if first_log <= d0 and d0 + dt.timedelta(days=k) <= last]
        back = [v for v in cohort if any(first[v] + dt.timedelta(days=i) in real[v] for i in range(1, k + 1))]
        return len(back), len(cohort)

    fmt = lambda r: f'{pct(*r)} ({r[0]}/{r[1]})' if r[1] else 'yeterli kayıt yok'
    print('\nGeri dönüş (ilk kez görülen ziyaretçilerin ertesi gün / 7. gün yeniden gelmesi, İstanbul günleri):')
    print(f'  D1 {fmt(rate(1))} · D7 {fmt(rate(7))} · 7 gün içinde herhangi bir gün {fmt(rolling(7))}')
    y = [v for v, d0 in first.items() if d0 == last and first_log <= d0]
    if y:   # yesterday's newcomers seen again today so far (today is not over: a lower bound of D1)
        print(f'  Dün ilk kez gelenlerden bugün şu ana kadar dönen: {pct(sum(1 for v in y if today in real[v]), len(y))} '
              f'({sum(1 for v in y if today in real[v])}/{len(y)})')
    if played:
        mission_day1 = lambda v, d0: d0 in played.get(v, ())
        print(f'  İlk gün görev oynayan: D1 {fmt(rate(1, mission_day1))} · D7 {fmt(rate(7, mission_day1))}  |  '
              f'oynamayan: D1 {fmt(rate(1, lambda v, d0: not mission_day1(v, d0)))} · D7 {fmt(rate(7, lambda v, d0: not mission_day1(v, d0)))}')
    if daily_played:
        daily_day1 = lambda v, d0: d0 in daily_played.get(v, ())
        print(f'  İlk gün günlük görevi oynayan: D1 {fmt(rate(1, daily_day1))} · D7 {fmt(rate(7, daily_day1))}')
    per_day = Counter(d for days in real.values() for d in days)
    new_day = Counter(first.values())
    print('  Gün (tekil / yeni):', ' · '.join(f'{d:%d.%m} {per_day[d]}/{new_day[d]}' for d in sorted(per_day)[-14:]))
    print('  Sınırlar: ziyaretçi = IP + tarayıcının tuzlu özeti. IP değişince (mobil ağ, modem yeniden bağlanınca) veya tarayıcı\n'
          '  güncellenince aynı kişi yeni sayılır (geri dönüş düşük çıkar); aynı IP ve tarayıcıyı paylaşanlar (ev, okul, operatör\n'
          '  NAT\'ı) tek kişi sayılır (yüksek çıkar). Kayıtlar 30 gün tutulur: pencereden önce gelmiş biri "yeni" görünebilir;\n'
          f'  D7 için en az 9 günlük kayıt gerekir (--days 30).{" Canlıda tarayıcı / Cloudflare önbelleği yalnızca dosya isteği atan (sinyali kapalı) ziyaretçileri gizleyebilir." if target == "production" else ""}\n'
          '  Görev oynayanlarla oynamayanların farkı bir ilişkidir, neden-sonuç değil (görev oynayanlar zaten daha ilgili olabilir).')


def hour_of(at):
    """The Türkiye hour of a UTC time (--hourly rows)."""
    return at.astimezone(IST).replace(minute=0, second=0, microsecond=0)


def release_hours():
    """Git tags release-YYYYMMDD-HHMM (Türkiye time) → {hour: 'HH:MM'} for the --hourly table's last column."""
    import subprocess
    try:
        tags = subprocess.run(['git', '-C', str(ROOT), 'tag', '--list', 'release-*'], capture_output=True, text=True, timeout=10).stdout.split()
    except Exception:
        return {}
    out = {}
    for t in tags:
        m = re.fullmatch(r'release-(\d{8})-(\d{4})', t)
        if m:
            at = dt.datetime.strptime(m[1] + m[2], '%Y%m%d%H%M').replace(tzinfo=IST)
            out[at.replace(minute=0)] = (out.get(at.replace(minute=0), '') + ' ' + f'{at:%H:%M} yayın').strip()
    return out


def report_maps(real, visitors):
    """Per map: people who flew it, flights, minutes (session length) and active minutes (heartbeats)."""
    rows = []
    for m, name in MAPS.items():
        fl = [s for s in real if s['aircraft'] and s['map'] == m]
        if not fl:
            continue
        mins, act = sum(s['minutes'] for s in fl), sum(s['active'] or 0 for s in fl)
        rows.append(f"{name} {len({s['vid'] for s in fl})} kişi · {len(fl)} uçuş · {fmt_min(mins)} (aktif {act} dk)")
    print('Haritalar:', ' | '.join(rows) or '-')


def fps_target(q):
    """Frame rate a heartbeat aims at: its `cap` (frame pacing: 30 on phones, 60 on tablets, the player's setting),
    60 for the display rate (cap 0) and for beacons from before the cap was sent (the old loop drew every refresh)."""
    c = q.get('cap') or ''
    return int(c) if whole(c) and int(c) > 0 else 60


def fps_rel(q):
    """Heartbeat fps as a share of its target (1.0 = the cap is held; a phone at 30 of 30 is not slow)."""
    return min(1.0, int(q['fps']) / fps_target(q))


def report_hourly(hours, first_seen, beacons, visitors, requests, only=None):
    """Hour by hour (Türkiye time), players only: visitors, new visitors (first request in the window), players (a flight
    beacon or an aircraft model download), flights, touch flights, active minutes (heartbeats), take-offs, landings
    (runway), crashes, finished tutorials, fps, phone / X-Instagram share, errors, GB, and the missions columns: görev
    (people who started a mission), ffc (people who opened the free-flight panel), tamam (people who completed a mission
    or a challenge; the landing entry left out), ist (people who flew İstanbul). only = a map id: the beacon columns
    count only that map's sessions (visitor / request columns stay for everyone)."""
    k = hourly_counts(beacons, visitors, requests, only)
    c, fps, frel, players, mis, ffc, done, ist = k.c, k.fps, k.frel, k.players, k.mis, k.ffc, k.done, k.ist
    new = Counter(hour_of(t) for t in first_seen.values())
    rel = release_hours()
    print(f"{'saat (TR)':<11}|{'ziyar.':>6}|{'yeni':>5}|{'oyna.':>5}|{'uçuş':>5}|{'dokun.':>6}|{'aktif dk':>8}|{'kalkış':>6}|{'iniş(pist)':>10}|{'kaza':>5}|"
          f"{'eğit.bitti':>10}|{'fps':>4}|{'hdf%':>4}|{'tel%':>4}|{'X/IG%':>5}|{'hata':>4}|{'GB':>5}|{'görev':>5}|{'ffc':>4}|{'tamam':>5}|{'ist':>4}| yayın")
    for h in sorted(hours):
        r, k, n = hours[h], c[h], len(hours[h]['vis'])
        f = statistics.mean(fps[h]) if fps[h] else 0
        fr = 100 * statistics.mean(frel[h]) if frel[h] else 0
        print(f"{h:%d.%m %H}:00|{n:6d}|{new[h]:5d}|{len(players[h]):5d}|{k['fly']:5d}|{k['touch']:6d}|{k['hb']:8d}|{k['takeoff']:6d}|"
              f"{k['land']:5d}({k['landrw']:2d})  |{k['crash']:5d}|{k['tutdone']:10d}|{f:4.0f}|{fr:4.0f}|{100 * len(r['phone']) / n:4.0f}|{100 * len(r['iab']) / n:5.0f}|"
              f"{k['err']:4d}|{r['bytes'] / 1e9:5.1f}|{len(mis[h]):5d}|{len(ffc[h]):4d}|{len(done[h]):5d}|{len(ist[h]):4d}| {rel.get(h, '')}")
    tot = set().union(*(r['vis'] for r in hours.values())) if hours else set()
    print(f"Toplam tekil ziyaretçi {len(tot)} · görev başlatan {len(set().union(*mis.values())) if mis else 0} · paneli açan "
          f"{len(set().union(*ffc.values())) if ffc else 0} · bitiren {len(set().union(*done.values())) if done else 0} · İstanbul'da uçan "
          f"{len(set().union(*ist.values())) if ist else 0} kişi" + (f' · yalnız {MAPS.get(only, only)} uçuşları' if only else '')
          + ' (saatler Türkiye saati; kişiler anonim ziyaretçi kimliği; sen/test ve botlar hariç)')


def hourly_counts(beacons, visitors, requests, only=None):
    """The beacon / request columns of --hourly per Türkiye hour (report_hourly and the feed's "Saatlik" table)."""
    c = defaultdict(Counter)
    fps, frel = defaultdict(list), defaultdict(list)   # frel: fps as a share of the flight cap
    players, mis, ffc, done, ist = (defaultdict(set) for _ in range(5))
    for evs in beacons.values():
        m = session_map(evs)
        if only and m != only:
            continue
        for at, q, vid in evs:
            if visitors[vid]['who']:
                continue
            h, t, st = hour_of(at), q.get('t'), q.get('st')
            if t == 'fly' and q.get('rs') != '1':   # (a resumed flight is its first page's)
                c[h]['fly'] += 1
                c[h]['touch'] += q.get('in') == 'touch'
                players[h].add(vid)
                if m == 'ist':
                    ist[h].add(vid)
            elif t == 'hb':
                c[h]['hb'] += 1
                if whole(q.get('fps') or ''):
                    fps[h].append(int(q['fps']))
                    frel[h].append(fps_rel(q))
            elif t == 'takeoff':
                c[h]['takeoff'] += 1
            elif t == 'land':
                c[h]['land'] += 1
                c[h]['landrw'] += q.get('rw') == '1'
            elif t == 'crash':
                c[h]['crash'] += 1
            elif t == 'tut' and st == 'done':
                c[h]['tutdone'] += 1
            elif t == 'err' and q.get('x') != 'foreign':
                c[h]['err'] += 1
            elif t == 'mission' and st == 'start':
                mis[h].add(vid)
            elif t == 'ffp' and st == 'open':
                ffc[h].add(vid)
            if st == 'done' and (t == 'mission' or (t == 'ffc' and q.get('id') != 'land')):
                done[h].add(vid)
    for vid, reqs in requests.items():
        if visitors[vid]['who']:
            continue
        hours_of_map = {hour_of(at) for at, uri in reqs if uri.startswith(f'/assets/{only}/')} if only else None
        for at, uri in reqs:
            if uri.startswith('/assets/aircraft/') and uri.endswith('.glb') and not uri.endswith(('_lod.glb', '_cockpit.glb')):
                if hours_of_map is None or hour_of(at) in hours_of_map:
                    players[hour_of(at)].add(vid)
    return SimpleNamespace(c=c, fps=fps, frel=frel, players=players, mis=mis, ffc=ffc, done=done, ist=ist)


def fmt_min(m):
    return f'{m:.0f} dk' if m >= 10 else f'{m:.1f} dk'


def gpu_family(g):
    """GPU family of an `open` beacon's gpu name (src/core/gpu-device.js gpuLabel; builds before 27 Sep 2026 cut Intel /
    AMD APU names to "Intel" / "AMD Radeon" and SwiftShader to "Vulkan 1.3.0")."""
    g = g or ''
    if not g:
        return '?'
    if re.search(r'Basic Render', g, re.I):
        return 'yazılım: MS Basic Render'
    if re.search(r'SwiftShader|^Vulkan 1\.\d', g, re.I):
        return 'yazılım: SwiftShader'
    if re.search(r'llvmpipe|softpipe', g, re.I):
        return 'yazılım: llvmpipe'
    if re.search(r'Apple M\d+ (Pro|Max|Ultra)', g):
        return 'Apple M Pro/Max/Ultra'
    if re.search(r'Apple M\d', g):
        return 'Apple M'
    if g.startswith('Apple GPU'):
        return 'Apple GPU (Safari)'
    for k in ('Adreno', 'Mali', 'Xclipse', 'PowerVR'):
        if k.lower() in g.lower():
            return k
    if re.search(r'NVIDIA|GeForce|Quadro|RTX', g, re.I):
        if re.search(r'\bGTS? \d{3,4}\b|GTX [4-7]\d\d\b|Quadro (K\d|FX|NVS)|MX ?[1-3]\d\d|\b[89]\d0MX?\b', g):
            return 'NVIDIA eski / giriş'
        if re.search(r'RTX', g):
            return 'NVIDIA RTX'
        return 'NVIDIA GTX / MX / Quadro'
    if 'Intel' in g:
        if 'Arc' in g:
            return 'Intel Arc'
        if 'Iris' in g:
            return 'Intel Iris'
        return 'Intel UHD / HD' if re.search(r'UHD|HD', g) else 'Intel (modelsiz, eski sürüm)'
    if re.search(r'Radeon', g, re.I):
        if re.search(r'RX|Pro|R9', g):
            return 'AMD Radeon RX'
        return 'AMD APU (tümleşik)'
    return 'diğer'


def pctile(values, p):
    v = sorted(x for x in values if x is not None)
    if not v:
        return None
    k = (len(v) - 1) * p
    f = int(k)
    c = min(f + 1, len(v) - 1)
    return v[f] + (v[c] - v[f]) * (k - f)


def page_sessions(beacons, visitors):
    """Beacon sessions of players that sent `open`: [(visitor, platform, open, fly, heartbeats, events)]."""
    out = []
    for sid, evs in beacons.items():
        vid = evs[0][2]
        if visitors[vid]['who']:
            continue
        first = next((q for _, q, _ in evs if q.get('t') == 'open'), None)
        if first is None:
            continue
        v = visitors[vid]
        fly = next((q for _, q, _ in evs if q.get('t') == 'fly'), None)
        hbs = [q for _, q, _ in evs if q.get('t') == 'hb' and whole(q.get('fps') or '')]
        out.append((vid, f"{v['browser']}/{v['system']}", first, fly, hbs, [q for _, q, _ in evs]))
    return out


def report_platforms(beacons, visitors, requests, min_n=10):
    """Per browser / system and per system · GPU family (players, pages with `open`): uçuşa geçen (share of pages with a
    flight), yükleme p50 / p90 (fly lt, s), hedef % (heartbeat fps as a share of its cap, mean) and <%80 (share of active
    minutes below 80 % of the cap), çözünürlük (pixel ratio p50: dynamic resolution at its 0.6 floor = the GPU cannot keep
    up), ölü (dead pages reported by the next page of the tab), gfx (context lost / budget step events), hata (own errors).
    Then the visitors whose browser loaded the page but sent no beacon (Do Not Track / GPC, blockers, very quick exits)."""
    rows = page_sessions(beacons, visitors)
    if not rows:
        return
    by_sid_dead = Counter()
    for evs in beacons.values():
        for _, q, vid in evs:
            if q.get('t') == 'dead' and not visitors[vid]['who']:
                by_sid_dead[f"{visitors[vid]['browser']}/{visitors[vid]['system']}"] += 1

    def table(title, key, dead_by=None):
        groups = defaultdict(list)
        for r in rows:
            groups[key(r)].append(r)
        print(f'\n{title}')
        print(f"  {'':<34}{'sayfa':>6}{'uçuş%':>6}{'yük.p50':>8}{'p90':>6}{'hedef%':>7}{'<%80':>6}{'çöz.':>6}{'ölü':>5}{'gfx':>5}{'hata':>5}  kalite (açılış)")
        for k, g in sorted(groups.items(), key=lambda kv: -len(kv[1])):
            if len(g) < min_n:
                continue
            flew = [r for r in g if r[3]]
            lts = [num(r[3].get('lt')) for r in flew]
            hbs = [q for r in g for q in r[4]]
            rel = [fps_rel(q) for q in hbs]
            prs = [num(q.get('pr')) for q in hbs]
            gfx = sum(1 for r in g for q in r[5] if q.get('t') == 'gfx' and q.get('ev') in ('lost', 'budget', 'render'))
            err = sum(1 for r in g for q in r[5] if q.get('t') == 'err' and q.get('x') != 'foreign')
            dead = dead_by[k] if dead_by is not None else sum(1 for r in g for q in r[5] if q.get('t') == 'dead')
            qs = Counter(r[2].get('q') or '?' for r in g)
            f = lambda x, d=1: '-' if x is None else f'{x:.{d}f}'
            print(f"  {str(k)[:33]:<34}{len(g):>6}{100 * len(flew) / len(g):>6.0f}{f(pctile(lts, .5)):>8}{f(pctile(lts, .9)):>6}"
                  f"{f(100 * statistics.mean(rel) if rel else None, 0):>7}{f(100 * sum(1 for x in rel if x < 0.8) / len(rel) if rel else None, 0):>6}"
                  f"{f(pctile(prs, .5), 2):>6}{dead:>5}{gfx:>5}{err:>5}  {' '.join(f'{a} {b}' for a, b in qs.most_common(4))}")

    print('\nPlatformlar (oyuncu sayfaları; en az %d sayfalık gruplar):' % min_n)
    table('Tarayıcı / sistem:', lambda r: r[1], by_sid_dead)
    table('Sistem · ekran kartı ailesi:', lambda r: f"{r[1].split('/')[-1]} · {gpu_family(r[2].get('gpu'))}")
    dcs = Counter(r[2].get('dc') for r in rows if r[2].get('dc'))
    if dcs:
        tiers = Counter(d.split('/')[-1] for d in dcs.elements())
        mq = Counter(r[2].get('mq') for r in rows if r[2].get('mq'))
        print(f"  Cihaz sınıfı (dc, yeni sürümler): {' · '.join(f'{k} {v}' for k, v in tiers.most_common(10))}  |  kalite neden (mq): "
              f"{' · '.join(f'{k} {v}' for k, v in mq.most_common(6))}")
    sw = [r for r in rows if gpu_family(r[2].get('gpu')).startswith('yazılım')]
    if sw:
        act = [max([int(q.get('a', 0) or 0) for q in r[5] if whole(q.get('a') or '')] + [0]) for r in sw if r[3]]
        print(f"  Yazılımla çizen sayfalar: {len(sw)} ({len({r[0] for r in sw})} kişi; {pct(len(sw), len(rows))} tüm sayfaların) · "
              f"aktif dk medyanı {med(act)} · bildirim gösterilen {sum(1 for r in sw for q in r[5] if q.get('t') == 'gfx' and q.get('ev') == 'sw')}")
    # visitors who loaded the page (/) after the first beacon but never sent one
    if beacons:
        t_first = min(e[0] for evs in beacons.values() for e in evs)
        with_beacon = {evs[0][2] for evs in beacons.values()}
        loaded = {vid for vid, reqs in requests.items() if not visitors[vid]['who'] and any(u == '/' and at >= t_first for at, u in reqs)}
        loaded |= {vid for vid in with_beacon if not visitors[vid]['who']}
        silent = Counter(f"{visitors[v]['browser']}/{visitors[v]['system']}" for v in loaded if v not in with_beacon)
        total = Counter(f"{visitors[v]['browser']}/{visitors[v]['system']}" for v in loaded)
        print('  Sinyal göndermeyen ziyaretçi (sayfayı açtı, hiç sinyal yok: DNT / GPC, engelleyici, hemen çıkış): '
              + ' · '.join(f'{k} {pct(silent[k], n)} ({silent[k]}/{n})' for k, n in total.most_common(8)))


def report_mobile(beacons, visitors, top):
    """Phones in social-app webviews and the way out (src/ui/touch-gate.js, src/ui/touch-env.js): pages opened inside an
    app's webview (`open` iab) and the share that flew, the "Tarayıcıda aç" banner (`iab`: show, chrome, copy, close),
    the pages that arrived in a real browser from a webview (`open` hf, marked in the webview's address) and the share of
    them that flew; then the touch screens' pointer media queries (`open` ptr: c / f / n = primary coarse / fine / none,
    F = a fine pointer listed, h = hover) and how many of those pages started with the touch controls (`in`)."""
    rows = page_sessions(beacons, visitors)
    inapp, arrived, ptr = defaultdict(list), defaultdict(list), defaultdict(Counter)
    for vid, plat, first, fly, hbs, evs in rows:
        if first.get('iab'):
            inapp[f"{first['iab']}/{plat.split('/')[-1]}"].append((vid, bool(fly)))
        if first.get('hf'):
            arrived[f"{first['hf']} → {plat}"].append((vid, bool(fly)))
        if first.get('ptr'):
            ptr[plat][(first['ptr'], first.get('in') or '?')] += 1
    ev = real_events(beacons, visitors, {'iab'})
    if not (inapp or arrived or ev or ptr):
        return
    fmt = lambda g: ' · '.join(f"{k} {len(v)} sayfa ({len({x[0] for x in v})} kişi), uçan %{100 * sum(1 for x in v if x[1]) / len(v):.0f}"
                               for k, v in sorted(g.items(), key=lambda kv: -len(kv[1])))
    print('\nUygulama içi tarayıcı (sosyal uygulamaların webview\'i):')
    if inapp:
        print(f'  Webview\'de açılan: {fmt(inapp)}')
    if ev:
        acts = Counter(q.get('st') or q.get('x') or '?' for *_, q in ev)
        print(f"  \"Tarayıcıda aç\" bandı (olay): {top(acts, 6)} · kişi: gören {len(people(ev, lambda q: q.get('st') == 'show'))}, "
              f"dokunan {len(people(ev, lambda q: q.get('x') in ('browser', 'chrome', 'copy')))}")
    print(f"  Webview'den tarayıcıya geçen (hf): {fmt(arrived) if arrived else '-'}")
    for plat, c in sorted(ptr.items(), key=lambda kv: -sum(kv[1].values()))[:8]:
        print(f"  Dokunmatik ekran {plat}: ptr/in {top(Counter({f'{a}/{b}': n for (a, b), n in c.items()}), 6)}")


def device_kind(q, v):
    dc = (q.get('dc') or '').split('/')[0]
    if dc in ('phone', 'tablet', 'desktop'):
        return {'phone': 'telefon', 'tablet': 'tablet', 'desktop': 'masaüstü'}[dc]
    return 'telefon' if v['system'] in ('iOS', 'Android') else 'masaüstü'


VISIT_KINDS = ('masaüstü', 'telefon', 'tablet')


def visit_firsts(beacons, visitors):
    """The first pages of a day that carry the visit fields: [(Türkiye day, open beacon, device kind)], players only."""
    firsts = []
    for evs in beacons.values():
        for at, q, vid in evs:
            if q.get('t') == 'open' and q.get('vd') == '1' and q.get('d0') and not visitors[vid]['who']:
                firsts.append((at.astimezone(IST).date(), q, device_kind(q, visitors[vid])))
    return firsts


def visit_cohorts(firsts):
    """Cohort counts of report_visit_retention: new (d0=0), back {1: D1, 7: D7} and within (first return in 7 days), each
    cohort day -> device -> browsers. Additive over beacon days (the feed sums them per day)."""
    new = defaultdict(Counter)                        # cohort day -> device -> new browsers
    back = {k: defaultdict(Counter) for k in (1, 7)}  # D1 / D7: cohort day -> device -> returned that day
    within = defaultdict(Counter)                     # first return within 7 days
    for day, q, kind in firsts:
        if q.get('vo') == '1' or not whole(q['d0']):
            continue
        d0 = int(q['d0'])
        cohort = day - dt.timedelta(days=d0)
        if d0 == 0:
            new[cohort][kind] += 1
        if d0 in back:
            back[d0][cohort][kind] += 1
        if q.get('vn') == '2' and 1 <= d0 <= 7:
            within[cohort][kind] += 1
    return new, back, within


def report_visit_retention(beacons, visitors):
    """Returning players without any identifier (src/core/telemetry.js, CONTRACTS-SF.md §11): every `open` carries d0 (days
    since this browser's first visit; exact to 14), vn (visit days incl. today), vd=1 on the first page of a day and vo=1
    for browsers that played before the counter existed. A cohort = the browsers whose first page (d0=0, vd=1) fell on a
    day (Türkiye day of the beacon); D1 = those with a first-page-of-the-day beacon at d0=1, D7 at d0=7, "7 gün içinde" =
    first return (vn=2) within d0 1..7. Each browser counts once per day; nobody is identified."""
    firsts = visit_firsts(beacons, visitors)
    print('\nGeri dönen oyuncular (kimliksiz sayaç: tarayıcıdaki ilk ziyaret günü, sadece günlük ilk sayfa):')
    if not firsts:
        print('  Henüz sinyal yok (d0 / vn alanları 27 Eylül 2026 sonrası sürümlerde).')
        return
    today = dt.datetime.now(IST).date()
    last = today - dt.timedelta(days=1)
    kinds = VISIT_KINDS
    new, back, within = visit_cohorts(firsts)

    def rate(num_, den, ok):
        return f'{pct(num_, den)} ({num_}/{den})' if ok and den else '-'
    print(f"  {'kohort':<8}{'yeni':>6}  {'masaüstü/telefon/tablet':<24}{'D1':>13}{'D7':>13}{'7 gün içinde':>15}")
    for c in sorted(new)[-14:]:
        n = sum(new[c].values())
        d1_ok, d7_ok = c + dt.timedelta(days=1) <= last, c + dt.timedelta(days=7) <= last
        print(f"  {c:%d.%m}  {n:>6}  {'/'.join(str(new[c][k]) for k in kinds):<24}{rate(sum(back[1][c].values()), n, d1_ok):>13}"
              f"{rate(sum(back[7][c].values()), n, d7_ok):>13}{rate(sum(within[c].values()), n, d7_ok):>15}")
    for kind in kinds:
        c1 = [c for c in new if c + dt.timedelta(days=1) <= last]
        c7 = [c for c in new if c + dt.timedelta(days=7) <= last]
        n1, n7 = sum(new[c][kind] for c in c1), sum(new[c][kind] for c in c7)
        if n1:
            print(f"  {kind}: D1 {rate(sum(back[1][c][kind] for c in c1), n1, True)} · D7 {rate(sum(back[7][c][kind] for c in c7), n7, bool(c7))} · "
                  f"7 gün içinde {rate(sum(within[c][kind] for c in c7), n7, bool(c7))}")
    by_day = defaultdict(Counter)
    for day, q, kind in firsts:
        vn = q.get('vn') or '1'
        by_day[day]['all'] += 1
        by_day[day]['ret'] += vn != '1'
        by_day[day]['old'] += q.get('vo') == '1' and vn == '1'
    print('  Dönen ziyaretçi (günün ilk sayfalarında daha önce gelmiş tarayıcılar):',
          ' · '.join(f"{d:%d.%m} {pct(c['ret'] + c['old'], c['all'])} ({c['ret'] + c['old']}/{c['all']})" for d, c in sorted(by_day.items())[-10:]))
    print('  Sınırlar: tarayıcı başına sayılır (aynı kişinin telefonu ve bilgisayarı iki tarayıcıdır); site verisini silen, gizli\n'
          '  pencere kullanan veya Do Not Track / GPC açık olan hiç dönmemiş görünür (oran düşük çıkar); gün, oyuncunun kendi takvim\n'
          '  günüdür ama kohort Türkiye gününe göre kurulur (başka saat dilimlerinde bir gün kayabilir); sayaçtan önce oynamış\n'
          '  tarayıcılar (vo=1) kohortlara girmez; D7 için kohorttan sonra 8 günlük kayıt gerekir.')


def report_field(beacons, visitors, key):
    """--field KEY: the values of one beacon field per event type (events and people), players only."""
    per = defaultdict(lambda: defaultdict(set))
    count = defaultdict(Counter)
    for evs in beacons.values():
        for _, q, vid in evs:
            if key in q and not visitors[vid]['who']:
                per[q.get('t')][q[key]].add(vid)
                count[q.get('t')][q[key]] += 1
    print(f'\nAlan "{key}" (olay türüne göre: değer olay/kişi):')
    if not per:
        print('  Bu alanı taşıyan sinyal yok.')
    for t, vals in sorted(per.items(), key=lambda kv: -sum(count[kv[0]].values())):
        print(f"  {t}: " + ' · '.join(f'{v} {count[t][v]}/{len(p)}' for v, p in sorted(vals.items(), key=lambda kv: -count[t][kv[0]])[:12]))


def report_extras(beacons, visitors, top):
    """Fields other modules add (hook): `as` (assisted flight, src/flight/assist.js: sent on `fly` and outcome events) →
    per value the flights and their outcomes (take-off, runway landings, crashes per flight); other events carrying it
    are counted (details: --field as). The `set` beacons (settings) have their own line (report_settings)."""
    flights = defaultdict(list)
    for evs in beacons.values():
        vid = evs[0][2]
        if visitors[vid]['who']:
            continue
        fly = next((q for _, q, _ in evs if q.get('t') == 'fly'), None)
        if fly is not None and 'as' in fly:
            kinds = [q.get('t') for _, q, _ in evs]
            flights[fly['as']].append((vid, 'takeoff' in kinds, sum(1 for _, q, _ in evs if q.get('t') == 'land' and q.get('rw') == '1'), kinds.count('crash')))
    if flights:
        print('\nDestekli uçuş (fly as=…): ' + ' | '.join(
            f"as={k}: {len(v)} uçuş ({len({x[0] for x in v})} kişi) · kalkış {pct(sum(1 for x in v if x[1]), len(v))} · pist inişi/uçuş "
            f"{sum(x[2] for x in v) / len(v):.2f} · kaza/uçuş {sum(x[3] for x in v) / len(v):.2f}" for k, v in sorted(flights.items())))
    others = Counter(q.get('t') for evs in beacons.values() for _, q, vid in evs if 'as' in q and q.get('t') != 'fly' and not visitors[vid]['who'])
    if others:
        print(f"  'as' taşıyan diğer olaylar: {top(others, 8)} (ayrıntı: --field as)")
    ev = real_events(beacons, visitors, {'assist'})   # src/ui/assist-hud.js: st = app (assisted approach: via button / gear), tip, …
    if ev:
        sts = sorted({q.get('st') or '?' for *_, q in ev})
        print('Destekli uçuş olayları (assist, kişi / olay): ' + ' · '.join(
            f"{st} {len(people(ev, lambda q, st=st: (q.get('st') or '?') == st))}/{sum(1 for *_, q in ev if (q.get('st') or '?') == st)}" for st in sts)
            + (f" · yaklaşma nasıl: {top(Counter(q.get('via') or '?' for *_, q in ev if q.get('st') == 'app'), 4)}" if any(q.get('st') == 'app' for *_, q in ev) else ''))


def flight_device(evs, visitor):
    """phone / tablet / desktop of a beacon session: the `open` device class (dc), else touch + screen size, else the UA."""
    op = next((q for _, q, _ in evs if q.get('t') == 'open'), {})
    dc = (op.get('dc') or '').split('/')[0]
    if dc in ('phone', 'tablet', 'desktop'):
        return dc
    touch = op.get('touch') == '1' or any(q.get('in') == 'touch' for _, q, _ in evs if q.get('t') == 'fly')
    w, h = num(op.get('w')), num(op.get('h'))
    if visitor['system'] in ('iOS', 'Android') or touch:
        return 'phone' if (w and h and min(w, h) <= 500) or (not w and visitor['system'] in ('iOS', 'Android')) else 'tablet'
    return 'desktop'


def assist_flights(beacons, visitors):
    """The flights of report_assist per assisted-flight state ('1' / '0' / '?'): ground start, take-offs, landings,
    runway landings, assisted approaches, crash causes, device, the session's first beacon time (`at`) and id."""
    rows = defaultdict(list)
    for sid, evs in beacons.items():
        vid = evs[0][2]
        if visitors[vid]['who']:
            continue
        fly = next((q for _, q, _ in evs if q.get('t') == 'fly'), None)
        if fly is None or fly.get('rs') == '1':   # (a flight resumed after a graphics failure: its first page has it)
            continue
        outcome = [q for _, q, _ in evs if q.get('t') in ('takeoff', 'land', 'crash')]
        state = fly.get('as') or next((q.get('as') for q in outcome if q.get('as')), '?')
        sp = fly.get('sp') or ''
        land = [q for q in outcome if q.get('t') == 'land']
        rows[state].append({
            'ground': not sp.startswith('AIR') and not fly.get('mi'), 'to': sum(1 for q in outcome if q.get('t') == 'takeoff'),
            'ld': len(land), 'rw': sum(1 for q in land if q.get('rw') == '1'), 'aa': sum(1 for q in land if q.get('aa') == '1'),
            'cr': [q.get('r') or '?' for q in outcome if q.get('t') == 'crash'], 'dev': flight_device(evs, visitors[vid]),
            'at': evs[0][0], 'sid': sid,
        })
    return rows


def report_assist(beacons, visitors, top):
    """Take-off / landing / crash funnel per assisted-flight state (src/flight/assist.js, "Destekli uçuş"): `as` on the
    `fly` beacon (main.js hook) or else on the flight's first outcome event (takeoff / land / crash, src/ui/tutorial.js);
    '?' = builds before the field. Per state: flights, share of ground starts with a take-off, take-offs, landings and
    runway landings per take-off, flights with a runway landing, crashes per flight / per take-off, the top crash causes,
    landings flown with the assisted approach ("İnişe geç", aa=1); then take-off share and runway landings per take-off by
    device. Flights are page sessions with a `fly` beacon; players only."""
    rows = assist_flights(beacons, visitors)
    if not rows:
        return
    name = {'1': 'destekli', '0': 'desteksiz', '?': 'bilinmiyor (eski sürüm)'}
    print('\nKalkış / iniş hunisi, destekli uçuşa göre (as; uçuş = fly sinyali olan sayfa oturumu):')
    for k in ('1', '0', '?'):
        fl = rows.get(k)
        if not fl:
            continue
        n, g = len(fl), [f for f in fl if f['ground']]
        to, ld, rw = sum(f['to'] for f in fl), sum(f['ld'] for f in fl), sum(f['rw'] for f in fl)
        cr = Counter(c for f in fl for c in f['cr'])
        print(f"  {name[k]:<24} uçuş {n} · yerden kalkış yapan {pct(sum(1 for f in g if f['to']), len(g))} · kalkış {to} · iniş/kalkış "
              f"{ld / max(to, 1):.2f} (pist {rw / max(to, 1):.2f}) · pist inişi yapan uçuş {pct(sum(1 for f in fl if f['rw']), n)} · kaza/uçuş "
              f"{sum(cr.values()) / n:.2f} (kaza/kalkış {sum(cr.values()) / max(to, 1):.2f})"
              + (f" · İnişe geç ile iniş {sum(f['aa'] for f in fl)}" if k == '1' else '') + (f" · kaza nedenleri: {top(cr, 4)}" if cr else ''))
        by = defaultdict(list)
        for f in fl:
            by[f['dev']].append(f)
        print('    ' + ' · '.join(f"{d} {len(v)} uçuş: kalkış {pct(sum(1 for f in v if f['ground'] and f['to']), sum(1 for f in v if f['ground']))}, pist inişi/kalkış "
                                  f"{sum(f['rw'] for f in v) / max(sum(f['to'] for f in v), 1):.2f}" for d, v in sorted(by.items(), key=lambda kv: -len(kv[1]))))
    report_approach_crashes(beacons, visitors)
    report_approach_drops(beacons, visitors)
    report_assist_off(beacons, visitors, top)


APP_STAGES = {'gate': 'yaklaşmaya giderken', 'out': 'uzaklaşırken', 'in': 'hizalanırken', 'final': 'son yaklaşmada', 'rollout': 'pistte',
              'slow': 'yavaşlarken (helikopter)', 'descend': 'alçalırken (helikopter)', 'water': 'suyun üstünde (helikopter)',
              'blocked': 'yer ararken (helikopter)', 'off': 'yardım bitmişti (son 30 sn)'}   # src/core/flight-stats.js APP_STAGES
APP_HANDS = {'0': 'çubuğa ve gaza dokunulmamış', 's': 'çubuk', 'l': 'gaz kolu', 'sl': 'çubuk ve gaz kolu', 'a': 'otopilot', 'sa': 'otopilot ve çubuk',
             'la': 'otopilot ve gaz kolu', 'sla': 'otopilot, çubuk ve gaz kolu'}
APP_ROTOR = {'slow', 'descend', 'water', 'blocked'}   # the stages of a helicopter (its lever is not looked at: no hands line)
APP_GAP, APP_HIT = dt.timedelta(seconds=60), dt.timedelta(seconds=3)   # a touchdown and its bounces, and a crash in the roll-out; a crash right at the touchdown


def assisted_approaches(beacons, visitors):
    """How each assisted approach ended: [(visitor, 'crash' | 'land', event)], players only, from the builds that say so
    (`hn` of src/core/flight-stats.js; older ones send `land` aa=1 but nothing on a crash, and would make every rate look good).
    Landings of a page within APP_GAP are one approach (bounces), and a crash while the help still brakes (roll-out; a helicopter's
    let-down), or right at the touchdown, is its outcome. A crash always ends an approach, and any other crash is one of its own."""
    out, last = [], {}
    for at, vid, sid, q in sorted(real_events(beacons, visitors, {'crash', 'land'}), key=lambda e: (e[0], num(e[3].get('n')) or 0)):   # (the log's times are whole seconds)
        if not q.get('hn'):
            continue
        kind, prev = q['t'], last.get(sid)
        off = kind == 'crash' and q.get('aa') == 'off' and prev and out[prev[1]][2].get('aa') == '1'   # (a good landing, power up, and then)
        gap = APP_GAP if kind == 'land' or q.get('aa') in ('rollout', 'descend') else APP_HIT
        i = prev[1] if prev and at - prev[0] <= gap and not off else len(out)
        if i == len(out):
            out.append((vid, kind, q))
        elif kind == 'crash':
            out[i] = (vid, kind, q)
        if kind == 'crash':
            last.pop(sid, None)
        else:
            last[sid] = (at, i)
    return out


def by_people(pairs, min_people=5):
    """[(name, count)] of (visitor, name) pairs, most first; names of fewer than `min_people` visitors together as "diğer",
    and that left out when it is such a group itself (or the only one)."""
    who, n = defaultdict(set), Counter()
    for vid, name in pairs:
        who[name].add(vid)
        n[name] += 1
    big = [(k, c) for k, c in n.most_common() if len(who[k]) >= min_people and k != 'diğer']
    rest = [k for k in n if k not in dict(big)]
    return big + ([('diğer', sum(n[k] for k in rest))] if big and rest and len(set().union(*(who[k] for k in rest))) >= min_people else [])


def shares_by_people(pairs, min_people=5):
    """by_people as percentages of the names shown ('' when only one is and there are others: the rest would give a small group away)."""
    pairs = list(pairs)
    rows = by_people(pairs, min_people)
    if len({k for _, k in pairs}) == 1 and rows:
        return f'{rows[0][0]} %100'
    return ' · '.join(f'{k} %{share(c, sum(n for _, n in rows)):.0f}' for k, c in rows) if len(rows) > 1 else ''


def share_of_people(yes, no, min_people=5):
    """The share of `yes` in yes + no (lists with a visitor per case) as a text, or None when either side is 1 to
    `min_people` - 1 visitors: the share would tell about them."""
    a, b = len(set(yes)), len(set(no))
    return None if 0 < a < min_people or 0 < b < min_people or not a + b else pct(len(yes), len(yes) + len(no))


def report_approach_crashes(beacons, visitors, min_people=5):
    """The assisted approach ("İnişe geç", the gear lowered near a runway, a helicopter's hover hold let down): how it ended by engines, and of the crashes `aa`
    the stage, `rd` km to the runway, `hn` who had the controls in the last 10 s, next to the same of the landings. The help is to
    be better than none with dead engines too. A crash after the help had ended (`off`) is told apart: landings after it are
    counted there too. Nothing about fewer than `min_people` players."""
    ap = assisted_approaches(beacons, visitors)
    on = lambda kind, q: q.get('aa') == '1' if kind == 'land' else q.get('aa') != 'off'   # flying at the end
    crashed = [(v, q) for v, k, q in ap if k == 'crash']
    if len({v for v, _ in crashed}) < min_people:
        return
    line = lambda pairs: ' · '.join(f'{k} {n}' for k, n in by_people(pairs, min_people)) or '-'
    print(f'\nYaklaşma yardımı ("İnişe geç", piste yakın tekerlek açma, helikopteri askıdan indirme): düşen yaklaşmalar')
    print(f"  aşama: {line((v, APP_STAGES.get(q.get('aa'), 'diğer')) for v, q in crashed)}")
    print(f"  piste km: {line((v, q['rd'] if q['rd'] in ('0-2', '2-5', '5-15', '15+') else 'diğer') for v, q in crashed if q.get('rd'))}")
    rotor = lambda q: q.get('ac') == 'uh60' or q.get('aa') in APP_ROTOR
    auto = lambda q: 'a' in q['hn'] and q['hn'] in APP_HANDS   # (the autopilot flew it)
    for k, name in (('crash', 'düşenlerde'), ('land', 'inenlerde')):   # (fixed wing with the help flying: a helicopter's lever is not looked at)
        rows = [(v, APP_HANDS.get(q['hn'], 'diğer')) for v, kind, q in ap if kind == k and on(k, q) and not rotor(q)]
        if len({v for v, _ in rows}) >= min_people:
            print(f'  son 10 sn kumanda, {name}: {line(rows)}')
    help_ = lambda eo: lambda k, q: on(k, q) and not rotor(q) and not auto(q) and (q.get('eo') or '') == eo
    for want, name in ((help_(''), 'yardım sürerken, motorlar çalışıyor'), (help_('p'), 'yardım sürerken, bir motor durmuş'), (help_('a'), 'yardım sürerken, bütün motorlar durmuş'),
                       (lambda k, q: on(k, q) and not rotor(q) and auto(q), 'otopilot uçururken'), (lambda k, q: on(k, q) and rotor(q), 'helikopter (askıda alçalma da sayılır)'),
                       (lambda k, q: not on(k, q), 'yardım biteli 30 sn olmamış')):
        c, l = ([v for v, kind, q in ap if kind == k and want(kind, q)] for k in ('crash', 'land'))
        if len({*c, *l}) >= min_people:
            x = share_of_people(c, l, min_people)
            print(f"  {name}: {len(c) + len(l)} yaklaşma, " + (f'{x} düştü' if x else f'düşen ya da inen {min_people} kişiden az'))


def report_approach_drops(beacons, visitors, min_people=5):
    """Assisted approaches the player ended: the ✕ (`assist` st=drop) or the whole assisted flight switched off in the middle of one
    (st=off with `aa`): at what stage `aa` and how far from the runway `rd`. Nothing about fewer than `min_people` players."""
    ev = [(vid, q) for _, vid, _, q in real_events(beacons, visitors, {'assist'}) if q.get('aa') and q.get('st') in ('drop', 'off')]
    for st, name in (('drop', '✕ ile bırakılan yaklaşmalar'), ('off', 'yaklaşırken çipten kapatılan destekli uçuş')):   # (no totals: the rest would give a small group away)
        X = [(v, q) for v, q in ev if q['st'] == st]
        stage, km = (' · '.join(f'{k} {n}' for k, n in by_people(p, min_people)) for p in (
            [(v, APP_STAGES.get(q['aa'], 'diğer')) for v, q in X], [(v, q['rd'] if q['rd'] in ('0-2', '2-5', '5-15', '15+') else 'diğer') for v, q in X if q.get('rd')]))
        if stage or km:
            print(f"  Yaklaşma yardımı, {name}: aşama: {stage or '-'} · piste km: {km or '-'}")


def report_assist_off(beacons, visitors, top):
    """Açma / kapatma: the "DESTEKLİ UÇUŞ" chip on the flight screen and Ayarlar (people, players only). The chip: on →
    `assist` st=chip (tapped, the question "Destekli uçuşu kapat?"), st=off via=chip ("Kapat"), st=keep (Vazgeç / a second
    tap / the 4 s timeout / the chip hid); off → st=on via=chip (one tap). Its switch sends the `set` k=assist beacon too
    (v2=0 off, v2=1 on), so Ayarlar = `set` people without the chip's own event. How far into the page the chip's "Kapat"
    came (median minutes). Callouts pointing at the chip (st=hint): k=start (a new player's first flights, `as` = the
    state then) and k=crash (the one-time suggestion after two crashes with the assist off) → the same page's chip taps
    that followed."""
    ev = real_events(beacons, visitors, {'assist'})
    chip = [x for x in ev if x[3].get('st') in ('chip', 'off', 'keep', 'on')]
    hints = [x for x in ev if x[3].get('st') == 'hint']
    sets = real_events(beacons, visitors, {'set'})
    off_set = people(sets, lambda q: q.get('k') == 'assist' and q.get('v2') == '0')
    on_set = people(sets, lambda q: q.get('k') == 'assist' and q.get('v2') == '1')
    if not chip and not off_set and not on_set and not hints:
        return
    st = lambda name: (lambda q: q.get('st') == name)
    tapped, keep = people(chip, st('chip')), people(chip, st('keep'))
    off, on = people(chip, lambda q: q.get('st') == 'off' and q.get('via') == 'chip'), people(chip, lambda q: q.get('st') == 'on' and q.get('via') == 'chip')
    keeps = Counter(q.get('via') or '?' for *_, q in chip if q.get('st') == 'keep')
    mins = [num(q.get('m')) for *_, q in chip if q.get('st') == 'off']
    base = len(flyers(beacons, visitors))
    n = lambda name: sum(1 for *_, q in chip if q.get('st') == name)
    print(f"  Açma / kapatma (çip): açıkken dokunan {len(tapped)} kişi ({n('chip')} kez) → \"Kapat\" {len(off)} kişi "
          f"({pct(len(off), len(tapped))}; uçanların {pct(len(off), base)}; sayfada medyan {med(mins, '{:.1f}')} dk) · vazgeçen {len(keep - off)} kişi "
          f"({top(keeps, 5)}) · kapalıyken dokunup açan {len(on)} kişi ({n('on')} kez; uçanların {pct(len(on), base)}) · Ayarlar'dan kapatan "
          f"{len(off_set - off)} kişi · Ayarlar'dan açan {len(on_set - on)} kişi")
    if hints:
        # the chip taps after a callout in the same page session
        after = defaultdict(list)
        for at, vid, sid, q in chip:
            after[sid].append((at, q))
        def then(kind, pred):
            return {vid for at, vid, sid, q in hints if q.get('k') == kind and any(t >= at and pred(x) for t, x in after.get(sid, ()))}
        start = [x for x in hints if x[3].get('k') == 'start']
        crash = people(hints, lambda q: q.get('k') == 'crash')
        s_on, s_off = people(start, lambda q: q.get('as') == '1'), people(start, lambda q: q.get('as') == '0')
        print(f"  Hatırlatmalar: başlangıç ({len(start)} kez) açıkken gören {len(s_on)} kişi → aynı sayfada kapatan "
              f"{len(then('start', lambda q: q.get('st') == 'off') & s_on)} · kapalıyken gören {len(s_off)} kişi → aynı sayfada açan "
              f"{len(then('start', lambda q: q.get('st') == 'on') & s_off)} · iki kazadan sonra öneri gören {len(crash)} kişi → aynı sayfada açan "
              f"{len(then('crash', lambda q: q.get('st') == 'on'))} ({pct(len(then('crash', lambda q: q.get('st') == 'on')), len(crash))})")


def report_comeback(beacons, visitors, top):
    """Reasons to come back (src/retention/**, owned by the retention work; CONTRACTS-SF.md §11): the daily streak
    (`streak`: day with b = streak bucket and k = what finished the day, badge, pick, open), the weekly challenge (`wk`:
    show / play / submit with the week's pick in id), challenge links (`chl`: open / beat / lost / back), the "Yenilikler"
    card (`news`: show / close), the home-screen suggestion (`inst`: show with p = android | ios, accept / dismiss / later /
    installed) and the landing challenges (`ffc` ids lseries / dland, `ffp` final = "Son yaklaşmaya git"). People =
    anonymous visitors, players only."""
    ev = real_events(beacons, visitors, {'streak', 'wk', 'chl', 'news', 'inst'})
    lc = [e for e in real_events(beacons, visitors, {'ffc', 'ffp'}) if e[3].get('id') in ('lseries', 'dland')]
    if not ev and not lc:
        print('\nGeri gelme özellikleri (seri, haftanın görevi, beni geç, yenilikler, ana ekran): henüz sinyal yok.')
        return
    t = lambda name, st=None: [e for e in ev if e[3].get('t') == name and (st is None or e[3].get('st') == st)]
    print('\nGeri gelme özellikleri:')
    days = t('streak', 'day')
    if days:
        order = ['1', '2', '3-6', '7-13', '14-29', '30+']
        b = Counter(q.get('b') or '?' for *_, q in days)
        print(f"  Seri: seriye gün ekleyen {len(people(days))} kişi ({len(days)} gün) · seri uzunluğu: "
              + ' · '.join(f'{k} gün {b[k]}' for k in order if b[k])
              + f" · günü bitiren: {top(Counter({'m': 'görev', 'l': 'iniş', 'a': '2 dk uçuş', 'c': 'serbest görev'}.get(q.get('k'), q.get('k') or '?') for *_, q in days), 4)}"
              + f" · rozet: {top(Counter(q.get('id') or '?' for *_, q in t('streak', 'badge')), 6)}"
              + f" · kartı açan {len(people(t('streak', 'open')))} kişi, rozet seçen {len(people(t('streak', 'pick')))} kişi")
    if t('wk'):
        print(f"  Haftanın görevi: sıralamasını gören {len(people(t('wk', 'show')))} kişi · menüden başlatan {len(people(t('wk', 'play')))} kişi · "
              f"haftalık sıralamaya giren {len(people(t('wk', 'submit')))} kişi ({len(t('wk', 'submit'))} gönderim, gönderilemeyen {len(t('wk', 'fail'))}) · "
              f"görevler: {top(Counter(q.get('id') or '?' for *_, q in t('wk', 'play') + t('wk', 'submit')), 4)}")
    if t('chl'):
        lost = Counter(q.get('o') or '?' for *_, q in t('chl', 'lost'))
        print(f"  Beni geç bağlantısı: açan {len(people(t('chl', 'open')))} kişi · geçen {len(people(t('chl', 'beat')))} kişi · geçemeyen "
              f"{len(people(t('chl', 'lost')))} kişi ({top(lost, 3)}) · skorunu geri gönderen {len(people(t('chl', 'back')))} kişi · "
              f"görevler: {top(Counter(q.get('id') or '?' for *_, q in t('chl', 'open')), 4)}")
    if t('news'):
        print(f"  Yenilikler kartı: gören {len(people(t('news', 'show')))} kişi · kapatan {len(people(t('news', 'close')))} kişi · sürüm: "
              f"{top(Counter(q.get('id') or '?' for *_, q in t('news', 'show')), 3)}")
    if t('inst'):
        shown = t('inst', 'show')
        print(f"  Ana ekrana ekle: önerilen {len(people(shown))} kişi ({top(Counter(q.get('p') or '?' for *_, q in shown), 2)}; "
              f"{top(Counter(q.get('via') or '?' for *_, q in shown), 2)}) · kabul {len(people(t('inst', 'accept')))} · reddeden "
              f"{len(people(t('inst', 'dismiss')))} · sonra {len(people(t('inst', 'later')))} · yükleyen {len(people(t('inst', 'installed')))}")
    if lc:
        for i, name in (('lseries', 'İniş serisi'), ('dland', 'Günün inişi')):
            e = [x for x in lc if x[3].get('id') == i]
            if not e:
                continue
            done = [q for *_, q in e if q.get('t') == 'ffc' and q.get('st') == 'done']
            print(f"  {name}: tamamlayan {len(people([x for x in e if x[3].get('t') == 'ffc' and x[3].get('st') == 'done']))} kişi ({len(done)} kez; "
                  f"destekli {sum(1 for q in done if q.get('as') == '1')}) · puan medyanı {med([num(q.get('score')) for q in done])} · "
                  f"\"Son yaklaşmaya git\" {sum(1 for *_, q in e if q.get('t') == 'ffp' and q.get('st') == 'final')} kez "
                  f"({len(people([x for x in e if x[3].get('t') == 'ffp' and x[3].get('st') == 'final']))} kişi)")


# New-feature fields (src/core/flight-stats.js): livery, fuel mode, flares, smoke, cockpit share and the crash context.
# One `fly` per page session carries lv / fu / fm (its `end` repeats lv / fu / fm / rs and mi=1: the fallback when `fly`
# was lost); rs=1 = a flight resumed on a new page after a graphics failure: its take-offs, landings and crashes count,
# not as a second flight and without its partial summary (the flight and its summary are its first page's); takeoff /
# land / crash of the same session join it; the cumulative
# summary (fs, smk, ck) is read from the session's last land / crash / end (highest n: `end` may come twice after the
# back-forward cache, or never when the page is killed). Pages without lv (older builds) are left out. Every value is
# checked against a fixed list or clamped: the beacon endpoint is public, so a forged value must not grow the state.
# places of src/core/flight-log.js by code (`vp`, `ub`, `ap`): airports, landmarks, cities; tests/flight-log.test.mjs holds this list to the maps
VISIT_TR = {
    'KSFO': 'San Francisco Havalimanı', 'KOAK': 'Oakland', 'KNGZ': 'Alameda Hava Üssü', 'LTFM': 'İstanbul Havalimanı', 'LTFJ': 'Sabiha Gökçen',
    'LTBA': 'Atatürk Havalimanı', 'LTAC': 'Ankara Esenboğa', 'LTBJ': 'İzmir Adnan Menderes', 'LTBL': 'İzmir Çiğli', 'LCEN': 'Lefkoşa Ercan',
    'LCGK': 'Geçitkale', 'LTAB': 'Ankara Güvercinlik', 'LTAD': 'Ankara Etimesgut', 'LTAE': 'Ankara Mürted', 'LTAF': 'Adana Şakirpaşa',
    'LTAG': 'Adana İncirlik', 'LTAH': 'Afyon', 'LTAI': 'Antalya', 'LTAJ': 'Gaziantep', 'LTAL': 'Kastamonu', 'LTAN': 'Konya', 'LTAO': 'Malatya Tulga',
    'LTAP': 'Amasya Merzifon', 'LTAR': 'Sivas Nuri Demirağ', 'LTAS': 'Zonguldak Çaycuma', 'LTAT': 'Malatya Erhaç', 'LTAU': 'Kayseri Erkilet',
    'LTAV': 'Eskişehir Sivrihisar', 'LTAW': 'Tokat', 'LTAY': 'Denizli Çardak', 'LTAZ': 'Nevşehir Kapadokya', 'LTBD': 'Aydın Çıldır',
    'LTBF': 'Balıkesir Merkez', 'LTBG': 'Balıkesir Bandırma', 'LTBH': 'Çanakkale', 'LTBI': 'Eskişehir', 'LTBN': 'Kütahya', 'LTBO': 'Uşak',
    'LTBP': 'Yalova', 'LTBQ': 'Kocaeli Cengiz Topel', 'LTBR': 'Bursa Yenişehir', 'LTBS': 'Muğla Dalaman', 'LTBT': 'Manisa Akhisar',
    'LTBU': 'Tekirdağ Çorlu', 'LTBV': 'Bodrum Imsık', 'LTBW': 'İstanbul Hezarfen', 'LTBX': 'İstanbul Samandıra', 'LTBY': 'Eskişehir Hasan Polatkan',
    'LTBZ': 'Kütahya Zafer', 'LTCA': 'Elazığ', 'LTCB': 'Ordu-Giresun', 'LTCC': 'Diyarbakır', 'LTCD': 'Erzincan', 'LTCE': 'Erzurum', 'LTCF': 'Kars',
    'LTCG': 'Trabzon', 'LTCI': 'Van', 'LTCJ': 'Batman', 'LTCK': 'Muş', 'LTCL': 'Siirt', 'LTCM': 'Sinop', 'LTCN': 'Kahramanmaraş', 'LTCO': 'Ağrı',
    'LTCP': 'Adıyaman', 'LTCR': 'Mardin', 'LTCS': 'Şanlıurfa', 'LTCT': 'Iğdır', 'LTCU': 'Bingöl', 'LTCV': 'Şırnak', 'LTCW': 'Yüksekova',
    'LTDA': 'Hatay', 'LTDB': 'Çukurova', 'LTFA': 'İzmir Kaklıç', 'LTFB': 'Selçuk Efes', 'LTFC': 'Isparta', 'LTFD': 'Balıkesir Koca Seyit',
    'LTFE': 'Milas-Bodrum', 'LTFG': 'Gazipaşa-Alanya', 'LTFH': 'Samsun Çarşamba', 'LTFK': 'Gökçeada', 'LTFL': 'Keşan', 'LTFN': 'Isparta Kılıç',
    'LTFO': 'Rize-Artvin', 'LTBK': 'İzmir Gaziemir',
    'ggb': 'Golden Gate', 'baybr': 'Bay Bridge', 'sfmerkez': 'San Francisco merkezi', 'alcatraz': 'Alcatraz', 'sutro': 'Sutro Kulesi',
    'oakliman': 'Oakland Limanı', 'treasure': 'Treasure Island', 'angel': 'Angel Adası', 'tarihiyar': 'Tarihî Yarımada', 'kizkulesi': 'Kız Kulesi',
    'camlica': 'Çamlıca', 'levent': 'Levent', 'bogazici': '15 Temmuz Köprüsü', 'fsm': 'Fatih Sultan Mehmet Köprüsü',
    'yss': 'Yavuz Sultan Selim Köprüsü', 'galatakop': 'Galata Köprüsü', 'ataturkko': 'Atatürk Köprüsü', 'halicmetr': 'Haliç Metro Köprüsü',
    'halickop': 'Haliç Köprüsü', 'adalar': 'Adalar', 'anitkabir': 'Anıtkabir', 'osmangazi': 'Osmangazi Köprüsü', 'cank1915': '1915 Çanakkale Köprüsü',
    'adana': 'Adana', 'adiyaman': 'Adıyaman', 'afyonkara': 'Afyonkarahisar', 'agri': 'Ağrı', 'amasya': 'Amasya', 'ankara': 'Ankara',
    'antalya': 'Antalya', 'artvin': 'Artvin', 'aydin': 'Aydın', 'balikesir': 'Balıkesir', 'bilecik': 'Bilecik', 'bingol': 'Bingöl',
    'bitlis': 'Bitlis', 'bolu': 'Bolu', 'burdur': 'Burdur', 'bursa': 'Bursa', 'canakkale': 'Çanakkale', 'cankiri': 'Çankırı', 'corum': 'Çorum',
    'denizli': 'Denizli', 'diyarbaki': 'Diyarbakır', 'edirne': 'Edirne', 'elazig': 'Elazığ', 'erzincan': 'Erzincan', 'erzurum': 'Erzurum',
    'eskisehir': 'Eskişehir', 'gaziantep': 'Gaziantep', 'giresun': 'Giresun', 'gumushane': 'Gümüşhane', 'hakkari': 'Hakkâri', 'antakya': 'Antakya',
    'isparta': 'Isparta', 'mersin': 'Mersin', 'istanbul': 'İstanbul', 'izmir': 'İzmir', 'kars': 'Kars', 'kastamonu': 'Kastamonu',
    'kayseri': 'Kayseri', 'kirklarel': 'Kırklareli', 'kirsehir': 'Kırşehir', 'izmit': 'İzmit', 'konya': 'Konya', 'kutahya': 'Kütahya',
    'malatya': 'Malatya', 'manisa': 'Manisa', 'kahramanm': 'Kahramanmaraş', 'mardin': 'Mardin', 'mugla': 'Muğla', 'mus': 'Muş',
    'nevsehir': 'Nevşehir', 'nigde': 'Niğde', 'ordu': 'Ordu', 'rize': 'Rize', 'adapazari': 'Adapazarı', 'samsun': 'Samsun', 'siirt': 'Siirt',
    'sinop': 'Sinop', 'sivas': 'Sivas', 'tekirdag': 'Tekirdağ', 'tokat': 'Tokat', 'trabzon': 'Trabzon', 'tunceli': 'Tunceli',
    'sanliurfa': 'Şanlıurfa', 'usak': 'Uşak', 'van': 'Van', 'yozgat': 'Yozgat', 'zonguldak': 'Zonguldak', 'aksaray': 'Aksaray', 'bayburt': 'Bayburt',
    'karaman': 'Karaman', 'kirikkale': 'Kırıkkale', 'batman': 'Batman', 'sirnak': 'Şırnak', 'bartin': 'Bartın', 'ardahan': 'Ardahan',
    'igdir': 'Iğdır', 'yalova': 'Yalova', 'karabuk': 'Karabük', 'kilis': 'Kilis', 'osmaniye': 'Osmaniye', 'duzce': 'Düzce', 'bodrum': 'Bodrum',
    'marmaris': 'Marmaris', 'fethiye': 'Fethiye', 'alanya': 'Alanya', 'kusadasi': 'Kuşadası', 'cesme': 'Çeşme', 'lefkosa': 'Lefkoşa',
    'girne': 'Girne', 'gazimagus': 'Gazimağusa', 'agridagi': 'Ağrı Dağı', 'suphandag': 'Süphan Dağı', 'kackardag': 'Kaçkar Dağı',
    'erciyesda': 'Erciyes Dağı', 'hasandagi': 'Hasan Dağı', 'uludag': 'Uludağ', 'nemrutdag': 'Nemrut Dağı', 'munzurdag': 'Munzur Dağları',
    'kapadokya': 'Kapadokya', 'pamukkale': 'Pamukkale', 'gokceada': 'Gökçeada', 'bozcaada': 'Bozcaada', 'marmaraad': 'Marmara Adası',
}
# livery ids of the aircraft's liveries.json (a new paint needs a line here, or it is counted as 'other')
LIVERY_TR = {'std': 'Standart', 'soloturk': 'SoloTürk', 'turkishstars': 'Türk Yıldızları',
             'panterler': 'Panterler', '50yil': '50. Yıl', 'ataturk': 'Atatürk', '60yil': '60. Yıl', 'nato70': 'NATO 70',
             'panter': 'Panter', 'kamuflaj': 'Kamuflaj',
             'kaplan2016': 'Kaplan 2016', 'ayyildiz': 'Ay yıldızlı kaplan', 'soloturkgri': 'SoloTürk, gri', 'gri': '192 Filo gri',
             'kaplan2014': 'Kaplan 2014, kırmızı', 'kaplan2014mavi': 'Kaplan 2014, mavi', 'atmaca': 'Atmaca', 'kkk': 'Kara Kuvvetleri', 'other': 'diğer'}
CRASH_TR = {'stall': 'stall', 'lowspeed': 'düşük hız', 'collective': 'kolektif', 'gearup': 'takım kapalı', 'water': 'suya',
            'hard': 'sert iniş', 'wing': 'kanat yere', 'rollover': 'devrilme', 'inverted': 'ters dönme', 'nose': 'burun',
            'obstacle': 'engel', 'belly': 'gövde', 'tail': 'kuyruk', 'terrain': 'arazi', 'dive': 'dalış', 'num': 'sayısal hata',
            'other': 'diğer'}
PHASE_TR = {'gnd': 'yerde (kalkış öncesi)', 'to': 'kalkış', 'clb': 'tırmanış', 'crz': 'seyir', 'man': 'manevra',
            'app': 'yaklaşma', 'ldg': 'iniş', 'hov': 'askı (helikopter)', '?': 'bilinmiyor'}
FUEL_TR = {'r': 'gerçekçi', 'u': 'sınırsız', '?': 'bilinmiyor'}
FLARE_TR = {'l': 'sınırlı', 'u': 'sınırsız'}


def clamp(v, lo, hi):
    x = num(v)
    return None if x is None else min(max(x, lo), hi)


def feature_flights(beacons, visitors):
    """One row per player page session with lv on its `fly` (src/core/flight-stats.js), oldest first."""
    rows = []
    for sid, evs in beacons.items():
        vid = evs[0][2]
        if visitors[vid]['who']:
            continue
        fly = next((q for _, q, _ in evs if q.get('t') == 'fly'), None)
        if fly is None:   # (lost: the page's `end` names livery, fuel, flares, resume, mission; the aircraft comes from any beacon naming it)
            fly = next((q for _, q, _ in evs if q.get('t') == 'end' and q.get('lv')), None)
        if fly is None or not fly.get('lv'):
            continue
        rs = fly.get('rs') == '1'
        ac = known_ac(fly.get('ac') or next((q.get('ac') for _, q, _ in evs if q.get('ac')), None)) or 'other'
        out = [q for _, q, _ in evs if q.get('t') in ('takeoff', 'land', 'crash', 'end')]
        last = max((q for q in out if q.get('t') != 'takeoff' and ('ck' in q or 'fs' in q or 'smk' in q)),
                   key=lambda q: num(q.get('n')) or 0, default={})
        crashes = [{'r': q.get('r') if q.get('r') in CRASH_TR else 'other', 'ph': q.get('ph') if q.get('ph') in PHASE_TR else '?',
                    'stw': q.get('stw') if q.get('stw') in ('0', '1') else None, 'gx': clamp(q.get('gx'), 0, 15), 'fo': q.get('fo') == '1'}
                   for q in out if q.get('t') == 'crash']
        land = [q for q in out if q.get('t') == 'land']
        if rs:
            last = {}   # (a resumed page's summary covers only its part of the flight)
        fs, ck = clamp(last.get('fs'), 0, 999), clamp(last.get('ck'), 0, 100)
        rows.append({'at': evs[0][0], 'sid': sid, 'ac': ac, 'lv': fly['lv'] if fly['lv'] in LIVERY_TR else 'other',
                     'fu': fly.get('fu') if fly.get('fu') in ('r', 'u') else '?', 'mi': bool(fly.get('mi')), 'rs': rs,
                     'fm': fly.get('fm') if fly.get('fm') in FLARE_TR else None, 'dev': flight_device(evs, visitors[vid]),
                     'to': sum(1 for q in out if q.get('t') == 'takeoff'), 'ld': len(land), 'fold': sum(1 for q in land if q.get('fo') == '1'),
                     'cr': crashes, 'fs': None if fs is None else int(fs), 'smk': last.get('smk') if last.get('smk') in ('0', '1') else None,
                     'ck': None if ck is None else int(ck)})
    return sorted(rows, key=lambda r: r['at'])


def feat_add(F, f):
    """Add one feature_flights row to the additive counters F (the day record's c['feat'])."""
    def vec(table, key, n):
        return F.setdefault(table, {}).setdefault(key, [0] * n)
    ncr, one = len(f['cr']), 0 if f.get('rs') else 1   # (a resumed page: its outcomes, not a second flight / crashed flight)
    a = vec('al', f"{f['ac']}|{f['lv']}", 5)
    for i, x in enumerate((one, one and ncr > 0, ncr, f['to'], f['ld'])):
        a[i] += int(x)
    for c in f['cr']:
        k = f"{f['ac']}|{f['lv']}|{c['r']}"
        F.setdefault('cr', {})[k] = F.get('cr', {}).get(k, 0) + 1
        p = f"{f['ac']}|{c['ph']}"
        F.setdefault('ph', {})[p] = F.get('ph', {}).get(p, 0) + 1
        if c['stw'] is not None:
            s = vec('st', f['ac'], 2)
            s[0] += 1
            s[1] += c['stw'] == '1'
        if c['gx'] is not None:
            g = F.setdefault('gx', {}).setdefault(f['ac'], {})
            b = str(int(c['gx'] * 2))   # 0.5 g bins
            g[b] = g.get(b, 0) + 1
    u = vec('fu', f"{f['fu']}|{'m' if f['mi'] else 'f'}", 5)
    for i, x in enumerate((one, one and ncr > 0, ncr, sum(c['fo'] for c in f['cr']), f['fold'])):
        u[i] += int(x)
    if f['fm']:
        fl = vec('fl', f"{f['fm']}|{f['dev']}", 4)
        fl[0] += one
        if f['fs'] is not None:
            fl[1] += 1
            fl[2] += f['fs'] > 0
            fl[3] += f['fs']
    if f['smk'] is not None:
        s = vec('sm', f['lv'], 2)
        s[0] += 1
        s[1] += f['smk'] == '1'
    if f['ck'] is not None:
        c = vec('ck', f['ac'], 3)
        c[0] += 1
        c[1] += f['ck']
        c[2] += f['ck'] >= 50


def feat_merge(dst, src):
    """dst += src for feat counters (nested dicts of ints / equal-length lists)."""
    for k, v in src.items():
        if isinstance(v, dict):
            feat_merge(dst.setdefault(k, {}), v)
        elif isinstance(v, list):
            t = dst.setdefault(k, [0] * len(v))
            for i, x in enumerate(v):
                t[i] += x
        else:
            dst[k] = dst.get(k, 0) + v


def gx_median(bins):
    """Median of the 0.5 g bins (each value at its bin's middle, at most 15 g); an even count averages the two middle ones."""
    n = sum(bins.values())
    if not n:
        return None
    vals, seen = [], 0
    for b in sorted(bins, key=int):
        mid = min(int(b) / 2 + 0.25, 15.0)
        lo, seen = seen, seen + bins[b]
        for k in ((n - 1) // 2, n // 2):   # (the middle ranks, 0-based)
            if lo <= k < seen:
                vals.append(mid)
    return round(sum(vals) / len(vals), 2)


def feat_tables(F, since='Uçuş özeti alanlarını (lv) taşıyan sürümlerden beri'):
    """The snapshot tables (tab toplam) of the feature counters F; [] when there are none."""
    if not F.get('al'):
        return []
    acn = ac_name
    causes = defaultdict(Counter)
    for k, n in F.get('cr', {}).items():
        ac, lv, r = k.split('|')
        causes[f'{ac}|{lv}'][r] += n
    rows = []
    for k, (n, ncr, cr, to, ld) in sorted(F['al'].items(), key=lambda kv: (-kv[1][0], kv[0])):
        ac, lv = k.split('|')
        top5 = ', '.join(f'{CRASH_TR.get(r, r)} {c}' for r, c in causes[k].most_common(5))
        rows.append([acn(ac), LIVERY_TR.get(lv, lv), n, ncr, share(min(ncr, n), n), cr, to, ld, top5 or None])
    fu_rows = []
    for k, (n, ncr, cr, fo, fold) in sorted(F.get('fu', {}).items()):
        fu, mi = k.split('|')
        fu_rows.append([FUEL_TR.get(fu, fu), 'görev' if mi == 'm' else 'serbest uçuş', n, share(ncr, n), cr, fo, fold])
    fl_rows = [[FLARE_TR.get(k.split('|')[0], k), DEVICE_TR.get(k.split('|')[1], k.split('|')[1]), n, rep, share(used, rep),
                round(salvos / used, 1) if used else None]
               for k, (n, rep, used, salvos) in sorted(F.get('fl', {}).items())]
    sm_rows = [[LIVERY_TR.get(lv, lv), rep, share(used, rep)] for lv, (rep, used) in sorted(F.get('sm', {}).items())]
    ph_by_ac, ph_all = defaultdict(Counter), Counter()
    for k, n in F.get('ph', {}).items():
        ac, ph = k.split('|')
        ph_by_ac[ac][ph] += n
        ph_all[ph] += n
    tot = sum(ph_all.values())
    crash_rows = [[acn(ac), sum(c.values())] + [share(c[p], sum(c.values())) for p in PHASE_TR]
                  + [share(F.get('st', {}).get(ac, [0, 0])[1], F.get('st', {}).get(ac, [0, 0])[0]) if F.get('st', {}).get(ac, [0, 0])[0] else None,
                     gx_median(F.get('gx', {}).get(ac, {}))]
                  for ac, c in sorted(ph_by_ac.items(), key=lambda kv: (-sum(kv[1].values()), kv[0]))]
    if tot:
        st = [sum(v[i] for v in F.get('st', {}).values()) for i in (0, 1)]
        gx_all = Counter()
        for b in F.get('gx', {}).values():
            gx_all.update(b)
        crash_rows.append(['Tümü', tot] + [share(ph_all[p], tot) for p in PHASE_TR] + [share(st[1], st[0]) if st[0] else None, gx_median(gx_all)])
    ck_rows = [[acn(ac), rep, round(s / rep, 1) if rep else None, share(half, rep)] for ac, (rep, s, half) in sorted(F.get('ck', {}).items())]
    return [
        {'id': 'feat_ac', 'title': 'Uçak × boya: uçuş ve kaza', 'tab': 'toplam',
         'note': f'{since}; uçuş = sayfa uçuşu (fly). Kaza oranı = en az bir kazası olan uçuşların yüzdesi (grafik hatasından sonra sürdürülen sayfanın kazası Kaza sütununda sayılır; uçuşu ve kazalı uçuşu ilk sayfasınındır); sebepler en sık 5 (hints.js kodları).',
         'columns': ['Uçak', 'Boya', 'Uçuş', 'Kazalı uçuş', 'Kaza oranı (%)', 'Kaza', 'Kalkış', 'İniş', 'En sık 5 sebep'], 'rows': rows},
        {'id': 'feat_fuel', 'title': 'Yakıt modu', 'tab': 'toplam',
         'note': f'{since}; görevler hep gerçekçi yakıtla uçulur, ayrı satırda. Yakıt biten kaza / zorunlu iniş = olay anında yakıt bitmişti (sebep kodu ayrıca kaza tablosunda).',
         'columns': ['Yakıt', 'Uçuş türü', 'Uçuş', 'Kaza oranı (%)', 'Kaza', 'Yakıt biten kaza', 'Yakıt bitince iniş'], 'rows': fu_rows},
        {'id': 'feat_flare', 'title': 'Flare kullanımı', 'tab': 'toplam',
         'note': f'{since}; savaş uçakları. Bildiren = özet alanı gelen uçuş (iniş, kaza ya da sayfa kapanışı); salvo = bir basış ya da basılı tutulurken bir atış.',
         'columns': ['Mod', 'Cihaz', 'Uçuş', 'Bildiren', 'Flare atan (%)', 'Atanlarda ort. salvo'], 'rows': fl_rows},
        {'id': 'feat_smoke', 'title': 'Duman (N)', 'tab': 'toplam', 'note': f'{since}; duman özelliği olan boyalar.',
         'columns': ['Boya', 'Bildiren uçuş', 'Dumanı açan (%)'], 'rows': sm_rows},
        {'id': 'feat_crash', 'title': 'Kaza bağlamı', 'tab': 'toplam',
         'note': f'{since}; faz = çarpmadan ~2 sn önce. Stall uyarısı = son 15 sn içinde çaldı (yalnız sabit kanat). Maks G = son 15 sn, havada, medyan (0,5 G aralık ortası).',
         'columns': ['Uçak', 'Kaza'] + [f'{PHASE_TR[p]} (%)' for p in PHASE_TR] + ['Stall uyarısı (%)', 'Maks G medyan'], 'rows': crash_rows},
        {'id': 'feat_cockpit', 'title': 'Kokpit görünümü', 'tab': 'toplam',
         'note': f'{since}; aktif uçuş süresinin kokpit görünümünde geçen yüzdesi, uçuş başına.',
         'columns': ['Uçak', 'Bildiren uçuş', 'Ort. kokpit payı (%)', 'Yarısından çoğu kokpitte (%)'], 'rows': ck_rows},
    ]


def report_features(beacons, visitors, top):
    """Text report: the same tables as the snapshot, from the logs read."""
    F = {}
    for f in feature_flights(beacons, visitors):
        feat_add(F, f)
    tables = feat_tables(F, 'Okunan kayıtlar')
    if not tables:
        return
    print('\nYeni özellikler (boya, yakıt, flare, duman, kaza bağlamı, kokpit):')
    for t in tables:
        if not t['rows']:
            continue
        print(f"  {t['title']}: " + ' | '.join(t['columns']))
        for r in t['rows']:
            print('    ' + ' | '.join('-' if x is None else str(x) for x in r))


# Structured flight segments. Keep these separate from page sessions: lv here is a schema
# version, not a livery, and neither a tick nor a transition is a fly, hb or mission beacon.
LEG_STATES = ('start', 'tick', 'end', 'rate', 'save', 'resume', 'service', 'mission', 'arrival', 'seek')
LEG_OUTCOMES = ('landed', 'ditched', 'crash', 'quit', 'arrived', 'restart', 'done', 'fail', 'continue',
                'gate', 'route', 'parked', 'timeout', 'aborted')
LEG_RATES = ('1', '2', '4', '8', '16', '32', '128', '512', '1024')
LEG_MAPS = ('world', 'sf', 'ist', 'tr')
LEG_STEPS = 32
LEG_LIMITS = {'n': 2**31 - 1, 'leg': 65535, 'real': 7 * 86400, 'sim': 16 * 7 * 86400}
LEG_PLACEHOLDERS = {'AIR', 'AIRBORNE', 'CUSTOM', 'FREE', 'POINT', 'RANDOM', 'UNKNOWN', 'NONE', 'PIN', 'SPAWN',
                    'HOME', 'ORIGIN', 'START', 'END', 'TARGET', 'DEST', 'MAP', 'WORLD', 'USER', 'VIRTUAL', 'SYNTH'}
LEG_RUNWAY = r'(?:0[1-9]|[12][0-9]|3[0-6])[LCR]?'
# Only the ground runtime's mixed-case tokens extend the lowercase v1 vocabulary.
LEG_GROUND_STEPS = {'taxiOut', 'taxiStop', 'holdShort', 'lineUp', 'brakeIn', 'taxiIn'}
LEG_CLEARANCES = {'cleared_push', 'cleared_taxi', 'cleared_lineup', 'cleared_takeoff',
                  'cleared_vacate', 'cleared_cross', 'cleared_inbound'}
LEG_WORLD_SPAWN = re.compile(r'WORLD-(?:(?:GATE|AIR|FINAL|CITY|BRIDGE|KIZKULESI)-([A-Z0-9-]{2,8})'
                             r'|([A-Z0-9-]{2,8})-' + LEG_RUNWAY + ')')


def leg_airport(code, page):
    return (2 <= len(code) <= 8 and re.fullmatch(r'[A-Z0-9]+(?:-[A-Z0-9]+)*', code)
            and code.split('-')[0] not in LEG_PLACEHOLDERS and code != page)


def leg_observation(q):
    """Project a public query onto the v1 vocabulary. No visitor fields, locations or arbitrary metadata."""
    if (q.get('t') != 'leg' or q.get('lv') != '1' or q.get('st') not in LEG_STATES
            or q.get('mp') not in LEG_MAPS or q.get('rate') not in LEG_RATES or not q.get('ac')
            or not re.fullmatch(r'[A-Za-z0-9_-]{1,64}', q.get('s', ''))):
        return None
    if any(not whole(q.get(k, '')) or int(q[k]) > limit for k, limit in LEG_LIMITS.items()) or not int(q['leg']):
        return None
    if q['mp'] != 'world' and int(q['rate']) > 16:
        return None
    km = q.get('km', '')
    if not re.fullmatch(r'[0-9]{1,7}(?:\.[0-9])?', km) or float(km) > 1_000_000:
        return None
    event = {k: int(q[k]) for k in LEG_LIMITS}
    event.update(st=q['st'], mp=q['mp'], ac=known_ac(q['ac']), rate=int(q['rate']), km10=round(float(km) * 10))
    # The world directory is not packaged with the feed. Match its public ident syntax
    # and filter spawn markers. Never echo a page id as an optional token.
    for k in ('src', 'dst'):
        code = q.get(k, '')
        if leg_airport(code, q['s']):
            event[k] = code
    if event['mp'] == 'world':
        spawn = LEG_WORLD_SPAWN.fullmatch(q.get('sp', ''))
        if spawn and q['sp'] != q['s'] and leg_airport(spawn[1] or spawn[2], q['s']):
            event['sp'] = q['sp']
        if not q.get('dst') and q.get('noDst') == '1':
            event['noDst'] = True
        if 'src' in event and re.fullmatch(LEG_RUNWAY, q.get('depRwy', '')) and q['depRwy'] != q['s']:
            event['depRwy'] = q['depRwy']
        if ('dst' in event and event['st'] == 'end' and q.get('outcome') == 'landed'
                and re.fullmatch(LEG_RUNWAY, q.get('arrRwy', '')) and q['arrRwy'] != q['s']):
            event['arrRwy'] = q['arrRwy']
    for k, pattern in (('mid', r'[a-z0-9_-]{1,64}'), ('step', r'[a-z0-9_-]{1,32}')):
        ground = k == 'step' and event['st'] == 'service' and q.get(k) in LEG_GROUND_STEPS
        if (ground or re.fullmatch(pattern, q.get(k, ''))) and q[k] != q['s']:
            event[k] = q[k]
    if q.get('outcome') in LEG_OUTCOMES:
        event['outcome'] = q['outcome']
    if (event['mp'] == 'world' and event['st'] == 'end' and event.get('step') == 'approach' and not event.get('noDst')
            and event.get('outcome') == 'landed'):
        limits = {'sinkCms': 3000, 'offsetDm': 2000, 'thresholdM': 10000}
        if all(whole(q.get(k, '')) and int(q[k]) <= ceiling for k, ceiling in limits.items()):
            event['touch'] = {k: int(q[k]) for k in limits}
    return event


def leg_count(counts, key, n=1, limit=LEG_STEPS):
    """Bound even syntactically valid tokens. '*' cannot be a game token."""
    if key not in counts and len(counts) >= limit:
        key = '*'
    counts[key] = counts.get(key, 0) + n


def flight_legs(pages):
    """Fold distinct page sequence numbers in client order. A row holds cumulative maxima, not a sum of ticks."""
    rows = []
    for events in pages.values():
        flights = {}
        for n in sorted(events):
            at, e = events[n]
            leg, st, outcome = e['leg'], e['st'], e.get('outcome')
            if leg not in flights:
                flights[leg] = {'at': at, 'prior_page': e.get('prior_page', False), 'mp': e['mp'], 'ac': e['ac'],
                                'real': 0, 'sim': 0, 'km10': 0,
                                'events': Counter(), 'rates': Counter(), 'mission': {}, 'service': {},
                                'completed': False, 'arrived': False}
            f = flights[leg]
            f['at'] = min(f['at'], at)
            for k in ('real', 'sim', 'km10'):
                f[k] = max(f[k], e[k])
            # Legacy v1 events may omit optional fields. Only an explicit chart
            # clear or an off-field stop revokes a previously observed target.
            if 'src' in e and e['src'] != f.get('src'):
                f.pop('depRwy', None)
            # A later terminal correction owns its rating. Never attribute
            # the first landing's measurements to a diversion or a crash.
            if e.get('noDst') or ('dst' in e and e['dst'] != f.get('dst')) or (st == 'end' and outcome):
                f.pop('arrRwy', None)
                f.pop('touch', None)
            if e.get('noDst'):
                f.pop('dst', None)
            for k in ('src', 'dst', 'depRwy', 'arrRwy', 'sp', 'mid', 'rate'):
                if k in e:
                    f[k] = e[k]
            f['events'][st] += 1
            if st == 'rate':
                f['rates'][str(e['rate'])] += 1
            if st in ('mission', 'service'):
                step = e.get('step') or outcome or '*'
                # An entire gate-to-stand trip can fill the phase budget before parking.
                # Readbacks have their own seven fixed keys, never arbitrary input.
                if st == 'service' and e['mp'] == 'world' and step in LEG_CLEARANCES:
                    leg_count(f.setdefault('clearance', {}), step)
                else:
                    leg_count(f[st], step)
            if ((st == 'mission' and (outcome == 'done' or e.get('step') == 'done'))
                    or (st == 'end' and 'mid' in f and (outcome == 'done' or e.get('step') == 'done'))):
                f['completed'] = True
            if outcome == 'arrived' or (st == 'arrival' and outcome not in ('fail', 'aborted', 'timeout')):
                f['arrived'] = True
            if st == 'end' and outcome:
                f['outcome'] = outcome
                if 'touch' in e:
                    f['touch'] = e['touch']
        rows.extend(flights.values())
    return sorted(rows, key=lambda f: f['at'])


# All state below is additive. A day stores at most LEG_GROUPS named groups per breakdown,
# plus a catch-all. Limit the history merge too so new world routes cannot grow the snapshot.
LEG_GROUPS = 128
LEG_SHOWN = 20
FEED_TABLE_LIMIT = 50
FEED_BYTE_LIMIT = 2_000_000 - 512  # reserve room for the handler's late stale card under MAX_BODY


def leg_group(groups, key, counts, limit=LEG_GROUPS):
    if key not in groups and len(groups) >= limit:
        key = '*'
    groups.setdefault(key, Counter()).update(counts)


def leg_add(tables, f):
    """One flight segment, even if there are many observations on either side of midnight."""
    events, outcome = f['events'], f.get('outcome')
    base = dict(flights=1, active=int(f['real'] > 0), real=f['real'], sim=f['sim'], km10=f['km10'],
                arrived=int(f['arrived']), crash=int(outcome == 'crash'), ditched=int(outcome == 'ditched'))
    total = tables.setdefault('total', Counter())
    total.update(base)
    total.update(ended=int(bool(events['end'])), completed=int(f['completed']), serviced=int(bool(events['service'])))
    for st in ('rate', 'save', 'resume', 'seek', 'service', 'mission', 'arrival'):
        total[st] += events[st]
    tables.setdefault('rates', Counter()).update(f['rates'])
    if events['end']:
        tables.setdefault('outcomes', Counter())[outcome or '*'] += 1
    leg_group(tables.setdefault('fleet', {}), f"{f['mp']}|{f['ac']}", base)
    if 'dst' in f:
        quality = dict(landings=int(outcome == 'landed'))
        if outcome == 'landed' and 'touch' in f:
            quality.update(measured=1, **f['touch'])
        leg_group(tables.setdefault('destinations', {}), f['dst'], {**base, **quality})
        if 'src' in f:
            leg_group(tables.setdefault('routes', {}), f"{f['src']}|{f['dst']}", base)
    if 'mid' in f or events['mission']:
        leg_group(tables.setdefault('missions', {}), f.get('mid', '*'),
                  dict(flights=1, completed=int(f['completed']), stages=events['mission']))
    for kind in ('mission', 'service', 'clearance'):
        for step, n in f.get(kind, {}).items():
            leg_group(tables.setdefault(kind, {}), step, dict(events=n))


def leg_tables(records):
    """Bounded dashboard tables from newest to oldest day records. Pre-v1 days contribute nothing."""
    totals, rates, outcomes = Counter(), Counter(), Counter()
    groups = defaultdict(dict)
    daily = []
    for day, rec in records:
        if not rec:
            continue
        totals.update(rec['total'])
        rates.update(rec.get('rates', {}))
        outcomes.update(rec.get('outcomes', {}))
        if len(daily) < 30:
            daily.append((day, Counter(rec['total'])))
        for name in ('fleet', 'routes', 'destinations', 'missions', 'mission', 'service', 'clearance'):
            for key, counts in rec.get(name, {}).items():
                leg_group(groups[name], key, counts, limit=4 * LEG_GROUPS)
    if not totals:
        return []
    tables = []

    def table(name, title, columns, rows, note, tab='toplam'):
        if rows:
            tables.append(dict(id='leg_' + name, title=title, tab=tab, columns=columns, rows=rows, note=note))

    def ranked(name, metric='flights'):
        named = groups[name]
        other = Counter(named.get('*', {}))
        keys = sorted((k for k in named if k != '*'), key=lambda k: (-named[k][metric], k))
        for k in keys[:LEG_SHOWN]:
            yield k, named[k]
        for k in keys[LEG_SHOWN:]:
            other.update(named[k])
        if other:
            yield '*', other

    def numbers(c):
        return [c['flights'], c['active'], c['real'], c['sim'], c['km10'] / 10, c['arrived'], c['crash'], c['ditched']]

    cols = ['Bölüm', 'Aktif', 'Gerçek sn', 'Simülasyon sn', 'Km', 'Varış', 'Kaza', 'Suya iniş']
    note = 'Her uçuş bölümü ilk gözlendiği Türkiye gününde bir kez sayılır. Aktif bölümlerde en az bir gerçek saniye kaydedildi.'
    table('summary', 'Uçuş bölümleri', cols + ['Biten', 'Hız değişimi', 'Kaydetme', 'Sürdürme', 'Atlama',
          'Hizmet alan', 'Hizmet adımı', 'Görev adımı', 'Görev bitiren', 'Varış sinyali'],
          [numbers(totals) + [totals[k] for k in ('ended', 'rate', 'save', 'resume', 'seek', 'serviced',
                                                  'service', 'mission', 'completed', 'arrival')]], note)
    table('daily', 'Günlük uçuş bölümleri', ['Gün'] + cols, [[day] + numbers(c) for day, c in daily], note, 'gunluk')
    folded = f'En fazla {LEG_SHOWN} ad gösterilir. Diğer satırı kalanları ve gruplama sınırını aşanları içerir.'
    for name, title, headings in (('routes', 'Uçuş rotaları', ['Kalkış', 'Hedef']),
                                  ('destinations', 'Hedef meydanlar', ['Hedef']),
                                  ('fleet', 'Harita ve uçak', ['Harita', 'Uçak'])):
        rows = []
        for k, c in ranked(name):
            labels = k.split('|') if k != '*' else ['Diğer'] + [None] * (len(headings) - 1)
            if name == 'fleet' and k != '*':
                labels[1] = ac_name(labels[1])
            row = labels + numbers(c)
            if name == 'destinations':
                n = c['measured']
                row.extend([c['landings'], n, *[round(c[k] / scale / n, 2) if n else None
                            for k, scale in [('sinkCms', 100), ('offsetDm', 10), ('thresholdM', 1)]]])
            rows.append(row)
        if name == 'destinations':
            table(name, title, headings + cols + ['İniş', 'Ölçülen iniş', 'Alçalma (m/s)', 'Eksen farkı (m)',
                  'Eşikten temas (m)'], rows, 'Varış hedefe ulaşmayı, iniş pistte durmayı gösterir. Son üç değer ölçülen inişlerin ortalamasıdır. ' + folded)
        else:
            table(name, title, headings + cols, rows, folded)
    table('missions', 'Uçuş bölümlerinde görevler', ['Görev', 'Bölüm', 'Görev bitiren', 'Adım'],
          [[k if k != '*' else 'Diğer', c['flights'], c['completed'], c['stages']] for k, c in ranked('missions')],
          'Bölüm başına en fazla bir tamamlama sayılır. ' + folded)
    table('steps', 'Görev ve yer hizmeti adımları', ['Tür', 'Adım', 'Olay'],
          [[title, k if k != '*' else 'Diğer', c['events']] for name, title in
           (('mission', 'Görev'), ('service', 'Yer hizmeti'), ('clearance', 'İzin teyidi'))
           for k, c in ranked(name, 'events')], 'Her tür için ayrı sayılır. İzin teyitleri hizmet toplamına dahildir. ' + folded)
    table('rates', 'Simülasyon hızı değişimleri', ['Yeni hız (×)', 'Değişim'],
          [[int(rate), rates[rate]] for rate in LEG_RATES if rates[rate]], 'Yalnızca hız değişimi sinyalleri sayılır.')
    table('outcomes', 'Uçuş bölümü sonuçları', ['Sonuç', 'Bölüm'],
          [[k if k != '*' else 'Bilinmiyor', outcomes[k]] for k in (*LEG_OUTCOMES, '*') if outcomes[k]],
          'Bitiş sinyali gelen her bölümün son bildirilen sonucu.')
    return tables


def load(folder, since, target='production', key_salt=None, mine=None, geo=None, legs_only=False):
    """Read the access logs in `folder` from `since` (UTC) on into the structures every report works from (the text
    report, --hourly, --field, --json and the stats feed infra/stats-feed/). key_salt / mine default to the local files
    (analytics_salt, staging_ips); without `geo` countries are '?'. Bots are skipped, own IPs are "sen", headless test
    browsers "test"; raw IPs and user agents are not kept."""
    if key_salt is None and not legs_only:
        key_salt = salt()
    mine = own_ips() if mine is None else mine
    mission_seen = set()  # one entry per numbered mission receipt in a page session
    beacons = defaultdict(list)          # sid -> [(at, event dict, visitor)]
    leg_pages = defaultdict(dict)        # transient only: page -> n -> (earliest receipt, validated observation)
    orphans = []                         # tutorial beacons of old builds whose session id was overwritten
    requests = defaultdict(list)         # visitor -> [(at, uri)]
    visitors = {}                        # visitor -> {browser, system, city, who}
    days_seen = defaultdict(set)         # visitor -> Istanbul days with any request (retention)
    api = Counter()                      # leaderboard API (players only): (method, path, status) -> requests
    api_time = defaultdict(list)         # 'POST' / 'GET hit' / 'GET miss' -> CloudFront time-taken (s)
    api_own = Counter()                  # leaderboard requests of "sen" / test browsers (staging checks)
    api_day = Counter()                  # (Türkiye day, method, path, status) -> requests (players only; --json)
    blocked = Counter()
    hours = defaultdict(lambda: {'vis': set(), 'phone': set(), 'iab': set(), 'bytes': 0})   # --hourly: Türkiye hour -> requests
    first_seen = {}                      # visitor -> first request in the window
    coverage = Counter()
    last_at = None                       # newest log line read
    for row in read_logs(folder, since):
        coverage[int(row['at'].timestamp()) // 3600] += 1
        if last_at is None or row['at'] > last_at:
            last_at = row['at']
        ua = unquote(row.get('cs(User-Agent)', '-'))
        if any(w in ua.lower() for w in BOT_WORDS):
            continue
        status = row.get('sc-status', '0')
        uri = row.get('cs-uri-stem', '')
        if legs_only and uri != '/_e':
            continue
        # behind the Cloudflare proxy c-ip is a Cloudflare address; the player is the first X-Forwarded-For entry
        xff = unquote(row.get('x-forwarded-for', '-'))
        ip = xff.split(',')[0].strip() if xff not in ('-', '') else row.get('c-ip', '')
        if uri.startswith('/api/'):     # leaderboard: every status counts (400 invalid, 429 rate-limited, …)
            if uri in ('/api/score', '/api/top') and (ip in mine or 'headless' in ua.lower()):
                api_own[uri] += 1
            elif uri in ('/api/score', '/api/top'):
                method = 'POST' if row.get('cs-method') == 'POST' else 'GET'
                api[(method, uri, status)] += 1
                api_day[(row['at'].astimezone(IST).date(), method, uri, status)] += 1
                hit = row.get('x-edge-result-type') in ('Hit', 'RefreshHit')
                try:
                    api_time['POST' if method == 'POST' else 'GET hit' if hit else 'GET miss'].append(float(row.get('time-taken') or 0))
                except ValueError:
                    pass
            continue
        if status == '403':   # staging: IP lock; production: a missing file (S3 answers 403 for unknown keys)
            blocked[(uri or '?') if target == 'production' else edge_city(row.get('x-edge-location', ''))] += 1
            continue
        if not status.startswith(('2', '3')):
            continue
        if uri == '/_e':
            q = query(row)
            if q.get('t') == 'leg':
                if ip not in mine and 'headless' not in ua.lower():
                    event = leg_observation(q)
                    if event is not None:
                        page, n = leg_pages[q['s']], event['n']
                        if n not in page or row['at'] < page[n][0]:
                            # The envelope's m is page age, rounded to 0.1 min. Use it only as a
                            # window boundary check, never as flight time. Allow for rounding.
                            window = (row['at'] - since).total_seconds()
                            event['prior_page'] = (num(q.get('m')) or 0) > (window + 4) / 60 or event['real'] > window + 1
                            page[n] = (row['at'], event)
                continue
            if legs_only:
                continue
        vid = hashlib.sha256(f'{key_salt}|{ip}|{ua}'.encode()).hexdigest()[:6]
        browser, system = client(ua)
        who = 'sen' if ip in mine else 'test' if browser == 'test' else ''
        if vid not in visitors:
            visitors[vid] = {'browser': browser, 'system': system, 'city': geo.country(ip) if geo else '?', 'who': who}
        days_seen[vid].add(row['at'].astimezone(IST).date())
        if not who:
            h = hours[hour_of(row['at'])]
            h['vis'].add(vid)
            u = ua.lower()
            if 'iphone' in u or 'ipad' in u or 'android' in u:
                h['phone'].add(vid)
            if 'twitter' in u or 'instagram' in u or 'fban' in u or 'fbav' in u:
                h['iab'].add(vid)
            try:
                h['bytes'] += int(row.get('sc-bytes') or 0)
            except ValueError:
                pass
            if vid not in first_seen or row['at'] < first_seen[vid]:
                first_seen[vid] = row['at']
        if uri == '/_e':
            if q.get('t') == 'tut' and re.fullmatch(r'\d+(\.\d+)?', q.get('s', '')):
                # builds before the fix sent the step seconds as `s`, overwriting the session id: re-attach later
                q['sec'] = q['s']
                orphans.append((row['at'], q, vid))
            elif q.get('s'):
                if q.get('t') == 'mission' and q.get('n'):
                    key = (q['s'], q['n'])
                    if key in mission_seen:
                        continue
                    mission_seen.add(key)
                beacons[q['s']].append((row['at'], q, vid))
        else:
            requests[vid].append((row['at'], uri))

    # orphaned tutorial beacons → the same visitor's session that was running at that moment
    starts = defaultdict(list)           # visitor -> [(first beacon time, sid)]
    for sid, evs in beacons.items():
        starts[evs[0][2]].append((min(e[0] for e in evs), sid))
    for at, q, vid in orphans:
        cands = [(t, sid) for t, sid in starts.get(vid, []) if t <= at]
        if cands:
            beacons[max(cands)[1]].append((at, q, vid))

    sessions = []
    covered = defaultdict(list)          # visitor -> [(start, end)] already described by beacons
    for sid, evs in beacons.items():
        evs.sort(key=lambda e: e[0])
        vid = evs[0][2]
        fly = next((q for _, q, _ in evs if q.get('t') == 'fly'), {})
        first = next((q for _, q, _ in evs if q.get('t') == 'open'), {})
        hbs = [q for _, q, _ in evs if q.get('t') == 'hb']
        start, end = evs[0][0], evs[-1][0]
        minutes = max(num(q.get('m')) or 0 for _, q, _ in evs)
        active = max([int(q['a']) for _, q, _ in evs if whole(q.get('a') or '')] + [0])
        fps = [int(q['fps']) for q in hbs if whole(q.get('fps', ''))]
        rel = [fps_rel(q) for q in hbs if whole(q.get('fps', ''))]
        caps = Counter(int(q['cap']) if whole(q.get('cap') or '') else None for q in hbs if whole(q.get('fps', '')))
        kinds = [q.get('t') for _, q, _ in evs]
        tut = [q for _, q, _ in evs if q.get('t') == 'tut']
        sessions.append({
            'took_off': 'takeoff' in kinds, 'landings': kinds.count('land'),
            'runway_landings': sum(1 for _, q, _ in evs if q.get('t') == 'land' and q.get('rw') == '1'),
            'crashes': [q.get('r') or q.get('d') or '?' for _, q, _ in evs if q.get('t') == 'crash'],
            'tut_steps': [(q.get('sc'), q.get('st'), q.get('sec'), q.get('x')) for q in tut],
            'dead': [q for _, q, _ in evs if q.get('t') == 'dead'], 'fail': [q for _, q, _ in evs if q.get('t') == 'fail'],
            'foreign': [q.get('e') for _, q, _ in evs if q.get('t') == 'err' and q.get('x') == 'foreign'],
            'vid': vid, 'start': start, 'minutes': max(minutes, (end - start).total_seconds() / 60), 'active': active,
            'aircraft': known_ac(fly.get('ac')), 'spawn': fly.get('sp'), 'load': fly.get('lt'), 'fps': round(statistics.mean(fps)) if fps else None,
            'fps_rel': statistics.mean(rel) if rel else None, 'cap': caps.most_common(1)[0][0] if caps else None,
            'gpu': first.get('gpu'), 'quality': fly.get('q') or first.get('q'), 'version': first.get('v') or fly.get('v'),
            'errors': [q.get('e') for _, q, _ in evs if q.get('t') == 'err' and q.get('x') != 'foreign'], 'exact': True,
            'map': session_map(evs), 'sid': sid,
        })
        covered[vid].append((start - SESSION_GAP, end + SESSION_GAP))

    for vid, reqs in requests.items():
        reqs.sort()
        groups, cur = [], [reqs[0]]
        for r in reqs[1:]:
            if r[0] - cur[-1][0] > SESSION_GAP:
                groups.append(cur)
                cur = []
            cur.append(r)
        groups.append(cur)
        for g in groups:
            start, end = g[0][0], g[-1][0]
            if any(s <= start <= e for s, e in covered[vid]):
                continue
            ac = next((p.split('/')[3] for _, p in g if p.startswith('/assets/aircraft/') and p.endswith('.glb')
                       and not p.endswith(('_lod.glb', '_cockpit.glb'))), None)
            sessions.append({'took_off': None, 'landings': 0, 'runway_landings': 0, 'crashes': [], 'tut_steps': [], 'dead': [], 'fail': [], 'foreign': [],
                             'vid': vid, 'start': start, 'minutes': (end - start).total_seconds() / 60, 'active': None,
                             'aircraft': known_ac(ac), 'spawn': None, 'load': None, 'fps': None, 'fps_rel': None, 'cap': None, 'gpu': None, 'quality': None,
                             'version': None, 'errors': [], 'exact': False, 'sid': None,
                             'map': next((m for m in MAPS if any(p.startswith(f'/assets/{m}/') for _, p in g)), 'sf')})

    real = [s for s in sessions if not visitors[s['vid']]['who']]
    return SimpleNamespace(beacons=beacons, legs=flight_legs(leg_pages), requests=requests, visitors=visitors, days_seen=days_seen, api=api,
                           api_day=api_day, api_time=api_time, api_own=api_own, blocked=blocked, hours=hours,
                           first_seen=first_seen, coverage=coverage, sessions=sessions, real=real, since=since, last_at=last_at, target=target)


# ── Performance fields (src/core/perf-telemetry.js, CONTRACTS-SF.md §11 "Performance fields") ─────────────────────────
# hb carries fixed-grid histograms per active minute (frame interval fh, interval / target fr, simulate hs, render submit
# hr, GPU hg) and scalars; pl (once per flight, 35 s in) the load stages and first-30-s hitches; dev (once per page) the
# WebGPU adapter and WebGL capabilities. Grids are summed (additive: frame-weighted percentiles, also in the day records
# of the dashboard); scalars are binned on VALUE_EDGES so the day records stay additive too. The edges are those of
# src/core/perf-telemetry.js: change both together. Beacons from builds without these fields simply have none.
FRAME_EDGES = [8, 12, 17, 20, 25, 30, 34, 40, 50, 67, 100, 150, 250, 500]
CPU_EDGES = [0.5, 1, 2, 3, 4, 6, 8, 12, 16, 25, 33, 50, 100]
RATIO_EDGES = [1.35, 1.75, 2.5, 4]
GRIDS = {'fh': FRAME_EDGES, 'fr': RATIO_EDGES, 'hs': CPU_EDGES, 'hr': CPU_EDGES, 'hg': CPU_EDGES}
LOAD_EDGES = [0.5, 1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 30, 60, 120]
VALUE_EDGES = {   # scalar fields binned by the report: hb (per minute) and pl (per flight)
    'dcl': [100, 200, 300, 400, 500, 700, 1000, 1500, 2000, 3000], 'tri': [100, 250, 500, 750, 1000, 1500, 2000, 3000, 5000],
    'gm': [128, 256, 384, 512, 768, 1024, 1536, 2048, 3072, 4096], 'hp': [64, 128, 192, 256, 384, 512, 768, 1024, 1536],
    'lw': LOAD_EDGES, 'la': LOAD_EDGES, 'lp': LOAD_EDGES, 'lt': LOAD_EDGES,
    'h30': [0, 1, 2, 3, 5, 10, 20, 50, 100], 'pg': [0, 1, 2, 5, 10, 20, 50, 100],
    **{k: [*range(0, 200, 20), *range(200, 600, 50), 600, 700, 800, 1000, 1500, 2000, 3000] for k in ('gst', 'gsv', 'gsr')},   # (sent in steps of 10)
}
HB_VALUES, PL_VALUES = ('dcl', 'tri', 'gm', 'hp'), ('lw', 'la', 'lp', 'lt', 'h30', 'pg')
# what `gm` is made of (`gs` = textures.vertices.targets, MB; `geo` and `tx` are counts)
MEMORY_PARTS = (('gst', 'doku'), ('gsv', 'köşe verisi'), ('gsr', 'hedef'))
WG_FLAGS = (('wg', 'navigator.gpu'), ('wa', 'adaptör'), ('wd', 'cihaz'), ('wfb', 'yedek'), ('t', 'timestamp-query'),
            ('b', 'BC'), ('e', 'ETC2'), ('a', 'ASTC'), ('h', 'shader-f16'), ('tq', 'WebGL zaman sorgusu'), ('cc', 'kırpma denetimi'))
# causes of the ≥ 50 ms frames (`jc`, CAUSES of perf-telemetry.js); builds before 22 Dec 2026 sent the first three, their
# third being "neither compile nor upload"
CAUSE_TR = ('derleme', 'yükleme', 'bilinmeyen', 'simülasyon', 'çizim', 'döngü dışı iş', 'GPU', 'döngü dışı (iş ya da GPU)')
PART_TR = ('fizik', 'dünya akışı', 'göstergeler', 'arayüz + ses', 'geri kalan')   # `pm` / `p9` / `jp` (PARTS)
PLACE_TR = ('şehir', 'kıyı / su', 'havalimanı', 'kırsal')                         # `pf` / `pj` (PLACES)
SCENE_TR = ('yerde', 'alçak', 'yüksek', 'kokpit yerde', 'kokpit havada')   # `sc` / `sl` (SCENES)
FREEZE_S = (1, 2, 5, 10)                  # `fzm`: the minute's longest freeze (s, floor)
PERF_MIN = 20                             # fewer active minutes (or flights) than this: no percentiles in a dashboard row
WG_MIN = 5                                # WebGPU groups with fewer pages are folded into "diğer"


def grid(s, n):
    """A grid field ('3.0.2', trailing zero bins left out) as n counts; anything malformed counts as empty."""
    out = [0] * n
    for i, x in enumerate(str(s or '').split('.')[:n]):
        if whole(x):
            out[i] = int(x)
    return out


def add_into(dst, src):
    """Element-wise sum of count lists (dst grows to src's length)."""
    if len(dst) < len(src):
        dst.extend([0] * (len(src) - len(dst)))
    for i, x in enumerate(src):
        dst[i] += x
    return dst


def grid_quantile(counts, edges, p):
    """Percentile p (0–1) of grid counts, linear inside a bin; the open last bin reports its lower edge; None if empty."""
    total = sum(counts)
    if not total:
        return None
    want, acc = p * total, 0
    for i, c in enumerate(counts):
        if c and acc + c >= want:
            if i >= len(edges):
                return float(edges[-1])
            lo = edges[i - 1] if i else 0
            return lo + (edges[i] - lo) * (want - acc) / c
        acc += c
    return float(edges[-1])


def value_bin(key, v):
    """Bin of a scalar field on VALUE_EDGES[key] (None when not a number)."""
    x = num(v)
    if x is None:
        return None
    edges = VALUE_EDGES[key]
    return bisect.bisect_left(edges, x)


def memory_parts(q):
    """`gs` of a heartbeat as three numbers (MB: textures, vertices, targets); None when absent or malformed."""
    m = re.fullmatch(r'([0-9]{1,6})\.([0-9]{1,6})\.([0-9]{1,6})', str(q.get('gs') or ''))
    return [int(x) for x in m.groups()] if m else None


def perf_class(op, evs, visitor):
    """Performance group of a page: phone / tablet by system (WebKit vs the rest), desktops by the GPU tier of the
    `open` device class (dc kind/os/tier); without dc (old builds) the device kind and '?'."""
    parts = (op.get('dc') or '').split('/')
    if len(parts) == 3 and parts[0] in ('phone', 'tablet', 'desktop'):
        return f'{parts[0]}/{parts[1]}' if parts[0] != 'desktop' else f'desktop/{parts[2]}'
    return f"{flight_device(evs, visitor)}/?"


def perf_class_tr(k):
    kind, rest = k.split('/', 1)
    return f"{DEVICE_TR.get(kind, kind)} · {rest}"


def wg_group(op, visitor):
    return f"{visitor['system']} · {gpu_family(op.get('gpu'))}"


def wg_flags(q):
    """The WebGPU / capability flags of one `dev` beacon (1 each)."""
    wf = q.get('wf') or ''
    f = {'n': 1, 'wg': q.get('wg') == '1', 'wa': q.get('wa') == '1', 'wd': q.get('wd') == '1', 'wfb': q.get('wfb') == '1',
         'tq': q.get('tq') == '1', 'cc': q.get('cc') == '1'}
    for c in 'tbeah':
        f[c] = c in wf
    return {k: int(v) for k, v in f.items()}


def new_perf():
    return {'min': 0, 'fl': 0, 'lost': 0, 'j50': 0, 'j100': 0, 'gb': 0, 'g': {k: [] for k in GRIDS}, 'jc': [], 'cp': [], 'md': [],
            'fz': 0, 'fzm': [], 'fzc': [], 'lks': 0, 'dof': [], 'sc': [], 'sl': [], 'il': [], 'v': {k: [] for k in VALUE_EDGES},
            'pf': [], 'pj': [], 'jp': [], 'pm': [], 'p9': [], 'cpu': []}   # pm / p9: sums of the minutes' tenths of a ms, then the number of minutes


def perf_add_hb(p, q):
    p['min'] += 1
    for k in GRIDS:
        if q.get(k):
            add_into(p['g'][k], grid(q[k], len(GRIDS[k]) + 1))
    for k in ('j50', 'j100', 'gb', 'fz'):
        p[k] += int(num(q.get(k)) or 0)
    for k in ('jc', 'fzc'):   # causes of the long frames, of the freezes (since 24 Dec 2026)
        if q.get(k):
            add_into(p[k], grid(q[k], len(CAUSE_TR)))
    for k, n in (('sc', len(SCENE_TR)), ('sl', len(SCENE_TR)), ('il', 3), ('pf', len(PLACE_TR)), ('pj', len(PLACE_TR)), ('jp', len(PART_TR))):
        if q.get(k):
            add_into(p[k], grid(q[k], n))
    for k in ('pm', 'p9'):
        if q.get(k):
            add_into(p[k], grid(q[k], len(PART_TR)) + [1])
    if num(q.get('fzm')) in FREEZE_S:
        add_into(p['fzm'], [0] * FREEZE_S.index(num(q['fzm'])) + [1])
    if num(q.get('lk')):   # seconds of the minute's flight time held at 30
        p['lks'] += round(num(q['lk']) * grid(q.get('md'), 3)[0] / 100)
    dof = int(num(q.get('dof')) or 0)
    if dof:
        add_into(p['dof'], [dof & 1, dof >> 1 & 1])
    if q.get('cp'):
        add_into(p['cp'], grid(q['cp'], 4))
    if q.get('md'):
        add_into(p['md'], grid(q['md'], 3))
    for k, x in [(k, q.get(k)) for k in HB_VALUES] + list(zip((k for k, _ in MEMORY_PARTS), memory_parts(q) or ())):
        b = value_bin(k, x)
        if b is not None:
            add_into(p['v'][k], [0] * b + [1])


def perf_add_pl(p, q):
    p['fl'] += 1
    if q.get('cpu') in ('1', '2', '3', '4', '5'):
        add_into(p['cpu'], [0] * (int(q['cpu']) - 1) + [1])
    for k in PL_VALUES:
        b = value_bin(k, q.get(k))
        if b is not None:
            add_into(p['v'][k], [0] * b + [1])


def perf_merge(dst, src):
    for k in ('min', 'fl', 'lost', 'j50', 'j100', 'gb', 'fz', 'lks'):
        dst[k] += src.get(k, 0)
    for k in GRIDS:
        add_into(dst['g'][k], src.get('g', {}).get(k, []))
    for k in ('jc', 'fzc', 'cp', 'md', 'fzm', 'dof', 'sc', 'sl', 'il', 'pf', 'pj', 'jp', 'pm', 'p9', 'cpu'):
        add_into(dst[k], src.get(k, []))
    for k in VALUE_EDGES:
        add_into(dst['v'][k], src.get('v', {}).get(k, []))
    return dst


def perf_events(beacons, visitors):
    """[(at, session id, performance class, WebGPU group, beacon)] of the hb (with performance fields), pl, dev and gfx
    lost beacons of players (not "sen" / test), with the page's class from its `open`."""
    out = []
    for sid, evs in beacons.items():
        vid = evs[0][2]
        if visitors[vid]['who']:
            continue
        op = next((q for _, q, _ in evs if q.get('t') == 'open'), {})
        cls, grp = perf_class(op, evs, visitors[vid]), wg_group(op, visitors[vid])
        for at, q, _ in evs:
            t = q.get('t')
            if (t == 'hb' and q.get('fh') is not None) or t in ('pl', 'dev') or (t == 'gfx' and q.get('ev') == 'lost'):
                out.append((at, sid, cls, grp, q))
    return out


def perf_tables(events):
    """({class: perf}, {WebGPU group: flag counts}, environment counters) from perf_events()."""
    pf, wg, env = defaultdict(new_perf), defaultdict(Counter), Counter()
    for _, _, cls, grp, q in events:
        t = q.get('t')
        if t == 'hb':
            perf_add_hb(pf[cls], q)
        elif t == 'pl':
            perf_add_pl(pf[cls], q)
            if whole(q.get('bt') or ''):
                env[f"pil {q['bt']}–{int(q['bt']) + 25} %"] += 1
            if q.get('ch') in ('0', '1'):
                env['şarjda' if q['ch'] == '1' else 'pilde'] += 1
        elif t == 'gfx':
            pf[cls]['lost'] += 1
        elif t == 'dev':
            wg[grp].update(wg_flags(q))
            for k, label in (('net', 'ağ'), ('dl', 'hız (Mbit/s)'), ('hc', 'çekirdek'), ('dm', 'bellek (GB)'), ('mt', 'en büyük doku (k)'),
                             ('wv', 'WebGPU üretici'), ('war', 'WebGPU mimari')):
                if q.get(k):
                    env[f'{label}: {q[k]}'] += 1
            if q.get('sd') == '1':
                env['veri tasarrufu'] += 1
    return pf, wg, env


def perf_row(p):
    """Summary numbers of one perf aggregate (None where there is too little data)."""
    g = p['g']
    fh, fr, mins = g['fh'], g['fr'], p['min']
    frames = sum(fh)
    fmin = (p['md'][0] / 60 if p['md'] and p['md'][0] else mins)

    def q(k, edges, pp, n_min=1):
        return grid_quantile(g[k], edges, pp) if sum(g[k]) >= n_min else None
    late = share(sum(fr[1:]), sum(fr)) if sum(fr) else None
    v = p['v']
    cp = p['cp'] + [0] * (4 - len(p['cp']))
    pad = lambda k, n: p[k] + [0] * (n - len(p[k]))
    jc, sc, sl, dof = pad('jc', len(CAUSE_TR)), pad('sc', len(SCENE_TR)), pad('sl', len(SCENE_TR)), pad('dof', 2)
    return {
        'min': mins, 'frames': frames, 'f50': q('fh', FRAME_EDGES, .5), 'f95': q('fh', FRAME_EDGES, .95), 'f99': q('fh', FRAME_EDGES, .99),
        # per minute of drawn flight frames (md[0], seconds; a paused / hidden minute rolls into the next hb), else per hb
        'late': late, 'j50m': round(p['j50'] / fmin, 2) if fmin else None, 'j100m': round(p['j100'] / fmin, 2) if fmin else None,
        'gb': share(p['gb'], sum(fr)) if sum(fr) else None,
        's95': q('hs', CPU_EDGES, .95), 'r50': q('hr', CPU_EDGES, .5), 'r95': q('hr', CPU_EDGES, .95),
        'g50': q('hg', CPU_EDGES, .5, 10), 'g95': q('hg', CPU_EDGES, .95, 10), 'gn': sum(g['hg']),
        'dcl': grid_quantile(v['dcl'], VALUE_EDGES['dcl'], .5), 'tri': grid_quantile(v['tri'], VALUE_EDGES['tri'], .5),
        'gm50': grid_quantile(v['gm'], VALUE_EDGES['gm'], .5), 'gm95': grid_quantile(v['gm'], VALUE_EDGES['gm'], .95),
        # the parts of the GPU memory (p50, p95), and the minutes that sent them (fewer than `min` while older builds are played)
        **{name: [grid_quantile(v[k], VALUE_EDGES[k], pp) for k, _ in MEMORY_PARTS] for name, pp in (('gs', .5), ('gs95', .95))}, 'gsn': sum(v['gst']),
        'hp50': grid_quantile(v['hp'], VALUE_EDGES['hp'], .5),
        'press': share(cp[2] + cp[3], sum(cp)) if sum(cp) else None,
        'jc': [share(x, sum(jc)) for x in jc] if sum(jc) else [None] * len(CAUSE_TR),
        # freezes per hour of flight, share of the flight time held at 30, late frames by scene, late inputs per 10 minutes,
        # minutes whose resolution scaling was given up / with the lighter scene
        'fzh': round(60 * p['fz'] / fmin, 2) if fmin else None, 'lk': share(p['lks'], 60 * fmin) if fmin else None,
        'scl': [share(b, a) if a >= 600 else None for a, b in zip(sc, sl)], 'il10': round(10 * sum(p['il']) / fmin, 1) if fmin else None,
        'dof': [share(x, mins) if mins else None for x in dof],
        'fl': p['fl'], 'lost': p['lost'],
        **{k: [x / 10 / p[k][-1] for x in p[k][:-1]] if p[k] else None for k in ('pm', 'p9')},
        'jp': [share(x, sum(p['jp'])) for x in pad('jp', len(PART_TR))] if sum(p['jp']) else None,
        'pj': [round(1000 * b / a, 1) if a >= 600 else None for a, b in zip(pad('pf', len(PLACE_TR)), pad('pj', len(PLACE_TR)))],
        **{k: grid_quantile(v[k], VALUE_EDGES[k], .5) for k in PL_VALUES},
        'lt90': grid_quantile(v['lt'], VALUE_EDGES['lt'], .9),
    }


def rnd(x, d=1):
    return None if x is None else round(x, d)


def print_memory(rows, min_n, width):
    """What the GPU memory is made of: one line per (label, perf_row) with at least min_n minutes that sent it."""
    rows = [(k, r) for k, r in rows if r['gsn'] >= min_n]
    if rows:
        print('  GPU belleği nelerden oluşuyor (MB, her biri kendi medyanı; hedef = gölge haritaları, ara geçişler ve ekranın kendisi):')
    for k, r in rows:
        print(f"    {k[:width - 1]:<{width}}" + ' · '.join(f'{n} {x:.0f}' for (_, n), x in zip(MEMORY_PARTS, r['gs'])) + f" ({r['gsn']} dk)")


def report_perf(beacons, visitors, min_n=5):
    """Performans (performance fields, newer builds): per device class the frame interval p50 / p95 / p99 (all drawn
    flight frames of the active minutes), late frames against the pacing target, frames ≥ 50 / ≥ 100 ms per minute,
    GPU-bound share (late frame, idle main thread), simulate / render-submit / GPU ms, draw calls and triangles, GPU and
    JS memory, compute pressure; load stages and first-30-s hitches (pl); the causes of long frames; WebGPU readiness by
    system · GPU family (dev); battery, network and device facts; context losses per 100 flights."""
    pf, wg, env = perf_tables(perf_events(beacons, visitors))
    if not pf and not wg:
        return
    f = lambda x, d=1: '-' if x is None else f'{x:.{d}f}'
    print('\nPerformans (performans alanları olan sürümler; ms; dk = aktif uçuş dakikası):')
    print(f"  {'':<26}{'dk':>6}{'p50':>6}{'p95':>6}{'p99':>6}{'geç%':>6}{'50+/dk':>7}{'100+/dk':>8}{'GPU%':>6}{'sim95':>6}{'rnd95':>6}"
          f"{'gpu50':>6}{'gpu95':>6}{'çizim':>6}{'üçgen':>7}{'GPUMB':>7}{'heap':>6}{'ısı%':>6}{'kayıp':>6}")
    rows = sorted(pf.items(), key=lambda kv: -kv[1]['min'])
    for k, p in rows:
        r = perf_row(p)
        if r['min'] < min_n and r['fl'] < min_n:
            continue
        lost = f"{100 * p['lost'] / p['fl']:.1f}" if p['fl'] else '-'
        print(f"  {perf_class_tr(k)[:25]:<26}{r['min']:>6}{f(r['f50']):>6}{f(r['f95']):>6}{f(r['f99']):>6}{f(r['late'], 0):>6}{f(r['j50m'], 2):>7}"
              f"{f(r['j100m'], 2):>8}{f(r['gb'], 0):>6}{f(r['s95']):>6}{f(r['r95']):>6}{f(r['g50']):>6}{f(r['g95']):>6}{f(r['dcl'], 0):>6}"
              f"{f(r['tri'], 0):>7}{f(r['gm50'], 0):>7}{f(r['hp50'], 0):>6}{f(r['press'], 0):>6}{lost:>6}")
    print('  (geç% = hedef kare süresinin 1,35 katından uzun kareler; GPU% = kare döngüsünün işi kısayken geç kalan kareler (GPU / bileşimci ya da döngü dışı iş); '
          'ısı% = basınç ölçümünde serious / critical payı; kayıp = 100 uçuşta bağlam kaybı)')
    print_memory([(perf_class_tr(k), perf_row(p)) for k, p in rows], min_n, 26)
    print('  Yükleme (pl, medyan sn) ve uzun kare nedenleri:')
    for k, p in rows:
        r = perf_row(p)
        if r['fl'] < min_n:
            continue
        jc = r['jc']
        print(f"    {perf_class_tr(k)[:25]:<26}uçuş {r['fl']} · dünya {f(r['lw'])} · uçak {f(r['la'])} · ön ısıtma {f(r['lp'])} · ilk kare {f(r['lt'])} "
              f"(p90 {f(r['lt90'])}) · ilk 30 sn 50 ms+ kare {f(r['h30'], 0)} · yeni program {f(r['pg'], 0)} · uzun kare: "
              + ' · '.join(f'{n} {x:.0f} %' for n, x in zip(CAUSE_TR, jc) if x))
    shown = [(k, p, perf_row(p)) for k, p in rows if p['sc'] and p['min'] >= min_n]
    if shown:
        print('  Takılma ayrıntısı (saatte 1 sn+ donma, en uzunu; 30 fps kilidinde geçen süre; geç kare payı sahneye göre; 10 dk’da 100 ms+ geciken tuş):')
        for k, p, r in shown:
            worst = max((s for s, n in zip(FREEZE_S, p['fzm']) if n), default=None)
            why = ', '.join(f'{n} {x}' for n, x in zip(CAUSE_TR, p['fzc']) if x)
            print(f"    {perf_class_tr(k)[:25]:<26}donma {f(r['fzh'], 1)}/sa{f' (en uzun {worst} sn+' + (f'; {why}' if why else '') + ')' if worst else ''} · kilit {f(r['lk'], 0)} % · "
                  + ' · '.join(f'{n} {x:.0f} %' for n, x in zip(SCENE_TR, r['scl']) if x is not None)
                  + f" · geç tuş {f(r['il10'], 1)} · ölçek bırakıldı {f(r['dof'][0], 0)} % dk · hafif sahne {f(r['dof'][1], 0)} % dk")
    if wg:
        print(f'  WebGPU hazırlığı (dev, sayfa; en az {min_n} sayfalık gruplar):')
        print(f"    {'':<40}{'sayfa':>6}" + ''.join(f'{label[:9]:>10}' for _, label in WG_FLAGS))
        for k, c in sorted(wg.items(), key=lambda kv: -kv[1]['n']):
            if c['n'] < min_n:
                continue
            print(f"    {k[:39]:<40}{c['n']:>6}" + ''.join(f"{f(share(c[x], c['n']), 0):>10}" for x, _ in WG_FLAGS))
    if env:
        print('  Pil / ağ / cihaz (pl, dev; sayfa): ' + ' · '.join(f'{k} {v}' for k, v in sorted(env.items())))
    cp = []
    for p in pf.values():
        add_into(cp, p['cp'])
    if sum(cp):
        print('  Basınç (PressureObserver cpu, güncelleme payı): ' + ' · '.join(f'{n} %{100 * x / sum(cp):.0f}' for n, x in zip(('nominal', 'fair', 'serious', 'critical'), cp)))


def start_group(visitor, gpu):
    """Row of report_start(): Windows with Chrome / Edge / Opera by card family (Arc with the Intel ones: most are built in), every
    other device by its system."""
    if visitor['system'] != 'Windows' or visitor['browser'] not in ('Chrome', 'Edge', 'Opera'):
        return visitor['system'] + (' (başka tarayıcı)' if visitor['system'] == 'Windows' else '')
    g = gpu_family(gpu)
    return 'Windows · ' + (g if g in ('Intel UHD / HD', 'Intel Iris') else 'ayrı kart' if g.startswith('NVIDIA') or g == 'AMD Radeon RX'
                           else 'Intel (diğer)' if g.startswith('Intel') else g)


def report_start(beacons, visitors, min_n=5):
    """The worst frame of the first two seconds of a page's first flight apart from the rest of its first 30 s (pl `m2` `w2`
    `mr`; 0 = no frame measured there). A group of fewer than min_n people is named nowhere: they go together, and are left
    out when still too few; a column that fewer have a figure for stays empty."""
    groups = defaultdict(list)
    for evs in beacons.values():
        v = visitors[evs[0][2]]
        gpu = next((q.get('gpu') for _, q, _ in evs if q.get('t') == 'open'), None)
        for q in [] if v['who'] else [q for _, q, _ in evs if q.get('t') == 'pl']:
            x = {k: y for k in ('m2', 'w2', 'mr') if (y := num(q.get(k))) is not None and 0 <= y <= 1000}   # (longer ones are freezes: `fz`)
            if 'm2' in x and 'mr' in x:
                groups[start_group(v, gpu)].append((evs[0][2], x))
    few = lambda rows: len({r[0] for r in rows}) < min_n
    rest = [r for k in [k for k, rows in groups.items() if few(rows)] for r in groups.pop(k)]
    if not few(rest):
        groups['diğer (küçük gruplar birlikte)'] = rest
    if groups:
        print('\nUçuşun ilk 2 saniyesi (en uzun kare, ms; oyun = o karede kare döngüsünün kendi işi; sonra = 2.–30. saniyenin en uzun karesi):')
        print(f"  {'':<34}{'kişi':>6}{'sayfa':>7}{'ortanca':>9}{'p90':>6}{'100+ %':>8}{'oyun':>6}{'sonra':>7}{'100+ %':>8}")
    for k, rows in sorted(groups.items(), key=lambda kv: -len(kv[1])):
        some = lambda k, of: [] if few(seen := [r for r in rows if r[1][of] and k in r[1]]) else [r[1][k] for r in seen]
        first, own, later = some('m2', 'm2'), some('w2', 'm2'), some('mr', 'mr')
        long = lambda xs: f'{share(sum(x >= 100 for x in xs), len(xs)):.0f}' if xs else '-'
        print(f"  {k[:33]:<34}{len({r[0] for r in rows}):>6}{len(rows):>7}{med(first):>9}{med([pctile(first, .9)]):>6}{long(first):>8}{med(own):>6}{med(later):>7}{long(later):>8}")


def report_perf_by(beacons, visitors, min_n=10):
    """The same frame figures by aircraft, map and build (hb with performance fields): which content is slow, and whether a
    release made it slower. The device mix differs between the rows; within one class compare with report_perf."""
    groups = {'Uçak': defaultdict(new_perf), 'Harita': defaultdict(new_perf), 'Sürüm': defaultdict(new_perf)}
    maps = {sid: next((q.get('mp') for _, q, _ in evs if q.get('t') == 'fly' and q.get('mp')), 'sf') for sid, evs in beacons.items()}
    for _, sid, _, _, q in perf_events(beacons, visitors):
        if q.get('t') != 'hb':
            continue
        perf_add_hb(groups['Uçak'][ac_name(q.get('ac')) if q.get('ac') else '?'], q)
        perf_add_hb(groups['Harita'][maps[sid]], q)
        perf_add_hb(groups['Sürüm'][(q.get('v') or '?')[-20:]], q)
    f = lambda x, d=1: '-' if x is None else f'{x:.{d}f}'
    head = False
    for title, table in groups.items():
        rows = [(k, perf_row(p)) for k, p in sorted(table.items(), key=lambda kv: -kv[1]['min']) if p['min'] >= min_n][:8]
        if not rows:
            continue
        if not head:
            head = True
            print(f"\nKare süresi uçağa, haritaya ve sürüme göre (ms; en az {min_n} aktif dk):")
            print(f"  {'':<30}{'dk':>6}{'p50':>7}{'p95':>7}{'p99':>7}{'geç%':>6}{'100+/dk':>9}{'rnd95':>7}{'gpu95':>7}{'üçgen':>7}")
        for k, r in rows:
            print(f"  {title + ' ' + k:<30}{r['min']:>6}{f(r['f50']):>7}{f(r['f95']):>7}{f(r['f99']):>7}{f(r['late'], 0):>6}{f(r['j100m'], 2):>9}"
                  f"{f(r['r95']):>7}{f(r['g95']):>7}{f(r['tri'], 0):>7}")


def chip_family(g):
    """GPU family with the phone chips told apart by generation (Adreno 6xx, Mali G3x / G5x …); desktops as gpu_family()."""
    m = re.search(r'Adreno\D{0,6}(\d)\d\d', g or '')
    if m:
        return f'Adreno {m[1]}xx'
    m = re.search(r'Mali-?([GT])(\d+)', g or '')
    if m:
        if m[1] == 'T':
            return 'Mali T'
        return 'Mali G3x/G5x' if re.fullmatch(r'[35]\d', m[2]) else 'Mali G6x/G7x' if re.fullmatch(r'[67]\d', m[2]) else 'Mali G3xx–G7xx'
    return gpu_family(g)


FLIGHT_MINUTES = ((2, 'dk 1–2'), (5, 'dk 3–5'), (10, 'dk 6–10'), (20, 'dk 11–20'), (10 ** 9, 'dk 21+'))
LOSS_PHASE_TR = {'menu': 'menü', 'load': 'yükleme', 'world': 'yükleme: dünya', 'aircraft': 'yükleme: uçak', 'warm': 'yükleme: hazırlık', 'first': 'ilk 10 sn', 'swap': 'uçak değişimi', 'fly': 'uçuş'}
SAFARI_TR = {'old': 'Safari 17 ve eskisi', 'c': 'başka tarayıcı', 'w': 'uygulama içi'}
STALL_TR = {'12': 'kart yanıt vermedi (12 sn+ donma)', '5': '5–12 sn donma', '2': '2–5 sn donma', '0': 'donma yok'}
PROCESS_TR = {'1': 'tarayıcının grafik süreci kapandı', '0': 'yalnız oyunun bağlamı'}
PROGRAMS_TR = {'0': '0', '1': '1–4', '5': '5–19', '20': '20+'}
RELOAD_TR = {'1': 'tarayıcı görüntüyü geri vermişti', '0': '6 sn beklendi, geri vermemişti'}   # gfx ev=reload `bk`
UPLOAD_TR = {'0': '< 10 MB', '10': '10–50 MB', '50': '50–200 MB', '200': '200+ MB'}


def device_groups(beacons, visitors, keys, build=None):
    """{key: perf aggregate with 'who' (people) and 'flights'} of the players' pages. keys(cls, chip, q, minute) → the keys a
    heartbeat counts for (minute = its number in the flight; None for the flights, losses and load beacons of the page:
    q = the preset the flight began with). build: only beacons whose version contains it."""
    out = defaultdict(lambda: {**new_perf(), 'who': set(), 'flights': 0})
    for evs in beacons.values():
        vid = evs[0][2]
        op = next((q for _, q, _ in evs if q.get('t') == 'open'), None)
        if visitors[vid]['who'] or not op:
            continue
        cls, chip = perf_class(op, evs, visitors[vid]), chip_family(op.get('gpu'))
        minute, preset = 0, op.get('q') or '?'
        for _, q, _ in evs:
            t = q.get('t')
            if build and build not in (q.get('v') or ''):
                continue
            if t == 'fly':
                minute, preset = 0, q.get('q') or preset
            hb = t == 'hb' and q.get('fh') is not None
            minute += hb
            if not hb and t not in ('fly', 'pl') and not (t == 'gfx' and q.get('ev') == 'lost'):
                continue
            for k in keys(cls, chip, (q.get('q') if hb else preset) or '?', minute if hb else None):
                p = out[k]
                if hb:
                    perf_add_hb(p, q)
                    p['who'].add(vid)
                elif t == 'pl':
                    perf_add_pl(p, q)
                elif t == 'fly':
                    p['flights'] += 1
                else:
                    p['lost'] += 1
    return out


def report_phones(beacons, visitors, min_people=5, min_n=15):
    """Telefon ve tablet: chip family × preset, minute of the flight, where the step's time goes, the processor's class,
    the places of the long frames, and what happened before a graphics loss. Groups of fewer than min_people are left out."""
    def keys(cls, chip, ql, minute):
        if not cls.startswith(('phone', 'tablet')):
            return
        yield 'Cihaz', perf_class_tr(cls)
        yield 'Yonga × kalite', f'{perf_class_tr(cls)} · {chip} · {ql}'
        if minute:
            yield 'Uçuş dakikası', f"{perf_class_tr(cls)} · {next(n for m, n in FLIGHT_MINUTES if minute <= m)}"
            yield 'Yonga × dakika', f"{perf_class_tr(cls)} · {chip} · {next(n for m, n in FLIGHT_MINUTES if minute <= m)}"
    groups = {k: p for k, p in device_groups(beacons, visitors, keys).items() if len(p['who']) >= min_people and p['min'] >= min_n}
    if not groups:
        return
    f = lambda x, d=1: '-' if x is None else f'{x:.{d}f}'
    print(f'\nTelefon ve tablet (ms; en az {min_people} kişi ve {min_n} aktif dk):')
    print(f"  {'':<48}{'kişi':>5}{'dk':>6}{'p50':>6}{'p95':>6}{'p99':>6}{'geç%':>6}{'50+/dk':>8}{'sim95':>7}{'rnd95':>7}{'çizim':>6}{'üçgen':>7}{'GPUMB':>7}{'kayıp':>7}")
    for title in ('Cihaz', 'Yonga × kalite', 'Uçuş dakikası', 'Yonga × dakika'):
        for (t, k), p in sorted(groups.items(), key=lambda kv: kv[0][1]):
            if t != title:
                continue
            r = perf_row(p)
            lost = f"{100 * p['lost'] / p['flights']:.1f}" if p['flights'] else '-'
            print(f"  {k[:47]:<48}{len(p['who']):>5}{r['min']:>6}{f(r['f50']):>6}{f(r['f95']):>6}{f(r['f99'], 0):>6}{f(r['late'], 0):>6}{f(r['j50m'], 1):>8}"
                  f"{f(r['s95']):>7}{f(r['r95']):>7}{f(r['dcl'], 0):>6}{f(r['tri'], 0):>7}{f(r['gm50'], 0):>7}{lost:>7}")
    rows = [(k, p, perf_row(p)) for (t, k), p in sorted(groups.items(), key=lambda kv: kv[0][1]) if t in ('Cihaz', 'Yonga × kalite')]
    print_memory([(k, r) for k, _, r in rows], min_n, 48)
    if any(p['pm'] for _, p, _ in rows):
        print('  Benzetim adımının dökümü (ms: ortalama / dakikaların p95 ortalaması) · uzun karede en çok süren parça · 1000 karede 50 ms+ kare yere göre · işlemci sınıfı 1–5:')
        for k, p, r in rows:
            if not r['pm']:
                continue
            print(f"    {k[:47]:<48}" + ' · '.join(f'{n} {a:.1f}/{b:.1f}' for n, a, b in zip(PART_TR, r['pm'], r['p9'] or [0] * 5))
                  + (' | uzun: ' + ' · '.join(f'{n} {x:.0f} %' for n, x in zip(PART_TR, r['jp']) if x) if r['jp'] else '')
                  + ' | ' + ' · '.join(f'{n} {x:.1f}' for n, x in zip(PLACE_TR, r['pj']) if x is not None)
                  + (' | işlemci ' + '.'.join(str(x) for x in p['cpu'] + [0] * (5 - len(p['cpu']))) if p['cpu'] else ''))
    report_losses(beacons, visitors, min_people)


def report_losses(beacons, visitors, min_people=5):
    """What happened in the ten seconds before a graphics loss (gfx lost: wb bits, wh, wu, wp), where the game was (wl) and
    what came after (ev=back: s; ev=restored gp: the browser's whole graphics process had gone; ev=reload bk: the browser
    had given the picture back when the page started again)."""
    seen = defaultdict(lambda: {'n': 0, 'who': set(), 'wb': Counter(), 'wu': Counter(), 'wl': Counter(), 'wp': Counter(), 'ws': Counter(), 'gp': Counter(), 'ip': Counter(), 'bk': [], 'known': 0, 'back': []})
    for evs in beacons.values():
        vid = evs[0][2]
        op = next((q for _, q, _ in evs if q.get('t') == 'open'), None)
        if visitors[vid]['who'] or not op:
            continue
        for _, q, _ in evs:
            if q.get('t') == 'gfx' and q.get('ev') == 'restored' and q.get('gp') in PROCESS_TR:
                seen[perf_class_tr(perf_class(op, evs, visitors[vid]))]['gp'][PROCESS_TR[q['gp']]] += 1
            if q.get('t') == 'gfx' and q.get('ev') == 'reload' and q.get('bk') in RELOAD_TR:
                seen[perf_class_tr(perf_class(op, evs, visitors[vid]))]['bk'].append((vid, RELOAD_TR[q['bk']]))
            # (a context that came back, or drawing that kept failing, ends in the same reload: they carry `wb` too)
            if q.get('t') != 'gfx' or not (q.get('ev') in ('lost', 'back') or q.get('ev') in ('restored', 'render') and q.get('wb') is not None):
                continue
            g = seen[perf_class_tr(perf_class(op, evs, visitors[vid]))]
            if q['ev'] == 'back':
                g['back'].append(num(q.get('sec')) or 0)
                continue
            g['n'] += 1
            g['who'].add(vid)
            if q.get('wb') is not None:
                bits = int(num(q['wb']) or 0)
                g['known'] += 1
                g['wb'].update([n for b, n in ((1, 'arkadaydı'), (2, 'boyut / yön'), (4, 'kalite'), (8, 'çözünürlük')) if bits & b] or ['hiçbiri'])
                g['wu'][UPLOAD_TR.get(str(q.get('wu')), '?')] += 1
                for f, tr in (('wl', LOSS_PHASE_TR), ('wp', PROGRAMS_TR), ('ws', STALL_TR)):
                    if q.get(f) in tr:   # (builds from the second delivery of 23 December on)
                        g[f][tr[q[f]]] += 1
                if q.get('sv'):
                    g['ip'][' '.join(x for x in (SAFARI_TR.get(q['sv'], 'Safari ' + q['sv']), f"ekran {q['sf']}" if q.get('sf') else '') if x)] += 1
    shown = [(k, g) for k, g in sorted(seen.items(), key=lambda kv: -kv[1]['n']) if len(g['who']) >= min_people and g['known']]
    if shown:
        print('  Görüntü kaybından önceki 10 sn (kayıp başına; birden çoğu olabilir) ve sonrası:')
        for k, g in shown:
            parts = lambda c: ' · '.join(f'{n} %{share(v, sum(c.values())):.0f}' for n, v in c.most_common())
            print(f"    {k:<28}{g['known']} kayıp · " + ' · '.join(f'{n} %{share(c, g["known"]):.0f}' for n, c in g['wb'].most_common())
                  + ' · yüklenen ' + ' · '.join(f'{n} %{share(c, g["known"]):.0f}' for n, c in g['wu'].most_common())
                  + f" · geri gelen uçuş {len(g['back'])}" + (f" (medyan {statistics.median(g['back']):.0f} sn+)" if g['back'] else ''))
            if g['wl']:
                print(f"    {'':<28}nerede: {parts(g['wl'])}" + (f" · derlenen gölgelendirici {parts(g['wp'])}" if g['wp'] else ''))
            if g['ws']:
                print(f"    {'':<28}kayıptan hemen önce: {parts(g['ws'])}")
            if g['gp']:
                print(f"    {'':<28}geri gelen bağlamda: {parts(g['gp'])}")
            if len({v for v, _ in g['bk']}) >= min_people:
                print(f"    {'':<28}sayfa yeniden başlarken ({len(g['bk'])}): {shares_by_people(g['bk'], min_people) or f'dağılım yazılmadı (bir yanı {min_people} kişiden az)'}")
            if g['ip']:
                print(f"    {'':<28}tarayıcı ve ekran: {parts(g['ip'])}")


GATE_TR = {'webgl2': 'WebGL 2 yok', 'memory': 'bellek az', 'gpu': 'zayıf ekran kartı', 'software': 'yazılımla çizim', 'iab': 'uygulama içi tarayıcı'}
BACK_TR = {'0': '0–2 sn', '2': '2–5 sn', '5': '5–10 sn', '10': '10–20 sn', '20': '20–60 sn', '60': '1–5 dk', '300': '5 dk+'}   # `al` (bucketBack of loss-context.js)


def gate_pages(beacons, visitors):
    """One row per page of a player that showed the start gate (src/ui/touch-gate.js; such a page usually sends no `open`):
    {'vid': visitor, 'r': reason, 'plat': browser/system, 'al': s since a graphics loss (a key of BACK_TR; None = no recent loss, or a build that did
    not say), 'auto': None, or how long after the loss the page went on by itself (a key of BACK_TR; '?' = not known)}."""
    out = []
    for evs in beacons.values():
        v = visitors[evs[0][2]]
        gate = [q for _, q, _ in evs if q.get('t') == 'gate']
        first = next((q for q in gate if not q.get('x')), None)
        if v['who'] or not first or first.get('dev') == 'test':
            continue
        r = first.get('r') if first.get('r') in GATE_TR else 'other'
        auto = next((q for q in gate if q.get('x') == 'auto'), None) if r == 'webgl2' else None
        out.append({'vid': evs[0][2], 'r': r, 'plat': f"{v['browser']}/{v['system']}", 'al': first.get('al') if r == 'webgl2' and first.get('al') in BACK_TR else None,
                    'auto': None if auto is None else auto['al'] if auto.get('al') in BACK_TR else '?'})
    return out


def report_gate(beacons, visitors, min_people=5):
    """Açılış engeli: the pages stopped before the world was loaded, by reason; of those without WebGL 2 the share that came
    within ten minutes of a graphics loss (the browser refuses for a while; "en az": older builds do not say, and this page
    rarely knows its build) and the share of these that went on by themselves. Groups of fewer than min_people visitors are
    folded into "diğer" or left out."""
    pages = gate_pages(beacons, visitors)
    many = lambda g: len({p['vid'] for p in g}) >= min_people
    why = by_people(((p['vid'], GATE_TR.get(p['r'], 'diğer')) for p in pages), min_people)
    if not why:
        return
    print('\nAçılış engeli (oyun yüklenmeden gösterilen ekran; sayfa): ' + ' · '.join(f'{k} {n}' for k, n in why))   # (no total: it would give a small rest away)
    none = [p for p in pages if p['r'] == 'webgl2']
    groups = defaultdict(list)
    for p in none:
        groups[p['plat']].append(p)
    for k, g in [('hepsi', none)] + sorted(groups.items(), key=lambda kv: -len(kv[1])):
        lost = [p for p in g if p['al'] is not None]
        if not many(g) or not many(lost):
            continue
        who = lambda g: [p['vid'] for p in g]
        went, stayed = [p for p in lost if p['auto']], [p for p in lost if not p['auto']]
        when = lambda key, g: shares_by_people(((p['vid'], BACK_TR.get(p[key], 'bilinmiyor')) for p in g), min_people)
        some = lambda text: f' (kayıptan sonra: {text})' if text else ''
        after, by_self = share_of_people(who(lost), who(p for p in g if p['al'] is None), min_people), share_of_people(who(went), who(stayed), min_people)
        print(f"  WebGL 2 yok, {k:<20} {len(g)} sayfa · son 10 dk içinde görüntü kaybı " + (f'en az {after}' if after else 'var') + some(when('al', lost))
              + (f" · bunlardan kendiliğinden devam eden {by_self}{some(when('auto', went))}" if by_self else ''))


COMPARED = (('f50', 'p50', 1), ('f95', 'p95', 1), ('f99', 'p99', 0), ('late', 'geç%', 0), ('j50m', '50+/dk', 1), ('s95', 'sim95', 1), ('r95', 'rnd95', 1),
            ('g50', 'gpu50', 1), ('gm50', 'GPUMB', 0), ('lt', 'ilk kare', 1), ('loss', 'kayıp', 1))


def compare_builds(beacons, visitors, old, new, min_people=5, min_n=15):
    """[(group, before row, after row)] of the device groups (class · GPU family · preset) with enough players in both
    builds, and the same figures over all of them with equal weights (the smaller of the two minutes per group): the
    device mix of two weeks is never the same."""
    keys = lambda cls, chip, ql, minute: ((f'{perf_class_tr(cls)} · {chip}', ql),)
    a, b = (device_groups(beacons, visitors, keys, v) for v in (old, new))
    rows = []
    for k in sorted(set(a) & set(b), key=lambda k: -min(a[k]['min'], b[k]['min'])):
        if all(len(p['who']) >= min_people and p['min'] >= min_n for p in (a[k], b[k])):
            rows.append((k, *({**perf_row(p), 'who': len(p['who']), 'loss': 100 * p['lost'] / p['flights'] if p['flights'] else None} for p in (a[k], b[k]))))
    total = {}
    for f, _, _ in COMPARED:
        both = [(min(x['min'], y['min']), x[f], y[f]) for _, x, y in rows if x[f] is not None and y[f] is not None]
        w = sum(n for n, _, _ in both)
        total[f] = (sum(n * x for n, x, _ in both) / w, sum(n * y for n, _, y in both) / w) if w else (None, None)
    return rows, total


def report_compare(beacons, visitors, old, new):
    rows, total = compare_builds(beacons, visitors, old, new)
    print(f'\nSürüm karşılaştırması: önce {old} → sonra {new} (aynı cihaz grubu; iki sürümde de en az 5 kişi ve 15 aktif dk)')
    if not rows:
        print('  İki sürümde de yeterli oyuncusu olan bir cihaz grubu yok.')
        return
    f = lambda x, d: '-' if x is None else f'{x:.{d}f}'
    print(f"  {'':<48}{'kişi':>9}{'dk':>12}" + ''.join(f'{n:>14}' for _, n, _ in COMPARED))
    for (g, ql), x, y in rows:
        print(f"  {f'{g} · {ql}'[:47]:<48}{x['who']:>4}→{y['who']:<4}{x['min']:>6}→{y['min']:<5}" + ''.join(f'{f(x[k], d) + " → " + f(y[k], d):>14}' for k, _, d in COMPARED))
    print(f"  {'hepsi, eşit ağırlıkla':<48}{'':>21}" + ''.join(f'{f(total[k][0], d) + " → " + f(total[k][1], d):>14}' for k, _, d in COMPARED))


MODE_TR = {'menu': 'menüde', 'load': 'yüklenirken', 'card': 'görev kartında', 'fly': 'uçarken', 'pause': 'duraklatınca', 'map': 'haritada',
           'crash': 'kaza anında'}
LOAD_TR = {'world': 'dünya', 'aircraft': 'uçak', 'warm': 'ön ısıtma'}


CAP30_TR = {'held': '60 tutmadığı için', 'chosen': 'oyuncu seçtiği için', '?': 'nedeni belli değil (eski sürüm)'}
LOCKABLE = {'integrated', 'entry', 'software'}   # desktop tiers that fall back to 30 when 60 is not held (frame-pacing.js FALLBACK_30)


def cap_reason(q, tier, caps):
    """Why a desktop minute ran at 30 fps: 'held' = the game fell back because 60 was not held, 'chosen' = the player's
    setting, '?' = cannot be told. Builds since 22 Dec 2026 send the locked share (`lk`; `sc` marks them); before that
    only the GPU tier (others never fall back) and the page's other minutes (`caps`: 60 as well as 30 = the game moved it) help."""
    if (num(q.get('lk')) or 0) > 0:
        return 'held'
    if q.get('sc') or tier not in LOCKABLE | {'?'}:
        return 'chosen'
    return 'held' if '60' in caps else '?'


def health(beacons, visitors):
    """Numbers behind report_health: {'dead': [the last heartbeat, last event and class of each page that died in flight],
    'dead_lost': deaths whose page is not in the logs read, 'dead_bg': those in the background (all of them are counted above), 'err': {build: [flights, errors, pages with one]},
    'cap': [desktop active minutes, those at a cap of 30], 'cap30': why those were at 30 (cap_reason), 'ld': [(phase, s)], 'mo', 'ts', 'gt': [(s, throttle)], 'fly': flights}."""
    out = {'dead': [], 'dead_lost': 0, 'dead_bg': 0, 'err': defaultdict(lambda: [0, 0, 0]), 'cap': [0, 0], 'cap30': Counter(), 'ld': [], 'mo': Counter(), 'ts': Counter(),
           'gt': [], 'fly': 0}
    for evs in beacons.values():
        v = visitors[evs[0][2]]
        if v['who']:
            continue
        op = next((q for _, q, _ in evs if q.get('t') == 'open'), {})
        desktop, erred = flight_device(evs, v) == 'desktop', set()
        tier, caps = perf_class(op, evs, v).split('/', 1)[1], {q.get('cap') for _, q, _ in evs if q.get('t') == 'hb'}
        for _, q, _ in evs:
            t, build = q.get('t'), (q.get('v') or '?')[-20:]
            if t == 'fly':
                out['fly'] += 1
                out['err'][build][0] += 1
            elif t == 'err' and q.get('x') != 'foreign':
                out['err'][build][1] += 1
                out['err'][build][2] += build not in erred
                erred.add(build)
            elif t == 'hb' and desktop:
                out['cap'][0] += 1
                at30 = q.get('cap') == '30' or (num(q.get('lk')) or 0) >= 50
                if at30:
                    out['cap'][1] += 1
                    out['cap30'][cap_reason(q, tier, caps)] += 1
            elif t == 'ld':
                out['ld'].append((q.get('ph') if q.get('ph') in LOAD_TR else '?', num(q.get('sec')) or 0))
            elif t == 'end':
                if q.get('mo') in MODE_TR:
                    out['mo'][q['mo']] += 1
                if q.get('ts'):
                    out['ts'][q['ts']] += 1
                if num(q.get('gt')) is not None:
                    out['gt'].append((num(q['gt']), int(num(q.get('thr')) or 0)))
            elif t == 'dead' and q.get('wd') != '1':
                out['dead_bg'] += q.get('bg') == '1'
                old = beacons.get(q.get('prev'))
                if not old:
                    out['dead_lost'] += 1
                    continue
                last = max(old, key=lambda e: num(e[1].get('n')) or 0)[1]
                hb = max((e[1] for e in old if e[1].get('t') == 'hb'), key=lambda x: num(x.get('n')) or 0, default={})
                oop = next((x for _, x, _ in old if x.get('t') == 'open'), op)
                out['dead'].append({'cls': perf_class(oop, old, v), 'min': num(last.get('m')), 'last': last.get('t'), 'gm': num(hb.get('gm')), 'gs': memory_parts(hb),
                                    'hp': num(hb.get('hp')), 'ac': hb.get('ac') or next((x.get('ac') for _, x, _ in old if x.get('ac')), None)})
    return out


def report_health(beacons, visitors, top):
    """Sayfa sağlığı: pages that died in flight with their last known memory, errors per 1000 flights and build, desktops held
    at 30 fps, pages left while loading, what a page was doing when it was left, flights that never took off."""
    h = health(beacons, visitors)
    if not h['fly']:
        return
    print('\nSayfa sağlığı:')
    if h['dead'] or h['dead_lost']:
        mid = lambda k: med([d[k] for d in h['dead'] if d[k] is not None]) if any(d[k] is not None for d in h['dead']) else '-'
        print(f"  Uçuşta ölen sayfaların son hâli ({len(h['dead'])} eşleşti, {h['dead_lost']} kayıtta yok{', ' + str(h['dead_bg']) + ' tanesi arka plandayken' if h['dead_bg'] else ''}): sınıf {top(Counter(perf_class_tr(d['cls']) for d in h['dead']), 5)}")
        made = [d['gs'] for d in h['dead'] if d['gs']]
        print(f"    uçak {top(Counter(ac_name(d['ac']) for d in h['dead'] if d['ac']), 5)} · son sinyal {top(Counter(d['last'] for d in h['dead']), 4)} · "
              f"medyan: açılıştan {mid('min')} dk sonra, GPU {mid('gm')} MB, JS {mid('hp')} MB"
              + (' · GPU belleğinde ' + ' · '.join(f'{n} {med(x)}' for (_, n), x in zip(MEMORY_PARTS, zip(*made))) + ' MB' if len(made) >= 5 else ''))
    rows = [(b, n, e, pg) for b, (n, e, pg) in sorted(h['err'].items(), key=lambda kv: -kv[1][0]) if n >= 20]
    if rows:
        print('  1000 uçuşta hata (sürüm): ' + ' · '.join(f'{b} {1000 * e / n:.0f} ({pg} sayfa, {n} uçuş)' for b, n, e, pg in rows[:5]))
    if h['cap'][0]:
        print(f"  30 fps’te geçen masaüstü dakikası: {pct(h['cap'][1], h['cap'][0])} ({h['cap'][1]} / {h['cap'][0]})"
              + (' · ' + ' · '.join(f'{CAP30_TR[k]} {pct(c, h["cap"][1])}' for k, c in h['cap30'].most_common() if c) if h['cap'][1] else ''))
    if h['ld']:
        print(f"  Yüklenirken bırakılan sayfa: {len(h['ld'])} (100 uçuşta {100 * len(h['ld']) / h['fly']:.0f}) · beklenen süre medyan {med([s for _, s in h['ld']])} sn · "
              f"aşama {top(Counter(LOAD_TR.get(p, p) for p, _ in h['ld']), 4)}")
    if h['mo']:
        n = sum(h['mo'].values())
        print('  Sayfa bırakıldığında: ' + ' · '.join(f'{MODE_TR[k]} {pct(c, n)}' for k, c in h['mo'].most_common()))
    if h['ts']:
        print('  Eğitimin ortasında kapatılan adım:', top(h['ts'], 6))
    if h['gt']:
        idle = sum(1 for _, thr in h['gt'] if thr < 50)
        print(f"  Hiç kalkmayan uçuş: {len(h['gt'])} · yerde medyan {med([s for s, _ in h['gt']])} sn · gazı yarıya bile açmayan {pct(idle, len(h['gt']))}")


def spread(rows, order, few=5):
    """How often each value of `order` came, rows = [(visitor, value)]: a value of fewer than `few` people is not named, nor to be had by subtraction."""
    n, who = Counter(k for _, k in rows), defaultdict(set)
    for v, k in rows:
        who[k].add(v)
    shown = [k for k in order if len(who[k]) >= few]
    rest = lambda: set().union(*(who[k] for k in n if k not in shown))
    while shown and 0 < len(rest()) < few:
        shown.remove(min(shown, key=lambda k: len(who[k])))
    left = f'kalanlar {sum(n[k] for k in n if k not in shown)}' if len(rest()) >= few else f'{few} kişiden az' if rest() else ''
    return ' · '.join([f'{k} {n[k]}' for k in shown] + [left] * bool(left))


def report_trips(beacons, visitors, few=5):
    """Paints and places (src/core/flight-log.js, CONTRACTS-SF.md §11, since the third package of 24 Dec 2026): who flew which aircraft in which
    paint, from where to where, over what, how far, high and long, and which paints were looked at in the menu only."""
    ev = real_events(beacons, visitors, {'fly', 'takeoff', 'land', 'stop', 'crash', 'end'})
    mark = lambda ac, lv: f"{ac_name(known_ac(ac) or 'other')} {LIVERY_TR.get(lv, LIVERY_TR['other'])}"
    flew = [(vid, mark(q.get('ac'), q.get('lv'))) for _, vid, _, q in ev if q.get('t') == 'fly' and q.get('lv') and q.get('rs') != '1']
    if not flew:
        return

    def table(title, rows, most=20, total=False):   # rows = [(visitor, name)]: people and times, the largest first; small ones are not named
        n, who = Counter(k for _, k in rows), defaultdict(set)
        for v, k in rows:
            who[k].add(v)
        shown = sorted((k for k in n if len(who[k]) >= few), key=lambda k: (-len(who[k]), -n[k], k))[:most]
        while total and shown and 0 < len(set().union(*(who[k] for k in n if k not in shown))) < few:   # (the sum stands in another line: nothing by subtraction)
            shown.pop()
        if rows:
            none = f'yazılmadı (gerisi {few} kişiden az)' if any(len(w) >= few for w in who.values()) else f'{few} kişiye ulaşan yok'
            print(f"  {title}: {' · '.join(f'{k} {len(who[k])} kişi / {n[k]}' for k in shown) or none}")
    print('\nBoyalar ve yerler (kişi / kez):')
    table('Uçak ve boya', flew, 40)
    looks = [(vid, x.split('.')) for _, vid, _, q in ev if q.get('lp') for x in q['lp'].split('_') if x.count('.') == 1]
    looks = [(v, mark(*x)) for v, x in looks if x[0] in AIRCRAFT and x[1] in LIVERY_TR]
    table('Menüde seçilip bakılan boya', looks)
    took = Counter(k for _, k in set(looks) & set(flew))   # (fewer than `few` who did take it: not told, it would be the difference)
    table('… bakıp o boyayla hiç uçmayan', [x for x in looks if x not in set(flew) and not 0 < took[x[1]] < few])
    airport = lambda q: q['ap'] if q.get('ap') in VISIT_TR and q.get('ad') in (None, '0-2', '2-5') else 'meydan dışı' if q.get('ad') in ('5-15', '15+') else None
    pages = defaultdict(list)
    for at, vid, sid, q in ev:
        pages[sid].append((at, num(q.get('n')) or 0, vid, q))
    ways, stops, full, ends, places = [], [], [], [], []
    for page in pages.values():
        down, page = False, [(vid, q) for *_, vid, q in sorted(page, key=lambda e: e[:2])]
        again = any(q.get('t') == 'fly' and q.get('rs') == '1' for _, q in page)   # (the second page of a flight: where it began is not known here)
        for vid, q in page:
            t = q.get('t')
            if t == 'land' and airport(q):
                start = {'air': None if again else 'havada başladı', 'x': 'meydan dışı'}.get(q.get('fr'), q.get('fr') if q.get('fr') in VISIT_TR else None)
                down = True
                if start:
                    ways.append((vid, f'{start} → {airport(q)}'))
            elif t == 'stop' and airport(q):
                down = False
                stops.append((vid, {'1': 'dokunup kalktı', '2': 'durmadan yeniden başlattı'}.get(q.get('go'), 'tam durdu')))
                if q.get('go') not in ('1', '2'):
                    full.append((vid, airport(q)))
            elif t in ('crash', 'end') and down:
                stops.append((vid, 'inişten sonra kaza' if t == 'crash' else 'durmadan bitti')); down = False
        last = [(vid, q) for vid, q in page if q.get('t') == 'end' and q.get('km')][-1:]   # (a page taken back from the browser's cache ends twice, the later one has it all)
        places += last
        ends += [] if again else last
    table('Kalkış → iniş', ways, total=True)
    if stops:
        print(f"  İnişten sonra: {spread(stops, ('tam durdu', 'dokunup kalktı', 'durmadan yeniden başlattı', 'inişten sonra kaza', 'durmadan bitti'), few)}")
    table('Tam durulan meydan (5 km yakını da)', full, total=True)
    named = lambda key: [(v, VISIT_TR[x] + (f' ({x})' if x.isupper() else '')) for v, q in places for x in dict.fromkeys((q.get(key) or '').split('.')) if x in VISIT_TR]
    table('En çok uğranan yerler', named('vp'))
    table('Altından geçilen köprüler', named('ub'))
    for title, key, order in (('Uçulan yol (km)', 'km', ('0', '1-5', '5-20', '20-50', '50-150', '150-500', '500+')), ('Havada geçen süre (dk)', 'air', ('0', '1-5', '5-15', '15-30', '30-60', '60+')),
                              ('En yüksek (bin ft)', 'mxa', ('0', '1-5', '5-10', '10-20', '20-30', '30-40', '40+')), ('En hızlı (kt)', 'mxs', ('0', '50-150', '150-250', '250-400', '400-600', '600-1000', '1000+'))):
        rows = [(v, q[key]) for v, q in ends if q.get(key) in order]
        if rows:
            print(f'  {title}: {spread(rows, order, few)}')
    how = {'g': 'son başlangıçtan beri yerde', 'a': 'havadayken', 's': 'inip durduktan sonra', 'r': 'yerde giderken', 'c': 'kazada'}
    if ends:
        print(f"  Sayfa kapandığında: {spread([(v, how[q['fe']]) for v, q in ends if q.get('fe') in how], tuple(how.values()), few)}")
        table('Uçuşun bittiği yer', [(v, airport(q)) for v, q in ends if airport(q)], 10, total=True)


def report_refuel(beacons, visitors, top, few=5):
    """Air refuelling (`refuel`, CONTRACTS-SF.md §11): people and calls, how they ended, who asked in vain (`no`), and since 24 Dec 2026 the fuel
    left at the call, the distance and the fuel taken. Builds before that send none of these: their calls are only counted."""
    ev = real_events(beacons, visitors, {'refuel'})
    if not ev:
        return
    of = lambda st: [(vid, q) for _, vid, _, q in ev if q.get('st') == st]
    calls, ends, first = of('start'), of('end'), [x for _, q in of('contact') if (x := num(q.get('sec'))) is not None and 0 <= x < 86400]
    names = {'full': 'depo doldu', 'quit': 'iptal', 'far': 'uzaklaştı', 'crash': 'kaza', 'ground': 'indi', 'restart': 'baştan başlattı', 'other': 'diğer'}
    count = lambda key, top_: int(x) if (x := num(key)) is not None and 0 <= x <= top_ else 0
    trial = [v for v, q in calls if q.get('fu') == 'u']
    trials = f' ({len(trial) if len(set(trial)) >= few else str(few) + " kişiden azı"} sınırsız yakıtla, prova)' if trial else ''
    print(f"\nYakıt ikmali: {len({v for v, _ in calls})} kişi, {len(calls)} çağrı{trials}, bağlanan {pct(len(first), len(calls))} (medyan {med(first or [0])} sn)"
          f" · elle uçan {pct(sum(1 for _, q in ends if q.get('as') == '0'), len(ends))} · kopan bağlantı {sum(count(q.get('lo'), 999) for _, q in ends)}")
    if ends:
        print(f"  Nasıl bitti: {spread([(v, names.get(q.get('why'), '?')) for v, q in ends], [*names.values(), '?'])}")
    steps = {str(i): i for i in range(0, 101, 10)}   # (exactly what the game sends: a forged value is not read)
    tens = lambda q, key: steps.get(q.get(key))
    band = lambda x: '%0–20' if x < 20 else '%20–50' if x < 50 else '%50–80' if x < 80 else '%80 ve üstü'
    bands = ('%0–20', '%20–50', '%50–80', '%80 ve üstü')
    left = [(v, tens(q, 'fl')) for v, q in calls if tens(q, 'fl') is not None]
    if left:
        print(f"  Çağırdığında kalan yakıt: {spread([(v, band(x)) for v, x in left], bands)}")
    far = [(v, q['dk']) for v, q in calls if q.get('dk') in ('0-2', '2-5', '5-10', '10-20', '20+')]
    if far:
        print(f"  Tankere km: {spread(far, ('0-2', '2-5', '5-10', '10-20', '20+'))}")
    took = [(v, tens(q, 'tk')) for v, q in ends if tens(q, 'tk') is not None and num(q.get('cn'))]
    if took:
        print(f"  Bağlananın aldığı yakıt: {spread([(v, band(x)) for v, x in took], bands)}")
    mine = [(v, q) for v, q in ends if q.get('as') == '0' and q.get('nr')]      # where those who flew themselves went wrong (third package)
    steps_m, KT_STEPS = ('0-5', '5-20', '20-100', '100-500', '500-2000', '2000+'), ('0-10', '10-30', '30-60', '60+')
    let_go = {'low': 'alçakta kaldı', 'high': 'fazla yükseldi', 'left': 'sola kaydı', 'right': 'sağa kaydı', 'far': 'geride kaldı', 'close': 'fazla yaklaştı', 'speed': 'hız farkı', 'touch': 'boma dokundu'}
    for title, rows, order in (
            ('Elle uçan, kumandayı aldığında uzaklık (m)', [(v, q.get('hr')) for v, q in mine if q.get('hr') in steps_m], steps_m),
            ('Elle uçup bağlanamayanın en yakın geldiği yer (m)', [(v, q['nr']) for v, q in mine if not num(q.get('cn')) and q['nr'] in steps_m], steps_m),
            ('Bom son kez neden ayrıldı', [(v, let_go[q['lr']]) for v, q in ends if q.get('lr') in let_go], tuple(let_go.values())),
            ('Tankere çarpan', [(v, {'hull': 'gövdeye', 'boom': 'boma'}[q['hit']]) for v, q in ends if q.get('hit') in ('hull', 'boom')], ('gövdeye', 'boma')),
            ('Tankere çarpanın hız farkı (kt)', [(v, q['vr']) for v, q in ends if q.get('hit') and q.get('vr') in KT_STEPS], KT_STEPS)):
        if rows:
            print(f'  {title}: {spread(rows, order)}')
    # (wait: builds before the third package of 24 Dec 2026; the call is kept since then)
    no = {'ac': 'uçak alamıyor', 'ground': 'yerde', 'low': 'çok alçakta', 'mission': 'görevde', 'wait': 'ikmal daha yükleniyordu', 'load': 'yüklenemedi'}
    vain = [(v, no.get(q.get('why'), 'diğer')) for v, q in of('no')]
    if vain:
        print(f"  İsteyip alamayan (uçuşta neden başına bir kez): {spread(vain, (*no.values(), 'diğer'))}")


def report_places(beacons, visitors, top):
    """Where crashes happen (nearest airport and distance bucket), how autopilot use and refuellings end and the dogfight rounds."""
    cr = [q for *_, q in real_events(beacons, visitors, {'crash'}) if q.get('ap')]
    if cr:
        print('\nKaza yerleri (en yakın meydan, km):', top(Counter(f"{q['ap']} {q.get('ad', '?')}" for q in cr), 8))
    ap = [q for *_, q in real_events(beacons, visitors, {'ap'})]
    offs = [q for q in ap if q.get('st') == 'off']
    if ap:
        names = {'pilot': 'pilot kapattı', 'limit': 'sınır aşıldı', 'stick': 'çubukla bozuldu', 'ground': 'yere değdi', 'touchdown': 'kendi indi',
                 'rollout': 'kendi indi ve durdu', 'failure': 'arıza', 'ditch': 'suya iniş', 'assist': 'destek devraldı', 'other': 'diğer'}
        st = Counter(q.get('st') for q in ap)
        print(f"\nOtopilot: {len(offs)} kullanım, medyan {med([num(q['sec']) for q in offs if num(q.get('sec')) is not None] or [0])} sn · reddedilen {st['refused']} · oturmayan yaklaşma {st['unstable']} · dağ yüzünden bırakılan {st['hold']} · daireyle alçalan {st['down']}")
        print('  Neden bitti:', top(Counter(names.get(q.get('why'), q.get('why') or '?') for q in offs), 6))
        quits = [q for q in offs if q.get('why') in ('pilot', 'limit', 'stick', 'other')]
        for key, what in (('dv', 'hız'), ('dh', 'irtifa')):
            seen = [q[key] for q in quits if q.get(key)]
            if seen:
                print(f"  Bırakıldığında {what}: hedefte {pct(seen.count('0'), len(seen))}, üstünde {pct(seen.count('1'), len(seen))}, çok üstünde {pct(seen.count('2'), len(seen))}, altında {pct(seen.count('b'), len(seen))}")
    report_refuel(beacons, visitors, top)
    duel = [q for *_, q in real_events(beacons, visitors, {'duel'})]
    start = Counter(q.get('lv') or '?' for q in duel if q.get('st') == 'start')
    if start:
        names = {'easy': 'Çaylak', 'normal': 'Pilot', 'hard': 'As'}
        by = lambda st, lv: sum(1 for q in duel if q.get('st') == st and (q.get('lv') or '?') == lv)
        print('\nDogfight: ' + ' · '.join(f"{names.get(lv, lv)} {n} tur (kazanan {pct(by('win', lv), n)}, kaybeden {pct(by('lose', lv), n)}, bırakan {pct(by('quit', lv), n)})"
                                         for lv, n in start.most_common()))
        print('  Bölge:', top(Counter(q.get('ar') or '?' for q in duel if q.get('st') == 'start'), 6),
              '· süre medyan', med([num(q['sec']) for q in duel if q.get('st') in ('win', 'lose', 'draw') and num(q.get('sec')) is not None] or [0]), 'sn')


# ── Dashboard snapshot: --json and the hourly stats feed (infra/stats-feed/) ──────────────────────────────────────────
# The snapshot follows the private dashboard's ingest contract v1: {v, generated_at, source, range, stale, cards, tables};
# tables carry id, title, tab (genel | gunluk | haftalik | toplam | saatlik), columns and rows; titles and columns are
# Turkish, numbers stay numbers (hours with 1 decimal, shares in % with 1 decimal), null = not available yet; a table's
# `note` says what its numbers mean. The dashboard (its ingest validator) has no "saatlik" tab yet, so the
# last-48-hours table sits on HOURLY_TAB; a stale snapshot also gets a "Veri durumu" card (the dashboard also shows `stale`).
# Definitions (the same as the text report): visitor = anonymous id (salted hash of IP + browser) with a session;
# player = visitor who started a flight (a `fly` beacon or, without beacons, an aircraft model download); flight = such a
# session; hours = active flight minutes (one heartbeat per active minute) / 60. Sessions go by their start, other events
# by their own time, days are Türkiye days. "sen" / test browsers and bots are left out.
# History: the logs are kept 30 days, so every Türkiye day gets a record ("days" of the state: additive counts + a few
# facts per anonymous id, no IP, no browser string) that the next runs merge with; since-launch numbers are unions and
# sums over the records. A record is rewritten while its day is inside the logs read and marked final 26 h after the day.
FEED_LAUNCH = dt.date(2026, 9, 23)                                           # production went public
FEED_LAUNCH_AT = dt.datetime(2026, 9, 23, 13, tzinfo=dt.timezone.utc)        # its first access log hour
FEED_MARGIN = dt.timedelta(hours=6)       # a day counts only if the logs read start ≥ 6 h before it (earlier sessions)
FEED_FINAL = dt.timedelta(days=2, hours=2)   # a day's record is final 26 h after the day (late sessions, log delivery)
FEED_CATCH_UP = 10                        # the feed rereads at most this many days of logs (after an outage)
DEVICE_TR = {'desktop': 'masaüstü', 'phone': 'telefon', 'tablet': 'tablet'}
ASSIST_TR = {'1': 'destekli', '0': 'desteksiz', '?': 'bilinmiyor (eski sürüm)'}
HOURLY_TAB = 'saatlik'                    # the dashboard's Saatlik tab


def mark_stale(payload, why):
    """Flag a snapshot as possibly out of date: `stale` and a first card the dashboard shows."""
    payload['stale'] = True
    if not any(c['label'] == 'Veri durumu' for c in payload['cards']):
        payload['cards'].insert(0, {'label': 'Veri durumu', 'value': 'eski olabilir', 'note': why})


def day_start(day):
    return dt.datetime.combine(day, dt.time(0), IST)


def covered_days(since, now):
    """The Türkiye days, up to today, whose sessions the logs read from `since` cover completely."""
    today, day, out = now.astimezone(IST).date(), FEED_LAUNCH, []
    while day <= today:
        if since <= max(day_start(day) - FEED_MARGIN, FEED_LAUNCH_AT):
            out.append(day)
        day += dt.timedelta(days=1)
    return out


def feed_since(state, now):
    """Where the feed starts reading logs: before the oldest day without a final record (at most FEED_CATCH_UP days
    back) and at least 48 h back (the "Saatlik" table), less FEED_MARGIN."""
    today, stored = now.astimezone(IST).date(), (state or {}).get('days', {})
    first, day = today, FEED_LAUNCH
    while day <= today:
        if not stored.get(day.isoformat(), {}).get('final'):
            first = day
            break
        day += dt.timedelta(days=1)
    first = max(first, today - dt.timedelta(days=FEED_CATCH_UP))
    return min(day_start(first), now - dt.timedelta(hours=48)) - FEED_MARGIN


def event_keys(q):
    """Keys of one gameplay beacon: the snapshot counts people (distinct anonymous ids) and events per key. The groups
    are those of report_missions, report_challenges, report_lb, report_settings, report_assist_off and report_funnel."""
    t, st, out = q.get('t'), q.get('st'), []
    if t == 'fly':
        out.append('fly')
    elif t == 'mission' and st in ('brief', 'start', 'done', 'fail', 'quit'):
        out.append(f"m:{st}:{q.get('id') or '?'}")
    elif t == 'mmenu' and st == 'open':
        out.append('mm:open')
    elif t == 'ffp' and st == 'open':
        out.append('cp:open')
    elif t == 'ffp' and st == 'track' and q.get('id'):
        out.append(f"cp:track:{q['id']}")
    elif t == 'ffc' and st in ('start', 'done', 'fail', 'cancel', 'drop'):
        out.append(f"c:{st}:{q.get('id') or '?'}")
    elif t == 'lb' and st in ('show', 'submit', 'fail'):
        lst = 'a' if q.get('as') == '1' else 'm'   # Destekli / Elle
        out += [f'l:{st}:{lst}', f"lb:{st}:{lst}:{lb_base(q.get('b'))}"]
    elif t == 'set':
        out += [f's:{g}' for g, (_, pred) in SETTING_GROUPS.items() if pred(q)] + [f"sk:{q.get('k') or '?'}"]
    elif t == 'assist' and st == 'chip':
        out.append('as:chip')
    elif t == 'assist' and st == 'off' and q.get('via') == 'chip':
        out.append('as:off')
    elif t == 'assist' and st == 'keep':
        out.append('as:keep')
    elif t == 'assist' and st == 'on' and q.get('via') == 'chip':
        out.append('as:on')
    elif t == 'assist' and st == 'hint' and q.get('k') in ('start', 'crash'):
        out.append(f"as:hint:{q['k']}")
    elif t == 'dev':                                                         # report_perf: WebGPU readiness per person
        out.append('wg:dev')
        out += [f'wg:{k}' for k in ('wg', 'wa', 'wd') if q.get(k) == '1']
    if st == 'open' and t in ('ffp', 'mmenu'):                               # report_funnel
        out.append('t:open')
    if (t == 'mission' and st == 'start') or (t == 'ffc' and st in ('start', 'done', 'fail') and q.get('id') != 'land'):
        out.append('t:tried')
    if st == 'done' and (t == 'mission' or (t == 'ffc' and q.get('id') != 'land')):
        out.append('t:done')
    return out


def day_records(d, days, skip=frozenset()):
    """{Türkiye day: record} for `days` from the loaded logs `d`. A record: 'c' = additive counts (sessions, flights,
    active and session minutes, per aircraft / map / platform [flights, active min], events per key, assisted-flight
    funnel per state, visit-cohort counts, leaderboard API requests), 'p' = per anonymous id: flights 'f', aircraft
    'ac', maps 'mp', platforms flown 'pf' / visited 'pv', event keys 'k'; 'sids' = the page sessions (random beacon ids)
    that started that day. Sessions in `skip` began on an earlier day (a page kept open across the logs' start)."""
    wanted, recs = set(days), {}

    def rec(day):
        if day not in recs:
            recs[day] = {'c': {'ses': 0, 'fl': 0, 'act': 0, 'min': 0.0, 'ac': {}, 'mp': {}, 'pf': {}, 'ev': Counter(),
                               'as': {}, 'ret': Counter(), 'api': Counter()}, 'p': {}, 'sids': []}
        return recs[day]

    def add(p, key, value):
        values = p.setdefault(key, [])
        if value not in values:
            values.append(value)

    def bump(table, key, active):
        t = table.setdefault(key, [0, 0])
        t[0] += 1
        t[1] += active

    for day in days:
        rec(day)
    for s in d.real:
        day = s['start'].astimezone(IST).date()
        if day not in wanted or s['sid'] in skip:
            continue
        r, v = rec(day), d.visitors[s['vid']]
        if s['sid']:
            r['sids'].append(s['sid'])
        p = r['p'].setdefault(s['vid'], {})
        dev = flight_device(d.beacons[s['sid']], v) if s['sid'] else 'phone' if v['system'] in ('iOS', 'Android') else 'desktop'
        plat = f"{dev}/{v['system']}"
        add(p, 'pv', plat)
        c = r['c']
        c['ses'] += 1
        if s['aircraft']:
            act = s['active'] or 0
            c['fl'] += 1
            c['act'] += act
            c['min'] += s['minutes']
            bump(c['ac'], s['aircraft'], act)
            bump(c['mp'], s['map'], act)
            bump(c['pf'], plat, act)
            p['f'] = p.get('f', 0) + 1
            add(p, 'ac', s['aircraft'])
            add(p, 'mp', s['map'])
            add(p, 'pf', plat)
    for evs in d.beacons.values():
        for at, q, vid in evs:
            if d.visitors[vid]['who']:
                continue
            day = at.astimezone(IST).date()
            keys = event_keys(q) if day in wanted else ()
            if keys:
                r = rec(day)
                p = r['p'].setdefault(vid, {})
                for k in keys:
                    add(p, 'k', k)
                    r['c']['ev'][k] += 1
    firsts = defaultdict(list)
    for f in visit_firsts(d.beacons, d.visitors):
        if f[0] in wanted:
            firsts[f[0]].append(f)
    for day, fs in firsts.items():
        new, back, within = visit_cohorts(fs)
        ret = rec(day)['c']['ret']
        for name, table in (('n', new), ('d1', back[1]), ('d7', back[7]), ('w', within)):
            for cohort, kinds in table.items():
                for kind, n in kinds.items():
                    ret[f'{cohort.isoformat()}|{name}|{kind}'] += n
    for state, flights in assist_flights(d.beacons, d.visitors).items():
        for f in flights:
            day = f['at'].astimezone(IST).date()
            if day in wanted and f['sid'] not in skip:
                a = rec(day)['c']['as'].setdefault(state, Counter())
                for k, n in (('n', 1), ('g', f['ground']), ('gto', f['ground'] and f['to'] > 0), ('to', f['to']), ('ld', f['ld']),
                             ('rw', f['rw']), ('rwf', f['rw'] > 0), ('aa', f['aa']), ('cr', len(f['cr']))):
                    a[k] += int(n)
    # performance fields by the beacon's own day: 'perf' = {class: grids, counters, binned values}, 'wg' = {system · GPU
    # family: WebGPU / capability flag counts of the `dev` pages} (both additive; records before them have neither)
    for at, _, cls, grp, q in perf_events(d.beacons, d.visitors):
        day = at.astimezone(IST).date()
        if day not in wanted:
            continue
        c, t = rec(day)['c'], q.get('t')
        if t == 'dev':
            w = c.setdefault('wg', {}).setdefault(grp, {})
            for k, n in wg_flags(q).items():
                w[k] = w.get(k, 0) + n
            continue
        pf = c.setdefault('perf', {}).setdefault(cls, new_perf())
        if t == 'hb':
            perf_add_hb(pf, q)
        elif t == 'pl':
            perf_add_pl(pf, q)
        else:
            pf['lost'] += 1
    # new-feature counters (feature_flights) by the page session's start day, like the assisted-flight funnel: 'feat'
    # (additive; records before the flight summary fields have none)
    for f in feature_flights(d.beacons, d.visitors):
        day = f['at'].astimezone(IST).date()
        if day in wanted and f['sid'] not in skip:
            feat_add(rec(day)['c'].setdefault('feat', {}), f)
    # Group across the whole read window before selecting days, including the look-back margin.
    # A new leg on a page from an earlier day still counts, unlike the page-level 'feat' fields.
    for f in getattr(d, 'legs', ()):
        day = f['at'].astimezone(IST).date()
        # After a long suspension even the margin can miss the entire earlier part. Don't
        # import its cumulative tail again. An explicit new start on that page is independent.
        if day in wanted and (f['events']['start'] or not f['prior_page']):
            leg_add(rec(day)['c'].setdefault('legs', {}), f)
    for (day, method, uri, status), n in d.api_day.items():
        if day in wanted:
            rec(day)['c']['api'][f'{method} {uri} {status}'] += n
    for r in recs.values():
        r['c']['min'] = round(r['c']['min'], 2)
        r['sids'].sort()
        for p in r['p'].values():
            for values in p.values():
                if isinstance(values, list):
                    values.sort()
    return {day.isoformat(): r for day, r in sorted(recs.items())}


def hourly_rows(d, now, n=48):
    """The last n Türkiye hours, newest first (the columns of --hourly that the dashboard shows)."""
    k = hourly_counts(d.beacons, d.visitors, d.requests)
    end, rows = hour_of(now), []
    for i in range(n):
        h = end - dt.timedelta(hours=i)
        c, vis = k.c.get(h, Counter()), d.hours.get(h)
        nv = len(vis['vis']) if vis else 0
        rows.append([f'{h:%Y-%m-%d %H}:00', nv, len(k.players.get(h, ())), c['fly'], c['hb'], c['takeoff'], c['land'], c['crash'],
                     len(k.mis.get(h, ())), len(k.done.get(h, ())), len(k.ist.get(h, ())),
                     round(100 * len(vis['phone']) / nv, 1) if nv else None])
    return rows


def share(a, b):
    return round(100 * a / b, 1) if b else None


def hours1(minutes):
    return round(minutes / 60, 1)


def build_payload(stored, now, hourly=None, last_at=None, stale=False):
    """The dashboard snapshot from the day records `stored` ({iso day: record}) since launch."""
    today = now.astimezone(IST).date()
    yesterday = today - dt.timedelta(days=1)
    days = sorted(dt.date.fromisoformat(k) for k in stored if FEED_LAUNCH <= dt.date.fromisoformat(k) <= today)
    R = {day: stored[day.isoformat()] for day in days}
    seen, first_fly, fly_days, flights_of = set(), {}, Counter(), Counter()
    keys, ac_p, mp_p, pf_p, pv_p = (defaultdict(set) for _ in range(5))
    C = {'fl': 0, 'act': 0, 'ses': 0, 'min': 0.0}
    C_ac, C_mp, C_pf = (defaultdict(lambda: [0, 0]) for _ in range(3))
    C_ev, C_ret, C_api = Counter(), Counter(), Counter()
    C_as = defaultdict(Counter)
    for day in days:
        r = R[day]
        for vid, p in r['p'].items():
            if p.get('pv'):
                seen.add(vid)
            for x in p.get('pv', ()):
                pv_p[x].add(vid)
            if p.get('f'):
                first_fly.setdefault(vid, day)
                fly_days[vid] += 1
                flights_of[vid] += p['f']
                for key, group in (('ac', ac_p), ('mp', mp_p), ('pf', pf_p)):
                    for x in p.get(key, ()):
                        group[known_ac(x) if key == 'ac' else x].add(vid)   # (records written before the fold)
            for k in p.get('k', ()):
                keys[k].add(vid)
        c = r['c']
        for k in C:
            C[k] += c[k]
        for src, dst in ((ac_folded(c), C_ac), (c['mp'], C_mp), (c['pf'], C_pf)):
            for k, (n, a) in src.items():
                dst[k][0] += n
                dst[k][1] += a
        C_ev.update(c['ev'])
        C_ret.update(c['ret'])
        C_api.update(c['api'])
        for state, a in c['as'].items():
            C_as[state].update(a)
    players = set(first_fly)
    ac_ids = sorted(C_ac, key=lambda a: (-C_ac[a][0], a))
    mp_ids = [m for m in MAPS if m in C_mp] + sorted(m for m in C_mp if m not in MAPS)
    ac_cols = [a for a in AIRCRAFT if a in C_ac] + sorted(a for a in C_ac if a not in AIRCRAFT)

    def day_nums(r):
        pl = [v for v, p in r['p'].items() if p.get('f')]
        return sum(1 for p in r['p'].values() if p.get('pv')), pl, r['c']['fl'], hours1(r['c']['act'])

    def people_of(prefix):
        return set().union(*(v for k, v in keys.items() if k.startswith(prefix))) if keys else set()

    since = "23 Eylül'den beri"
    last = f" · son kayıt {last_at.astimezone(IST):%H:%M}" if last_at else ''
    cards = [
        {'label': 'Toplam ziyaretçi', 'value': len(seen), 'note': f'{since} · tekil anonim ziyaretçi'},
        {'label': 'Toplam oyuncu', 'value': len(players), 'note': f'{since} · uçuş başlatan tekil kişi'},
        {'label': 'Toplam uçuş', 'value': C['fl'], 'note': since},
        {'label': 'Toplam uçuş saati', 'value': hours1(C['act']), 'note': f'{since} · aktif uçuş dakikaları'},
        {'label': '2+ uçuş yapan oyuncu', 'value': sum(1 for n in flights_of.values() if n >= 2),
         'note': f"oyuncuların %{share(sum(1 for n in flights_of.values() if n >= 2), len(players)) or 0:.0f}'i"},
        {'label': '2+ gün uçan oyuncu', 'value': sum(1 for n in fly_days.values() if n >= 2),
         'note': f"oyuncuların %{share(sum(1 for n in fly_days.values() if n >= 2), len(players)) or 0:.0f}'i · farklı günlerde"},
    ]
    for label, day in (('Bugün', today), ('Dün', yesterday)):
        r = R.get(day)
        vis, pl, fl, hr = day_nums(r) if r else (0, [], 0, 0.0)
        note = f'{day:%d.%m}' + (last if day == today else '')
        cards += [{'label': f'{label} ziyaretçi', 'value': vis, 'note': note}, {'label': f'{label} oyuncu', 'value': len(pl), 'note': note},
                  {'label': f'{label} uçuş', 'value': fl, 'note': note}, {'label': f'{label} uçuş saati', 'value': hr, 'note': note}]
    ist_fl = C_mp['ist'][0] if 'ist' in C_mp else 0
    cards.append({'label': 'İstanbul payı (%)', 'value': share(ist_fl, C['fl']),
                  'note': f"uçuşların yüzdesi · İstanbul'da uçan {len(mp_p.get('ist', ()))} oyuncu (%{share(len(mp_p.get('ist', ())), len(players)) or 0:.0f})"})

    # Günlük: the owner's table (day, visitors, players, flights, hours, per aircraft, per map; totals at the bottom)
    daily_cols = (['Gün', 'Ziyaretçi', 'Oyuncu', 'Uçuş', 'Saat', 'Yeni oyuncu', 'Dönen oyuncu']
                  + [ac_name(a) for a in ac_cols] + [MAPS.get(m, m) for m in mp_ids])
    daily, returning = [], 0
    for day in reversed(days):
        r = R[day]
        vis, pl, fl, hr = day_nums(r)
        new = sum(1 for v in pl if first_fly[v] == day)
        returning += len(pl) - new
        daily.append([day.isoformat(), vis, len(pl), fl, hr, new, len(pl) - new]
                     + [ac_folded(r['c']).get(a, [0, 0])[0] for a in ac_cols] + [r['c']['mp'].get(m, [0, 0])[0] for m in mp_ids])
    total = (['Toplam', len(seen), len(players), C['fl'], hours1(C['act']), len(players), returning]
             + [C_ac[a][0] for a in ac_cols] + [C_mp[m][0] for m in mp_ids])
    week_rows = daily[:7]
    wk = [day for day in days if day > today - dt.timedelta(days=7)]
    wk_seen = set().union(*({v for v, p in R[day]['p'].items() if p.get('pv')} for day in wk)) if wk else set()
    wk_pl = set().union(*({v for v, p in R[day]['p'].items() if p.get('f')} for day in wk)) if wk else set()
    wk_total = (['7 gün', len(wk_seen), len(wk_pl), sum(R[x]['c']['fl'] for x in wk), hours1(sum(R[x]['c']['act'] for x in wk)),
                 sum(r[5] for r in week_rows), sum(r[6] for r in week_rows)]
                + [sum(r[7 + i] for r in week_rows) for i in range(len(ac_cols) + len(mp_ids))])
    tables = [
        {'id': 'son7', 'title': 'Son 7 gün', 'tab': 'genel', 'columns': daily_cols, 'rows': week_rows + [wk_total],
         'note': 'Türkiye günleri. Oyuncu = uçuş başlatan tekil kişi, saat = aktif uçuş saati, uçak ve harita sütunları uçuş '
                 'sayısı. "7 gün" satırında ziyaretçi ve oyuncu tekil.'},
        {'id': 'daily', 'title': 'Günlük', 'tab': 'gunluk', 'columns': daily_cols, 'rows': daily + [total],
         'note': "23 Eylül'den beri, Türkiye günleri. Oyuncu = uçuş başlatan tekil kişi, saat = aktif uçuş saati, uçak ve "
                 'harita sütunları uçuş sayısı; yeni oyuncu o gün ilk kez uçan. Toplam satırında ziyaretçi ve oyuncu tekil, '
                 'dönen oyuncu günlerin toplamı.'},
    ]

    # Haftalık: ISO weeks (Monday-Sunday, Türkiye days)
    weeks = defaultdict(list)
    for day in days:
        y, w, _ = day.isocalendar()
        weeks[(y, w)].append(day)
    weekly = []
    for (y, w), ds in sorted(weeks.items(), reverse=True):
        vis = {v for x in ds for v, p in R[x]['p'].items() if p.get('pv')}
        pl = {v for x in ds for v, p in R[x]['p'].items() if p.get('f')}
        new = sum(1 for v in pl if first_fly[v] in ds)
        weekly.append([f'{y}-W{w:02d}', dt.date.fromisocalendar(y, w, 1).isoformat(), len(ds), len(vis), len(pl),
                       sum(R[x]['c']['fl'] for x in ds), hours1(sum(R[x]['c']['act'] for x in ds)), new, len(pl) - new,
                       sum(R[x]['c']['mp'].get('ist', [0, 0])[0] for x in ds)])
    tables.append({'id': 'weekly', 'title': 'Haftalık', 'tab': 'haftalik',
                   'note': 'ISO hafta (Pazartesi-Pazar, Türkiye günleri); ziyaretçi ve oyuncu hafta içinde tekil; "Gün" = '
                           'verisi olan gün sayısı (ilk ve bu hafta eksik).', 'columns': ['Hafta', 'Pazartesi', 'Gün', 'Ziyaretçi', 'Oyuncu', 'Uçuş', 'Saat',
                                                  'Yeni oyuncu', 'Dönen oyuncu', 'İstanbul uçuşu'], 'rows': weekly})

    # Toplam (since launch)
    tables.append({'id': 'aircraft', 'title': 'Uçaklar', 'tab': 'toplam', 'note': "23 Eylül'den beri; oyuncu = o uçakla uçan tekil kişi.",
                   'columns': ['Uçak', 'Uçuş', 'Saat', 'Oyuncu', 'Uçuş payı (%)'],
                   'rows': [[ac_name(a), C_ac[a][0], hours1(C_ac[a][1]), len(ac_p[a]), share(C_ac[a][0], C['fl'])] for a in ac_ids]})
    tables.append({'id': 'maps', 'title': 'Haritalar', 'tab': 'toplam', 'note': "23 Eylül'den beri; oyuncu = o haritada uçan tekil kişi.",
                   'columns': ['Harita', 'Uçuş', 'Saat', 'Oyuncu', 'Uçuş payı (%)'],
                   'rows': [[MAPS.get(m, m), C_mp[m][0], hours1(C_mp[m][1]), len(mp_p[m]), share(C_mp[m][0], C['fl'])] for m in mp_ids]})
    plats = sorted(pv_p, key=lambda k: (-len(pv_p[k]), k))
    tables.append({'id': 'platforms', 'title': 'Platformlar', 'tab': 'toplam',
                   'note': "23 Eylül'den beri; cihaz sınıfı oyunun kendi ölçümünden (yoksa tarayıcıdan), sistem tarayıcıdan.",
                   'columns': ['Cihaz', 'Sistem', 'Ziyaretçi', 'Oyuncu', 'Uçuş', 'Saat'],
                   'rows': [[DEVICE_TR.get(k.split('/')[0], k.split('/')[0]), k.split('/', 1)[1], len(pv_p[k]), len(pf_p.get(k, ())),
                             C_pf[k][0] if k in C_pf else 0, hours1(C_pf[k][1]) if k in C_pf else 0.0] for k in plats]})

    def ids(prefix):
        return {k.split(':', 2)[2] for k in keys if k.startswith(prefix)}

    def n_people(key):
        return len(keys.get(key, ()))
    m_ids = sorted(ids('m:'), key=lambda i: (-n_people(f'm:start:{i}'), i))
    completed = {i: keys.get(f'm:start:{i}', set()) & keys.get(f'm:done:{i}', set()) for i in m_ids}
    total_done = set().union(*completed.values())
    rows = [[i, n_people(f'm:brief:{i}'), n_people(f'm:start:{i}'), n_people(f'm:done:{i}'), n_people(f'm:fail:{i}'),
             n_people(f'm:quit:{i}'), C_ev[f'm:start:{i}'], C_ev[f'm:done:{i}'], share(len(completed[i]), n_people(f'm:start:{i}'))]
            for i in m_ids]
    rows.append(['Tümü (kişi)', len(people_of('m:brief:')), len(people_of('m:start:')), len(people_of('m:done:')),
                 len(people_of('m:fail:')), len(people_of('m:quit:')), sum(C_ev[f'm:start:{i}'] for i in m_ids),
                 sum(C_ev[f'm:done:{i}'] for i in m_ids), share(len(total_done), len(people_of('m:start:')))])
    tables.append({'id': 'missions', 'title': 'Görevler (görev modu)', 'tab': 'toplam',
                   'note': 'Başlatma ve Bitirme olay sayılarını gösterir. Oran, aynı göreve başlayıp bitiren tekil oyuncuların başlayanlar içindeki payıdır.',
                   'columns': ['Görev', 'Brifing (kişi)', 'Başlayan (kişi)', 'Bitiren (kişi)', 'Başarısız (kişi)', 'Bırakan (kişi)',
                               'Başlatma', 'Bitirme', 'Bitirme oranı (%)'], 'rows': rows})
    c_ids = sorted(ids('c:') | ids('cp:track:'), key=lambda i: (-(n_people(f'c:start:{i}') + n_people(f'c:done:{i}')), i))
    tables.append({'id': 'challenges', 'title': 'Serbest uçuş görevleri', 'tab': 'toplam',
                   'note': 'Kişi sayıları (tekil); Bitirme = olay sayısı. Golden Gate altı ve En iyi iniş anında biter (başlangıç yok).',
                   'columns': ['Görev', 'Takip eden', 'Başlayan', 'Bitiren', 'Başarısız', 'Vazgeçen', 'Yarım kalan', 'Bitirme'],
                   'rows': [[FFC_NAMES.get(i, i), n_people(f'cp:track:{i}'), None if i in ('bridge', 'land') else n_people(f'c:start:{i}'),
                             n_people(f'c:done:{i}'), n_people(f'c:fail:{i}'), n_people(f'c:cancel:{i}'), n_people(f'c:drop:{i}'),
                             C_ev[f'c:done:{i}']] for i in c_ids]})
    boards = Counter()
    for k, n in C_ev.items():
        if k.startswith(('lb:show:', 'lb:submit:')):
            boards[k.split(':', 3)[3]] += n
    lb_rows = [['Tümü', C_ev['l:show:m'] + C_ev['l:show:a'], len(people_of('l:show:')), C_ev['l:submit:m'], C_ev['l:submit:a'],
                len(people_of('l:submit:')), C_ev['l:fail:m'] + C_ev['l:fail:a']]]
    for b, _ in sorted(boards.items(), key=lambda kv: (-kv[1], kv[0]))[:20]:
        lb_rows.append([b, C_ev[f'lb:show:m:{b}'] + C_ev[f'lb:show:a:{b}'], len(keys.get(f'lb:show:m:{b}', set()) | keys.get(f'lb:show:a:{b}', set())),
                        C_ev[f'lb:submit:m:{b}'], C_ev[f'lb:submit:a:{b}'],
                        len(keys.get(f'lb:submit:m:{b}', set()) | keys.get(f'lb:submit:a:{b}', set())), C_ev[f'lb:fail:m:{b}'] + C_ev[f'lb:fail:a:{b}']])
    tables.append({'id': 'leaderboard', 'title': 'Sıralama tablosu', 'tab': 'toplam',
                   'note': 'Oyun içi olaylar: ilk satır hepsi, sonra en çok kullanılan 20 tablo; destekli listeler kendi tablosunun satırında.',
                   'columns': ['Tablo', 'Görüntüleme', 'Gören (kişi)', 'Gönderim (elle)', 'Gönderim (destekli)', 'Gönderen (kişi)', 'Gönderilemeyen'],
                   'rows': lb_rows})
    post = {s: n for k, n in C_api.items() for m, p, s in [k.split(' ')] if m == 'POST' and p == '/api/score'}
    tables.append({'id': 'score_api', 'title': 'Skor sunucusu', 'tab': 'toplam', 'note': 'İstek sayısı (/api/score, /api/top); sen / test hariç.',
                   'columns': ['İstek', 'Sayı'],
                   'rows': [['Kabul edilen skor', post.get('200', 0)], ['Geçersiz (400)', post.get('400', 0)], ['Sınıra takılan (429)', post.get('429', 0)],
                            ['Diğer', sum(n for s, n in post.items() if s not in ('200', '400', '429'))],
                            ['Tablo görüntüleme (GET)', sum(n for k, n in C_api.items() if k.startswith('GET /api/top '))]]})
    as_rows = []
    for state in ('1', '0', '?'):
        a = C_as.get(state)
        if a:
            as_rows.append([ASSIST_TR[state], a['n'], a['g'], share(a['gto'], a['g']), a['to'], a['ld'], a['rw'],
                            round(a['rw'] / max(a['to'], 1), 2), share(a['rwf'], a['n']), a['cr'], round(a['cr'] / a['n'], 2), a['aa']])
    tables.append({'id': 'assist', 'title': 'Destekli uçuş: kalkış ve iniş', 'tab': 'toplam',
                   'note': 'Uçuşun destekli uçuş durumuna (as) göre; uçuş = fly sinyali olan sayfa oturumu; bilinmiyor = alan eklenmeden önceki sürümler.',
                   'columns': ['Destekli uçuş', 'Uçuş', 'Yerden başlayan', 'Kalkış yapan (%)', 'Kalkış', 'İniş', 'Pist inişi',
                               'Pist inişi / kalkış', 'Pist inişi yapan uçuş (%)', 'Kaza', 'Kaza / uçuş', 'İnişe geç ile iniş'], 'rows': as_rows})
    flew = keys.get('fly', set())
    off = keys.get('as:off', set())
    on = keys.get('as:on', set())
    tables.append({'id': 'assist_off', 'title': 'Destekli uçuşu açma / kapatma', 'tab': 'toplam', 'note': 'Kişi; oran uçan oyunculara göre. Çip: uçuş ekranındaki "DESTEKLİ UÇUŞ" düğmesi.',
                   'columns': ['Adım', 'Kişi', 'Uçanların %'],
                   'rows': [[label, len(g), share(len(g), len(flew))] for label, g in (
                       ('Çipe dokunan (açıkken)', keys.get('as:chip', set())), ('Çipten kapatan', off), ('Vazgeçen', keys.get('as:keep', set()) - off),
                       ('Çipten açan', on), ("Ayarlar'dan kapatan", keys.get('s:assist', set()) - off), ("Ayarlar'dan açan", keys.get('s:assiston', set()) - on),
                       ('Başlangıç ipucunu gören', keys.get('as:hint:start', set())), ('Kaza sonrası öneriyi gören', keys.get('as:hint:crash', set())))]})
    set_rows = [[label, n_people(f's:{g}'), share(n_people(f's:{g}'), len(flew))] for g, (label, _) in SETTING_GROUPS.items()]
    set_rows += [[f'Değiştirilen: {k[3:]}', len(v), share(len(v), len(flew))]
                 for k, v in sorted(((k, v) for k, v in keys.items() if k.startswith('sk:')), key=lambda kv: (-len(kv[1]), kv[0]))]
    tables.append({'id': 'settings', 'title': 'Ayarlar', 'tab': 'toplam', 'note': 'Ayarı değiştiren kişi; oran uçan oyunculara göre.',
                   'columns': ['Ayar', 'Kişi', 'Uçanların %'], 'rows': set_rows})
    tables.append({'id': 'funnel', 'title': 'Görev hunisi', 'tab': 'toplam',
                   'note': 'Uçan oyuncular içinde kişi; görev modu ve serbest uçuş görevleri, iniş puanı hariç.',
                   'columns': ['Adım', 'Kişi', 'Uçanların %'],
                   'rows': [[label, len(g & flew), share(len(g & flew), len(flew))] for label, g in (
                       ('Uçan', flew), ('Görev paneli / menü sekmesini açan', keys.get('t:open', set())),
                       ('En az bir görev deneyen', keys.get('t:tried', set())), ('En az birini bitiren', keys.get('t:done', set())))]})
    cohorts = defaultdict(Counter)
    for k, n in C_ret.items():
        cohort, name, kind = k.split('|')
        cohorts[dt.date.fromisoformat(cohort)][(name, kind)] += n
    ret_rows, sums = [], Counter()
    for c in sorted((c for c in cohorts if any(name == 'n' for name, _ in cohorts[c])), reverse=True):
        x = cohorts[c]
        new = {k: x[('n', k)] for k in VISIT_KINDS}
        n = sum(new.values())
        tot = {name: sum(x[(name, k)] for k in VISIT_KINDS) for name in ('d1', 'd7', 'w')}
        d1_ok, d7_ok = c + dt.timedelta(days=1) <= yesterday, c + dt.timedelta(days=7) <= yesterday
        ret_rows.append([c.isoformat(), n] + [new[k] for k in VISIT_KINDS]
                        + [share(tot['d1'], n) if d1_ok else None, share(tot['d7'], n) if d7_ok else None, share(tot['w'], n) if d7_ok else None])
        if d1_ok:
            sums['n1'] += n
            sums['d1'] += tot['d1']
        if d7_ok:
            sums['n7'] += n
            sums['d7'] += tot['d7']
            sums['w'] += tot['w']
    if ret_rows:
        ret_rows.append(['Tümü', sum(r[1] for r in ret_rows)] + [sum(r[2 + i] for r in ret_rows) for i in range(len(VISIT_KINDS))]
                        + [share(sums['d1'], sums['n1']), share(sums['d7'], sums['n7']), share(sums['w'], sums['n7'])])
    tables.append({'id': 'retention', 'title': 'Geri dönüş (D1 / D7)', 'tab': 'toplam',
                   'note': 'Kimliksiz sayaç: kohort = tarayıcının ilk ziyaret günü; D1 / D7 = 1. / 7. gün yeniden gelenlerin yüzdesi, '
                           'o gün bitince dolar (27 Eylül sonrası sürümler).', 'columns': ['Kohort', 'Yeni', 'Masaüstü', 'Telefon', 'Tablet', 'D1 (%)', 'D7 (%)', '7 gün içinde (%)'],
                   'rows': ret_rows})
    tables += perf_dashboard(R, days, keys)
    F = {}
    for day in days:
        feat_merge(F, R[day]['c'].get('feat', {}))
    tables += feat_tables(F)
    before_hourly = len(tables)
    if hourly is not None:
        tables.append({'id': 'hourly', 'title': 'Son 48 saat', 'tab': HOURLY_TAB,
                       'note': 'Türkiye saati, en yeni üstte (bu saat sürüyor); oyuncu = uçuş sinyali ya da uçak modeli indiren; kayıtlar ~1 saat gecikebilir.',
                       'columns': ['Saat', 'Ziyaretçi', 'Oyuncu', 'Uçuş', 'Aktif dk', 'Kalkış', 'İniş', 'Kaza', 'Görev başlatan',
                                   'Görev bitiren', 'İstanbul oyuncusu', 'Telefon (%)'], 'rows': hourly})
    payload = {'v': 1, 'generated_at': now.astimezone(IST).isoformat(timespec='seconds'), 'source': 'gokyuzu',
               'range': {'from': (days[0] if days else today).isoformat(), 'to': today.isoformat()}, 'stale': False,
               'cards': cards, 'tables': tables}
    if stale:
        mark_stale(payload, f"En yeni kayıt {last_at.astimezone(IST):%d.%m %H:%M}: erişim kayıtları gelmiyor olabilir."
                   if last_at else 'Okunan erişim kaydı yok.')
    # Keep the legacy tables intact, including the final hourly table. If the existing
    # snapshot is nearly full, admit the summary first, then as many breakdowns as fit.
    extra = leg_tables((day.isoformat(), R[day]['c'].get('legs')) for day in reversed(days))
    if extra:
        size = len(dump_payload(payload).encode())
        for table in extra:
            size += 1 + len(dump_payload(table).encode())  # comma and compact JSON
            if len(tables) >= FEED_TABLE_LIMIT or size >= FEED_BYTE_LIMIT:
                break
            tables.insert(before_hourly, table)
            before_hourly += 1
    return payload


def perf_dashboard(R, days, keys):
    """The performance tables of the snapshot (Toplam: perf_device, perf_frames, perf_load, perf_stutter,
    perf_memory, webgpu; Günlük: perf_daily) from the day records' 'perf' / 'wg' (CONTRACTS-SF.md §11 "Performance fields").
    Percentiles need PERF_MIN active minutes (load stages: WG_MIN flights), else null; WebGPU groups with fewer than WG_MIN pages are folded into "diğer"."""
    P, WG, total, wg_all, daily = defaultdict(new_perf), defaultdict(Counter), new_perf(), Counter(), []
    for day in days:
        c = R[day]['c']
        dp, dw = new_perf(), Counter()
        for cls, p in c.get('perf', {}).items():
            perf_merge(P[cls], p)
            perf_merge(dp, p)
        for grp, w in c.get('wg', {}).items():
            WG[grp].update(w)
            dw.update(w)
        perf_merge(total, dp)
        wg_all.update(dw)
        if dp['min'] or dw['n']:
            daily.append((day, perf_row(dp), dw))
    if not total['min'] and not total['fl'] and not wg_all['n']:
        return []
    order = sorted(P, key=lambda k: (-P[k]['min'], k))
    groups = [(perf_class_tr(k), P[k]) for k in order] + [('Tümü', total)]

    def ok(r, x, d=1):
        return rnd(x, d) if r['min'] >= PERF_MIN else None
    dev_rows = []
    for label, p in groups:
        r = perf_row(p)
        dev_rows.append([label, r['min'], ok(r, r['f50']), ok(r, r['f95']), ok(r, r['f99']), ok(r, r['late']), ok(r, r['j50m'], 2),
                         ok(r, r['j100m'], 2), ok(r, r['gb']), ok(r, r['s95']), ok(r, r['r95']), ok(r, r['g50']), ok(r, r['g95']),
                         ok(r, r['dcl'], 0), ok(r, r['tri'], 0), ok(r, r['gm50'], 0), ok(r, r['gm95'], 0), ok(r, r['hp50'], 0), ok(r, r['press']),
                         round(100 * p['lost'] / p['fl'], 1) if p['fl'] >= WG_MIN else None])
    bins = (('≤ 12 ms (%)', (0, 1)), ('12–17 ms (%)', (2,)), ('17–34 ms (%)', (3, 4, 5, 6)), ('34–50 ms (%)', (7, 8)),
            ('50–100 ms (%)', (9, 10)), ('100–250 ms (%)', (11, 12)), ('> 250 ms (%)', (13, 14)))
    frame_rows = []
    for label, p in groups:
        fh = p['g']['fh'] + [0] * (len(FRAME_EDGES) + 1 - len(p['g']['fh']))
        n, fr = sum(fh), p['g']['fr']
        if not n:
            continue
        frame_rows.append([label, n] + [share(sum(fh[i] for i in idx), n) for _, idx in bins] + [share(fr[0], sum(fr)) if fr and sum(fr) else None])
    load_rows = []
    for label, p in groups:
        r = perf_row(p)
        if not r['fl'] and not sum(p['jc']):
            continue
        okf = lambda x, d=1: rnd(x, d) if r['fl'] >= WG_MIN else None
        load_rows.append([label, r['fl'], okf(r['lw']), okf(r['la']), okf(r['lp']), okf(r['lt']), okf(r['lt90']), okf(r['h30'], 0), okf(r['pg'], 0)]
                         + [rnd(x) if sum(p['jc']) >= WG_MIN else None for x in r['jc']])
    stutter_rows = []
    for label, p in groups:
        r = perf_row(p)
        if p['sc']:
            stutter_rows.append([label, r['min'], ok(r, r['fzh'], 2), ok(r, r['lk'])] + [ok(r, x) for x in r['scl']] + [ok(r, r['il10'])] + [ok(r, x) for x in r['dof']])
    memory_rows = []   # (a table of its own: perf_device is wide enough, and nothing is shown before the first build that sends it)
    for label, p in groups:
        r = perf_row(p)
        if r['gsn'] >= PERF_MIN:
            memory_rows.append([label, r['gsn']] + [rnd(x, 0) for pair in zip(r['gs'], r['gs95']) for x in pair])
    flags = [k for k, _ in WG_FLAGS]
    wg_rows = []
    np_ = len(keys.get('wg:dev', ()))
    if np_:
        wg_rows.append(['Tümü (kişi)', np_, share(len(keys.get('wg:wg', ())), np_), share(len(keys.get('wg:wa', ())), np_),
                        share(len(keys.get('wg:wd', ())), np_)] + [None] * (len(flags) - 3))
    if wg_all['n']:
        wg_rows.append(['Tümü (sayfa)', wg_all['n']] + [share(wg_all[k], wg_all['n']) for k in flags])
    other = Counter()
    for grp, c in sorted(WG.items(), key=lambda kv: (-kv[1]['n'], kv[0])):
        if c['n'] < WG_MIN:
            other.update(c)
            continue
        wg_rows.append([grp, c['n']] + [share(c[k], c['n']) for k in flags])
    if other['n']:
        wg_rows.append([f'diğer (< {WG_MIN} sayfalık gruplar)', other['n']] + [share(other[k], other['n']) for k in flags])
    day_rows = [[day.isoformat(), r['min'], ok(r, r['f50']), ok(r, r['f95']), ok(r, r['f99']), ok(r, r['j50m'], 2), ok(r, r['gb']),
                 ok(r, r['r95']), ok(r, r['g95']), share(dw['wa'], dw['n']) if dw['n'] else None] for day, r, dw in reversed(daily)]
    since = 'Performans alanları olan sürümlerden beri'
    return [
        {'id': 'perf_device', 'title': 'Performans: cihaz sınıfı', 'tab': 'toplam',
         'note': f'{since}; aktif uçuş dakikalarının bütün kareleri (yüzdelikler sabit ızgaradan). Geç kare = hedef kare süresinin 1,35 '
                 "katından uzun; GPU'ya bağlı = kare döngüsünün işi kısayken geç kalan kare (GPU / bileşimci, ya da döngü dışı ana iş parçacığı işi); GPU ms yalnız zaman sorgusu olan tarayıcılarda "
                 f'(çoğunlukla masaüstü Chromium). {PERF_MIN} dakikadan az veride boş.',
         'columns': ['Cihaz sınıfı', 'Aktif dk', 'Kare p50 (ms)', 'Kare p95 (ms)', 'Kare p99 (ms)', 'Geç kare (%)', '50 ms+ kare / dk',
                     '100 ms+ kare / dk', "GPU'ya bağlı kare (%)", 'Simülasyon p95 (ms)', 'Render p95 (ms)', 'GPU p50 (ms)', 'GPU p95 (ms)',
                     'Çizim çağrısı (medyan)', 'Üçgen, bin (medyan)', 'GPU bellek p50 (MB)', 'GPU bellek p95 (MB)', 'JS heap p50 (MB)',
                     'Basınç serious+ (%)', 'Bağlam kaybı / 100 uçuş'], 'rows': dev_rows},
        {'id': 'perf_frames', 'title': 'Kare süresi dağılımı', 'tab': 'toplam',
         'note': f'{since}; uçuş modundaki karelerin kare aralığına göre payı. Hedefte = hedef kare süresinin en çok 1,35 katı '
                 '(30 fps sınırlı telefonda 33 ms hedeftir).',
         'columns': ['Cihaz sınıfı', 'Kare'] + [label for label, _ in bins] + ['Hedefte (%)'], 'rows': frame_rows},
        {'id': 'perf_load', 'title': 'Yükleme aşamaları', 'tab': 'toplam',
         'note': f'{since}; uçuş başına (uçuşun 35. saniyesinde gelen sinyal), saniye medyanı. Dünya = yükleme başından dünya hazır, '
                 'uçak = dünyadan uçak hazır, ön ısıtma = gölgelendirici derleme + ilk yüklemeler, ilk kare = yükleme başından ilk uçuş karesi. '
                 'Uzun kare nedeni: 50 ms+ karenin önceki karesinde yeni program derlendi / 1 MB+ GPU yüklemesi / bilinmiyor (eski sürümlerde: ikisi de değil) / '
                 'simülasyon / çizim komutları / döngü dışı uzun iş / GPU ya da birleştirici / Safari ve Firefox’ta son ikisi birlikte.',
         'columns': ['Cihaz sınıfı', 'Uçuş', 'Dünya p50 (sn)', 'Uçak p50 (sn)', 'Ön ısıtma p50 (sn)', 'İlk kare p50 (sn)', 'İlk kare p90 (sn)',
                     'İlk 30 sn 50 ms+ kare (medyan)', 'İlk 30 sn yeni program (medyan)', *(f'Uzun kare: {n} (%)' for n in CAUSE_TR)],
         'rows': load_rows},
        {'id': 'perf_stutter', 'title': 'Takılma ayrıntısı', 'tab': 'toplam',
         'note': 'Bu alanları taşıyan sürümlerden beri. Donma = 1 sn ve üstü duran kare; 30 fps kilidi = 60 tutmadığı için 30’da geçen uçuş süresi; geç kare = '
                 'hedefin 1,35 katından uzun kare, sahneye göre (alçak = yerden 600 m altı); geç tuş = basıştan görüntüye 100 ms’yi aşan basış '
                 f'(tarayıcı ölçebiliyorsa). {PERF_MIN} dakikadan az veride boş.',
         'columns': ['Cihaz sınıfı', 'Aktif dk', 'Donma / saat', '30 fps kilidi (%)', *(f'Geç kare: {n} (%)' for n in SCENE_TR), 'Geç tuş / 10 dk',
                     'Ölçekleme bırakıldı (% dk)', 'Hafif sahne (% dk)'], 'rows': stutter_rows},
        *([{'id': 'perf_memory', 'title': 'GPU belleği nelerden oluşuyor', 'tab': 'toplam',
            'note': 'Bu alanı taşıyan sürümlerden beri; dakikada bir ölçüm, oyunun kendi hesabı. Her sayı o parçanın kendi yüzdeliği (toplamları GPU belleğinin '
                    f'yüzdeliği değildir). Hedef = gölge haritaları, ara geçişler ve ekranın kendisi. {PERF_MIN} dakikadan az verisi olan sınıf yazılmaz.',
            'columns': ['Cihaz sınıfı', 'Aktif dk', *(f'{n[0].upper()}{n[1:]} {pp} (MB)' for _, n in MEMORY_PARTS for pp in ('p50', 'p95'))],
            'rows': memory_rows}] if memory_rows else []),
        {'id': 'webgpu', 'title': 'WebGPU hazırlığı', 'tab': 'toplam',
         'note': f'{since}; sayfa başına bir ölçüm (yükleme bittikten sonra). Adaptör = requestAdapter() bir adaptör verdi; cihaz = '
                 'requestDevice() açıldı (yalnız masaüstü; hemen kapatılır); yedek = yazılım adaptörü. İlk satır kişi sayısı. '
                 f'{WG_MIN} sayfadan küçük gruplar "diğer" satırında. Kırpma denetimini 23 Aralık 2026’dan önceki sürümler göndermez (0 sayılır).',
         'columns': ['Sistem · GPU ailesi', 'Sayfa', 'navigator.gpu (%)', 'Adaptör (%)', 'Cihaz açıldı (%)', 'Yedek adaptör (%)',
                     'timestamp-query (%)', 'BC (%)', 'ETC2 (%)', 'ASTC (%)', 'shader-f16 (%)', 'WebGL zaman sorgusu (%)', 'Kırpma denetimi (%)'], 'rows': wg_rows},
        {'id': 'perf_daily', 'title': 'Performans (günlük)', 'tab': 'gunluk',
         'note': f'Türkiye günleri; bütün cihazlar birlikte, aktif uçuş dakikalarının kareleri. {PERF_MIN} dakikadan az veride boş.',
         'columns': ['Gün', 'Aktif dk', 'Kare p50 (ms)', 'Kare p95 (ms)', 'Kare p99 (ms)', '50 ms+ kare / dk', "GPU'ya bağlı kare (%)",
                     'Render p95 (ms)', 'GPU p95 (ms)', 'WebGPU adaptör (%)'], 'rows': day_rows},
    ]


def feed_snapshot(d, now, state=None):
    """(payload, state): the records of the days the logs of `d` cover replace those in `state` (older days keep theirs);
    the snapshot is built from all records. stale = the newest log line is more than 3 hours old."""
    state = state if state is not None else {'v': 1, 'days': {}}
    stored = state.setdefault('days', {})
    days = covered_days(d.since, now)
    skip = set()   # page sessions that began on one of the 3 stored days before the logs read (their start day counts)
    for i in range(1, 4):
        skip.update(stored.get((days[0] - dt.timedelta(days=i)).isoformat(), {}).get('sids', ()) if days else ())
    # Access logs for the same hour are append-only. A fresh single line must
    # not authorize replacing earlier days with a partial download. Compare
    # the entire window before mutating any day, including midnight crossings.
    records = day_records(d, days, skip)
    def totals(c):
        legs = c.get('legs', {}).get('total', {})
        return Counter(fl=c.get('fl', 0), act=c.get('act', 0), **{
            k: legs.get(k, 0) for k in ('flights', 'real', 'sim')})

    before, after = Counter(), Counter()
    missing = False
    for day, r in records.items():
        previous = stored.get(day)
        if previous and previous.get('final'):
            continue
        first = int(day_start(dt.date.fromisoformat(day)).timestamp()) // 3600
        if hasattr(d, 'coverage'):
            r['coverage'] = [d.coverage.get(first + i, 0) for i in range(24)]
        if not previous:
            continue
        missing |= any(a < b for a, b in zip(r.get('coverage', ()), previous.get('coverage', ())))
        # The start can arrive after the end and move the entire flight to
        # yesterday. Guard the same mutable window as a whole, not each date.
        before.update(totals(previous['c']))
        after.update(totals(r['c']))
    if missing or any(after[k] < v for k, v in before.items()):
        payload = build_payload(stored, now, last_at=d.last_at)
        mark_stale(payload, 'Eksik günlükler nedeniyle son doğrulanmış uçuş toplamları korundu.')
        return payload, state
    for day, r in records.items():
        if stored.get(day, {}).get('final'):
            continue
        r['final'] = now >= day_start(dt.date.fromisoformat(day)) + FEED_FINAL
        r['at'] = now.isoformat(timespec='seconds')
        stored[day] = r
    old = (now.astimezone(IST).date() - dt.timedelta(days=14)).isoformat()
    for day, r in stored.items():   # session ids are only needed near the logs' start
        if day < old:
            r.pop('sids', None)
    stale = d.last_at is None or now - d.last_at > dt.timedelta(hours=3)
    return build_payload(state['days'], now, hourly_rows(d, now), d.last_at, stale), state


def load_state(path):
    p = Path(path)
    return json.loads(gzip.decompress(p.read_bytes())) if p.exists() else None


def dump_state(state):
    return gzip.compress(json.dumps(state, separators=(',', ':'), sort_keys=True).encode(), mtime=0)


def save_state(path, state):
    Path(path).write_bytes(dump_state(state))


def dump_payload(payload):
    return json.dumps(payload, ensure_ascii=False, separators=(',', ':'))


def write_json(payload, path):
    text = dump_payload(payload)
    if path == '-':
        sys.stdout.write(text + '\n')
    else:
        Path(path).write_text(text + '\n', encoding='utf-8')
    card = {c['label']: c['value'] for c in payload['cards']}
    print(f"snapshot {payload['range']['from']} → {payload['range']['to']}: {card.get('Toplam ziyaretçi')} ziyaretçi · "
          f"{card.get('Toplam oyuncu')} oyuncu · {card.get('Toplam uçuş')} uçuş · {card.get('Toplam uçuş saati')} saat · "
          f"{len(payload['tables'])} tablo · {len(text.encode()) / 1024:.0f} KB", file=sys.stderr)


def write_legs_jsonl(legs, path):
    """Local opt-in only. Never pass through page keys, leg numbers, timestamps or the original query."""
    fields = ('mp', 'ac', 'src', 'dst', 'depRwy', 'arrRwy', 'sp', 'mid', 'real', 'sim', 'rate', 'outcome', 'arrived', 'completed',
              'events', 'rates', 'mission', 'service', 'clearance', 'touch')
    with open(path, 'x', encoding='utf-8', opener=lambda name, flags: os.open(name, flags, 0o600)) as out:
        for index, f in enumerate(legs, 1):
            row = {'index': index, **{k: f[k] for k in fields if k in f}, 'km': f['km10'] / 10}
            out.write(json.dumps(row, separators=(',', ':'), allow_nan=False) + '\n')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('target', nargs='?', default='production', choices=['production', 'staging'])
    ap.add_argument('--days', type=int, default=7)
    ap.add_argument('--sessions', type=int, default=25, help='how many sessions to list (newest first)')
    ap.add_argument('--no-sync', action='store_true', help='use the already downloaded logs')
    ap.add_argument('--logs', type=Path, help='read the .gz logs from this folder instead (implies --no-sync)')
    ap.add_argument('--hourly', action='store_true', help='print the hour-by-hour table (Türkiye time) instead of the report')
    ap.add_argument('--map', choices=list(MAPS), help='--hourly: count only this map\'s flights in the beacon columns')
    ap.add_argument('--compare', nargs=2, metavar=('OLD', 'NEW'), help='two builds (a part of their version, e.g. the commit) next to each '
                    'other, per device group with enough players in both, and stop')
    ap.add_argument('--field', help='list the values of this beacon field per event type (e.g. as, q, dc, mq) and stop')
    ap.add_argument('--json', metavar='PATH', help='write the dashboard snapshot (private dashboard contract v1) to PATH '
                    '(- = stdout) instead of the text report')
    ap.add_argument('--state', type=Path, metavar='PATH', help='--json: per-day history (.json.gz) to merge with and update, '
                    'so days older than the logs keep counting (the stats feed keeps its own copy in S3)')
    ap.add_argument('--legs-jsonl', type=Path, metavar='PATH',
                    help='write anonymous flight segments to a new local file and stop (implies --no-sync)')
    a = ap.parse_args()

    folder = a.logs or ROOT / 'data' / 'analytics' / a.target
    if a.legs_jsonl:
        if str(a.legs_jsonl) == '-' or a.json or a.state or a.hourly or a.field or a.compare:
            ap.error('--legs-jsonl requires a local file and a separate run from other reports')
        since = dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=a.days)
        d = load(folder, since, a.target, legs_only=True)
        try:
            write_legs_jsonl(d.legs, a.legs_jsonl)
        except OSError as exc:
            ap.error(str(exc))
        return
    if not a.no_sync and not a.logs:
        folder, new = sync(a.target, deploy_config.profile('AWS_PROFILE_ANALYTICS'))
        print(f'{new} yeni kayıt dosyası indirildi.', file=sys.stderr)
    now = dt.datetime.now(dt.timezone.utc)
    since = now - dt.timedelta(days=a.days)
    if a.json:
        d = load(folder, since, a.target)
        state = load_state(a.state) if a.state else None
        payload, state = feed_snapshot(d, now, state)
        if a.state:
            save_state(a.state, state)
        write_json(payload, a.json)
        return
    d = load(folder, since, a.target, geo=Geo())
    beacons, requests, visitors, days_seen = d.beacons, d.requests, d.visitors, d.days_seen
    api, api_time, api_own, blocked, hours, first_seen = d.api, d.api_time, d.api_own, d.blocked, d.hours, d.first_seen
    sessions, real = d.sessions, d.real
    label = {'production': 'canlı (fs.erenailab.com)', 'staging': 'staging'}[a.target]
    print(f'\nGökyüzü SF · {label} · son {a.days} gün')
    if a.hourly:
        report_hourly(hours, first_seen, beacons, visitors, requests, a.map)
        return
    if a.field:
        report_field(beacons, visitors, a.field)
        return
    if a.compare:
        report_compare(beacons, visitors, *a.compare)
        return
    if not sessions:
        print('Henüz kayıt yok. (Kayıtlar CloudFront\'tan 5–60 dakika gecikmeyle gelir.)')
        return
    all_v = {s['vid'] for s in sessions}
    real_v = {s['vid'] for s in real}
    flights = [s for s in real if s['aircraft']]
    mins = [s['minutes'] for s in flights]
    print(f'Tekil ziyaretçi: {len(real_v)}  (sen/test dahil: {len(all_v)})')
    print(f'Oturum: {len(real)} · uçuş başlatan: {len(flights)}')
    if mins:
        print(f'Oynama süresi: toplam {fmt_min(sum(mins))} · ortalama {fmt_min(statistics.mean(mins))} · medyan {fmt_min(statistics.median(mins))}')
    exact = sum(1 for s in real if s['exact'])
    print(f'(Kesin ölçüm: {exact} oturum oyun içi sinyallerden, {len(real) - exact} oturum dosya isteklerinden yaklaşık)')
    report_maps(real, visitors)

    def top(counter, n=8):
        return ' · '.join(f'{k} {v}' for k, v in counter.most_common(n)) or '-'
    print('\nUçaklar:', top(Counter(ac_name(s['aircraft']) for s in flights)))
    print('Kalkış noktaları:', top(Counter(s['spawn'] for s in flights if s['spawn'])))
    print('Günler:', top(Counter(s['start'].astimezone().strftime('%d.%m') for s in real), 14))
    print('Ülke:', top(Counter(visitors[v]['city'] for v in real_v), 12))
    print('Tarayıcı / sistem:', top(Counter(f"{visitors[v]['browser']}/{visitors[v]['system']}" for v in real_v)))
    fps = [s['fps'] for s in real if s['fps']]
    if fps:
        # heartbeat fps is the drawn rate: phones are capped at 30 (tablets 60, or 30 when 60 is not held), so a session
        # is judged against its cap (fps_rel); sessions from before the cap was sent count against 60
        rels = [s['fps_rel'] for s in real if s['fps_rel'] is not None]
        low = sum(1 for r in rels if r < 0.8)
        caps = Counter('eski' if s['cap'] is None else 'ekran' if s['cap'] == 0 else str(s['cap']) for s in real if s['fps'])
        print(f'Performans: ortalama {statistics.mean(fps):.0f} fps · hedefin %{100 * statistics.mean(rels):.0f}’i · '
              f'hedefin %80 altında: {low} oturum · hedef (fps): {top(caps)}')
        print('Ekran kartları:', top(Counter(s['gpu'] for s in real if s['gpu'])))
        print('Kalite ayarı:', top(Counter(s['quality'] for s in real if s['quality'])))
    exact_flights = [s for s in flights if s['exact']]
    if exact_flights:
        up = sum(1 for s in exact_flights if s['took_off'])
        crashes = Counter(c for s in exact_flights for c in s['crashes'])
        print(f"\nOynanış (kesin ölçülen {len(exact_flights)} uçuş): kalkış yapan {up} (%{100 * up / len(exact_flights):.0f}) · "
              f"iniş {sum(s['landings'] for s in exact_flights)} (pistte {sum(s['runway_landings'] for s in exact_flights)}) · "
              f"kaza {sum(crashes.values())}")
        if crashes:
            print('Kaza nedenleri:', top(crashes, 6))
        tut = [t for s in exact_flights for t in s['tut_steps']]
        if tut:
            started = sum(1 for s in exact_flights if s['tut_steps'])
            done = sum(1 for s in exact_flights if any(st == 'done' for _, st, _, _ in s['tut_steps']))
            skipped = sum(1 for s in exact_flights if any(x == 'skip' for _, _, _, x in s['tut_steps']))
            print(f'Eğitim: başlayan {started} · bitiren {done} · geçen {skipped}')
            times = defaultdict(list)
            for sc, st, sec, x in tut:
                if st not in ('done', 'restart') and not x and sec:
                    times[f'{sc}/{st}'].append(float(sec))
            slow = sorted(((statistics.median(v), k, len(v)) for k, v in times.items()), reverse=True)[:5]
            if slow:
                print('En uzun süren adımlar (medyan sn):', ' · '.join(f'{k} {m:.0f} sn ({n})' for m, k, n in slow))
            quit_at = Counter(st for s in exact_flights for sc, st, _, x in s['tut_steps'][-1:] if x in ('skip', 'crash'))
            if quit_at:
                print('Eğitimin bırakıldığı / kaza yapılan adım:', top(quit_at, 5))
    errs = Counter(e for s in real for e in s['errors'])
    if errs:
        print('Hatalar:', top(errs, 5))
    foreign = Counter(e for s in real for e in s['foreign'])
    if foreign:
        print('Başka kaynaklı hatalar (eklenti / uygulama içi tarayıcı):', top(foreign, 3))
    dead = [(d, s) for s in real for d in s['dead']]
    if dead:
        plat = Counter(f"{visitors[s['vid']]['browser']}/{visitors[s['vid']]['system']}" for _, s in dead)
        vers = Counter((d.get('pv') or '?')[-7:] for d, _ in dead if d.get('pv'))
        print(f"Uçuşta ölen sayfa (sonraki açılışta bildirilen): {len(dead)} · uçuştan sonra medyan {statistics.median(num(d.get('after')) or 0 for d, _ in dead):.0f} sn · "
              f"{top(plat, 5)}" + (f" · tarayıcı sekmeyi kapattı (wd) {sum(1 for d, _ in dead if d.get('wd') == '1')}" if any(d.get('wd') for d, _ in dead) else '')
              + (f" · ölen sayfanın sürümü: {top(vers, 4)}" if vers else ''))
    fails = Counter(f.get('ph', '?') + (' (ağ)' if f.get('net') == '1' else '') for s in real for f in s['fail'])
    if fails:
        print('Yükleme hataları:', top(fails, 5))
    if blocked:
        print('Eksik dosya (403):' if a.target == 'production' else 'IP kilidine takılan istek:', top(blocked, 5))

    report_platforms(beacons, visitors, requests)
    report_perf(beacons, visitors)   # performance fields: frame times, CPU / GPU ms, memory, load stages, WebGPU readiness
    report_start(beacons, visitors)
    report_perf_by(beacons, visitors)
    report_phones(beacons, visitors)
    report_gate(beacons, visitors)   # the start gate: why, and how the pages after a graphics loss went on
    report_health(beacons, visitors, top)
    report_places(beacons, visitors, top)
    report_mobile(beacons, visitors, top)   # social-app webviews: banner, hand-off to the browser; touch screens' pointer queries

    # wave 7 (§12): missions, daily mission, landing score, shares, failures, leaderboard, retention
    by_day = report_missions(beacons, visitors, top)
    report_daily(by_day, days_seen, visitors)
    report_challenges(beacons, visitors, top)
    report_lb(beacons, visitors, top)
    report_funnel(beacons, visitors)
    report_landings(beacons, visitors, top)
    report_shares(beacons, visitors, top)
    report_failures(beacons, visitors, top)
    report_settings(beacons, visitors, top)
    report_leaderboard(api, api_time, api_own, top)
    report_retention(days_seen, visitors, beacons, since, a.target)
    report_visit_retention(beacons, visitors)
    report_extras(beacons, visitors, top)
    report_assist(beacons, visitors, top)
    report_trips(beacons, visitors)   # paints and places
    report_features(beacons, visitors, top)   # livery, fuel mode, flares, smoke, crash context, cockpit view
    report_comeback(beacons, visitors, top)   # retention: streak, weekly, challenge links, what's new, install, landing challenges

    print(f'\nSon {min(a.sessions, len(sessions))} oturum (anonim ziyaretçi kimliği · başlangıç · ülke · tarayıcı · uçak · süre):')
    for s in sorted(sessions, key=lambda s: s['start'], reverse=True)[:a.sessions]:
        v = visitors[s['vid']]
        ac = ac_name(s['aircraft']) if s['aircraft'] else 'menüde kaldı'
        dur = fmt_min(s['minutes']) + (f" (aktif {s['active']} dk)" if s['active'] else '') + ('' if s['exact'] else ' ~')
        extra = ' · '.join(x for x in [(f"{s['fps']}/{s['cap']} fps" if s['cap'] else f"{s['fps']} fps") if s['fps'] else '', s['spawn'] or '', f"yükleme {s['load']} sn" if s['load'] else ''] if x)
        who = f"  [{v['who']}]" if v['who'] else ''
        print(f"  #{s['vid']}  {s['start'].astimezone():%d.%m %H:%M}  {v['city']:<16} {v['browser'] + '/' + v['system']:<16} {ac:<12} {dur}"
              + (f'  · {extra}' if extra else '') + who)


if __name__ == '__main__':
    main()
