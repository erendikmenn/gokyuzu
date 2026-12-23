// The menu's head start (src/app/menu-prefetch.js) asks for exactly the files the start on a slow line reads.
import fs from 'node:fs';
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
check('a slow line reads the small depth map', /ctx\.slowLine && wsize === 'full' \? encoderP\.then\(\(e\) => \{ if \(e\) \{ wsize = 'small'/.test(terrain) && /wp\.depthWebp\?\.\[size\] \|\| png/.test(terrain));
check('a slow line reads the small atlas', /ctx\.slowLine && encoder\) \? cp\.atlasSmall/.test(city));
// a picture that does not come in flight is asked for again later and later, and not at all when it is missing
for (const [name, text, at] of [['atlas', city, 'atlasAt = flightT'], ['depth map', terrain, 'waterAt = sinceStart']]) check(`the late ${name}: growing delays, no repeat of a 404`, text.includes(`${at} + retryDelay(++`) && /if \(!isNetworkError\(e\)\) return;   \/\/ \(missing or broken: the small one stays\)/.test(text));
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
