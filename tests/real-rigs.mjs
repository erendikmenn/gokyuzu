// The aircraft as the game puts them together, without a browser: the node trees of the real GLB files with the real createRig().
// No geometry is decoded and nothing is drawn (every mesh has its bounding box). The aircraft files are not in git: a test that
// needs them asks have() first.
import fs from 'node:fs';
import * as THREE from 'three';

const ink = new Proxy({}, {
  get: (_, k) => (/Gradient$|ImageData$/.test(String(k)) ? () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) : k === 'measureText' ? () => ({ width: 1 }) : () => {}),
  set: () => true,
});
globalThis.document ??= {
  createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => ink, addEventListener() {} }),
  createElementNS: () => ({ style: {} }), addEventListener() {},
};
globalThis.self ??= globalThis;
globalThis.window ??= globalThis;
globalThis.location ??= { href: 'http://localhost/', search: '', origin: 'http://localhost' };
globalThis.ProgressEvent ??= class { constructor(type, more) { Object.assign(this, { type }, more); } };

const { parseSkeleton } = await import('../src/app/aircraft-lod.js');
const root = new URL('../', import.meta.url), draco = { decodeDracoFile() {}, preload() { return this; }, dispose() {} };
const path = (id, part) => new URL(`assets/aircraft/${id}/${id}${part}.glb`, root);

export const have = (id, part = '') => fs.existsSync(path(id, part));
export async function skeleton(id, part = '') {
  const b = fs.readFileSync(path(id, part));
  const s = await parseSkeleton(JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8')), draco);
  s.updateMatrixWorld(true);
  return s;
}
/** The rig of an aircraft; `cockpit`: with its flight deck, seen from inside. */
export async function build(id, { cockpit = false, phone = '' } = {}) {
  const rig = (await import(`../src/aircraft/${id}/model.js`)).createRig(await skeleton(id, phone));
  if (cockpit) { rig.attachCockpit(await skeleton(id, '_cockpit')); rig.setView('cockpit'); }
  return rig;
}

const engine = { n1: 0.3, throttle: 0.3, afterburner: 0, nozzle: 0, reverser: 0 };
/** A visual state (src/flight): parked with the engines idling, changed by `over`. */
export const visual = (over = {}) => ({
  time: 1, airspeed: 0, ias: 0, mach: 0, onGround: true, aoa: 0, aileron: 0, elevator: 0, rudder: 0, flaps: 0, slats: 0, spoilers: 0, speedbrake: 0,
  gear: 1, gearCompression: [0.35, 0.35, 0.35], wheelSpeed: 0, steer: 0, engines: [engine, engine], tvc: { pitch: 0, yaw: 0 },
  rotor: { rpm: 0, collective: 0.4, cyclicX: 0, cyclicY: 0, pedal: 0 }, canopy: 0,
  lights: { nav: false, strobe: false, beacon: false, landing: false, taxi: false }, ...over,
});
/** Fly the rig for `seconds` in one state: everything that moves arrives. */
export function settle(rig, over, seconds = 8) {
  for (let t = 0; t < seconds; t += 0.05) rig.update(0.05, visual({ time: t, ...over }));
  rig.object.updateMatrixWorld(true);
}
export const place = (o) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
