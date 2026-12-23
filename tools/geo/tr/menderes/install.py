"""Assemble or install a checked Menderes overlay on a regional asset directory."""
import argparse
from collections import Counter
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import struct
import tempfile
import zlib

from sector import DELTA, WORK
from common import OUT, SIZE, X0, Z0
from pyramid import terrain, group_path, pack_group, unpack_group

PINS = 'terrain/packs/pins/'
TREES = 'city/trees/'
PIN_BYTES = 67*67*2 + 562
VERSION = 1


def read(path):
    return json.loads(path.read_text(encoding='utf8'))


def encode(data):
    return (json.dumps(data, ensure_ascii=False, separators=(',', ':'))+'\n').encode()


def digest(data):
    return sha256(data).hexdigest()


def checksum(path):
    return digest(path.read_bytes()) if path.is_file() else None


def payloads(meta):
    """Whitelist finished files by their indices, ignoring abandoned build trials."""
    def cells(tiles):
        for t in tiles:
            yield '%d_%d' % (t['i'], t['j'])

    for level, tiles in meta['city']['levels'].items():
        for name in cells(tiles):
            yield 'city/l%d/%s.glb' % (int(level), name)
    for name in meta['city']['obstacles']:
        if not re.fullmatch(r'-?\d+_-?\d+', name):
            raise ValueError('Invalid obstacle name')
        yield f'city/obst/{name}.bin.gz'
    for name in cells(meta['foliage']['tiles']):
        yield f'{TREES}{name}.bin'
        for density in (30, 50):
            yield f'city/packs/trees_d{density}/{name}.bin'
    for g in meta['pins']:
        if not re.fullmatch(r'menderes_(\d+_\d+|edge)', g['key']) or g['file'] != g['key']+'.bin':
            raise ValueError('Invalid pin filename')
        yield PINS+g['file']
    for level, i, j in meta['relief']['photos']:
        yield 'terrain/img/%d/%d_%d.webp' % (level, i, j)
    for row in meta['relief']['groups']:
        yield 'terrain/'+group_path(tuple(map(int, row)))
    yield 'terrain/water_depth.png'
    for path in ('terrain/night_lights', 'terrain/packs/night/night_lights'):
        yield path+'.json'
        yield path+'.png'
    for size in (1024, 2048):
        yield f'terrain/packs/water_depth_{size}.png'


def decode_pins(data):
    raw = zlib.decompress(data)
    n = struct.unpack_from('<I', raw)[0]
    header = json.loads(raw[4:n+4])
    tail = raw[4+n:]
    if header['q'] != .1 or len(tail) != PIN_BYTES*len(header['tiles']):
        raise ValueError('Incompatible regional pin format')
    return raw[:4+n], {tuple(k): tail[i*PIN_BYTES:(i+1)*PIN_BYTES] for i, k in enumerate(header['tiles'])}


def inherited_pins(root):
    """Keep the destination's shared ancestors even when a distant airport changed them."""
    tiles = {}
    for group in read(root/PINS/'index.json')['groups']:
        if group['key'] == 'base' or group['key'].startswith('menderes_'):
            continue
        _, rows = decode_pins((root/PINS/group['file']).read_bytes())
        for k, data in rows.items():
            if k in tiles and tiles[k] != data:
                raise ValueError(f'The destination already has two conflicting samples for {k}')
            tiles[k] = data
    return tiles


def preserve_ancestors(data, previous):
    header, rows = decode_pins(data)
    different = [k for k, v in rows.items() if k in previous and v != previous[k]]
    if not different:
        return data
    for k in different:
        if k[0] >= 9:
            raise ValueError(f'Unexpected airport tile overlap at {k}')
        rows[k] = previous[k]
    return zlib.compress(header+b''.join(rows.values()), 9)


def assemble(bundle, source):
    if bundle.exists():
        raise FileExistsError(f'Specify a fresh output directory, {bundle} already exists')
    bundle.mkdir(parents=True)
    meta = {k: read(WORK/f'{k}.json') for k in ('city', 'foliage', 'relief', 'depth', 'pins')}
    meta.update(version=VERSION, previous={}, siblings={})
    pins = inherited_pins(source)
    pin_files = {PINS+g['file']: g for g in meta['pins']}
    hashes = {}
    for relative in sorted(payloads(meta)):
        data = (DELTA/relative).read_bytes()
        if relative in pin_files:
            data = preserve_ancestors(data, pins)
            pin_files[relative]['bytes'] = len(data)
        name = 'assets/tr/'+relative
        target = bundle/name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        hashes[name] = digest(data)
        before = checksum(OUT/relative)
        if before and before != hashes[name]:
            meta['previous'][relative] = before
            if relative.startswith('terrain/hz/'):
                meta['siblings'][relative] = {f'{x},{z}': digest(b) for (x, z), b in
                                              unpack_group((OUT/relative).read_bytes()).items()}
    info = bundle/'changes.json'
    info.write_bytes(encode(meta))
    hashes[info.name] = checksum(info)
    manifest = bundle/'SHA256SUMS'
    manifest.write_text(''.join(f'{h}  {name}\n' for name, h in sorted(hashes.items())))
    print(len(hashes), 'files. SHA256SUMS', checksum(manifest))


def verified(bundle):
    expected = {name: h for h, name in (line.split('  ', 1) for line in
                                       (bundle/'SHA256SUMS').read_text().splitlines())}
    if checksum(bundle/'changes.json') != expected.pop('changes.json'):
        raise ValueError('Invalid changes.json checksum')
    meta = read(bundle/'changes.json')
    if meta['version'] != VERSION:
        raise ValueError('Incompatible Menderes bundle')
    result = {}
    for relative in payloads(meta):
        name = 'assets/tr/'+relative
        data = (bundle/name).read_bytes()
        if digest(data) != expected.pop(name):
            raise ValueError(f'Checksum mismatch {name}')
        result[relative] = data
    if expected:
        raise ValueError('Files outside the Menderes index')
    return meta, result


def update_rows(rows, extra):
    entries = {(r['i'], r['j']): r for r in rows}
    entries.update({(r['i'], r['j']): r for r in extra})
    return list(entries.values())


def tree_counts(path):
    data = path.read_bytes() if isinstance(path, Path) else path
    if data[:4] != b'TRE1' or len(data) != 16+12*struct.unpack_from('<I', data, 12)[0]:
        raise ValueError('Incompatible tree format')
    return Counter(data[24::12])


def merge_city(root, meta, files):
    city = read(root/'city/index.json')
    for key, tiles in meta['city']['levels'].items():
        level = city['levels'][int(key)]
        level['tiles'] = update_rows(level['tiles'], tiles)
    city['obstacles']['tiles'] = sorted(set(city['obstacles']['tiles']) | set(meta['city']['obstacles']))
    files['city/index.json'] = encode(city)

    delta = Counter()
    for tile in meta['foliage']['tiles']:
        name = TREES+'%d_%d.bin' % (tile['i'], tile['j'])
        if (root/name).is_file():
            delta.subtract(tree_counts(root/name))
        delta.update(tree_counts(files[name]))
    for path in (TREES+'trees.json', TREES+'region.json'):
        trees = read(root/path)
        trees['tiles'] = update_rows(trees['tiles'], meta['foliage']['tiles'])
        for index, amount in delta.items():
            label = trees['species'][index]
            trees['counts'][label] = trees['counts'].get(label, 0)+amount
        total = sum(r['n'] for r in trees['tiles'])
        if total != sum(trees['counts'].values()):
            raise ValueError(f'Inconsistent tree totals in {path}')
        files[path] = encode(trees)
    return len(trees['tiles']), total


def combine_height(existing, added, members, previous):
    """Protect unrelated neighbouring cells sharing a single compressed height file."""
    result = unpack_group(existing)
    incoming = unpack_group(added)
    for x, z in members:
        current = result.get((x, z))
        next_tile = incoming[x, z]
        if current and current != next_tile and digest(current) != previous.get(f'{x},{z}'):
            raise ValueError(f'Height tile also edited in destination, child {x},{z}')
        result[x, z] = next_tile
    return pack_group([(x, z, data) for (x, z), data in result.items()])


def check_changes(root, meta, files):
    rows = {tuple(r[:3]) for r in meta['relief']['nodes']}
    for name, data in files.items():
        dest = root/name
        if not dest.resolve().is_relative_to(root.resolve()) or dest.is_symlink():
            raise ValueError(f'Expected a real destination inside {root}, got {dest}')
        current = checksum(dest)
        if current is None or current in (digest(data), meta['previous'].get(name)):
            continue
        # A corridor bake can have added the coarser parent pictures. The
        # local ones include the coastal mask, towns and shoreline footpaths.
        if name.startswith(('terrain/img/7/', 'terrain/img/8/')):
            continue
        if name.startswith('terrain/hz/'):
            level, i, j = map(int, re.findall(r'\d+', name))
            children = [(a, b) for a in (0, 1) for b in (0, 1) if (level, i*2+a, j*2+b) in rows]
            files[name] = combine_height(dest.read_bytes(), data, children, meta['siblings'].get(name, {}))
            continue
        if name.startswith(PINS+'menderes_'):
            continue  # its ancestors are reconciled below
        raise ValueError(f'Also changed in destination, inspect {name} before merging')


def merge_terrain(root, meta, files):
    index = read(root/'terrain/index.json')
    if (index['rootSize'], index['rootMinX'], index['rootMinZ'], index['grid']) != (SIZE, X0, Z0, 64):
        raise ValueError('Expected the regional Türkiye grid')
    lookup = {tuple(row[:3]): row for row in index['nodes']}
    for record in meta['relief']['nodes']:
        row = record.copy()
        key = tuple(row[:3])
        if key in lookup:
            current = lookup[key]
            if current[3] and not row[3]:
                row[3], row[4] = 1, max(current[4], row[4])
            row[8] |= current[8]
        lookup[key] = row
    for level, i, j, *_ in meta['relief']['nodes']:
        if not lookup[level-1, i//2, j//2][3]:
            raise ValueError(f'Missing parent of {(level, i, j)}')
        if lookup[level, i, j][3]:
            for dx in (0, 1):
                for dz in (0, 1):
                    if (level+1, 2*i+dx, 2*j+dz) not in lookup:
                        raise ValueError(f'Incomplete child grid at {(level, i, j)}')
    index['nodes'] = sorted(lookup.values())
    index['imgLevels']['budget'] = 10
    index['depthInset'] = meta['depth']
    files['terrain/index.json'] = encode(index)
    with tempfile.TemporaryDirectory() as temp:
        terrain.write_index_bin(index, temp)
        files['terrain/index.bin'] = (Path(temp)/'index.bin').read_bytes()

    pins = read(root/PINS/'index.json')
    entries = {g['key']: g for g in pins['groups']}
    shared = inherited_pins(root)
    for g in meta['pins']:
        name = PINS+g['file']
        files[name] = preserve_ancestors(files[name], shared)
        entries[g['key']] = dict(g, bytes=len(files[name]))
    pins['groups'] = list(entries.values())
    files[PINS+'index.json'] = encode(pins)


def merge_packs(root, files, stats):
    packs = read(root/'packs.json')
    for preset in packs['city']['treesLow']:
        preset['tiles'], preset['trees'] = stats
        path = preset['dir']+'/source.json'
        source = read(root/path)
        source['key'] = digest(files[TREES+'trees.json'])[:16]
        files[path] = encode(source)
    for group in packs['sourceParts'].values():
        for name in group:
            if name.startswith('assets/tr/'):
                relative = name.removeprefix('assets/tr/')
                if relative in files:
                    group[name] = packs['sources'][name] = digest(files[relative])[:16]
    files['packs.json'] = encode(packs)


def install(bundle, root, mode='apply'):
    meta, files = verified(bundle)
    check_changes(root, meta, files)
    merge_terrain(root, meta, files)
    merge_packs(root, files, merge_city(root, meta, files))
    changes = [p for p, data in files.items() if digest(data) != checksum(root/p)]
    print(len(changes), 'changed files of', len(files), 'for', root)
    if mode == 'check' and changes:
        raise ValueError('Destination differs at '+', '.join(changes[:4]))
    if mode != 'apply' or not changes:
        return
    # Validate first, then replace complete files. Parent assets can be
    # hardlinked to another checkout, so never truncate an existing file.
    with tempfile.TemporaryDirectory(prefix='.menderes-', dir=root.parent) as name:
        tmp = Path(name)
        for p in changes:
            if not (root/p).resolve().is_relative_to(root.resolve()):
                raise ValueError(f'Unexpected destination for {p}')
            (tmp/p).parent.mkdir(exist_ok=True, parents=True)
            (tmp/p).write_bytes(files[p])
        for p in changes:
            (root/p).parent.mkdir(exist_ok=True, parents=True)
            os.replace(tmp/p, root/p)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--bundle', type=Path, required=True)
    parser.add_argument('--target', type=Path, required=True, help='path to the regional assets/tr directory')
    group = parser.add_mutually_exclusive_group()
    group.add_argument('--assemble', action='store_true', help='write a fresh bundle, read the target only')
    group.add_argument('--dry-run', action='store_true')
    group.add_argument('--check', action='store_true', help='verify an installed bundle')
    args = parser.parse_args()
    if args.assemble:
        assemble(args.bundle, args.target)
    else:
        install(args.bundle, args.target, 'check' if args.check else 'dry-run' if args.dry_run else 'apply')
