// assets/phone-variants.json (tools/assets/lib/policy.mjs PHONE_MANIFEST; src/core/assets.js loads it on phones) must stay
// one complete list: a partial manifest copied over it from an asset hand-over (e.g. only the three Boğaz bridges) silently
// sends every other model's full-size textures to phones. Checks, where the assets are present (they are not in git):
// every listed phone copy exists next to its GLB, and every <name>.phone.glb on disk is listed for its <name>.glb.
// Run: node tests/phone-variants.test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MANIFEST = path.join(ROOT, 'assets', 'phone-variants.json');
const results = [];
const check = (name, ok, detail = '') => results.push({ name, ok: !!ok, detail });

if (!fs.existsSync(MANIFEST)) {
  console.log('SKIP  phone-variants: assets/phone-variants.json not present (assets are not in git)');
  process.exit(0);
}
const list = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
check('phone-variants.json is an object of <name>.glb -> <name>.phone.glb', list && typeof list === 'object' && !Array.isArray(list));
const bad = Object.entries(list).filter(([k, v]) => !/\.glb$/.test(k) || v !== k.replace(/\.glb$/, '.phone.glb'));
check('every entry maps a GLB to its own .phone.glb', bad.length === 0, bad.slice(0, 5).map(([k, v]) => `${k} -> ${v}`).join(', '));
const missing = Object.entries(list).filter(([k, v]) => !fs.existsSync(path.join(ROOT, k)) || !fs.existsSync(path.join(ROOT, v)));
check('every listed GLB and its phone copy exist', missing.length === 0, missing.slice(0, 5).map(([k]) => k).join(', '));

const onDisk = [];
const walk = (dir) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
  if (e.name === '_orig' || e.name === 'node_modules') continue;
  const p = path.join(dir, e.name);
  if (e.isDirectory() || (e.isSymbolicLink() && fs.statSync(p).isDirectory())) walk(p); else if (e.name.endsWith('.phone.glb')) onDisk.push(path.relative(ROOT, p).split(path.sep).join('/'));
} };
walk(path.join(ROOT, 'assets'));
const unlisted = onDisk.filter((ph) => list[ph.replace(/\.phone\.glb$/, '.glb')] !== ph);
check(`every .phone.glb on disk is listed (${onDisk.length} found, ${Object.keys(list).length} listed)`, unlisted.length === 0,
  unlisted.slice(0, 8).join(', '));

let failed = 0;
for (const r of results) { if (!r.ok) failed++; console.log(`${r.ok ? 'ok  ' : 'FAIL'}  ${r.name}${r.detail ? '   ' + r.detail : ''}`); }
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
