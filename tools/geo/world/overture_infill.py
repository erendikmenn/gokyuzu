"""Fill the sparse centres of old towns with outlines from Overture Maps.

Offline inputs: a GeoJSON download of Overture's building theme, the rows of
the tiles it covers (tile-rows.mjs) and the archive, which is only read. Only
outlines that Overture did not take from OpenStreetMap are added, by the rules
of footprint_infill.py: existing features and their IDs are authoritative.

These outlines have no height. The surveyed storeys of the neighbours give
one, never more than five storeys, so a guess cannot become a tower.

  overture_infill.py ROWS.json OUT --archive MAP... --places TOWN.geojson...
"""
from collections import Counter, defaultdict
import argparse
import math
from pathlib import Path

import numpy as np
import orjson
import shapely as geo

import footprint_infill as fi

CREDIT = 'Overture Maps Foundation'
LICENSE = 'ODbL-1.0'
SOURCES = {'Google Open Buildings', 'Microsoft ML Buildings'}
STOREY = 3.2
FLOORS = (2, 5)
GRID = 16
PARKS = {'park', 'recreation_ground', 'golf_course'}
SURE = 750


def outlines(path):
    """Outlines to add with their confidence, and the storeys that are known."""
    records, storeys, stats = defaultdict(list), [], Counter()
    for f in orjson.loads(Path(path).read_bytes())['features']:
        p, g = f['properties'], f['geometry']
        source = (p.get('sources') or [{}])[0]
        rings = g['coordinates'] if g['type'] == 'Polygon' else None
        floors = p.get('num_floors')
        if floors and 1 <= floors <= 60:
            at = g['coordinates'][0][0] if rings else g['coordinates'][0][0][0]
            storeys.append((at[0], at[1], floors))
        if source.get('dataset') not in SOURCES or p.get('is_underground'):
            stats['other'] += 1
            continue
        if not rings or len(rings) != 1:
            stats['nonSimple'] += 1
            continue
        score = source.get('confidence')
        if score is None:
            score = .75
        elif score < .65:
            stats['lowConfidence'] += 1
            continue
        row = fi.project([q[:2] for q in rings[0]])
        if not row:
            stats['invalid'] += 1
            continue
        records[row[0]].append([round(score*1000), 0, row[1]])
        stats['outlines'] += 1
    return records, storeys, stats


def usual(storeys, lon, lat, least=12):
    """Lower and upper quarter of the known storeys around a tile."""
    k = 111200*math.cos(math.radians(lat))
    near = sorted((math.hypot((a-lon)*k, (b-lat)*111200), n) for a, b, n in storeys)
    near = [v for v in near if v[0] < 15000]
    # The nearest ones within 1.5 km. A town with too few is taken as a whole.
    close = [n for d, n in near if d < 1500]
    floors = close if len(close) >= least else [n for _, n in near]
    if len(floors) < least:
        return FLOORS[0], FLOORS[0]+1
    low, middle, high = np.percentile(floors, (25, 50, 75))
    high = min(high, middle+1)
    clamp = lambda n: min(FLOORS[1], max(FLOORS[0], round(float(n))))
    return clamp(low), clamp(high)


def height(points, area, floors, alone=False):
    """Whole metres, the same in every run.

    A house is no taller than about one and a half times its width, and what
    stands alone is a hut or a kiosk.
    """
    low, high = floors
    seed = 0
    for u, v in points:
        seed = (seed*31+u*7+v) & 0xffffffff
    seed = (seed*2654435761 & 0xffffffff)/2**32
    n = 1 if alone else max(1, min(low+int(seed*(high-low+1)), int(math.sqrt(area)/2.2)))
    # 5 is the height of the tiles for "unknown".
    metres = round(n*STOREY+.4)
    return metres if metres != 5 else 4


def outside(records, x, y, clear, unit):
    """Leave the grounds of surveyed monuments as they are."""
    circles = []
    for lon, lat, metres in clear:
        u = ((lon+180)*fi.N/360-x)*fi.EXTENT
        v = ((1-math.asinh(math.tan(math.radians(lat)))/math.pi)*fi.N/2-y)*fi.EXTENT
        circles.append(geo.Point(u, v).buffer(metres/unit))
    return [r for r in records if not any(c.intersects(geo.Polygon(r[2])) for c in circles)]


def parkless(tile, records):
    """Leave out what stands in a park. Images can be older than the park: one
    in Riyadh has the houses of the air base that was there."""
    codec, parks = fi.TileData(b''), []
    for layer in tile.layers:
        if layer.name != 'landcover':
            continue
        for f in layer.features:
            tags = {layer.keys[f.tags[j]]: layer.values[f.tags[j+1]].string_value for j in range(0, len(f.tags), 2)}
            if f.type == 3 and tags.get('subclass') in PARKS:
                shape = geo.geometry.shape(codec.parse_geometry(f.geometry, f.type, fi.EXTENT, True, None))
                parks.append(shape if shape.is_valid else geo.make_valid(shape))
    if not parks or not records:
        return records
    inside = set(geo.STRtree(parks).query([geo.Polygon(r[2]).centroid for r in records], predicate='within')[0].tolist())
    return [r for i, r in enumerate(records) if i not in inside]


def solitary(tile, records, unit, gap=15.):
    """Which outlines have no other building within gap metres."""
    shapes = np.asarray([geo.Polygon(r[2]) for r in records], dtype=object)
    others = fi.vt.tile()
    others.layers.extend(l for l in tile.layers if l.name == 'building')
    known, _ = fi.barriers(others, unit)
    tree = geo.STRtree([*shapes, *known])
    left, right = tree.query(shapes, predicate='dwithin', distance=gap/unit)
    near = np.zeros(len(shapes), dtype=bool)
    near[left[left != right]] = True
    return ~near


def thin(records, unit, capacity):
    """The largest of each part of the tile, so that no quarter stays empty."""
    if len(records) <= capacity:
        return records
    areas = geo.area(np.asarray([geo.Polygon(r[2]) for r in records], dtype=object))
    parts = defaultdict(list)
    for i, r in enumerate(records):
        u = sum(p[0] for p in r[2])/len(r[2])
        v = sum(p[1] for p in r[2])/len(r[2])
        parts[int(u*GRID//fi.EXTENT), int(v*GRID//fi.EXTENT)].append(i)
    keep = []
    for key in sorted(parts):
        ids = sorted(parts[key], key=lambda i: (-areas[i], records[i][2]))
        keep += ids[:len(ids)*capacity//len(records)]
    return [records[i] for i in sorted(keep)]


def covered(tile, unit):
    """Share of the tile below the buildings of the map."""
    layer = fi.vt.tile()
    layer.layers.extend(l for l in tile.layers if l.name == 'building')
    shapes, _ = fi.barriers(layer, unit)
    return geo.union_all(shapes).intersection(geo.box(0, 0, fi.EXTENT, fi.EXTENT)).area/fi.EXTENT**2


def supplement(raw, key, records, floors, capacity, gain=0., clear=()):
    x, y = map(int, key.split('-'))
    unit = (40030228.88/(fi.EXTENT*fi.N))/math.cosh(math.pi*(1-(y+.5)/(fi.N/2)))
    tile = fi.vt.tile.FromString(fi.gzip.decompress(raw))
    layers = [l for l in tile.layers if l.name == 'building']
    if len(layers) > 1:
        raise ValueError('Duplicate building layer')
    open_ground = outside(records, x, y, clear, unit)
    free = parkless(tile, open_ground)
    accepted, stats = fi.select(tile, free, unit, len(free) or 1)
    stats['monument'], stats['park'] = len(records)-len(open_ground), len(open_ground)-len(free)
    # A lone outline that the survey is not sure about is often a tree or a
    # vehicle in a park.
    if accepted:
        alone = solitary(tile, accepted, unit)
        kept = [[*r, bool(a)] for r, a in zip(accepted, alone) if not a or r[0] >= SURE]
        stats['doubtful'] = len(accepted)-len(kept)
        accepted = kept
    chosen = thin(accepted, unit, capacity)
    stats['added'], stats['thinned'] = len(chosen), len(accepted)-len(chosen)
    if not chosen:
        return None, stats
    # A few huts in the fields are not worth another copy of the tile. Where
    # the map is full already, new houses only take places from surveyed ones.
    more, before = sum(geo.Polygon(p).area for _, _, p, _ in chosen)/fi.EXTENT**2, covered(tile, unit)
    if gain and more < max(gain, before/5):
        stats['littleGain'], stats['added'] = len(chosen), 0
        return None, stats
    stats['coverBefore'], stats['coverAdded'] = before, more
    chosen = [[c, height(p, geo.Polygon(p).area*unit*unit, floors, a), p] for c, _, p, a in chosen]
    fi.encode(layers[0] if layers else tile.layers.add(name='building', version=2, extent=fi.EXTENT), chosen, CREDIT)
    out = tile.SerializeToString(deterministic=True)
    if len(out) > 6_000_000:
        raise ValueError('Oversize vector')
    return fi.gzip.compress(out, compresslevel=9, mtime=0), stats


def build(rows, archives, places, out, capacity, gain=0., skip=(), clear=()):
    records, storeys, stats = defaultdict(list), [], Counter()
    for path in places:
        r, s, n = outlines(path)
        for k, v in r.items():
            records[k] += v
        storeys += s
        stats.update(n)
    out.mkdir(parents=True, exist_ok=True)
    buf, offsets, pages, seen = bytearray(), {}, {}, set()

    def flush():
        if offsets:
            part = fi.digest(buf)
            fi.save(out/(part+'.bin'), buf)
            pages.update({k: [part, *v] for k, v in offsets.items()})
            buf.clear()
            offsets.clear()

    for cell in sorted(records):
        key = 'osm/'+cell
        if cell in skip:
            stats['skipped'] += 1
            continue
        if key not in rows:
            stats['noTile'] += len(records[cell])
            continue
        # Two downloads can overlap.
        unique = {tuple(map(tuple, r[2])): r for r in records[cell]}
        h, start, size = rows[key]
        source = next((a/(h+'.bin') for a in archives if (a/(h+'.bin')).exists()), None)
        if source is None:
            raise ValueError('Missing archive block '+h)
        with source.open('rb') as f:
            f.seek(start)
            raw = f.read(size)
        x, y = map(int, cell.split('-'))
        lon = (x+.5)*360/fi.N-180
        lat = math.degrees(math.atan(math.sinh(math.pi*(1-2*(y+.5)/fi.N))))
        floors = usual(storeys, lon, lat)
        extra, counts = supplement(raw, cell, list(unique.values()), floors, capacity, gain, clear)
        stats.update(counts)
        if extra:
            if len(buf)+len(extra) > fi.PAGE:
                flush()
            offsets[key] = [len(buf), len(extra)]
            buf += extra
            stats['tiles'] += 1
            stats['bytesBefore'] += size
            stats['bytes'] += len(extra)
            stats['most'] = max(stats['most'], counts['added'])
    flush()
    for k in ('coverBefore', 'coverAdded'):
        stats[k] = round(100*stats[k]/max(1, stats['tiles']), 2)
    fi.save_json(out/'pages.json', pages)
    fi.save_json(out/'source.json', dict(stats=stats, credit=CREDIT, license=LICENSE, limit=capacity, gain=gain, skip=sorted(skip), clear=clear))
    print(orjson.dumps(stats, option=orjson.OPT_INDENT_2).decode())


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('rows', type=Path)
    ap.add_argument('output', type=Path)
    ap.add_argument('--archive', type=Path, nargs='+', required=True)
    ap.add_argument('--places', type=Path, nargs='+', required=True)
    ap.add_argument('--limit', type=int, default=6400)
    ap.add_argument('--gain', type=float, default=0., 
                    help='least share of a tile that the new outlines cover; also a fifth of what is there')
    ap.add_argument('--skip', nargs='*', default=[], help='tiles that stay as they are, as x-y')
    ap.add_argument('--clear', action='append', default=[], metavar='LON,LAT,METRES',
                    help='grounds without new outlines; write --clear=-7.6,33.6,260, once for each')
    a = ap.parse_args()
    if a.limit < 1:
        raise SystemExit('Invalid limit')
    build(orjson.loads(a.rows.read_bytes()), a.archive, a.places, a.output, a.limit, a.gain, set(a.skip), [tuple(map(float, c.split(','))) for c in a.clear])
