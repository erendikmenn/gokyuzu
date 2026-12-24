"""Windows on İstanbul's towers that stand on a podium, in the shipped near tiles (l0), without baking the city again.

  python tools/geo/city_towers_ist.py [--city assets/ist/city] [--check]      after city_patch_ist.py; writes only the tiles that change

The bake took the podium under a tower for a neighbour with a party wall: every wall above its roof became blank stucco, while from
1.3 km on (l1) the same tower has its windows. A podium is told from a neighbour by its roof: it runs on under the tower. At least
three quarters of the tower must stand on it; a house that only touches the tower or reaches a little into it keeps its party wall
(city_ist.py compute_edges has the same rule for the next bake).
The walls get the façade the rest of the building has, or that of its far block when nothing else is left, with the storeys counted
from the ground, as on its other walls. No vertex moves. A second run finds nothing.
"""
import argparse
from collections import Counter, defaultdict
import json
import os
import sys

import numpy as np
from shapely import STRtree, points, polygons

os.environ.setdefault('GEO_REGION', 'ist')
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from city_tile import read_tile, write_tile  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
TALL, STEP, SHARE = 30., 10., .75            # a tower; how far it rises over the podium; how much of it stands on the podium


def faces(t):
    """Triangle corners in map coordinates, unit normals, areas, building numbers."""
    I = t['I'].reshape(-1, 3)
    P = t['P'].astype(np.float64)+np.array([t['center'][0], 0, t['center'][1]])
    T = P[I]
    n = np.cross(T[:, 1]-T[:, 0], T[:, 2]-T[:, 0])
    m = np.linalg.norm(n, axis=1)
    return I, T, n/np.maximum(m, 1e-9)[:, None], m/2


def buildings(t):
    return np.unique(np.round(t['A']*20).astype(np.int64), axis=0, return_inverse=True)[1].reshape(-1)


class City:
    def __init__(self, folder):
        self.folder = folder
        cells = json.load(open(f'{folder}/atlas/atlas.json'))['layers']
        self.cell = {c['index']: c for c in cells}
        self.blank = [c['index'] for c in cells if c['name'].startswith('blank')]
        self.front = [c['index'] for c in cells if c['kind'] == 'facade' and c['floors'] > 0]
        self.names = sorted(f[:-4] for f in os.listdir(f'{folder}/l0') if f.endswith('.glb'))
        roofs, owner = [], []
        for k, name in enumerate(self.names):
            t = read_tile(f'{folder}/l0/{name}.glb')
            I, T, n, area = faces(t)
            up = (n[:, 1] > .5) & (area > 1e-6)
            roofs.append(T[up])
            owner.append(buildings(t)[I[up, 0]]+k*1000000)
        self.roofs, self.owner = np.concatenate(roofs), np.concatenate(owner)
        self.low, self.high = self.roofs[:, :, 1].min(1), self.roofs[:, :, 1].max(1)
        self.tree = STRtree(polygons(self.roofs[:, :, [0, 2]]))

    def under(self, x, z, y, me):
        """(point, other building) pairs whose roof covers the point at the height y."""
        a, b = self.tree.query(points(x, z), predicate='intersects')
        y = np.broadcast_to(y, len(x))[a]
        ok = (self.owner[b] != me) & (self.low[b]-1.2 <= y) & (self.high[b]+1.2 >= y)
        return a[ok], self.owner[b[ok]]

    def podiums(self, me, T, n):
        """For the walls T of the tower `me` that begin above the ground: whether they begin on a podium's roof."""
        y = T[:, :, 1].min(1)+1.5                   # the bake let them begin 1.5 m under it
        mid = (T.min(1)+T.max(1))/2
        a, b = self.under(mid[:, 0]+n[:, 0]*.9, mid[:, 2]+n[:, 2]*.9, y, me)
        out = np.zeros(len(T), bool)
        for other in np.unique(b):
            w = a[b == other]
            if self.share(me, other) >= SHARE:
                out[w] = True
        return out

    def share(self, me, other):
        mine = np.flatnonzero(self.owner == me)
        mine = mine[self.high[mine] > self.high[mine].max()-1.5]
        R = self.roofs[mine]
        e, f = R[:, 1]-R[:, 0], R[:, 2]-R[:, 0]
        area = np.abs(e[:, 0]*f[:, 2]-e[:, 2]*f[:, 0])/2
        rng = np.random.default_rng(1)
        k, u = rng.choice(len(R), 200, p=area/area.sum()), rng.random((200, 2))
        u = np.where(u.sum(1, keepdims=True) > 1, 1-u, u)
        p = points((R[k, 0]+u[:, :1]*e[k]+u[:, 1:]*f[k])[:, [0, 2]])
        theirs = polygons(self.roofs[self.owner == other][:, :, [0, 2]])
        return len(np.unique(STRtree(theirs).query(p, predicate='intersects')[0]))/200

    def far(self, T):
        """The façade of the far block that stands where the walls T do."""
        x, z = T[:, :, 0].mean(), T[:, :, 2].mean()
        t = read_tile(f'{self.folder}/l1/{int(x//1000)}_{int(z//1000)}.glb')
        I, F, n, area = faces(t)
        lo, hi = T.min((0, 1)), T.max((0, 1))
        c = F.mean(1)
        lay = t['L'][I[:, 0], 0].round().astype(int)
        w = (np.abs(n[:, 1]) < .1) & np.isin(lay, self.front) & (c[:, 0] > lo[0]-3) & (c[:, 0] < hi[0]+3) & (c[:, 2] > lo[2]-3) & (c[:, 2] < hi[2]+3) \
            & (np.abs(F[:, :, 1].max(1)-hi[1]) < 6)
        return Counter({int(k): area[w & (lay == k)].sum() for k in np.unique(lay[w])}).most_common(1)


def wall_u(cell, length):
    return length/cell['W'] if length < .55*cell['W'] else float(max(1, round(length/cell['W'])))


def tile(city, k, check):
    path = f'{city.folder}/l0/{city.names[k]}.glb'
    t = read_tile(path)
    I, T, n, area = faces(t)
    g = buildings(t)
    lay = t['L'][:, 0].round().astype(int)
    top = np.full(g.max()+1, -1e9)
    np.maximum.at(top, g, t['P'][:, 1].astype(np.float64))
    of, wall = g[I[:, 0]], (np.abs(n[:, 1]) < .1) & (area > 1e-6)
    y0, y1 = T[:, :, 1].min(1), T[:, :, 1].max(1)
    todo = wall & (top[of] >= TALL) & np.isin(lay[I[:, 0]], city.blank) & (y0 > .06) & (y1-y0 >= STEP)
    done = []
    for b in np.unique(of[todo]):
        here = np.flatnonzero(todo & (of == b))
        here = here[city.podiums(k*1000000+b, T[here], n[here])]
        if not len(here):
            continue
        own = np.flatnonzero(wall & (of == b))
        kind = Counter()
        for q in own:
            if lay[I[q, 0]] in city.front:
                kind[int(lay[I[q, 0]])] += area[q]
        best = kind.most_common(1) or city.far(T[here])
        if not best:
            done.append((None, city.names[k], T[here].mean((0, 1)), top[b], area[here].sum()))
            continue
        cell = city.cell[best[0][0]]
        # an edge of the footprint may be cut into several walls: all of them on one line, end to end
        line = {}
        for q in own:
            nx, nz = n[q, 0], n[q, 2]
            line.setdefault((round(np.arctan2(nz, nx)*30), round((T[q, 0, 0]*nx+T[q, 0, 2]*nz)*2)), []).append(q)
        for q in here:
            nx, nz = n[q, 0], n[q, 2]
            along = lambda P: P[..., 2]*nx-P[..., 0]*nz                       # grows from the wall's right end to its left one, seen from outside
            key = (round(np.arctan2(nz, nx)*30), round((T[q, 0, 0]*nx+T[q, 0, 2]*nz)*2))
            a, c = along(T[q]).min(), along(T[q]).max()
            grown = True
            while grown:
                grown = False
                for o in line[key]:
                    u, v = along(T[o]).min(), along(T[o]).max()
                    if u < a-.05 and v > a-.15 or v > c+.05 and u < c+.15:
                        a, c, grown = min(a, u), max(c, v), True
            floors = max(1, round(y1[q]/(cell['H']/cell['floors'])))/cell['floors']
            for v, p in zip(I[q], T[q]):
                t['UV'][v] = -wall_u(cell, c-a)*(along(p)-a)/(c-a), floors*p[1]/y1[q]
                t['L'][v, 0] = cell['index']
        done.append((cell['name'], city.names[k], T[here].mean((0, 1)), top[b], area[here].sum()))
    if done and not check and any(d[0] for d in done):
        write_tile(path, t, 0)
        meta = path[:-4]+'.json'
        if os.path.exists(meta):
            js = {**json.load(open(meta)), 'bytes': os.path.getsize(path)}
            with open(meta+'.tmp', 'w') as f:
                json.dump(js, f)
            os.replace(meta+'.tmp', meta)
    return done


def main():
    a = argparse.ArgumentParser()
    a.add_argument('--city', default=os.path.join(ROOT, 'assets', 'ist', 'city'))
    a.add_argument('--check', action='store_true', help='write nothing; exit 1 when there is something to do')
    a.add_argument('--list', help='JSON of the towers')
    o = a.parse_args()
    city = City(o.city)
    rows = [d for k in range(len(city.names)) for d in tile(city, k, o.check)]
    kinds = defaultdict(int)
    for d in rows:
        kinds[d[0] or 'no façade known, left blank'] += 1
    print(len(rows), 'towers on a podium in', len({d[1] for d in rows}), 'tiles,', round(sum(d[4] for d in rows)), 'm2 of wall;', dict(kinds))
    if o.list:
        json.dump([[d[0], d[1], round(float(d[2][0])), round(float(d[2][2])), round(float(d[3]), 1), round(float(d[4]))] for d in rows], open(o.list, 'w'))
    if o.check and any(d[0] for d in rows):
        sys.exit(1)


if __name__ == '__main__':
    main()
