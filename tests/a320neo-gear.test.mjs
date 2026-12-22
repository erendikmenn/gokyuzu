import assert from 'node:assert/strict';
import { Group, Vector3 } from 'three';
import { createRig } from '../src/aircraft/a320neo/model.js';
import spec from '../src/aircraft/a320neo/spec.js';

// The drawn strut travels as far as the physical one (fixedwing.js: gearCompression .35 = the static load, staticCompression metres below
// the extended strut), so that the tyres stand on the runway at the first touch as well as parked.
const ctx = new Proxy({}, { get() { return () => ctx; } });
globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
globalThis.location = { search: '' };
const scene = new Group(), at = {};
const node = (parent, name, x, y, z) => { const o = at[name] = new Group(); o.name = name; o.position.set(x, y, z); parent.add(o); return o; };
for (const [tag, x, z] of [['main_L', -3.8, 1.2], ['main_R', 3.8, 1.2], ['nose', 0, -11.4]]) {
  const leg = node(scene, `gear_${tag}`, x, -1, z);
  node(leg, `gear_${tag}_piston`, 0, -2.3, 0);
  node(scene, `contact_${tag}`, x, -3.9, z);
}
const rig = createRig(scene);
const height = (...gearCompression) => {      // nose, left, right
  const s = { onGround: true, gear: 1, flaps: 0, slats: 0, gearCompression, engines: [{}, {}] };
  for (let i = 0; i < 80; i++) rig.update(1 / 20, s);
  scene.updateMatrixWorld(true);
  return ['main_L', 'main_R', 'nose'].map((t) => at[`gear_${t}_piston`].getWorldPosition(new Vector3()).y);
};
const parked = height(0.35, 0.35, 0.35), touch = height(0, 0, 0);
for (let i = 0; i < 3; i++) assert.ok(Math.abs(parked[i] - touch[i] - spec.gear.staticCompression) < 0.01, `strut ${i}: ${(parked[i] - touch[i]).toFixed(3)} m`);
for (const [k, i] of [[0, 2], [1, 0], [2, 1]]) {
  const c = [0.35, 0.35, 0.35]; c[k] = 0;
  height(...c).forEach((y, j) => assert.ok(Math.abs(y - (j === i ? touch : parked)[j]) < 1e-6, `compression ${k} moves strut ${i} alone`));
}
console.log('PASS A320 struts travel as far as the physical ones');
