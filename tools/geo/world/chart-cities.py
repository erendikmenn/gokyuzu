"""Build the J chart gazetteer from the Natural Earth 1:10m populated places ZIP.

Use Natural Earth 5.1.2 with its translated NAME_TR column, not the simple layer.
Source https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_populated_places.zip
SHA-256 cd149186f03d2603e0410da399b980a4357d0ac32d3a2305a49ed3dffcc41d7b
For example, run
  uv run --with pyshp==3.2.0 tools/geo/world/chart-cities.py path/to/ne_10m_populated_places.zip
"""
import argparse
from collections import defaultdict
import json
from pathlib import Path
import unicodedata

import shapefile


OUT = Path(__file__).resolve().parents[3] / 'src/maps/world/chart-cities-data.js'

# Prefer the Turkish spelling for local chart names. The file has a second
# "Niamey" at the Maradi point. Its own ls_name and nameascii identify Maradi.
NAMES = {
    1159127463: 'Mersin',
    1159127475: 'Çorum',
    1159135157: 'Afyonkarahisar',
    1159135183: 'Samandağ',
    1159149391: 'Maradi',
    # Current spelling per the Turkish Foreign Ministry's 2026 capital list.
    1159150965: 'Astana',
    1159151263: 'Bükreş',
    1159151579: 'İstanbul',
}

# Of these, the ones English calls by another name.
EXONYMS = {1159151263, 1159151579}
# Natural Earth's own NAME is local, dated or misspelt here: what English says instead, by the chart's name.
ENGLISH = {'Kopenhag': 'Copenhagen', 'Mekke': 'Mecca', 'Karağandı': 'Karaganda', 'Bingazi': 'Benghazi', 'Arhangelsk': 'Arkhangelsk',
           'Rostov-na-Donu': 'Rostov-on-Don', 'Nürnberg': 'Nuremberg', 'Göteborg': 'Gothenburg'}
# ... and here the chart's name is the English one already.
SAME = {"Andorra la Vella", "Banjarmasin", "Bogotá", "Fort Worth", "Howrah", "Huai'an", "Jingmen", "Lu'an", "Ma'anshan", "Mudanjiang",
        "Nashik", "Ndélé", "Nezahualcóyotl", "Port of Spain", "Prayagraj", "Sebha", "Shenyang", "Solapur", "St. John's", "Tai'an",
        "Visakhapatnam", "Xi'an"}

# Some NAME_TR values use a nearby district (Wuzhong for Suzhou), a
# historical name (Barrow for Utqiaġvik) or a typo (Haumbo for Huambo).
USE_LOCAL = {1159149145, 1159150549, 1159151131, 1159151381, 1159151473, 1159151543}


def chart_name(record, rank):
    key = record['ne_id']
    native = record['name']
    name = native
    if rank <= 3 and key not in USE_LOCAL:
        tr = record['name_tr']
        # Avoid stripping accents when the spelling is otherwise identical.
        plain = ''.join(c for c in unicodedata.normalize('NFD', native) if not unicodedata.combining(c))
        if tr and tr != plain:
            name = tr
    return ' '.join(NAMES.get(key, name).split())


def english_name(record, name):
    """What the English page shows where the chart's own name is Turkish: Natural Earth's NAME (London, Rome, Bucharest)."""
    key = record['ne_id']
    if name in SAME or key in NAMES and key not in EXONYMS:
        return None
    native = ENGLISH.get(name) or ' '.join(record['name'].split())
    return native if native != name else None


# A review of this edition found the DBF point closer to the actual
# urban centre for these features. Both sources are Natural Earth.
ATTRIBUTE_POINT = {
    1159123519, 1159146011, 1159147049, 1159147083, 1159149185,
    1159149241, 1159149921, 1159149953, 1159150007, 1159150025,
    1159150983, 1159151217, 1159151381, 1159151401, 1159151559,
}
# Neither point is reliable for these municipalities in v5.1.2.
UNRESOLVED = {1159116103, 1159117825, 1159131711, 1159136967, 1159139607, 1159145903}


def collect(places):
    cells = defaultdict(list)
    with shapefile.Reader(str(places)) as reader:
        for entry in reader.iterShapeRecords():
            record = {k.lower(): v for k, v in entry.record.as_dict().items()}
            if record['featurecla'] in ('Scientific station', 'Meteorological Station', 'Historic place'):
                continue
            # The DBF latitude/longitude can refer to an older survey.
            # The actual point geometry includes the corrected positions.
            lon, lat = entry.shape.points[0]
            key = record['ne_id']
            if key in UNRESOLVED:
                continue
            if key in ATTRIBUTE_POINT:
                lon, lat = record['longitude'], record['latitude']
            rank = record['scalerank']
            if record['adm0cap'] or record['pop_max'] >= 1000000:
                rank = min(3, rank)
            elif record['pop_max'] >= 250000:
                rank = min(5, rank)
            name = chart_name(record, rank)
            if not name or not (-180 <= lon < 180 and -90 <= lat < 90):
                raise ValueError(f'Invalid point {key}')
            # Pick the cell from the stored values. Rounding can move a point
            # across a 5-degree meridian or parallel at the edge of the view.
            x, y = round(lon * 100000), round(lat * 100000)
            cell = x // 500000 + 36 + (y // 500000 + 18) * 72
            english = english_name(record, name)
            cells[cell].append([rank, x, y, name] + ([english] if english else []))
    return cells


def write(places, path):
    cells = collect(places)
    with path.open('w', encoding='utf-8', newline='\n') as out:
        out.write('// Generated by tools/geo/world/chart-cities.py. Natural Earth 1:10m populated places, v5.1.2.\n')
        out.write('// Each 5 degree cell contains [priority, longitude E5, latitude E5, name, English name where it differs].\n')
        out.write('export const cells = {\n')
        for cell in sorted(cells):
            data = json.dumps(sorted(cells[cell]), separators=(',',':'), ensure_ascii=False)
            out.write(f'  {cell}:{data},\n')
        out.write('};\n')
    print(sum(map(len, cells.values())), 'towns in', len(cells), 'cells')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('places', type=Path)
    parser.add_argument('--output', type=Path, default=OUT)
    args = parser.parse_args()
    write(args.places, args.output)
