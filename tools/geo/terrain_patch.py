"""Small corrections of the published terrain, for places where a rebuild (terrain_build.py) is not wanted: the raw DEM is
not at hand, or everything else would change with it.

Data : data/<region>/terrain_patches.json (tracked)
  {"patches": [{"id": str, "why": str, "poly": [[x, z], ...] (local frame, m), "field"?: str, "level"?: [[x, z, h], ...], "under"?: [str, ...]}]}
  Inside the polygon the ground becomes the membrane stretched over its edge (Laplace), so nothing outside moves and there is
  no step at the edge. Water samples never change.
  With "level" the pavement of the field (assets/<region>/airports/<field>.bin) inside the polygon lies on the surface through
  those points (thin plate) where it is more than 0.15 m off it, and pavement that is right stays. Around it the ground is cut
  or filled only as far as a bank of BANK needs, so a hill beside an apron keeps its shape from where the bank meets it; the
  polygon has to be wide enough for the banks (else the tool stops). "under": ids of buildings of the field whose ground is
  levelled with the pavement (a building takes its height from the ground at one point of it, so it comes down with its apron;
  afterwards: tools/geo/airport-footings.mjs).
Changes, all from the same difference: hz/ (the finest level, then every coarser one through the pyramid's own filter, tile
borders included), the baked sun visibility of the tiles, and pins.bin. The tiles keep their own height range and scale, so
every sample outside stays bit for bit and index.json / index.bin stay valid (ground that would leave the range stops at it;
more than ROOM is refused).
San Francisco's raw level packs h/ (not published) get the same tiles where they are present, so hz/ and pins.bin rebuilt from
them (terrain_heightfiles.py, terrain_pinpack.py) keep the patch. It can run any number of times; run it after every rebuild.
Then: node tools/assets/packs.mjs --maps <region> --only pins
Usage: GEO_REGION=sf .venv/bin/python tools/geo/terrain_patch.py [--dry]        Test: tests/terrain-patch.test.mjs
"""
import json
import os
import shutil
import struct
import subprocess
import sys
import zlib

import numpy as np
from scipy import ndimage, sparse
from scipy.sparse.linalg import spsolve

import terrain_heightfiles as hf
from terrain_common import CORE, DATA_DIR, MAX_CORE, OUT, ROOT_MIN_X, ROOT_MIN_Z, ROOT_SIZE, SUN_AZ, SUN_EL

NS, NV, WB = hf.NS, hf.NV, hf.WB
Q = 0.1            # pins.bin (terrain_pinpack.py)
SMALL = 1e-3       # m: a difference below this is the rounding of an earlier run
ROOM = 0.2         # m the new ground may miss its height to stay in the range of its tile


def publish(path, data):
    open(path + '.part', 'wb').write(data)
    os.replace(path + '.part', path)


class Tiles:
    """The published height tiles as arrays, read when needed."""
    def __init__(self):
        self.groups, self.changed = {}, set()
        self.have, self.rank, count = set(), {}, {}   # rank: a tile's place in h/<L>.bin
        for L, i, j in (r[:3] for r in json.load(open(os.path.join(OUT, 'index.json')))['nodes']):
            self.have.add((L, i, j))
            self.rank[(L, i, j)] = count[L] = count.get(L, -1) + 1

    def path(self, key):
        return os.path.join(OUT, hf.DIR, str(key[0]), f'{key[1]}_{key[2]}.bin')

    def group(self, L, i, j):
        key = (L, i >> hf.GROUP, j >> hf.GROUP)
        if key not in self.groups:
            raw = zlib.decompress(open(self.path(key), 'rb').read())
            n = struct.unpack_from('<H', raw, 0)[0]
            pos = [struct.unpack_from('<BB', raw, 4 + 2 * k) for k in range(n)]
            off = 4 + 2 * n + (-(4 + 2 * n) % 4)
            self.groups[key] = {p: self.decode(raw[off + k * hf.TILE_BYTES:off + (k + 1) * hf.TILE_BYTES]) for k, p in enumerate(pos)}
        return key, self.groups[key]

    @staticmethod
    def decode(e):   # hf.decode_tile, vectorised: the predictor's inverse is a sum over both axes
        n = NS * NS
        zz = (np.frombuffer(e[8:8 + n], np.uint8).astype(np.int64) << 8) | np.frombuffer(e[8 + n:8 + 2 * n], np.uint8)
        r = np.where(zz & 1, -((zz + 1) >> 1), zz >> 1).reshape(NS, NS)
        s = np.frombuffer(e[8 + 2 * n + WB:], np.uint8).reshape(NV, NV).astype(np.int64)
        hmin, scale = np.frombuffer(e[:8], '<f4')
        water = e[8 + 2 * n:8 + 2 * n + WB]
        return {'head': e[:8], 'hmin': float(hmin), 'scale': float(scale), 'v': np.cumsum(np.cumsum(r, 0), 1) & 0xFFFF, 'wb': water,
                'water': np.unpackbits(np.frombuffer(water, np.uint8))[:n].reshape(NS, NS).astype(bool), 'sun': np.cumsum(np.cumsum(s, 0), 1) & 0xFF}

    def get(self, L, i, j):
        return self.group(L, i, j)[1][(i & 1, j & 1)] if (L, i, j) in self.have else None

    def around(self, poly, m):
        (x0, z0), (x1, z1) = np.min(poly, 0) - m, np.max(poly, 0) + m
        for L, i, j in self.have:
            s = ROOT_SIZE / (1 << L)
            x, z = ROOT_MIN_X + i * s, ROOT_MIN_Z + j * s
            if x <= x1 + s / 64 and x + s >= x0 - s / 64 and z <= z1 + s / 64 and z + s >= z0 - s / 64:
                self.get(L, i, j)

    def touch(self, L, i, j):
        self.changed.add(self.group(L, i, j)[0])

    def height(self, t):
        return t['hmin'] + t['v'] * t['scale']

    @staticmethod
    def record(t):
        return t['head'] + t['v'].astype('<u2').tobytes() + t['wb'] + t['sun'].astype(np.uint8).tobytes()

    def files(self):
        return {self.path((L, gi, gj)): hf.pack_group([((gi << hf.GROUP) + p[0], (gj << hf.GROUP) + p[1], self.record(t)) for p, t in self.groups[(L, gi, gj)].items()])
                for L, gi, gj in sorted(self.changed)}

    def raw_packs(self, dry):
        """The tiles read so far in h/<L>.bin, where they differ: written into a copy of the file, which then takes its name."""
        out = []
        for L in sorted({k[0] for k in self.groups}):
            path = os.path.join(OUT, 'h', f'{L}.bin')
            if not os.path.exists(path):
                continue
            with open(path, 'rb') as f:
                def old(at):
                    f.seek(at)
                    return f.read(hf.TILE_BYTES)
                todo = [(at, rec) for (l, gi, gj), g in self.groups.items() if l == L for p, t in g.items()
                        for at, rec in [(self.rank[(L, (gi << hf.GROUP) + p[0], (gj << hf.GROUP) + p[1])] * hf.TILE_BYTES, self.record(t))] if old(at) != rec]
            if not todo:
                continue
            out.append(f'h/{L}.bin: {len(todo)} tiles')
            if dry:
                continue
            if subprocess.run(['cp', '-c', path, path + '.part'], capture_output=True).returncode:   # (a clone where the disk can)
                shutil.copyfile(path, path + '.part')
            with open(path + '.part', 'r+b') as f:
                for at, rec in todo:
                    f.seek(at)
                    f.write(rec)
            os.replace(path + '.part', path)
        return out


class Window:
    """Samples of one level: a[j, i] is the sample (i0 + i, j0 + j) counted from the root's corner."""
    def __init__(self, L, i0, j0, a):
        self.L, self.i0, self.j0, self.a = L, i0, j0, a

    def slices(self, i, j, first, n):
        """The part of a tile's n x n samples (its first one = 64 i + first) inside the window: (window slices, tile slices)."""
        gi, gj = 64 * i + first, 64 * j + first
        c0, c1, r0, r1 = max(gi, self.i0), min(gi + n, self.i0 + self.a.shape[1]), max(gj, self.j0), min(gj + n, self.j0 + self.a.shape[0])
        if c0 >= c1 or r0 >= r1:
            return None
        return (slice(r0 - self.j0, r1 - self.j0), slice(c0 - self.i0, c1 - self.i0)), (slice(r0 - gj, r1 - gj), slice(c0 - gi, c1 - gi))

    def tiles(self):
        n = 1 << self.L
        for j in range(max(0, (self.j0 - 66) // 64), min(n, (self.j0 + self.a.shape[0] + 1) // 64 + 1)):
            for i in range(max(0, (self.i0 - 66) // 64), min(n, (self.i0 + self.a.shape[1] + 1) // 64 + 1)):
                yield i, j

    def down(self):
        """The difference one level up: terrain_build.filter_down is linear, so it carries differences as it carries heights."""
        a = np.pad(self.a, ((2 + (self.j0 & 1), 2), (2 + (self.i0 & 1), 2)))
        k = np.array([.25, .5, .25])
        a = ndimage.convolve1d(ndimage.convolve1d(a, k, axis=0, mode='constant'), k, axis=1, mode='constant')[::2, ::2]
        return Window(self.L - 1, (self.i0 - 2 - (self.i0 & 1)) // 2, (self.j0 - 2 - (self.j0 & 1)) // 2, a)


def ground(tiles, L, i0, j0, w, h):
    """Heights and water of a window of level L; NaN where that level has no tile."""
    g, wet = Window(L, i0, j0, np.full((h, w), np.nan)), np.zeros((h, w), bool)
    for i, j in g.tiles():
        t = tiles.get(L, i, j)
        s = t and g.slices(i, j, -1, NS)
        if s:
            g.a[s[0]] = tiles.height(t)[s[1]]
            wet[s[0]] = t['water'][s[1]]
    return g, wet


MARGIN = 12.0      # m of level ground beside levelled pavement: more than a sample, so no quad under it leans
RIGHT = 0.15       # m: pavement nearer than this to its surface is left alone
BANK = 0.4         # rise over run of the ground beside levelled pavement


def pavement(field, bounds):
    """The drawn pavement of a field that touches the bounds, as one shape in the local frame."""
    from shapely import polygons
    from shapely.ops import unary_union
    base = os.path.join(os.path.dirname(OUT), 'airports', field)
    meta, data = json.load(open(base + '.json')), open(base + '.bin', 'rb').read()
    kind, out = {'f32': '<f4', 'u16': '<u2', 'u32': '<u4'}, []
    for k in ('runway', 'blast', 'shoulder', 'taxiway', 'apron'):
        if f'surf.{k}.p' not in meta['arrays']:
            continue
        p, i = (np.frombuffer(data, kind[t], n, o) for o, n, t in (meta['arrays'][f'surf.{k}.{q}'] for q in 'pi'))
        t = (p.reshape(-1, 2) + np.array(meta['origin']))[i.reshape(-1, 3)]
        t = t[(t[:, :, 0].max(1) > bounds[0]) & (t[:, :, 0].min(1) < bounds[2]) & (t[:, :, 1].max(1) > bounds[1]) & (t[:, :, 1].min(1) < bounds[3])]
        out.extend(polygons(np.concatenate([t, t[:, :1]], 1)))
    return unary_union(out)


def footprints(field, ids):
    """The ground plans of buildings of a field, as one shape in the local frame."""
    from shapely import Polygon
    from shapely.ops import unary_union
    meta = json.load(open(os.path.join(os.path.dirname(OUT), 'airports', field + '.json')))
    found = {b['id']: Polygon(np.array(b['poly']) + np.array(meta['origin'])) for b in meta['buildings'] if b['id'] in ids}
    assert len(found) == len(set(ids)), f'{field}: buildings that are not there: {set(ids) - set(found)}'
    return unary_union(list(found.values()))


def level(patch, X, Z, now):
    """(samples to level, their heights, samples to keep) of a patch with "level"."""
    import shapely
    from scipy.interpolate import RBFInterpolator
    paved = pavement(patch['field'], (X.min(), Z.min(), X.max(), Z.max()))
    if 'under' in patch:
        paved = paved.union(footprints(patch['field'], patch['under']))
    pts = np.array(patch['level'], float)
    want = RBFInterpolator(pts[:, :2], pts[:, 2], kernel='thin_plate_spline', degree=1)(np.stack([X.ravel(), Z.ravel()], 1)).reshape(X.shape)
    d = X[0, 1] - X[0, 0]
    on = shapely.contains_xy(paved.buffer(d / 2), X, Z)
    off = on & (np.abs(now - want) > RIGHT)
    near = ndimage.distance_transform_edt(~off) * d <= MARGIN
    return near, want, on & ~near


def membrane(patch, tiles):
    """The difference the patch makes on the finest level."""
    import shapely
    from shapely.geometry import Polygon
    L, d = MAX_CORE, ROOT_SIZE / (1 << MAX_CORE) / 64
    p = Polygon(patch['poly'])
    x0, z0, x1, z1 = p.bounds
    i0, j0 = int((x0 - ROOT_MIN_X) // d) - 2, int((z0 - ROOT_MIN_Z) // d) - 2
    g, wet = ground(tiles, L, i0, j0, int((x1 - x0) // d) + 6, int((z1 - z0) // d) + 6)
    assert not np.isnan(g.a).any(), 'the patch reaches past the finest tiles'
    H, W = g.a.shape
    X, Z = np.meshgrid(ROOT_MIN_X + (i0 + np.arange(W)) * d, ROOT_MIN_Z + (j0 + np.arange(H)) * d)
    free, delta = shapely.contains_xy(p, X, Z) & ~wet, np.zeros((H, W))
    if 'level' in patch:
        flat, want, right = level(patch, X, Z, g.a)
        flat &= free
        if not flat.any():   # (level already: an earlier run)
            return Window(L, i0, j0, delta)
        away, at = ndimage.distance_transform_edt(~flat, return_indices=True)
        foot, rise = want[at[0], at[1]], away * d * BANK
        new = np.where(flat, want, np.clip(g.a, foot - rise, foot + rise))
        new[right | wet] = g.a[right | wet]
        delta = new - g.a
        delta[np.abs(delta) < SMALL] = 0
        assert not delta[~free].any(), f'{patch["id"]}: a bank leaves the polygon'
        return Window(L, i0, j0, delta)
    num = np.full((H, W), -1)
    num[free] = np.arange(free.sum())
    rows, cols, rhs = [], [], np.zeros(free.sum())
    for r, c in zip(*np.nonzero(free)):
        for a, b in ((r - 1, c), (r + 1, c), (r, c - 1), (r, c + 1)):
            if num[a, b] >= 0:
                rows.append(num[r, c]); cols.append(num[a, b])
            else:
                rhs[num[r, c]] += g.a[a, b]
    n = len(rhs)
    A = sparse.csc_matrix((np.full(len(rows), -1.), (rows, cols)), (n, n)) + 4 * sparse.eye(n, format='csc')
    delta[free] = spsolve(A, rhs) - g.a[free]
    delta[np.abs(delta) < SMALL] = 0
    return Window(L, i0, j0, delta)


def lower(tiles, win, pins):
    """Add the difference to the tiles of its level (and to the same tiles in pins.bin)."""
    wet, now = np.zeros(win.a.shape, bool), np.zeros(win.a.shape)
    low, high = np.full(win.a.shape, -np.inf), np.full(win.a.shape, np.inf)   # what every tile that holds a sample can say
    for i, j in win.tiles():
        s, t = win.slices(i, j, -1, NS), tiles.get(win.L, i, j)
        if s and t is not None:
            wet[s[0]] |= t['water'][s[1]]
            now[s[0]] = tiles.height(t)[s[1]]
            low[s[0]], high[s[0]] = np.maximum(low[s[0]], t['hmin']), np.minimum(high[s[0]], t['hmin'] + 65535 * t['scale'])
    win.a[wet] = 0
    new = np.where(win.a != 0, np.clip(now + win.a, low, high), now)
    assert np.abs(new - now - win.a).max() <= ROOM, f'level {win.L}: the new ground leaves the height range of its tile by {np.abs(new - now - win.a).max():.2f} m'
    win.a = new - now
    for i, j in win.tiles():
        s = win.slices(i, j, -1, NS)
        if not s or not np.any(np.abs(win.a[s[0]]) >= SMALL):
            continue
        t = tiles.get(win.L, i, j)
        if t is None:
            assert win.L < MAX_CORE, 'the patch reaches past the finest tiles'
            continue
        dv = win.a[s[0]] / t['scale']
        v = np.where(np.abs(win.a[s[0]]) >= SMALL, np.round(t['v'][s[1]] + dv), t['v'][s[1]]).astype(np.int64)
        v = np.clip(v, 0, 65535)   # (the last bit)
        moved = v != t['v'][s[1]]
        if not moved.any():
            continue
        t['v'][s[1]] = v
        tiles.touch(win.L, i, j)
        if (win.L, i, j) in pins:
            p = pins[(win.L, i, j)][s[1]]   # (a view)
            p[moved] = np.round(tiles.height(t)[s[1]][moved] / Q).astype(np.int64)


def sun_visibility(h, d, steps):
    """terrain_build.sun_vis(sun_excess(h, d, ...)) for a small window (NaN = no tile there: hides nothing)."""
    az, tan_el, ex = np.radians(SUN_AZ), np.tan(np.radians(SUN_EL)), np.full(h.shape, -1e9)
    H, W = h.shape
    for k in range(1, steps + 1):
        oi, oj = int(round(np.sin(az) * k)), int(round(-np.cos(az) * k))
        j0, j1, i0, i1 = max(0, -oj), min(H, H - oj), max(0, -oi), min(W, W - oi)
        if (oi == 0 and oj == 0) or j0 >= j1 or i0 >= i1:
            continue
        ex[j0:j1, i0:i1] = np.fmax(ex[j0:j1, i0:i1], h[j0 + oj:j1 + oj, i0 + oi:i1 + oi] - h[j0:j1, i0:i1] - d * np.hypot(oi, oj) * tan_el)
    return 1.0 - np.clip((ex + 2.0) / 14.0, 0.0, 1.0)


def shade(tiles, before, after, log):
    """The baked sun visibility where the patch changed what hides the sun. before / after: heights of level 8 (8 m, tiles inside
    the core) or level 6 (32 m, the wide tiles) around the patch, wide enough that nothing further away reaches it."""
    d = ROOT_SIZE / (1 << before.L) / 64
    old, new = (sun_visibility(w.a, d, 60) for w in (before, after))
    where = np.argwhere(np.abs(new - old) > 1e-4)
    if not len(where):
        return
    (r0, c0), (r1, c1) = where.min(0), where.max(0)
    x0, z0 = ROOT_MIN_X + before.i0 * d, ROOT_MIN_Z + before.j0 * d
    box = (x0 + (c0 - 1) * d, z0 + (r0 - 1) * d, x0 + (c1 + 1) * d, z0 + (r1 + 1) * d)
    off = 0
    for (L, i, j) in sorted(tiles.have):
        s = ROOT_SIZE / (1 << L)
        tx, tz = ROOT_MIN_X + i * s, ROOT_MIN_Z + j * s
        if tx > box[2] or tx + s < box[0] or tz > box[3] or tz + s < box[1]:
            continue
        inside = tx >= CORE['x0'] and tx + s <= CORE['x1'] and tz >= CORE['z0'] and tz + s <= CORE['z1']
        if inside != (before.L == 8):
            continue
        xs, zs = (tx + np.arange(NV) * s / 64 - x0) / d, (tz + np.arange(NV) * s / 64 - z0) / d
        c, r = np.nonzero((xs >= c0 - 1) & (xs <= c1 + 1))[0], np.nonzero((zs >= r0 - 1) & (zs <= r1 + 1))[0]
        if not len(c) or not len(r):
            continue
        grid = np.meshgrid(zs[r], xs[c], indexing='ij')
        a, b = (np.clip(np.round(ndimage.map_coordinates(v, grid, order=1) * 255), 0, 255).astype(np.int64) for v in (old, new))
        t, at = tiles.get(L, i, j), np.ix_(r, c)
        off = max(off, int(np.abs(t['sun'][at] - a).max()))   # (what we compute of the old ground is what was baked)
        moved = a != b
        if moved.any():
            t['sun'][at] = np.where(moved, b, t['sun'][at])
            tiles.touch(L, i, j)
    log(f'  sun visibility, level {before.L} grid: up to {np.abs(new - old).max():.2f}, the old values met within {off}/255')
    assert off <= 2, 'the baked visibility is not what this ground gives'


def read_pins():
    raw = zlib.decompress(open(os.path.join(OUT, 'pins.bin'), 'rb').read())
    n = struct.unpack_from('<I', raw, 0)[0]
    head = json.loads(raw[4:4 + n])
    assert head['q'] == Q
    body, size, tiles, water = raw[4 + n:], NS * NS * 2 + WB, {}, {}
    for k, key in enumerate(map(tuple, head['tiles'])):
        b = body[k * size:(k + 1) * size]
        tiles[key] = np.cumsum(np.cumsum(np.frombuffer(b[:NS * NS * 2], '<i2').reshape(NS, NS).astype(np.int64), 0), 1)
        water[key] = b[NS * NS * 2:]
    return raw[:4 + n], tiles, water


def write_pins(head, tiles, water):
    out = bytearray(head)
    for key, c in tiles.items():
        out += np.diff(np.diff(c, axis=1, prepend=0), axis=0, prepend=0).astype('<i2').tobytes() + water[key]
    return zlib.compress(bytes(out), 9)


def main(dry=False, log=print):
    tiles, (head, pins, water) = Tiles(), read_pins()
    pinned = {k: v.copy() for k, v in pins.items()}
    for patch in json.load(open(os.path.join(DATA_DIR, 'terrain_patches.json')))['patches']:
        win = membrane(patch, tiles)
        d = ROOT_SIZE / (1 << MAX_CORE) / 64
        log(f'{patch["id"]}: {win.a.min():.2f} … {win.a.max():.2f} m, {np.abs(win.a).sum() * d * d:.0f} m3 on {(win.a != 0).sum() * d * d:.0f} m2')
        if os.path.isdir(os.path.join(OUT, 'h')):   # (raw_packs compares every tile the patch may have touched, also after an earlier run)
            tiles.around(patch['poly'], 60)
        if not win.a.any():
            continue
        sun = {}
        while True:
            if win.L in (8, 6):
                pad = 40
                sun[win.L] = [ground(tiles, win.L, win.i0 - pad, win.j0 - pad, win.a.shape[1] + 2 * pad, win.a.shape[0] + 2 * pad)[0]]
            lower(tiles, win, pins)
            if win.L in sun:
                w = sun[win.L][0]
                sun[win.L].append(ground(tiles, win.L, w.i0, w.j0, w.a.shape[1], w.a.shape[0])[0])
            if win.L == 0:
                break
            win = win.down()
        for before, after in sun.values():
            shade(tiles, before, after, log)
    files = tiles.files()
    if any(not np.array_equal(pins[k], pinned[k]) for k in pins):
        files[os.path.join(OUT, 'pins.bin')] = write_pins(head, pins, water)
    for path, data in files.items():
        if not dry:
            publish(path, data)
        log(f'  {os.path.relpath(path, OUT)} {len(data)} bytes')
    for line in tiles.raw_packs(dry):
        log('  ' + line)
    log(f'{len(files)} files, {sum(map(len, files.values())) / 1e6:.2f} MB' + (' (dry run)' if dry else '') if files else 'nothing to change')


if __name__ == '__main__':
    main('--dry' in sys.argv)
