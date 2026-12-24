// "İnişe geç" in a mission goes to the runway its step asks for (src/missions/wanted.js → src/flight/assist.js pickRunway), on every path to the
// flight model: the button of the assisted flight, the in-thread and the worker's command, the WASM core. Nothing else changes: free flight, "any",
// a step that asks for none, no engines, and an end that does not fit (short, closed, behind a hill, wind from behind) keep today's choice.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { setupPage } from './small-dom.mjs';
const page = setupPage({ store: { 'gokyuzu.settings': '{}' } });
globalThis.innerWidth = 1440; globalThis.innerHeight = 810;
globalThis.location = { ...globalThis.location, search: '?mbrief=0&telemetry=0' };      // (the missions begin without their briefing)
const { missing, trWorld, flyMission, RUNWAYS: TR } = await import('./tr-mission-flight.mjs');
const { createFixedWingModel } = await import('./fdm.mjs');
const { createFixedWingModel: jsModel } = await import('../src/flight/fixedwing.js');
const { pickRunway, landingEnds } = await import('../src/flight/assist.js');
const { runwayEnds } = await import('../src/flight/fixedwing-autopilot.js');
const { applyCommand } = await import('../src/sim/commands.js');
const { createInThreadHost } = await import('../src/sim/host.js');
const { wantedRunways, approachRunways, landingTarget } = await import('../src/missions/wanted.js');
const { createObjective } = await import('../src/missions/objectives.js');
const { resolveStart } = await import('../src/missions/util.js');
const { createAssistHud } = await import('../src/ui/assist-hud.js');
const { patchSettings } = await import('../src/core/settings.js');
const { createRoute } = await import('../src/nav/route.js');
const read = (p) => JSON.parse(readFileSync(new URL('../' + p, import.meta.url), 'utf8')), KT = 0.514444;
const SPECS = {}; for (const id of ['f16', 'a320neo', 'b737', 'kaan', 'nf5']) SPECS[id] = (await import(`../src/aircraft/${id}/spec.js`)).default;
const MAPS = { sf: read('data/sf/runways.json'), ist: read('data/ist/runways.json'), tr: TR };
const CATALOGS = { sf: await import('../src/missions/catalog.js'), ist: await import('../src/missions/ist/catalog.js'), tr: await import('../src/missions/tr/catalog.js') };
for (const [map, c] of Object.entries(CATALOGS)) c.useRunways?.(MAPS[map]);
const flat = (map, more = {}) => ({ runways: MAPS[map], getGroundHeight: () => 5, isWater: () => false, isOnRunway: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null, ...more });
const end = (map, name) => runwayEnds(MAPS[map]).find((e) => e.name === name);
let ran = 0; const ok = (name, yes, detail = '') => { ran++; assert.ok(yes, `${name}: ${detail}`); console.log(`PASS  ${name}${detail ? `  [${detail}]` : ''}`); };

// ---- what a step asks for ---------------------------------------------------------------------------------------------
{
  const ends = runwayEnds(MAPS.ist), of = (d, env = {}) => wantedRunways(createObjective({ type: 'land', ...d }, { ends, score: {}, ...env }));
  ok('a landing with runways: these, the marked one first', of({ runways: ['LTFJ 24R', 'LTFJ 06L'], target: 'LTFJ 06L' }).join() === 'LTFJ 06L,LTFJ 24R');
  const saw = of({ airports: ['LTFJ'], target: 'LTFJ 06L', exclude: ['LTFJ 24L'] });
  ok('… with an airport: every end of it but the closed ones', saw[0] === 'LTFJ 06L' && saw.length === ends.filter((e) => e.airport === 'LTFJ').length - 1 && saw.every((n) => n.startsWith('LTFJ')) && !saw.includes('LTFJ 24L'), saw.join());
  ok('… the marked one first, wherever the map has it', of({ airports: ['LTFJ'], target: 'LTFJ 24R' })[0] === 'LTFJ 24R');
  // the map ends 4 km east of Sabiha Gökçen: the way in to 24L and 24R lies outside the mission's area, whose edge ends it
  const bounds = read('data/ist/region.json').local, near = (d, env) => approachRunways(createObjective({ type: 'land', ...d }, { ends, score: {}, ...env }));
  ok('for the approach only ends with their way in inside the area; without one, or without an area, all', near({ airports: ['LTFJ'], target: 'LTFJ 24R' }, { bounds }).sort().join() === 'LTFJ 06L,LTFJ 06R'
    && near({ runways: ['LTFJ 24R'] }, { bounds }).join() === 'LTFJ 24R' && near({ airports: ['LTFJ'] }).length === 4 && near({ airports: ['LTBA'] }, { bounds }).length === 2 && near({ any: true }, { bounds }) === null);
  // the way drawn on the map leads to one of two parallels: from far out to that one, near the field as before (one may be on the other's final)
  const tr = runwayEnds(MAPS.tr), r = createRoute(), at = (e, d) => ({ x: e.x - e.dx * d, z: e.z - e.dz * d });
  const to = (name, p) => { if (name) r.setApproach(tr.find((e) => e.name === name), 'airliner'); else r.clear(); return approachRunways(createObjective({ type: 'land', airports: ['LTAC'] }, { ends: tr, score: {} }), r, p).join(); };
  const l = end('tr', 'LTAC 03L'), west = { x: l.x - 300000, z: l.z - 60000 }, all4 = to(null, west), but = (way, keep) => all4.split(',').filter((n) => !n.startsWith(`LTAC ${way}`) || n === keep).join();
  const pick = (names) => pickRunway(MAPS.tr, west.x, west.z, 1.4, { want: names.split(',') }).name;
  ok('the route on the map leads to LTAC 03R: from far out not to a parallel of it, but to the other ends still', to('LTAC 03R', west) === but('03', 'LTAC 03R') && to('LTAC 21L', west) === but('21', 'LTAC 21L')
    && to('LTAC 03R', west).includes('LTAC 21') && pick(all4) === 'LTAC 03L' && pick(to('LTAC 03R', west)) === 'LTAC 03R', `${all4} → ${to('LTAC 03R', west)}, ${pick(all4)} → ${pick(to('LTAC 03R', west))}`);
  ok('… near the field, on the final of 03L, or without a position, all; a route to another field changes nothing', [to('LTAC 03R', at(l, 12000)), to('LTAC 03R', null), to('LTFM 16R', west)].every((n) => n === all4));
  const step = (def, more = {}) => ({ status: 'active', lands: true, def, env: { ends, sys: { combat: { home: { airport: 'LTBA' } }, air: { home: end('ist', 'LTFJ 06L') } } }, ...more });
  ok('the way home: the base, and the field at home', wantedRunways(step({ type: 'home' })).every((n) => n.startsWith('LTBA')) && wantedRunways(step({ type: 'air-home', land: true })).every((n) => n.startsWith('LTFJ')));
  ok('a watch: its present step', wantedRunways({ status: 'active', lands: true, def: {}, cur: step({ type: 'home' }) }).length > 1);
  ok('"any", no runway named, a step in the air, one that is over, no step: none', [of({ any: true, target: 'LTFJ 06L' }), of({}), wantedRunways(step({ type: 'home' }, { lands: false })), wantedRunways(step({ type: 'home' }, { status: 'done' })), wantedRunways(null)].every((x) => x === null));
}

// ---- every mission, sixty days: from its start and from beside it, whatever way the aircraft looks ---------------------
{
  const days = Array.from({ length: 60 }, (_, i) => new Date(Date.UTC(2026, 11, 24) + i * 6 * 864e5).toISOString().slice(0, 10).replace(/-/g, ''));
  let asked = 0, before = 0; const wrong = [], seen = new Set();
  for (const [map, c] of Object.entries(CATALOGS)) { const ends = runwayEnds(MAPS[map]); for (const { id } of c.MISSIONS) for (const day of days) {
    const m = c.buildMission(id, day), F = SPECS[m.aircraft] ||= (await import(`../src/aircraft/${m.aircraft}/spec.js`)).default; if (F.category === 'helicopter') break;
    const s = resolveStart(m.start, ends), opt = { gate: F.category === 'fighter' ? 5500 : 7000, minLength: F.category === 'fighter' ? 1400 : 1600 };
    for (const d of m.objectives) if (d.type === 'land') {
      const want = wantedRunways(createObjective(d, { ends, score: {} })), w = m.weather, wind = w?.windKt ? { wx: -Math.sin(w.windFromDeg * Math.PI / 180) * w.windKt * KT, wz: Math.cos(w.windFromDeg * Math.PI / 180) * w.windKt * KT } : null;
      for (const [dx, dz, turn] of [[0, 0, 0], [3000, -2000, 2], [-3000, 2000, -2]]) {
        const old = pickRunway(MAPS[map], s.x + dx, s.z + dz, s.heading + turn, opt), now = pickRunway(MAPS[map], s.x + dx, s.z + dz, s.heading + turn, { ...opt, want, wind });
        if (!want) { assert.equal(now, old, id); continue; }
        asked++; seen.add(id); if (want.includes(old.name)) before++; if (!want.includes(now.name)) wrong.push(`${id} ${day} ${now.name}`);
      }
    }
  } }
  ok('every mission that asks for a runway or an airport gets it on every day', asked > 2500 && !wrong.length && seen.size >= 14, `${asked} times in ${seen.size} missions; the nearest one was right ${before} times${wrong.length ? '; WRONG ' + wrong.slice(0, 5) : ''}`);
}

// ---- the picker: what does not fit, and what must not change ------------------------------------------------------------
{
  const R = MAPS.sf, oak = ['KOAK 30', 'KOAK 12'], at = [2000, 3000, Math.PI / 2], pick = (want, more = {}) => pickRunway(R, ...at, { want, ...more })?.name, near = pick(null);
  const wind = (from, kt) => ({ wx: -Math.sin(from * Math.PI / 180) * kt * KT, wz: Math.cos(from * Math.PI / 180) * kt * KT });
  ok('the far field asked for, not the near one', near.startsWith('KSFO') && pick(oak).startsWith('KOAK'), `${near} → ${pick(oak)}`);
  ok('of its two ends the one without the wind from behind', pick(oak, { wind: wind(300, 14) }) === 'KOAK 30' && pick(oak, { wind: wind(120, 14) }) === 'KOAK 12');
  ok('9 kt from behind are nothing, 11 kt are too much: today\'s choice', pick(['KOAK 30'], { wind: wind(end('sf', 'KOAK 30').course * 180 / Math.PI + 180, 9) }) === 'KOAK 30' && pick(['KOAK 30'], { wind: wind(end('sf', 'KOAK 30').course * 180 / Math.PI + 180, 11) }) === near);
  ok('too short, a name the map does not have, a hill before it: today\'s choice', pick(oak, { minLength: 9000 }) === undefined && pick(['KOAK 99']) === near
    && pick(['KOAK 30'], { world: { getGroundHeight: (x, z) => { const e = end('sf', 'KOAK 30'), d = -((x - e.x) * e.dx + (z - e.z) * e.dz); return d > 5000 && d < 6000 && Math.abs((x - e.x) * -e.dz + (z - e.z) * e.dx) < 500 ? 900 : 0; } } }) === near);
  const s = end('sf', 'KSFO 28L'), on = [s.x - s.dx * 8000, s.z - s.dz * 8000, s.course];
  ok('already on the final of one that is asked for: this one', pickRunway(R, ...on, { want: ['KSFO 10L', 'KSFO 28R', 'KSFO 28L'] }).name === 'KSFO 28L' && pickRunway(R, ...on, { want: oak }).name.startsWith('KOAK'));
  let seed = 7; const rnd = () => ((seed = (seed * 48271) % 2147483647) - 1) / 2147483646; let same = 0;
  for (const map of ['sf', 'ist', 'tr']) for (let i = 0; i < 300; i++) { const E = landingEnds(MAPS[map], 1600), e = E[Math.floor(rnd() * E.length)], p = [e.x + (rnd() - 0.5) * 60000, e.z + (rnd() - 0.5) * 60000, rnd() * 6.28]; if (pickRunway(MAPS[map], ...p, { want: null, wind: wind(rnd() * 360, 30) }) === pickRunway(MAPS[map], ...p, {})) same++; }
  ok('asked for nothing: the choice of before, in any wind', same === 900);
}

// ---- the button, and the ways to the model ------------------------------------------------------------------------------
{
  patchSettings({ assist: true });
  const world = flat('sf'), start = { x: 2000, z: 3000, heading: Math.PI / 2, altitude: 700, speed: 110 }, idle = { pitch: 0, roll: 0, yaw: 0, throttle: 0.5, brake: 0 };
  const ready = (make = createFixedWingModel, id = 'f16') => { const f = make(SPECS[id], {}); f.reset(start, world, { approach: false, gearDown: false }); f.setAssist(true); for (let i = 0; i < 30; i++) f.step(1 / 60, idle, world); return f; };
  const objective = createObjective({ type: 'land', airports: ['KOAK'], target: 'KOAK 30' }, { ends: runwayEnds(MAPS.sf), score: {} });
  const texts = [], said = [];
  const press = (f, mission, route = null) => {
    const layers = [], find = (n, c) => { for (const k of n.children || []) { if (String(k.className || '').split(' ').includes(c)) return k; const q = find(k, c); if (q) return q; } return null; };
    const hud = createAssistHud({ hud: { mode: 'full', mountLayer: (n) => layers.push(n), showMessage: (m) => said.push(m), invalidateMinimap() {} }, input: { state: idle, setThrottle() {} } });
    globalThis.__game = { mission }; hud.attach(f, { id: 'f16', spec: SPECS.f16, name: 'f16' });
    const btn = find({ children: layers.length ? layers : page.document.body.children }, 'gka-btn'); assert.ok(btn, 'the button is there');
    if (route) { f.setRoute(route); for (let i = 0; i < 3; i++) { f.step(1 / 60, idle, world); hud.update(1 / 60, f, { view: 'chase' }); } texts.push(btn.textContent); }
    hud.requestApproach(); const name = f.assist.app?.name; delete globalThis.__game; return name;
  };
  const free = press(ready(), null), any = createObjective({ type: 'land', any: true, target: 'KOAK 30' }, { ends: runwayEnds(MAPS.sf), score: {} });
  const run = (o, phase = 'run') => ({ phase, mission: { id: 'x', objectives: [] }, objective: o });
  ok('the button: free flight and "any" the nearest, the mission its own field', free.startsWith('KSFO') && press(ready(), run(any)) === free && press(ready(), run(objective, 'brief')) === free && press(ready(), run(objective)).startsWith('KOAK'), free);
  {
    const route = () => { const r = createRoute(); r.add(9000, 3000, { alt: 700 }); r.setApproach(end('sf', 'KSFO 28R'), 'fighter'); return r; };
    press(ready(), null, route()); press(ready(), run(any), route()); press(ready(), run(objective), route());
    ok('… and what it says then', said.at(-3).startsWith('Yakın pist: ') && said.at(-2) === said.at(-3) && said.at(-1).startsWith('İnişe geçiliyor: ') && !/Yakın/.test(said.at(-1)), said.slice(-3).join(' | '));
    ok('with a route its words: the near runway, and "İNİŞE GEÇ" where the mission\'s own is flown to', texts.join() === 'YAKIN PİSTE İN,YAKIN PİSTE İN,İNİŞE GEÇ', texts.join());
  }
  {
    const e = end('sf', 'KOAK 30'), edge = { minX: -1e6, maxX: 1e6, minZ: -1e6, maxZ: 1e6 }, gx = e.x - e.dx * 7000, gz = e.z - e.dz * 7000; if (Math.abs(e.dx) > Math.abs(e.dz)) edge[e.dx < 0 ? 'maxX' : 'minX'] = gx - Math.sign(gx - e.x) * 500; else edge[e.dz < 0 ? 'maxZ' : 'minZ'] = gz - Math.sign(gz - e.z) * 500;
    const cut = createObjective({ type: 'land', runways: ['KOAK 30', 'KSFO 28L'], target: 'KOAK 30' }, { ends: runwayEnds(MAPS.sf), score: {}, bounds: edge }), all = createObjective({ type: 'land', runways: ['KOAK 30'], target: 'KOAK 30' }, { ends: runwayEnds(MAPS.sf), score: {}, bounds: edge });
    ok('the button leaves out an end whose way in crosses the edge of the mission\'s area', press(ready(), run(cut)) === 'KSFO 28L' && press(ready(), run(all)) === 'KOAK 30');
  }
  const want = wantedRunways(objective), names = [];
  { const f = ready(); applyCommand(f, 'assistApproach', structuredClone([true, want]), {}); names.push(f.assist.app.name); }     // (the worker: its message is a copy)
  { const f = ready(), v = createInThreadHost({ world }).attach(f); v.assist.requestApproach(undefined, want); names.push(f.assist.app.name, v.assist.app.name); }
  ok('the worker\'s command and the mirror of the split', names.every((n) => n.startsWith('KOAK')) && new Set(names).size === 1, names.join());
  for (const id of ['f16', 'a320neo']) {
    const dead = [null, want].map((w) => { const f = ready(createFixedWingModel, id); f.failures.inject('engineAll', { restartable: false }); f.step(1 / 60, idle, world); f.assist.requestApproach(world, w); return f.assist.app?.name; });
    ok(`${id} without engines: the mission does not change the choice`, dead[0] === dead[1] && !!dead[0], dead.join(' / '));
  }
  const wasm = process.env.GK_FDM_WASM || fileURLToPath(new URL('../rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm', import.meta.url));
  if (existsSync(wasm)) {
    const { loadFdmWasm } = await import('../rust/gokyuzu-wasm/js/fdm-wasm.mjs'), { createWasmFixedWing } = await import('../src/flight/wasm-model.js'), core = await loadFdmWasm(readFileSync(wasm)), pairs = [];
    for (const [id, w, from] of [['f16', want, 300], ['f16', want, 120], ['a320neo', want, 300], ['b737', ['KSFO 19L', 'KSFO 99'], 200], ['kaan', null, 0], ['f16', ['KOAK 30'], 120]]) for (const cut of [false, true]) {
      const [a, b] = [jsModel, (s, o) => createWasmFixedWing(core, s, o)].map((make) => { const f = ready(make, id); f.setWeather({ windFromDeg: from, windKt: 14 }); if (cut) f.failures.inject('engineAll', { restartable: false }); for (let i = 0; i < 3; i++) f.step(1 / 60, idle, world); f.assist.requestApproach(world, w); for (let i = 0; i < 600; i++) f.step(1 / 60, idle, world); return [f.assist.app?.name, ...f.position.toArray(), f.heading].join(); });
      pairs.push(a === b ? '' : `${id} ${a} / ${b}`);
    }
    ok('the WASM core picks the same end and flies the same way, bit for bit', pairs.every((x) => !x), pairs.filter(Boolean).join('; '));
  } else console.log('SKIP  the WASM core: no build');
}

// ---- the field asked for is far away, a ridge in between: over it, the height kept until 3° lead down, the gear and the flaps not before the field ----
for (const id of ['f16', 'a320neo']) {
  const e = end('sf', 'KOAK 30'), side = (x, z) => (x - e.x) * -e.dz + (z - e.z) * e.dx, ridge = (x, z) => { const d = Math.abs(side(x, z)); return d > 20000 && d < 23000 ? 1000 : 5; }, world = flat('sf', { getGroundHeight: ridge });
  const f = createFixedWingModel(SPECS[id], {}), KT0 = id === 'f16' ? 300 : 230; let over = Infinity, gearAt = 0, flapAt = 0, high = 0;
  f.reset({ x: e.x - e.dz * 50000 - e.dx * 4000, z: e.z + e.dx * 50000 - e.dz * 4000, heading: Math.atan2(-e.dx, e.dz) + Math.PI / 2, altitude: 700, speed: KT0 * KT }, world, { gearDown: false, flapIndex: 0, approach: false }); f.setAssist(true);
  const inp = { pitch: 0, roll: 0, yaw: 0, throttle: f.pendingThrottle ?? 0.5, brake: 0 }; f.step(1 / 60, inp, world); f.assist.requestApproach(world, ['KOAK 30']);
  for (let t = 0; t < 900 && !f.crashed && !f.onGround; t += 1 / 60) {
    f.step(1 / 60, inp, world); const p = f.position, d = Math.hypot(p.x - e.x, p.z - e.z);
    if (ridge(p.x, p.z) > 100) over = Math.min(over, p.y - 1000); if (f.gearHandleDown) gearAt ||= d; if (f.flapsIndex > 0) flapAt ||= d; if (d > 30000) high = Math.max(high, 700 - p.y);
  }
  ok(`${id}: the field asked for 50 km away behind a ridge of 1,000 m`, !f.crashed && f.onGround && Math.abs(side(f.position.x, f.position.z)) < 20 && over > 80 && gearAt > 0 && gearAt < 21000 && flapAt < 25000 && (id === 'f16' || flapAt > 0) && high < 40,
    `${over.toFixed(0)} m over it, gear ${(gearAt / 1000).toFixed(0)} km and flaps ${(flapAt / 1000).toFixed(0)} km from the field${f.crashed ? `, CRASHED ${f.crashReason}` : ''}, down ${side(f.position.x, f.position.z).toFixed(1)} m from the middle`);
  f.dispose?.();
}

// ---- the field asked for lies far to the side: straight to its final, once, without turning out and in again on the way ----
{
  const e = end('sf', 'KOAK 30'), world = flat('sf', { getGroundHeight: () => e.elevation }), bad = []; let n = 0, worst = 0;
  for (const id of ['a320neo', 'f16']) for (const [along, side] of [[8, 25], [20, -60], [10, 150], [-40, -70]]) {
    const f = createFixedWingModel(SPECS[id], {}), inp = { pitch: 0, roll: 0, yaw: 0, throttle: 0.5, brake: 0 }, stages = []; let way = 0;
    f.reset({ x: e.aimX - (e.dx * along + e.dz * side) * 1000, z: e.aimZ + (e.dx * side - e.dz * along) * 1000, heading: e.course + (side > 0 ? -1.5 : 1.5), altitude: 1500, speed: 230 * KT }, world, { gearDown: false, flapIndex: 0, approach: false });
    f.setAssist(true); f.step(1 / 60, inp, world); f.assist.requestApproach(world, ['KOAK 30']);
    for (let t = 0; t < 2400 && !f.crashed && !f.onGround; t += 1 / 60) { f.step(1 / 60, inp, world); way += f.groundSpeed / 60000; const s = f.assist.app?.stage; if (s && s !== stages.at(-1)) stages.push(s); }
    const more = way - Math.hypot(along, side); n++; worst = Math.max(worst, more);
    // (from behind the runway it goes out first; more than one 'in' would be a turn back)
    if (f.crashed || !f.onGround || f.assist.app?.name !== 'KOAK 30' || stages.filter((s) => s === 'in').length !== 1 || more > 20) bad.push(`${id} ${along}/${side} km: ${stages.join(' ')}, ${more.toFixed(0)} km more${f.crashed ? `, CRASHED ${f.crashReason}` : ''}`);
    f.dispose?.();
  }
  ok('a field 25 to 150 km to the side: one way in, no turning out and in again', !bad.length, bad.join('; ') || `${n} flights, at most ${worst.toFixed(0)} km more than the straight line`);
}
// ---- joined far out: a ridge in the glide path beyond the 10 km that finalClear knows (Çiğli 35 has one 21 km out) ----------------------
for (const id of ['f16', 'a320neo']) {
  const e = end('sf', 'KOAK 30'), out = (x, z) => -((x - e.x) * e.dx + (z - e.z) * e.dz), path = (d) => e.elevation + (d + 300) * e.gsTan, top = path(21000) - 40;
  const ridge = (x, z) => { const d = out(x, z); return d > 20500 && d < 21500 ? top : 5; }, world = flat('sf', { getGroundHeight: ridge }), f = createFixedWingModel(SPECS[id], {}); let over = Infinity;
  f.reset({ x: e.x - e.dx * 34000 - e.dz * 200, z: e.z - e.dz * 34000 + e.dx * 200, heading: e.course, altitude: path(34000) - 300, speed: (id === 'f16' ? 300 : 230) * KT }, world, { gearDown: false, flapIndex: 0, approach: false }); f.setAssist(true);
  const inp = { pitch: 0, roll: 0, yaw: 0, throttle: f.pendingThrottle ?? 0.5, brake: 0 }; f.step(1 / 60, inp, world); f.assist.requestApproach(world, ['KOAK 30']); const via = f.assist.app?.name;
  for (let t = 0; t < 900 && !f.crashed && !f.onGround; t += 1 / 60) { f.step(1 / 60, inp, world); if (ridge(f.position.x, f.position.z) > 100) over = Math.min(over, f.position.y - top); }
  ok(`${id}: on the final 34 km out, a ridge 40 m under the glide path at 21 km: well over it, and down`, via === 'KOAK 30' && !f.crashed && f.onGround && over > 100, `${over.toFixed(0)} m over it${f.crashed ? `, CRASHED ${f.crashReason}` : ''}`);
  f.dispose?.();
}

// ---- the field asked for lies far to the side: straight to its final, once, without turning out and in again on the way ----
{
  const e = end('sf', 'KOAK 30'), world = flat('sf', { getGroundHeight: () => e.elevation }), bad = []; let n = 0, worst = 0;
  for (const id of ['a320neo', 'f16']) for (const [along, side] of [[8, 25], [20, -60], [10, 150], [-40, -70]]) {
    const f = createFixedWingModel(SPECS[id], {}), inp = { pitch: 0, roll: 0, yaw: 0, throttle: 0.5, brake: 0 }, stages = []; let way = 0;
    f.reset({ x: e.aimX - (e.dx * along + e.dz * side) * 1000, z: e.aimZ + (e.dx * side - e.dz * along) * 1000, heading: e.course + (side > 0 ? -1.5 : 1.5), altitude: 1500, speed: 230 * KT }, world, { gearDown: false, flapIndex: 0, approach: false });
    f.setAssist(true); f.step(1 / 60, inp, world); f.assist.requestApproach(world, ['KOAK 30']);
    for (let t = 0; t < 2400 && !f.crashed && !f.onGround; t += 1 / 60) { f.step(1 / 60, inp, world); way += f.groundSpeed / 60000; const s = f.assist.app?.stage; if (s && s !== stages.at(-1)) stages.push(s); }
    const more = way - Math.hypot(along, side); n++; worst = Math.max(worst, more);
    // (from behind the runway it goes out first; more than one 'in' would be a turn back; 28 km as FAR.aim, not 16, was 24 km more)
    if (f.crashed || !f.onGround || f.assist.app?.name !== 'KOAK 30' || stages.filter((s) => s === 'in').length !== 1 || more > 20) bad.push(`${id} ${along}/${side} km: ${stages.join(' ')}, ${more.toFixed(0)} km more${f.crashed ? `, CRASHED ${f.crashReason}` : ''}`);
    f.dispose?.();
  }
  ok('a field 25 to 150 km to the side: one way in, no turning out and in again', !bad.length, bad.join('; ') || `${n} flights, at most ${worst.toFixed(0)} km more than the straight line`);
}

// ---- from far above: the height goes on a loop beside the final, not in a go-around over the runway (40 of 40 did that before) ----------
{
  const e = end('sf', 'KOAK 30'), bad = []; let n = 0, slowest = 0, furthest = 0;
  for (const id of ['a320neo', 'f16']) for (const want of [null, ['KOAK 30']]) for (const [along, side, turn, high] of [[12, 0, 0, 6000], [9, 0, 0, 2500], [30, -8, 0.4, 9000], [-10, 6, 1.4, 4500]]) {
    const runways = want ? MAPS.sf : { airports: [MAPS.sf.airports.find((a) => a.icao === 'KOAK')] }, world = flat('sf', { runways }), f = createFixedWingModel(SPECS[id], {}), inp = { pitch: 0, roll: 0, yaw: 0, throttle: 0.5, brake: 0 }; let round = 0, far = 0, t = 0;
    f.reset({ x: e.aimX - (e.dx * along + e.dz * side) * 1000, z: e.aimZ + (e.dx * side - e.dz * along) * 1000, heading: e.course + turn, altitude: high, speed: 250 * KT }, world, { gearDown: false, flapIndex: 0, approach: false });
    f.setAssist(true); f.on('assist', (x) => { if (x.type === 'goAround') round++; }); f.step(1 / 60, inp, world); f.assist.requestApproach(world, want);
    for (; t < 1500 && !f.crashed && !f.onGround; t += 1 / 60) { f.step(1 / 60, inp, world); far = Math.max(far, Math.hypot(f.position.x - e.x, f.position.z - e.z) / 1000); }
    n++; slowest = Math.max(slowest, t); furthest = Math.max(furthest, far - Math.hypot(along, side));
    if (f.crashed || !f.onGround || round || far > Math.max(24, Math.hypot(along, side) + 8)) bad.push(`${id} ${want ? 'mission, ' : ''}${along}/${side} km, ${high} m up: ${round} go-arounds, ${far.toFixed(0)} km from the field${f.crashed ? `, CRASHED ${f.crashReason}` : f.onGround ? '' : ', not down'}`);
    f.dispose?.();
  }
  ok('from 2.5 to 9 km up: down without a go-around, near the field', !bad.length, bad.join('; ') || `${n} flights, ${slowest.toFixed(0)} s at most, at most ${furthest.toFixed(0)} km further out than they began`);
}

// … it turns in only from 7 km out (from 5.5 km it reached the final 300 m beside it and went around), and high ground under the final (Siirt's 24) is no
// approach gone wrong: less than 90 m over it and still beside the line it changed between "go around" and "final" at every step for 8 s
{
  const e = end('sf', 'KOAK 30'), bad = []; let n = 0, first = 1e9;
  for (const id of ['a320neo', 'f16', 'nf5']) for (const [along, side, turn, high] of [[3, 0, 0, 5000], [5, 1, 1, 7000], [2, -3, 2, 8000], [4, 2, -1, 3500], [6, 0, 3, 6000], [1, 1, 0.5, 9000]]) {
    const world = flat('sf', { runways: { airports: [MAPS.sf.airports.find((a) => a.icao === 'KOAK')] } }), f = createFixedWingModel(SPECS[id], {}), inp = { pitch: 0, roll: 0, yaw: 0, throttle: 0.5, brake: 0 }; let was = null, near = 1e9, round = 0, name = '';
    f.reset({ x: e.aimX - (e.dx * along + e.dz * side) * 1000, z: e.aimZ + (e.dx * side - e.dz * along) * 1000, heading: e.course + turn, altitude: high, speed: 250 * KT }, world, { gearDown: false, flapIndex: 0, approach: false });
    f.setAssist(true); f.on('assist', (x) => { if (x.type === 'goAround') round++; }); f.step(1 / 60, inp, world); f.assist.requestApproach(world, null);
    for (let t = 0; t < 1500 && !f.crashed && !f.onGround; t += 1 / 60) { f.step(1 / 60, inp, world); const a = f.assist.app; if (a) { name = a.name; if (was?.stage === 'out' && was.high && a.stage === 'in') near = Math.min(near, a.along); was = { stage: a.stage, high: a.high }; } }
    n++; first = Math.min(first, near); if (f.crashed || !f.onGround || round || near < 7000) bad.push(`${id} ${along}/${side} km, ${high} m up, ${name}: in from ${near.toFixed(0)} m, ${round} go-arounds${f.crashed ? `, CRASHED ${f.crashReason}` : f.onGround ? '' : ', not down'}`);
    f.dispose?.();
  }
  ok('too high near the field: out to 7 km at least before it turns in', !bad.length && first < 9000, bad.join('; ') || `${n} flights, from ${first.toFixed(0)} m`);
  const path = (d) => e.elevation + (d + 300) * e.gsTan, out = (x, z) => -((x - e.x) * e.dx + (z - e.z) * e.dz), hill = (x, z) => { const d = out(x, z); return d > 4000 && d < 7500 ? path(d) - 80 : 5; }, wrong = [];
  for (const id of ['a320neo', 'f16', 'nf5']) for (const side of [-1, 1]) {
    const world = flat('sf', { getGroundHeight: hill }), f = createFixedWingModel(SPECS[id], {}), inp = { pitch: 0, roll: 0, yaw: 0, throttle: 0.5, brake: 0 }; let round = 0, beside = 0;
    f.reset({ x: e.x - e.dx * 7000 - e.dz * 270 * side, z: e.z - e.dz * 7000 + e.dx * 270 * side, heading: e.course, altitude: path(7000), speed: (id === 'a320neo' ? 170 : 220) * KT }, world, { gearDown: false, flapIndex: 0, approach: false });
    f.setAssist(true); f.on('assist', (x) => { if (x.type === 'goAround') round++; }); f.step(1 / 60, inp, world); f.assist.requestApproach(world, ['KOAK 30']);
    for (let t = 0; t < 900 && !f.crashed && !f.onGround; t += 1 / 60) { f.step(1 / 60, inp, world); if (f.agl < 90 && f.assist.app?.stage === 'final' && f.assist.app.along > 3000) beside = Math.max(beside, Math.abs((f.position.x - e.x) * -e.dz + (f.position.z - e.z) * e.dx)); }
    if (f.crashed || !f.onGround || round || beside < 90) wrong.push(`${id} ${side}: ${round} go-arounds, ${beside.toFixed(0)} m beside it over the hill${f.crashed ? `, CRASHED ${f.crashReason}` : f.onGround ? '' : ', not down'}`);
    f.dispose?.();
  }
  ok('high ground close under the final far out, still beside the line: on to the runway, no go-around', !wrong.length, wrong.join('; ') || '6 flights');
}

// ---- turned onto the final late, a wind across it: on the centreline well before the runway (up to 28 m beside it at 150 m, 4 m at the touchdown before) ----
{
  const e = end('sf', 'KOAK 30'), world = flat('sf'), bad = []; let n = 0, low = 0, down = 0;
  for (const id of ['a320neo', 'b737', 'f16', 'kaan']) for (const [side, from] of [[3, 90], [3, -90], [-3, 90], [-3, 0]]) {
    const f = createFixedWingModel(SPECS[id], {}), inp = { pitch: 0, roll: 0, yaw: 0, throttle: 0.5, brake: 0 }; let at150 = null, py = Infinity;
    f.reset({ x: e.aimX - (e.dx * 9 + e.dz * side) * 1000, z: e.aimZ + (e.dx * side - e.dz * 9) * 1000, heading: e.course - Math.sign(side) * 1.2, altitude: e.elevation + 480, speed: 165 * KT }, world, { gearDown: true, flapIndex: 3, approach: true });
    if (from) f.setWeather({ windFromDeg: ((e.course * 180 / Math.PI + from) % 360 + 360) % 360, windKt: 22, gustKt: 0, turbulence: 0, seed: 7 });
    f.setAssist(true); f.step(1 / 60, inp, world); f.assist.requestApproach(world, ['KOAK 30']);
    for (let t = 0; t < 600 && !f.crashed && !f.onGround; t += 1 / 60) { f.step(1 / 60, inp, world); const y = f.position.y - e.elevation; if (at150 === null && py > 150 && y <= 150) at150 = Math.abs(f.assist.app.lateral); py = y; }
    const td = Math.abs((f.position.x - e.x) * -e.dz + (f.position.z - e.z) * e.dx); n++; low = Math.max(low, at150); down = Math.max(down, td);
    if (f.crashed || !f.onGround || !(at150 < 10) || !(td < 2.5)) bad.push(`${id} from ${side} km beside, wind ${from}: ${at150?.toFixed(0)} m beside it at 150 m, ${td.toFixed(1)} m at the touchdown${f.crashed ? `, CRASHED ${f.crashReason}` : ''}`);
    f.dispose?.();
  }
  ok('turned onto the final 5 km out in a side wind of 22 kt: on the centreline', !bad.length, bad.join('; ') || `${n} landings, at 150 m up at most ${low.toFixed(0)} m beside it, the wheels ${down.toFixed(1)} m`);
}

// ---- low and beside the final, 4 to 8 km out: there is room to get onto it; "pas geçiliyor" came there up to a hundred times. And over a ridge before the runway -----
{
  const e = end('sf', 'KSFO 28R'), sea = flat('sf'), bad = []; let n = 0;
  const ridge = { ...sea, getGroundHeight: (x, z) => { const d = -((x - e.x) * e.dx + (z - e.z) * e.dz); return sea.getGroundHeight(x, z) + 110 * Math.exp(-(((d - 4200) / 450) ** 2)); } };
  for (const [id, from, side, up, world] of [['a320neo', 5600, 200, 83, sea], ['a320neo', 8000, -280, 50, sea], ['f16', 4600, 200, 50, sea], ['nf5', 8000, -120, 83, sea], ['kaan', 5600, -280, 83, sea], ['a320neo', 7500, 200, 80, ridge], ['f16', 7500, 20, 80, ridge]]) {
    const f = createFixedWingModel(SPECS[id], {}), inp = { pitch: 0, roll: 0, yaw: 0, throttle: 0.5, brake: 0 }; let round = 0, near = Infinity;
    f.reset({ x: e.x - e.dx * from - e.dz * side, z: e.z - e.dz * from + e.dx * side, heading: e.course, altitude: e.elevation + up, speed: 155 * KT }, world, { gearDown: true, flapIndex: 3, approach: true });
    f.setAssist(true); f.on('assist', (x) => { if (x.type === 'goAround') round++; }); f.step(1 / 60, inp, world); f.assist.requestApproach(world, ['KSFO 28R']);
    for (let t = 0; t < 400 && !f.crashed && !f.onGround; t += 1 / 60) { f.step(1 / 60, inp, world); if (world === ridge && f.assist.app && f.assist.app.along > 3000) near = Math.min(near, f.agl); }
    const td = Math.abs((f.position.x - e.x) * -e.dz + (f.position.z - e.z) * e.dx); n++;
    if (f.crashed || !f.onGround || round || !(td < 3) || near < 40) bad.push(`${id} ${from} m out, ${side} m beside, ${up} m up${world === ridge ? ', a ridge' : ''}: ${round} go-arounds, ${td.toFixed(1)} m beside the line${near < Infinity ? `, ${near.toFixed(0)} m over the ridge` : ''}${f.crashed ? `, CRASHED ${f.crashReason}` : ''}`);
    f.dispose?.();
  }
  ok('low and beside the final, far out: onto it without a go-around, over the ridge', !bad.length, bad.join('; ') || `${n} landings`);
}

// ---- the mark follows the runway being flown to ---------------------------------------------------------------------------
{
  const ends = runwayEnds(MAPS.sf), o = createObjective({ type: 'land', airports: ['KSFO'], target: 'KSFO 28R' }, { ends, score: {} }), own = { ...o.target }, app = (n) => ({ rw: ends.find((e) => e.name === n) }), at = (n) => { const e = app(n).rw; return o.target.x === (e.aimX ?? e.x) && o.target.z === (e.aimZ ?? e.z); };
  landingTarget(o, null, false); const a = o.target.x === own.x && o.target.y === own.y && o.target.z === own.z; landingTarget(o, app('KSFO 19L'), false); const b = at('KSFO 19L'); landingTarget(o, null, true); const c = at('KSFO 19L'); landingTarget(o, null, false); const d = at('KSFO 28R'); landingTarget(o, app('KOAK 30'), false);
  ok('the mark: its own end, then the one flown to, there while it rolls out, back when the help is over, never at one the step does not accept', a && b && c && d && at('KSFO 28R'));
  const any = createObjective({ type: 'land', any: true, target: 'KSFO 28R' }, { ends, score: {} }), t = any.target; landingTarget(any, app('KSFO 19L'), false); landingTarget(null, null, false); landingTarget(createObjective({ type: 'land', airports: ['KSFO'] }, { ends, score: {} }), app('KSFO 19L'), false);
  ok('"any" keeps its mark', any.target.x === t.x && any.target.z === t.z);
}

// ---- to the ground, by the real mission runtime: over the clock tower, the button, Çiğli; over the ship, the button, Çarşamba -----
if (missing) console.log(`SKIP  the flights: ${missing}`);
else {
  const world = trWorld({ fields: ['LTBL', 'LTBJ', 'LTFH'] });
  for (const [id, field] of [['tr-9-eylul', 'LTBL'], ['tr-19-mayis', 'LTFH']]) {
    let asked = '', other = null, moved = null;
    const r = await flyMission(id, { world, secs: 620, pilot: (f, inp, rt, t) => {
      const o1 = rt.objective, at = (n) => { const e = end('tr', n); return !!o1.target && o1.target.x === (e.aimX ?? e.x) && o1.target.z === (e.aimZ ?? e.z); };
      // (first the field's other end for a moment: the runtime's mark goes there, and back with the approach)
      if (!asked && !other && o1?.def.type === 'land') { const n = wantedRunways(o1).find((w) => w !== o1.def.target); other = n || 'none'; if (n) { f.assist.requestApproach({ runways: { ...world.runways, airports: world.runways.airports.filter((a) => n.startsWith(a.icao)) } }, [n]); other = f.assist.app?.name || 'none'; moved = -t; return; } }
      if (moved < 0 && t > -moved + 0.1) { moved = other === 'none' ? 'none' : at(other); }
      if (moved < 0) return;
inp.pitch = inp.roll = 0; const o = rt.objective;
      if (o?.def.type === 'rock' && Math.hypot(f.position.x - o.def.x, f.position.z - o.def.z) < 800) o.done(0);      // (the salute itself: tests/missions-tr-anma.test.mjs)
      if (!asked && rt.objective?.def.type === 'land') { f.assist.requestApproach(world, wantedRunways(rt.objective)); asked = f.assist.app?.name || 'none'; }
    } });
    ok(`${id}, "İnişe geç" where the salute ends: down on the runway asked for`, r.result.ok && moved === true && asked.startsWith(field) && r.card?.runway?.startsWith(field), `${asked}, ${r.card?.runway}, ${r.result.stars} stars, ${r.result.time} s; for a moment ${other}, the mark there: ${moved}`);
  }
}
console.log(`${ran}/${ran} passed`);
process.exit(0);
