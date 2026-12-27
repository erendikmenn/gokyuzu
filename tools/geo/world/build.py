"""Build the opt-in world airport directory from .cache/world-input, entirely offline."""
from collections import Counter, defaultdict
from hashlib import sha256
import json

from airports import AIRPORT_COLUMNS, CACHE, INPUT, airports, rows
from runways import RUNWAY_COLUMNS, attach_runways

OUTPUT = CACHE / 'world-airports'
STEP = 4
ORDER = ('large_airport', 'medium_airport', 'small_airport', 'seaplane_base', 'heliport', 'balloonport')


def tile_id(field):
    x = int((field['lon'] + 180) // STEP)
    y = min(180 // STEP - 1, int((field['lat'] + 90) // STEP))
    return y * (360 // STEP) + x


def encode(data):
    return json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(',', ':'), sort_keys=True).encode()


def directory(fields):
    """One sparse grid, shared across borders. Each code or name points into a tile by id."""
    tiles, countries = defaultdict(list), defaultdict(set)
    codes, names = defaultdict(list), []
    for f in sorted(fields.values(), key=lambda a: (ORDER.index(a['type']), a['id'])):
        key = tile_id(f)
        tiles[key].append(f)
        if f['country']:
            countries[f['country']].add(key)
        ref = [f['id'], f['country'], key]
        if f['name']:
            names.append([f['name'], *ref])
        # Real IATA/ICAO matches precede unrelated local idents with the same spelling.
        for value in dict.fromkeys((f['icao'], f['iata'], f['id'])):
            if value:
                codes[value[0]].append([value, *ref, int(value not in (f['icao'], f['iata']))])
    files = {f'tiles/{key}.json': encode(tile) for key, tile in tiles.items()}
    files.update({f'codes/{letter}.json': encode(bucket) for letter, bucket in codes.items()})
    files['names.json'] = encode(names)
    index = dict(tileDegrees=STEP, tiles={key: len(tile) for key, tile in tiles.items()},
                 countries={country: sorted(keys) for country, keys in countries.items()}, codes=sorted(codes))
    return index, files


def fingerprint(path):
    data = path.read_bytes()
    return dict(bytes=len(data), sha256=sha256(data).hexdigest())


def build(source=INPUT, out=OUTPUT):
    inputs = {name: fingerprint(source / name) for name in ('airports.csv', 'runways.csv')}
    fields, counts = airports(rows(source / 'airports.csv', AIRPORT_COLUMNS))
    strips = attach_runways(fields, rows(source / 'runways.csv', RUNWAY_COLUMNS))
    if not fields or not strips['rows']:
        raise ValueError('Empty airport or runway input')
    if any(fingerprint(source / name) != digest for name, digest in inputs.items()):
        raise ValueError('Input changed during conversion')
    index, files = directory(fields)
    provenance = dict(source='OurAirports', url='https://ourairports.com/data/', license='Public domain',
                      attribution='OurAirports contributors', inputs=inputs)
    stats = dict(airports=counts, runways=strips, types=Counter(f['type'] for f in fields.values()))
    # Switch the manifest last so a reader never mixes old and new tiles during a rebuild.
    digest = sha256()
    for name, data in sorted(files.items()):
        digest.update(name.encode())
        digest.update(sha256(data).digest())
    revision = digest.hexdigest()
    manifest = dict(schema=1, revision=revision, provenance=provenance, stats=stats, **index)
    for name, data in files.items():
        path = out / revision / name
        path.parent.mkdir(parents=True, exist_ok=True)
        if not path.exists() or path.read_bytes() != data:
            path.write_bytes(data)
    temp = out / 'manifest.json.part'
    temp.write_bytes(encode(manifest))
    temp.replace(out / 'manifest.json')
    return manifest


if __name__ == '__main__':
    result = build()
    print(OUTPUT.name, result['revision'], len(result['tiles']), 'tiles')
    print(json.dumps(result['stats'], sort_keys=True, indent=2))
