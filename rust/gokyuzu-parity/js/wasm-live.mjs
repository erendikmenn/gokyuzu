// Side-by-side check of the FFI paths the recordings don't reach (their world is flat and dry): world.getObstacleSpan
// (look-ahead PULL UP), world.hitTest (obstacle crash + the hit object), isWater (ditching / water crash).
// Runs the JS model and the WASM core in lockstep in Node with the same inputs and compares the state every frame.
//   node rust/gokyuzu-parity/js/wasm-live.mjs <gokyuzu_wasm.wasm> [assets/ist]      (host-math build)
// With the generated Istanbul asset folder (2nd argument or GOKYUZU_IST_ASSETS) also the route approaches over the
// real terrain and city obstacles (wasm-live-ist.mjs); skipped without it. The expected values there depend on WHICH
// tiles the folder holds (the sampler answers from the deepest loaded node): they were taken from a partial browser
// cache (569 terrain tiles, 10 obstacle tiles), and the run checks those counts first.
import { readFileSync } from 'node:fs';
import { loadFdmWasm, FW_STATE as S, FW_FLAG, HE_STATE as HS, HE_FLAG, EVENT_TYPES } from '../../gokyuzu-wasm/js/fdm-wasm.mjs';
import { createFixedWingModel } from '../../../src/flight/fixedwing.js';
import { createHelicopterModel } from '../../../src/flight/helicopter.js';
import { loadIstWorld } from './ist-world.mjs';
import { runIstRoutes } from './wasm-live-ist.mjs';

const ROOT = new URL('../../../', import.meta.url);
const SPECS = {};
for (const id of ['f16', 'a320neo', 'b737', 'uh60']) SPECS[id] = (await import(new URL(`src/aircraft/${id}/spec.js`, ROOT))).default;
const spec = (id) => SPECS[id];
const fdm = await loadFdmWasm(readFileSync(process.argv[2]));

const TOWER = { x: 0, z: -2500, r: 40, top: 320, name: 'Test kulesi' };
const inTower = (x, z) => Math.hypot(x - TOWER.x, z - TOWER.z) < TOWER.r;
const towerWorld = {
  getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => false,
  getObstacleSpan: (x, z) => (inTower(x, z) ? { bottom: -Infinity, top: TOWER.top } : null),
  getObstacleHeight: (x, z) => (inTower(x, z) ? TOWER.top : -Infinity),
  hitTest: (x, y, z, r) => (Math.hypot(x - TOWER.x, z - TOWER.z) < TOWER.r + r && y - r < TOWER.top ? TOWER.name : null),
};
const seaWorld = { getGroundHeight: () => 0, isWater: () => true, isOnRunway: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null };

const CASES = [
  { name: 'f16-tower', id: 'f16', world: towerWorld, start: { x: 0, z: 0, heading: 0, altitude: 200, speed: 160 }, opts: {}, inp: { throttle: 0.7 }, secs: 30 },
  { name: 'f16-tower-overfly', id: 'f16', world: towerWorld, start: { x: 0, z: 0, heading: 0, altitude: 338, speed: 160 }, opts: {}, inp: { throttle: 0.7 }, secs: 30 },
  { name: 'a320neo-sea', id: 'a320neo', world: seaWorld, start: { x: 0, z: 0, heading: 0, altitude: 40, speed: 75 }, opts: { gearDown: false }, inp: { throttle: 0, pitch: -0.15 }, secs: 90 },
  { name: 'b737-ditch', id: 'b737', world: seaWorld, start: { x: 0, z: 0, heading: 0, altitude: 25, speed: 75 }, opts: { gearDown: false }, inp: { throttle: 0.3, pitch: 0 }, secs: 90,
    // flare-like pilot: hold ≈ 4° nose up, so the touchdown meets the ditching window (pitch 2…16°, vs > -4.6 m/s)
    pilot: (f, i) => {
      i.throttle = Math.max(0, i.throttle - 0.004);   // the lever is picked up when it moves: ease it back to idle
      i.pitch = Math.max(-0.4, Math.min(0.4, (4 - f.pitch) * 0.04));
    } },
];

const same = (a, b) => Object.is(a, b) || (Number.isNaN(a) && Number.isNaN(b));
let bad = 0;
for (const c of CASES) {
  const sp = spec(c.id);
  const js = createFixedWingModel(sp);
  const evJ = [];
  for (const t of EVENT_TYPES.slice(1)) js.on(t, () => evJ.push(t));
  const wa = fdm.createFixedWing(sp);
  wa.setWorld(c.world);
  js.reset(c.start, c.world, c.opts);
  wa.reset(c.start, c.opts);
  // an airborne reset may come up with the autopilot holding: hand-fly (both sides get the same command)
  if (c.pilot && js.autopilot.on) { js.command('autopilot'); wa.command('autopilot'); }
  let diff = null, frames = 0, evDiff = null, pulled = false;
  const n = Math.round(c.secs * 60);
  for (let k = 0; k <= n && !js.crashed; k++) {   // ditched: keeps going (float step)
    evJ.length = 0;
    const dt = k === 0 ? 0 : 1 / 60;
    if (c.pilot) c.pilot(js, c.inp);
    js.step(dt, { ...c.inp }, c.world);
    wa.step(dt, c.inp);
    frames++;
    pulled ||= !!js.warnings.pullUp;
    const s = wa.state;
    const pairs = [['pos.x', js.position.x, s[S.POS]], ['pos.y', js.position.y, s[S.POS + 1]], ['pos.z', js.position.z, s[S.POS + 2]],
      ['quat.w', js.quaternion.w, s[S.QUAT + 3]], ['ias', js.ias, s[S.IAS]], ['vs', js.verticalSpeed, s[S.VS]],
      ['crashed', +js.crashed, (s[S.FLAGS] & FW_FLAG.CRASHED) ? 1 : 0], ['onGround', +js.onGround, (s[S.FLAGS] & FW_FLAG.ON_GROUND) ? 1 : 0],
      ['pullUp', +!!js.warnings.pullUp, (s[S.WARNINGS] >> 5) & 1]];
    for (const [f, a, b] of pairs) if (!diff && !same(a, b)) diff = `frame ${k} ${f}: js ${a} wasm ${b}`;
    const got = Array.from({ length: wa.eventCount }, (_, i) => EVENT_TYPES[wa.eventAt(i)[0]]).join(' ');
    if (!evDiff && got !== evJ.join(' ')) evDiff = `frame ${k}: js [${evJ.join(' ')}] wasm [${got}]`;
  }
  const hitOk = !js.crashed || !String(js.crashReason).includes(TOWER.name) || wa.crashHit === TOWER.name;
  const ok = !diff && !evDiff && hitOk;
  if (!ok) bad++;
  console.log(c.name.padEnd(18), String(frames).padStart(5), 'frames', ok ? 'bit-exact' : 'DIFF',
    `| js: ${js.crashed ? 'crash "' + js.crashReason + '"' : js.ditched ? 'ditched' : 'flying'}${pulled ? ', pullUp seen' : ''} | wasm hit: ${wa.crashHit}`);
  if (diff) console.log('   ', diff);
  if (evDiff) console.log('   events', evDiff);
  wa.dispose();
}

// ---- helicopter: lift-off, forward flight into the tower (hitTest / rotor strike), and a descent onto water
const HT = { x: 0, z: -300, r: 30, top: 80 };
const inHT = (x, z) => Math.hypot(x - HT.x, z - HT.z) < HT.r;
const towerLow = { getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => false,
  getObstacleSpan: (x, z) => (inHT(x, z) ? { bottom: -Infinity, top: HT.top } : null),
  getObstacleHeight: (x, z) => (inHT(x, z) ? HT.top : -Infinity),
  hitTest: (x, y, z, r) => (Math.hypot(x - HT.x, z - HT.z) < HT.r + r && y - r < HT.top ? TOWER.name : null) };
const HCASES = [
  { name: 'uh60-tower', world: towerLow, secs: 60, pilot: (t, i) => { i.throttle = t < 5 ? 0.68 : 0.58; i.pitch = t < 6 ? 0 : t < 12 ? -0.4 : 0; } },
  { name: 'uh60-water', world: seaWorld, start: { altitude: 40, speed: 20 }, secs: 60, pilot: (t, i) => { i.throttle = Math.max(0.2, 0.55 - t * 0.02); } },
];
for (const c of HCASES) {
  const sp = spec('uh60');
  const js = createHelicopterModel(sp);
  const evJ = [];
  for (const t of EVENT_TYPES.slice(1)) js.on(t, () => evJ.push(t));
  const wa = fdm.createHelicopter(sp);
  wa.setWorld(c.world);
  const start = { x: 0, z: 0, heading: 0, speed: 0, ...(c.start || {}) };
  js.reset(start, c.world);
  wa.reset(start);
  const ij = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0 }, iw = { ...ij };
  let diff = null, evDiff = null, frames = 0;
  const n = Math.round(c.secs * 60);
  for (let k = 0; k <= n && !js.crashed; k++) {
    evJ.length = 0;
    const dt = k === 0 ? 0 : 1 / 60;
    c.pilot(k / 60, ij); c.pilot(k / 60, iw);
    js.step(dt, ij, c.world);
    wa.step(dt, iw);
    frames++;
    const s = wa.state;
    const pairs = [['pos.x', js.position.x, s[HS.POS]], ['pos.y', js.position.y, s[HS.POS + 1]], ['pos.z', js.position.z, s[HS.POS + 2]],
      ['quat.w', js.quaternion.w, s[HS.QUAT + 3]], ['rotorRPM', js.rotorRPM, s[HS.ROTOR_RPM]], ['torque', js.torque, s[HS.TORQUE]],
      ['lever', ij.throttle, iw.throttle], ['crashed', +js.crashed, (s[HS.FLAGS] & HE_FLAG.CRASHED) ? 1 : 0]];
    for (const [f, a, b] of pairs) if (!diff && !same(a, b)) diff = `frame ${k} ${f}: js ${a} wasm ${b}`;
    const got = Array.from({ length: wa.eventCount }, (_, i) => EVENT_TYPES[wa.eventAt(i)[0]]).join(' ');
    if (!evDiff && got !== evJ.join(' ')) evDiff = `frame ${k}: js [${evJ.join(' ')}] wasm [${got}]`;
  }
  const hitOk = !js.crashed || !String(js.crashReason).includes(TOWER.name) || wa.crashHit === TOWER.name;
  const ok = !diff && !evDiff && hitOk;
  if (!ok) bad++;
  console.log(c.name.padEnd(18), String(frames).padStart(5), 'frames', ok ? 'bit-exact' : 'DIFF',
    `| js: ${js.crashed ? 'crash "' + js.crashReason + '"' : 'flying'} | wasm hit: ${wa.crashHit}`);
  if (diff) console.log('   ', diff);
  if (evDiff) console.log('   events', evDiff);
  wa.dispose();
}

// ---- route approaches over the real Istanbul terrain + city obstacles (generated assets, not in git)
const istDir = process.argv[3] ?? process.env.GOKYUZU_IST_ASSETS;
const data = (f) => JSON.parse(readFileSync(new URL(`data/ist/${f}`, ROOT), 'utf8'));
const istWorld = istDir ? loadIstWorld(istDir, data('runways.json')) : null;
if (istWorld) {
  console.log(`ist: ${istWorld.terrainTiles} terrain tiles, ${istWorld.obstacleTiles} obstacle tiles`);
  if (istWorld.terrainTiles !== 569 || istWorld.obstacleTiles !== 10) console.log('    (not the cache the expectations were taken from: branch checks may fail)');
  bad += await runIstRoutes(fdm, { world: istWorld, region: data('region.json') }, ROOT);
} else if (istDir) { console.log(`ist: no terrain/index.json in ${istDir}`); bad++; }   // asked for: fail
else console.log('ist: skipped (no assets/ist folder given)');
process.exit(bad ? 1 : 0);
