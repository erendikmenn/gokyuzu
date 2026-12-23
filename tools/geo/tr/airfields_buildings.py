"""Buildings of the Turkish airfields without Blender.

The shapes come from the same functions as every other airport of the game (blender/airports: build_buildings, structures,
geom). Those are plain Python except for the last step, so this file stands in for the few Blender calls and runs all
fields in one go. It writes the raw meshes to _cache/<icao>.mesh.{json,bin}; tools/geo/tr/airfields-glb.mjs then compresses
them, adds the façades and writes <icao>_buildings.glb with the shared KTX2 textures.

  $PY tools/geo/tr/airfields_buildings.py ltbr lcen ...
  $PY tools/geo/tr/airfields_buildings.py --all --jobs 6
"""
import argparse, json, math, os, sys, types
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import shapely
from shapely.geometry import Polygon

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / 'assets/tr/airports'
CACHE = OUT / '_cache'
sys.path[:0] = [str(ROOT / 'tools/geo'), str(ROOT / 'blender/airports'), str(ROOT / 'blender/common')]


class Vector(tuple):
    x = property(lambda v: v[0]); y = property(lambda v: v[1]); z = property(lambda v: v[2])

    def __new__(cls, p):
        return super().__new__(cls, map(float, p))

    def __sub__(a, b):
        return Vector(p - q for p, q in zip(a, b))

    def cross(a, b):
        return Vector((a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]))


def tessellate_polygon(rings):
    """Triangles as indices into the flattened rings, like mathutils.geometry.tessellate_polygon."""
    at = {}
    for k, p in enumerate(p for r in rings for p in r):
        at.setdefault((p[0], p[1]), k)
    shape = Polygon([(p[0], p[1]) for p in rings[0]], [[(p[0], p[1]) for p in h] for h in rings[1:]])
    if not shape.is_valid:
        shape = shape.buffer(0)
    out = []
    for t in getattr(shapely.constrained_delaunay_triangles(shape), 'geoms', []):
        ring = t.exterior.coords[:3]
        k = [at.get(p) if p in at else min(at, key=lambda q: math.dist(p, q)) for p in ring]
        k = [i if isinstance(i, int) else at[i] for i in k]
        if len(set(k)) == 3:
            out.append(k)
    return out


def stand_ins():
    """The parts of Blender the building code asks for."""
    bpy = types.ModuleType('bpy')
    mathutils = types.ModuleType('mathutils')
    mathutils.Vector = Vector
    mathutils.geometry = types.SimpleNamespace(tessellate_polygon=tessellate_polygon)
    util = types.ModuleType('util')
    util.REPO, util.reset_scene, util.export_glb = str(ROOT), None, None
    sys.modules.update(bpy=bpy, mathutils=mathutils, util=util)


def flat_text(mb, txt, size, origin, facing, mat, depth=0.03):
    """structures.text with the game's own runway / sign glyphs."""
    import airports_lib as L
    poly, width = L.text_polygon(txt.replace('İ', 'I'), h=size * .72)
    out, right = {'+Y': ((0, 1), (-1, 0)), '-Y': ((0, -1), (1, 0)), '+X': ((1, 0), (0, 1)), '-X': ((-1, 0), (0, -1))}[facing]
    for p in L.polys_of(poly):
        v, t = L.triangulate_polygon(p)
        for tri in t:
            q = [v[i] for i in tri]
            if (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[1][1] - q[0][1]) * (q[2][0] - q[0][0]) < 0:
                q = q[::-1]
            mb.face([(origin[0] + right[0] * (x - width / 2) + out[0] * depth, origin[1] + right[1] * (x - width / 2) + out[1] * depth,
                      origin[2] + y) for x, y in q], [(0, 0)] * 3, mat)


class Node(dict):
    """What to_object returns: the caller sets the rotation and the kind."""
    rotation_euler = (0.0, 0.0, 0.0)


def collect(mb, name, location, nodes):
    if not mb.f:
        return None
    ob = Node()
    ob.name, ob.location, ob.mesh = name, location, triangles(mb)
    nodes.append(ob)
    return ob


def triangles(mb):
    """{material: (vertices Nx8 [position, normal, uv] in glTF axes, indices)}; smooth faces share averaged normals."""
    v = np.asarray(mb.v, dtype=np.float64)
    faces = {}
    for f, uv, m, smooth in zip(mb.f, mb.uv, mb.mi, mb.smooth):
        p = v[f]
        q = np.roll(p, -1, 0)
        n = np.array([((p[:, 1] - q[:, 1]) * (p[:, 2] + q[:, 2])).sum(), ((p[:, 2] - q[:, 2]) * (p[:, 0] + q[:, 0])).sum(),
                      ((p[:, 0] - q[:, 0]) * (p[:, 1] + q[:, 1])).sum()])
        area = np.linalg.norm(n)
        if area > 1e-7:
            faces.setdefault(mb.mats[m], []).append((p, n / area, np.asarray(uv, dtype=np.float64), smooth))
    out = {}
    for mat, fs in faces.items():
        round_ = {}
        for p, n, uv, smooth in fs:
            if smooth:
                for c in p:
                    round_.setdefault(tuple(np.round(c, 3)), []).append(n)
        rows, index, seen = [], [], {}
        for p, n, uv, smooth in fs:
            ids = []
            for c, t in zip(p, uv):
                m = n
                if smooth:
                    near = [k for k in round_[tuple(np.round(c, 3))] if k @ n > .6]
                    m = np.sum(near, 0)
                    m = m / np.linalg.norm(m)
                row = (c[0], c[2], -c[1], m[0], m[2], -m[1], t[0], 1 - t[1])                 # Blender Z up -> glTF Y up, V down
                key = tuple(np.round(row, 4))
                if key not in seen:
                    seen[key] = len(rows)
                    rows.append(row)
                ids.append(seen[key])
            for k in range(1, len(ids) - 1):
                if len({ids[0], ids[k], ids[k + 1]}) == 3:
                    index.extend((ids[0], ids[k], ids[k + 1]))
        if index:
            out[mat] = (np.asarray(rows, dtype=np.float32), np.asarray(index, dtype=np.uint32))
    return out


def build(icao):
    stand_ins()
    os.environ['GEO_REGION'] = 'tr'
    sys.argv = ['build_buildings', '--', icao]
    sys.modules.pop('build_buildings', None)
    import geom, structures
    nodes = []
    geom.MB.to_object = lambda mb, name, location=(0, 0, 0), collection=None: collect(mb, name, location, nodes)
    structures.text = flat_text
    sys.modules['util'].reset_scene = nodes.clear
    done = {}

    class Finished(Exception):
        pass

    def stop(path, *a, **k):
        done['path'] = path
        raise Finished

    sys.modules['util'].export_glb = stop
    bpy = sys.modules['bpy']
    bpy.context = types.SimpleNamespace(scene=types.SimpleNamespace(objects=[]))
    import build_buildings
    import io, contextlib
    try:
        with contextlib.redirect_stdout(io.StringIO()):
            build_buildings.main()
    except Finished:
        pass
    blob, objects, count = bytearray(), [], 0
    for ob in nodes:
        prims = []
        for mat, (rows, index) in sorted(ob.mesh.items()):
            prims.append(dict(mat=mat, at=len(blob), n=len(rows), tris=len(index) // 3))
            blob += rows.tobytes() + index.tobytes()
            count += len(index) // 3
        r = ob.rotation_euler[2]
        objects.append(dict(name=ob.name, kind=ob.get('kind'), at=[round(ob.location[0], 3), 0, round(-ob.location[1], 3)],
                            yaw=round(r, 6), prims=prims))
    CACHE.mkdir(exist_ok=True)
    defs = {m: build_buildings.M.DEFS[m] for m in sorted({p['mat'] for o in objects for p in o['prims']})}
    (CACHE / f'{icao}.mesh.bin').write_bytes(bytes(blob))
    (CACHE / f'{icao}.mesh.json').write_text(json.dumps(dict(icao=icao, objects=objects, materials=defs)))
    return icao, len(objects), count


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('icao', nargs='*')
    ap.add_argument('--all', action='store_true')
    ap.add_argument('--jobs', type=int, default=4)
    a = ap.parse_args()
    from_table = [f['icao'].lower() for f in json.loads((ROOT / 'data/tr/airfields.json').read_text())['airfields']] if a.all else []
    names = a.icao or [n for n in from_table if (OUT / f'{n}.json').is_file() and n not in ('ltac', 'ltbj')]
    with ProcessPoolExecutor(min(a.jobs, len(names) or 1)) as pool:
        for icao, objects, tris in pool.map(build, names):
            print(f'{icao}: {objects} objects, {tris} triangles')
