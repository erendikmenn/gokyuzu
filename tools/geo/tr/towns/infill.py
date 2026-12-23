"""Houses along the mapped streets of districts whose buildings nobody has drawn in OpenStreetMap yet.

In about sixty Turkish towns the street network is complete but hardly any building is mapped (Samsun: 968 km of streets,
3 484 buildings). overture.py closes most of that gap with outlines drawn from aerial images; this fills what is left. Every
house made here is an ESTIMATE: its street is real, its outline and height are not. The rows carry the id prefix "x" and the
tag gokyuzu:estimate, so they can be counted, left out or replaced when better data comes.

Rules: only where the streets are as dense as in a built-up district and less than BUILT of the ground is covered by known
buildings; in towns with `outlines` only in a hole of a few blocks that both sources leave between the houses of a centre; never on a
road, railway, park, water, cemetery, school, military area, pitch or car park, never on a known building; a line of houses
on both sides of the street, closed towards the centre and detached further out.
"""
import math

import numpy as np
import shapely as sh
from shapely import STRtree

import city_ist as city

CELL = 50
DENSE = 8.5                                         # km of streets per km²: less is countryside or a trading estate
CENTRE, HOLE, PARTLY = 13, .03, .16
BUILT = .055                                        # share of the ground under mapped buildings above which a district counts as drawn
WIDTH = {'primary': 11, 'secondary': 9, 'tertiary': 6.5, 'unclassified': 4.5, 'residential': 4.2, 'living_street': 3.6, 'trunk': 14,
         'motorway': 16, 'pedestrian': 4, 'service': 3, 'motorway_link': 6, 'trunk_link': 6, 'primary_link': 5, 'secondary_link': 5}
FRONTS = ('residential', 'living_street', 'tertiary', 'secondary', 'unclassified', 'pedestrian')


def blur(a, n):
    """Mean over (2n+1)² cells."""
    k = 2*n+1
    p = np.pad(a, ((n+1, n), (n+1, n))).cumsum(0).cumsum(1)
    return (p[k:, k:]-p[:-k, k:]-p[k:, :-k]+p[:-k, :-k])/k**2


def houses(town, zone, streets, built, closed, rng):
    """[(corners, front width, storeys class)] in grid metres. streets = [(kind, LineString)], built / closed = polygons."""
    x0, z0, x1, z1 = zone.bounds
    nx, nz = int((x1-x0)//CELL)+3, int((z1-z0)//CELL)+3
    length, ground = np.zeros((nz, nx)), np.zeros((nz, nx))

    def add(grid, points, value):
        i, j = ((points[:, 0]-x0)//CELL).astype(int), ((points[:, 1]-z0)//CELL).astype(int)
        ok = (i >= 0) & (i < nx) & (j >= 0) & (j < nz)
        np.add.at(grid, (j[ok], i[ok]), value[ok] if np.ndim(value) else value)

    fronts = [(k, g) for k, g in streets if k in FRONTS]
    if not fronts:
        return []
    lines = np.array([g for _, g in fronts])
    L = sh.length(lines)
    n = np.maximum(1, (L/20).astype(int))
    idx = np.repeat(np.arange(len(lines)), n)
    at = (np.concatenate([np.arange(k) for k in n])+.5)/n[idx]
    add(length, sh.get_coordinates(sh.line_interpolate_point(lines[idx], at, normalized=True)), (L/n)[idx])
    if built:
        shapes = np.array(built)
        add(ground, sh.get_coordinates(sh.centroid(shapes)), sh.area(shapes))
    dense = blur(length, 3)/CELL**2*1000            # km per km² over 350 m
    cover = blur(ground, 2)/CELL**2                 # over 250 m
    open_ = (dense > DENSE) & (cover < BUILT)
    if town.get('outlines'):                        # what is empty in both sources is mostly empty: streets of a new estate, plots
        around = blur(ground, 6)/CELL**2            # but for a hole of a few blocks in the middle of a town: nothing over 150 m
        open_ = (dense > CENTRE) & (blur(ground, 1)/CELL**2 < HOLE) & (around > .02) & (around < PARTLY)

    cx, cz = city.proj([(town['lon'], town['lat'])])[0]
    out = []
    for (kind, line), size in zip(fronts, L):
        if size < 26 or rng.random() < (.55 if kind == 'pedestrian' else .04):
            continue
        s = 9+rng.uniform(0, 5)
        while s < size-9:
            p = line.interpolate(s)
            i, j = int((p.x-x0)//CELL), int((p.y-z0)//CELL)
            if not (0 <= i < nx and 0 <= j < nz) or not open_[j, i]:
                s += 40
                continue
            far = math.hypot(p.x-cx, p.y-cz)/town['radius']
            core = far < .4 or kind in ('secondary', 'tertiary') and far < .7
            q = line.interpolate(min(size, s+2))
            d = math.hypot(q.x-p.x, q.y-p.y)
            if d < .5:
                s += 10
                continue
            ux, uz = (q.x-p.x)/d, (q.y-p.y)/d
            w = rng.uniform(15, 25) if core else rng.uniform(12, 21)
            for side in (-1, 1):
                if rng.random() > (.96 if core else .84):
                    continue
                front, deep = w*rng.uniform(.88, 1.), rng.uniform(12, 16.5) if core else rng.uniform(10.5, 15)
                back = WIDTH[kind]+(rng.uniform(1.5, 3.5) if core else rng.uniform(3, 6.5))
                vx, vz = -uz*side, ux*side
                a, b = p.x+vx*back, p.y+vz*back
                out.append([(a-ux*front/2, b-uz*front/2), (a+ux*front/2, b+uz*front/2),
                            (a+ux*front/2+vx*deep, b+uz*front/2+vz*deep), (a-ux*front/2+vx*deep, b-uz*front/2+vz*deep)])
            s += w+(rng.uniform(.3, 4) if core else rng.uniform(4, 10))
    if not out:
        return []
    boxes = sh.polygons(np.array(out))
    sh.prepare(zone)
    free = sh.contains_properly(zone, boxes)
    roads = [g.buffer(WIDTH[k]-1.2, 2) for k, g in streets if k in WIDTH]
    for shapes in (roads, closed, built):
        if shapes:
            free[STRtree(shapes).query(boxes, predicate='intersects')[0]] = False
    boxes = boxes[free]
    # of two that overlap the later one goes
    a, b = STRtree(boxes).query(sh.buffer(boxes, .15, join_style='mitre'), predicate='intersects')
    keep = np.ones(len(boxes), bool)
    order = rng.permutation(len(boxes))
    rank = np.empty(len(boxes), int)
    rank[order] = np.arange(len(boxes))
    pairs = [[] for _ in boxes]
    for u, v in zip(a, b):
        if rank[v] < rank[u]:
            pairs[u].append(v)
    for u in order:
        if any(keep[v] for v in pairs[u]):
            keep[u] = False
    return [sh.geometry.polygon.orient(g, 1.) for g in boxes[keep]]


def rows(town, zone, streets, built, closed):
    """Buildings like those of survey.load()."""
    rng = np.random.default_rng(city.h32('infill|'+town['id']))
    return [dict(id=f"x{town['id']}{n}", poly=g, tags={'building': 'apartments' if g.area > 150 else 'yes', 'gokyuzu:estimate': 'yes'})
            for n, g in enumerate(houses(town, zone, streets, built, closed, rng))]
