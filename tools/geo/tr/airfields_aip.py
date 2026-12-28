"""Read the runway facts from the public AIP aerodrome pages (AD 2.2, 2.8, 2.12, 2.13, 2.14, 2.19), table by table.

    python tools/geo/tr/airfields_aip.py            # <shared>/airfields/{aip,aip-kktc}/*.pdf -> <shared>/airfields/aip.json

Sources: https://www.dhmi.gov.tr/AIPDocuments/LT_AD_2_<ICAO>_en.pdf (AIP Türkiye) and havacilik.gov.ct.tr (AIP TRNC: LCEN,
LCGK). Only runway geometry, elevations, lights, taxiway widths and landing aids are read, for a game: not for navigation.
Obstacle tables, military notes and everything else on the pages are left alone.
"""
import json
import os
import re
import warnings
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
SHARED = Path(os.environ.get('TR_SHARED', ROOT.parents[1] / 'ortak/veri'))
OUT = Path(os.environ.get('TR_AIRFIELDS', SHARED / 'airfields'))
IDENT = re.compile(r'^(?:RWY\s*|\*+\s*)?(\d{2}[LRC]?)\*?$')
COORD = re.compile(r'(\d{6}(?:[.,]\d+)?)\s*N\s*-?\s*(\d{7}(?:[.,]\d+)?)\s*E?')


# the same facts in the running text, for the pages whose table cells are split over several lines
END = re.compile(r'''(?:^|\n)\s*(?:RWY\s*|\*\s*)?(?P<ident>\d{2}[LRC]?)\s*\n\s*
    (?P<brg>\d{1,3}(?:[.,]\d+)?)\s*(?:°[^\n]*)?\n\s*
    (?P<len>\d{3,4})\s*[xX×]\s*(?P<wid>\d{2,3})\s*[mM]?\b(?P<surf>.{0,420}?)
    (?P<lat>\d{6}(?:[.,]\d+)?)\s*N\s*-?\s*(?P<lon>\d{7}(?:[.,]\d+)?)\s*E?(?P<rest>.{0,260}?)
    (?:THR\s*:?\s*|GUND[^\n]*\n\s*(?:THR\s*:?\s*)?)(?P<elev>-?[\d.,]+)\s*(?P<unit>M|FT)\b''', re.S | re.X)


def num(s):
    return float(s.replace(',', '.').rstrip('.'))


def level(text):
    """Threshold elevation in metres from its cell ('THR 946.2 M / 3104 FT TDZ …'); feet only when no metres are given."""
    body = re.split('TDZ', re.sub(r'GUND[^\d]*[\d.,]+ ?FT', '', text or ''))[0]
    m = re.search(r'(-?\d+(?:[.,]\d+)?) ?M\b', body)
    f = re.search(r'(-?\d+(?:[.,]\d+)?) ?FT\b', body)
    return round(num(m[1]), 2) if m else round(num(f[1]) * .3048, 2) if f else None


def degrees(s):
    head, _, tail = s.replace(',', '.').partition('.')
    return int(head[:-4]) + int(head[-4:-2]) / 60 + float(head[-2:] + ('.' + tail if tail else '')) / 3600


def first(pattern, text, flags=re.I):
    m = re.search(pattern, text or '', flags)
    return m and m[1]


def elevation_ft(text):
    """DHMİ AD 2.2 item 3. Item 4 may give the geoid undulation in feet too."""
    label = re.search(r'^\s*3\s+Elevation\s*/\s*Reference\b', text, re.I | re.M)
    if not label:
        return None
    row = re.split(r'\n\s*4(?=\s)(?!\s*FT\b)|\bGeoid\b|\bAD\s*2\.3\b', text[label.end():], maxsplit=1, flags=re.I)[0]
    ft = first(r'(-?\d{1,5}(?:[.,]\d+)?)\s*FT\b', row)
    return num(ft) if ft else None


def declared_distances(ends, table):
    """AD 2.13. Takeoff and landing can be on opposite ends (LTFG)."""
    for row in table:
        ident = IDENT.match(row[0])
        if not ident or ident[1] not in ends or re.search('intersec', ' '.join(row), re.I):
            continue
        end = ends[ident[1]]
        for key, col in (('tora', 1), ('lda', 4)):
            if col < len(row) and re.fullmatch(r'\d{3,4}', row[col]):
                end[key] = max(end.get(key, 0), int(row[col]))


def surface(text):
    """The pavement of most of the runway; `ends` lists concrete ends of an asphalt runway in metres when published."""
    body = re.split(r'SWY', text, flags=re.I)[0]
    a, c = re.search('asphalt|bitum', body, re.I), re.search('concrete', body, re.I)
    if a and c:
        lens = [(int(n), w.lower()) for n, w in re.findall(r'(\d{2,4})\s*M[^\d]{0,14}?(Asphalt|Concrete)', body, re.I)]
        return max(lens)[1] if lens else 'asphalt'
    if a or c:
        return 'asphalt' if a else 'concrete'
    return 'composite' if re.search('composite', body, re.I) else 'grass' if re.search('grass', body, re.I) else None


def rows(table):
    """Table rows as clean text; a cell merged with the one above (None) repeats it."""
    out, last = [], []
    for r in table.extract():
        r = [last[i] if c is None and i < len(last) else re.sub(r'\s+', ' ', c or '').strip() for i, c in enumerate(r)]
        out.append(r)
        last = r
    return out


def column(head, *words):
    for i, h in enumerate(head):
        if all(re.search(w, h, re.I) for w in words):
            return i
    return None


def lighting(row, head):
    cell = lambda *w: row[column(head, *w)] if column(head, *w) is not None and column(head, *w) < len(row) else ''
    als, papi, tdz, cl, edge = cell('APCH'), cell('PAPI|VASIS'), cell('TDZ'), cell('Centre|Center'), cell('edge')
    out = {}
    if re.search(r'\w', als):
        kind = first(r'(calvert|bar+ett?e?|ALSF)', als) or first(r'(SALS|simple|SSALR|MALSR|precision)', als)
        out['als'] = {'c': 'calvert', 'b': 'barette', 'p': 'precision'}.get((kind or 'x')[0].lower(), (kind or 'simple').lower())
        if re.search('simple', als, re.I):
            out['als'] = 'simple'
        n = first(r'(\d{2,4}) ?M\b', als)
        out['alsLength'] = int(n) if n else None
        out['cat'] = first(r'CAT ?(III|II|I)\b', als)
        flash = first(r'(\d{2,4}) ?M is flash', als)
        if flash:
            out['alsFlash'] = int(flash)
    if re.search(r'PAPI|\d ?(?:DEG|°|º)', papi, re.I):               # (Siirt gives the angle alone)
        out['papi'] = 'R' if re.search('right', papi, re.I) and not re.search('left', papi, re.I) else 'L'
        a = first(r'(\d(?:[.,]\d+)?) ?(?:DEG|°|º)', papi)
        out['papiAngle'] = num(a) if a else None
    elif re.search('VASIS', papi, re.I):
        out['vasis'] = True
    out['tdz'] = bool(re.search(r'\d', tdz))
    out['centreline'] = bool(re.search(r'\d', cl))
    out['edge'] = bool(re.search(r'\d|white', edge, re.I))
    return {k: v for k, v in out.items() if v is not None}


def field(path):
    warnings.filterwarnings('ignore')
    import pymupdf

    doc = pymupdf.open(path)
    pages = [p.get_text() for p in doc]
    text = re.sub(r'[ \t\u00a0]+', ' ', '\n'.join(pages))
    code = re.search(r'(LT|LC)[A-Z]{2}', path.name.replace('LT_AD', ''))[0]
    name = re.search(r'LOCATION INDICATOR AND NAME\s+(.+)', text)
    out = dict(icao=code, name=name[1].split('-', 1)[-1].strip() if name else None, ends={}, taxiways={},
               amendment=max(re.findall(r'AMDT (\d\d/\d\d)', text), key=lambda s: s[3:] + s[:2], default=None))
    if code.startswith('LT'):
        out['elevationFt'] = elevation_ft(pages[0])
    else:  # AIP TRNC has its own layout.
        m = re.search(r'\n\s*(-?\d{1,5}(?:\.\d+)?) ?FT ?(?:\(|/|\n)', text)
        out['elevationFt'] = float(m[1]) if m else None
    # 2.8: 'TWY A: Width: 23 M'
    zone = text[text.find('APRONS, TAXIWAYS'):]
    for refs, w in re.findall(r'TWYs? ?([A-Z][A-Z0-9, and]*?) ?: ?\n? ?Width ?: ?\n? ?(\d{1,2}(?:[.,]\d+)?) ?M', zone[:9000]):
        for ref in re.findall(r'[A-Z]{1,2}\d{0,2}', refs):
            out['taxiways'].setdefault(ref, num(w))
    order = []
    for e in END.finditer(text):
        v = num(e['elev'])
        out['ends'].setdefault(e['ident'], dict(brg=num(e['brg']), length=int(e['len']), width=int(e['wid']), surface=surface(e['surf']),
                                                lat=round(degrees(e['lat']), 7), lon=round(degrees(e['lon']), 7),
                                                elevation=round(v if e['unit'] == 'M' else v * .3048, 2), text=True))
    for page, plain in zip(doc, pages):
        if not re.search(r'THR\s*(?:elevation|coord)|TORA|WBAR|SWY\s*dimensions|Site of', plain, re.I):
            continue
        for table in page.find_tables().tables:
            r = rows(table)
            if not r:
                continue
            head = [' '.join(x) for x in zip(*r[:1])]
            flat = ' '.join(head)
            if re.search('BRG', flat) and re.search('Dimensions', flat, re.I):
                for row in r[1:]:
                    line = ' '.join(row)
                    ident, at, dim = IDENT.match(row[0]), COORD.search(line), re.search(r'(\d{3,4})\s*[xX×]\s*(\d{2,3})', line)
                    if ident and ident[1] in out['ends'] and ident[1] not in order:
                        order.append(ident[1])
                    if not (ident and at and dim) or not out['ends'].get(ident[1], {'text': 1}).get('text'):
                        continue
                    after = [c for c in row[next(i for i, c in enumerate(row) if COORD.search(c)) + 1:] if c] if any(COORD.search(c) for c in row) else []
                    brg = re.search(r'\d{1,3}(?:[.,]\d+)?', row[1])
                    e = dict(brg=num(brg[0]) if brg else None, length=int(dim[1]), width=int(dim[2]), surface=surface(' '.join(row[3:6])),
                             lat=round(degrees(at[1]), 7), lon=round(degrees(at[2]), 7),
                             elevation=next((v for v in map(level, after) if v is not None), None))
                    known = out['ends'].get(ident[1])
                    if known:   # two readings of one page: they must agree
                        for k in ('length', 'width', 'lat', 'lon', 'elevation'):
                            if e[k] is not None and known[k] is not None and abs(e[k] - known[k]) > (.4 if k == 'elevation' else 1e-5):
                                out.setdefault('doubt', []).append(f'{ident[1]} {k}: tablo {e[k]}, metin {known[k]}')
                    out['ends'][ident[1]] = {k: v if v is not None or not known else known[k] for k, v in e.items()}
                    if ident[1] not in order:
                        order.append(ident[1])
            elif re.search('SWY', flat) and re.search('Strip', flat, re.I):
                k = column(head, 'SWY', 'dim')
                body = [row for row in r[1:] if re.search(r'\d{2,3}\s*[xX×]|%|-', ' '.join(row)) and not re.fullmatch(r'[\d ]+', ' '.join(row))]
                for ident, row in zip(order, body):
                    m = re.search(r'(\d{2,4})\s*[xX×]\s*(\d{2,3})', row[k] if k is not None else '')
                    if m:
                        out['ends'][ident]['stopway'] = int(m[1])
            elif re.search('TORA', flat):
                declared_distances(out['ends'], r[1:])
            elif re.search('APCH', flat) and re.search('THR', flat):
                for row in r[1:]:
                    ident = IDENT.match(row[0])
                    if ident and ident[1] in out['ends']:
                        out['ends'][ident[1]]['lights'] = lighting(row, head)
            elif re.search('Type of aid', flat, re.I):
                served = None   # the glide path row follows its localizer
                for row in r[1:]:
                    line = ' '.join(row)
                    m = re.match(r'\W*(?:ILS ?/? ?)?(LLZ|LOC|GP|GS|DME)\b(?:[^\d]{0,14}(\d{2}[LRC]?)\b)?', row[0])
                    if not m or m[1] == 'DME':
                        continue
                    served = m[2] or served
                    if served not in out['ends']:
                        continue
                    ils = out['ends'][served].setdefault('ils', {})
                    if m[1] in ('GP', 'GS'):
                        gp = re.search(r'(\d(?:[.,]\d+)?)\s*(?:DEG|°|º)', line)
                        if gp and 2 <= num(gp[1]) <= 6:
                            ils.setdefault('glideslope', num(gp[1]))
                    else:
                        ils.setdefault('cat', first(r'CAT ?(III|II|I)', line) or 'I')
    for e in out['ends'].values():
        e.pop('text', None)
    return out


def read(path):
    try:
        return field(path)
    except Exception as e:  # noqa: BLE001 - one unreadable page must not hide the others
        return dict(icao=path.name, error=repr(e), ends={})


def main():
    paths = sorted((OUT / 'aip').glob('LT_AD_2_LT??_en.pdf')) + sorted((OUT / 'aip-kktc').glob('*_AD2.pdf'))
    with ProcessPoolExecutor(8) as pool:
        found = {f['icao']: f for f in pool.map(read, paths)}
    (OUT / 'aip.json').write_text(json.dumps(found, ensure_ascii=False, indent=1), encoding='utf8')
    for c, f in found.items():
        if f.get('error'):
            print(c, 'OKUNAMADI', f['error'])
            continue
        def end(k, e):
            li, ils = e.get('lights'), e.get('ils')
            return (f"{k}:{e['length']}x{e['width']}/{e['elevation']}/{(e['surface'] or '?')[:3]}" + (f" s{e['stopway']}" if e.get('stopway') else '')
                    + (f" d{e['length'] - e['lda']}" if e.get('lda') and e['lda'] != e['length'] else '')
                    + (f" {li.get('als', '-')}{li.get('alsLength', '')}{'P' if 'papi' in li else ''}{li.get('papiAngle', '')}{'T' if li['tdz'] else ''}{'C' if li['centreline'] else ''}{'E' if li['edge'] else ''}" if li else ' IŞIK?')
                    + (f" ILS{ils.get('cat', '?')}@{ils.get('glideslope', '?')}" if ils else ''))
        print(c, f['name'], f['elevationFt'], f['amendment'], '|', ' ; '.join(end(k, e) for k, e in f['ends'].items()) or 'PİST YOK', '| TWY', len(f['taxiways']), *(f.get('doubt') or ()))


if __name__ == '__main__':
    main()
