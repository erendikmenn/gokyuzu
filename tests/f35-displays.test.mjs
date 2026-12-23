// The F-35A's panoramic display and helmet symbols: every page draws finite numbers from any flight state, and the
// helmet's two surfaces keep to the world and to the head.
import assert from 'node:assert/strict';
import { Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Texture, Vector3 } from 'three';
import { DISPLAY_SPECS } from '../src/avionics/index.js';
import { HELMET } from '../src/avionics/f35.js';
import { createFlightState, readFlight } from '../src/avionics/core.js';
import { navData } from '../src/avionics/nav.js';
import { addHelmet } from '../src/aircraft/f35/helmet.js';
import spec from '../src/aircraft/f35/spec.js';

const labels = [], arcs = [];
let stack = 0, calls = 0;
const check = (...args) => { calls++; assert.ok(args.every(v => typeof v !== 'number' || Number.isFinite(v))); };
const g = {
  ...Object.fromEntries(['beginPath', 'rect', 'fillRect', 'strokeRect', 'fill', 'stroke', 'moveTo', 'lineTo', 'translate',
    'rotate', 'scale', 'clip', 'closePath', 'strokeText', 'setLineDash'].map(k => [k, check])),
  arc(...args) { arcs.push(args); check(...args); },
  fillText(v, ...args) { labels.push(v); check(...args); },
  save() { stack++; }, restore() { stack--; assert.ok(stack >= 0); },
};
const nav = navData({ runways: { airports: [{ icao: 'TEST', center: { x: 0, z: -9000 }, runways: [{ id: 'r', ends: [{ x: 0, z: -8000, ident: '36' }, { x: 0, z: -11000, ident: '18' }] }] }] } });
const base = { heading: 359.7, ias: 100, altitude: 3048, agl: 900, pitch: -10, roll: 130, gear: 0, fuel: 4000, spec,
  position: { x: 0, y: 3048, z: 0 }, velocity: { x: 0, y: 0, z: -120 }, engines: [{ n1: .81, afterburner: 0 }] };
const states = [
  [base, ['194', '10000'], ['81%', 'TAKIM KAPALI', 'UYARI YOK', '4000 KG']],
  [{ ...base, gear: 1, gearHandleDown: true, aoa: 13, roll: 0, pitch: 10, onGround: false, flaps: 1 }, ['194'], ['TAKIM AÇIK', '100%']],
  [{ ...base, onGround: true, ias: 0, velocity: { x: 0, y: 0, z: 0 }, agl: 0, gear: 1 }, ['0'], ['YERDE']],
  [{ ...base, engines: [{ n1: .96, afterburner: 1 }], visual: { aileron: 1, elevator: -1, rudder: 1 }, speedbrake: 1 }, ['194'], ['ART YAKICI', 'HAVA F.']],
  [{ ...base, warnings: { stall: true } }, ['STALL'], ['STALL']],
  [{ ...base, fuel: 840 }, ['194'], ['UYARI YOK', '840 KG']],
  [{ ...base, fuel: 820 }, ['194'], ['YAKIT AZ', '820 KG']],   // (below a tenth of the 8,278 kg)
  [{ ...base, engines: [], spec: null, position: null, velocity: null }, ['194'], []],
];
for (const type of ['f35.panorama', 'f35.hud']) {
  const def = DISPLAY_SPECS[type];
  for (const w of [def.size, 512, 154]) {
    const draw = def.create({ w, vw: def.vw, vh: def.vh, opts: {} });
    for (const [flight, both, panel] of states) for (const world of [nav, { airports: [] }]) {
      labels.length = 0;
      const s = createFlightState();
      readFlight(s, flight, null, 1 / 30);
      draw(g, s, { nav: world, flight });
      assert.equal(stack, 0);
      for (const value of type === 'f35.panorama' ? [...both, ...panel] : both) assert.ok(labels.includes(value), `${type} ${w} ${value}`);
      assert.ok(!labels.some(v => /NaN|undefined|Infinity/.test(v)), labels.join(' '));
    }
  }
}
assert.ok(calls > 1000);
// The line for a turned head is drawn only while the head is turned.
const line = (turned) => {
  labels.length = 0;
  const s = createFlightState(), def = DISPLAY_SPECS['f35.hud'];
  readFlight(s, base, null, 1 / 30);
  def.create({ w: 615, opts: { mesh: { userData: { turned } } } })(g, s, { nav, flight: base });
  return labels.filter(v => v === '194').length;
};
assert.deepEqual([line(false), line(true)], [1, 2]);
// Figures stay inside their boxes and the longest warning clear of them, on a desk and on a phone (B612 Bold: .65 em a digit).
for (const w of [615, 154]) {
  const boxes = [], plates = [], sized = [];
  const paper = { ...g, strokeRect: (...r) => boxes.push(r), fillRect: (...r) => plates.push(r), fillText: (v, x) => sized.push([v, x, +/([\d.]+)px/.exec(paper.font)[1]]) };
  for (const altitude of [3047, 3048 * 5]) {
    boxes.length = plates.length = sized.length = 0;
    const s = createFlightState(), def = DISPLAY_SPECS['f35.hud'];
    readFlight(s, { ...base, altitude, roll: 0, warnings: { overspeed: true } }, null, 1 / 30);
    def.create({ w, opts: { mesh: { userData: { turned: true } } } })(paper, s, { nav, flight: base });
    for (const [x, y, wide] of boxes) for (const [v, at, size] of sized) if (/^\d+$/.test(v) && Math.abs(at - x - wide / 2) < 1) assert.ok(v.length * .65 * size < wide - 10, `${w} ${v} in ${wide}`);
    const plate = plates.find(p => Math.abs(p[0] + p[2] / 2 - HELMET.width * HELMET.units / 2) < 1 && p[1] < 340 && p[1] + p[3] > 340);
    assert.ok(plate && sized.some(t => t[0] === 'HIZ SINIRI'));
    for (const b of boxes.filter(b => b[1] > 300 && b[1] < 600)) assert.ok(b[0] + b[2] < plate[0] || b[0] > plate[0] + plate[2], `${w} the warning covers a box`);
  }
}

// The flight path marker stands where the aircraft goes: straight down from the nose by the angle of attack.
const marker = (pitch, vy) => {
  arcs.length = 0;
  const s = createFlightState();
  readFlight(s, { ...base, heading: 0, roll: 0, pitch, velocity: { x: 0, y: vy, z: -100 } }, null, 1 / 30);
  DISPLAY_SPECS['f35.hud'].create({ opts: {} })(g, s, { nav, flight: null });
  return arcs[0];
};
const [x, y] = marker(3, 0);
assert.ok(Math.abs(x - HELMET.width * HELMET.units / 2) < 1e-6 && Math.abs(y - (HELMET.above + 3) * HELMET.units) < 1e-6);
// So it does on the approach at 13° angle of attack.
assert.ok(Math.abs(marker(10, -100 * Math.tan(3 * Math.PI / 180))[1] - (HELMET.above + 13) * HELMET.units) < 1e-6);

// Helmet: the picture ahead is centred on the eye and turns with the aircraft, the line goes with the head.
const cabin = new Group(), camera = new PerspectiveCamera();
const helmet = addHelmet(cabin);
const ahead = cabin.getObjectByName('screen_helmet'), aside = cabin.getObjectByName('helmet_line');
assert.ok(ahead instanceof Mesh && !aside.visible);
cabin.position.set(500, 900, -300); cabin.rotation.set(.3, .9, -.4); cabin.updateMatrixWorld(true);
const look = (yaw, pitch) => {
  camera.position.copy(cabin.localToWorld(new Vector3(.02, 1.3, -3.7)));
  camera.quaternion.copy(cabin.quaternion);
  camera.rotateY(-yaw * Math.PI / 180); camera.rotateX(pitch * Math.PI / 180);
  camera.updateMatrixWorld(true);
  ahead.onBeforeRender(null, null, camera); aside.onBeforeRender(null, null, camera);
};
look(0, 0);
assert.ok(!aside.visible, 'no picture bound yet');
ahead.material = new MeshBasicMaterial({ map: new Texture(), transparent: true });
helmet.follow();
assert.ok(aside.material.map === ahead.material.map && aside.material.depthTest === false && ahead.material.depthTest === false, 'nothing in the cockpit covers the helmet');
assert.ok(addHelmet(cabin) === helmet && cabin.children.length === 3, 'a cockpit has one helmet');
const seen = [];
for (const [yaw, pitch] of [[0, 0], [20, 0], [60, 0], [-120, 5], [0, -30], [30, -45], [90, -20], [90, -40], [180, 0]]) { look(yaw, pitch); seen.push(aside.visible); assert.equal(ahead.userData.turned, aside.visible); }
assert.deepEqual(seen, [false, false, true, true, false, false, true, false, true]);
// Conformal: the texel for the nose lies exactly ahead of the eye.
look(35, 10);
const { position, uv } = ahead.geometry.attributes;
const v0 = 1 - HELMET.above * HELMET.units / (HELMET.height * HELMET.units + HELMET.strip);
let best = [Infinity];
for (let i = 0; i < position.count; i++) {
  const p = new Vector3().fromBufferAttribute(position, i);
  const az = Math.atan2(p.x, -p.z) * 180 / Math.PI, el = Math.asin(p.y / p.length()) * 180 / Math.PI;
  assert.ok(Math.abs((uv.getX(i) - .5) * HELMET.width - az) < 1e-3);
  assert.ok(Math.abs((uv.getY(i) - v0) * (HELMET.height + HELMET.strip / HELMET.units) - el) < 1e-3);
  if (Math.hypot(az, el) < best[0]) best = [Math.hypot(az, el), p];
}
assert.ok(best[1].applyMatrix4(ahead.matrixWorld).distanceTo(camera.position) < 1.25);
const shadow = cabin.getObjectByName('helmet_shadow');
assert.ok(shadow.visible && shadow.material.map === ahead.material.map && shadow.renderOrder < ahead.renderOrder);
helmet.dim(1);
assert.ok(ahead.material.color.r < 1 && aside.material.color.r === ahead.material.color.r);
console.log('PASS F-35A panoramic display pages, helmet symbols, conformal picture and head line');
