// The refuelling as the game runs it (src/refuel/runtime.js) with the real flight models and a stand-in page: the tanker
// flies its own speed whatever the player does, nothing jumps, control goes back and forth, contact with it is a crash.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PerspectiveCamera, Scene, Vector3 } from 'three';

// ---- a page that swallows everything
const node = () => new Proxy(function () {}, {
  get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k in t && k !== 'length' && k !== 'name' ? t[k]
    : k === 'children' ? [node(), node(), node(), node()] : k === 'textContent' ? '' : k === 'width' ? 0 : k === 'querySelectorAll' ? () => [] : (t[k] = node())),
  set: (t, k, v) => { t[k] = v; return true; }, apply: () => node(),
});
globalThis.document = { createElement: node, head: node(), documentElement: node(), querySelector: () => null, querySelectorAll: () => [] };
globalThis.innerWidth = 1440; globalThis.innerHeight = 810;
globalThis.localStorage = { getItem: (k) => (k === 'gokyuzu.settings' ? '{"assist":true,"assistChosen":true}' : null), setItem() {}, removeItem() {} };      // (a player who switched "Destekli uçuş" on)

const { createRefuel, tens, kmBucket, nearBucket, ktBucket } = await import('../src/refuel/runtime.js');
const { RECEIVERS, askedInVain, createRefusals, listens, onCall, whyNone } = await import('../src/refuel/refusals.js');
const { receiverFor } = await import('../src/refuel/receivers.js');
const { AIRCRAFT } = await import('../src/aircraft/registry.js');
const { createFixedWingModel } = await import('../src/flight/fixedwing.js');
const { tasFromCas } = await import('../src/flight/fixedwing-atmosphere.js');
const KT = 0.514444, DT = 1 / 60, read = (p) => JSON.parse(readFileSync(new URL('../' + p, import.meta.url), 'utf8'));
const runways = read('data/ist/runways.json'), bounds = read('data/ist/region.json').local;

async function game(id = 'f16', { unlimited = false, ias = 350, fuel = 0.9, worker = false, loader = null } = {}) {
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, m = createFixedWingModel(spec, {}), items = [], said = [];
  const world = { runways, bounds, getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null,
    layers: [{ query: { kind: 'colliders' }, colliders: { items, addCircle(x, z, r, base, top, name) { items.push({ x, z, r, base, top, name }); } } }] };
  m.reset({ x: 0, z: 0, altitude: 3000, heading: 1, speed: tasFromCas(ias * KT, 3000) }, world, { gearDown: false, flapIndex: 0, approach: false });
  m.fuel = spec.mass.fuelCapacity * fuel;
  const own = { simTime: 0, resets: 1, assist: { on: true }, setAssist(on) { own.assist.on = on; } };      // (the view's own fields)
  const view = new Proxy(m, { get: (t, k) => (k in own ? own[k] : typeof t[k] === 'function' ? t[k].bind(t) : t[k]), set: (t, k, v) => { (k in own ? own : t)[k] = v; return true; } });
  const g = { m: view, spec, world, items, said, events: [], sent: [], heard: [] };
  const input = { state: { pitch: 0, roll: 0, yaw: 0, throttle: m.throttle, brake: 0 }, setThrottle(v) { input.state.throttle = v; } };
  const camera = new PerspectiveCamera(60, 16 / 9), scene = new Scene();
  const state = { view, def: { id, spec, name: id }, world, readyAt: 1, fuelUnlimited: unlimited, rig: null, audio: { refuel: (on, flow) => { const k = on ? (flow ? 'fuel' : 'latched') : 'free'; if (g.heard.at(-1) !== k) g.heard.push(k); } }, simHost: { resetting: false, afterSync: (f) => f() } };
  const hud = { mode: 'full', mountLayer() {}, showFlightStatus: (t) => said.push(t), invalidateMinimap() {} };
  const r = createRefuel({ state, scene, loader, hud, camera, input, navMap: { isOpen: false, setRefuelOverlay(f) { g.overlay = f; } }, refused: createRefusals(id, (t, d) => track(t, d)), track: (t, d) => track(t, d) });
  function track(t, d) { g.sent.push(JSON.parse(JSON.stringify(d))); g.events.push(`${t} ${d.st} ${d.ac}${d.st === 'start' ? '' : ` as${d.as}`}${d.st === 'end' ? ` ${d.why} ${d.cn}/${d.lo}` : ''}`); }
  Object.assign(g, { r, input, state, camera, scene,
    /** One frame, in the order of main.js; `fly` replaces the player's simulation step. worker: the answer comes after the
     *  frame, so the view is a step further than the tanker when control() is called next. */
    frame(fly = null, dt = DT) {
      const inp = r.control(input.state, dt);
      const step = () => { if (fly) fly(m, dt); else if (!m.crashed) m.step(dt, inp, world); own.simTime += dt; };
      if (!worker) step();
      if (inp !== input.state) input.state.throttle = inp.throttle;
      camera.position.copy(m.position);
      r.fly(); r.film(dt); r.update();
      if (worker) step();
    },
    async call() { r.toggle(); for (let i = 0; i < 20 && !r.trip; i++) await new Promise((ok) => setTimeout(ok, 5)); assert.ok(r.trip, said.join(' | ')); },
  });
  return g;
}

{ // ---- the player at 200 and at 600 m/s: the tanker flies the same flight
  const flights = [];
  for (const v of [200, 600]) {
    const g = await game(); await g.call(); g.r.swap(); g.m.assist.on = false;
    const f = g.r.fleet[0].flight, from = f.position.clone(), path = [], dir = new Vector3(Math.sin(1), 0, -Math.cos(1));
    for (let i = 0; i < 60 * 60; i++) { g.frame((m, dt) => { m.velocity.copy(dir).multiplyScalar(v); m.position.addScaledVector(m.velocity, dt); }); if (i % 60 === 0) path.push([f.ias / KT, f.position.distanceTo(from)]); }
    flights.push(path);
  }
  for (const [i, [kt, d]] of flights[0].entries()) {
    assert.ok(Math.abs(kt - 310) < 1.5, `${kt} kt`);
    assert.ok(Math.abs(kt - flights[1][i][0]) < 0.05 && Math.abs(d - flights[1][i][1]) < 0.5, `second ${i}: ${kt} kt, ${d} m against ${flights[1][i]}`);
  }
  console.log(`player at 200 and 600 m/s: the tanker holds ${flights[0].at(-1)[0].toFixed(1)} and ${flights[1].at(-1)[0].toFixed(1)} kt`);
}
for (const [id, worker] of [['f16', false], ['f16', true], ['kaan', true]]) { // ---- the whole refuelling, assisted: fuel, the tanker's motion through its end, and the lever afterwards
  const g = await game(id, { fuel: 0.8, worker }), { r, m } = g; await g.call(); if (worker) g.frame();      // (no answer yet: a frame without time)
  const u = r.fleet[0], p = new Vector3().copy(u.flight.position), v = new Vector3().copy(u.flight.velocity), a = new Vector3(), was = m.fuel;
  assert.equal(m.assist.on, false, 'the assisted-flight layer rests while the virtual pilot flies');
  let jump = 0, t = 0, contact = 0, done = 0, released = 0;
  while (t < 420 && !(done && t > done + 100)) {
    g.frame(); t += DT;
    a.copy(u.flight.position).sub(p).addScaledVector(v, -DT / 2).addScaledVector(u.flight.velocity, -DT / 2); jump = Math.max(jump, a.length());
    p.copy(u.flight.position); v.copy(u.flight.velocity);
    if (u.boom.stage === 'contact') contact ||= t;
    if (contact && !r.trip) done ||= t;
    if (u.flight.phase !== 'track') released ||= t;
  }
  assert.ok(contact && done && released > done + 40, JSON.stringify({ contact, done, released }));
  assert.ok(jump < 0.002, `the tanker jumped ${jump} m`);
  assert.ok(m.fuel > was && g.state.refuelUsed && r.fleet.length === 1 && g.scene.children.length >= 1, 'it is still there');
  assert.ok(m.assist.on && Math.abs(g.input.state.throttle - m.throttle) < 0.2 && !m.crashed);
  assert.deepEqual(g.events, [`refuel start ${id}`, `refuel contact ${id} as1`, `refuel end ${id} as1 full 1/0`]);
  assert.deepEqual(g.heard.filter((x) => x !== 'latched'), ['free', 'fuel', 'free'], 'the boom is heard once: in, fuel, out');
  console.log(`${id}${worker ? ' in a worker' : ''}: contact ${contact.toFixed(0)} s, over ${done.toFixed(0)} s, homeward ${released.toFixed(0)} s, largest step off its own velocity ${(jump * 1000).toFixed(2)} mm`);
}
{ // ---- a hand on the stick takes over, the button gives it back; resting noise does not
  const g = await game(), { r, input, m } = g; await g.call(); assert.ok(r.trip.range > 4900 && r.trip.range < 10100, `${r.trip.range} m ahead`);
  for (let i = 0; i < 200; i++) { input.state.roll = Math.sin(i) * 0.1; g.frame(); } assert.ok(r.trip.assisted);
  input.state.roll = 0.6; g.frame(); assert.ok(!r.trip.assisted && m.assist.on, 'stick'); input.state.roll = 0;
  r.swap(); assert.ok(r.trip.assisted && !m.assist.on);
  for (let i = 0; i < 200; i++) g.frame(); assert.ok(r.trip.assisted);
  input.state.throttle -= 0.06; g.frame(); assert.ok(!r.trip.assisted, 'lever');
  for (const rate of [0.45, -0.45]) {      // a held key moves the lever a little every frame (input.js)
    r.swap(); for (let i = 0; i < 200; i++) g.frame(); assert.ok(r.trip.assisted);
    let n = 0; while (r.trip.assisted && n++ < 60) { input.state.throttle = Math.max(0, Math.min(1, input.state.throttle + rate * DT)); g.frame(); }
    assert.ok(n < 15, `lever key at ${rate}: ${n} frames`);
  }
  r.swap(); g.frame(); r.toggle(); assert.ok(!r.trip && m.assist.on && r.fleet.length === 1, 'cancelled: it flies on');
  assert.deepEqual(g.events, ['refuel start f16', 'refuel end f16 as0 quit 0/0']);
  await g.call(); assert.equal(r.fleet.length, 1, 'the one nearby takes the next call');
}
{ // ---- into the tanker: the world gets an obstacle where the player is; gone again afterwards
  const g = await game(), { r, m, items } = g; await g.call(); r.swap(); m.assist.on = false;
  const u = r.fleet[0]; let n = 0;
  while (!items.length && n++ < 600) g.frame((x) => { x.position.copy(u.frame.position).addScaledVector(u.flight.velocity, 0.4 - n * 0.02); x.velocity.copy(u.flight.velocity).multiplyScalar(-0.3); });
  assert.ok(items.length === 1 && items[0].name === 'ikmal uçağı', 'an obstacle'); assert.ok(Math.hypot(items[0].x - m.position.x, items[0].z - m.position.z) < 20);
  m.crashed = true; g.frame(() => {}); assert.ok(items[0].off && !r.trip && /end f16 as0 crash/.test(g.events.at(-1)));
  { const e = g.sent.at(-1); assert.ok(['hull', 'boom'].includes(e.hit) && e.vr === '60+' && e.hr === '2000+' && e.nr !== '2000+' && !('lr' in e), JSON.stringify(e)); }      // (at 1.3 times the tanker's speed)
  m.crashed = false; m.resets++; g.frame(() => {}); assert.equal(r.fleet.length, 0, 'a new flight starts without it');
}
{ // ---- on its way home and on its stand it is as solid as before
  const g = await game(), { r, m, items } = g; await g.call(); r.toggle(); m.assist.on = false;
  const u = r.fleet[0], f = u.flight, far = m.position.clone(), hits = []; f.release();
  for (const phase of ['return', 'parked']) {
    // (nobody near: the player waits out of the way while it flies)
    for (let n = 0; f.phase !== phase && n < 60 * 2000; n++) f.step(DT);
    assert.equal(f.phase, phase);
    let n = 0; const from = new Vector3(), dir = new Vector3();
    while (!items.some((o) => !o.off) && n++ < 400) g.frame((x) => {      // from 60 m on its left through the middle of the fuselage
      from.set(-60 + n * 0.5, 0, 0).applyQuaternion(f.quaternion); dir.set(30, 0, 0).applyQuaternion(f.quaternion);
      x.position.copy(f.position).add(from).addScaledVector(f.velocity, DT); x.velocity.copy(f.velocity).add(dir);
    });
    assert.ok(items.some((o) => !o.off) && n > 60 && n < 125, `${phase}: hit after ${n} frames`); hits.push(`${(60 - n * 0.5).toFixed(0)} m`);
    for (const o of items) o.off = true; m.position.copy(far); for (let i = 0; i < 120; i++) g.frame(() => {}); for (const o of items) o.off = true;
  }
  console.log(`solid on the way home and on the stand: hit ${hits.join(' and ')} left of the middle`);
}
{ // ---- the operator is on screen as the boom goes in: his shot closes in and is not started over
  const g = await game(), { r, camera } = g; await g.call();
  while (r.trip.way.stage !== 'contact' || r.trip.range > 9) g.frame();
  r.toggleFilm(); g.frame(); assert.ok(r.filming && camera.fov === 64, `opens at ${camera.fov}`);
  let before = camera.fov, n = 0;
  while (r.trip.unit.boom.stage !== 'contact' || n++ < 360) { g.frame(); assert.ok(camera.fov <= before && before - camera.fov < 0.3, `${before} to ${camera.fov}`); before = camera.fov; }
  assert.equal(camera.fov, 51); r.toggleFilm(); g.frame(); assert.ok(!r.filming);
}
{ // ---- the film is over when the player has to fly: at the end, at a touch of the stick; on a touch screen it does not start then
  const g = await game('f16', { fuel: 0.97 }), { r, m, input } = g; await g.call();
  r.toggleFilm(); g.frame(); assert.ok(r.filming);
  input.state.roll = 0.6; g.frame(); assert.ok(!r.trip.assisted && !r.filming, 'stick'); input.state.roll = 0;
  document.documentElement.classList.contains = () => true;
  r.toggleFilm(); g.frame(); assert.ok(!r.filming && /otomati/.test(g.said.at(-1)), g.said.at(-1));
  r.swap(); r.toggleFilm(); g.frame(); assert.ok(r.filming, 'with the virtual pilot');
  for (let i = 0; i < 60 * 300 && r.trip; i++) g.frame();
  assert.ok(!r.trip && !r.filming && !m.crashed, 'the end'); r.toggleFilm(); g.frame(); assert.ok(!r.filming);
  document.documentElement.classList.contains = () => false;
  r.toggleFilm(); g.frame(); assert.ok(r.filming, 'with a keyboard he may watch it fly home'); r.toggleFilm();
}
{ // ---- one stand per field: the parked tanker is gone when the next one comes in
  const g = await game(), { r, m } = g; await g.call(); r.toggle();
  const first = r.fleet[0], put = (f, phase) => { f.step = () => {}; Object.defineProperty(f, 'phase', { value: phase, configurable: true }); };
  put(first.flight, 'parked'); m.position.x += 25000; await g.call(); r.toggle(); g.frame();
  const next = r.fleet[1]; assert.ok(next && next.flight.base.icao === first.flight.base.icao); put(next.flight, 'return'); g.frame(); assert.equal(r.fleet.length, 2);
  put(next.flight, 'approach'); g.frame(); assert.deepEqual(r.fleet, [next]);
}
{ // ---- statistics: how much fuel he had and how far it was, what he got, and why he could not have it (each reason once)
  const only = (g, st) => g.sent.filter((d) => d.st === st), why = (g) => only(g, 'no').map((d) => d.why).join();
  for (const [fuel, unlimited, fl, tk] of [[0.349, false, 30, 60], [0.05, false, 0, 90], [0.97, false, 90, 0], [0.349, true, undefined, undefined]]) {
    const g = await game('f16', { fuel, unlimited }); await g.call(); for (let t = 0; t < 420 && g.r.trip; t += DT) g.frame();
    const [s] = only(g, 'start'), [e] = only(g, 'end');
    assert.ok(s.fl === fl && s.fu === (unlimited ? 'u' : 'r') && s.dk === '5-10' && e.tk === tk && e.why === 'full', JSON.stringify([fuel, unlimited, s, e]));
  }
  let g = await game(); await g.call(); g.r.toggle(); assert.equal(only(g, 'end')[0].tk, 0, 'given up before the contact: nothing taken');
  const put = (g, at, inp) => { g.m.reset({ x: 0, z: 0, heading: 0, ...at }, g.world, {}); for (let i = 0; i < 30; i++) g.m.step(DT, { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 1, ...inp }, g.world); };
  g = await game(); put(g, { altitude: 60, speed: 150 }, { throttle: 0.6, brake: 0 }); assert.ok(!g.m.onGround && g.m.agl < 80, `${g.m.agl} m`); g.r.toggle(); g.r.toggle(); assert.equal(why(g), 'low', 'too low, once');
  put(g, {}); assert.ok(g.m.onGround); g.r.toggle(); assert.equal(why(g), 'low,ground');
  g = await game(); g.state.ffc = { tracked: 'x' }; g.r.toggle(); g.r.toggle(); assert.equal(why(g), 'mission'); g.state.ffc = null; await g.call(); assert.equal(only(g, 'start').length, 1, 'after the challenge');
  g = await game(); g.r.toggle(); g.state.ffc = { tracked: 'x' }; await new Promise((ok) => setTimeout(ok, 20)); assert.ok(why(g) === 'mission' && !g.r.trip, 'followed one while the tanker was loaded');
  for (const key of ['paused', 'helpVisible']) { g = await game('nf5'); g.state[key] = true; g.r.toggle(); assert.equal(g.sent.length, 0, `${key}: the key means nothing`); }
  g = await game('nf5'); g.m.crashed = true; g.r.toggle(); assert.equal(g.sent.length, 0, 'after a crash too');
  g = await game('f16', { loader: { get loadGLTF() { throw new Error('offline'); } } }); const warn = console.warn; console.warn = () => {}; g.r.toggle(); await new Promise((ok) => setTimeout(ok, 20)); console.warn = warn;
  assert.equal(why(g), 'load'); assert.ok(/yüklenemedi/.test(g.said.at(-1)));
  g = await game('nf5'); g.r.toggle(); g.r.toggle(); assert.deepEqual(g.sent, [{ st: 'no', ac: 'nf5', why: 'ac' }]);
  // two contacts: what both gave
  g = await game('f16', { fuel: 0.3 }); await g.call(); const until = (f) => { for (let t = 0; t < 420 && g.r.trip && !f(); t += DT) g.frame(); assert.ok(g.r.trip && f()); }, had = () => g.r.trip.transfer.delivered / g.r.trip.transfer.capacity;
  until(() => had() > 0.12); g.r.trip.unit.boom.disconnect('fault'); const first = had(); until(() => g.r.trip.contacts === 2); assert.ok(had() >= first, 'the first contact is kept'); until(() => had() > first + 0.12); const all = tens(had()); g.r.toggle();
  { const [e] = only(g, 'end'); assert.ok(e.cn === 2 && e.tk === all && all >= 20 && e.why === 'quit', JSON.stringify([e, all])); }
  // where it went wrong: how near he came, from where he flew himself, why the boom let go; into the ground is not into the tanker
  g = await game('f16', { fuel: 0.3 }); await g.call(); until(() => g.r.trip.contacts === 1); g.r.swap(); g.m.assist.on = false; g.r.trip.unit.boom.disconnect('left'); g.frame();
  assert.equal(g.r.trip.why, '', 'the reason is told by the step that sees it go');
  g = await game('f16', { fuel: 0.3 }); await g.call(); until(() => g.r.trip.contacts === 1); g.r.swap(); g.m.assist.on = false; for (let t = 0; t < 60 && !g.r.trip.lost; t += DT) g.frame((m, dt) => { m.position.addScaledVector(m.velocity, dt * 0.99); }); g.r.toggle();
  { const [e] = only(g, 'end'); assert.ok(e.nr === '0-5' && e.hr === '0-5' && e.lo === 1 && ['far', 'speed', 'low', 'high', 'left', 'right', 'close'].includes(e.lr) && !('hit' in e) && !('vr' in e), JSON.stringify(e)); }
  g = await game(); await g.call(); for (let i = 0; i < 60; i++) g.frame(); g.r.swap(); g.m.crashed = true; g.frame(() => {});
  { const [e] = only(g, 'end'); assert.ok(e.why === 'crash' && e.nr === '2000+' && e.hr === '2000+' && !('hit' in e) && !('vr' in e) && !('lr' in e), JSON.stringify(e)); }
  g = await game(); await g.call(); g.frame(); g.r.toggle(); assert.ok(!('hr' in only(g, 'end')[0]), 'he never flew himself');
  assert.deepEqual([0, 4.9, 5, 20, 99, 100, 499, 500, 1999, 2000, Infinity].map(nearBucket), ['0-5', '0-5', '5-20', '20-100', '20-100', '100-500', '100-500', '500-2000', '500-2000', '2000+', '2000+']);
  assert.deepEqual([0, 9.9, 10, 29, 30, 60, 400].map(ktBucket), ['0-10', '0-10', '10-30', '10-30', '30-60', '60+', '60+']);
  assert.deepEqual([0, 1999, 2000, 4999, 5000, 9999, 10000, 19999, 20000, 90000].map(kmBucket), ['0-2', '0-2', '2-5', '2-5', '5-10', '5-10', '10-20', '10-20', '20+', '20+']);
  assert.deepEqual([-0.1, 0, 0.0999, 0.1, 0.3, 0.7, 0.999, 1, 1.2].map(tens), [0, 0, 0, 10, 30, 70, 90, 100, 100]);
  // where nothing is loaded (main.js): the reason is taken at the start of the flight, the key asks for it
  assert.deepEqual(AIRCRAFT.filter((a) => receiverFor(a.id)).map((a) => a.id).sort(), [...RECEIVERS].sort(), 'the aircraft with a receptacle');
  const none = (id, o, followed) => whyNone({ def: { id }, ...o }, followed), M = { mission: {} };
  assert.deepEqual([none('a320neo'), none('uh60', M), none('nf5'), none('nf5', M), none('f16', M), none('f16', { duel: {} }), none('f16', {}, { track: 'daily' }), none('f16', {}, null)], ['ac', 'ac', 'ac', 'ac', 'mission', 'mission', 'mission', 'wait']);
  const sent = [], s = { readyAt: 1, view: {}, noRefuelWhy: 'wait', noRefuel: createRefusals('f16', (t, d) => sent.push(d.why)) };
  for (const quiet of [{ readyAt: 0 }, { paused: true }, { helpVisible: true }, { halted: true }, { leaving: true }, { mission: { hold: true } }, { view: { crashed: true } }]) askedInVain({ ...s, ...quiet }, false);
  askedInVain(s, true); assert.deepEqual(sent, []);
  askedInVain(s, false); askedInVain(s, false); s.noRefuelWhy = 'load'; askedInVain(s, false); askedInVain({ ...s, mission: { hold: false } }, false); assert.deepEqual(sent, ['wait', 'load'], 'a failure after a wait is told');
}
{ // ---- called before it is loaded (main.js loads it in a quiet moment)
  const make = (load, more) => { const log = []; let n = 0, calls = 0; const c = onCall({ load: () => { n++; return load(n); }, say: (t) => log.push(t), failed: (e, called) => log.push(`${e.message}:${called}`), ...more }); return { c, log, refuel: { answer: () => calls++ }, get n() { return n; }, get calls() { return calls; } }; };
  let w; w = make(async () => w.refuel); await w.c.begin(); await w.c.begin(); assert.deepEqual([w.n, w.calls, w.log], [1, 0, []], 'nobody called: loaded once, nothing said');
  let there; w = make(() => new Promise((r) => { there = r; })); w.c.call(); w.c.begin(); w.c.call(); assert.deepEqual([w.n, w.calls, w.log], [1, 0, ['İkmal hazırlanıyor…']], 'loaded at once, said once, the quiet moment loads nothing more');
  there(w.refuel); await new Promise((r) => setTimeout(r, 0)); assert.equal(w.calls, 1, 'however often it was pressed: one tanker, not called and sent away');
  w = make(async () => null); await w.c.call(); assert.equal(w.calls, 0, 'the flight was over');
  w = make(() => new Promise((r) => { there = r; })); w.c.call(); w.c.forget(); there(w.refuel); await new Promise((r) => setTimeout(r, 0)); assert.equal(w.calls, 0, 'the flight began again before it was there: no tanker, no answer');
  w = make(() => new Promise((r) => { there = r; })); w.c.call(); w.c.forget(); w.c.call(); there(w.refuel); await new Promise((r) => setTimeout(r, 0)); assert.deepEqual([w.n, w.calls], [1, 1], 'called in the new flight: answered');
  w = make(async (n) => { if (n < 2) throw new Error('down'); return w.refuel; }); await w.c.begin(); assert.deepEqual(w.log, ['down:false'], 'a silent failure nobody asked about');
  await w.c.call(); assert.deepEqual([w.n, w.calls], [2, 1], 'the call tries again');
  w = make(async () => { throw new Error('down'); }); await w.c.call(); assert.deepEqual(w.log, ['İkmal hazırlanıyor…', 'İkmal yüklenemedi', 'down:true']);
  w = make(async () => w.refuel, { able: false }); await w.c.call(); assert.deepEqual([w.calls, w.log], [1, []], 'nothing is promised to an aircraft that cannot take fuel');
  const main = readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8'), again = main.slice(main.indexOf('function resetFlight()'), main.indexOf('\n}\n', main.indexOf('function resetFlight()')));
  assert.match(again, /state\.refuelSoon\?\.forget\(\)/, 'a new flight forgets the call of the last one (main.js resetFlight)');
  assert.ok(listens({ readyAt: 1 }, false) && !listens({ readyAt: 1 }, true) && !listens({ readyAt: 1, paused: true }, false) && !listens({}, false));
}
{ // ---- called before it was loaded, and paused since: the call is answered when he is back, and only once
  const g = await game('f16'); g.state.paused = true; g.r.answer(); g.r.update(); await new Promise((ok) => setTimeout(ok, 20)); assert.ok(!g.r.active, 'not in the pause');
  g.state.paused = false; g.r.update(); g.r.update(); assert.ok(g.r.active, 'after it'); await new Promise((ok) => setTimeout(ok, 20)); assert.equal(g.r.fleet.length, 1);
  const h = await game('f16'); h.state.paused = true; h.r.answer(); h.r.reset(); h.state.paused = false; h.r.update(); assert.ok(!h.r.active, 'a new flight owes nothing');
  const k = await game('f16'); k.r.answer(); assert.ok(k.r.active, 'at once where nothing is in the way');
}
{ // ---- no receptacle, no refuelling
  const g = await game('nf5'); assert.equal(g.r.shortcuts.length, 0); g.r.toggle(); await new Promise((ok) => setTimeout(ok, 20));
  assert.ok(!g.r.active && /yuva/i.test(g.said.at(-1)), g.said.at(-1)); console.log(g.said.at(-1));
}
console.log('refuel-runtime ok');
