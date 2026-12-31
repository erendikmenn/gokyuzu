"""List every z14 tile around chosen cities and along their airport approaches.

    python metro_plan.py AREAS.json WORLD_AIRPORTS OUTPUT.json

AREAS is an ordered list of {"name", "lat", "lon", "km", "airports": [ICAO...]}.
The output is a city_packages.py plan with one radius 0 entry per tile, so the
selection is a true circle plus corridors instead of a square of tiles.
"""
import argparse
import json
import math
from pathlib import Path

import city_packages as cp

FIELD_KM = 6
FINAL_KM = 20
SIDE_KM = 3


def offset(lat, lon, east, north):
    return lat+north/111.195, (lon+east/(111.195*math.cos(math.radians(lat)))+180) % 360-180


def centre(x, y):
    w, s, e, n = cp.tilebox(x, y)
    return (s+n)/2, (w+e)/2


def around(lat, lon, km):
    """Tiles whose centre is within km. The tile under the point always counts."""
    x, y = cp.grid(lat, lon)
    # Mercator tiles shrink towards the pole. Size the search by the far edge.
    side = 40075.017/cp.N*math.cos(math.radians(min(84.95, abs(lat)+km/111.195)))
    reach = math.ceil(km/side)+1
    tiles = {(x, y)}
    for i in range(-reach, reach+1):
        for j in range(max(0, y-reach), min(cp.N-1, y+reach)+1):
            a = (x+i) % cp.N
            la, lo = centre(a, j)
            if abs(la) > 84.95:
                continue
            east = ((lo-lon+180) % 360-180)*111.195*math.cos(math.radians((la+lat)/2))
            if math.hypot(east, (la-lat)*111.195) <= km:
                tiles.add((a, j))
    return tiles


def approaches(field):
    """Both finals of every located runway, with some room for the base turn."""
    tiles = around(field['lat'], field['lon'], FIELD_KM)
    for strip in field['runways']:
        if not strip.get('a') or not strip.get('b'):
            continue
        for near, far in ((strip['a'], strip['b']), (strip['b'], strip['a'])):
            north = near['lat']-far['lat']
            east = ((near['lon']-far['lon']+180) % 360-180)*math.cos(math.radians(near['lat']))
            size = math.hypot(east, north)
            if not size:
                continue
            for km in range(0, FINAL_KM+1):
                point = offset(near['lat'], near['lon'], east/size*km, north/size*km)
                tiles |= around(*point, SIDE_KM)
    return tiles


def by_code(airports):
    """ICAO code first. The OurAirports id only where no field owns it as a code."""
    known = {a['id']: a for a in airports}
    known.update({a['icao']: a for a in airports if a.get('icao')})
    return known


def plan(areas, fields):
    result, seen = [], set()
    for area in areas:
        tiles = around(area['lat'], area['lon'], area['km'])
        for code in area.get('airports', ()):
            if code not in fields:
                raise ValueError('Unknown airport or no located runway: '+code)
            tiles |= approaches(fields[code])
        x, y = cp.grid(area['lat'], area['lon'])
        def rank(t):
            across = (t[0]-x+cp.N//2) % cp.N-cp.N//2
            return across**2+(t[1]-y)**2, t
        for a, b in sorted(tiles-seen, key=rank):
            lat, lon = centre(a, b)
            result.append(dict(name=area['name'], lat=lat, lon=lon, radius=0))
        seen |= tiles
    return result


if __name__ == '__main__':
    from city_plan import airport_fields
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('areas', type=Path)
    parser.add_argument('airports', type=Path, help='Existing world-airports folder')
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    sites = plan(json.loads(args.areas.read_bytes()), by_code(airport_fields(args.airports)))
    args.output.write_text(json.dumps(sites, ensure_ascii=False))
    print('tiles', len(sites))
