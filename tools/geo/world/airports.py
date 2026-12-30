"""Read the local OurAirports snapshot for the experimental world. Run directly for an airport-only audit."""
import csv
import math
import re
from collections import Counter
from pathlib import Path

CACHE = Path(__file__).resolve().parents[3] / '.cache'
INPUT = CACHE / 'world-input'
AIRPORT_COLUMNS = 'id ident type name latitude_deg longitude_deg elevation_ft iso_country icao_code iata_code'
OPEN_TYPES = {'large_airport', 'medium_airport', 'small_airport', 'heliport', 'seaplane_base', 'balloonport'}
# Some records still have an open type, with an explicit status tag in the name. Avoid matching ordinary place names.
STATUS = {
    'markedClosed': {'closed', 'closed indefinitely', 'disused', 'abandoned'},
    'markedDuplicate': {'duplicate', '?duplicate?', 'misplaced duplicate?'},
    'markedInvalid': {'delete', 'bogus'},
    'underConstruction': {'under construction'},
}


def rows(path, columns):
    """Reject schema drift and broken quoting. A short row is a bad record, never a set of zeroes."""
    with path.open(encoding='utf-8-sig', newline='') as stream:
        reader = csv.DictReader(stream, strict=True)
        keys = reader.fieldnames or []
        missing = set(columns.split()) - set(keys)
        if missing or len(set(keys)) != len(keys):
            raise ValueError(f'{path.name}: invalid header, missing {sorted(missing)}')
        for row in reader:
            yield None if None in row or None in row.values() else row


def code(value, pattern):
    value = (value or '').strip().upper()
    return value if re.fullmatch(pattern, value) else None


def number(value, low, high):
    try:
        n = float(value)
    except (TypeError, ValueError):
        return None
    return n if math.isfinite(n) and low <= n <= high else None


def point(row, prefix=''):
    lat = number(row.get(prefix + 'latitude_deg'), -90, 90)
    lon = number(row.get(prefix + 'longitude_deg'), -180, 180)
    if lat is None or lon is None:
        return None
    return dict(lat=lat, lon=-180 if lon == 180 else lon)


def metres(ft):
    return None if ft is None else round(ft * 0.3048, 3)


def airports(records):
    """The public id is ident. Keep the CSV primary key for the runway join, even when ICAO is absent."""
    counts, candidates = Counter(), []
    for row in records:
        counts['rows'] += 1
        if not row:
            counts['malformed'] += 1
            continue
        kind = (row.get('type') or '').strip().lower()
        if kind == 'closed':
            counts['closed'] += 1
            continue
        name = (row.get('name') or '').strip()
        tags = {s.strip().casefold() for s in re.findall(r'[\[(]([^()\[\]]+)[\])]', name)}
        status = next((reason for reason, values in STATUS.items() if tags & values), None)
        if status:
            counts[status] += 1
            continue
        ref = code(row.get('id'), '[1-9][0-9]*')
        ident = code(row.get('ident'), '[A-Z0-9]+(?:-[A-Z0-9]+)*')
        if not ident or not ref or kind not in OPEN_TYPES:
            counts['invalidIdentity'] += 1
            continue
        pos = point(row)
        if not pos:
            counts['invalidPosition'] += 1
            continue
        candidates.append(dict(id=ident, sourceId=ref, type=kind, name=name or None, **pos,
                               elevationM=metres(number(row.get('elevation_ft'), -2000, 30000)),
                               country=code(row.get('iso_country'), '[A-Z]{2}'),
                               icao=code(row.get('icao_code'), '[A-Z]{4}'),
                               iata=code(row.get('iata_code'), '[A-Z]{3}'), runways=[]))

    # Prefer records with codes. Names alone collide often, as do positions shared by airports and pads.
    def preference(f):
        return (not f['icao'], not f['iata'], not f['name'], f['elevationM'] is None, f['id'], f['sourceId'])

    fields, ids, sites = {}, set(), set()
    for f in sorted(candidates, key=preference):
        site = (f['type'], f['lat'], f['lon'], (f['name'] or '').casefold())
        if f['sourceId'] in fields or f['id'] in ids or (f['name'] and site in sites):
            counts['duplicate'] += 1
            continue
        fields[f['sourceId']] = f
        ids.add(f['id'])
        sites.add(site)
        counts['kept'] += 1
        for key in ('name', 'country', 'elevationM', 'icao', 'iata'):
            if f[key] is None:
                counts['missing_' + key] += 1
    return fields, counts


if __name__ == '__main__':
    print(dict(airports(rows(INPUT / 'airports.csv', AIRPORT_COLUMNS))[1]))
