// What tools/deploy/staging_add.mjs uploads, how and in which order. No AWS call here (tests/staging-add.test.mjs).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const WORLD = 'js/dunya-2712-v1/';   // the world map's files, uploaded apart from the code
const PART = 8 * 1024 * 1024;               // the AWS CLI's part size (ETag of a large upload)
const YEAR = 'public, max-age=31536000, immutable', MINUTES = 'public, max-age=300', PAGE = 'no-cache';
const DAY = 'public, max-age=86400, stale-while-revalidate=2592000', INDEX = 'public, max-age=300, stale-while-revalidate=2592000';   // (deploy.sh ASSET_CC, JSON_CC)
const TYPES = { js: 'text/javascript; charset=utf-8', wasm: 'application/wasm', json: 'application/json', html: 'text/html; charset=utf-8',
  css: 'text/css', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', ico: 'image/x-icon',
  txt: 'text/plain; charset=utf-8', woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf', glb: 'model/gltf-binary',
  m4a: 'audio/mp4', mp3: 'audio/mpeg', wav: 'audio/wav', bin: 'application/octet-stream',
  ktx2: 'image/ktx2', gz: 'application/octet-stream' };   // (.bin.gz: the game unpacks it itself, no Content-Encoding)
// build inputs beside the game's files (build_dist.mjs SKIP_DIRS, SKIP_UNDER)
const INPUT = /^(assets|renders)\/(.+\/)?(_[^/]*|bake|build|render|cache|raw|src_img|before|fidelity|ref|candidates)\/|^assets\/(online|audio\/radio_(ist|sf)|aircraft\/(.+\/)?(tex|src)|\w+\/terrain\/h)\//;

/** Files of the repository the game or the browser loads by URL (the rest of the code is in the bundle). */
export const siteFile = (rel) => /^(favicon[\w-]*\.(ico|svg|png)|apple-touch-icon[\w-]*\.png|manifest(\.\w+)?\.json|robots\.txt|kaynaklar\.html|sources\.html)$/.test(rel)
  || /^data\/(sf|ist|tr)\/[^/]+\.json$/.test(rel)
  || (/^src\/.+\.(css|json|svg|png|jpe?g|webp|woff2?|ttf|otf|mp3|m4a|glb)$/.test(rel) && !/\/tools\//.test(rel));

/** Named after its content: never replaced, only added. */
export const immutable = (key) => /^js\/[^/]+\.(js|wasm)$/.test(key) || (key.startsWith(`${WORLD}map/`) && key.endsWith('.bin'));

/** Upload rule of a key; throws for a key this tool must not write. phase: 0 new names, 1 files, 2 indexes, 3 the pages. */
export function rule(key) {
  if (key.split('/').some((p) => !p || p.startsWith('.')) || /\.map$/.test(key)) throw new Error(`not published: ${key}`);
  if (INPUT.test(key)) throw new Error(`a build input, not published: ${key}`);
  const type = TYPES[key.split('.').pop().toLowerCase()];
  if (!type) throw new Error(`unknown file type: ${key}`);
  const r = (phase, cache) => ({ phase, cache, type });
  if (immutable(key)) return r(0, YEAR);
  if (/^js\/_deploys\/[\w-]+\.json$/.test(key)) return r(2, 'no-store');
  if (key === 'build.json' || key === 'index.html') return r(3, PAGE);
  if (key === `${WORLD}map.json`) return r(2, PAGE);
  if (key === 'assets/versions.json') return r(2, MINUTES);
  if (key.startsWith(WORLD)) return r(1, MINUTES);
  if (/^(assets|renders)\//.test(key)) return r(1, key.endsWith('.json') ? INDEX : DAY);
  if (/^src\/audio\/(loops|voices)\/.+\.(m4a|mp3)$/.test(key)) return r(1, DAY);      // (asked for with the hash of their content)
  if (siteFile(key)) return key.endsWith('.html') ? r(2, PAGE) : r(1, MINUTES);
  throw new Error(`outside the published site: ${key}`);
}

/** The ETag S3 gives this content, whole or in parts like the remote one. */
export function sameContent(file, remote) {
  const buf = fs.readFileSync(file), md5 = (b) => crypto.createHash('md5').update(b);
  if (!remote.includes('-')) return md5(buf).digest('hex') === remote;
  const parts = [];
  for (let i = 0; i < buf.length; i += PART) parts.push(md5(buf.subarray(i, i + PART)).digest());
  return `${md5(Buffer.concat(parts)).digest('hex')}-${parts.length}` === remote;
}

/** Files below dir as bucket keys, source maps left out. */
export function filesIn(dir) {
  return fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => !e.isDirectory())
    .map((e) => path.relative(dir, path.join(e.parentPath || e.path, e.name)).split(path.sep).join('/'))
    .filter((k) => !k.endsWith('.map') && !k.endsWith('.DS_Store')).sort();
}

/** files: { key: local path }, remote: { key: ETag } → uploads { key, file, replaces, phase, cache, type } in upload order. */
export function plan(files, remote) {
  const out = [];
  for (const [key, file] of Object.entries(files)) {
    const r = rule(key), before = remote[key];
    if (before !== undefined && sameContent(file, before)) continue;
    if (before !== undefined && immutable(key)) throw new Error(`${key}: another content under the same name is on staging`);
    out.push({ key, file, replaces: before !== undefined, ...r });
  }
  return out.sort((a, b) => a.phase - b.phase || (a.key < b.key ? -1 : 1));
}

/** New version of each assets/ and renders/ directory with an uploaded file: browsers ask for its files again (?v=). */
export function bumpVersions(map, uploads) {
  const dirs = {};
  for (const u of uploads) if (/^(assets|renders)\//.test(u.key) && u.key !== 'assets/versions.json') (dirs[path.posix.dirname(u.key)] ||= []).push(u);
  const next = { ...map };
  for (const [dir, list] of Object.entries(dirs)) {
    const h = crypto.createHash('sha256').update(map[dir] || '');
    for (const u of list) h.update(`${u.key}\0`).update(fs.readFileSync(u.file));
    next[dir] = h.digest('hex').slice(0, 10);
  }
  return next;
}

const STAMP = /(<script type="application\/json" id="gk-build">)([^<]+)(<\/script>)/;
export function readStamp(html) {
  const m = STAMP.exec(html);
  if (!m) throw new Error('the page has no build stamp');
  return JSON.parse(m[2]);
}
export const writeStamp = (html, stamp) => html.replace(STAMP, (_, a, b, c) => a + JSON.stringify(stamp).replace(/</g, '\\u003c') + c);

const OPTIONS = ['--bucket', '--prefix', '--query', '--output', '--only-show-errors', '--recursive', '--cache-control', '--content-type', '--dryrun', '--distribution-id', '--paths'];
/** Throws unless this AWS CLI call only reads, adds or replaces, and only in the staging bucket / distribution. */
export function guard(args, { bucket, dist }) {
  const no = (why) => { throw new Error(`refused AWS call (${why}): ${args.slice(0, 2).join(' ')}`); };
  if (!bucket || !dist) no('no staging target');
  const cmd = args.slice(0, 2).join(' ');
  const after = (f) => args[args.indexOf(f) + 1];
  const options = args.filter((a) => a.startsWith('--'));   // (the CLI takes the last of a repeated option, and --name=value)
  if (options.some((a) => !OPTIONS.includes(a)) || new Set(options).size !== options.length) no('option');
  for (const a of args) if (a.startsWith('s3://') && !a.startsWith(`s3://${bucket}/`)) no('another bucket');
  if (cmd === 's3 cp') { if (!args.slice(2, 4).some((a) => a.startsWith(`s3://${bucket}/`))) no('no staging path'); }
  else if (cmd === 's3api list-objects-v2') { if (!args.includes('--bucket') || after('--bucket') !== bucket) no('another bucket'); }
  else if (cmd === 'cloudfront create-invalidation') { if (!args.includes('--distribution-id') || after('--distribution-id') !== dist) no('another distribution'); }
  else no('not on the list');
  return args;
}
