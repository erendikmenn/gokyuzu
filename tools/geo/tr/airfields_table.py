"""The checked table of every airfield of Türkiye and Northern Cyprus.

    python tools/geo/tr/airfields_table.py      # -> data/tr/airfields.json, data/tr/runways.json, <shared>/airfields/denetim.md

airfields.json keeps what was published, in degrees and metres; runways.json is the same table in game coordinates.
Runway ends, lengths, widths, elevations, lights and landing aids: AIP Türkiye (DHMİ) and AIP TRNC. The list of fields and
who may use them: AIP Türkiye AD 1.3. OurAirports (public domain) and OpenStreetMap (ODbL) are only checks: a runway whose
sources disagree is reported, never averaged. Not for navigation.

Positions in the AIP are landing thresholds. A runway end here is the end of the pavement, `displaced` metres before it.
"""
import csv
import json
import math
import re

from pyproj import Geod

from airfields_aip import OUT as FIELDS, SHARED
from common import DATA, ROOT, local

WGS = Geod(ellps='WGS84')
KEEP = ('LTFM', 'LTFJ', 'LTBA', 'LTAC', 'LTBJ')   # already built by hand on their own survey: never moved from here

# ICAO: (name in the game, town, use). use: s sivil, a askeri, o ortak (a civil airport that shares its runway with a base)
NAMES = {
    'LTAB': ('Ankara Güvercinlik', 'Ankara', 'a'), 'LTAC': ('Ankara Esenboğa', 'Ankara', 's'), 'LTAD': ('Ankara Etimesgut', 'Ankara', 'a'),
    'LTAE': ('Ankara Mürted', 'Ankara', 'a'), 'LTAF': ('Adana Şakirpaşa', 'Adana', 's'), 'LTAG': ('Adana İncirlik', 'Adana', 'a'),
    'LTAH': ('Afyon', 'Afyonkarahisar', 'a'), 'LTAI': ('Antalya', 'Antalya', 'o'), 'LTAJ': ('Gaziantep', 'Gaziantep', 's'),
    'LTAL': ('Kastamonu', 'Kastamonu', 's'), 'LTAN': ('Konya', 'Konya', 'o'), 'LTAO': ('Malatya Tulga', 'Malatya', 'a'),
    'LTAP': ('Amasya Merzifon', 'Amasya', 'o'), 'LTAR': ('Sivas Nuri Demirağ', 'Sivas', 's'), 'LTAS': ('Zonguldak Çaycuma', 'Zonguldak', 's'),
    'LTAT': ('Malatya Erhaç', 'Malatya', 'o'), 'LTAU': ('Kayseri Erkilet', 'Kayseri', 'o'), 'LTAV': ('Eskişehir Sivrihisar', 'Eskişehir', 'a'),
    'LTAW': ('Tokat', 'Tokat', 's'), 'LTAY': ('Denizli Çardak', 'Denizli', 'o'), 'LTAZ': ('Nevşehir Kapadokya', 'Nevşehir', 's'),
    'LTBA': ('Atatürk', 'İstanbul', 's'), 'LTBD': ('Aydın Çıldır', 'Aydın', 's'), 'LTBF': ('Balıkesir Merkez', 'Balıkesir', 'o'),
    'LTBG': ('Balıkesir Bandırma', 'Balıkesir', 'a'), 'LTBH': ('Çanakkale', 'Çanakkale', 's'), 'LTBI': ('Eskişehir', 'Eskişehir', 'a'),
    'LTBJ': ('İzmir Adnan Menderes', 'İzmir', 's'), 'LTBK': ('İzmir Gaziemir', 'İzmir', 'a'), 'LTBL': ('İzmir Çiğli', 'İzmir', 'a'),
    'LTBN': ('Kütahya', 'Kütahya', 'a'), 'LTBO': ('Uşak', 'Uşak', 'o'), 'LTBP': ('Yalova', 'Yalova', 'a'),
    'LTBQ': ('Kocaeli Cengiz Topel', 'Kocaeli', 'o'), 'LTBR': ('Bursa Yenişehir', 'Bursa', 'o'), 'LTBS': ('Muğla Dalaman', 'Muğla', 'o'),
    'LTBT': ('Manisa Akhisar', 'Manisa', 'a'), 'LTBU': ('Tekirdağ Çorlu', 'Tekirdağ', 'o'), 'LTBV': ('Bodrum Imsık', 'Muğla', 'a'),
    'LTBW': ('İstanbul Hezarfen', 'İstanbul', 's'), 'LTBX': ('İstanbul Samandıra', 'İstanbul', 'a'),
    'LTBY': ('Eskişehir Hasan Polatkan', 'Eskişehir', 's'), 'LTBZ': ('Kütahya Zafer', 'Kütahya', 's'), 'LTCA': ('Elazığ', 'Elazığ', 'o'),
    'LTCB': ('Ordu-Giresun', 'Ordu', 's'), 'LTCC': ('Diyarbakır', 'Diyarbakır', 'o'), 'LTCD': ('Erzincan Yıldırım Akbulut', 'Erzincan', 'o'),
    'LTCE': ('Erzurum', 'Erzurum', 'o'), 'LTCF': ('Kars Harakani', 'Kars', 's'), 'LTCG': ('Trabzon', 'Trabzon', 's'),
    'LTCI': ('Van Ferit Melen', 'Van', 's'), 'LTCJ': ('Batman', 'Batman', 'o'), 'LTCK': ('Muş Sultan Alparslan', 'Muş', 'o'),
    'LTCL': ('Siirt', 'Siirt', 's'), 'LTCM': ('Sinop', 'Sinop', 's'), 'LTCN': ('Kahramanmaraş', 'Kahramanmaraş', 's'),
    'LTCO': ('Ağrı Ahmed-i Hani', 'Ağrı', 's'), 'LTCP': ('Adıyaman', 'Adıyaman', 's'), 'LTCR': ('Mardin Aziz Sancar', 'Mardin', 's'),
    'LTCS': ('Şanlıurfa GAP', 'Şanlıurfa', 's'), 'LTCT': ('Iğdır Bülent Aydın', 'Iğdır', 's'), 'LTCU': ('Bingöl', 'Bingöl', 's'),
    'LTCV': ('Şırnak Şerafettin Elçi', 'Şırnak', 's'), 'LTCW': ('Yüksekova Selahaddin Eyyubi', 'Hakkâri', 's'), 'LTDA': ('Hatay', 'Hatay', 's'),
    'LTDB': ('Çukurova', 'Mersin', 's'), 'LTFA': ('İzmir Kaklıç', 'İzmir', 'a'), 'LTFB': ('Selçuk Efes', 'İzmir', 's'),
    'LTFC': ('Isparta Süleyman Demirel', 'Isparta', 's'), 'LTFD': ('Balıkesir Koca Seyit', 'Balıkesir', 's'),
    'LTFE': ('Milas-Bodrum', 'Muğla', 's'), 'LTFG': ('Gazipaşa-Alanya', 'Antalya', 's'), 'LTFH': ('Samsun Çarşamba', 'Samsun', 's'),
    'LTFJ': ('Sabiha Gökçen', 'İstanbul', 's'), 'LTFK': ('Gökçeada', 'Çanakkale', 's'), 'LTFL': ('Keşan', 'Edirne', 'a'),
    'LTFM': ('İstanbul', 'İstanbul', 's'), 'LTFN': ('Isparta Kılıç', 'Isparta', 'a'), 'LTFO': ('Rize-Artvin', 'Rize', 's'),
    'LCEN': ('Lefkoşa Ercan', 'Lefkoşa', 's'), 'LCGK': ('Geçitkale', 'Gazimağusa', 'a'),
}
USE = {'s': 'sivil', 'a': 'askeri', 'o': 'ortak'}

# Where the map settles what the AIP leaves open (airfields_check.py; way ids for the record).
# line: thresholds from the mapped pavement, published figures kept. moved: which end the inner threshold belongs to.
SURVEY = {
    'LTBX': dict(line={'18': (29.2160443, 40.99912), '36': (29.2160055, 40.9863886), '04': (29.212859, 40.9903303), '22': (29.2191542, 40.9951206)},
                 note='eşikler OSM kaplamasından (yol 797804743, 797804744): AIP koordinatları hattı 0,8° çeviriyor ve taksi yollarından 28 m ayrılıyor'),
    'LTBV': dict(moved='24', note='içerideki eşik 24: OSM kaplaması (yol 500446012) 06 eşiğinde başlıyor, 24 eşiğini aşıyor'),
    'LTBK': dict(line={'17': (27.1577391, 38.3250883), '35': (27.1609086, 38.313215)}, elevation={'17': 131.7, '35': 129.5},
                 size=(1368, 40), note='AIP yalnız yönü ve boyu (1368x40) yayımlıyor; uçlar OSM kaplamasından (yol 226824496), eşik kotları OurAirports'),
}


def other(ident):
    return f'{(int(ident[:2]) + 17) % 36 + 1:02d}' + {'L': 'R', 'R': 'L', 'C': 'C', '': ''}[ident[2:]]


def strip(icao, a, b, A, B, notes, moved=None):
    """One runway from its two published thresholds."""
    az, back, between = WGS.inv(A['lon'], A['lat'], B['lon'], B['lat'])
    length = A['length']
    short = {i: max(0, length - (e.get('lda') or length)) for i, e in ((a, A), (b, B))}
    gap = length - between
    shift = {a: 0.0, b: 0.0}
    if gap > 25:
        # the thresholds lie closer together than the pavement is long: the shorter landing distance says which one moved in
        if moved:
            shift[moved] = gap
        elif abs(sum(short.values()) - gap) < 6:
            shift = {k: float(v) for k, v in short.items()}
        else:
            notes.append(f'{a}/{b}: eşikler arası {between:.0f} m, yayımlanan boy {length} m; fark hangi uçta belli değil, iki uca bölündü')
            shift = {a: gap / 2, b: gap / 2}
    elif gap < -20:
        notes.append(f'{a}/{b}: eşikler arası {between:.0f} m, yayımlanan boydan ({length} m) {-gap:.0f} m uzun; eşik koordinatları kullanıldı')
    elif any(v > 20 for v in short.values()):
        k = a if short[a] > 20 else b
        notes.append(f'{k}: iniş mesafesi (LDA) boydan {short[k]} m kısa ama eşik koordinatı kaplama ucunda; eşik {short[k]} m içeride alındı')
        shift[k] = float(short[k])
    course = {a: az % 360, b: back % 360}
    for i, e in ((a, A), (b, B)):
        if e['brg'] is not None:
            d = (e['brg'] - course[i] + 180) % 360 - 180
            if abs(d) > .4:
                notes.append(f'{i}: yayımlanan yön {e["brg"]}°, eşiklerden {course[i]:.2f}°')
    apart = gap > 25
    slope = (B['elevation'] - A['elevation']) / between
    ends = []
    for i, e, sg in ((a, A, -1), (b, B, 1)):
        d = shift[i]
        lon, lat = (WGS.fwd(e['lon'], e['lat'], course[i] + 180, d)[:2] if apart and d else (e['lon'], e['lat']))
        row = dict(ident=i, lon=round(lon, 7), lat=round(lat, 7), bearing=round(course[i], 2),
                   elevation=round(e['elevation'] + (sg * slope * d if apart else 0), 2))
        if d:
            row['displaced'] = round(d, 1)
        if e.get('stopway'):
            row['stopway'] = e['stopway']
        for k in ('lights', 'ils'):
            if e.get(k):
                row[k] = e[k]
        ends.append(row)
    if abs(slope) > .02:
        notes.append(f'{a}/{b}: eğim %{slope * 100:.1f}, kot kontrol edilmeli')
    if A['length'] != B['length'] or A['width'] != B['width']:
        notes.append(f'{a}/{b}: iki uçta farklı boy veya en ({A["length"]}x{A["width"]}, {B["length"]}x{B["width"]})')
    return dict(id=f'{a}/{b}', length=length, width=A['width'], surface=A.get('surface') or B.get('surface') or 'asphalt', ends=ends)


def published():
    aip = json.loads((FIELDS / 'aip.json').read_text(encoding='utf8'))
    known = {}
    with (SHARED / 'ourairports/runways.csv').open(encoding='utf8') as f:
        for r in csv.DictReader(f):
            if r['closed'] != '1' and r['length_ft']:
                known.setdefault(r['airport_ident'], []).append((r['le_ident'], r['he_ident'], float(r['length_ft']) * .3048))
    out = {}
    for icao, (name, city, use) in NAMES.items():
        page = aip.get(icao)
        if not page or not (page['ends'] or icao in SURVEY):
            continue
        notes, runways, ends = [], [], page['ends']
        survey = SURVEY.get(icao, {})
        if survey:
            notes.append(survey['note'])
            for k, h in survey.get('elevation', {}).items():
                ends = dict(ends, **{k: dict(brg=None, length=survey['size'][0], width=survey['size'][1], surface='asphalt', lon=0, lat=0, elevation=h)})
            ends = {k: dict(e, **dict(zip(('lon', 'lat'), survey.get('line', {}).get(k, (e['lon'], e['lat']))))) for k, e in ends.items()}
        ends = {k: dict(e, **({'lights': LIGHTS[icao][k]} if k in LIGHTS.get(icao, ()) else {})) for k, e in ends.items()}
        for a in sorted(ends):
            b = other(a)
            if b not in ends:
                notes.append(f'{a}: karşı uç {b} yayımlanmamış')
                continue
            if int(a[:2]) > int(b[:2]):
                continue
            A, B = ends[a], ends[b]
            if A['elevation'] is None or B['elevation'] is None:
                notes.append(f'{a}/{b}: eşik kotu yok')
                continue
            runways.append(strip(icao, a, b, A, B, notes, survey.get('moved')))
            for e in runways[-1]['ends']:
                if e['ident'] in OWN_ANGLE.get(icao, ()):
                    e['ownAngle'] = OWN_ANGLE[icao][e['ident']]
                    notes.append(f"{e['ident']}: AIP'de PAPI ve düz yaklaşma yok; {e['ownAngle']}° süzülüş açısı oyunun arazisinden hesaplandı, yayımlanmış değildir")
            row = min(known.get(icao, ()), key=lambda k: (k[0] != a, abs(k[2] - A['length'])), default=None)
            if row is None:
                notes.append(f'{a}/{b}: OurAirports kaydı yok, yalnız AIP')
            elif row[0] != a:
                notes.append(f'{a}/{b}: OurAirports adı {row[0]}/{row[1]} (AIP {page["amendment"]} esas alındı)')
            elif abs(row[2] - A['length']) > 30:
                notes.append(f'{a}/{b}: OurAirports boyu {row[2]:.0f} m, AIP {A["length"]} m (AIP {page["amendment"]} esas alındı)')
        if not runways:
            continue
        runways.sort(key=lambda r: (-r['length'] * r['width'], r['id']))
        lon = sum(e['lon'] for r in runways for e in r['ends']) / len(runways) / 2
        lat = sum(e['lat'] for r in runways for e in r['ends']) / len(runways) / 2
        top = max(e['elevation'] for r in runways for e in r['ends'])
        ft = page.get('elevationFt')
        elevation = round(ft * .3048, 2) if ft and abs(ft * .3048 - top) < 25 else top
        if ft and elevation != round(ft * .3048, 2):
            notes.append(f'meydan kotu {ft:.0f} ft okunuyor ama en yüksek eşik {top:.0f} m; eşik kotu esas alındı')
        out[icao] = dict(icao=icao, name=name, city=city, use=USE[use], lon=round(lon, 6), lat=round(lat, 6), elevation=elevation,
                         source=('AIP TRNC' if icao.startswith('LC') else 'AIP Türkiye') + f' AD 2 {icao}, AIRAC AMDT {page["amendment"]}',
                         runways=runways, **({'notes': notes} if notes else {}))
    return out


# Lights in a table the PDF reader does not see (AIP AD 2.14 of the field, read by eye).
LIGHTS = {'LTCU': {'11': dict(als='barette', alsLength=450, cat='I', alsFlash=450, papi='L', papiAngle=3.5, tdz=False, centreline=False, edge=True),
                   '29': dict(papi='L', papiAngle=3.0, tdz=False, centreline=False, edge=True)}}
# Ends without PAPI or a straight-in procedure in the AIP, with a ridge above a 3° path. NOT published: the lowest angle over
# the game's ground with some 50 m to spare, so that the autopilot has a way in.
OWN_ANGLE = {'LTCL': {'24': 4.5}, 'LTFK': {'01': 3.9}}


# The menu's groups. Every town of the table; a new one without a region stops the build.
REGIONS = {
    'Marmara': 'İstanbul Kocaeli Bursa Balıkesir Çanakkale Edirne Tekirdağ Yalova',
    'Ege': 'İzmir Aydın Muğla Denizli Manisa Uşak Kütahya Afyonkarahisar',
    'Akdeniz': 'Antalya Isparta Mersin Adana Hatay Kahramanmaraş',
    'İç Anadolu': 'Ankara Eskişehir Konya Kayseri Nevşehir Sivas',
    'Karadeniz': 'Zonguldak Kastamonu Sinop Samsun Amasya Tokat Ordu Rize Trabzon',
    'Doğu Anadolu': 'Malatya Elazığ Erzincan Erzurum Kars Iğdır Ağrı Van Muş Bingöl Hakkâri',
    'Güneydoğu Anadolu': 'Gaziantep Adıyaman Şanlıurfa Diyarbakır Batman Mardin Siirt Şırnak',
    'Kuzey Kıbrıs': 'Lefkoşa Gazimağusa',
}
REGION = {town: region for region, towns in REGIONS.items() for town in towns.split()}


def glideslope(end):
    """The published glide path, else the published PAPI angle, where the autopilot can fly it (2.5° to 4.5°)."""
    g = (end.get('ils') or {}).get('glideslope') or (end.get('lights') or {}).get('papiAngle') or end.get('ownAngle')
    return g if g and 2.5 <= g <= 4.5 and g != 3 else None


def game(field):
    """A field of airfields.json in the game's grid (the schema of runways.json)."""
    strips = []
    for r in field['runways']:
        pts = [local(e['lon'], e['lat']) for e in r['ends']]
        scale = math.dist(*pts) / WGS.inv(r['ends'][0]['lon'], r['ends'][0]['lat'], r['ends'][1]['lon'], r['ends'][1]['lat'])[2]
        ends = []
        for i, e in enumerate(r['ends']):
            (x, z), (u, v) = pts[i], pts[1 - i]
            row = dict(ident=e['ident'], x=round(x, 2), z=round(z, 2), headingTrue=round(math.degrees(math.atan2(u - x, z - v)) % 360, 3),
                       headingGeo=e['bearing'], elevation=e['elevation'])
            if e.get('displaced'):
                # `elevation` belongs to the landing threshold (glide path); the end of the pavement has its own
                row['displaced'] = round(e['displaced'] * scale, 1)
                row['endElevation'] = e['elevation']
                row['elevation'] = round(e['elevation'] + (r['ends'][1 - i]['elevation'] - e['elevation']) * e['displaced'] / r['length'], 2)
            if glideslope(e):
                row['glideslope'] = glideslope(e)
            ends.append(row)
        strips.append(dict(id=r['id'], width=float(r['width']), length=round(math.dist(*pts), 2), published=r['length'], surface=r['surface'],
                           elevation=max(e['elevation'] for e in r['ends']),
                           center=dict(x=round((pts[0][0] + pts[1][0]) / 2, 2), z=round((pts[0][1] + pts[1][1]) / 2, 2)), ends=ends))
    centre = {k: round(sum(s['center'][k] for s in strips) / len(strips), 1) for k in ('x', 'z')}
    return dict(icao=field['icao'], name=field['name'], city=field['city'], region=REGION[field['city']], use=field['use'], lon=field['lon'], lat=field['lat'],
                elevation=field['elevation'], military=field['use'] == 'askeri', center=centre, runways=strips)


def main():
    fields = published()
    old = {a['icao']: a for a in json.loads((DATA / 'runways.json').read_text(encoding='utf8'))['airports']}
    (DATA / 'airfields.json').write_text(json.dumps(dict(
        note='Published facts in WGS84 degrees and metres: AIP Türkiye (DHMİ) and AIP TRNC; checked against OurAirports and '
             'OpenStreetMap (© contributors, ODbL 1.0). `notes` lists what the sources disagree on. Not for navigation.',
        airfields=[fields[k] for k in sorted(fields)]), ensure_ascii=False, indent=1) + '\n', encoding='utf8')
    head = json.loads((DATA / 'runways.json').read_text(encoding='utf8'))
    rows, shift = [], []
    for icao, f in fields.items():
        g = game(f)
        if icao in KEEP:
            kept = dict(old[icao], city=f['city'], region=REGION[f['city']], use=f['use'], lon=f['lon'], lat=f['lat'])
            for r in kept['runways']:
                q = next((q for q in g['runways'] if q['id'] == r['id']), None)
                if q:
                    r['published'] = q['published']
                for e in r['ends']:
                    q = next((q for s in g['runways'] for q in s['ends'] if q['ident'] == e['ident']), None)
                    if q:
                        h = math.radians(e['headingTrue'])
                        dx, dz = q['x'] - e['x'], q['z'] - e['z']
                        shift.append((icao, e['ident'], dx * math.sin(h) - dz * math.cos(h), dx * math.cos(h) + dz * math.sin(h), q['elevation'] - e['elevation']))
            rows.append(kept)
        else:
            rows.append(g)
    for g in rows:                                           # even ground for aprons and car parks: airfields-ground.mjs
        if old.get(g['icao'], {}).get('pads'):
            g['pads'] = old[g['icao']]['pads']
    order = {k: i for i, k in enumerate(old)}
    rows.sort(key=lambda a: (order.get(a['icao'], 99), a['icao']))
    (DATA / 'runways.json').write_text(json.dumps(dict(
        note='Game coordinates (EPSG:32635 minus the Galata origin). Generated by tools/geo/tr/airfields_table.py from data/tr/airfields.json; '
             'İstanbul, Esenboğa and Adnan Menderes keep the ends their models were built on. Published facts © DHMİ AIP Türkiye / AIP TRNC, '
             'surveys © OpenStreetMap contributors, ODbL 1.0. Not for navigation.',
        magneticDeclination=head['magneticDeclination'], airports=rows), ensure_ascii=False, indent=1) + '\n', encoding='utf8')
    lines = ['# Meydan tablosu denetimi', '', f'{len(fields)} meydan, {sum(len(f["runways"]) for f in fields.values())} pist.', '', '## Kaynakların anlaşamadığı yerler', '']
    lines += [f'- **{k} {f["name"]}**: {n}' for k, f in sorted(fields.items()) for n in f.get('notes', ())]
    lines += ['', '## AIP eşiği ile bugünkü (OSM) pist ucu arasındaki fark, m (boyuna, enine, kot)', '']
    lines += [f'- {i} {e}: {a:+.1f}, {c:+.1f}, {h:+.1f}' for i, e, a, c, h in shift]
    lines += ['', '## Pisti yayımlanmayan', ''] + [f'- {k} {v[0]}' for k, v in NAMES.items() if k not in fields]
    (FIELDS / 'denetim.md').write_text('\n'.join(lines) + '\n', encoding='utf8')
    print('\n'.join(lines))


if __name__ == '__main__':
    main()
