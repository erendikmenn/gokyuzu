"""Make a global city and airfield priority list from Natural Earth, Turkish towns and OurAirports."""
import argparse
import json
from pathlib import Path

from airfield_aip import reviewed_runways

ROOT = Path(__file__).resolve().parents[3]


def airport_fields(airports):
    catalog = json.loads((airports/'manifest.json').read_bytes())
    fields = []
    for file in sorted((airports/catalog['revision']/'tiles').glob('*.json')):
        for a in json.loads(file.read_bytes()):
            if a['type'] not in ('large_airport', 'medium_airport', 'small_airport'):
                continue
            runways = reviewed_runways(a, catalog['revision'])
            strips = [r['lengthM'] or 0 for r in runways if r['geometry']=='precise']
            if strips:
                fields.append({**a, 'runways': runways, 'strip': max(strips), 'strips': len(strips)})
    fields.sort(key=lambda a: (a['type'], -a['strips'], -a['strip'], a['id']))
    return fields


def locations(places, airports):
    import shapefile
    with shapefile.Reader(str(places)) as reader:
        cities = [r.as_dict() for r in reader.iterRecords()]
    cities.sort(key=lambda c: (-c['pop_max'], c['ne_id']))
    fields = airport_fields(airports)
    result, seen = [], set()

    def add(lat, lon, kind, name, country, radius):
        if not -84.95 <= lat <= 84.95:
            return
        key = (round(lat, 4), round(lon, 4), kind)
        if key in seen:
            return
        seen.add(key)
        result.append(dict(lat=lat, lon=lon, kind=kind, name=name, country=country, radius=radius))

    def city(c, r=1):
        add(c['latitude'], c['longitude'], 'city', c['name'], c['iso_a2'], r)

    def air(a, r=1):
        add(a['lat'], a['lon'], 'airport', a['id'], a['country'], r)

    for t in json.loads((ROOT/'data/tr/towns.json').read_bytes())['towns']:
        add(t['lat'], t['lon'], 'town', t['name'], 'TR', 2 if t['radius']>=12000 else 1)
    for a in fields:
        if a['country']=='TR' and a['type']!='small_airport':
            air(a)
    for c in cities:
        if c['worldcity'] or c['pop_max'] >= 6_000_000:
            city(c)
    for a in fields:
        if a['type']=='large_airport' and a['strips']>=3 and a['strip']>=3200:
            air(a)
    for c in cities:
        if c['adm0cap'] or c['pop_max']>=2_000_000:
            city(c)
    for a in fields:
        if a['type']=='large_airport':
            air(a)
    for c in cities:
        city(c)
    for a in fields:
        air(a)
    return result


def pilot_plan(sites, districts, limit):
    """Beyond the first districts, prioritize airfield centres for touchdown detail."""
    if not 0 <= districts <= limit:
        raise ValueError('Invalid district or site count')
    chosen = []
    for i, site in enumerate(sites):
        if site['country'] == 'TR' or site['kind'] == 'town' or i < districts:
            chosen.append(site)
        elif site['kind'] == 'airport' and len(chosen) < limit:
            chosen.append({**site, 'radius': 0})
    return chosen


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('places', type=Path, help='Natural Earth 1:10m populated places simple ZIP')
    parser.add_argument('airports', type=Path, help='Existing world-airports folder')
    parser.add_argument('output', type=Path)
    parser.add_argument('--pilot', nargs=2, type=int, metavar=('DISTRICTS', 'SITES'),
                        help='Keep domestic towns and fields, top districts and extra airfields')
    args = parser.parse_args()
    sites = locations(args.places, args.airports)
    if args.pilot:
        sites = pilot_plan(sites, *args.pilot)
    args.output.write_text(json.dumps(sites, ensure_ascii=False))
