// tools/deploy/staging_add.mjs against a stand-in for the AWS CLI with a bucket in a directory: adds and replaces, never
// deletes, only staging; a dry run changes nothing; a rollback brings the replaced files back.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { guard, plan, rule, sameContent, siteFile } from '../tools/deploy/staging_plan.mjs';
import { VOICES } from '../src/audio/voices/index.js';
import { LOOPS } from '../src/audio/loops/index.js';

const t = { bucket: 'st', dist: 'EST' };
for (const ok of [['s3', 'cp', 'a', 's3://st/a'], ['s3api', 'list-objects-v2', '--bucket', 'st'], ['cloudfront', 'create-invalidation', '--distribution-id', 'EST']]) assert.equal(guard(ok, t), ok);
for (const bad of [['s3', 'sync', 'a', 's3://st/', '--delete'], ['s3', 'sync', 'a', 's3://st/'], ['s3', 'rm', 's3://st/a'], ['s3', 'mv', 's3://st/a', 's3://st/b'],
  ['s3api', 'delete-objects', '--bucket', 'st'], ['s3api', 'list-objects-v2', '--bucket', 'live'], ['s3api', 'list-objects-v2'], ['s3', 'cp', 'a', 's3://live/a'], ['s3', 'cp', 'a', 's3://st-live/a'],
  ['s3', 'cp', 's3://live/a', 's3://st/a'], ['s3', 'cp', 'a', 'b'], ['s3', 'cp', 'a', 's3://st/a', '--profile', 'x'], ['cloudfront', 'create-invalidation', '--distribution-id', 'ELIVE'], ['cloudfront', 'create-invalidation'],
  ['s3api', 'list-objects-v2', '--bucket', 'st', '--bucket', 'live'], ['s3api', 'list-objects-v2', '--bucket', 'st', '--bucket=live']]) assert.throws(() => guard(bad, t), /refused/, bad.join(' '));
for (const k of ['js/a.js.map', '.env', 'src/app/main.js', 'tools/x.json', 'assets/.x/a.png', 'assets/a.blend', 'assets/aircraft/x/ref/a.jpg', 'assets/aircraft/x/tex/a.png', 'assets/ist/_exp/a.png', 'assets/audio/candidates/a.wav']) assert.throws(() => rule(k), undefined, k);
assert.ok(siteFile('manifest.en.json') && siteFile('src/maps/world/regions/italy/128/nrm.webp') && !siteFile('package.json') && !siteFile('src/README.md'));
assert.ok(siteFile('src/weapons/models/stores.glb') && rule('src/weapons/models/stores.glb').type === 'model/gltf-binary', 'what the fighters carry comes along');
assert.equal(rule('assets/ist/airports/shared/tex/a.ktx2').type, 'image/ktx2'); assert.equal(rule('assets/sf/city/o/a.bin.gz').type, 'application/octet-stream');
assert.equal(rule('sources.html').cache, 'no-cache');
for (const k of Object.keys(VOICES)) assert.equal(rule(`src/audio/voices/${k}.mp3`).type, 'audio/mpeg');
for (const k of Object.keys(LOOPS)) assert.ok(rule(`src/audio/loops/${k}.m4a`).type === 'audio/mp4' && siteFile(`src/audio/loops/${k}.m4a`), k);      // (siteFile: the build takes it along)
for (const k of ['src/audio/voices/f16/v_pullup.mp3', 'src/audio/loops/f16/ab.m4a', 'src/audio/loops/f16/cabin.mp3']) assert.ok(siteFile(k) && /max-age=86400/.test(rule(k).cache), k);

const T = fs.mkdtempSync(path.join(os.tmpdir(), 'staging-add-test-')), P = (...a) => path.join(T, ...a);
const write = (dir, files) => { for (const [k, v] of Object.entries(files)) { fs.mkdirSync(path.dirname(P(dir, k)), { recursive: true }); fs.writeFileSync(P(dir, k), v); } };
const tree = (dir) => Object.fromEntries(fs.readdirSync(P(dir), { recursive: true, withFileTypes: true }).filter((e) => e.isFile())
  .map((e) => { const f = path.join(e.parentPath || e.path, e.name); return [path.relative(P(dir), f), fs.readFileSync(f, 'utf8')]; }));
const stamp = (commit, versionMap) => ({ version: `staging-${commit}`, commit, target: 'staging', ...(versionMap ? { versionMap } : {}) });
const page = (commit, map) => `<head><script type="module" src="./js/${commit}.js"></script><script type="application/json" id="gk-build">${JSON.stringify(stamp(commit, map))}</script>\n</head>`;
try {
  const old = { 'assets/sf': 'aaaaaaaaaa', 'assets/ist': 'bbbbbbbbbb' };
  write('st', { 'build.json': JSON.stringify(stamp('old')), 'index.html': page('old', old), 'js/old.js': 'old', 'js/same.js': 'same', 'js/dunya-2712-v1/map.json': '{}',
    'js/dunya-2712-v1/map/a.bin': 'a', 'assets/versions.json': JSON.stringify(old), 'assets/sf/x.glb': 'x1', 'assets/ist/y.glb': 'y', 'manifest.json': '{"v":1}', 'robots.txt': 'r', 'ada.html': 'ada' });
  write('build', { 'build.json': JSON.stringify(stamp('new')), 'index.html': page('new', old), 'js/new.js': 'new', 'js/new.js.map': 'm', 'js/same.js': 'same', 'js/core.wasm': 'w', 'manifest.json': '{"v":2}', 'robots.txt': 'r', 'src/i.webp': 'i' });
  write('extra', { 'assets/sf/x.glb': 'x2', 'js/dunya-2712-v1/map/b.bin': 'b' });
  write('.', { 'deploy.env': 'S3_BUCKET_STAGING=st\nS3_BUCKET_PRODUCTION=live\nCF_DIST_STAGING=EST\nCF_DIST_PRODUCTION=ELIVE\nSITE_STAGING=https://staging.example.com\n', calls: '' });
  write('bin', { aws: `#!${process.execPath}
const fs = require('fs'), path = require('path'), crypto = require('crypto'), a = process.argv.slice(2), T = ${JSON.stringify(T)};
const walk = (d) => fs.readdirSync(d, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(d, path.join(e.parentPath || e.path, e.name)));
const local = (p) => p.replace('s3://', T + '/'), opt = (f) => a[a.indexOf(f) + 1];
fs.appendFileSync(T + '/calls', JSON.stringify(a) + '\\n');
if (fs.existsSync(T + '/fail') && a[1] === 'cp' && a[3].startsWith('s3://') && !a.includes('--dryrun') && a.includes(fs.readFileSync(T + '/fail', 'utf8'))) { console.error('AccessDenied: user 123456789012 on EST'); process.exit(1); }
if (a[1] === 'list-objects-v2') { const p = a.includes('--prefix') ? opt('--prefix') : ''; const B = T + '/' + opt('--bucket');
  console.log(JSON.stringify(walk(B).filter((k) => k.startsWith(p)).map((k) => [k, '"' + crypto.createHash('md5').update(fs.readFileSync(path.join(B, k))).digest('hex') + '"']))); }
else if (a[1] === 'cp') { const from = local(a[2]), to = local(a[3]);
  for (const k of a.includes('--recursive') ? walk(from) : ['']) { if (a.includes('--dryrun')) { console.log('(dryrun) upload: ' + k + ' to ' + a[3] + k); continue; }
    fs.mkdirSync(path.dirname(path.join(to, k)), { recursive: true }); fs.copyFileSync(path.join(from, k), path.join(to, k)); } }
else if (a[1] !== 'create-invalidation') process.exit(9);
` });
  fs.chmodSync(P('bin/aws'), 0o755);
  const script = fileURLToPath(new URL('../tools/deploy/staging_add.mjs', import.meta.url));
  const run = (args, cfg = 'deploy.env') => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env: { ...process.env, GOKYUZU_DEPLOY_ENV: P(cfg), PATH: `${P('bin')}${path.delimiter}${process.env.PATH}` } });
  const good = (args) => { const r = run(args); assert.equal(r.status, 0, r.stderr); return r.stdout; };
  const calls = () => fs.readFileSync(P('calls'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const start = tree('st'), add = ['add', P('snap'), P('build'), '--extra', P('extra')];

  good(['snapshot', P('snap')]);
  assert.match(good(add), /DRY RUN.*0 deleted/);
  assert.deepEqual(tree('st'), start, 'a dry run changes nothing');
  assert.ok(calls().filter((a) => a[1] === 'cp' && a[3].startsWith('s3://')).every((a) => a.includes('--dryrun')));
  assert.ok(!calls().some((a) => a[1] === 'create-invalidation'));

  fs.writeFileSync(P('calls'), '');
  assert.match(good([...add, '--publish']), /0 deleted/);
  const after = tree('st');
  for (const k of Object.keys(start)) assert.ok(k in after, `${k} is still there`);
  for (const [k, v] of Object.entries({ 'js/new.js': 'new', 'js/old.js': 'old', 'assets/sf/x.glb': 'x2', 'js/dunya-2712-v1/map/b.bin': 'b', 'manifest.json': '{"v":2}', 'src/i.webp': 'i', 'ada.html': 'ada' })) assert.equal(after[k], v, k);
  assert.ok(!('js/new.js.map' in after));
  const map = JSON.parse(/id="gk-build">([^<]+)/.exec(after['index.html'])[1]).versionMap;
  assert.notEqual(map['assets/sf'], old['assets/sf']); assert.equal(map['assets/ist'], old['assets/ist']);
  assert.deepEqual(JSON.parse(after['assets/versions.json']), map);
  const marker = Object.keys(after).find((k) => k.startsWith('js/_deploys/'));
  assert.deepEqual(JSON.parse(after[marker]).chunks, ['core.wasm', 'new.js', 'same.js']);
  // the stand-in keeps no upload order: each phase is its own call, checked by its cache header; the page is the last upload
  const ups = calls().filter((a) => a[1] === 'cp' && a[3].startsWith('s3://')).map((a) => a[a.indexOf('--content-type') + 1]);
  assert.match(ups.at(-1), /^text\/html/); assert.equal(ups.at(-2), 'application/json');
  for (const p of ['/index.html', '/', '/assets/sf/x.glb', '/manifest.json']) assert.ok(calls().at(-1).includes(p), p);
  const cc = (type) => calls().find((a) => a[1] === 'cp' && a.includes(type) && a[3].startsWith('s3://')).at(6);
  assert.equal(cc('text/html; charset=utf-8'), 'no-cache'); assert.match(cc('text/javascript; charset=utf-8'), /immutable/); assert.match(cc('model/gltf-binary'), /max-age=86400/);
  assert.equal(run([...add, '--publish']).status, 1, 'a snapshot serves one publish');

  good(['rollback', P('snap')]); assert.deepEqual(tree('st'), after);
  good(['rollback', P('snap'), '--publish']);
  const back = tree('st');
  for (const [k, v] of Object.entries(start)) assert.equal(back[k], v, k);

  // a publish that stops half way: the snapshot says so, and its rollback brings the old files back
  const refused = (args, why, cfg) => { const was = tree('st'), r = run(args, cfg); assert.ok(r.status, args.join(' ')); assert.match(r.stderr, why); assert.deepEqual(tree('st'), was); };
  const add2 = (snap, ...more) => ['add', P(snap), P('build'), '--publish', ...more];
  good(['snapshot', P('snap2')]);
  write('.', { fail: 'no-cache' });   // (the pages, after everything else)
  const half = run(add2('snap2'));
  assert.equal(half.status, 1); assert.match(half.stderr, /AccessDenied[^]*half published/); assert.ok(!/EST|\d{12}/.test(half.stderr), 'no account or distribution id is printed');
  assert.equal(tree('st')['manifest.json'], '{"v":2}'); assert.equal(tree('st')['index.html'], start['index.html']);
  fs.rmSync(P('fail'));
  refused(add2('snap2'), /did not finish/);
  good(['rollback', P('snap2'), '--publish']);
  assert.equal(tree('st')['manifest.json'], '{"v":1}');
  refused(add2('snap2'), /already used/);

  // refused: production behind this machine's config, staging moved on, wrong options, an incomplete build
  good(['snapshot', P('snap3')]);
  write('st', { 'build.json': JSON.stringify({ ...stamp('old'), target: 'production' }) });
  refused(add2('snap3'), /not a staging one/); refused(['rollback', P('snap2'), '--publish'], /not a staging one/); refused(['snapshot', P('snap4')], /not a staging one/);
  write('st', { 'build.json': JSON.stringify(stamp('other')) });
  refused(add2('snap3'), /changed since/);
  write('st', { 'build.json': start['build.json'], 'assets/ist/y.glb': 'y2' });   // (somebody's upload has begun)
  refused(add2('snap3'), /changed since/);
  write('st', { 'assets/ist/y.glb': 'y', 'index.html': page('later', old) });
  refused(['rollback', P('snap2'), '--publish'], /later build/);
  write('st', { 'index.html': start['index.html'] });
  fs.mkdirSync(P('empty'));
  for (const more of [['--extra'], ['--extra', ''], ['--extra', '--publish'], [`--extra=${P('extra')}`], ['--dry-run'], ['--extra', P('extra'), '--extra', P('extra')], ['--extra', P('empty')]]) refused(add2('snap3', ...more), /option|no files/);
  write('audio', { 'assets/audio/a.m4a': 'a' }); refused(add2('snap3', '--extra', P('audio')), /sounds/);
  write('part', { 'build.json': JSON.stringify(stamp('part')), 'index.html': page('part', old), 'js/same.js': 'same' });
  refused(['add', P('snap3'), P('part'), '--publish'], /js\/part\.js is missing/);
  refused(['add', P('build'), P('snap3'), '--publish'], /./);
  write('.', { 'bad.env': fs.readFileSync(P('deploy.env'), 'utf8').replace('=live', '=st') });
  refused(['snapshot', P('snap4')], /staging site of its own/, 'bad.env');
  assert.throws(() => plan({ 'js/same.js': P('build/js/new.js') }, { 'js/same.js': crypto.createHash('md5').update('same').digest('hex') }), /same name/);
  // an upload in two parts of 8 MiB and less
  const big = Buffer.alloc((8 << 20) + 5, 7), md5 = (b) => crypto.createHash('md5').update(b);
  fs.writeFileSync(P('big'), big);
  assert.ok(sameContent(P('big'), `${md5(Buffer.concat([md5(big.subarray(0, 8 << 20)).digest(), md5(big.subarray(8 << 20)).digest()])).digest('hex')}-2`));
  console.log('PASS staging add: adds and replaces only, dry run, order, rollback, refusals');
} finally { fs.rmSync(T, { recursive: true, force: true }); }
