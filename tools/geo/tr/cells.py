"""Ground finer than the 64 m base: one array per level 8 tile that has children (4096 m, vertices every 8 m, or every 32 m
on steep ranges far from any field or town).

  python tools/geo/tr/cells.py rough             how far each level 8 tile is from the 32 m ground (TR_CACHE/rough_err.npy)
  python tools/geo/tr/cells.py build             all cells (after tiles.py align, before tiles.py heights)
  python tools/geo/tr/cells.py build --near LTBL,LTFC     only the cells around these fields again

A cell of the published cities starts from its published tiles and changes only where a new field is graded.
"""
import argparse
from functools import lru_cache
import json
import multiprocessing as mp

import numpy as np
from scipy import ndimage as nd
from shapely import STRtree, box

from common import CACHE, X0, Z0, bounds, dump, tile_size
from base import BLOCK, COLS, H, ROWS, STEP, W, masks, shape_heights, surface
from rasters import Grid, grade_airport
import cover

EDGE = 4096
FOLDER = CACHE/'cells'
FEATHER = 1000
MAXROUGH = 9000                       # steep level 8 tiles that get children


# ---- steep ground --------------------------------------------------------------------------------------------------------
def rough_block(k):
    i, j = k % COLS, k//COLS
    if not cover.zones()[8].intersects(box(X0+i*BLOCK*STEP, Z0+j*BLOCK*STEP, X0+(i+1)*BLOCK*STEP, Z0+(j+1)*BLOCK*STEP)):
        return k, None
    h = surface(X0+i*BLOCK*STEP, Z0+j*BLOCK*STEP, 32, 2*BLOCK+1, 2*BLOCK+1)
    q = np.empty_like(h)
    p = h[::2, ::2]
    q[::2, ::2] = p
    q[::2, 1::2] = .5*(p[:, 1:]+p[:, :-1])
    q[1::2, ::2] = .5*(p[1:]+p[:-1])
    q[1::2, 1::2] = .5*(p[1:, 1:]+p[:-1, :-1])
    e = np.abs(q-h)[:-1, :-1].reshape(16, 128, 16, 128).transpose(0, 2, 1, 3).reshape(16, 16, -1)
    return k, np.partition(e, -12, axis=2)[:, :, -12]        # not a single spike of the surface model


def rough(jobs):
    e = np.zeros((ROWS*16, COLS*16), 'float32')
    with mp.get_context('spawn').Pool(jobs) as pool:
        for n, (k, v) in enumerate(pool.imap_unordered(rough_block, range(COLS*ROWS)), 1):
            if v is not None:
                i, j = k % COLS*16, k//COLS*16
                e[j:j+16, i:i+16] = v
            if n % 100 == 0:
                print('rough', n, flush=True)
    np.save(CACHE/'rough_err.npy', e)
    choose()


def choose():
    """The steepest tiles inside the border, no more than the tree can carry."""
    e = np.load(CACHE/'rough_err.npy')
    order = np.argsort(-e, axis=None)
    land = cover.zones()[8]
    keys = []
    for k in order[:4*MAXROUGH]:
        j, i = divmod(int(k), e.shape[1])
        if land.intersects(cover.square((8, i, j))) and not cover.shared(8, i, j):
            keys.append([8, i, j])
            if len(keys) == MAXROUGH:
                break
    dump(CACHE/'rough.json', keys)
    print(len(keys), 'steep tiles, error from', round(float(e[keys[-1][2], keys[-1][1]]), 1), 'to', round(float(e.max()), 1), 'm', flush=True)


# ---- cells -----------------------------------------------------------------------------------------------------------------
@lru_cache(1)
def parents():
    f = CACHE/'parents.json'
    return {(i, j): s for i, j, s in json.loads(f.read_text())}


def find_parents():
    """(i, j) -> 8 or 32, the vertex spacing of each level 8 tile with children."""
    from tiles import rough_tiles
    steep = set(rough_tiles())
    nodes = cover.layout(steep)
    out = {}
    fine = {k[1] >> 1 << 16 | k[2] >> 1 for k in nodes if k[0] == 9 and nodes[k]}
    for (level, i, j), kids in nodes.items():
        if level == 8 and kids:
            out[i, j] = 8 if (i << 16 | j) in fine or is_published(i, j) else 32
    dump(CACHE/'parents.json', [[*k, s] for k, s in out.items()])
    print(len(out), 'cells,', sum(s == 8 for s in out.values()), 'at 8 m', flush=True)


def is_published(i, j):
    r = cover.published().get((8, i, j))
    return bool(r and r[3])


@lru_cache(1)
def fields_near():
    rows = [(f, cover.runway_area(f, 5400)) for f in cover.fields()]
    return rows, STRtree([a for _, a in rows])


def graders(i, j):
    """Fields whose grading reaches the cell. In a published city only the new ones."""
    sq = cover.square((8, i, j))
    old = is_published(i, j)
    rows, tree = fields_near()
    hit = [rows[k][0] for k in sorted(tree.query(sq, predicate='intersects'))]
    return [f for f in hit if not (old and f['icao'] in cover.GRADED)]


def touched(level, i, j):
    """A published tile that has to be baked again: a new field's ground reaches it."""
    d = level-8
    if not graders(i >> d, j >> d):
        return False
    rows, tree = fields_near()
    return any(rows[k][0]['icao'] not in cover.GRADED for k in tree.query(cover.square((level, i, j)), predicate='intersects'))


def base_patch(x0, z0, step, n, of=''):
    """Bilinear 64 m ground (heights, water) at n x n vertices."""
    from tiles import grids
    g = grids()
    u, v = (x0-X0)/STEP, (z0-Z0)/STEP
    i, j = int(np.floor(u)), int(np.floor(v))
    m = int(np.ceil((n-1)*step/STEP))+3
    ii, jj = np.clip(np.arange(i, i+m), 0, W-1), np.clip(np.arange(j, j+m), 0, H-1)
    a, w = (np.asarray(g[k+of][jj[0]:jj[-1]+1, ii[0]:ii[-1]+1]) for k in ('height', 'wet'))
    a, w = a[jj-jj[0]][:, ii-ii[0]], w[jj-jj[0]][:, ii-ii[0]]
    p, q = u-i+np.arange(n)*step/STEP, v-j+np.arange(n)*step/STEP
    pi, qi = p.astype(int), q.astype(int)
    pf, qf = (p-pi)[None], (q-qi)[:, None]
    top = a[qi][:, pi]*(1-pf)+a[qi][:, pi+1]*pf
    low = a[qi+1][:, pi]*(1-pf)+a[qi+1][:, pi+1]*pf
    return (top*(1-qf)+low*qf).astype('float32'), w[np.rint(q).astype(int)][:, np.rint(p).astype(int)]


def from_published(i, j):
    """Published ground of a cell every 8 m (513 x 513)."""
    from tiles import old_tile
    h, w = np.zeros((513, 513), 'float32'), np.zeros((513, 513), 'uint8')

    def fill(level, a, b):
        t = old_tile(level, a, b)
        if t is None:
            return False
        n = 512 >> level-8            # samples per edge
        x, y = (a-(i << level-8))*n, (b-(j << level-8))*n
        hh, ww = (v[1:-1, 1:-1] for v in t)
        if n < 64:
            hh, ww = hh[::64//n, ::64//n], ww[::64//n, ::64//n]
        elif n > 64:
            hh, ww = nd.zoom(hh, (n+1)/65, order=1, grid_mode=False), nd.zoom(ww, (n+1)/65, order=0, grid_mode=False)
        h[y:y+n+1, x:x+n+1], w[y:y+n+1, x:x+n+1] = hh, ww
        if level < 11:
            for q in range(4):
                fill(level+1, 2*a+(q & 1), 2*b+(q >> 1))
        return True
    if not fill(8, i, j):
        up, t = 0, None
        while t is None:
            up += 1
            t = old_tile(8-up, i >> up, j >> up)
        u, v = ((k & (1 << up)-1)*(64 >> up)+np.arange(513)/(8 << up) for k in (i, j))
        at = np.meshgrid(v+1, u+1, indexing='ij')
        h, w = nd.map_coordinates(t[0], at, order=1), nd.map_coordinates(t[1], at, order=0)
    return h, w


def edge_distance(i, j, n, step):
    """Metres from each vertex of a cell to the nearest neighbour without fine ground (published cities count as such)."""
    d = np.full((n, n), 1e9, 'float32')
    t = np.arange(n)*step
    for a in (-1, 0, 1):
        for b in (-1, 0, 1):
            if (a or b) and ((i+a, j+b) not in parents() or is_published(i+a, j+b)):
                dx = np.maximum(0, np.maximum(a*EDGE-t, t-(a+1)*EDGE))
                dz = np.maximum(0, np.maximum(b*EDGE-t, t-(b+1)*EDGE))
                d = np.minimum(d, np.hypot(dx[None], dz[:, None]))
    return d


def calm(h, x, z):
    """Towns: the surface model's roofs come off, the ground's own slopes stay."""
    for t in cover.towns():
        r = np.hypot(x-t['x'], z-t['z'])
        if r.min() > t['radius']:
            continue
        low = nd.gaussian_filter(.83*nd.grey_opening(h, size=15, mode='nearest')+.17*h, 3.4)
        h += (low-h)*smooth((t['radius']-r)/max(300, .12*t['radius']))
    return h


def smooth(v):
    v = np.clip(v, 0, 1)
    return v*v*(3-2*v)


def cell(i, j):
    step = parents()[i, j]
    x, z = X0+i*EDGE, Z0+j*EDGE
    n = EDGE//step+1
    todo = graders(i, j)
    if is_published(i, j):
        h, w = from_published(i, j)
        m = 0
    else:
        m = 512//step
        k = n+2*m
        h = surface(x-m*step, z-m*step, step, k, k)
        sea, lake, dry = masks(x-m*step, z-m*step, step, k, k)
        if step == 8:
            xs, zs = x+(np.arange(k)-m)*step, z+(np.arange(k)-m)*step
            h = calm(h, xs[None], zs[:, None])
        h = shape_heights(h, sea, lake, step)
        w = (sea | ~np.isnan(lake) & ~dry).astype('uint8')
        h, w = h[m:m+n, m:m+n].copy(), w[m:m+n, m:m+n].copy()
    if todo:
        g = Grid('cell', x, z, EDGE, step, step)
        for f in joined(todo):
            reach = 8350+EDGE
            if max(abs(f['center']['x']-x-EDGE/2), abs(f['center']['z']-z-EDGE/2)) < reach:
                grade_airport(g, h, f)
        for f in todo:
            strip = cover.runway_area(f, 60)
            if strip.intersects(cover.square((8, i, j))):
                from rasterio import Affine
                from rasterio.features import rasterize
                dry = rasterize([strip], out_shape=w.shape, transform=Affine(step, 0, x-step/2, 0, step, z-step/2)).astype(bool)
                w[dry] = 0
    if not is_published(i, j):
        fade = smooth(1-edge_distance(i, j, n, step)/FEATHER)
        if fade.any():
            b, bw = base_patch(x, z, step, n, '_base')
            h += (b-h)*fade
            edge = fade > .97
            w[edge] = bw[edge]
    FOLDER.mkdir(exist_ok=True)
    np.save(FOLDER/f'{i}_{j}.npy', h.astype('float32'))
    np.save(FOLDER/f'{i}_{j}w.npy', np.packbits(w.astype(bool)))
    q = 64//step
    return i, j, h[::q, ::q], w[::q, ::q]


def crossing(field):
    """Where runways cross, the shorter one bends to the longer one's height (their published ends differ by up to 0.7 m there)."""
    rows = sorted((dict(r) for r in field['runways']), key=lambda r: -r['length'])
    for k, r in enumerate(rows):
        for o in rows[:k]:
            (p, q), (u, v) = r['ends'], o['ends']
            dx, dz, ex, ez = q['x']-p['x'], q['z']-p['z'], v['x']-u['x'], v['z']-u['z']
            det = dx*ez-dz*ex
            if abs(det) < .05*r['length']*o['length']:
                continue
            t, s = ((u['x']-p['x'])*ez-(u['z']-p['z'])*ex)/det, ((u['x']-p['x'])*dz-(u['z']-p['z'])*dx)/det
            if -.03 < t < 1.03 and -.03 < s < 1.03:
                here, there = (a['elevation']+(b['elevation']-a['elevation'])*min(1, max(0, c)) for a, b, c in ((p, q, t), (u, v, s)))
                r['bends'] = (*r.get('bends', ()), (t*r['length'], there-here))
    return dict(field, runways=rows)


def joined(fields):
    """Neighbouring fields as one: the shoulder of one runway must not bend the next field's."""
    out = []
    for f in fields:
        a = cover.runway_area(f, 500)
        for g in [g for g in out if g[0].intersects(a)]:
            out.remove(g)
            a, f = a.union(g[0]), dict(g[1], runways=g[1]['runways']+f['runways'], platforms=(*g[1].get('platforms', ()), *f.get('platforms', ())))
        out.append((a, f))
    return [crossing(f) for _, f in out]


def guest_cells():
    """Level 8 squares inside İstanbul's tree that hold the ground of new fields."""
    out = set()
    for f in cover.guests():
        a = cover.runway_area(f, cover.OWN+2700).bounds
        out |= {(i, j) for i in range(int((a[0]-X0)//EDGE), int((a[2]-X0)//EDGE)+1) for j in range(int((a[1]-Z0)//EDGE), int((a[3]-Z0)//EDGE)+1) if cover.shared(8, i, j)}
    return out


def guest(i, j):
    """İstanbul's published ground with the new field graded in; unchanged beyond cover.OWN metres from the runways."""
    x, z = X0+i*EDGE, Z0+j*EDGE
    h, w = from_published(i, j)
    was, g = h.copy(), Grid('cell', x, z, EDGE, 8, 8)
    t = np.arange(513)*8
    for f in cover.guests():
        a = cover.runway_area(f, 0)
        if not a.buffer(cover.OWN).intersects(cover.square((8, i, j))):
            continue
        new = was.copy()
        grade_airport(g, new, crossing(f))
        d = np.full(h.shape, 1e9)
        for r in f['runways']:
            p, q = r['ends']
            dx = np.maximum(0, np.maximum(min(p['x'], q['x'])-x-t, x+t-max(p['x'], q['x'])))
            dz = np.maximum(0, np.maximum(min(p['z'], q['z'])-z-t, z+t-max(p['z'], q['z'])))
            d = np.minimum(d, np.hypot(dx[None], dz[:, None]))
        h += (new-was)*smooth((cover.OWN-20-d)/250)
        w[d <= 60] = 0
    np.save(FOLDER/f'{i}_{j}.npy', h.astype('float32'))
    np.save(FOLDER/f'{i}_{j}w.npy', np.packbits(w.astype(bool)))
    return i, j, h[::8, ::8], w[::8, ::8]


def _cell(k):
    return guest(*k) if cover.shared(8, *k) else cell(*k)


def build(jobs, near=''):
    find_parents()
    keys = [k for k in parents() if not is_published(*k) or graders(*k)]
    keys += sorted(guest_cells())
    again = STRtree(cover.places(near, 5400))
    for i, j in keys:
        if len(again.query(cover.square((8, i, j)), predicate='intersects')):
            (FOLDER/f'{i}_{j}w.npy').unlink(missing_ok=True)
    # a cell that exists stays (delete it, or the folder, to make it again); the base under the cells is kept beside the result
    made = [k for k in keys if not (FOLDER/f'{k[0]}_{k[1]}w.npy').exists()]
    with mp.get_context('spawn').Pool(jobs) as pool:
        for n, _ in enumerate(pool.imap_unordered(_cell, sorted(made), chunksize=8), 1):
            if n % 1000 == 0 or n == len(made):
                print('cells', n, '/', len(made), flush=True)
    h, w = np.load(CACHE/'height_base.npy'), np.load(CACHE/'wet_base.npy')
    for i, j in keys:
        _, a, b = load(i, j)
        q = (len(a)-1)//64
        h[j*64:j*64+65, i*64:i*64+65], w[j*64:j*64+65, i*64:i*64+65] = a[::q, ::q], b[::q, ::q]
    np.save(CACHE/'height.npy', h)
    np.save(CACHE/'wet.npy', w)
    print('base with', len(keys), 'cells', flush=True)


@lru_cache(96)
def load(i, j):
    if (i, j) not in parents() and not cover.shared(8, i, j):
        return None
    f = FOLDER/f'{i}_{j}.npy'
    if not f.exists():
        return (8, *from_published(i, j)) if is_published(i, j) else None
    h = np.load(f)
    n = len(h)
    return EDGE//(n-1), h, np.unpackbits(np.load(FOLDER/f'{i}_{j}w.npy'))[:n*n].reshape(n, n)


def patch(x0, z0, step, n):
    """(heights, water) at n x n vertices from the cells, and from the 64 m ground where there are none."""
    h, w = base_patch(x0, z0, step, n)
    for i in range((x0-X0)//EDGE, (x0+(n-1)*step-X0)//EDGE+1):
        for j in range((z0-Z0)//EDGE, (z0+(n-1)*step-Z0)//EDGE+1):
            c = load(i, j)
            if c is None:
                continue
            s, a, b = c
            u, v = (x0+np.arange(n)*step-X0-i*EDGE)/s, (z0+np.arange(n)*step-Z0-j*EDGE)/s
            p, q = np.nonzero((u >= 0) & (u <= len(a)-1))[0], np.nonzero((v >= 0) & (v <= len(a)-1))[0]
            if not len(p) or not len(q):
                continue
            u, v = u[p], v[q]
            ui, vi = np.minimum(u.astype(int), len(a)-2), np.minimum(v.astype(int), len(a)-2)
            uf, vf = (u-ui)[None].astype('float32'), (v-vi)[:, None].astype('float32')
            t = (a[vi][:, ui]*(1-uf)+a[vi][:, ui+1]*uf)*(1-vf)+(a[vi+1][:, ui]*(1-uf)+a[vi+1][:, ui+1]*uf)*vf
            h[q[0]:q[-1]+1, p[0]:p[-1]+1] = t
            w[q[0]:q[-1]+1, p[0]:p[-1]+1] = b[np.rint(v).astype(int)][:, np.rint(u).astype(int)]
    return h, w


def tile(level, i, j, kids):
    from tiles import deviation, sun
    x, z, s = bounds(level, i, j)
    step = s//64
    pad = min(64, 2600//step)
    h, w = patch(x-pad*step, z-pad*step, step, 65+2*pad)
    vis = sun(h, step, pad)
    c = np.s_[pad-1:len(h)-pad+1, pad-1:len(h)-pad+1]
    err = 0
    if kids:
        err = max(deviation(h[pad:-pad, pad:-pad], patch(x, z, step//2, 129)[0]), s*.0003)
    return h[c], w[c], vis, err


def middle(i, j):
    return patch(X0+i*EDGE, Z0+j*EDGE, 32, 129)


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument('stage', choices=('rough', 'choose', 'build'))
    cli.add_argument('--jobs', type=int, default=6)
    cli.add_argument('--near', default='', help='build: make the cells around these fields (ICAO, comma separated, or @boxes.json in the cache) again')
    args = cli.parse_args()
    if args.stage == 'build':
        build(args.jobs, args.near)
    else:
        choose() if args.stage == 'choose' else rough(args.jobs)


if __name__ == '__main__':
    main()
