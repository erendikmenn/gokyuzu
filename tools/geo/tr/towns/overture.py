"""Building outlines that OpenStreetMap does not have yet: Overture Maps "buildings" (AWS Open Data, public, no account).

    P=<python with pyarrow, shapely>
    $P tools/geo/tr/towns/overture.py plan              # megabytes a town, from the files' indexes
    $P tools/geo/tr/towns/overture.py get <town> …      # its row groups -> data/tr/_cache/overture/groups
    $P -I tools/geo/tr/towns/overture.py towns <town> … # … -> overture/towns/<town>.jsonl.gz, a line [id, confidence, [[lon, lat] …]]

The rule is the one of İstanbul (CONTRACTS-IST.md, 6.A): OpenStreetMap first; Overture's OpenStreetMap rows are dropped, its machine
drawn outlines (Microsoft ML Buildings) fill the gaps. A stated confidence below 0.8 is refused; most rows of this release state none.
Only row groups whose bounding boxes touch a town are read, and every byte goes into a ledger that stops the download at LIMIT.
Towns with `outlines` in towns.json use the files; survey.py adds them, infill.py then only fills streets that neither source knows.
"""
import concurrent.futures as cf
import glob
import gzip
import io
import json
import math
import os
from pathlib import Path
import struct
import sys
import threading

ROOT = Path(__file__).resolve().parents[4]
OUT = ROOT / 'data/tr/_cache/overture'
RELEASE = '2026-12-16.0'
PREFIX = f'overturemaps-us-west-2/release/{RELEASE}/theme=buildings/type=building/'
COLUMNS = ['id', 'sources', 'height', 'num_floors', 'subtype', 'class', 'roof_shape', 'is_underground', 'geometry', 'bbox']
COUNTRY = (25.6, 34.9, 44.9, 42.2)
FILES = [*range(201, 224), *range(409, 440)]        # the files are sorted by place: these hold Türkiye and Cyprus in this release
LIMIT = 2.9e9
SURE = .8


def towns():
    return {t['id']: t for t in json.loads((ROOT / 'data/tr/towns.json').read_text(encoding='utf8'))['towns']}


def box(t, wide=1.02):
    """`reach`: districts outside the circle of the town (`also` of towns.json) belong to it."""
    r = max(t['radius'], t.get('reach', 0))
    a, b = r / 111320 / math.cos(math.radians(t['lat'])) * wide, r / 110900 * wide
    return t['lon']-a, t['lat']-b, t['lon']+a, t['lat']+b


def hit(a, b):
    return a[0] <= b[2] and a[2] >= b[0] and a[1] <= b[3] and a[3] >= b[1]


def put(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    new = path.with_name(path.name + '.new')
    new.write_bytes(data)
    os.replace(new, path)


class Bucket:
    """The public bucket with a ledger of the bytes read from it."""

    def __init__(self):
        for k in list(os.environ):
            if k.startswith('AWS_'):
                del os.environ[k]                   # public data: never the shell's profile or keys
        os.environ['AWS_EC2_METADATA_DISABLED'] = 'true'
        import pyarrow.fs as fs
        self.s3 = fs.S3FileSystem(anonymous=True, region='us-west-2')
        self.lock, self.path = threading.Lock(), OUT / 'okunan.json'
        self.used = json.loads(self.path.read_text())['bytes'] if self.path.exists() else 0
        names = OUT / 'files.json'
        if not names.exists():
            put(names, json.dumps(sorted((f.path, f.size) for f in self.s3.get_file_info(fs.FileSelector(PREFIX))
                                         if f.path.endswith('.parquet'))).encode())
        self.files = json.loads(names.read_text())

    def count(self, n):
        with self.lock:
            if self.used + n > LIMIT:
                raise SystemExit(f'limit: {self.used/1e9:.2f} GB read, {n/1e6:.1f} MB more asked')
            self.used += n
            put(self.path, json.dumps({'bytes': self.used, 'release': RELEASE}).encode())

    def index(self, i):
        """Metadata of file i, read once."""
        import pyarrow.parquet as pq
        path = OUT / f'footer/{i:03d}.bin'
        if not path.exists():
            name, size = self.files[i]
            with self.s3.open_input_file(name) as f:
                n = struct.unpack('<I', f.read_at(4, size-8))[0]
                self.count(n+8)
                put(path, b'PAR1' + f.read_at(n+8, size-n-8))
        return pq.read_metadata(path)


class Counted(io.RawIOBase):
    def __init__(self, bucket, i):
        self.b, (name, self.size) = bucket, bucket.files[i]
        self.f, self.at = bucket.s3.open_input_file(name), 0

    def readable(self):
        return True

    seekable = readable

    def tell(self):
        return self.at

    def seek(self, to, whence=0):
        self.at = to + (0, self.at, self.size)[whence]
        return self.at

    def read(self, n=-1):
        n = self.size-self.at if n is None or n < 0 else min(n, self.size-self.at)
        self.b.count(n)
        out = self.f.read_at(n, self.at)
        self.at += n
        return out


def groups(bucket):
    """[file, row group, west, south, east, north, rows, bytes of our columns] over the country."""
    path = OUT / 'groups.json'
    if path.exists():
        return json.loads(path.read_text())
    out = []
    with cf.ThreadPoolExecutor(16) as pool:
        for i, md in zip(FILES, pool.map(bucket.index, FILES)):
            names = [md.row_group(0).column(c).path_in_schema for c in range(md.num_columns)]
            at = [names.index('bbox.'+k) for k in ('xmin', 'ymin', 'xmax', 'ymax')]
            ours = [c for c, n in enumerate(names) if n.split('.')[0] in COLUMNS]
            for r in range(md.num_row_groups):
                g = md.row_group(r)
                s = [g.column(c).statistics for c in at]
                b = (s[0].min, s[1].min, s[2].max, s[3].max)
                if hit(b, COUNTRY):
                    out.append([i, r, *b, g.num_rows, sum(g.column(c).total_compressed_size for c in ours)])
    put(path, json.dumps(out).encode())
    return out


def part(g):
    return OUT / f'groups/{g[0]:03d}_{g[1]:03d}.parquet'


def plan(names):
    seen, total = set(), 0
    for k, t in towns().items():
        if names and k not in names:
            continue
        new = [g for g in groups(Bucket()) if hit(g[2:6], box(t)) and (g[0], g[1]) not in seen]
        seen |= {(g[0], g[1]) for g in new}
        total += sum(g[7] for g in new)
        print(f'{k}: {sum(g[7] for g in new)/1e6:.0f} MB more, {total/1e6:.0f} MB in all, {sum(not part(g).exists() for g in new)} parts missing')


def get(names):
    import pyarrow as pa
    import pyarrow.parquet as pq
    bucket, all_ = Bucket(), towns()
    todo = [g for g in groups(bucket) if any(hit(g[2:6], box(all_[k])) for k in names) and not part(g).exists()]
    (OUT / 'groups').mkdir(parents=True, exist_ok=True)

    def one(g):
        f = pq.ParquetFile(pa.PythonFile(Counted(bucket, g[0]), mode='r'), metadata=bucket.index(g[0]))
        table = f.read_row_group(g[1], columns=COLUMNS, use_threads=False)
        new = part(g).with_suffix('.new')
        pq.write_table(table, new, compression='zstd')
        os.replace(new, part(g))

    with cf.ThreadPoolExecutor(12) as pool:
        list(pool.map(one, todo))
    print(len(todo), 'parts read, ledger', round(bucket.used/1e6), 'MB')


def outlines(k):
    """Machine drawn outlines within reach of the town; rows() cuts them to its districts."""
    import pyarrow.compute as pc
    import pyarrow.parquet as pq
    import shapely as sh
    t = towns()[k]
    b, kx, ky = box(t, 1), 111320*math.cos(math.radians(t['lat'])), 110900
    rows, seen = [], set()
    for g in json.loads((OUT / 'groups.json').read_text()):
        if not hit(g[2:6], b):
            continue
        if not part(g).exists():
            raise SystemExit(f'{k}: {part(g).name} is missing, run get')
        table = pq.read_table(part(g), columns=['id', 'sources', 'is_underground', 'geometry', 'bbox'])
        side = {s: pc.struct_field(table.column('bbox'), s) for s in ('xmin', 'ymin', 'xmax', 'ymax')}
        near = pc.and_(pc.and_(pc.less_equal(side['xmin'], b[2]), pc.greater_equal(side['xmax'], b[0])),
                       pc.and_(pc.less_equal(side['ymin'], b[3]), pc.greater_equal(side['ymax'], b[1])))
        table = table.filter(near)
        for name, source, under, wkb in zip(*(table.column(c).to_pylist() for c in ('id', 'sources', 'is_underground', 'geometry'))):
            if not source or under or name in seen or any(s['dataset'] == 'OpenStreetMap' for s in source):
                continue
            sure = source[0].get('confidence')
            if sure is not None and sure < SURE:
                continue
            seen.add(name)
            shape = sh.from_wkb(wkb)
            for n, p in enumerate(shape.geoms if shape.geom_type == 'MultiPolygon' else [shape]):
                if math.hypot((p.centroid.x-t['lon'])*kx, (p.centroid.y-t['lat'])*ky) <= max(t['radius'], t.get('reach', 0)):
                    rows.append([f"ov{name[:12]}{f'.{n}' if n else ''}", sure, [[round(x, 7), round(y, 7)] for x, y in p.exterior.coords]])
    put(OUT / f'towns/{k}.jsonl.gz', gzip.compress(''.join(json.dumps(r, separators=(',', ':'))+'\n' for r in rows).encode(), 6))
    print(k, len(rows), 'outlines', sum(r[1] is None for r in rows), 'without a stated confidence')


def rows(town, zone, data):
    """Outlines as buildings like those of survey.load(), without the ones that OSM, a street or the place itself speaks against."""
    import numpy as np
    import shapely as sh
    from shapely import STRtree
    import city_ist as city
    import infill
    path = OUT / f"towns/{town['id']}.jsonl.gz"
    if not path.exists():
        raise SystemExit(f'{path} is missing: see the head of overture.py')
    names, shapes, lost = [], [], {}
    with gzip.open(path, 'rt') as f:
        for name, _, ring in map(json.loads, f):
            for g in city.as_polys(sh.Polygon(city.proj(ring)).buffer(0)):
                names.append(name)
                shapes.append(g)
    names, shapes = np.array(names), np.array(shapes)

    def keep(ok, why):
        nonlocal names, shapes
        lost[why] = int((~ok).sum())
        names, shapes = names[ok], shapes[ok]

    def covered(by):
        """Area of each outline under these polygons (which may overlap one another)."""
        out, by = np.zeros(len(shapes)), np.array(by)
        if len(by) and len(shapes):
            a, b = STRtree(by).query(shapes, predicate='intersects')
            np.add.at(out, a, sh.area(sh.intersection(shapes[a], by[b])))
        return out

    sh.prepare(zone)
    keep(sh.contains(zone, sh.centroid(shapes)), 'outside')
    keep((sh.area(shapes) >= 19) & ~sh.is_empty(sh.buffer(shapes, -1.4)), 'small')
    keep(~sh.intersects(data['fields'], shapes), 'airfield, landmark')
    keep(covered(data['never']) < .25*sh.area(shapes), 'water, pitch, site')
    mapped = np.array([h['poly'] for h in data['houses']+data['parts']])
    if len(mapped):
        over = covered(mapped)
        keep(over < .1*sh.area(shapes), 'mapped')
        tree = STRtree(mapped)
        a, b = tree.query(shapes, predicate='intersects')
        for k in np.unique(a):                      # walls that touch: the mapped house keeps its ground
            shapes[k] = largest(shapes[k].difference(sh.union_all(mapped[b[a == k]]).buffer(.2, join_style=2)))
        side = np.zeros(len(shapes), bool)
        side[tree.query(shapes, predicate='dwithin', distance=1.5)[0]] = True
        keep((sh.area(shapes) >= 19) & ~(side & (sh.area(shapes) < 45)), 'annexe of a mapped house')
    streets = [(k, g) for k, g in data['streets'] if k in infill.WIDTH and k not in ('service', 'pedestrian')]
    if streets:                                     # one outline over both sides of a street is two rows of houses
        lines = np.array([g for _, g in streets])
        a, b = STRtree(lines).query(sh.buffer(shapes, -2), predicate='intersects')
        cut = {}
        for k, m in zip(a, b):
            if lines[m].intersection(shapes[k]).length > 6:
                cut.setdefault(k, []).append(lines[m].buffer(infill.WIDTH[streets[m][0]]-1.2, 2))
        more = []
        for k, roads in cut.items():
            pieces = city.as_polys(shapes[k].difference(sh.union_all(roads)).buffer(-1, join_style=2).buffer(1, join_style=2))
            more += [(f'{names[k]}.s{n}', g) for n, g in enumerate(p for p in pieces if p.area >= 40)]
        keep(~np.isin(np.arange(len(shapes)), list(cut)), 'across a street')
        lost['across a street'] -= len({n.split('.s')[0] for n, _ in more})
        names, shapes = np.array([*names, *(n for n, _ in more)]), np.array([*shapes, *(g for _, g in more)])
    order = np.argsort(-sh.area(shapes), kind='stable')
    names, shapes = names[order], shapes[order]
    a, b = STRtree(shapes).query(shapes, predicate='intersects')
    a, b = a[b < a], b[b < a]                       # b is the larger one
    twice = np.zeros(len(shapes), bool)
    twice[a[sh.area(sh.intersection(shapes[a], shapes[b])) > .1*sh.area(shapes[a])]] = True
    keep(~twice, 'twice')
    print(town['id'], 'outlines left out:', lost, flush=True)
    return [dict(id=str(n), poly=sh.geometry.polygon.orient(g, 1.), tags={'building': 'yes', 'gokyuzu:outline': 'ml'}) for n, g in zip(names, shapes)]


def largest(g):
    import city_ist as city
    return max(city.as_polys(g), key=lambda p: p.area, default=g)


if __name__ == '__main__':
    task, names = sys.argv[1], sys.argv[2:]
    if task == 'plan':
        plan(names)
    elif task == 'get':
        get(names or [k for k, t in towns().items() if t.get('outlines')])
    elif task == 'towns':
        for name in names or [k for k, t in towns().items() if t.get('outlines')]:
            outlines(name)
    else:
        raise SystemExit(__doc__)
