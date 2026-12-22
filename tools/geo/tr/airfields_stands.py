"""Parking stands with their published coordinates, from the public AIP parking charts (PRKG).

    python tools/geo/tr/airfields_stands.py

Reads <shared cache>/airfields/aip/LT_AD_2_<icao>_PRKG*.pdf and aip-kktc/LCEN_PRKG.pdf, writes <shared cache>/airfields/stands.json:
{icao: [{ref, lat, lon}]}. The table prints the stand number to the left of its coordinates; both are matched by their
place on the page (turned text included), never by the order of the text stream.
Sources: AIP Türkiye (DHMİ), AIP TRNC (KKTC Sivil Havacılık Dairesi).
"""
import json
import math
import os
import re
import warnings
from pathlib import Path

warnings.filterwarnings('ignore')
import pymupdf

ROOT = Path(__file__).resolve().parents[3]
SHARED = Path(os.environ.get('TR_SHARED', ROOT.parents[1] / 'ortak/veri'))
FIELDS = SHARED / 'airfields'
DMS = re.compile(r"(\d{2})\s*[°º]?\s*(\d{2})\s*['’′]?\s*(\d{2}(?:[.,]\d+)?)\s*(?:''|\"|”|″|’’)?\s*N\s*[-–]?\s*(\d{3})\s*[°º]?\s*(\d{2})\s*['’′]?\s*(\d{2}(?:[.,]\d+)?)\s*(?:''|\"|”|″|’’)?\s*E")
LAT = re.compile(r"^(\d{2})\s*[°º]?\s*(\d{2})\s*['’′]?\s*(\d{2}(?:[.,]\d+)?)\s*(?:''|\"|”|″|’’)?\s*N\s*[-–]?$")
LON = re.compile(r"^[-–]?\s*(\d{3})\s*[°º]?\s*(\d{2})\s*['’′]?\s*(\d{2}(?:[.,]\d+)?)\s*(?:''|\"|”|″|’’)?\s*E$")
REF = re.compile(r'^(?=.*\d)[A-Z]{0,4}[ -]?\d{0,3}(?:\.\d)?[A-Z]{0,2}$|^[A-Z]{1,2}\d?$')


def deg(d, m, s):
    return round(int(d) + int(m) / 60 + float(s.replace(',', '.')) / 3600, 7)


def lines(page):
    """(text, along, across, end) of every text line in its own reading direction, grouped by that direction."""
    out = {}
    for block in page.get_text('dict')['blocks']:
        for line in block.get('lines', ()):
            text = ''.join(s['text'] for s in line['spans']).strip()
            if not text:
                continue
            dx, dy = line['dir']
            x0, y0, x1, y1 = line['bbox']
            cs = [x * dx + y * dy for x in (x0, x1) for y in (y0, y1)]
            ps = [-x * dy + y * dx for x in (x0, x1) for y in (y0, y1)]
            out.setdefault(round(math.degrees(math.atan2(dy, dx)) / 5), []).append((text, min(cs), (min(ps) + max(ps)) / 2, max(cs), max(ps) - min(ps)))
    return out


def stands(path):
    found = {}
    for page in pymupdf.open(path):
        for group in lines(page).values():
            coords, lats, lons, refs = [], [], [], []
            for text, a, p, b, h in group:
                m = DMS.search(text)
                if m:
                    g = m.groups()
                    head = text[:m.start()].strip(' .:-)')
                    coords.append((deg(*g[:3]), deg(*g[3:]), a, p, h, head if REF.match(head) else None))
                elif LAT.match(text):
                    lats.append((deg(*LAT.match(text).groups()), a, p, b, h))
                elif LON.match(text):
                    lons.append((deg(*LON.match(text).groups()), a, p))
                elif len(text) <= 9 and REF.match(text.strip(' .:-)')):
                    refs.append((text.strip(' .:-)').replace(' ', ''), a, p, b))
            for lat, a, p, b, h in lats:   # latitude and longitude set as two texts of one row
                near = [(o[1] - b, o[0]) for o in lons if abs(o[2] - p) < h * 0.5 and o[1] >= b - 2]
                if near:
                    coords.append((lat, min(near)[1], a, p, h, None))
            for lat, lon, a, p, h, own in coords:
                ref = own
                if ref is None:
                    left = [(a - r[3], r[0]) for r in refs if abs(r[2] - p) < h * 0.8 and -3 < a - r[3] < 60]
                    ref = min(left)[1] if left else None
                found[(lat, lon)] = ref
    return [dict(ref=r, lat=la, lon=lo) for (la, lo), r in found.items()]


def main():
    out, bare = {}, {}
    files = sorted((FIELDS / 'aip').glob('LT_AD_2_LT??_PRKG*_en.pdf')) + sorted((FIELDS / 'aip-kktc').glob('*_PRKG.pdf'))
    for f in files:
        icao = re.search(r'(LT[A-Z]{2}|LC[A-Z]{2})', f.name).group(1)
        rows = stands(f)
        seen = {(s['lat'], s['lon']) for s in out.get(icao, ())}
        out.setdefault(icao, []).extend(s for s in rows if (s['lat'], s['lon']) not in seen)
        bare[icao] = sum(1 for s in out[icao] if not s['ref'])
    (FIELDS / 'stands.json').write_text(json.dumps(out, ensure_ascii=False, indent=0), encoding='utf8')
    print(' '.join(f'{k}:{len(v)}' + (f'({bare[k]}?)' if bare[k] else '') for k, v in out.items()))


if __name__ == '__main__':
    main()
