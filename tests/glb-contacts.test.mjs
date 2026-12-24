// tools/assets/lib/glb-contacts.mjs (the build_dist gear-contact gate): node world positions through parent transforms,
// a GLB whose contacts match its spec passes, one from before a gear change fails, and the local GLBs (when the asset
// tree is here) have the wheels the flight tests fly with: spec.contacts, or for three aircraft tests/game-wheels.mjs.
// Run: node tests/glb-contacts.test.mjs. No framework: prints a PASS/FAIL table, exits 1 on failure.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { glbJson, nodePositions, checkContacts } from '../tools/assets/lib/glb-contacts.mjs';
import { DIFFERENT, gameWheels } from './game-wheels.mjs';

const spec = (await import('../src/aircraft/nf5/spec.js')).default;
const rows = [];
function check(name, ok, detail = '') { rows.push({ name, ok: !!ok, detail }); }

/** A GLB with only a JSON chunk. */
function glb(json) {
  let j = Buffer.from(JSON.stringify(json), 'utf8');
  j = Buffer.concat([j, Buffer.alloc((4 - (j.length % 4)) % 4, 0x20)]);
  const h = Buffer.alloc(20);
  h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(20 + j.length, 8);
  h.writeUInt32LE(j.length, 12); h.writeUInt32LE(0x4e4f534a, 16);
  return Buffer.concat([h, j]);
}
const contactNodes = (dz) => spec.contacts.map((c) => ({ name: c.name, translation: [c.position.x, c.position.y, c.position.z + dz] }));

// parent chain: root moved +1 in y and turned 90° about y; the child put back into the spec position in world space
const s = Math.SQRT1_2;
const nested = { nodes: [{ name: 'root', translation: [0, 1, 0], rotation: [0, s, 0, s], children: [1] }, { name: 'contact_x', translation: [1, -1, 0] }] };
const p = nodePositions(nested).contact_x;
check('nodePositions: parent translation + rotation applied', p && Math.abs(p[0] - 0) < 1e-9 && Math.abs(p[1] - 0) < 1e-9 && Math.abs(p[2] + 1) < 1e-9, JSON.stringify(p));

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'glbc-'));
const good = path.join(dir, 'good.glb'), old = path.join(dir, 'old.glb'), none = path.join(dir, 'none.glb');
fs.writeFileSync(good, glb({ nodes: contactNodes(0) }));
fs.writeFileSync(old, glb({ nodes: contactNodes(-0.65) }));
fs.writeFileSync(none, glb({ nodes: [{ name: 'airframe' }] }));
check('GLB contacts = spec.contacts → no problem', checkContacts(spec, [good]).length === 0);
const ob = checkContacts(spec, [old]);
check('GLB from before the gear change (0.65 m forward) → every contact reported', ob.length === spec.contacts.length, ob[0] || '');
check('GLB without contact_* nodes → reported', checkContacts(spec, [none]).length === 1);
check('glbJson refuses a non-GLB', (() => { try { glbJson(Buffer.from('not a glb at all....')); return false; } catch { return true; } })());
fs.rmSync(dir, { recursive: true, force: true });

// the model takes the wheels from the GLB: a test on the wrong ones measures another aircraft
for (const id of ['f16', 'kaan', 'f22', 'f35', 'nf5', 'f4', 'a320neo', 'b737']) {
  const own = (await import(`../src/aircraft/${id}/spec.js`)).default;
  const local = [`${id}.glb`, `${id}.phone.glb`].map((r) => fileURLToPath(new URL(`../assets/aircraft/${id}/${r}`, import.meta.url))).filter((f) => fs.existsSync(f));
  if (!local.length) { console.log(`(${id}: no GLB here, not checked)`); continue; }
  const b = checkContacts({ contacts: gameWheels(own) }, local, 0.005);
  check(`${id}: its GLBs (${local.length}) have the wheels of the flight tests`, b.length === 0, b.join('; '));
  if (DIFFERENT[id]) check(`${id}: and they are not those of its spec (else take it off the list)`, checkContacts(own, local, 0.005).length > 0);
}

let fail = 0;
for (const r of rows) { if (!r.ok) fail++; console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(80)} ${r.detail}`); }
console.log(`${rows.length - fail}/${rows.length} passed`);
process.exit(fail ? 1 : 0);
