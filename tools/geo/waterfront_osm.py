"""Piers, marinas and museum ships of the San Francisco map from OpenStreetMap -> data/sf/cache/waterfront_osm.json.

  python tools/geo/waterfront_osm.py <norcal.osm.pbf>      ((c) OpenStreetMap contributors, ODbL)
Then: node tools/geo/waterfront_layout.mjs    (docks, boats, berths -> blender/landmarks/waterfront.json)
      Blender -b -P blender/landmarks/waterfront.py
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
OUT = os.path.join(HERE, '..', '..', 'data', 'sf', 'cache', 'waterfront_osm.json')


def main(pbf):
    import osmium
    from geo import REGION, lonlat_to_local
    lon0, lat0, lon1, lat1 = REGION['bboxLonLat']
    out = {'piers': [], 'marinas': [], 'ships': []}
    keys = osmium.filter.KeyFilter('man_made', 'leisure', 'building', 'historic')   # (in C++: the untagged nodes never reach Python)
    for o in osmium.FileProcessor(pbf, osmium.osm.NODE | osmium.osm.WAY).with_locations().with_filter(keys):
        if not o.is_way():
            continue
        t = o.tags
        kind = 'ships' if t.get('building') == 'ship' or t.get('historic') == 'ship' else 'marinas' if t.get('leisure') == 'marina' else 'piers' if t.get('man_made') == 'pier' else None
        if not kind:
            continue
        pts = [lonlat_to_local(n.lon, n.lat) for n in o.nodes if n.location.valid() and lon0 <= n.lon <= lon1 and lat0 <= n.lat <= lat1]
        if len(pts) > 1:
            out[kind].append({'id': o.id, 'name': t.get('name', ''), 'floating': t.get('floating') == 'yes', 'pts': [[round(x, 2), round(z, 2)] for x, z in pts]})
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    json.dump(out, open(OUT, 'w'), separators=(',', ':'))
    print({k: len(v) for k, v in out.items()}, OUT)


if __name__ == '__main__':
    main(sys.argv[1])
