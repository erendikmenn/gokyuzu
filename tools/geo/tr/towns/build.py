"""Towns → city tiles of map `tr`: records, meshes, obstacles, index rows. See README.md.

  python tools/geo/tr/towns/build.py survey [ank izm ...]     rows → <cache>/town_rows/<id>.json (parallel per town)
  python tools/geo/tr/towns/build.py tiles                    all towns → L1 / L2 / L3 tile records and obstacle rasters
  python tools/geo/tr/towns/build.py meshes [--force]         changed tiles → GLB (staging folder, parallel)
  python tools/geo/tr/towns/build.py install                  staging → assets/tr/city, index.json; foreign tiles stay
Every step only redoes what changed. Work files stay under TR_CACHE.
"""
from collections import defaultdict
import gzip
from hashlib import md5
import inspect
import json
import math
import multiprocessing as mp
import os
from pathlib import Path
import struct
import sys
import time
import warnings

import numpy as np

from townlib import CACHE, DATA, OUT, TOWNS, dump, istanbul, local
import city_ist as city
import city_mesh as mesh
import kit
import konak_pier
import monuments
from shapely import Point, Polygon

# shapely's minimum rectangle divides by zero on collinear slivers, which are dropped afterwards
warnings.filterwarnings('ignore', message='.*oriented_envelope')

ROWS = CACHE.parent / 'town_rows'
WORK = CACHE.parent / 'town_tiles'          # prepared records, the TILES folder of city_ist
STAGE = CACHE.parent / 'town_stage'         # l0 l1 l2 l3 obst
CITY = OUT / 'city'
SOURCES = [Path(mesh.__file__), Path(kit.__file__), Path(monuments.__file__), Path(konak_pier.__file__)]
JOBS = int(os.environ.get('JOBS', 6))


def survey_one(key):
    from ground import height
    import structures
    import survey
    t = time.time()
    tiles, rest = survey.records(key)
    lay = structures.build(key, rest, height)
    for k, rows in lay.records.items():
        tiles.setdefault(k, []).extend(rows)
    out = dict(town=key, tiles={f'{i}_{j}': v for (i, j), v in sorted(tiles.items())},
               extras={f'{i}_{j}': v for (i, j), v in sorted(lay.extras.items())})
    dump(ROWS / f'{key}.json', out)
    kinds = defaultdict(int)
    for v in lay.extras.values():
        for r in v:
            kinds[r['k']] += 1
    return f"{key}: {sum(map(len, tiles.values()))} shells in {len(tiles)} km², {dict(kinds)}, {time.time()-t:.0f} s"


def survey_all(keys):
    keys = keys or list(TOWNS)
    keys.sort(key=lambda k: -(CACHE / f'{k}.jsonl.gz').stat().st_size)
    with mp.get_context('spawn').Pool(min(JOBS, len(keys))) as pool:
        for line in pool.imap_unordered(survey_one, keys, chunksize=1):
            print(line, flush=True)
    unused = set(json.loads((DATA / 'city-overrides.json').read_text())['buildings']) - seen_ids()
    print(len(unused), 'corrections without a feature in any town:', *sorted(unused), flush=True)


def seen_ids():
    from extract import read
    return {row[0] for key in TOWNS if (CACHE / f'{key}.jsonl.gz').exists() for row in read(key)}


def column(r):
    """Collision columns of one building record (the rule of city_ist.write_all_obstacles)."""
    p = Polygon(r['p'])
    top = r['h'] + (r['roof'].get('rise', 0.) if r['roof']['t'] != 'flat' else 0.)
    out = [(top, *r['a'], (p if p.is_valid else p.buffer(0)).buffer(1.))]
    if r.get('mq'):
        x, z, rad, y0, drum, rise = r['mq']['d']
        out.append((y0+drum+rise, x, z, Point(x, z).buffer(rad*.8, 8)))
        out += [(h, u, v, Point(u, v).buffer(m+1., 8)) for u, v, m, h in r['mq']['m']]
    return out


def write(path, text):
    """Only touch files that change: their hash decides what is built again."""
    if not path.exists() or path.read_text() != text:
        path.write_text(text)


def in_core(i, j):
    """Centres get every façade band, courtyard and eave; around them the near level uses the simplified outlines (a quarter
    smaller) and leaves out sheds. `core`: metres round the centre of a town, `cores`: [lon, lat, metres] of further ones."""
    if not CORES:
        for t in TOWNS.values():
            CORES.append((*local(t['lon'], t['lat']), t.get('core', .3*t['radius'])))
            CORES.extend((*local(lon, lat), r) for lon, lat, r in t.get('cores', []))
    x, z = (i+.5)*city.T1, (j+.5)*city.T1
    return any(math.hypot(x-a, z-b) < r for a, b, r in CORES)


CORES = []


def guessed(r):
    """An outline from overture.py or a house of infill.py: no feature of OpenStreetMap that two towns could both name."""
    return r.get('id', '').startswith(('x', 'ov'))


def shed(r):
    return r['h'] < 4.5 and not r.get('mq') and not r.get('keep') and Polygon(r['p']).area < 30


def tiles():
    from survey import region
    WORK.mkdir(parents=True, exist_ok=True)
    rows, extras, seen = defaultdict(list), defaultdict(list), set()
    past = []
    for key, town in TOWNS.items():                 # neighbouring towns overlap: the first one of the list keeps a building
        f = ROWS / f'{key}.json'
        if not f.exists():
            continue
        js, area = json.loads(f.read_text()), region(town)
        shared = [a for a in past if a.intersects(area)]
        past.append(area)
        for source, target in ((js['tiles'], rows), (js['extras'], extras)):
            for k, items in source.items():
                fresh = [r for r in items if 'id' not in r or r['id'] not in seen
                         and not (guessed(r) and any(a.contains(Point(*r['a'])) for a in shared))]
                target[k] += fresh
        seen.update(r['id'] for s in (js['tiles'], js['extras']) for v in s.values() for r in v if 'id' in r)
    keep = set()
    for k in sorted(set(rows) | set(extras)):
        i, j = map(int, k.split('_'))
        core = in_core(i, j)
        if not core:
            kept = [r for r in rows[k] if not shed(r)]
            rows[k] = kept if len(kept) > .7*len(rows[k]) else rows[k]      # a camp of huts is a place of its own
        body = dict(tile=[i, j], size=city.T1, origin=[i*city.T1, j*city.T1], core=core, buildings=rows[k], extras=extras[k])
        write(WORK / f'L1_{k}.json', json.dumps(body, ensure_ascii=False, separators=(',', ':')))
        keep.add(f'L1_{k}.json')
    for f in WORK.glob('L1_*.json'):
        if f.name not in keep:
            f.unlink()
    (STAGE / 'obst').mkdir(parents=True, exist_ok=True)
    blocks = defaultdict(set)                       # 6 × 6 km at a time: every worker reads its block and one tile around it
    for name in keep:
        i, j = map(int, name[3:-5].split('_'))
        for a in (-1, 0, 1):
            for b in (-1, 0, 1):
                blocks[(i+a)//6, (j+b)//6].add((i+a, j+b))
    cells = {(int(n[3:-5].split('_')[0])//2, int(n[3:-5].split('_')[1])//2) for n in keep}
    with mp.get_context('spawn').Pool(JOBS) as pool:
        made = [n for names in pool.imap_unordered(obstacles, sorted(blocks.values(), key=len, reverse=True), chunksize=1) for n in names]
        far_kept = {n for names in pool.imap_unordered(far_records, sorted(cells), chunksize=8) for n in names}
    for f in (STAGE / 'obst').glob('*.bin.gz'):
        if f.name[:-7] not in set(made):
            f.unlink()
    for f in WORK.glob('L[23]_*.json'):
        if f.name not in far_kept:
            f.unlink()
    print(len(keep), 'tiles,', sum(map(len, rows.values())), 'shells,', sum(map(len, extras.values())), 'extras,', len(made),
          'obstacle tiles,', len(far_kept), 'far tiles', flush=True)


def load(i, j):
    f = WORK / f'L1_{i}_{j}.json'
    return json.loads(f.read_text()) if f.exists() else dict(buildings=[], extras=[])


def obstacles(block):
    """4 m rasters of a block of tiles. A raster is written again only when a solid in or beside it changed."""
    city.OBST = str(STAGE / 'obst')
    solids = defaultdict(list)
    for i, j in {(i+a, j+b) for i, j in block for a in (-1, 0, 1) for b in (-1, 0, 1)}:
        js = load(i, j)
        for s in [c for r in js['buildings'] for c in column(r)] + [c for r in js['extras'] for c in kit.solids(r)]:
            x0, z0, x1, z1 = s[3].bounds
            for a in range(int(x0//city.T1), int(x1//city.T1)+1):
                for b in range(int(z0//city.T1), int(z1//city.T1)+1):
                    if (a, b) in block:
                        solids[a, b].append(s)
    for (i, j), items in solids.items():
        items.sort(key=lambda s: (s[0], s[1], s[2]))
        tag = md5(b''.join(repr((round(t, 2), round(x, 2), round(z, 2))).encode() + g.wkb for t, x, z, g in items)).hexdigest()
        mark, out = STAGE / f'obst/{i}_{j}.tag', STAGE / f'obst/{i}_{j}.bin.gz'
        if not (out.exists() and mark.exists() and mark.read_text() == tag):
            city.write_obstacles(i, j, items)
            mark.write_text(tag)
    return [f'{i}_{j}' for i, j in solids]


def far_records(cell):
    """The two far levels of a 2 km cell, by the rules of city_ist.write_far."""
    i, j = cell
    size = 2*city.T1
    towers, rest, domes, marks = [], [], [], []
    for a in (0, 1):
        for b in (0, 1):
            js = load(2*i+a, 2*j+b)
            marks += [r for r in js['extras'] if kit.far(r)]
            for r in js['buildings']:
                p = Polygon(r['p'])
                p = p if p.is_valid else p.buffer(0)
                if p.is_empty or not isinstance(p, Polygon):
                    continue
                rise = r['roof'].get('rise', 0) if r['roof']['t'] != 'flat' else 0
                h, mq = r['h'] + .5*rise, r.get('mq')
                if mq and mq['d'][2] >= 5:
                    domes.append(dict(d=mq['d'], m=[m for m in mq['m'] if m[3] >= 35]))
                if h >= city.TOWER and not mq:
                    q = city.clean_poly(p, 3.)
                    towers.append((h, dict(p=city.ring_list(q.exterior), h=round(h, 1), s=r['s'], rs=r['rs'], c=r['c'], rc=r['rc'],
                                           base=round(r.get('base', 0.), 1))))
                elif (h >= 4 and not mq) or (mq and p.area >= 300):
                    rest.append(dict(p0=p, Htop=h, area=p.area, style=r['s'], roofstyle=r['rs'], tint=r['c'], rtint=r['rc']))
    names = [f'L2_{i}_{j}.json']
    head = dict(tile=[i, j], size=size, origin=[i*size, j*size])
    blocks = [t for _, t in towers] + city.merge_blocks(rest, city.L2_BINS, city.L2_BUF, city.L2_SIMP, city.L2_MIN)
    write(WORK / names[0], json.dumps(dict(head, blocks=blocks, mosques=domes, extras=marks), separators=(',', ':')))
    high = [t for h, t in towers if h >= city.L3_TOWER]
    seen = [r for r in marks if max((s[0] for s in kit.solids(r)), default=0) >= city.L3_TOWER]
    if high or seen:
        names.append(f'L3_{i}_{j}.json')
        write(WORK / names[1], json.dumps(dict(head, blocks=high, mosques=[d for d in domes if d['d'][2] >= 9.], extras=seen), separators=(',', ':')))
    return names


def key_of(path):
    h = md5(path.read_bytes())
    for s in SOURCES:
        h.update(s.read_bytes())
    for f in (near, far):                           # not the whole file: a change of `install` leaves the tiles alone
        h.update(inspect.getsource(f).encode())
    return h.hexdigest()[:12]


def near(job):
    name, force = job
    src = WORK / f'L1_{name}.json'
    i, j = map(int, name.split('_'))
    tag = key_of(src)
    paths = [STAGE / f'l0/{2*i}_{2*j}.glb', STAGE / f'l1/{i}_{j}.glb']
    if not force and all(p.with_suffix('.json').exists() and json.loads(p.with_suffix('.json').read_text()).get('src') == tag for p in paths):
        return 0
    js = json.loads(src.read_text())
    centre = ((i+.5)*city.T1, (j+.5)*city.T1)
    n, quay = len(js['buildings']), {}
    if (i, j) == konak_pier.TILE:                   # pier and museum ship have models of their own near by
        quay = {r['id']: r for r in js['buildings'] if r['id'].partition(':')[0] in (konak_pier.TERMINAL, konak_pier.FERRY)}
        js['buildings'] = [r for r in js['buildings'] if r['id'] not in quay]
    b = mesh.Builder(centre, 0)
    for r in js['buildings']:
        b.lod = 0 if (js['core'] and not guessed(r)) or r.get('mq') else 1
        b.building(r)
    b.lod = 0
    for r in js['extras']:
        kit.draw(b, r)
    waterfront(b, quay)
    save(b, paths[0], dict(level=0, i=2*i, j=2*j, buildings=n, src=tag), True)
    b = mesh.Builder(centre, 1)
    low = [r for r in js['buildings'] if not r.get('keep')]
    for blk in mesh.l1_blocks(low):
        b.block(blk)
    for r in js['buildings']:
        if r.get('keep'):
            b.block(dict(p=r['p'], h=r['h'], base=r['base'], s=r['s'], rs=r['rs'], c=r['c'], rc=r['rc'], seed=r['seed']))
        elif r.get('mq'):
            b.mosque(r['mq'], (0., 0.), r['seed'], tuple(r['c']))
    for r in js['extras']:
        kit.draw(b, r)
    waterfront(b, quay)
    save(b, paths[1], dict(level=1, i=i, j=j, buildings=n, src=tag), False)
    return 1


def waterfront(b, quay):
    if quay:
        konak_pier.terminal(konak_pier.Site(b, mesh.LAYER, quay[konak_pier.TERMINAL]))
        konak_pier.bergama(konak_pier.Site(b, mesh.LAYER, quay[konak_pier.FERRY]))


def far(job):
    name, force = job
    i, j = map(int, name.split('_'))
    done = 0
    for level in (2, 3):
        src, out = WORK / f'L{level}_{name}.json', STAGE / f'l{level}/{name}.glb'
        if not src.exists():
            out.unlink(missing_ok=True)
            out.with_suffix('.json').unlink(missing_ok=True)
            continue
        tag = key_of(src)
        if not force and out.with_suffix('.json').exists() and json.loads(out.with_suffix('.json').read_text()).get('src') == tag:
            continue
        js = json.loads(src.read_text())
        b = mesh.Builder(((i+.5)*2*city.T1, (j+.5)*2*city.T1), level)
        for blk in js['blocks']:
            b.block(blk)
        for m in js['mosques']:
            b.far_mosque(m, level)
        for r in js.get('extras', []):
            kit.draw(b, r)
        save(b, out, dict(level=level, i=i, j=j, buildings=len(js['blocks']), src=tag), False)
        done += 1
    return done


def save(b, path, meta, anchors):
    path.parent.mkdir(parents=True, exist_ok=True)
    mesh.export_tile(b.buf, (b.cx, b.cz), str(path), meta, anchors=anchors)


def meshes(force=False, only=None):
    names = [f.stem[3:] for f in WORK.glob('L1_*.json')]
    names.sort(key=lambda n: -(WORK / f'L1_{n}.json').stat().st_size)
    cells = sorted({f.stem[3:] for f in WORK.glob('L[23]_*.json')})
    if only:
        names = [n for n in names if n in only]
        cells = [c for c in cells if any(f"{int(n.split('_')[0])//2}_{int(n.split('_')[1])//2}" == c for n in names)]
    t = time.time()
    with mp.get_context('spawn').Pool(JOBS) as pool:
        a = sum(pool.imap_unordered(near, [(n, force) for n in names], chunksize=4))
        b = sum(pool.imap_unordered(far, [(n, force) for n in cells], chunksize=4))
    print(f'{a} of {len(names)} near and {b} far tiles built in {time.time()-t:.0f} s', flush=True)


def install():
    from ground import height
    index = json.loads((CITY / 'index.json').read_text())
    mine = CITY / '_cache/towns.json'               # the tiles this tool put there last time
    # first run: everything the two older surveys made (their prepared records are in _cache)
    old = json.loads(mine.read_text()) if mine.exists() else first_time()
    wanted = {str(l): {} for l in range(4)}
    for level in range(4):
        for f in sorted((STAGE / f'l{level}').glob('*.json')):
            i, j = map(int, f.stem.split('_'))
            size = city.T1*(.5, 1, 2, 2)[level]
            if istanbul(i*size, j*size):
                continue
            if (WORK / f'L{level or 1}_{near_name(f.stem) if level == 0 else f.stem}.json').exists():
                wanted[str(level)][f.stem] = json.loads(f.read_text())
    changed = removed = size = 0
    for group in index['levels']:
        level = str(group['level'])
        gone = set(old[level])
        foreign = {f"{r['i']}_{r['j']}" for r in group['tiles']} - gone
        rows = [r for r in group['tiles'] if f"{r['i']}_{r['j']}" in foreign]
        for name, m in wanted[level].items():
            if name in foreign:                     # a tile of the İstanbul map or of the Menderes coast
                print('kept foreign tile', level, name)
                continue
            target = CITY / f'l{level}/{name}.glb'
            changed += place(STAGE / f'l{level}/{name}.glb', target)
            row = {k: m[k] for k in ('i', 'j', 'minX', 'maxX', 'minZ', 'maxZ', 'maxY', 'tris', 'bytes', 'buildings')}
            row['ground'] = round(height((m['minX']+m['maxX'])/2, (m['minZ']+m['maxZ'])/2))
            rows.append(row)
            size += m['bytes']
        for name in gone - set(wanted[level]):
            for ext in ('.glb', '.json'):
                (CITY / f'l{level}/{name}{ext}').unlink(missing_ok=True)
            removed += 1
        rows.sort(key=lambda r: (r['i'], r['j']))
        group['tiles'] = rows
        old[level] = sorted(set(wanted[level]) - foreign)
    names = {f.name[:-7] for f in (STAGE / 'obst').glob('*.bin.gz')}
    names = {n for n in names if not istanbul(*(int(v)*city.T1 for v in n.split('_')))}
    foreign = set(index['obstacles']['tiles']) - set(old['obst'])
    coast = {f"{r['i']}_{r['j']}" for r in index['levels'][1]['tiles']} - set(old['1'])
    for n in sorted(names):
        if n in foreign and n in old['1']:          # our houses, but the raster also holds what leans over from the coast's tiles
            tmp = STAGE / f'obst/{n}.both'
            tmp.write_bytes(both(STAGE / f'obst/{n}.bin.gz', CITY / f'obst/{n}.bin.gz', coast))
            changed += place(tmp, CITY / f'obst/{n}.bin.gz')
            continue
        if n in foreign:
            print('kept foreign obstacle tile', n)
            continue
        changed += place(STAGE / f'obst/{n}.bin.gz', CITY / f'obst/{n}.bin.gz')
    for n in set(old['obst']) - names:
        (CITY / f'obst/{n}.bin.gz').unlink(missing_ok=True)
    index['obstacles']['tiles'] = sorted(foreign | names)
    old['obst'] = sorted(names - foreign)
    dump(mine, old)                                 # first: a run that stops here must not take its own tiles for another tool's
    swap(CITY / 'index.json', json.dumps(index, ensure_ascii=False, separators=(',', ':')) + '\n')
    print(f'installed: {changed} files changed, {removed} tiles removed, {size/1e6:.1f} MB of building meshes')


def both(ours, theirs, coast):
    """Our obstacle raster plus the solids of `theirs` that are anchored in one of the `coast` tiles."""
    a, b = gzip.decompress(ours.read_bytes()), gzip.decompress(theirs.read_bytes())
    magic, i, j, n, cell, w, h = struct.unpack('<4siiIfHH', a[:24])
    m = struct.unpack('<I', b[12:16])[0]
    solids, more = np.frombuffer(a, '<f4', n*3, 24).reshape(-1, 3), np.frombuffer(b, '<f4', m*3, 24).reshape(-1, 3)
    ra, rb = np.frombuffer(a, '<u2', w*h, 24+n*12).copy(), np.frombuffer(b, '<u2', w*h, 24+m*12)
    add = []
    for k in range(m):
        if f'{math.floor(more[k, 0]/city.T1)}_{math.floor(more[k, 1]/city.T1)}' in coast:
            free = (rb == k+1) & (ra == 0)
            if free.any():
                add.append(more[k])
                ra[free] = n+len(add)
    out = struct.pack('<4siiIfHH', magic, i, j, n+len(add), cell, w, h) + solids.tobytes() + b''.join(x.tobytes() for x in add) + ra.tobytes()
    return gzip.compress(out, 9, mtime=0)


def near_name(stem):
    i, j = map(int, stem.split('_'))
    return f'{i//2}_{j//2}'


def first_time():
    if any(r['i'] > 360 for r in json.loads((CITY / 'index.json').read_text())['levels'][1]['tiles']):       # already installed over the country: the list must come along with the assets
        raise SystemExit(f"{CITY / '_cache/towns.json'} is missing: copy it from the tree the tiles come from")
    before = CITY / '_cache/city/tiles'
    l1 = [f.stem[3:] for f in before.glob('L1_*.json')]
    out = {'0': [], '1': l1, '2': [f.stem[3:] for f in before.glob('L2_*.json')], '3': [f.stem[3:] for f in before.glob('L3_*.json')]}
    out['0'] = [f"{2*int(n.split('_')[0])}_{2*int(n.split('_')[1])}" for n in l1]
    coast = {f"{i}_{j}" for i in range(-172, -145) for j in range(305, 345)} - set(l1)      # Menderes coast: other tool
    cells = {f"{int(n.split('_')[0])//2}_{int(n.split('_')[1])//2}" for n in coast & coast_tiles()}
    for level in ('2', '3'):
        out[level] = [n for n in out[level] if n not in cells]
    obst = set(json.loads((CITY / 'index.json').read_text())['obstacles']['tiles'])
    ist = set(json.loads((CITY.parents[1] / 'ist/city/index.json').read_text())['obstacles']['tiles'])
    near_l1 = {f'{int(n.split("_")[0])+a}_{int(n.split("_")[1])+b}' for n in l1 for a in (-1, 0, 1) for b in (-1, 0, 1)}
    around = {f'{int(n.split("_")[0])+a}_{int(n.split("_")[1])+b}' for n in coast_tiles() for a in (-1, 0, 1) for b in (-1, 0, 1)}
    out['obst'] = sorted((obst - ist) & near_l1 - around)
    return out


def coast_tiles():
    index = json.loads((CITY / 'index.json').read_text())
    have = {f.stem[3:] for f in (CITY / '_cache/city/tiles').glob('L1_*.json')}
    rows = {f"{r['i']}_{r['j']}" for r in index['levels'][1]['tiles'] if 'ground' in r}
    return rows - have


def place(src, dst):
    data = src.read_bytes()
    if dst.exists() and dst.read_bytes() == data:
        return 0
    dst.parent.mkdir(parents=True, exist_ok=True)
    tmp = dst.with_name(dst.name + '.new')
    tmp.write_bytes(data)
    tmp.replace(dst)                                # never in place: other checkouts may share the old file
    return 1


def swap(path, text):
    tmp = path.with_name(path.name + '.new')
    tmp.write_text(text, encoding='utf8')
    tmp.replace(path)


if __name__ == '__main__':
    step, *rest = sys.argv[1:]
    if step == 'survey':
        survey_all(rest)
    elif step == 'tiles':
        tiles()
    elif step == 'meshes':
        meshes('--force' in rest, {r for r in rest if '_' in r})
    elif step == 'install':
        install()
    else:
        sys.exit(__doc__)
