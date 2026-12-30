"""Join OurAirports runway records to airports.py fields. Only located land strips go in runways."""
import math
from collections import Counter

from airports import code, metres, number, point

RUNWAY_COLUMNS = ('id airport_ref airport_ident closed length_ft width_ft surface '
                  'le_ident le_latitude_deg le_longitude_deg le_heading_degT '
                  'he_ident he_latitude_deg he_longitude_deg he_heading_degT')
RADIUS = 6371008.8


def distance(a, b):
    lat, lat2 = math.radians(a['lat']), math.radians(b['lat'])
    half = math.radians(b['lon'] - a['lon']) / 2
    h = math.sin((lat2 - lat) / 2)**2 + math.cos(lat) * math.cos(lat2) * math.sin(half)**2
    return 2 * RADIUS * math.asin(math.sqrt(min(1, h)))


def project(p, heading, length):
    lat, bearing, d = math.radians(p['lat']), math.radians(heading), length / RADIUS
    sin_end = math.sin(lat) * math.cos(d) + math.cos(lat) * math.sin(d) * math.cos(bearing)
    end = math.asin(max(-1, min(1, sin_end)))
    turn = math.atan2(math.sin(bearing) * math.sin(d) * math.cos(lat), math.cos(d) - math.sin(lat) * math.sin(end))
    return dict(lat=math.degrees(end), lon=(p['lon'] + math.degrees(turn) + 180) % 360 - 180)


def locate(row, field, strip):
    """Return a reason for withholding geometry, or attach both ends. Never use a designator as a bearing."""
    a, b = point(row, 'le_'), point(row, 'he_')
    estimated = None
    length = strip['lengthM']
    for p, prefix in ((a, 'le_'), (b, 'he_')):
        if not p and any((row.get(prefix + key) or '').strip() for key in ('latitude_deg', 'longitude_deg')):
            return 'invalidEnd'
    if not a and not b:
        return 'missingEnds'
    if not a or not b:
        here, missing = ('le_', 'he_') if a else ('he_', 'le_')
        heading = number(row.get(here + 'heading_degT'), 0, 360)
        reverse = number(row.get(missing + 'heading_degT'), 0, 360)
        if heading is None or not length or abs((a or b)['lat']) == 90:
            return 'incompleteEnd'
        if reverse is not None and abs((heading - reverse) % 360 - 180) > 5:
            return 'conflictingHeadings'
        end = project(a or b, heading, length)
        estimated = 'b' if a else 'a'
        a, b = a or end, b or end

    if max(distance(field, a), distance(field, b)) > 10000:
        return 'farFromAirport'
    span = distance(a, b)
    if not 10 <= span <= 8000 or (length and abs(span - length) > max(75, length * 0.2)):
        return 'inconsistentLength'
    if not length:
        strip.update(lengthM=round(span, 3), lengthSource='endpoints')
    strip.update(a=a, b=b, geometry='precise')
    if estimated:
        strip.update(geometry='estimated', estimatedEnd=estimated)


def attach_runways(fields, records):
    counts, candidates = Counter(), []
    for row in records:
        counts['rows'] += 1
        if not row:
            counts['malformed'] += 1
            continue
        closed = (row.get('closed') or '').strip()
        if closed != '0':
            counts['closed' if closed == '1' else 'unknownStatus'] += 1
            continue
        field = fields.get((row.get('airport_ref') or '').strip())
        if not field:
            counts['excludedAirport'] += 1
            continue
        rid = code(row.get('id'), '[1-9][0-9]*')
        if not rid or field['id'] != (row.get('airport_ident') or '').strip().upper():
            counts['invalidIdentity'] += 1
            continue
        le, he, surface = ((row.get(k) or '').strip().upper() or None for k in ('le_ident', 'he_ident', 'surface'))
        if field['type'] in ('heliport', 'balloonport') or (le or '').startswith('H'):
            counts['padOrBalloon'] += 1
            continue
        if field['type'] == 'seaplane_base' or surface == 'WAT' or 'WATER' in (surface or ''):
            counts['water'] += 1
            continue
        length = metres(number(row.get('length_ft'), 1, 26247))
        width = metres(number(row.get('width_ft'), 1, 1000))
        strip = dict(id=rid, aIdent=le, bIdent=he, surface=surface, lengthM=length, widthM=width,
                     lengthSource='reported' if length else None, geometry='unknown')
        reason = locate(row, field, strip)
        if reason:
            strip['reason'] = reason
        candidates.append((field, strip))

    # A second listing sometimes swaps the two ends or lacks the coordinates of the first.
    rank = {'precise': 0, 'estimated': 1, 'unknown': 2}
    ids, labels, positions = set(), set(), set()
    for field, strip in sorted(candidates, key=lambda pair: (rank[pair[1]['geometry']], pair[1]['id'])):
        label = pos = None
        if strip['aIdent'] and strip['bIdent']:
            label = (field['id'], *sorted((strip['aIdent'], strip['bIdent'])))
        if 'a' in strip:
            pos = (field['id'], *sorted((p['lat'], p['lon']) for p in (strip['a'], strip['b'])))
        if strip['id'] in ids or (label and label in labels) or (pos and pos in positions):
            counts['duplicate'] += 1
            continue
        ids.add(strip['id'])
        if label:
            labels.add(label)
        if pos:
            positions.add(pos)
        if not strip['widthM']:
            counts['missingWidth'] += 1
        if strip['lengthSource'] != 'reported':
            counts['missingLength'] += 1
        if not strip['surface']:
            counts['missingSurface'] += 1
        counts[strip['geometry']] += 1
        if 'reason' in strip:
            counts[strip['reason']] += 1
            field.setdefault('unlocated', []).append(strip)
        else:
            field['runways'].append(strip)
    counts['airportsWithGeometry'] = sum(bool(f['runways']) for f in fields.values())
    counts['airportsWithoutLandRunway'] = sum(not f['runways'] and not f.get('unlocated') for f in fields.values())
    return counts
