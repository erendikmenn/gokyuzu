// The landing panel of "Destekli uçuş" (src/ui/assist-hud.js) says what is true without engines: a fighter glides, nothing holds a speed with the throttle.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PerspectiveCamera } from 'three';
import { setupPage } from './small-dom.mjs';
const page = setupPage({ store: { 'gokyuzu.settings': '{}' } });
globalThis.innerWidth = 1440; globalThis.innerHeight = 810;
const { createFixedWingModel } = await import('../src/flight/fixedwing.js');
const { tasFromCas } = await import('../src/flight/fixedwing-atmosphere.js');
const { createAssistHud } = await import('../src/ui/assist-hud.js');
const { shared } = await import('../src/ui/shared.js');
const { patchSettings } = await import('../src/core/settings.js');
const read = (p) => JSON.parse(readFileSync(new URL('../' + p, import.meta.url), 'utf8')), DT = 1 / 60;
const world = { runways: read('data/ist/runways.json'), getGroundHeight: () => 30, isWater: () => false, isOnRunway: () => true, getObstacleHeight: () => -Infinity, hitTest: () => null };
const find = (n, c, out = []) => { for (const k of n.children || []) { if (String(k.className || '').split(' ').includes(c) || (k.classList && k.classList.contains(c))) out.push(k); find(k, c, out); } return out; };

/** Flies `s` seconds of an assisted landing; → every pair of lines shown, how often a minute they changed, was OTO GAZ up, were there gates. */
async function landing(id, dead, s = 150, wind = null, start = {}) {
  patchSettings({ assist: true });
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, m = createFixedWingModel(spec, {}), layers = [];
  const rw = world.runways.airports.find((a) => a.icao === 'LTFM').runways[0].ends[0], other = world.runways.airports.find((a) => a.icao === 'LTFM').runways[0].ends[1];
  const L = Math.hypot(other.x - rw.x, other.z - rw.z), dx = (other.x - rw.x) / L, dz = (other.z - rw.z) / L;
  if (wind) m.setWeather(wind);
  m.reset({ x: rw.x - dx * 9000 + dz * 2500, z: rw.z - dz * 9000 - dx * 2500, altitude: start.altitude || 1500, heading: Math.atan2(dx, -dz), speed: tasFromCas(130, 1500) }, world, { gearDown: false, flapIndex: 0 });
  const camera = new PerspectiveCamera(60, 16 / 9, 1, 60000); shared.camera = camera;
  const input = { state: { pitch: 0, roll: 0, yaw: 0, throttle: m.throttle, brake: 0 }, setThrottle(v) { input.state.throttle = v; } };
  const hud = createAssistHud({ hud: { mode: 'full', mountLayer: (n) => layers.push(n), showMessage() {}, invalidateMinimap() {} }, input });
  hud.attach(m, { id, spec, name: id }); m.setAssist?.(true);
  for (let i = 0; i < 30; i++) m.step(DT, input.state, world);
  if (dead) m.failures.inject(m.engines.length > 1 ? 'engineAll' : 'engine', { index: 0, restartable: false });
  assert.ok(m.assist.requestApproach(), `${id}: a runway is taken`);
  const box = { children: layers.length ? layers : page.document.body.children }, seen = new Set(); let auto = false, gates = false, line = '', changes = 0, frames = 0;
  const t2 = find(box, 'gka-t2')[0], t3 = find(box, 'gka-t3')[0], tag = find(box, 'gka-at')[0]; assert.ok(t2 && t3 && tag, 'the panel is there');
  for (let i = 0; i < s * 60 && !m.crashed && m.assist.app; i++) {
    m.step(DT, input.state, world); camera.position.copy(m.position).y += 20; camera.lookAt(rw.x, 30, rw.z); camera.updateMatrixWorld();
    hud.update(DT, m, { view: 'chase' });
    if (!m.onGround) { frames++; if (t2.textContent !== line) { line = t2.textContent; changes++; } }
    seen.add(`${t2.textContent} | ${/ kt \//.test(t3.textContent) ? 'hedef hız' : 'hız'}`); auto ||= tag.style.display !== 'none'; gates ||= !!find(box, 'gka-path').some((p) => p.children[0]?.getAttribute?.('d'));
  }
  return { seen: [...seen], perMin: changes / (frames / 3600), auto, gates, app: !!m.assist.app };
}
const a = await landing('f16', false), b = await landing('f16', true), c = await landing('b737', true, 40);
const gusts = []; for (const [id, seed, altitude] of [['f16', 1, 2500], ['f22', 2, 3000], ['nf5', 3, 3500], ['f35', 4, 2500], ['f4', 5, 4000], ['kaan', 6, 3000]]) gusts.push((await landing(id, true, 400, { windFromDeg: seed * 60, windKt: 22, gustKt: 32, turbulence: 0.5, seed }, { altitude })).perMin);
if (process.argv[2]) console.log(a, b, c, gusts);
assert.ok(a.auto && a.seen.some((x) => x.endsWith('hedef hız')), 'with an engine: OTO GAZ and the speed it holds, as before');
assert.ok(!b.auto && b.seen.every((x) => !x.endsWith('hedef hız')), 'a glide: neither');
assert.ok(b.seen.length && b.seen.every((x) => /(Sola dön|Sağa dön|Düz devam et|Hizadasın) · (süzülüşte|alçak|yüksek)/.test(x)), `a glide says where and how high: ${b.seen}`);
assert.ok(!c.auto, 'an airliner without engines: no OTO GAZ either');
assert.ok(gusts.reduce((x, y) => x + y) / gusts.length < 40, `the words of a glide in gusts stand still long enough to be read: ${gusts.map((x) => x.toFixed(1))} changes a minute`);
console.log('PASS the landing panel without engines');

// The gates of the approach stay frames in the sky: the one being flown through surrounds the camera, and its upper edge was a line across the whole screen.
const across = await (async () => {
  patchSettings({ assist: true });
  const spec = (await import('../src/aircraft/nf5/spec.js')).default, m = createFixedWingModel(spec, {}), layers = [];
  const ends = world.runways.airports.find((a) => a.icao === 'LTFM').runways[0].ends, L = Math.hypot(ends[1].x - ends[0].x, ends[1].z - ends[0].z), dx = (ends[1].x - ends[0].x) / L, dz = (ends[1].z - ends[0].z) / L;
  m.reset({ x: ends[0].x - dx * 9000, z: ends[0].z - dz * 9000, altitude: 560, heading: Math.atan2(dx, -dz), speed: tasFromCas(100, 560) }, world, { gearDown: true, flapIndex: 0 });
  const camera = new PerspectiveCamera(60, 16 / 9, 1, 60000), input = { state: { pitch: 0, roll: 0, yaw: 0, throttle: m.throttle, brake: 0 }, setThrottle(v) { input.state.throttle = v; } };
  shared.camera = camera;
  const hud = createAssistHud({ hud: { mode: 'full', mountLayer: (n) => layers.push(n), showMessage() {}, invalidateMinimap() {} }, input });
  hud.attach(m, { id: 'nf5', spec, name: 'nf5' }); m.setAssist?.(true); m.step(DT, input.state, world); assert.ok(m.assist.requestApproach());
  const box = { children: layers.length ? layers : page.document.body.children }; let lines = 0, gates = 0;
  for (let i = 0; i < 20 * 60 && m.assist.app && !m.onGround; i++) {
    m.step(DT, input.state, world);
    for (const back of [8, 22, 45]) {   // cockpit-near to far behind, looking along the final
      camera.position.set(m.position.x - dx * back, m.position.y + 5, m.position.z - dz * back); camera.lookAt(camera.position.x + dx * 1000, camera.position.y - 60, camera.position.z + dz * 1000); camera.updateMatrixWorld();
      hud.update(DT, m, { view: 'chase' });
      for (const g of (find(box, 'gka-path')[0]?.children[0]?.getAttribute('d') || '').split('M').filter(Boolean)) {
        const p = g.split('L').map((q) => q.split(' ').map(Number)); gates++;
        if (p.every(([x, y]) => x <= 0 || x >= 1440 || y <= 0 || y >= 810)) lines++;
      }
    }
  }
  return { lines, gates };
})();
if (process.argv[2]) console.log(across);
assert.ok(across.gates > 1000 && across.lines === 0, `no gate is drawn as a line across the screen: ${JSON.stringify(across)}`);
console.log('PASS the gate flown through draws no line across the screen');

/** Is "İNİŞE GEÇ" offered two seconds into a level flight of this mission? */
async function offered(mission, objective = null) {
  const spec = (await import('../src/aircraft/f16/spec.js')).default, m = createFixedWingModel(spec, {}), layers = [];
  m.reset({ x: 0, z: 0, altitude: 1500, heading: 0, speed: 150 }, world, { gearDown: false, flapIndex: 0 });
  shared.camera = new PerspectiveCamera(60, 16 / 9, 1, 60000);
  const input = { state: { pitch: 0, roll: 0, yaw: 0, throttle: m.throttle, brake: 0 }, setThrottle(v) { input.state.throttle = v; } };
  globalThis.__game = mission ? { mission: { mission, objective } } : null;
  const hud = createAssistHud({ hud: { mode: 'full', mountLayer: (n) => layers.push(n), showMessage() {}, invalidateMinimap() {} }, input });
  hud.attach(m, { id: 'f16', spec, name: 'f16' }); m.setAssist?.(true);
  for (let i = 0; i < 120; i++) { m.step(DT, input.state, world); hud.update(DT, m, { view: 'chase' }); }
  globalThis.__game = null;
  return find({ children: layers.length ? layers : page.document.body.children }, 'gka-btn')[0].classList.contains('on');
}
assert.ok(await offered(null) && await offered({ id: 'x' }), 'in free flight and in a mission the landing is offered');
assert.ok(!await offered({ id: 'x', tribute: { line: '' } }), 'a commemorative flight invites to nothing');
assert.ok(!await offered({ id: 'x', memory: { line: '' }, objectives: [{ type: 'gates' }] }) && await offered({ id: 'x', memory: { line: '' }, objectives: [{ type: 'land' }] }), 'a holiday\'s flight to a landing only if it has one');
assert.ok(!await offered({ id: 'x' }, { noLanding: true }) && await offered({ id: 'x' }, { noLanding: false }), 'nor in a step of a mission that calls a landing off, only on the way home');
console.log('PASS no invitation in a commemorative flight, nor in the middle of an interception');

/** Is he told how to take off, five seconds after he stands on the runway in this step? */
async function told(objective) {
  const spec = (await import('../src/aircraft/f16/spec.js')).default, m = createFixedWingModel(spec, {}), layers = [], [e, b] = world.runways.airports.find((a) => a.icao === 'LTFM').runways[0].ends, L = Math.hypot(b.x - e.x, b.z - e.z), dx = (b.x - e.x) / L, dz = (b.z - e.z) / L;
  m.reset({ x: e.x + 200 * dx, z: e.z + 200 * dz, heading: Math.atan2(dx, -dz), speed: 0 }, world, { gearDown: true, flapIndex: 1 });
  const input = { state: { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 1 }, setThrottle(v) { input.state.throttle = v; } };
  globalThis.__game = { mission: { mission: { id: 'x' }, objective } };
  const hud = createAssistHud({ hud: { mode: 'full', mountLayer: (n) => layers.push(n), showMessage() {}, invalidateMinimap() {} }, input });
  hud.attach(m, { id: 'f16', spec, name: 'f16' }); m.setAssist?.(true);
  for (let i = 0; i < 300; i++) { m.step(DT, input.state, world); hud.update(DT, m, { view: 'chase' }); }
  globalThis.__game = null;
  return find({ children: layers.length ? layers : page.document.body.children }, 'gka-cue')[0].classList.contains('on');
}
assert.ok(await told({}) && await told({ standby: false }) && !await told({ standby: true }), 'how to take off is told on the runway, but not to a pilot on alert before it rings');
console.log('PASS on alert nobody is told to take off before the bell');
process.exit(0);
