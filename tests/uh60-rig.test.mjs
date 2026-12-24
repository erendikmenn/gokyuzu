// UH-60M rig: struts, castor, crew doors, searchlight and rotor wash follow the flight model's visual state.
import * as THREE from 'three';
import { createRig } from '../src/aircraft/uh60/model.js';
import { createWash, groundKind, washStrength, WASH_KINDS } from '../src/aircraft/uh60/wash.js';

if (typeof document === 'undefined') {
  const ctx = { createRadialGradient: () => ({ addColorStop() {} }), createLinearGradient: () => ({ addColorStop() {} }), fillRect() {} };
  globalThis.document = { createElement: () => ({ getContext: () => ctx, width: 0, height: 0 }) };
}
let ok = 0, bad = 0;
const check = (name, pass, info = '') => { if (pass) ok++; else bad++; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass ? '' : `   ${info}`}`); };
const near = (a, b, e = 1e-3) => Math.abs(a - b) <= e;

// ---- the nodes the rig moves, at their places in the model (frame of the GLB: x right, y up, z aft; ground at -1.55)
const scene = new THREE.Group(), N = {};
const node = (name, p, parent = scene) => { const o = new THREE.Group(); o.name = name; o.position.set(...p); parent.add(o); return (N[name] = o); };
for (const [s, k] of [['L', -1], ['R', 1]]) {
  node(`gear_main_${s}`, [k * 1.12, -1.005, -1.61]);
  node(`wheel_main_${s}`, [k * 0.232, -0.215, 0.74], N[`gear_main_${s}`]);
}
node('gear_tail', [0, -0.75, 7.21]); node('gear_tail_fork', [0, -0.3, 0.595], N.gear_tail); node('wheel_tail', [0, -0.235, 0.195], N.gear_tail_fork);
node('door_pilot', [0.98, -0.25, -3.2]); node('door_copilot', [-0.98, -0.25, -3.2]);
node('light_landing', [0, -0.95, -3.6]); node('rotor_main', [0, 2, 0]);
const rig = createRig(scene), O = rig.object;
const at = (name, local = [0, 0, 0]) => { O.updateMatrixWorld(true); return O.worldToLocal(N[name].localToWorld(new THREE.Vector3(...local))); };
const STATIC = 0.12 / 0.54, base = { rotor: { rpm: 1, collective: 0.4, cyclicX: 0, cyclicY: 0, pedal: 0 }, airspeed: 0, lights: {}, canopy: 0, onGround: true, gearCompression: [STATIC, STATIC, STATIC] };
const run = (sec, v, each) => { for (let i = 0; i < sec * 60; i++) { each?.(1 / 60); rig.update(1 / 60, { ...base, ...v }); } };

run(1, {});
const rest = { L: at('wheel_main_L').y, R: at('wheel_main_R').y, T: at('wheel_tail').y };
check('at the static load the wheels stand where they were modelled', near(N.gear_main_L.rotation.x, 0) && near(N.gear_tail.rotation.x, 0), N.gear_main_L.rotation.x);
run(3, { onGround: false, gearCompression: [0, 0, 0] });
check('in the air the legs hang 12 cm', near(at('wheel_main_L').y, rest.L - 0.12, 0.012) && near(at('wheel_tail').y, rest.T - 0.12, 0.012), `${at('wheel_main_L').y - rest.L} ${at('wheel_tail').y - rest.T}`);
run(2, { gearCompression: [0.6, STATIC, STATIC] });
check('a loaded strut takes its wheel up, the other one stays', at('wheel_main_L').y > rest.L + 0.17 && near(at('wheel_main_R').y, rest.R, 0.004), at('wheel_main_L').y - rest.L);
for (const [what, gearCompression] of [['without strut data', undefined], ['parked (the flight model reports no travel)', [0, 0, 0]]]) {
  run(1, { onGround: false, gearCompression: [0, 0, 0] }); run(2, { gearCompression });
  check(`${what} the wheels stand at the static height`, near(at('wheel_main_L').y, rest.L, 0.004) && near(at('wheel_tail').y, rest.T, 0.004), at('wheel_main_L').y - rest.L);
}

// ---- castor: the tail wheel trails behind the way the tail moves
const roll = (vx, vz) => run(2.5, { wheelSpeed: Math.hypot(vx, vz) }, (dt) => { O.position.x += vx * dt; O.position.z += vz * dt; });
roll(0, -4); check('rolling forward the tail wheel trails aft', near(N.gear_tail_fork.rotation.y, 0, 0.02), N.gear_tail_fork.rotation.y);
roll(3, 0); check('moving right it trails to the left', at('wheel_tail').x < -0.18, at('wheel_tail').x);
roll(0, 3); check('moving back it swings round', at('wheel_tail', [0, 0, 0]).z < at('gear_tail_fork').z - 0.18);
roll(0, -4);
const spin = N.wheel_main_L.rotation.x; run(0.1, { wheelSpeed: 4 }, (dt) => { O.position.z -= 4 * dt; });
check('the wheels roll forward', N.wheel_main_L.rotation.x < spin);
O.position.set(5e4, 0, 0); rig.update(1 / 60, base);
check('a reset across the map moves nothing', Number.isFinite(N.gear_tail_fork.rotation.y));

// ---- crew doors
run(3, { canopy: 1 });
check('the crew doors open outward while the helicopter stands', at('door_pilot', [0, 0, 0.9]).x > 1.6 && at('door_copilot', [0, 0, 0.9]).x < -1.6, at('door_pilot', [0, 0, 0.9]).x);
run(3, { canopy: 1, onGround: false, airspeed: 20 });
check('they are shut in flight, whatever the cabin doors do', near(N.door_pilot.rotation.y, 0) && near(N.door_copilot.rotation.y, 0));

rig.crewShut = true; run(3, { canopy: 1 });
check('in a rescue they stay shut on the ground too', near(N.door_pilot.rotation.y, 0) && near(N.door_copilot.rotation.y, 0)); rig.crewShut = false;

// ---- the detailed cockpit shows in the crew's view only, with everything the rig adds to its file (the batched crew and controls)
const lite = new THREE.Group(); lite.name = 'interior_lite'; const scene2 = new THREE.Group(); scene2.add(lite);
const rig2 = createRig(scene2), file = new THREE.Group(), inside = new THREE.Group(); inside.name = 'interior'; file.add(inside); file.add(new THREE.Mesh());
const deck = ['int_consoles', 'int_cockpit'].map((n) => { const m = new THREE.Mesh(); m.name = n; inside.add(m); return m; });
rig2.attachCockpit(file);
check('outside, the cockpit file is hidden as a whole and its stand-in shows', !file.visible && lite.visible);
rig2.setView('cockpit'); check("in the crew's view it is the other way round", file.visible && inside.visible && !lite.visible);
const limb = new THREE.Mesh(); limb.name = 'sleeve_R'; inside.add(limb); rig2.attachCockpit(file);
for (const m of [...deck, limb]) m.castShadow = true;   // as the host does
rig2.update(1 / 60, base);
check('consoles and crew draw no shadow of their own, the glareshield and the frames do', !deck[0].castShadow && !limb.castShadow && deck[1].castShadow);

// ---- light in the crew's view: the host's cabin light, the plates lit from behind at night, the bare shell around the cockpit
{
  const mesh = (name, material) => { const o = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ name: material, color: 0x808080, map: new THREE.Texture() })); o.name = name; return o; };
  const out = new THREE.Group(), shell = mesh('fuselage', 'int_wall'), hull = mesh('skin', 'hull'); out.add(shell, hull);
  const r = createRig(out), deckFile = new THREE.Group(), cab = new THREE.Group(), plates = mesh('int_labels', 'ck_labels'); cab.name = 'interior'; cab.add(plates); deckFile.add(cab); r.attachCockpit(deckFile);
  const lamp = new THREE.PointLight(), wall = shell.material.color.r, skin = hull.material.color.r;
  r.illuminateCockpit(lamp, 0); check('outside, the cabin light is off', lamp.intensity === 0);
  r.setView('cockpit'); r.illuminateCockpit(lamp, 0); const day = lamp.intensity;
  check('in the crew\'s view it burns ahead of the pilot and below the eye', day > 0 && lamp.position.z < r.eye.pilot.z && lamp.position.y < r.eye.pilot.y);
  check('by day the plates do not glow', plates.material.emissiveIntensity === 0);
  check('the shell is darker from inside, the hull is not', shell.material.color.r < wall * 0.5 && hull.material.color.r === skin);
  r.illuminateCockpit(lamp, 1); check('at night the light is lower and the plates glow', lamp.intensity < day && lamp.intensity > 0 && plates.material.emissiveIntensity > 0.2);
  r.setView('chase'); check('outside, the shell has its own colour again', Math.abs(shell.material.color.r - wall) < 1e-6);
}

// a fast start: the stand-in's rig has the cockpit first, the full model takes it over (src/app/main.js swapAircraft)
{
  const deckFile = new THREE.Group(), cab = new THREE.Group(), mat = new THREE.MeshStandardMaterial({ name: 'int_control' }); cab.name = 'interior'; deckFile.add(cab);
  const C = {};
  for (const n of ['ctl_cyclic_R', 'ctl_cyclic_L', 'ctl_collective', 'ctl_pedal_L', 'ctl_pedal_R']) { const g = C[n] = new THREE.Group(); g.name = n; g.add(new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.3, 0.02), mat)); cab.add(g); }
  const first = createRig(new THREE.Group()); first.attachCockpit(deckFile);
  const full = createRig(new THREE.Group()); full.attachCockpit(deckFile); full.setView('cockpit');
  const batches = []; deckFile.traverse((o) => { if (o.isBatchedMesh) batches.push(o); });
  for (let i = 0; i < 120; i++) full.update(1 / 60, { ...base, rotor: { rpm: 1, collective: 0.8, cyclicX: 0, cyclicY: 1, pedal: 0 } });
  const m = new THREE.Matrix4(), want = C.ctl_cyclic_R.matrix, drawn = [];
  C.ctl_cyclic_R.updateMatrix();
  for (const b of batches) for (let i = 0; i < b.instanceCount; i++) { b.getMatrixAt(i, m); drawn.push(m.toArray()); }
  check('after a fast start the full model moves the controls', batches.length === 1 && Math.abs(C.ctl_cyclic_R.rotation.x) > 0.05 && drawn.some((a) => a.every((v, i) => near(v, want.elements[i], 1e-5))), `${batches.length} batches, stick ${C.ctl_cyclic_R.rotation.x}`);
}

// ---- searchlight
const down = () => { const d = new THREE.Vector3(0, 0, -1).applyQuaternion(N.light_landing.quaternion); return Math.asin(-d.y) * 180 / Math.PI; };
run(6, { onGround: false, airspeed: 70, lights: { landing: true } }); const fast = down();
run(6, { onGround: false, airspeed: 0, lights: { landing: true } }); const hover = down();
check('the lamp looks ahead in flight and down in the hover', near(fast, 22, 1.5) && hover > 38, `${fast} ${hover}`);

// ---- rotor wash
{
  const strip = { isOnRunway: (x, z) => Math.abs(x) < 30 && Math.abs(z) < 1500, isWater: (x) => x > 5000, getObstacleHeight: (x) => (x < -4000 ? 20 : -Infinity) };
  const at = (x) => groundKind(strip, x, 0, 0);
  check('dust over open ground only: haze on runway, apron and streets, spray over water', at(0) === 'paved' && at(200) === 'paved' && at(-5000) === 'paved' && at(900) === 'soil' && at(6000) === 'water', [at(0), at(200), at(-5000), at(900), at(6000)]);
  const white = { ...strip, snowAt: (x, z, h) => h > 1000 };
  check('snow is blown up where a mission says it lies', groundKind(white, 900, 0, 1500) === 'snow' && groundKind(white, 900, 0, 10) === 'soil');
}
check('no wash high up, at speed, or with the rotor standing', washStrength(40, 1, 0.5, 0) === 0 && washStrength(6, 1, 0.5, 30) === 0 && washStrength(6, 0, 0.5, 0) === 0);
check('over water it shows from the height of a hoist, over land not so high', washStrength(18, 1, 0.5, 0, true) > 0.6 && washStrength(18, 1, 0.5, 0) < 0.6 && washStrength(6, 1, 0, 0) > 0.3);
check('the wash grows toward the ground and with the lever', washStrength(6, 1, 0.5, 0) > washStrength(14, 1, 0.5, 0) && washStrength(6, 1, 0.5, 0) > washStrength(6, 1, 0.1, 0) && washStrength(4, 1, 1, 0) <= 1);
const world = { getGroundHeight: (x) => 10 + 0.1 * x, isWater: () => false, isOnRunway: () => false };
const w = createWash({ phone: true }), hub = new THREE.Vector3(20, 18, 0), still = new THREE.Vector3();
let up; for (let i = 0; i < 240; i++) up = w.update(1 / 60, world, hub, still, { rpm: 1, collective: 0.5, speed: 0 });
const U = w.mesh.material.uniforms;
check('it lies on the slope under the rotor', near(up, 6) && near(w.mesh.matrixWorld.elements[13], 12) && near(U.uSlope.value.x, 0.1) && near(U.uSlope.value.y, 0) && w.mesh.visible, `${up} ${w.mesh.matrixWorld.elements[13]}`);
hub.y = 80; for (let i = 0; i < 600; i++) w.update(1 / 60, world, hub, still, { rpm: 1, collective: 0.5, speed: 0 });
check('it is gone (and not drawn) after climbing away', !w.mesh.visible);
{
  const over = (o) => { const q = createWash(), at = new THREE.Vector3(900, 6, 0); q.update(1 / 60, { getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => false, ...o }, at, still, { rpm: 1, collective: 0.5, speed: 0 }); const u = q.mesh.material.uniforms; return { n: q.mesh.geometry.instanceCount, big: u.uBig.value, shade: u.uShade.value, k: u.uK.value }; };
  const snow = over({ snowAt: () => true }), sea = over({ isWater: () => true });
  check('snow and dust go up in big clouds with a shaded side, and of big ones there are fewer', snow.big > 1.5 && snow.shade > 2 * sea.shade && snow.n < sea.n, [snow, sea].map((o) => Object.values(o).map((x) => +x.toFixed(2)).join(' ')));
}
{
  const q = createWash(), at = new THREE.Vector3(0, 6, 0), n = (o, u = q) => { u.update(1 / 60, { getGroundHeight: () => 0, isWater: () => true, isOnRunway: () => false }, at, still, { rpm: 1, collective: 0.5, speed: 0, ...o }); return u.mesh.geometry.instanceCount; }, p = createWash({ phone: true });
  const full = n({}), half = n({ light: true }), s = q.mesh.geometry.getAttribute('aSeed'); let first = 0; for (let i = 0; i < s.count; i++) if (s.getX(i) + s.getY(i) <= 0) first++;
  check('the low and medium settings draw half the puffs; a phone fewer still over water, under a narrower ring', Math.abs(half - full / 2) <= 1 && n({ light: true }, p) === n({}, p) && n({}, p) <= half / 2 && +p.mesh.material.defines.REACH < +q.mesh.material.defines.REACH, `${full}, ${half}, phone ${n({}, p)}`);
  check('over water it is drawn before the smoke that stands on it (rescue/fx.js, 6), dust after it', q.mesh.renderOrder < 6 && w.mesh.renderOrder > 6);
  const no = () => false, look = (o = {}) => { const x = createWash(); x.update(1 / 60, { getGroundHeight: () => 0, isWater: () => true, isOnRunway: no, ...o }, at, still, { rpm: 1, collective: 0.5, speed: 0 }); return [x.mesh.material.uniforms.uHaze.value, x.mesh.material.uniforms.uRing.value]; };
  check('the flat piece is a ring on the water and a veil on soil, nothing of it on paved ground', first === 1 && s.getX(0) === 0 && s.getY(0) === 0 && look().join() === '0,1' && look({ isWater: no }).join() === `${WASH_KINDS.soil.haze},0` && look({ isWater: no, snowAt: () => true }).join() === `${WASH_KINDS.snow.haze},0` && look({ isWater: no, isOnRunway: () => true }).join() === '0,0', [{}, { isWater: no }, { isWater: no, snowAt: () => true }, { isWater: no, isOnRunway: () => true }].map((o) => look(o).join()).join(' '));
  let sea = false, jump = 0; const c = createWash(), r = c.mesh.material.uniforms, at2 = new THREE.Vector3(0, 6, 0), go = () => c.update(1 / 60, { getGroundHeight: () => 0, isWater: () => sea, isOnRunway: no }, at2, still, { rpm: 1, collective: 0.5, speed: 0 });
  for (let i = 0; i < 60; i++) go(); sea = true; for (let i = 0; i < 300; i++) { const was = r.uRing.value; go(); jump = Math.max(jump, r.uRing.value - was); }
  check('over the shore the ring comes softly, not in one frame', jump > 0 && jump < 0.05 && r.uRing.value > 0.95 && r.uHaze.value < 0.05, `${jump.toFixed(3)} a frame at most, ${r.uRing.value.toFixed(2)} after 5 s`);
}
check('phones draw fewer puffs', createWash({ phone: true }).mesh.geometry.instanceCount < createWash().mesh.geometry.instanceCount / 2);

console.log(`\n${ok}/${ok + bad} passed`);
process.exit(bad ? 1 : 0);
