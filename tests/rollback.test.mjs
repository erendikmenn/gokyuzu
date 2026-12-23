// tools/deploy/rollback.py on a made-up bucket (no network, no AWS packages: boto3 and the deploy config are stand-ins): what comes back, what is
// removed, and that a moment whose files have expired is refused.
// Run: node tests/rollback.test.mjs   (needs python3; skipped without it)
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const py = String.raw`
import sys, types, json, datetime as dt, io, contextlib
path = sys.argv[1]; now = dt.datetime.now(dt.timezone.utc); D = lambda d: now - dt.timedelta(days=d)
def run(hist, to, apply=True):   # hist: file → the days ago on which it was written (a negative day: removed then)
    V, M = [], []
    for k, days in hist.items():
        for n, d in enumerate(days):
            last = n == len(days) - 1
            if not last and abs(days[n + 1]) > 30: continue   # (no longer current for 30 days: expired)
            (M if d < 0 else V).append({'Key': k, 'VersionId': f'{k}@{abs(d)}', 'LastModified': D(abs(d)), 'IsLatest': last})
    log = []
    class S3:
        def get_paginator(self, _): return types.SimpleNamespace(paginate=lambda Bucket: [{'Versions': V, 'DeleteMarkers': M}])
        def copy_object(self, Key, CopySource, **k): log.append('back ' + CopySource['VersionId'])
        def delete_object(self, Bucket, Key): log.append('remove ' + Key)
    boto = types.ModuleType('boto3'); boto.Session = lambda profile_name=None: types.SimpleNamespace(client=lambda n: S3() if n == 's3' else types.SimpleNamespace(create_invalidation=lambda **k: log.append('refresh')))
    conf = types.ModuleType('deploy_config'); conf.get = conf.profile = lambda k: k
    sys.modules['boto3'], sys.modules['deploy_config'] = boto, conf
    m = types.ModuleType('rb'); m.__file__ = path
    sys.argv = ['rollback.py', 'staging', '--to', D(to).strftime('%Y-%m-%dT%H:%MZ')] + (['--apply'] if apply else [])
    err = io.StringIO()
    with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(err):
        exec(compile(open(path).read(), 'rollback.py', 'exec'), m.__dict__)
        try: m.main()
        except SystemExit: return ['refused', 'no longer kept' in err.getvalue()] + log
    return log
print(json.dumps([
    run({'index.html': [9, 1], 'js/a.js': [9], 'js/b.js': [1]}, 2),
    run({'index.html': [9, 1], 'js/a.js': [9], 'js/b.js': [1]}, 2, apply=False),
    run({'index.html': [36, 1], 'js/a.js': [36], 'js/b.js': [1]}, 35),
    run({'index.html': [60, 35, 2], 'js/app.js': [60, 10], 'data/old.json': [60]}, 40),
    run({'index.html': [60, 35, 2], 'js/app.js': [60, 10]}, 40, apply=False),
    run({'index.html': [9], 'js/gone.js': [9, -1]}, 2),
]))`;
const p = ['python3', 'python'].find((c) => spawnSync(c, ['-c', 'import sys; sys.exit(0 if sys.version_info >= (3, 8) else 1)']).status === 0);
if (!p) { console.log('SKIP  rollback test: no python3 on this machine'); process.exit(0); }
const r = spawnSync(p, ['-B', '-c', py, fileURLToPath(new URL('../tools/deploy/rollback.py', import.meta.url))], { encoding: 'utf8', timeout: 60000 });
if (r.status !== 0) { console.log(`FAIL  the script does not run\n${r.stderr}`); process.exit(1); }
const [yesterday, dry, old, lost, lostDry, gone] = JSON.parse(r.stdout);
let failed = 0;
const check = (name, ok, got) => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  ${JSON.stringify(got)}`}`); };
check('yesterday\'s release goes back: the old page returns, the new file goes, the unchanged one stays', yesterday.join() === 'back index.html@9,remove js/b.js,refresh', yesterday);
check('without --apply nothing is written', dry.length === 0, dry);
check('the last good release was 36 days ago and nothing changed until yesterday: possible', old.join() === 'back index.html@36,remove js/b.js,refresh', old);
check('files whose version of that day has expired: refused, nothing is written', lost.join() === 'refused,true', lost);
check('refused in the dry run, too', lostDry.join() === 'refused,true', lostDry);
check('a file removed since then comes back', gone.join() === 'back js/gone.js@9,refresh', gone);
process.exit(failed ? 1 : 0);
