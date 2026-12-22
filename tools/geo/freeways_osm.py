"""The Bay Area's elevated freeways → blender/landmarks/freeways.json (for blender/landmarks/freeways.py).

  python tools/geo/freeways_osm.py extract <norcal.osm.pbf>      once: freeways and their ramps -> data/sf/cache/freeways_osm.json
  node tools/geo/ground_at.mjs data/sf/cache/freeways_osm.json   the terrain under every point
  python tools/geo/freeways_osm.py

Lines, lanes and layers: OpenStreetMap ((c) contributors, ODbL). Deck heights are not in the data: every bridge deck is
put CLEAR metres above the ground per layer, ramps down to where the road is on the ground again at no more than SLOPE.
"""
import heapq
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..', '..')
RAW = os.path.join(ROOT, 'data', 'sf', 'cache', 'freeways_osm.json')
BOX = (-13500, -30500, 17500, 6500)
CLEAR, SLOPE, STEEP, STEP = 6.6, 0.05, 0.07, 18.0


def extract(pbf):
    import osmium
    from geo import lonlat_to_local
    ways = []
    fp = osmium.FileProcessor(pbf, osmium.osm.NODE | osmium.osm.WAY).with_locations().with_filter(osmium.filter.KeyFilter('highway'))
    for o in fp:
        if not o.is_way() or o.tags.get('highway') not in ('motorway', 'motorway_link', 'trunk', 'trunk_link'):
            continue
        n = [q for q in o.nodes if q.location.valid()]
        P = [lonlat_to_local(q.lon, q.lat)[:2] for q in n]
        if len(P) < 2 or not any(BOX[0] < x < BOX[2] and BOX[1] < z < BOX[3] for x, z in P):
            continue
        t = {k: o.tags[k] for k in ('highway', 'lanes', 'bridge', 'layer', 'name', 'ref', 'tunnel', 'bridge:name') if k in o.tags}
        ways.append(dict(id=o.id, t=t, n=[q.ref for q in n], p=[[round(float(x), 2), round(float(z), 2)] for x, z in P]))
    json.dump(ways, open(RAW, 'w'), separators=(',', ':'))
    km = lambda f: round(sum(sum(math.dist(a, b) for a, b in zip(w['p'], w['p'][1:])) for w in ways if f(w)) / 1000, 1)
    print(len(ways), 'ways', km(lambda w: True), 'km,', km(lambda w: w['t'].get('bridge', 'no') != 'no'), 'km on bridges')


def modelled():
    """Whether a point lies on the Golden Gate or Bay Bridge models (their decks' collision boxes)."""
    R = []
    for lid in ('golden_gate', 'bay_bridge_west', 'bay_bridge_east'):
        d = json.load(open(os.path.join(ROOT, 'assets', 'sf', 'landmarks', f'{lid}.json')))
        c, s = math.cos(d['heading']), math.sin(d['heading'])
        for b in d['collision']:
            if b['t'] != 'box' or b['h'][2] < 8:
                continue
            x, z = b['c'][0], b['c'][2]
            R.append((d['origin']['x'] + x * c - z * s, d['origin']['z'] + x * s + z * c, d['heading'] - b.get('yaw', 0), b['h'][0] + 9, b['h'][2] + 9))

    def on(x, z):
        for cx, cz, h, hx, hz in R:
            dx, dz = x - cx, z - cz
            if abs(dx) + abs(dz) < 400 and abs(dx * math.cos(h) + dz * math.sin(h)) < hx and abs(-dx * math.sin(h) + dz * math.cos(h)) < hz:
                return True
        return False
    return on


def build():
    W = [w for w in json.load(open(RAW)) if 'tunnel' not in w['t']]
    on = modelled()
    inside = lambda q: BOX[0] < q[0] < BOX[2] and BOX[1] < q[1] < BOX[3]
    up = lambda w: w['t'].get('bridge', 'no') != 'no'
    # the ground's height where a road is on the ground, then outwards along the bridges at SLOPE (Dijkstra)
    H, Q, E = {}, [], {}
    for w in W:
        layer = max(1, int(float(w['t'].get('layer', 1)))) if up(w) else 0
        w['layer'], w['keep'] = layer, up(w) and all(map(inside, w['p'])) and not any(on(*q) for q in w['p'])
        if not up(w):
            for n, g in zip(w['n'], w['g']):
                Q.append((g + 0.25, n))
            continue
        for a, b, p, q in zip(w['n'], w['n'][1:], w['p'], w['p'][1:]):
            d = math.dist(p, q) * SLOPE
            E.setdefault(a, []).append((b, d))
            E.setdefault(b, []).append((a, d))
    heapq.heapify(Q)
    while Q:
        h, n = heapq.heappop(Q)
        if n in H:
            continue
        H[n] = h
        for m, d in E.get(n, ()):
            if m not in H:
                heapq.heappush(Q, (h + d, m))
    top = {}
    for w in W:
        if w['layer']:
            for n, g in zip(w['n'], w['g']):
                top[n] = max(top.get(n, -1e9), min(H.get(n, 1e9), g + CLEAR * w['layer']), g + 0.5)
    link, dirs = {}, {}
    for w in W:
        if w['layer']:
            for i, n in enumerate(w['n']):
                for j in (i - 1, i + 1):
                    if 0 <= j < len(w['n']):
                        link.setdefault(n, set()).add(w['n'][j])
                        a, b = (w['p'][i], w['p'][j]) if j > i else (w['p'][j], w['p'][i])
                        L = math.dist(a, b) or 1
                        v = dirs.setdefault(n, [0, 0])
                        v[0] += (b[0] - a[0]) / L
                        v[1] += (b[1] - a[1]) / L
    low = {n: g for w in W for n, g in zip(w['n'], w['g'])}
    ends = {n for w in W if not w['layer'] for n in w['n']}
    for _ in range(12):                                                      # even out the steps between the layers
        top = {n: h if n in ends else max(low[n] + 0.5, 0.5 * h + 0.5 * sum(top[m] for m in link[n]) / len(link[n])) for n, h in top.items()}
    far = {}
    for a, L in E.items():
        for m, d in L:
            far.setdefault(a, []).append((m, d / SLOPE * STEEP))
    Q = [(-h, n) for n, h in top.items() if n not in ends]                   # no deck falls faster than STEEP
    heapq.heapify(Q)
    while Q:
        h, n = heapq.heappop(Q)
        if -h < top[n] - 1e-6:
            continue
        for m, d in far.get(n, ()):
            if m not in ends and top[m] < -h - d:
                top[m] = -h - d
                heapq.heappush(Q, (h + d, m))
    out = []
    for w in W:
        if not w['keep']:
            continue
        n = int(w['t'].get('lanes', '').split(';')[0] or 0) or (4 if w['t']['highway'] == 'motorway' else 1)
        pts, last = [], None
        for i, (p, k, g) in enumerate(zip(w['p'], w['n'], w['g'])):
            if i:
                m = max(1, round(math.dist(p, w['p'][i - 1]) / STEP))
                for s in range(1, m):
                    t = s / m
                    a, b = w['p'][i - 1], p
                    pts.append([round(a[0] + (b[0] - a[0]) * t, 1), round(a[1] + (b[1] - a[1]) * t, 1), round(last[0] + (top[k] - last[0]) * t, 2), round(last[1] + (g - last[1]) * t, 1), 0, 0])
            v = dirs[k] if i in (0, len(w['p']) - 1) else [0, 0]
            L = math.hypot(*v) or 1
            pts.append([*(round(c, 1) for c in p), round(top[k], 2), round(g, 1), round(v[0] / L, 3), round(v[1] / L, 3)])
            last = (top[k], g)
        out.append(dict(n=n, link='link' in w['t']['highway'], w=round((3.6 if n > 1 else 4.4) * n + (3.2 if n > 1 else 2.6), 1), ref=w['t'].get('ref', ''), p=pts))
    dst = os.path.join(ROOT, 'blender', 'landmarks', 'freeways.json')
    with open(dst + '.new', 'w') as f:
        f.write('{"note":"tools/geo/freeways_osm.py. Lines and lanes: (c) OpenStreetMap contributors, ODbL; heights estimated. p: x, z, deck, ground, direction at a joint","decks":[\n' + ',\n'.join(json.dumps(d, separators=(',', ':')) for d in out) + '\n]}\n')
    os.replace(dst + '.new', dst)
    L = sum(math.dist(a[:2], b[:2]) for d in out for a, b in zip(d['p'], d['p'][1:]))
    hs = sorted(q[2] - q[3] for d in out for q in d['p'])
    grade = sorted(abs(b[2] - a[2]) / (math.dist(a[:2], b[:2]) or 1) for d in out for a, b in zip(d['p'], d['p'][1:]) if math.dist(a[:2], b[:2]) > 5)
    print(len(out), 'decks', round(L / 1000, 1), 'km,', sum(len(d['p']) for d in out), 'points,', os.path.getsize(dst) // 1024, 'KB; above ground median', hs[len(hs) // 2], '95 %', hs[int(len(hs) * .95)], 'max', hs[-1], '; grade 95 %', round(grade[int(len(grade) * .95)], 3), 'max', round(grade[-1], 3))


if __name__ == '__main__':
    if sys.argv[1:2] == ['extract']:
        extract(sys.argv[2])
    else:
        build()
