// The boxes one can fly into around the parked aircraft (src/world-sf/airports_props.js, colliders.js) stand on the ground
// the aircraft stand on, also after the field's exact heights have arrived: on the page and in the sim worker's mirror.
//   node tests/parked-aircraft.test.mjs
import fs from 'node:fs';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import * as THREE from 'three';

globalThis.location ??= { search: '', origin: 'http://localhost', pathname: '/', href: 'http://localhost/' };
const g2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({ addColorStop() {} })), set: (t, k, v) => { t[k] = v; return true; } });
globalThis.document ??= { createElement: () => ({ getContext: () => g2d }) };
console.info = console.warn = () => {};
const { buildProps } = await import('../src/world-sf/airports_props.js');
const { Colliders, fieldColliders, applyItem } = await import('../src/world-sf/colliders.js');

let failed = 0;
const check = (name, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? `: ${info}` : ''}`); };
const lib = new THREE.Group();   // in place of props.glb: a box for every kind
for (const n of ['airliner_narrow', 'airliner_wide', 'fighter_f16', 'fighter_f22', 'heli_uh60']) { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial()); m.name = n; lib.add(m); }
const field = new URL('../assets/ist/airports/ltfj.json', import.meta.url);
if (!fs.existsSync(field)) { console.log('SKIP parked aircraft: no airports in assets/'); process.exit(0); }
const meta = JSON.parse(fs.readFileSync(field)), [ox, oz] = meta.origin;
let rise = 0;   // what the exact heights add to the coarse ones, different at every aircraft
const height = (x, z) => 95 + x / 5000 + rise * Math.sin(x / 150 + z / 90), terrain = { getHeight: height };
const ctx = { terrain, quality: { id: 'high', deviceClass: 'desktop' }, assets: 'http://localhost/assets/ist/', map: { id: 'ist', assets: 'http://localhost/assets/ist/' }, packs: {},
  renderer: { capabilities: { getMaxAnisotropy: () => 8 }, extensions: { has: () => false }, getContext: () => ({}) }, loader: { loadGLTF: async () => ({ scene: lib.clone() }) } };
const page = new Colliders(), mirror = new Colliders(), sent = [];
page.query.sink = (m) => sent.push(m);
const props = await buildProps(meta, ctx, fieldColliders(page, meta.icao));
for (const m of sent.splice(0)) applyItem(mirror, m.lazy ? m.lazy() : m, terrain);
const planes = props.items.filter((it) => it.ac);
const count = (c, up) => planes.filter((it) => c.hitTest(it.x + ox - Math.sin(it.h) * 5, height(it.x + ox, it.z + oz) + up(it), it.z + oz + Math.cos(it.h) * 5, 1)).length;
const small = (it) => /^(fighter|heli)/.test(it.type), body = (it) => (small(it) ? 2 : 4), above = (it) => (small(it) ? 9 : 21);
for (const r of [0, 9, -6]) {
  rise = r;
  const n = planes.length, a = [count(page, body), count(page, above), count(mirror, body), count(mirror, above)];
  check(`ground up to ${Math.abs(r)} m ${r < 0 ? 'lower' : 'higher'}: every fuselage is solid, the air above it is free, in the worker too`, n > 50 && a[0] === n && a[1] === 0 && a[2] === n && a[3] === 0, `${n} aircraft: ${a.join(', ')}`);
}
const boxes = page.items.length;
await buildProps(meta, ctx, fieldColliders(page, meta.icao));
check('a second visit adds no boxes', page.items.length === boxes, boxes);
// an airport left behind (the big map lets them go) keeps its boxes and nothing else
setFlagsFromString('--expose-gc'); const gc = runInNewContext('gc');
const left = [];
const kept = new Colliders();
for (let k = 0; k < 4; k++) await (async () => {
  const p = await buildProps({ ...meta, icao: `Y${k}` }, ctx, fieldColliders(kept, `Y${k}`));
  left.push(new WeakRef(p.items)); p.object.traverse((o) => { if (o.dispose) o.dispose(); });
})();
for (let k = 0; k < 5; k++) { await new Promise((r) => setTimeout(r, 10)); gc(); }
const still = left.filter((r) => r.deref()).length;   // (one may be the last thing the engine looked at)
check('airports left behind are let go although their boxes stay', kept.items.length > 200 && still <= 1, `${still} of 4 kept, ${kept.items.length} boxes`);
{ // by night the air lights them (src/aircraft/night-skin.js), by day their program stays what it is
  const dark = await import('../src/world-sf/airports_props.js?night'), key = (p) => { let k = null; p.object.traverse((o) => { if (o.material?.name === 'apt-props') k = Object.hasOwn(o.material, 'customProgramCacheKey') ? o.material.customProgramCacheKey() : 'plain'; }); return k; };
  const night = await dark.buildProps(meta, { ...ctx, night: true }, fieldColliders(new Colliders(), 'NIGHT'));
  check('lit by the air at night, untouched by day', key(night) === 'night-air' && key(props) === 'plain', `${key(night)}, ${key(props)}`);
}
process.exit(failed ? 1 : 0);
