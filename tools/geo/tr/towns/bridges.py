"""Axis, deck ends and ground of the two suspension bridges → data/tr/bridges.json (for blender/landmarks_tr/bridges.py).

Axis: the carriageways of the motorway in OpenStreetMap (© OpenStreetMap contributors, ODbL). Middle: the published spans laid on
the mapped bridge between the two shores (tower outlines where OSM has them). Ground: the map's own height tiles.
"""
import json
import math

import numpy as np
from shapely import LineString

from townlib import DATA, TOWNS, local
from extract import read
import city_ist as city
import ground

# name in OSM, name in the game, half length of the suspended deck, length of the viaduct at the western end. 1915: 365 m on the
# European and 680 m on the Asian shore (COWI in e-mosty 02/2022; Structurae)
BRIDGES = {
    'osmangazi': ('Osmangazi Köprüsü', 'Osmangazi Köprüsü', 775+566, None),
    'canakkale1915': ('1915 Çanakkale Köprüsü', '1915 Çanakkale Köprüsü', 1011.5+770, 365),
}
# Approach viaduct that OSM draws as a plain road: carriageways, length. Osmangazi south: 1378.92 m on 11 steel piers (Nurol, builder
# of the viaduct: World of Nurol 27, p. 15)
APPROACH = {'osmangazi': (('w546540482', 'w618599082'), 1378.92)}


def approach(key, o, axis, a0):
    """[[s, offset to the right]] of the road in front of the western end, from the middle outwards."""
    if key not in APPROACH:
        return []
    ids, length = APPROACH[key]
    right = np.array([-axis[1], axis[0]])
    sides = []
    for oid, _, pts, _ in read(key):
        if oid in ids:
            p = np.array(city.proj(pts))-o
            p = np.stack([p @ axis, p @ right], 1)
            p = p if p[0, 0] > p[-1, 0] else p[::-1]
            line = LineString(p)
            sides.append(np.array([line.interpolate(v).coords[0] for v in np.linspace(0, min(length, line.length), 36)]))
    mid = sum(sides)/len(sides)
    mid[:, 1] *= np.clip((a0-mid[:, 0])/200+.0, 0, 1)      # the suspended deck lies on the axis
    return [[round(float(u), 1), round(float(v), 2)] for u, v in mid]


def main():
    out = {}
    for key, (word, name, half, viaduct) in BRIDGES.items():
        deck = [(oid, np.array(city.proj(pts))) for oid, t, pts, _ in read(key)
                if t.get('highway') == 'motorway' and t.get('bridge') not in (None, 'no') and t.get('name') == word]
        p = np.concatenate([q for _, q in deck])
        # the suspended part is straight, the viaducts may bend: fit the axis to the middle
        centre = np.array(local(TOWNS[key]['lon'], TOWNS[key]['lat']))
        near = p[np.hypot(*(p-centre).T) < half]
        near = near if len(near) > 3 else p
        ends = np.array([q[[0, -1]] for _, q in deck]).reshape(-1, 2)
        axis = np.linalg.svd(near-near.mean(0))[2][0]
        axis *= 1 if axis[0] > 0 else -1
        mean = near.mean(0)
        along = (ends-mean) @ axis
        a0, a1 = along.min(), along.max()
        s = np.arange(a0-300, a1+300, 10.)
        height = np.array([ground.height(*(mean+axis*v)) for v in s])
        wet = np.flatnonzero(np.abs(height) < .05)
        runs = np.split(wet, np.flatnonzero(np.diff(wet) > 1)+1)
        water = max(runs, key=len)
        shore = s[water[0]], s[water[-1]]
        middle = a0+viaduct+half if viaduct else sum(shore)/2
        o = mean+axis*middle
        print(key, len(deck), 'carriageways', round(a1-a0), 'm, water', *np.round(np.array(shore)-middle), 'middle off the middle of the water', round(middle-sum(shore)/2),
              'off axis', np.round(np.abs((p-mean) @ np.array([-axis[1], axis[0]])).max(), 1))
        bend = approach(key, o, axis, a0-middle)
        if bend:
            a0 = middle+bend[-1][0]
            q = np.array(bend[::-1])
            s = np.arange(a0-60, a1+300, 10.)
            off = np.interp(s-middle, q[:, 0], q[:, 1])
            right = np.array([-axis[1], axis[0]])
            height = np.array([ground.height(*(mean+axis*v+right*w)) for v, w in zip(s, off)])
        out[key] = dict(name=name, osm=[w for w, _ in deck]+list(APPROACH.get(key, ((),))[0]), x=round(float(o[0]), 2), z=round(float(o[1]), 2),
                        heading=round(math.atan2(axis[0], -axis[1]), 6), s0=round(float(a0-middle), 1), s1=round(float(a1-middle), 1), bend=bend[::-1],
                        ground=[[round(float(v-middle), 1), round(float(h), 1)] for v, h in zip(s, height)])
    note = 'Suspension bridges of map tr: middle of the main span (grid x, z), heading of the axis (rad from north), deck ends, ground along the bridge, offset of a bent approach [s, metres to the right]. Made by tools/geo/tr/towns/bridges.py. © OpenStreetMap contributors, ODbL.'
    (DATA/'bridges.json').write_text(json.dumps(dict(version=1, note=note, bridges=out), ensure_ascii=False, indent=1).replace('\n     ', ' ').replace('\n    ]', ']')+'\n')


if __name__ == '__main__':
    main()
