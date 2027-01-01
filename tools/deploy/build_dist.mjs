#!/usr/bin/env node
// Builds dist/ = exactly the files the published game needs (no Blender sources, caches, raw data, tests, dev pages).
// Files are hard-linked (no extra disk space). The JavaScript is bundled (tools/build/bundle.mjs: minified, code-split,
// content-hashed chunks in dist/js/, pages rewritten with modulepreload); development keeps serving src/ unbundled.
// Usage: node tools/deploy/build_dist.mjs [--gallery] [--out <dir>] [--no-wasm]   (--out: build elsewhere than dist/, e.g. a
// scratch dir; --no-wasm: ship no WASM flight core, ?fdm=wasm then falls back to JS)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { bundlePage, bundleWorker, JS_DIR } from '../build/bundle.mjs';
import { nightDistError } from './night_pair_check.mjs';
import { checkPublicLiveries } from '../assets/lib/public-liveries.mjs';
import { checkContacts } from '../assets/lib/glb-contacts.mjs';
import { creditsPage, LICENCE_FILE, PAGE_FILES } from '../make_credits.mjs';
import { roomsFor } from './rooms.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const outIdx = process.argv.indexOf('--out');
const dist = outIdx > 0 ? path.resolve(process.argv[outIdx + 1]) : path.join(root, 'dist');
// --out gets emptied first: only ever an empty/new directory or an earlier build (never the repo or one of its parents)
if (outIdx > 0 && (root === dist || root.startsWith(dist + path.sep) || (fs.existsSync(dist) && fs.readdirSync(dist).length && !fs.existsSync(path.join(dist, 'build.json'))))) {
  throw new Error(`--out ${dist}: not an earlier build output`);
}
const withGallery = process.argv.includes('--gallery');
const noWasm = process.argv.includes('--no-wasm');

// directory names and file patterns that are build inputs / caches, never loaded by the game
const SKIP_DIRS = new Set(['_bake', 'bake', 'build', 'render', 'cache', 'raw', 'src_img', '__pycache__', 'before', 'fidelity', 'ref', 'candidates']);   // candidates: audio research material (dev/sesler.html), never shipped
// aircraft textures are embedded in the GLBs (tex/ holds bake inputs); other layers (airports) load tex/ at runtime.
// Terrain heights: the game reads the small cacheable files in hz/; the 0.7 GB h/<L>.bin level packs are only the
// input of tools/geo/terrain_heightfiles.py (deploy.sh leaves the copies already in the bucket alone for old pages).
// Maps (src/maps/index.js): every data/<id>/ with a region.json — San Francisco and İstanbul — ships its data/<id>/*.json
// and assets/<id>/ (build caches in _* directories and raw/ never do).
const MAPS = fs.readdirSync(path.join(root, 'data')).filter((m) => fs.existsSync(path.join(root, 'data', m, 'region.json')));
const SKIP_UNDER = [['assets', 'online'], ['assets/audio', 'radio_ist'], ['assets/audio', 'radio_sf'], ['assets/aircraft', 'tex'], ['assets/aircraft', 'src'], ...MAPS.map((m) => [`assets/${m}/terrain`, 'h'])];
// build inputs kept beside the files the game loads (tools/mapexp/pack_local_ground.py packs them into <name>_rgb.*)
const LOCAL_GROUND = ['core', 'ltfm', 'ltba', 'bati', 'levent', 'kadikoy', 'kuzey', 'anadolu', 'ltfj'];   // src/world-sf/mapexp.js LOCAL_GROUND
const SKIP_PATH = new Set(LOCAL_GROUND.flatMap((n) => ['png', 'json'].map((x) => `assets/ist/daylight/${n}.${x}`)));
const SKIP_FILE = /(\.(blend\d?|exr|tif|tiff|py|pyc|psd|kra|log)$)|(^\.)|(^compare)|(^cmp)/i;

let files = 0, bytes = 0;
const published = new Map();   // dist-relative posix path -> file whose content is published (for versions.json)
function link(src, rel) {
  const dst = path.join(dist, rel);
  if (fs.existsSync(dst)) return;   // already added (e.g. menu thumbnails + gallery)
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  try { fs.linkSync(src, dst); } catch (e) { if (e.code === 'EXDEV') fs.copyFileSync(src, dst); else throw e; }
  files++; bytes += fs.statSync(src).size;
  published.set(rel.split(path.sep).join('/'), src);
}
function addTree(relDir, filter = () => true) {
  const abs = path.join(root, relDir);
  if (!fs.existsSync(abs)) return;
  for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
    const rel = path.join(relDir, ent.name);
    if (ent.isDirectory()) {
      const skipHere = SKIP_UNDER.some(([under, name]) => ent.name === name && rel.split(path.sep).join('/').startsWith(under));
      if (!SKIP_DIRS.has(ent.name) && !ent.name.startsWith('_') && !skipHere) addTree(rel, filter);
    }
    else if (ent.isSymbolicLink() && !isFileOrLinkToFile(path.join(root, rel))) {
      // a linked directory (or a dangling link) is not followed: left out of dist/, its files would be deleted from the
      // bucket by sync --delete
      const msg = `${rel}: symbolic link to a directory or nothing, not published`;
      if (process.env.DEPLOY_TARGET) throw new Error(msg);
      console.warn(`WARNING: ${msg}`);
    }
    else if (isFileOrLinkToFile(path.join(root, rel)) && filter(rel)) {
      if (SKIP_PATH.has(rel.split(path.sep).join('/'))) continue;
      const real = fs.realpathSync(path.join(root, rel));
      if (SKIP_FILE.test(ent.name) || SKIP_FILE.test(path.basename(real))) continue;
      if (rel.startsWith(`assets${path.sep}`) && !real.startsWith(root + path.sep)) console.warn(`WARNING: ${rel} -> ${real}: a link out of the repository, published`);
      link(real, rel);
    }
  }
}
// a symbolic link to a file is published as that file (a linked liveries.json left out of dist/ would be deleted from
// the bucket by deploy.sh's sync --delete)
function isFileOrLinkToFile(abs) { try { return fs.statSync(abs).isFile(); } catch { return false; } }
function addFile(rel) { if (fs.existsSync(path.join(root, rel))) link(path.join(root, rel), rel); }

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });

// pages (index.html and ada.html are written by the JavaScript bundle step below)
for (const f of ['favicon.ico', 'favicon.svg', 'favicon-180.png', 'apple-touch-icon.png', 'apple-touch-icon-precomposed.png', 'manifest.json', 'manifest.en.json', 'robots.txt']) addFile(f);   // site icons (iOS probes the root apple-touch-icon names), web app manifest, crawler rules
// the sources of the aircraft paints and photographs (their licences ask for it; linked from the credits window): the page
// must hold what ASSETS-LICENSE.md holds today
for (const [lang, file] of Object.entries(PAGE_FILES)) if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== creditsPage(fs.readFileSync(LICENCE_FILE, 'utf8'), lang)) throw new Error(`${path.basename(file)} is older than ASSETS-LICENSE.md: run node tools/make_credits.mjs`);
addFile('kaynaklar.html');
addFile('sources.html');
// code: the modules are bundled into js/ below; src/ keeps the files the code loads by URL (fonts, map image, CSS);
// no per-agent dev/test pages
addTree('src', (rel) => !/\.m?js$/.test(rel) && !/\/(preview|view|cockpit_check)\.html$/.test(rel) && !rel.includes(`${path.sep}tools${path.sep}`));
// shared data of every map (runways, landmarks, region, …)
for (const m of MAPS) addTree(`data/${m}`, (rel) => rel.endsWith('.json'));
// three.js is bundled too; the Draco / Basis decoders stay files (loaded at runtime from src/core/assets.js LIBS)
addFile('node_modules/three/LICENSE');
if (!noWasm) addFile('rust/THIRD_PARTY_NOTICES.md');   // the WASM flight core carries the fdlibm port (its notice asks to be kept)
addTree('node_modules/three/examples/jsm/libs/draco');
addTree('node_modules/three/examples/jsm/libs/basis');
// game assets
addTree('assets');
// the Istanbul ground overlay (tools/mapexp/pack_local_ground.py): without it the city silently loses its street detail
for (const f of LOCAL_GROUND.flatMap((n) => [`${n}_rgb.png`, `${n}_rgb.json`]))
  if (process.env.DEPLOY_TARGET && !fs.existsSync(path.join(dist, 'assets/ist/daylight', f))) throw new Error(`assets/ist/daylight/${f} missing: run python3 tools/mapexp/pack_local_ground.py`);
// the refuelling tanker (tools/assets/kc135): without its files the game quietly draws a plain stand-in
for (const f of ['kc135.glb', 'kc135.phone.glb', 'kc135_lod.glb', 'kc135_operator.glb', 'kc135_operator.phone.glb'])
  if (process.env.DEPLOY_TARGET && !fs.existsSync(path.join(dist, 'assets/refuel', f))) throw new Error(`assets/refuel/${f} missing: build it (tools/assets/kc135/README.md)`);
// features taken out of the game stay out of the package, whatever is left on this disk (assets/ is not in git)
for (const gone of ['assets/online', 'assets/audio/radio_ist', 'assets/audio/radio_sf'])
  if (fs.existsSync(path.join(dist, gone))) throw new Error(`${gone}: removed feature published`);
if (/"radio_/.test(fs.readFileSync(path.join(root, 'assets/audio/manifest.json'), 'utf8'))) throw new Error('assets/audio/manifest.json still lists the removed ATC radio');
// the night light map (docs/visual/gece.md "ground") is a generated pair outside git: a release must carry both files
// of every map that has one (a missing pair silently ships a dark night ground, and the next deploy's sync --delete
// would remove a pair uploaded by hand). Checked in the built dist (what is published: addTree skips links), with the
// loader's own contract (src/world-sf/night_pair.js), the PNG fully decoded → an error for a deploy, a warning for a
// local build (never an exception there)
for (const m of ['sf', 'ist', 'tr']) {
  const msg = nightDistError(dist, m);
  if (msg) { if (process.env.DEPLOY_TARGET) throw new Error(msg); console.warn(`WARNING: ${msg}: the night ground stays dark`); }
}
// menu thumbnails (and optionally the render gallery)
for (const id of fs.readdirSync(path.join(root, 'renders/aircraft'))) {
  addFile(`renders/aircraft/${id}/thumb.jpg`);
  // one per display livery (src/ui/menu.js loadThumbnail)
  const dir = path.join(root, 'renders/aircraft', id);
  if (fs.statSync(dir).isDirectory()) for (const f of fs.readdirSync(dir)) if (/^thumb_[a-z0-9_-]+\.jpg$/i.test(f)) addFile(`renders/aircraft/${id}/${f}`);
}
// a display livery without its menu picture: the card shows the standard paint (make_all.sh renders thumb_<name>.jpg)
for (const id of fs.readdirSync(path.join(root, 'assets/aircraft'))) {
  const idx = path.join(root, 'assets/aircraft', id, 'liveries.json');
  if (!fs.existsSync(idx)) continue;
  let names = [];
  try { names = Object.keys(JSON.parse(fs.readFileSync(idx, 'utf8'))); } catch { continue; }   // (checkPublicLiveries reports a broken index)
  const missing = names.filter((n) => !fs.existsSync(path.join(root, 'renders/aircraft', id, `thumb_${n}.jpg`)));
  if (missing.length) console.warn(`[dist] WARNING ${id}: no menu thumbnail for livery ${missing.join(', ')} (renders/aircraft/${id}/thumb_<name>.jpg; the menu shows the standard picture)`);
}
if (withGallery) {
  addFile('galeri.html');
  addFile('renders/manifest.json');
  addTree('renders', (rel) => /\.(png|jpe?g|webp)$/i.test(rel));
}

// The WASM flight core (?fdm=wasm, docs/arch/rust-core.md), built by cargo into rust/target (not by this script): copied
// to js/gokyuzu_wasm-<content hash>.wasm. The core has no version handshake with the page's adapter, so a stale build
// must never ship: older than any source of the crates it is built from (gokyuzu-fdm, gokyuzu-wasm: the files cargo
// tracks by mtime) → an error for a deploy (DEPLOY_TARGET set), a warning and no core for a local build; missing
// likewise. --no-wasm ships none on purpose. Returns the file name ('' = none). Not detected: a build without
// --features host-math at the same path (deploy.sh rebuilds with it before this script runs).
const WASM_BUILD = 'rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm';
const WASM_CMD = 'cd rust && cargo build --profile wasm --target wasm32-unknown-unknown -p gokyuzu-wasm --features host-math';
const WASM_CRATES = ['rust/gokyuzu-fdm', 'rust/gokyuzu-wasm'];
function newestRustSource(dir) {
  if (!dir) return Math.max(...WASM_CRATES.map((c) => newestRustSource(path.join(root, c))));
  let t = 0;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === 'target' || ent.name.startsWith('.')) continue;
    const abs = path.join(dir, ent.name);
    if (ent.isDirectory()) t = Math.max(t, newestRustSource(abs));
    else if (/\.rs$|^Cargo\.toml$/.test(ent.name)) t = Math.max(t, fs.statSync(abs).mtimeMs);
  }
  return t;
}
function wasmCore(jsDir) {
  const src = path.join(root, WASM_BUILD);
  const problem = !fs.existsSync(src) ? 'missing' : fs.statSync(src).mtimeMs < newestRustSource() ? 'older than the Rust sources' : null;
  if (problem) {
    const msg = `${WASM_BUILD}: ${problem} (build it: ${WASM_CMD}; or --no-wasm)`;
    if (process.env.DEPLOY_TARGET) throw new Error(msg);
    console.warn(`WARNING: ${msg}: this build ships no WASM core`);
    return '';
  }
  const buf = fs.readFileSync(src);
  if (!WebAssembly.validate(buf)) throw new Error(`${WASM_BUILD}: not a valid WebAssembly module`);
  const name = `gokyuzu_wasm-${crypto.createHash('sha256').update(buf).digest('hex').slice(0, 10)}.wasm`;
  fs.writeFileSync(path.join(jsDir, name), buf);   // (a copy: never a hard link into rust/target)
  return name;
}

// JavaScript bundle (tools/build/bundle.mjs): each page's module graph → dist/js/<name>-<content hash>.js (+ external
// source maps, never uploaded: deploy.sh skips *.map), the page rewritten to load it. Hashed names are the cache busting
// for code (deploy.sh: js/ a year + immutable, the pages no-cache). Deploy builds also keep their maps in
// node_modules/.cache/gokyuzu/sourcemaps/<target>/ so errors of a live build can be mapped back after dist/ was rebuilt
// (tools/build/symbolicate.mjs).
{
  const t0 = Date.now();
  const jsDir = path.join(dist, JS_DIR);
  fs.rmSync(jsDir, { recursive: true, force: true });
  fs.mkdirSync(jsDir, { recursive: true });
  const summary = [];
  // the worker SimHost's entry and the WASM flight core: content-hashed files in js/ (immutable, pruned by deploy
  // generation like the chunks); the page bundle gets their names (bundle.mjs header)
  const worker = await bundleWorker({ root, dist });
  const fdmWasm = noWasm ? '' : wasmCore(jsDir);
  if (fdmWasm) { files++; bytes += fs.statSync(path.join(jsDir, fdmWasm)).size; }
  const define = { 'globalThis.__GK_WORKER__': JSON.stringify(worker), 'globalThis.__GK_FDM_WASM__': JSON.stringify(fdmWasm), 'globalThis.__GK_ROOMS__': JSON.stringify(roomsFor(process.env.DEPLOY_TARGET)) };
  summary.push(`${worker}, ${fdmWasm || 'no WASM core'}`);
  for (const page of ['index.html', 'ada.html']) {
    if (!fs.existsSync(path.join(root, page))) continue;
    const r = await bundlePage({ root, dist, page, define });
    summary.push(`${page} → ${r.entry} + ${r.preload.length} preloaded chunks`);
    files++;
  }
  let jsBytes = 0, jsFiles = 0;
  for (const f of fs.readdirSync(jsDir)) if (f.endsWith('.js')) { jsFiles++; jsBytes += fs.statSync(path.join(jsDir, f)).size; }
  files += jsFiles; bytes += jsBytes;
  const target = process.env.DEPLOY_TARGET;
  if (target) {
    const archive = path.join(root, 'node_modules/.cache/gokyuzu/sourcemaps', target);
    fs.mkdirSync(archive, { recursive: true });
    for (const f of fs.readdirSync(jsDir)) {
      if (!f.endsWith('.map')) continue;
      const dst = path.join(archive, f);
      fs.rmSync(dst, { force: true });
      try { fs.linkSync(path.join(jsDir, f), dst); } catch { fs.copyFileSync(path.join(jsDir, f), dst); }
    }
    const old = Date.now() - 90 * 864e5;   // S3 keeps old versions 30 days (rollback.py); errors of older builds are unlikely
    for (const f of fs.readdirSync(archive)) if (fs.statSync(path.join(archive, f)).mtimeMs < old) fs.rmSync(path.join(archive, f));
  }
  console.log(`js/: ${jsFiles} chunks, ${(jsBytes / 1e6).toFixed(2)} MB (${summary.join('; ')}) in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}

// Cache busting for sounds: write each file's content hash into dist's copy of the audio manifest
// (a new file, not the hard link, so the source stays untouched); the audio loader appends ?v=<hash>.
{
  const manPath = path.join(dist, 'assets/audio/manifest.json');
  if (fs.existsSync(manPath)) {
    const man = JSON.parse(fs.readFileSync(manPath, 'utf8'));
    for (const [rel, entry] of Object.entries(man)) {
      if (!entry || typeof entry !== 'object') continue;
      const h = {};
      for (const ext of ['m4a', 'wav']) {
        const f = path.join(root, 'assets/audio', `${rel}.${ext}`);
        if (fs.existsSync(f)) h[ext] = crypto.createHash('md5').update(fs.readFileSync(f)).digest('hex').slice(0, 10);
      }
      entry.h = h;
    }
    fs.unlinkSync(manPath);
    fs.writeFileSync(manPath, JSON.stringify(man));
    published.set('assets/audio/manifest.json', manPath);
  }
}

// Checks on the built dist/ (what deploy.sh uploads), an error for a deploy (DEPLOY_TARGET set), a warning locally:
// - published display-team liveries (tools/assets/lib/public-liveries.mjs): the index of each aircraft lists its livery
//   as the only default, with the package and its phone copy (local brand liveries may sit next to it here, unlike in
//   the public pack). An older asset build (the livery selectable but not the default, or no index) would otherwise
//   ship silently and the F-16 / NF-5A fly in their fallback paint;
// - gear contacts (tools/assets/lib/glb-contacts.mjs): the game puts the wheels at the GLB's contact_* nodes, the tail
//   point (spec.structure.tail) is measured from spec.contacts; a GLB from before a gear change would sink the nozzle
//   into the runway without a tail-strike warning. CONTACTS_STRICT aircraft fail a deploy: a320neo / b737 / f16
//   too since their specs have the GLBs' wheels (they differed by 0.2-0.6 m, and the tests flew another gear than the game).
const CONTACTS_STRICT = new Set(['nf5', 'kaan', 'f35', 'f4', 'f16', 'a320neo', 'b737']);
{
  const D = (rel) => path.join(dist, rel);
  const json = (rel) => { try { return JSON.parse(fs.readFileSync(D(rel), 'utf8')); } catch { return null; } };
  const fail = [], warn = [];
  const liv = checkPublicLiveries({ has: (rel) => fs.existsSync(D(rel)), index: (ac) => json(`assets/aircraft/${ac}/liveries.json`), phone: json('assets/phone-variants.json'), extra: true });
  if (liv.length) fail.push(`published liveries (rebuild: blender/aircraft/<id>/make_all.sh, or textures.py --livery + livery_glb.py + tools/assets/textures.mjs):\n  ${liv.join('\n  ')}`);
  // (the aircraft the game offers: one that is only flight data so far has no GLB to check)
  const { AIRCRAFT } = await import(pathToFileURL(path.join(root, 'src/aircraft/registry.js')).href);
  for (const { id } of AIRCRAFT) {
    const specFile = path.join(root, 'src/aircraft', id, 'spec.js');
    if (!fs.existsSync(specFile)) continue;
    const spec = (await import(pathToFileURL(specFile).href)).default;
    if (!spec || !spec.contacts || spec.category === 'helicopter') continue;
    const phoneMap = json('assets/phone-variants.json') || {};
    const want = [`assets/aircraft/${id}/${id}.glb`];
    if (phoneMap[want[0]]) want.push(phoneMap[want[0]]);
    const glbs = want.filter((rel) => fs.existsSync(D(rel)));
    // a strict aircraft without its GLB in dist/ would lose it from the bucket (sync --delete)
    const missing = CONTACTS_STRICT.has(id) ? want.filter((rel) => !glbs.includes(rel)).map((rel) => `${rel} missing`) : [];
    const bad = [...missing, ...checkContacts(spec, glbs.map(D)).map((m) => m.replace(dist + path.sep, ''))];
    const rebuild = fs.existsSync(path.join(root, 'tools/assets', id, 'build.mjs'))
      ? `tools/assets/${id}/README.md` : `blender/aircraft/${id}/make_all.sh`;
    if (bad.length && CONTACTS_STRICT.has(id)) fail.push(`gear contacts of ${id} (GLB vs src/aircraft/${id}/spec.js; rebuild: ${rebuild}):\n  ${bad.join('\n  ')}`);
    // the others: the game flies on the GLB's contacts (the structure points are placed from them, so the strike angles
    // hold); spec.contacts is only the fallback and the tests' gear, which then differ from the game's
    else if (bad.length) warn.push(`${id}: spec.contacts (fallback / tests) differ from the GLB contacts the game uses:\n  ${bad.join('\n  ')}`);
  }
  for (const m of warn) console.warn(`WARNING: ${m}`);
  if (fail.length) {
    if (process.env.DEPLOY_TARGET) throw new Error(fail.join('\n'));
    for (const m of fail) console.warn(`WARNING: ${m}`);
  }
}

// Cache busting for every asset (CONTRACTS-SF.md §9): dist/assets/versions.json maps each directory under assets/ and
// renders/ that holds published files to a short hash over the names + contents of those files; the game appends
// ?v=<hash> to every request in that directory (src/core/assets.js assetUrl). File hashes are cached by path + size +
// mtime in node_modules/.cache/ (gitignored), so a rebuild only reads files that changed (first build: ~2 GB, seconds).
const VERSIONS_REL = 'assets/versions.json';
const versions = {};
{
  const t0 = Date.now();
  const cacheFile = path.join(root, 'node_modules/.cache/gokyuzu/file-hashes.json');
  let cache = {};
  try { cache = JSON.parse(fs.readFileSync(cacheFile, 'utf8')); } catch { /* first build */ }
  const seen = {};
  const buf = Buffer.allocUnsafe(8 << 20);
  let hashedFiles = 0, hashedBytes = 0;
  const fileHash = (abs) => {
    const st = fs.statSync(abs);
    const key = path.relative(root, abs).split(path.sep).join('/');
    const c = cache[key];
    if (c && c[0] === st.size && c[1] === st.mtimeMs) { seen[key] = c; return c[2]; }
    const h = crypto.createHash('sha256');   // hardware-accelerated on Apple silicon (~2 GB/s)
    const fd = fs.openSync(abs, 'r');
    try { for (let n; (n = fs.readSync(fd, buf, 0, buf.length, null)) > 0;) h.update(buf.subarray(0, n)); } finally { fs.closeSync(fd); }
    seen[key] = [st.size, st.mtimeMs, h.digest('hex').slice(0, 20)];
    hashedFiles++; hashedBytes += st.size;
    return seen[key][2];
  };
  const dirs = new Map();
  for (const [rel, src] of published) {
    if (!/^(assets|renders)\//.test(rel) || rel === VERSIONS_REL) continue;
    const k = rel.lastIndexOf('/');
    const dir = rel.slice(0, k);
    if (!dirs.has(dir)) dirs.set(dir, []);
    dirs.get(dir).push([rel.slice(k + 1), fileHash(src)]);
  }
  for (const dir of [...dirs.keys()].sort()) {
    const h = crypto.createHash('sha256');
    for (const [name, fh] of dirs.get(dir).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))) h.update(`${name}\0${fh}\n`);
    versions[dir] = h.digest('hex').slice(0, 10);
  }
  const out = path.join(dist, VERSIONS_REL);
  fs.rmSync(out, { force: true });   // never write through a hard link into the source tree
  fs.writeFileSync(out, JSON.stringify(versions, null, 0));
  // keep cache entries of files that still exist (e.g. gallery renders skipped by a build without --gallery)
  for (const [key, c] of Object.entries(cache)) if (!seen[key] && !key.startsWith('dist/') && fs.existsSync(path.join(root, key))) seen[key] = c;
  fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
  fs.writeFileSync(cacheFile, JSON.stringify(seen));
  console.log(`versions.json: ${Object.keys(versions).length} directories (${hashedFiles} files / ${(hashedBytes / 1e6).toFixed(0)} MB hashed, rest cached) in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}

// Build stamp: shown in the game (STAGING ribbon on staging) and used for support/rollback.
{
  const git = (c) => { try { return execSync(`git ${c}`, { cwd: root }).toString().trim(); } catch { return ''; } };
  const stamp = {
    version: git('describe --tags --match "release-*" --always --dirty'), commit: git('rev-parse --short HEAD'), branch: git('branch --show-current'),
    builtAt: new Date().toISOString(), target: process.env.DEPLOY_TARGET || 'local',
    versions: VERSIONS_REL,   // tells the game to load the asset version map (dev servers have none: no 404 probe)
  };
  fs.writeFileSync(path.join(dist, 'build.json'), JSON.stringify(stamp));
  // The stamp and the version map also go into the pages themselves (src/core/assets.js reads
  // <script type="application/json" id="gk-build"> before asking for build.json / versions.json): the game used to fetch
  // both in a row before its first menu request, each revalidated at the origin (no-cache / 5 min), i.e. two sequential
  // CDN → S3 round trips on every start (40–220 ms each from Türkiye, more on mobile networks). A page names the chunks
  // and asset versions of exactly its own build that way; build.json / versions.json stay for tools and older pages.
  const inline = JSON.stringify({ ...stamp, versionMap: versions }).replace(/</g, '\\u003c');
  for (const page of ['index.html', 'ada.html']) {
    const file = path.join(dist, page);
    if (!fs.existsSync(file)) continue;
    const html = fs.readFileSync(file, 'utf8');
    if (!html.includes('</head>')) throw new Error(`${page}: no </head> for the build stamp`);
    fs.rmSync(file, { force: true });   // (written by the bundle step, but never write through a hard link)
    fs.writeFileSync(file, html.replace('</head>', `  <script type="application/json" id="gk-build">${inline}</script>\n</head>`));
  }
}

console.log(`dist/: ${files} files, ${(bytes / 1e9).toFixed(2)} GB`);
