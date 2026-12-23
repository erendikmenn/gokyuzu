// The UH-60M's exported files hold what the rig moves (src/aircraft/uh60/model.js): node names, budgets, wheel contacts, the
// livery package. Skipped where the asset tree is not here. Run: node tests/uh60-assets.test.mjs
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { glbJson, checkContacts } from '../tools/assets/lib/glb-contacts.mjs';
import { PUBLIC_LIVERIES } from '../tools/assets/lib/public-liveries.mjs';
import spec from '../src/aircraft/uh60/spec.js';

const file = (n) => fileURLToPath(new URL(`../assets/aircraft/uh60/${n}`, import.meta.url));
if (!fs.existsSync(file('uh60.glb'))) { console.log('SKIP no assets/aircraft/uh60 here'); process.exit(0); }
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`); };
const json = (f) => glbJson(fs.readFileSync(f));
const names = (g) => new Set(g.nodes.map((n) => n.name));
const missing = (g, list) => { const have = names(g); return list.filter((n) => !have.has(n)); };
const triangles = (g) => g.nodes.reduce((a, n) => a + (n.mesh == null ? 0 : g.meshes[n.mesh].primitives.reduce((b, p) => b + g.accessors[p.indices ?? p.attributes.POSITION].count / 3, 0)), 0);
const each = (base, ...k) => k.map((s) => base + s);

const EXTERIOR = ['uh60', 'fuselage', 'rotor_main', 'rotor_main_blur', 'rotor_tail', 'rotor_tail_blur', 'swashplate', 'ctl_stabilator', 'interior_lite',
  'eye_pilot', 'eye_copilot', ...each('blade_', 1, 2, 3, 4), ...each('tail_blade_', 1, 2, 3, 4), ...each('gear_', 'main_L', 'main_R', 'tail', 'tail_fork'),
  ...each('wheel_', 'main_L', 'main_R', 'tail'), ...each('contact_', 'main_L', 'main_R', 'tail'), ...each('door_', 'cabin_L', 'cabin_R', 'pilot', 'copilot'),
  ...each('light_', 'nav_L', 'nav_R', 'tail', 'beacon_top', 'beacon_bottom', 'landing')];
const COCKPIT = ['interior', 'int_cockpit' /* (the one shadow caster: model.js lowCasters) */, ...each('screen_mfd_', 1, 2, 3, 4), ...each('ctl_', 'cyclic_R', 'cyclic_L', 'collective', 'pedal_L', 'pedal_R', 'door_L', 'door_R'),
  // both pilots: the hand rides on the control, the sleeve reaches after its wrist (src/aircraft/cockpit-arms.js)
  ...['', 'c'].flatMap((who) => ['R', 'L', 'foot_R', 'foot_L'].flatMap((limb) => [`wrist_${who}${limb}`, `sleeve_${who}${limb}`]))];

for (const phone of ['', '.phone']) {
  const ext = json(file(`uh60${phone}.glb`)), ck = json(file(`uh60_cockpit${phone}.glb`));
  let m = missing(ext, [...EXTERIOR, 'pilot']); check(`uh60${phone}.glb: every part the rig moves is there`, !m.length, m.join(' '));
  m = missing(ck, COCKPIT); check(`uh60_cockpit${phone}.glb: displays, controls and both pilots' limbs are there`, !m.length, m.join(' '));
  for (const i of [1, 2, 3, 4]) {   // the blade skin gives way to the blurred disc, the root stays: two meshes under the node
    const at = ext.nodes.find((n) => n.name === `blade_${i}`), mats = at && at.mesh != null ? ext.meshes[at.mesh].primitives.map((p) => ext.materials[p.material].name).sort().join() : '';
    if (mats !== 'blade,parts') { check(`uh60${phone}.glb: blade_${i} is a skin and a root`, false, mats); }
  }
}
const lamp = json(file('uh60.glb')).nodes.find((n) => n.name === 'light_landing'), tilt = -2 * Math.asin((lamp.rotation || [0])[0]) * 180 / Math.PI;
check('the landing light is modelled at the angle the rig rests it at (22 degrees down)', Math.abs(tilt - 22) < 1, tilt.toFixed(1));
const lod = json(file('uh60_lod.glb')), m = missing(lod, EXTERIOR); check('uh60_lod.glb: the same moving parts', !m.length, m.join(' '));
check('uh60_lod.glb: at most 40,000 triangles', triangles(lod) <= 40000, String(Math.round(triangles(lod))));
const MB = 1048576, size = (n) => fs.statSync(file(n)).size;
for (const [n, most] of [['uh60.glb', 9], ['uh60.phone.glb', 2.6], ['uh60_cockpit.glb', 3.2], ['uh60_cockpit.phone.glb', 2.5]]) check(`${n}: at most ${most} MB`, size(n) <= most * MB, (size(n) / MB).toFixed(2));
{ // the cockpit has no baked atlas: shared coat, cloth and label maps, light and wear in the vertex colours (blender/aircraft/uh60/finish.py)
  const g = json(file('uh60_cockpit.glb')), draws = g.meshes.reduce((a, m) => a + m.primitives.length, 0), caster = g.meshes[g.nodes.find((n) => n.name === 'int_cockpit').mesh];
  const plain = g.meshes.flatMap((m) => m.primitives).filter((p) => p.attributes.COLOR_0 == null && !/^screen/.test(g.materials[p.material].name) && g.materials[p.material].name !== 'ck_labels');
  check('uh60_cockpit.glb: at most 170,000 triangles in 34 draws', triangles(g) <= 170000 && draws <= 34, `${Math.round(triangles(g))} in ${draws}`);
  check('uh60_cockpit.glb: the shadow caster holds the big bodies only', caster.primitives.reduce((a, p) => a + g.accessors[p.indices].count / 3, 0) <= 18000);
  check('uh60_cockpit.glb: every painted part carries its light', !plain.length, plain.map((p) => g.materials[p.material].name).join());
}
for (const n of ['uh60.glb', 'uh60.phone.glb', 'uh60_lod.glb']) { const r = checkContacts(spec, [file(n)]); check(`${n}: wheels where the flight model has them`, !r.length, r.join('; ')); }

const index = fs.existsSync(file('liveries.json')) ? JSON.parse(fs.readFileSync(file('liveries.json'), 'utf8')) : {};
check('the standard paint stays the default', !Object.values(index).some((l) => l.default));
for (const phone of index.kkk ? ['', '.phone'] : []) {
  const g = json(file(index.kkk.url.replace('.glb', `${phone}.glb`))), have = new Set(json(file('uh60.glb')).materials.map((x) => x.name));
  check(`the livery${phone} paints materials the model has`, g.materials.length === 2 && g.materials.every((x) => have.has(x.name) && x.pbrMetallicRoughness.baseColorTexture), g.materials.map((x) => x.name).join());
}
check('the national paint is not in the public asset pack', !(PUBLIC_LIVERIES.uh60 || []).length);

console.log(`\n${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
