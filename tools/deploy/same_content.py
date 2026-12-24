#!/usr/bin/env python3
"""same_content.py <bucket> <dist> [--fix] [prefix ...]: is every published file the one in dist, byte for byte?

`aws s3 sync` uploads a file when its size differs or its local time is newer than the object's. A model or a layout built
on another machine and copied here with its old time, and as long as the one before (a JSON whose numbers changed), is
skipped: on 24 December 2026 staging kept 49 of 640 such files, and San Francisco's airport did not load (its layout and
its arrays were of two releases). This compares the content: S3's ETag is the MD5 of the file, or for an upload in parts
the MD5 of the parts' MD5s (the CLI's parts are 8 MiB).

Without --fix it only reads and exits 1 when a file differs or is missing. With --fix those are uploaded with the cache
rules of deploy.sh (JSON_CC and ASSET_CC in the environment). Needs the aws CLI and AWS_PROFILE."""
import hashlib, json, os, subprocess as sp, sys
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor

PART = 8 * 1024 * 1024
SKIP = ('assets/versions.json', 'assets/.cache-policy', 'assets/sf/terrain/h/')   # (uploaded by deploy.sh itself, or kept only in the bucket)


def etag(path, parts=False):
    """The ETag S3 gives this file: whole when it is short or was uploaded whole, else by parts of 8 MiB."""
    with open(path, 'rb') as f:
        if not parts:
            return hashlib.file_digest(f, 'md5').hexdigest() if hasattr(hashlib, 'file_digest') else hashlib.md5(f.read()).hexdigest()
        digests = [hashlib.md5(b).digest() for b in iter(lambda: f.read(PART), b'')]
    return '%s-%d' % (hashlib.md5(b''.join(digests)).hexdigest(), len(digests))


def differs(job):
    path, remote = job
    return remote is None or etag(path, '-' in remote) != remote


def listing(bucket, prefix):
    out = sp.run(['aws', 's3api', 'list-objects-v2', '--bucket', bucket, '--prefix', prefix, '--output', 'json', '--query', 'Contents[].[Key,ETag]'],
                 capture_output=True, text=True)
    if out.returncode:
        raise SystemExit('listelenemedi: %s\n%s' % (prefix, out.stderr.strip()[-300:]))
    return {k: e.strip('"') for k, e in (json.loads(out.stdout or 'null') or [])}


def local(dist, prefix):
    for d, _, names in os.walk(os.path.join(dist, prefix), followlinks=True):
        for n in names:
            key = os.path.relpath(os.path.join(d, n), dist)
            if not key.startswith(SKIP) and n != '.DS_Store':
                yield key


def folders(dist, prefixes):
    """Every prefix two levels down, so that the bucket is listed in parallel; the files beside them come with their parent."""
    for p in prefixes:
        for a in sorted(os.listdir(os.path.join(dist, p))):
            q = '%s/%s' % (p, a)
            subs = [b for b in sorted(os.listdir(os.path.join(dist, q))) if os.path.isdir(os.path.join(dist, q, b))] if os.path.isdir(os.path.join(dist, q)) else None
            if subs is None or len(subs) > 40 or any(os.path.isfile(os.path.join(dist, q, b)) for b in os.listdir(os.path.join(dist, q))):
                yield q
            else:
                yield from ('%s/%s/' % (q, b) for b in subs)


def main(argv):
    fix = '--fix' in argv
    bucket, dist, *prefixes = [a for a in argv if a != '--fix']
    prefixes = prefixes or ['assets', 'renders']
    keys = [k for p in prefixes for k in local(dist, p)]
    remote = {}
    with ThreadPoolExecutor(12) as ex:
        for part in ex.map(lambda p: listing(bucket, p), sorted(set(folders(dist, prefixes)))):
            remote.update(part)
    with ProcessPoolExecutor(6) as ex:
        bad = [k for k, x in zip(keys, ex.map(differs, [(os.path.join(dist, k), remote.get(k)) for k in keys], chunksize=200)) if x]
    missing = sum(k not in remote for k in bad)
    print('içerik denetimi: %d dosya, %d farklı, %d eksik' % (len(keys), len(bad) - missing, missing), flush=True)
    for k in bad[:12]:
        print('  ' + k)
    if not bad:
        return 0
    if not fix:
        return 1

    def put(k):
        cc, extra = (os.environ['JSON_CC'], ['--content-type', 'application/json']) if k.endswith('.json') else (os.environ['ASSET_CC'], [])
        return sp.run(['aws', 's3', 'cp', os.path.join(dist, k), 's3://%s/%s' % (bucket, k), '--only-show-errors', '--cache-control', cc, *extra]).returncode
    with ThreadPoolExecutor(8) as ex:
        failed = sum(1 for r in ex.map(put, bad) if r)
    print('yeniden yüklendi: %d, yüklenemedi: %d' % (len(bad) - failed, failed), flush=True)
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
