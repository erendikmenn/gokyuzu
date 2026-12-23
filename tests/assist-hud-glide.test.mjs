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

/** Flies `s` seconds of an assisted landing; → every pair of lines shown, was OTO GAZ up, were there gates. */
async function landing(id, dead, s = 150) {
  patchSettings({ assist: true });
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, m = createFixedWingModel(spec, {}), layers = [];
  const rw = world.runways.airports.find((a) => a.icao === 'LTFM').runways[0].ends[0], other = world.runways.airports.find((a) => a.icao === 'LTFM').runways[0].ends[1];
  const L = Math.hypot(other.x - rw.x, other.z - rw.z), dx = (other.x - rw.x) / L, dz = (other.z - rw.z) / L;
  m.reset({ x: rw.x - dx * 9000 + dz * 2500, z: rw.z - dz * 9000 - dx * 2500, altitude: 1500, heading: Math.atan2(dx, -dz), speed: tasFromCas(130, 1500) }, world, { gearDown: false, flapIndex: 0 });
  const camera = new PerspectiveCamera(60, 16 / 9, 1, 60000); shared.camera = camera;
  const input = { state: { pitch: 0, roll: 0, yaw: 0, throttle: m.throttle, brake: 0 }, setThrottle(v) { input.state.throttle = v; } };
  const hud = createAssistHud({ hud: { mode: 'full', mountLayer: (n) => layers.push(n), showMessage() {}, invalidateMinimap() {} }, input });
  hud.attach(m, { id, spec, name: id }); m.setAssist?.(true);
  for (let i = 0; i < 30; i++) m.step(DT, input.state, world);
  if (dead) for (const e of m.engines) e.failed = true;
  assert.ok(m.assist.requestApproach(), `${id}: a runway is taken`);
  const box = { children: layers.length ? layers : page.document.body.children }, seen = new Set(); let auto = false, gates = false;
  const t2 = find(box, 'gka-t2')[0], t3 = find(box, 'gka-t3')[0], tag = find(box, 'gka-at')[0]; assert.ok(t2 && t3 && tag, 'the panel is there');
  for (let i = 0; i < s * 60 && !m.crashed && m.assist.app; i++) {
    m.step(DT, input.state, world); camera.position.copy(m.position).y += 20; camera.lookAt(rw.x, 30, rw.z); camera.updateMatrixWorld();
    hud.update(DT, m, { view: 'chase' });
    seen.add(`${t2.textContent} | ${/ kt \//.test(t3.textContent) ? 'hedef hız' : 'hız'}`); auto ||= tag.style.display !== 'none'; gates ||= !!find(box, 'gka-path').some((p) => p.children[0]?.getAttribute?.('d'));
  }
  return { seen: [...seen], auto, gates, app: !!m.assist.app };
}
const a = await landing('f16', false), b = await landing('f16', true), c = await landing('b737', true, 40);
if (process.argv[2]) console.log(a, b, c);
assert.ok(a.auto && a.seen.some((x) => x.endsWith('hedef hız')), 'with an engine: OTO GAZ and the speed it holds, as before');
assert.ok(!b.auto && b.seen.every((x) => !x.endsWith('hedef hız')), 'a glide: neither');
assert.ok(b.seen.length && b.seen.every((x) => /(Sola dön|Sağa dön|Düz devam et|Hizadasın) · (süzülüşte|alçak|yüksek)/.test(x)), `a glide says where and how high: ${b.seen}`);
assert.ok(!c.auto, 'an airliner without engines: no OTO GAZ either');
console.log('PASS the landing panel without engines');
process.exit(0);
