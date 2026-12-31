"""Append the missing end of a staged "planet53" archive, one region at a time.

python planet_rest.py STAGE OUTPUT --source YYYYMMDD_HHMMSS_pt --region W,S,E,N
STAGE is read only. Its leaves and blocks stay as they are: OUTPUT gets new
blocks, new leaves and one new directory that lists the old leaves as well.
No raw planet data is written to disk. A stopped run continues where it was.
"""
import argparse
import json
from pathlib import Path
import struct
import time

from pmtiles.tile import tileid_to_zxy
import city_packages as cp
import planet_packages as pp
from resident import record, survey_pages

BLOCK = 1 << 16   # one z6 square, contiguous in Hilbert order


def old_leaves(stage, index):
    data = record(stage, index['planet53'])
    magic, n = struct.unpack_from('<4sI', data)
    if magic != b'P53D' or len(data) != 8+24*n:
        raise ValueError('Invalid planet index')
    return [[*struct.unpack_from('<II', data, 8+i*24), data[20+i*24:32+i*24].hex(),
             struct.unpack_from('<I', data, 16+i*24)[0]] for i in range(n)]


def region_blocks(boxes, start, done=()):
    """Runs [a, b) of whole z6 squares that touch a box, from `start` on.

    Squares that touch a `done` box belong to an earlier run in the same output.
    """
    runs = []
    for k in range(start//BLOCK, pp.COUNT//BLOCK):
        _, x, y = tileid_to_zxy(pp.FIRST+k*BLOCK)
        x, y = x >> 8 << 8, y >> 8 << 8
        w, _, _, n = cp.tilebox(x, y)
        _, s, e, _ = cp.tilebox(x+255, y+255)

        def touches(boxes):
            return any(w < r and e > l and s < t and n > b for l, b, r, t in boxes)

        if not touches(boxes) or touches(done):
            continue
        a, b = max(start, k*BLOCK), (k+1)*BLOCK
        if runs and runs[-1][1] == a:
            runs[-1][1] = b
        else:
            runs.append([a, b])
    return runs


def clipped(rows, runs):
    """Pieces of one source leaf inside each run. Every piece is a leaf."""
    i = 0
    for lo, hi in runs:
        if hi <= rows[0][0] or lo >= rows[-1][1]:
            continue
        piece = [(max(a, lo), min(b, hi), off, n) for a, b, off, n in rows if a < hi and b > lo]
        if piece:
            yield piece


def groups(rows, gap=48000, limit=4_000_000):
    result = []
    for off, n in sorted({(off, n) for _, _, off, n in rows}):
        if not result or off-result[-1][1] > gap or off+n-result[-1][0] > limit:
            result.append([off, off+n])
        result[-1][1] = max(result[-1][1], off+n)
    return result


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('stage', type=Path)
    ap.add_argument('output', type=Path)
    ap.add_argument('--source', required=True)
    ap.add_argument('--directory', type=Path, help='Existing cache of the source directory')
    ap.add_argument('--region', action='append', required=True, help='W,S,E,N. Repeat for more')
    ap.add_argument('--done', action='append', default=[], help='Region that OUTPUT already has')
    ap.add_argument('--plan', action='store_true', help='Only print sizes')
    ap.add_argument('--limit', type=int, help='Stop after this many new leaves')
    ap.add_argument('--pause', type=float, default=.05)
    args = ap.parse_args()
    stage, out = args.stage.resolve(), args.output.resolve()
    if stage == out or stage in out.parents:
        raise ValueError('Choose an output folder outside the stage')
    index = json.loads((stage/'map.json').read_bytes())
    leaves = old_leaves(stage, index)
    boxes, ready = ([tuple(map(float, r.split(','))) for r in v] for v in (args.region, args.done))
    runs = region_blocks(boxes, leaves[-1][1], ready)
    for name in ('map', 'leaves', 'directory'):
        (out/name).mkdir(parents=True, exist_ok=True)
    fetch = cp.archive_read(args.source)
    header, prefix = cp.directory(fetch, args.directory or out/'directory')
    jobs = [p for rows in pp.directory_rows(header, prefix)
            if rows and rows[-1][1] > leaves[-1][1] for p in clipped(rows, runs)]
    pull = sum(b-a for p in jobs for a, b in groups(p))
    print(json.dumps({'runs': len(runs), 'leaves': len(jobs), 'addresses': sum(b-a for p in jobs for a, b, _, _ in p),
          'unique': len({r[2:] for p in jobs for r in p}), 'download': pull}), flush=True)
    if args.plan:
        return
    # A direct or survey row wins in the reader. Do not pack those again.
    served = {k for k in index if k.startswith('osm/')} | survey_pages(record(stage, index['survey52']))
    exclude = sorted({*pp.reserved(), *(pp.index_of(*map(int, k[4:].split('-'))) for k in served)})
    done, began = 0, time.time()
    for job in jobs:
        note = out/'leaves'/f'{job[0][0]:09}-{job[-1][1]:09}.json'
        if note.exists():
            continue
        parts = []
        for a, b in groups(job):
            for attempt in range(5):
                try:
                    parts.append((a, fetch(a, b-a)))
                    break
                except Exception as error:
                    if attempt == 4:
                        raise
                    print('retry', a, error, flush=True)
                    time.sleep(3*2**attempt)
            time.sleep(args.pause)
        starts = [a for a, _ in parts]

        def read(off, n):
            i = pp.bisect.bisect_right(starts, off)-1
            return parts[i][1][off-starts[i]:off-starts[i]+n]
        cp.dump(note, pp.encode(out, job, read, exclude))
        done += 1
        if done % 5 == 0:
            print(done, len(jobs), int(time.time()-began), 's', flush=True)
        if args.limit and done >= args.limit:
            return
    records = [json.loads(p.read_bytes()) for p in sorted((out/'leaves').glob('*.json'))]
    fresh = [r['entry'] for r in records if r['entry']]
    stats = pp.finish(out, [{'entry': leaf, 'stats': {}} for leaf in leaves+fresh], args.source)
    total = {k: sum(r['stats'][k] for r in records) for k in records[0]['stats']}
    cp.dump(out/'ek.json', {'old': len(leaves), 'new': len(fresh), **total})
    print('bitti', len(leaves), len(fresh), total, stats, flush=True)


if __name__ == '__main__':
    main()
