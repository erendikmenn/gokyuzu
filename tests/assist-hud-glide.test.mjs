// The landing panel of "Destekli uçuş" (src/ui/assist-hud.js) says what is true without engines: it glides, nothing holds a speed with the throttle.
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
const world = { runways: read('data/ist/runways.json'), ground: 30, getGroundHeight: () => world.ground, isWater: () => false, isOnRunway: () => true, getObstacleHeight: () => -Infinity, hitTest: () => null };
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
  world.ground = start.level ? m.assist.app.rw.elevation : 30;
  const box = { children: layers.length ? layers : page.document.body.children }, seen = new Set(); let auto = false, gates = false, line = '', changes = 0, frames = 0, down = 0; const told = [];
  const t2 = find(box, 'gka-t2')[0], t3 = find(box, 'gka-t3')[0], tag = find(box, 'gka-at')[0]; assert.ok(t2 && t3 && tag, 'the panel is there');
  for (let i = 0; i < s * 60 && !m.crashed && m.assist.app; i++) {
    m.step(DT, input.state, world); camera.position.copy(m.position).y += 20; camera.lookAt(rw.x, 30, rw.z); camera.updateMatrixWorld();
    hud.update(DT, m, { view: 'chase' });
    if (!m.onGround) { frames++; if (t2.textContent !== line) { line = t2.textContent; changes++; } }
    if (m.onGround) down ||= i / 60; else if (i % 60 === 0) { const [, n, u] = /≈([\d,]+) (dk|sn)/.exec(t3.textContent) || []; told.push([i / 60, parseFloat(String(n).replace(',', '.')) * (u === 'dk' ? 60 : 1)]); }
    seen.add(`${t2.textContent} | ${/ kt \//.test(t3.textContent) ? 'hedef hız' : 'hız'}`); auto ||= tag.style.display !== 'none'; gates ||= !!find(box, 'gka-path').some((p) => p.children[0]?.getAttribute?.('d'));
  }
  const off = down ? told.filter(([t]) => down - t > 10).map(([t, x]) => Math.abs(x - (down - t))).sort((x, y) => x - y) : [];   // (the time told against the time to the touchdown)
  return { seen: [...seen], down, off: off[off.length >> 1], offMost: off[Math.floor(off.length * 0.9)], perMin: changes / (frames / 3600), auto, gates, app: !!m.assist.app };
}
const a = await landing('f16', false), b = await landing('f16', true), c = await landing('b737', true), d = await landing('b737', false);
const gusts = []; for (const [id, seed, altitude] of [['f16', 1, 2500], ['f22', 2, 3000], ['nf5', 3, 3500], ['f35', 4, 2500], ['f4', 5, 4000], ['kaan', 6, 3000], ['a320neo', 7, 3000], ['b737', 8, 2500]]) gusts.push((await landing(id, true, 400, { windFromDeg: seed * 60, windKt: 22, gustKt: 32, turbulence: 0.5, seed }, { altitude })).perMin);
if (process.argv[2]) console.log(a, b, c, d, gusts);
for (const [id, on, out] of [['f16', a, b], ['b737', d, c]]) {
  assert.ok(on.auto && on.seen.some((x) => x.endsWith('hedef hız')), `${id}, with an engine: OTO GAZ and the speed it holds, as before`);
  assert.ok(!out.auto && out.seen.every((x) => !x.endsWith('hedef hız')), `${id}, a glide: neither`);
}
for (const [id, out] of [['f16', b], ['b737', c]]) assert.ok(out.seen.length && out.seen.every((x) => /(Sola dön|Sağa dön|Düz devam et|Hizadasın) · (süzülüşte|alçak|yüksek)/.test(x)) && !out.gates, `${id}, a glide says where and how high: ${out.seen}`);
assert.ok(gusts.reduce((x, y) => x + y) / gusts.length < 40, `the words of a glide in gusts stand still long enough to be read: ${gusts.map((x) => x.toFixed(1))} changes a minute`);
// far enough out and high enough that the way goes round: the time told is the time left, within 25 s half of the way
const long = [];
for (const [id, altitude] of [['f16', 3500], ['nf5', 3000], ['nf5', 4000], ['a320neo', 2500], ['a320neo', 3500], ['b737', 2500], ['b737', 3500]]) { const { down, off, offMost } = await landing(id, true, 700, undefined, { altitude, level: true }); long.push({ id, down, off, offMost }); }
if (process.argv[2]) console.log(long);
for (const r of long) assert.ok(r.down && r.off < 25 && r.offMost < 75, `${r.id}, a glide of ${r.down} s: the time told is ${r.off} s off at the median, ${r.offMost} s at the worst tenth`);
console.log('PASS the landing panel without engines');
process.exit(0);
