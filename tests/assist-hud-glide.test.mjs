// The landing panel of "Destekli uçuş" (src/ui/assist-hud.js) says what is true without engines: it glides, nothing holds a speed with the throttle.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PerspectiveCamera } from 'three';
import { setupPage } from './small-dom.mjs';
const page = setupPage({ store: { 'gokyuzu.settings': '{}' } });
globalThis.innerWidth = 1440; globalThis.innerHeight = 810;
const { createFixedWingModel } = await import('../src/flight/fixedwing.js');
const { HelicopterModel } = await import('../src/flight/helicopter.js');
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

// the arrow and the words show the same side, whichever way the aircraft flies and on whichever side of the runway (a turn of more than 100° goes
// toward the centreline, the long way round if need be: the arrow showed the short one)
{
  const bad = []; let frames = 0, long = 0;
  for (const id of ['f16', 'a320neo']) for (const beside of [-4000, 4000]) for (let k = 0; k < 12; k++) {
    patchSettings({ assist: true });
    const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, m = createFixedWingModel(spec, {}), layers = [], [rw, other] = world.runways.airports.find((a) => a.icao === 'LTFM').runways[0].ends;
    const L = Math.hypot(other.x - rw.x, other.z - rw.z), dx = (other.x - rw.x) / L, dz = (other.z - rw.z) / L, name = `${id}, ${beside} m beside, ${k * 30}°`;
    m.reset({ x: rw.x - dx * 9000 - dz * beside, z: rw.z - dz * 9000 + dx * beside, altitude: 900, heading: Math.atan2(dx, -dz) + k * Math.PI / 6 + 0.05, speed: 125 }, world, { gearDown: false, flapIndex: 0 });
    const input = { state: { pitch: 0, roll: 0, yaw: 0, throttle: m.throttle, brake: 0 }, setThrottle() {} }, hud = createAssistHud({ hud: { mode: 'full', mountLayer: (n) => layers.push(n), showMessage() {}, invalidateMinimap() {} }, input });
    hud.attach(m, { id, spec, name: id }); m.setAssist(true); for (let i = 0; i < 10; i++) m.step(DT, input.state, world);
    m.assist.requestApproach(world, ['LTFM ' + (rw.ident || rw.id || rw.name)]);
    const box = { children: layers.length ? layers : page.document.body.children }, t2 = find(box, 'gka-t2')[0], arrow = find(box, 'gka-app').at(-1).children[0]; let wrong = 0;   // (the panel's first child is the arrow)
    for (let i = 0; i < 40 * 60 && m.assist.app; i++) {
      m.step(DT, input.state, world); hud.update(DT, m, { view: 'chase' });
      const rot = Number(/rotate\((-?\d+)deg\)/.exec(arrow.style.transform || '')?.[1]), says = /^Sola/.test(t2.textContent) ? -1 : /^Sağa/.test(t2.textContent) ? 1 : 0; if (!says) continue;
      frames++; if (Math.abs(rot) > 100) long++; if (!(rot * says >= 0)) wrong++;
    }
    if (wrong) bad.push(`${name}: ${wrong} frames`);
  }
  assert.ok(frames > 20000 && long > 1000, `${frames} frames with a side, ${long} of them far round`);
  assert.deepEqual(bad, [], 'the arrow points to the side the words say');
  console.log(`PASS the arrow points to the side the words say (12 directions, both sides, 2 aircraft; ${frames} frames)`);
}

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

/** Is "İNİŞE GEÇ" offered `secs` into a level flight of this mission, with this step running? → { button, line }. trouble(m): what goes wrong before. */
async function offered(mission, objective = null, { id = 'f16', trouble = null, secs = 2 } = {}) {
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, heli = spec.category === 'helicopter', m = heli ? new HelicopterModel(spec, []) : createFixedWingModel(spec, {}), layers = [];
  m.reset({ x: 0, z: 0, altitude: 1500, heading: 0, speed: heli ? 40 : 150 }, world, { gearDown: false, flapIndex: 0 });
  shared.camera = new PerspectiveCamera(60, 16 / 9, 1, 60000);
  const input = { state: { pitch: 0, roll: 0, yaw: 0, throttle: heli ? 0.6 : m.throttle, brake: 0 }, setThrottle(v) { input.state.throttle = v; } };
  globalThis.__game = mission ? { mission: { mission, objective, phase: 'run' } } : null;
  const hud = createAssistHud({ hud: { mode: 'full', mountLayer: (n) => layers.push(n), showMessage() {}, invalidateMinimap() {} }, input });
  hud.attach(m, { id, spec, name: id }); m.setAssist?.(true); trouble?.(m);
  let line = '';
  for (let i = 0; i < secs * 60; i++) { m.step(DT, input.state, world); hud.update(DT, m, { view: 'chase' }); const c = find({ children: layers }, 'gka-cue')[0]; if (c?.classList.contains('on')) line = c.children[1].textContent; }
  globalThis.__game = null; assert.ok(!m.crashed && !m.onGround, 'still flying');
  return { button: find({ children: layers.length ? layers : page.document.body.children }, 'gka-btn')[0].classList.contains('on'), line };
}
const yes = async (...a) => (await offered(...a)).button, fly = { status: 'active' }, land = { status: 'active', lands: true }, M = { id: 'x' }, tribute = { id: 'x', tribute: { line: '' } }, holiday = { id: 'x', memory: { line: '' }, objectives: [{ type: 'gates' }] };
assert.ok(await yes(null) && await yes(M, land), 'in free flight, and in a mission whose step is a landing, it is offered');
assert.ok(!await yes(M, fly) && !await yes(M), 'a step that goes on in the air, and no step at all: not');
assert.ok(!await yes(tribute) && !await yes(tribute, land), 'a commemorative flight invites to nothing');
assert.ok(!await yes(holiday, fly) && await yes(holiday, land), 'a holiday\'s flight to a landing only if it has one');
// in trouble the way down is open, whatever the step
assert.ok(await yes(M, fly, { trouble: (m) => { m.fuel = 0; } }), 'no fuel, no thrust');
assert.ok(await yes(M, fly, { trouble: (m) => { m.fuel = m.spec.mass.fuelCapacity * 0.08; } }) && !await yes(M, fly, { trouble: (m) => { m.fuel = m.spec.mass.fuelCapacity * 0.2; } }), 'the last tenth of the fuel');
assert.ok(await yes(M, fly, { id: 'b737', trouble: (m) => m.failures.inject('engine', { index: 0 }) }) && !await yes(M, fly, { id: 'b737' }), 'one engine of two');
// a helicopter comes down anywhere: as it was, but for the steps that are all in the air
const aloft = { status: 'active', aloft: true };
assert.ok(!await yes(M, aloft, { id: 'uh60' }) && await yes(M, aloft, { id: 'uh60', trouble: (m) => { m.fuel = 20; } }), 'over the fire and at the hoist not, unless in trouble');
assert.ok(await yes(M, fly, { id: 'uh60' }) && await yes(M, null, { id: 'uh60' }) && !await yes(tribute, null, { id: 'uh60' }), 'a helicopter\'s missions are as before');
// nor does the line say so ("İnmek istediğinde: İNİŞE GEÇ", after 45 s in the air)
const free = await offered(null, null, { secs: 50 }), air = await offered(M, fly, { secs: 50 });
assert.match(free.line, /İNİŞE GEÇ/); assert.doesNotMatch(air.line, /İNİŞE GEÇ/);

// the missions' own steps: which of them end on the ground
{
  const { createObjective } = await import('../src/missions/objectives.js'), own = {};
  for (const p of ['combat/aims', 'air/steps', 'show/objectives']) Object.assign(own, (await import(`../src/missions/systems/${p}.js`)).objectives);
  const { loadMissionCatalog } = await import('../src/missions/catalog.js'), GROUND = new Set(['land', 'ditch', 'home']), wrong = [], seen = {};
  for (const map of ['sf', 'ist', 'tr']) { const cat = await loadMissionCatalog(map, read(`data/${map}/runways.json`));
    for (const def of cat.MISSIONS) { const b = cat.buildMission(def.id); if (b.aircraft === 'uh60') continue;
      seen[def.id] = b.objectives.map((o) => !!createObjective(o, { sys: {}, say() {}, score: {}, ends: [], bridges: cat.BRIDGES }, own).lands);
      b.objectives.forEach((o, i) => { if (seen[def.id][i] !== (GROUND.has(o.type) || (o.type === 'air-home' && !!o.land))) wrong.push(`${def.id} ${i}: ${o.type}`); }); } }
  assert.deepEqual(wrong, []); assert.deepEqual(seen['tr-nemrut'], [false, false], 'Nemrut: past the statues, round the summit, no landing'); assert.deepEqual(seen['tr-kapadokya'], [false, true], 'Kapadokya: the rings, then the landing');
  const R = (await import('../src/missions/systems/rescue/objectives.js')).objectives, air = Object.entries(R).filter(([, C]) => 'aloft' in C.prototype).map(([k]) => k).sort().join();
  assert.equal(air, 'drop,fill,find,hoist', 'the rescue steps that are all in the air');
  assert.ok(seen['tr-kim'].at(-1) || !(await loadMissionCatalog('tr', read('data/tr/runways.json'))).buildMission('tr-kim').objectives.at(-1).land, 'home from an alarm');
}
console.log('PASS "İNİŞE GEÇ" only where there is something to land for, or trouble');

/** Is he told how to take off, five seconds after he stands on the runway in this step? */
async function told(objective) {
  const spec = (await import('../src/aircraft/f16/spec.js')).default, m = createFixedWingModel(spec, {}), layers = [], [e, b] = world.runways.airports.find((a) => a.icao === 'LTFM').runways[0].ends, L = Math.hypot(b.x - e.x, b.z - e.z), dx = (b.x - e.x) / L, dz = (b.z - e.z) / L;
  m.reset({ x: e.x + 200 * dx, z: e.z + 200 * dz, heading: Math.atan2(dx, -dz), speed: 0 }, world, { gearDown: true, flapIndex: 1 });
  const input = { state: { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 1 }, setThrottle(v) { input.state.throttle = v; } };
  globalThis.__game = { mission: { mission: { id: 'x' }, objective, phase: 'run' } };
  const hud = createAssistHud({ hud: { mode: 'full', mountLayer: (n) => layers.push(n), showMessage() {}, invalidateMinimap() {} }, input });
  hud.attach(m, { id: 'f16', spec, name: 'f16' }); m.setAssist?.(true);
  for (let i = 0; i < 300; i++) { m.step(DT, input.state, world); hud.update(DT, m, { view: 'chase' }); }
  globalThis.__game = null;
  return find({ children: layers.length ? layers : page.document.body.children }, 'gka-cue')[0].classList.contains('on');
}
assert.ok(await told({}) && await told({ stay: false }) && !await told({ stay: true }), 'how to take off is told on the runway, but not to a pilot on alert before it rings');
console.log('PASS on alert nobody is told to take off before the bell');
process.exit(0);
