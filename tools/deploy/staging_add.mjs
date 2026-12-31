#!/usr/bin/env node
// Puts a build on staging without deleting anything: adds new files, replaces changed ones. Never production.
// (deploy.sh staging is not for this site: it deletes what the local disk does not hold, and its build has no world map.)
//   node tools/deploy/staging_add.mjs snapshot <snap>                        what staging serves now → <snap> (reads only)
//   node tools/build/private-world.mjs --base <snap>/index.html              the build (may run on another machine)
//     (needs a clean checkout, npm ci, the WASM core as in deploy.sh, and assets/ist and assets/tr on disk or linked)
//   node tools/deploy/staging_add.mjs add <snap> <build> [--extra <dir>]     dry run: aws --dryrun, nothing is changed
//   node tools/deploy/staging_add.mjs add <snap> <build> [--extra <dir>] --publish
//   node tools/deploy/staging_add.mjs rollback <snap> [--publish]            puts the replaced files back, the pages last
// --extra: changed files that are not in git, under their bucket path (assets/…, renders/…, js/dunya-2712-v1/…).
// Needs ~/.config/gokyuzu/deploy.env and the deploy profile. A snapshot serves one publish; take a new one for the next.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { need, profile } from './config.mjs';
import { bumpVersions, filesIn, guard, immutable, plan, readStamp, rule, sameContent, writeStamp } from './staging_plan.mjs';

const target = { bucket: need('S3_BUCKET_STAGING'), dist: need('CF_DIST_STAGING') };
if (target.bucket === need('S3_BUCKET_PRODUCTION') || target.dist === need('CF_DIST_PRODUCTION') || !/^https:\/\/staging\./.test(need('SITE_STAGING'))) {
  throw new Error('Deploy config: the staging target is not a staging site of its own');
}
const env = { ...process.env, AWS_PROFILE: profile('AWS_PROFILE_DEPLOY'), AWS_PAGER: '' };
const aws = (...args) => execFileSync('aws', guard(args, target), { env, encoding: 'utf8', maxBuffer: 1 << 29, stdio: ['ignore', 'pipe', 'inherit'] });
const url = (key) => `s3://${target.bucket}/${key}`;
const get = (key, file) => { fs.mkdirSync(path.dirname(file), { recursive: true }); aws('s3', 'cp', url(key), file, '--only-show-errors'); };
const list = (prefix) => Object.fromEntries((JSON.parse(aws('s3api', 'list-objects-v2', '--bucket', target.bucket, ...(prefix ? ['--prefix', prefix] : []),
  '--query', 'Contents[].[Key,ETag]', '--output', 'json') || 'null') || []).map(([k, e]) => [k, e.replaceAll('"', '')]));
const json = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'staging-add-'));
const live = () => { const f = path.join(tmp, 'live.json'); get('build.json', f); return json(f); };
const isStaging = (b) => { if (b.target !== 'staging') throw new Error(`the bucket holds a "${b.target}" build, not a staging one`); return b; };

function snapshot(snap) {
  if (fs.existsSync(snap) && fs.readdirSync(snap).length) throw new Error(`${snap} is not empty`);
  fs.mkdirSync(snap, { recursive: true });
  for (const k of ['build.json', 'index.html', 'assets/versions.json']) get(k, path.join(snap, 'before', k));
  const build = isStaging(json(path.join(snap, 'before/build.json')));
  const page = path.join(snap, 'before/index.html');
  if (readStamp(fs.readFileSync(page, 'utf8')).commit !== build.commit) throw new Error('the page and build.json on staging are of two builds');
  fs.copyFileSync(page, path.join(snap, 'index.html'));
  const keys = list('');
  fs.writeFileSync(path.join(snap, 'files.json'), JSON.stringify(keys));
  console.log(`staging: ${build.version}, ${Object.keys(keys).length} files → ${snap}`);
}

/** Uploads in phases; files of one phase with the same headers go in one AWS call. dry: aws --dryrun. */
function upload(uploads, dry) {
  for (const phase of [0, 1, 2, 3]) {
    const groups = new Map();
    for (const u of uploads.filter((x) => x.phase === phase)) {
      const id = `${u.cache}|${u.type}|${u.key === 'index.html'}`;   // (index.html after build.json)
      groups.set(id, [...(groups.get(id) || []), u]);
    }
    for (const g of [...groups.values()].sort((a, b) => (a[0].key === 'index.html') - (b[0].key === 'index.html'))) {
      const dir = fs.mkdtempSync(path.join(tmp, 'up-'));
      for (const u of g) {
        const to = path.join(dir, u.key);
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.copyFileSync(u.file, to, fs.constants.COPYFILE_FICLONE);
      }
      const out = aws('s3', 'cp', dir, url(''), '--recursive', '--cache-control', g[0].cache, '--content-type', g[0].type, dry ? '--dryrun' : '--only-show-errors');
      fs.rmSync(dir, { recursive: true });
      if (dry) {
        const lines = out.split('\n').filter(Boolean);
        if (lines.length !== g.length || lines.some((l) => !l.startsWith('(dryrun) upload: '))) throw new Error('the dry run would do something other than these uploads');
      } else {
        // everything a later phase names must be there first
        const now = Object.assign({}, ...[...new Set(g.map((u) => (u.key.includes('/') ? `${path.posix.dirname(u.key)}/` : u.key)))].map(list));
        const bad = g.filter((u) => !now[u.key] || !sameContent(u.file, now[u.key]));
        if (bad.length) throw new Error(`not on staging after the upload: ${bad.slice(0, 5).map((u) => u.key).join(', ')}`);
      }
    }
  }
  const stale = uploads.filter((u) => u.replaces && !immutable(u.key)).map((u) => `/${encodeURI(u.key)}`);
  if (stale.includes('/index.html')) stale.push('/');
  if (!dry && stale.length) aws('cloudfront', 'create-invalidation', '--distribution-id', target.dist, '--paths', ...(stale.length > 200 ? ['/*'] : stale), '--query', 'Invalidation.Id', '--output', 'text');
}

function report(uploads, dry) {
  const add = uploads.filter((u) => !u.replaces), change = uploads.filter((u) => u.replaces);
  console.log(`${dry ? 'DRY RUN, nothing uploaded: ' : ''}${add.length} new, ${change.length} replaced, 0 deleted`);
  for (const u of change) console.log(`  replaced  ${u.key}`);
  for (const u of add.filter((x) => !immutable(x.key))) console.log(`  new       ${u.key}`);
}

function add(snap, build, extra, dry) {
  if (fs.existsSync(path.join(snap, 'published.json'))) throw new Error('this snapshot was already used: take a new one');
  const remote = json(path.join(snap, 'files.json')), before = isStaging(json(path.join(snap, 'before/build.json')));
  const next = isStaging(json(path.join(build, 'build.json')));
  const files = Object.fromEntries(filesIn(build).map((k) => [k, path.join(build, k)]));
  if (!files['index.html'] || !Object.keys(files).some((k) => /^js\/[^/]+\.js$/.test(k))) throw new Error(`${build}: not a build`);
  for (const k of extra ? filesIn(extra) : []) {
    if (!/^(assets|renders|js\/dunya-2712-v1)\//.test(k) || k === 'assets/versions.json') throw new Error(`--extra: ${k} does not belong there`);
    files[k] = path.join(extra, k);
  }
  // the page and versions.json name the new version of every directory that changes
  const own = path.join(tmp, 'own'), put = (k, text) => { files[k] = path.join(own, k); fs.mkdirSync(path.dirname(files[k]), { recursive: true }); fs.writeFileSync(files[k], text); };
  const changed = plan(Object.fromEntries(Object.entries(files).filter(([k]) => /^(assets|renders)\//.test(k))), remote);
  const html = fs.readFileSync(files['index.html'], 'utf8'), stamp = readStamp(html);
  if (stamp.commit !== next.commit) throw new Error('the page and build.json of the build differ');
  const page = readStamp(fs.readFileSync(path.join(snap, 'before/index.html'), 'utf8'));
  put('index.html', writeStamp(html, { ...stamp, versionMap: bumpVersions(page.versionMap, changed) }));
  if (changed.length) put('assets/versions.json', JSON.stringify(bumpVersions(json(path.join(snap, 'before/assets/versions.json')), changed)));
  // the record of this build's chunks (tools/build/prune_js.mjs keeps what recent records list)
  const chunks = filesIn(path.join(build, 'js')).filter((k) => !k.includes('/')), at = new Date();
  put(`js/_deploys/${at.toISOString().replace(/[-:.]/g, '')}.json`, JSON.stringify({ at: at.toISOString(), chunks }));

  const uploads = plan(files, remote);
  for (const u of uploads) if (u.replaces && !fs.existsSync(path.join(snap, 'before', u.key))) get(u.key, path.join(snap, 'before', u.key));
  if (live().commit !== before.commit) throw new Error('staging changed since the snapshot: take a new one');
  console.log(`${before.version} → ${next.version}`);
  report(uploads, dry);
  if (!dry) fs.writeFileSync(path.join(snap, 'published.json'), JSON.stringify({ commit: next.commit, replaced: uploads.filter((u) => u.replaces).map((u) => u.key) }));
  upload(uploads, dry);
}

function rollback(snap, dry) {
  const done = json(path.join(snap, 'published.json')), before = json(path.join(snap, 'before/build.json')), now = live().commit;
  if (now !== done.commit && now !== before.commit) throw new Error('staging has a later build than this snapshot: not rolled back');
  const uploads = done.replaced.map((key) => ({ key, file: path.join(snap, 'before', key), replaces: true, ...rule(key) }));
  console.log(`${now} → ${before.version} (files added since stay; no page names them)`);
  report(uploads, dry);
  upload(uploads, dry);
}

const args = process.argv.slice(2), dry = !args.includes('--publish');
const x = args.indexOf('--extra'), extra = x > 0 ? args.splice(x, 2)[1] : null;
const [cmd, snap, build] = args.filter((a) => a !== '--publish');
try {
  if (cmd === 'snapshot' && snap) snapshot(snap);
  else if (cmd === 'add' && snap && build) add(snap, build, extra, dry);
  else if (cmd === 'rollback' && snap) rollback(snap, dry);
  else { console.error('usage: staging_add.mjs snapshot <snap> | add <snap> <build> [--extra <dir>] [--publish] | rollback <snap> [--publish]'); process.exitCode = 2; }
} catch (e) { console.error(`staging_add: ${e.message}`); process.exitCode = 1; } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
