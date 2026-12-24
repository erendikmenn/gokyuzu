"""A mountain of bare rock that the country's heights have worn down to a hill: a height field over its mapped outline, thinned out.

Row: {k: rock, o: [x, z] a place at its foot, lower than all of it, b: 90 (so that u is east and v south), top: metres above the sea,
p: outline, rim: edge of the flat top, wall / lower: courses of the castle's walls, pole: place of a flag, seed}, points in metres from `c`."""
from functools import lru_cache
import json
import math

import numpy as np
from shapely import Polygon, box, contains_xy, distance, points, unary_union

import ground
from kit import PLAIN, STEEL, STONEWORK, kind, turkish

A = np.asarray
TRIANGLES = (13000, 3000, 800, 220)                   # by level
BAND = 14.                                          # of the collision steps


def noise(x, z, size, seed):
    """Smooth value noise, about -1 .. 1, one bump per `size` metres."""
    table = np.random.default_rng(seed).uniform(-1, 1, (128, 128))
    x, z = x/size+500.3, z/size+500.7
    i, j = np.floor(x).astype(int), np.floor(z).astype(int)
    f, g = x-i, z-j
    f, g = f*f*f*(f*(f*6-15)+10), g*g*g*(g*(g*6-15)+10)
    at = lambda a, b: table[(j+b) % 128, (i+a) % 128]
    return (at(0, 0)*(1-f)+at(1, 0)*f)*(1-g)+(at(0, 1)*(1-f)+at(1, 1)*f)*g


def heights(r, X, Z):
    """Metres above the sea at points measured from the row's middle; far under the ground outside the outline."""
    n = lambda size, k: noise(X, Z, size, r.get('seed', 1)*100+k)
    x, z = X+13*n(70, 1)+5*n(24, 2), Z+13*n(70, 3)+5*n(24, 4)
    out, rim = Polygon(r['p']).buffer(0), Polygon(r['rim']).buffer(0)
    q = points(X, Z)
    near, w = distance(q, out.exterior), points(x, z)
    inside = contains_xy(out, X, Z)
    a, b = np.where(contains_xy(out, x, z), distance(w, out.exterior), 0), distance(w, rim)
    s = np.where(contains_xy(rim, X, Z), 1, a/np.maximum(a+b, 1e-6))
    s = s*(1-np.exp(-near/9))                         # (the bent lines may not leave the outline)
    foot = foots(r)(X, Z)
    face = np.interp(s, (0, .1, .35, .95, 1), (.1, .45, 1, 1, .1))
    H = np.interp(np.clip(s+.05*n(45, 5)*face, 0, 1), (0, .15, .3, .45, .6, .75, .88, 1), (0, .06, .17, .36, .61, .85, .96, 1))
    cleft = lambda k, size, wide: np.maximum(0, 1-np.abs(n(size, k))/wide/1.6)               # a sharp gully
    ridge = lambda k, size: 1-2.6*np.abs(n(size, k))                                        # a sharp crest
    top = r['top']-14+np.where(contains_xy(rim, X, Z), np.minimum(distance(q, rim.exterior), 30)/30*11, 0)+2.2*n(18, 6)*(s > .97)
    y = foot+(top-foot)*H
    y += face*(5*n(33, 7)+4.5*ridge(18, 26)+3.6*ridge(8, 12)+2.*ridge(9, 6)-13*cleft(10, 38, .13)-6*cleft(11, 17, .16)-2.5*cleft(12, 8, .2))
    y += face*1.9*np.sin(y/21*2*math.pi+7*n(48, 13))                                      # ledges
    worn = hill(r, X, Z)
    skin = worn+(7+3*ridge(14, 21)+2*ridge(15, 9)-4*cleft(16, 30, .12)-2*cleft(17, 12, .16))*(1-np.exp(-near/14))-2*np.exp(-near/5)
    return np.where(inside, np.maximum(y, skin), worn-3-near*.6)


@lru_cache(None)
def survey(cx, cz):
    s = np.arange(-600, 601, 16.)
    return s, A([[ground.height(cx+x, cz+z) for x in s] for z in s])


def hill(r, X, Z):
    """The ground the game has there: the rock covers all of it inside its outline."""
    s, H = survey(*r['c'])
    u, v = np.clip((X-s[0])/16, 0, len(s)-1.01), np.clip((Z-s[0])/16, 0, len(s)-1.01)
    i, j = u.astype(int), v.astype(int)
    u, v = u-i, v-j
    return (H[j, i]*(1-u)+H[j, i+1]*u)*(1-v)+(H[j+1, i]*(1-u)+H[j+1, i+1]*u)*v


def foots(r):
    """The ground under the rock as if it were not there: from the heights along the outline."""
    ring = Polygon(r['p']).exterior
    at = [ring.interpolate(t, normalized=True) for t in np.arange(0, 1, 1/48)]
    P = A([(p.x, p.y) for p in at])
    h = A([ground.height(r['c'][0]+x, r['c'][1]+z) for x, z in P])

    def f(X, Z):
        d = (X[..., None]-P[:, 0])**2+(Z[..., None]-P[:, 1])**2
        w = 1/(d+60)**1.5
        return (w*h).sum(-1)/w.sum(-1)
    return f


@lru_cache(None)
def field(key, step):
    r = json.loads(key)
    x0, z0, x1, z1 = Polygon(r['p']).bounds
    x, z = np.arange(x0-12, x1+12, step), np.arange(z0-12, z1+12, step)
    X, Z = np.meshgrid(x, z)
    return x, z, heights(r, X.ravel(), Z.ravel()).reshape(X.shape)


def key(r):
    return json.dumps({k: r[k] for k in ('c', 'p', 'rim', 'top', 'seed') if k in r})


def sample(r, x, z, step=3.):
    X, Z, H = field(key(r), step)
    u, v = np.clip((x-X[0])/step, 0, len(X)-1.01), np.clip((z-Z[0])/step, 0, len(Z)-1.01)
    i, j = int(u), int(v)
    u, v = u-i, v-j
    return float((H[j, i]*(1-u)+H[j, i+1]*u)*(1-v)+(H[j+1, i]*(1-u)+H[j+1, i+1]*u)*v)


def blur(H, n):
    for axis in (0, 1):
        for _ in range(2):
            c = np.cumsum(np.pad(H, [(n+1, n) if a == axis else (0, 0) for a in (0, 1)], mode='edge'), axis)
            H = (np.take(c, range(2*n+1, c.shape[axis]), axis)-np.take(c, range(0, c.shape[axis]-2*n-1), axis))/(2*n+1)
    return H


def solid_steps(r):
    x, z, H = field(key(r), 6.)
    low = ground.height(*r['o'])
    out = []
    dx, dz = r['c'][0]-r['o'][0], r['c'][1]-r['o'][1]
    for level in np.arange(low+BAND, H.max(), BAND):
        cells = [box(x[i]-3+dx, z[j]-3+dz, x[i]+3+dx, z[j]+3+dz) for j, i in np.argwhere(H > level)]
        g = unary_union(cells)
        out += [(float(level-low), p) for p in getattr(g, 'geoms', [g]) if p.area > 150]
    return out


@kind('rock', solid_steps)
def rock(k, r):
    import meshoptimizer as mo
    lod = k.builder.lod
    step = (2.5, 4., 6., 9.)[lod]
    x, z, H = field(key(r), step)
    low = ground.height(*r['o'])
    dx, dz = r['c'][0]-r['o'][0], r['c'][1]-r['o'][1]
    X, Z = np.meshgrid(x, z)
    G = hill(r, X, Z)
    i = np.arange(H.size).reshape(H.shape)
    a, b, c, d = i[:-1, :-1].ravel(), i[:-1, 1:].ravel(), i[1:, 1:].ravel(), i[1:, :-1].ravel()
    T = np.concatenate([np.stack([a, b, c], 1), np.stack([a, c, d], 1)])
    T = T[((H > G-(2.5 if lod == 0 else .5)).ravel()[T]).any(1)]
    V = np.ascontiguousarray(np.stack([X.ravel(), H.ravel(), Z.ravel()], 1), np.float32)
    idx = np.ascontiguousarray(T.reshape(-1), np.uint32)
    out = np.zeros(len(idx), np.uint32)
    n = mo.simplify(out, idx, V, len(idx), len(V), 12, TRIANGLES[lod]*3, 1.)
    n = n[0] if isinstance(n, tuple) else n
    use, back = np.unique(out[:n], return_inverse=True)
    T = back.reshape(-1, 3)
    soft = blur(H, 1) if lod else H
    gz, gx = np.gradient(soft, step)
    N = np.stack([-gx.ravel(), -gz.ravel(), np.ones(H.size)], 1)[use]
    flat = 1/np.linalg.norm(N, axis=1)                # 1: level
    N *= flat[:, None]
    hollow = np.clip((blur(H, max(1, round(9/step)))-H).ravel()[use]/9, -1, 1)
    Q = V[use]
    m = lambda size, s: noise(Q[:, 0], Q[:, 2], size, 900+s)
    grain = noise(Q[:, 0]+Q[:, 2], Q[:, 1]*.35, 9, 911)
    crack = noise(Q[:, 0]*1.3-Q[:, 2], Q[:, 1]*.12, 6, 912)
    C = A((.36, .28, .215))*(1+.22*m(60, 1)+.2*grain+.2*m(12, 2)+.2*crack-.5*np.maximum(hollow, 0)+.3*np.maximum(-hollow, 0))[:, None]
    C = C*(1+m(45, 3)[:, None]*A((.09, 0, -.1)))
    green = np.clip((flat-.7)*4+.8*m(26, 4)-.35, 0, 1)[:, None]*.7
    C = C*(1-green)+A((.235, .25, .135))*(1+.15*m(8, 5))[:, None]*green
    k.solid(np.stack([Q[:, 0]+dx, Q[:, 2]+dz, Q[:, 1]-low], 1), N, np.clip(C, .05, 1), T)
    if lod > 2:
        return
    y = lambda p: sample(r, *p)-low
    for name, high in (('wall', 5.5), ('lower', 4.5)):
        for course in r.get(name, []):
            if course[0] == course[-1]:             # a little in from the edge
                course = list(Polygon(course).buffer(-3.5).exterior.coords)
            wall(k, [(u, v) for u, v in course], y, high, (dx, dz))
    if r.get('pole'):
        (u, v), h = r['pole'], 16.
        b = y((u, v))-1
        k.drum(u+dx, v+dz, .16 if k.near else .3, .1 if k.near else .3, b, b+h, STEEL, 6 if k.near else 3)
        turkish(k, lambda a, t, o: (u+dx+.2+a, v+dz+math.sin(a*.9)*.35+o, b+h-4.2+t), 4., 12 if k.near else 5, .08 if k.near else .3)


def wall(k, course, y, high, d):
    """A curtain wall that climbs with the rock, with merlons near by."""
    part, c, half = 8. if k.near else 24., (.74, .72, .68), 1.
    pts = [course[0]]
    for a, b in zip(course, course[1:]):
        n = max(1, math.ceil(math.dist(a, b)/part))
        pts += [(a[0]+(b[0]-a[0])*i/n, a[1]+(b[1]-a[1])*i/n) for i in range(1, n+1)]
    top = [y(p)+high for p in pts]
    top = [(max(top[max(0, i-1):i+2])+3*t)/4 for i, t in enumerate(top)]
    for a, b, p, q in zip(pts, pts[1:], top, top[1:]):
        L = math.dist(a, b)
        if L < .5:
            continue
        t, s = ((b[0]-a[0])/L, (b[1]-a[1])/L), (-(b[1]-a[1])/L*half, (b[0]-a[0])/L*half)
        at = lambda f, g, e=0: (a[0]+t[0]*f+s[0]*g+d[0], a[1]+t[1]*f+s[1]*g+d[1])
        ring = [at(-half*.6, -1), at(L+half*.6, -1), at(L+half*.6, 1), at(-half*.6, 1)]
        foot = [p-high-3.5, q-high-3.5, q-high-3.5, p-high-3.5]
        k.loft(ring, ring, foot, [p, q, q, p], c, STONEWORK, c, PLAIN)
        if k.near:
            m = max(1, int(L/3.2))
            for i in range(m):
                f = (i+.5)*L/m
                h = p+(q-p)*f/L
                r = [at(f-.8, -1), at(f+.8, -1), at(f+.8, -.35), at(f-.8, -.35)]
                k.loft(r, r, h-.3, h+1.3, c, PLAIN, c, PLAIN)
