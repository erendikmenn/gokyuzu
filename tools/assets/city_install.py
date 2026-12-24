"""Puts repaired city tiles into an assets folder. All or nothing: every file and index row is looked at first, and when one does not fit nothing is written.

  python3 city_install.py <folder that holds assets/> [--map tr|sf|ist] [--set <folder>] [--dry]

--set is the folder with the repaired files: varlik.tsv (path, old and new bytes, old and new sha256, reason), assets/… and
karo-<map>.json (index rows before and after). Without it: the folder this script lies in.

A file is replaced only when it is the one the repair was made from; one that is already new stays. Files are written beside and
renamed over, so hard links elsewhere stay as they are; a run that was cut off is finished by the next one. city/index.json gets the new
`bytes`, `tris` and bounds of exactly the replaced tiles, the small .json beside a tile the same keys. The index of Türkiye lists
İstanbul's tiles too (their files are in assets/ist only): --map ist corrects both.
Exit code: 0 everything is new now (--dry: would be); 1 something does not fit, nothing written; 2 wrong call.
"""
import argparse
import hashlib
import json
import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
MAPS = ('tr', 'sf', 'ist')
sha = lambda b: hashlib.sha256(b).hexdigest()


def swap(path, data):
    tmp = path.with_name(path.name + '.kur')
    tmp.write_bytes(data)
    os.replace(tmp, path)


def links(root, paths):
    """Symbolic links among the paths and the folders above them, below root: writing there would reach another tree."""
    seen = {}
    for rel in paths:
        for part in [*reversed(Path(rel).parents), Path(rel)]:
            if part != Path('.') and part not in seen:
                seen[part] = (root / part).is_symlink()
    return [p for p, link in seen.items() if link]


def plan(root, folder, name, rows):
    """-> files to write, those already new, what does not fit, {index path: (its text, its json, changed rows, small .json files)}."""
    todo, there, wrong, index = [], 0, [], {}
    for rel, _, _, old, new, _ in rows:
        path = root / rel
        now = sha(path.read_bytes()) if path.is_file() else None
        if now == new:
            there += 1
        elif now == old:
            todo.append((rel, new))
        else:
            wrong.append(f'{rel}: {"missing" if now is None else "another file (" + now[:8] + "), neither old nor new"}')
    spec = json.loads((folder / f'karo-{name}.json').read_text(encoding='utf8'))
    for of in (name, 'tr') if name == 'ist' else (name,):
        path = root / f'assets/{of}/city/index.json'
        if not path.exists():
            if of == name:
                wrong.append(f'assets/{of}/city/index.json: missing')
            continue
        raw = path.read_bytes()
        js, changed, meta = json.loads(raw), 0, {}
        at = {(g['level'], t['i'], t['j']): t for g in js['levels'] for t in g['tiles']}
        odd = 0
        for r in spec['tiles']:
            key = (r['level'], r['old']['i'], r['old']['j'])
            tile = f'city/l{key[0]}/{key[1]}_{key[2]}'
            if of != name and (key not in at or (root / f'assets/{of}/{tile}.glb').exists()):
                continue
            want = {k: v for k, v in r['new'].items() if v != r['old'].get(k)}
            row = at.get(key)
            if row is None or any(row.get(k) not in (r['old'].get(k), v) for k, v in want.items()):
                wrong.append(f'assets/{of}/city/index.json: row l{key[0]} {key[1]}_{key[2]} {"missing" if row is None else "is another one"}')
                odd += 1
                continue
            if any(row.get(k) != v for k, v in want.items()):
                row.update(want)
                changed += 1
            small = root / f'assets/{name}/{tile}.json'
            if of == name and want and small.exists():
                m = json.loads(small.read_text(encoding='utf8'))
                fresh = {**m, **{k: v for k, v in r['new'].items() if k in m and k != 'buildings'}}      # (some were stale already)
                if fresh != m:
                    meta[small] = json.dumps(fresh).encode()
        if odd and of == name and sha(raw) != spec['index_sha256']:
            wrong.append(f'assets/{of}/city/index.json is {sha(raw)[:8]}, the repair starts from {spec["index_sha256"][:8]}: put that set in first')
        index[path] = (raw.decode('utf8'), js, changed, meta)
    return todo, there, wrong, index


def main():
    p = argparse.ArgumentParser(description='Puts repaired city tiles into an assets folder.')
    p.add_argument('root')
    p.add_argument('--map', choices=MAPS)
    p.add_argument('--set', default=HERE)
    p.add_argument('--dry', action='store_true')
    a = p.parse_args()
    root, folder = Path(a.root), Path(a.set)
    if not (root / 'assets').is_dir():
        p.error(f'{root} holds no assets/')
    if not (folder / 'varlik.tsv').is_file():
        p.error(f'{folder} holds no varlik.tsv')
    rows = [line.split('\t') for line in (folder / 'varlik.tsv').read_text(encoding='utf8').splitlines()[1:]]
    names = [m for m in MAPS if a.map in (None, m) and any(r[0].startswith(f'assets/{m}/') for r in rows)]
    if not names:
        p.error(f'the set has nothing for {a.map or "any map"}')
    mine = {m: [r for r in rows if r[0].startswith(f'assets/{m}/')] for m in names}
    touched = [r[0] for m in names for r in mine[m]] + [f'assets/{of}/city/index.json' for m in names for of in ((m, 'tr') if m == 'ist' else (m,))]
    found = links(root, touched)
    if found:
        print(f'stopped, nothing written: {root / found[0]} is a link to {os.readlink(root / found[0])}. Writing would change that tree; give the folder it belongs to, or a copy of your own.')
        return 1
    todo, bad = {}, 0
    for m in names:
        todo[m], there, wrong, _ = plan(root, folder, m, mine[m])
        bad += len(wrong)
        print(m, len(mine[m]), 'files:', len(todo[m]), 'to replace,', there, 'already there,', len(wrong), 'do not fit')
        for w in wrong[:12] + wrong[-1:] * (len(wrong) > 12):
            print('  ', w)
    for m in names:
        for rel, new in todo[m]:
            if not (folder / rel).is_file() or sha((folder / rel).read_bytes()) != new:
                print(f'   the set itself is broken: {rel}')
                bad += 1
    if bad:
        print(f'stopped, nothing written: {bad} do not fit')
        return 1
    if a.dry:
        return 0
    for m in names:
        for rel, _ in todo[m]:
            swap(root / rel, (folder / rel).read_bytes())
        count = 0
        for path, (text, js, changed, meta) in plan(root, folder, m, mine[m])[3].items():       # (read again: İstanbul's round changed Türkiye's index)
            for small, data in meta.items():
                swap(small, data)
            if changed:
                tight = '": ' not in text[:4000]
                swap(path, (json.dumps(js, ensure_ascii=False, separators=(',', ':') if tight else None) + ('\n' if text.endswith('\n') else '')).encode())
            count += changed
        left, _, wrong, index = plan(root, folder, m, mine[m])
        if left or wrong or any(c or s for _, _, c, s in index.values()):
            print(f'{m}: not complete after writing: {len(left)} files, {len(wrong)} do not fit; run it again')
            return 1
        print(m, 'done:', len(todo[m]), 'files replaced, index rows', count)
    return 0


if __name__ == '__main__':
    sys.exit(main())
