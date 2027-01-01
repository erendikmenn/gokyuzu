// The menu's head start (src/app/menu-prefetch.js) asks for exactly the files the start on a slow line reads.
import fs from 'node:fs';
import { waterFile } from '../src/world-sf/terrain-depth.js';
import { startFiles, prefetchStart } from '../src/app/menu-prefetch.js';

let bad = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok || !detail ? '' : ` — ${detail}`}`); if (!ok) bad++; };
const src = (f) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
for (const map of ['sf', 'ist', 'tr']) {
  const root = new URL(`../assets/${map}/`, import.meta.url);
  if (!fs.existsSync(new URL('packs.json', root))) { console.log(`SKIP  ${map}: assets not present`); continue; }
  const files = startFiles('', JSON.parse(fs.readFileSync(new URL('packs.json', root), 'utf8')));
  const missing = files.filter((f) => !fs.existsSync(new URL(f, root))), bytes = files.reduce((s, f) => s + (missing.includes(f) ? 0 : fs.statSync(new URL(f, root)).size), 0);
  check(`${map}: ${files.length} files exist`, files.length === 9 && !missing.length, missing.join());
  check(`${map}: not more than 5 MB on disk`, bytes < 5e6, String(bytes));
}
const terrain = src('world-sf/terrain.js'), city = src('world-sf/city.js');
check('a slow line reads the small depth map', /ctx\.slowLine && wsize === 'full' \? encoderP\.then\(\(e\) => \{ if \(e\) \{ wsize = 'small'/.test(terrain) && terrain.includes('waterFile(wp,size)') &&
  waterFile({ depthWebp: { small: 's.webp' }, waterDepthSmall: 's.png' }, 'small') === 's.webp' &&
  waterFile({ waterDepthSmall: 's.png' }, 'small') === 's.png');
check('a slow line reads the small atlas', /ctx\.slowLine && encoder\) \? cp\.atlasSmall/.test(city));
check('the full one follows where memory allows', /atlasAt = ctx\.slowLine && !tightMemory\(q0\) \? 6 : Infinity/.test(city));
// a second visit measures nothing: whether the full copies are there is asked of the cache alone
{
  const { inCache } = await import('../src/core/assets.js');
  const before = globalThis.fetch, asked = [], there = new Set(['a', 'b']);
  globalThis.fetch = async (u, o) => { asked.push(o?.cache); if (/versions\.json/.test(String(u))) return new Response('{}'); if (!there.has(String(u))) throw new TypeError('Failed to fetch'); return new Response('x'); };
  const both = await inCache(['a', 'b']), one = await inCache(['a', 'c']);
  globalThis.fetch = before;
  check('full copies in the cache: all of them, or small first', both === true && one === false);
  check('the question never reaches the network', asked.filter((c) => c === 'only-if-cached').length === 4, asked.join());
  const index = src('world-sf/index.js');
  check('asked for what comes late: trees, depth map, atlas', /slowLine === null/.test(index) && ['c.trees?.lod1', 't.depthWebp?.full', "'city/atlas/atlas_albedo.webp'"].every((f) => index.includes(f)));
  check('a line that was fast stays fast when nothing is measured', /if \(mbps == null\) return Number\(localStorage\.getItem\(LINE_KEY\)\) >= 50 \? false : null/.test(src('app/main.js')));
  check('sounds get the same answer', /state\.slowLine = state\.world\.slowLine/.test(src('app/main.js')) && /slowLine: ctx\.slowLine/.test(index));
  check('nothing measured is not "fast"', /mbps == null \? null : mbps < 50/.test(src('app/main.js')));
}
// a picture that does not come in flight is asked for again later and later, and not at all when it is missing
check('the late atlas: growing delays, no repeat of a 404', city.includes('atlasAt = flightT + retryDelay(++') &&
  /if \(!isNetworkError\(e\)\) return;/.test(city));
check('the late depth map: growing delays, no repeat of a 404',
  /waterAt = isNetworkError\(e\) \? sinceStart \+ retryDelay\(\+\+waterFails\) \/ 1000 : Infinity/.test(terrain));
{
  const asked = [], real = globalThis.fetch;
  globalThis.fetch = async (url) => { asked.push(String(url)); return { ok: true, json: async () => ({ terrain: { depthWebp: { small: 'd.webp' } } }), arrayBuffer: async () => new ArrayBuffer(0) }; };
  prefetchStart({ assets: 'assets/x/' }, { delay: 5 })();
  await new Promise((r) => setTimeout(r, 30));
  check('stopped before it began: nothing asked', asked.length === 0, asked.join());
  prefetchStart({ assets: 'assets/x/' }, { delay: 0 });
  await new Promise((r) => setTimeout(r, 40));
  check('asks packs.json, then the files', asked.length === 5 && /packs\.json/.test(asked[0]) && asked.some((u) => /d\.webp/.test(u)), asked.join());
  globalThis.fetch = real;
}
if (bad) { console.log(`${bad} failed`); process.exit(1); }
console.log('menu-prefetch: ok');
