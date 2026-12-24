// The alert force's missions (src/missions/tr/alert.js) flown in Node from "Başla" to the result card, with the real flight
// model, by a simple pilot who only knows what the screen tells him: the pointer's place and the step he is in.
// Run: node tests/missions-tr-hava.test.mjs [mission id | behaviour | marks] [-v]
import { missing, trWorld, flyMission, brief } from './tr-mission-flight.mjs';
import { clumsy, fly, novice, pilot, to } from './hava-pilot.mjs';
import { DEG, KT, bearing, clamp } from '../src/missions/util.js';
import { createInput } from '../src/flight/input.js';
import { createHands } from '../tools/missions/hands.js';
import { MISSIONS as ALERTS } from '../src/missions/tr/alert.js';
import { Vector3 } from 'three';

if (missing) { console.log(`SKIP  ${missing}`); process.exit(0); }
let bad = 0;
const check = (name, ok, detail = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== '' ? `  [${detail}]` : ''}`); };

/** The long patrol, with the game's own refuelling (src/refuel/) around the raw model: only the page and the rig are stand-ins. */
async function tankerPilot({ hand = false, how = '', real = '', log = null } = {}) {
  await import('./refuel-game.mjs');      // (a page for the panel and the film)
  const { createTanker } = await import('../src/missions/systems/air/tanker.js'), { Scene, PerspectiveCamera } = await import('three'), spec = (await import('../src/aircraft/f16/spec.js')).default;
  const camera = new PerspectiveCamera(60, 16 / 9), scene = new Scene(), fly1 = pilot({ log }), said = [], out = { said, scene, seen: 0 };
  let state = null, fuel0 = 0, input = null, hands = null;      // real: 'keys' or 'pad', through the game's own input code (src/flight/input.js)
  const p = (f, inp, rt, t) => {
    const air = rt.systems.air;
    if (!state) {
      let time = 0; Object.defineProperties(f, { simTime: { get: () => time, set: (v) => { time = v; } }, resets: { value: 0 } });
      state = { view: f, def: { id: 'f16', spec, name: 'f16' }, world: W0, readyAt: 1, simHost: { resetting: false, kind: 'thread', afterSync: (fn) => fn() }, mission: rt, fuelUnlimited: false, rig: null, audio: { refuel() {} } };
      fuel0 = f.fuel; out.fuel0 = fuel0;
      const hud = { mode: 'full', mountLayer() {}, showFlightStatus: (x) => said.push(x), showMessage: (x) => said.push(x), invalidateMinimap() {} };
      return createTanker({ state, scene, loader: null, hud, camera, input: { state: inp, setThrottle(v) { inp.throttle = v; }, setExtraBindings(b) { out.keys = b.map((x) => x.keys); } }, mission: rt.mission, plan: { start: { x: f.position.x, z: f.position.z, heading: f.heading * DEG, altitude: f.position.y } }, compile: async () => { out.warm = scene.children.length; } }).then((x) => { air.tanker = x; out.tanker = x; });
    }
    f.simTime += 1 / 60; camera.position.copy(f.position);
    const R = state.refuel; R.fly(); R.film(1 / 60); if (Math.abs(t % 0.1) < 1 / 120) R.update();
    // (while the leader is on the boom: sent away and called again, or the whole flight from the start)
    if (/away|retry/.test(how) && !out.did && R.trip && R.trip.range < 400) { out.did = true; out.then = air.tanker.lead.waits; if (how === 'away') { R.toggle(); out.back = t + 8; } else { R.reset(); rt.resetFlight(); rt.begin(); return null; } }
    if (out.back && t > out.back) { out.back = 0; air.tanker.call(); }
    if (real && rt.objective.def.type === 'air-fuel' && R.trip) { touchIt(R, inp, rt, f, t); out.fuel1 = f.fuel; return null; }
    if (rt.objective.def.type === 'air-fuel') {
      if (!R.trip) fly(f, inp, 88, 0, 400);
      if (hand && R.trip && !out.took && R.trip.range < 24) { out.took = true; R.swap(); }
      if (R.trip && R.trip.place.on) slide(inp, R.trip);
      if (R.trip?.assisted) inp.pitch = inp.roll = inp.yaw = 0;      // (hands off: what the virtual pilot flew last is not his)
      const own = R.control(inp, 1 / 60);
      if (own !== inp) Object.assign(inp, { pitch: own.pitch, roll: own.roll, yaw: own.yaw, throttle: own.throttle });
      else if (R.trip) byHand(f, inp, R.trip);
    } else if (how === 'idle') inp.pitch = inp.roll = inp.yaw = 0;
    else fly1(f, inp, rt, t);
    out.fuel1 = f.fuel;
    return R.active && !R.trip ? new Promise((ok) => setImmediate(ok)) : null;      // (the rig is on its way)
  };
  /** What a hand on the keys or the stick does with the numbers on the screen (up, right, forward), as main.js passes it on. */
  function touchIt(R, inp, rt, f, t) {
    const T = R.trip, st = () => input.state;
    if (!input) {
      const target = new EventTarget(); input = createInput(target); input.setAircraft(f.spec); input.on('refuelPilot', () => R.swap());
      hands = createHands(real, { target, state: st, detent: () => f.spec.abDetent ?? null, category: 'fighter', Key: (type, code) => Object.assign(new Event(type, { bubbles: true, cancelable: true }), { code, key: code.toLowerCase() }) });
    }
    input.setThrottle(inp.throttle);
    const want = { pitch: 0, roll: 0, yaw: 0, lever: null, brake: 0, press: [] }, linked = T.unit.boom.stage === 'contact';
    if (how === 'stuck') out.hints = globalThis.__says.filter((x) => /Olmuyorsa/.test(x)).length;
    if (T.assisted && !out.back3 && !linked && T.range < 24) { out.took ??= t; want.roll = 0.6; }      // (a hand on the stick: it is his)
    else if (!T.assisted && how === 'stuck') { if (out.hints >= 2 && !out.back3) { out.back3 = t; want.press.push('refuelPilot'); } }      // (never gets there; at the second hint he presses the key)
    else if (!T.assisted && T.place.on) {
      const c = T.full ? { x: T.port.x, y: T.port.y - 8, z: T.port.z + 40 } : T.unit.boom.contact, q = T.place.place, stick = (e) => (Math.abs(e) < 0.4 ? 0 : clamp(e * 0.25, -0.6, 0.6));
      want.roll = stick(c.x - q.x); want.pitch = stick(c.y - q.y); if (Math.abs(q.z - c.z) > 3) want.lever = clamp(st().throttle + Math.sign(q.z - c.z) * 0.12, 0, 0.88);
      if (linked && !out.linked) out.linked = t;
    }
    hands.move(want); input.update(1 / 60);
    const own = R.control(st(), 1 / 60); if (own !== st()) st().throttle = own.throttle;
    for (const k of ['pitch', 'roll', 'yaw', 'brake', 'throttle']) inp[k] = own[k];
  }
  return Object.assign(p, { out });
}
/** With the assisted flight the stick moves his place beside the tanker and the lever pushes it forward (src/refuel/formation.js). */
function slide(inp, t) {
  const c = t.full ? { x: t.port.x, y: t.port.y - 8, z: t.port.z + 40 } : t.unit.boom.contact, p = t.place.place, stick = (e) => (Math.abs(e) < 0.4 ? 0 : clamp(e * 0.25, -0.6, 0.6));
  inp.roll = stick(c.x - p.x); inp.pitch = stick(c.y - p.y); if (p.z - c.z > 3) inp.throttle += 0.006;
}
/** Keeping the boom's place by hand: the tanker's own frame, small corrections. */
function byHand(f, inp, t) {
  const u = t.unit, w = t.full ? t.way.point : u.boom.contact, e = { r: w.x - t.port.x, u: w.y - t.port.y, a: t.port.z - w.z };
  const bank = clamp((e.r * 0.9 - t.speed.x * 2.2) * 1.2, -12, 12) + (u.flight.model.roll || 0);
  inp.roll = clamp((bank - f.roll) * 0.02, -0.4, 0.4); inp.yaw = 0;
  inp.pitch = clamp((clamp(e.u * 0.35, -2, 2) - t.speed.y) * 0.05, -0.3, 0.3);
  inp.throttle = clamp((inp.hold ??= inp.throttle) + clamp(e.a * 0.02, -0.06, 0.06) + t.speed.z * 0.06, 0, 0.89); inp.hold += clamp(e.a * 0.02 + t.speed.z * 0.05, -0.05, 0.05) / 60 * 0.3;
}
let W0 = null;

const args = process.argv.slice(2).filter((a) => a !== '-v'), verbose = process.argv.includes('-v');
const LISTS = Object.fromEntries(ALERTS.map((m) => [m.id, m.radio]));      // (what may be said on the radio)
const DAYS = ['20261225', '20270108', '20270303', '20270619'];
const FLIGHTS = [
  ...['tr-alarm', 'tr-kim', 'tr-telsiz', 'tr-gece-alarm', 'tr-refakat'].flatMap((id) => [{ id, stars: 3 }, ...DAYS.map((day) => ({ id, day, stars: 1 })), { id, clumsy: 1, stars: 1 }, { id, novice: 3, stars: 1 }, { id, novice: 6, stars: 1, most: /kim|refakat|telsiz/.test(id) ? 2 : 3 }]),
  // (days on which the way home once was endless, or as long as it cost a good pilot his third star)
  { id: 'tr-alarm', day: '20270212', stars: 3 }, { id: 'tr-alarm', day: '20270105', novice: 9, stars: 1, most: 2 }, { id: 'tr-alarm', day: '20270202', novice: 14, stars: 1, most: 2 },
  ...['20270118', '20270124', '20270125'].map((day) => ({ id: 'tr-kim', day, stars: 3 })), { id: 'tr-telsiz', day: '20261228', stars: 3 },
  // (a false alarm, and he lands with the assisted flight: in one go)
  ...[6, 23, 58, 101, 118].map((seed, i) => ({ id: 'tr-nobet', params: { seed }, land: true, novice: 4 + i * 3, stars: 3, by: 420 })),
  ...Array.from({ length: 24 }, (_, i) => ({ id: 'tr-nobet', params: { seed: 11 + i * 7 }, stars: 1, novice: i % 3 === 2 ? i : 0 })),
];
if (args[0] === 'tanker') {
  const W = trWorld({ fields: [] }), log = verbose ? (x) => console.error('      ' + x) : null, day = args[2] === '-' ? null : args[2], real = { keys: 'keys', kol: 'pad', stuck: 'keys' }[args[1]] || '', p = await tankerPilot({ hand: /hand|raw/.test(args[1]), how: /away|retry|idle|stuck/.test(args[1]) ? args[1] : '', real, log }); W0 = { ...W, bounds: W.region.local, layers: [] };
  // the leader before him: on the boom, off it, out of the way, and beside him again
  const L = { linked: 0, near: 1e9, turn: 0, jump: 0, bank: 0, right: 0, own: null, end: 0 }, was = new Vector3(), now = new Vector3(), mouth = new Vector3(); let had = false;
  const leader = (f, rt, t) => {
    const air = rt.systems.air, y = air.tanker, c = air.find('lider'), T = y && y.trip; if (!c) return;
    const d = c.pos.distanceTo(f.position); if (T) L.near = Math.min(L.near, d); L.end = d;
    if (!T) { had = false; return; }
    const U = T.unit, b = U.boom; U.frame.local(c.pos, now);
    if (had) { L.jump = Math.max(L.jump, now.distanceTo(was) * 60); L.bank = Math.max(L.bank, Math.abs(c.roll - (U.flight.model.roll || 0))); } was.copy(now); had = true;
    if (y.lead.waits) { if (T.transfer.delivered) L.turn = -1; mouth.set(0, 0.795, -1.72).applyQuaternion(c.quat).add(c.pos); U.frame.local(mouth, mouth); const e = mouth.distanceTo(b.tip); if (e < 0.05) L.linked += 1 / 60; }
    else if (b.stage === 'contact') { L.own ??= t; L.right = now.x; }
  };
  const r = await flyMission('tr-devriye', { world: W, day, pilot: p, secs: 800, assist: args[1] === 'raw' ? false : null, watch: ((f, rt, t) => { leader(f, rt, t); if (log && Math.abs(t % 10) < 1 / 60) log(`${t.toFixed(0)} s  ${Math.round(f.airspeed / KT)} kt ${Math.round(f.position.y)} m  fuel ${Math.round(f.fuel)}  «${rt.objective.label}: ${rt.objective.progress}» hand ${rt.objective.hand?.toFixed(2)}`); }) });
  if (log) { for (const x of r.rows) log(x.join(' · ')); log(r.says.join(' | ')); log(p.out.said.join(' | ')); log(JSON.stringify(L)); }
  console.log(JSON.stringify({ ok: r.result.ok, stars: r.result.stars, text: brief(r), fuel: [p.out.fuel0, p.out.fuel1], keys: p.out.keys, warm: p.out.warm, scene: p.out.scene.children.length, lead: L, took: p.out.took, linked: p.out.linked, back: p.out.back3, hints: p.out.hints, hand: r.rows.find((x) => x[0] === 'İkmal')?.[1] })); process.exit(0);
}
/** What goes wrong when it should, and how the others behave: one flight after another. */
if (args[0] === 'wrong') {
  const W = trWorld({ fields: ['LTBF', 'LTBU', 'LTAP', 'LTBL', 'LTBY'] }), out = [], say = (name, ok, text = '') => out.push({ name, ok: !!ok, text: String(text) }), base = () => pilot();
  const near = (f, c) => c.pos.distanceTo(f.position);
  // too near an airliner: a warning, no points for the distance, but not the end
  let r, low = 1e9, seen = [];
  r = await flyMission('tr-telsiz', { world: W, secs: 120, pilot: (f, inp, rt) => { const c = rt.systems.air.find('yolcu'); low = Math.min(low, near(f, c)); const v = Math.hypot(c.vel.x, c.vel.z), fx = c.vel.x / v, fz = c.vel.z / v; to(f, inp, { x: c.pos.x + fz * 170, y: c.pos.y + 20, z: c.pos.z - fx * 170 }, c.vel, { turn: c.acc }); } });
  say('beside an airliner at 170 m: told to keep 300 m', low < 230 && low > 60 && r.says.some((x) => /300 m'den uzak|üç yüz metre/i.test(x)) && r.result.reason === 'no end', `${Math.round(low)} m · ${r.says.join(' | ')}`);
  // through it
  r = await flyMission('tr-telsiz', { world: W, secs: 200, pilot: (f, inp, rt) => { const c = rt.systems.air.find('yolcu'); to(f, inp, { x: c.pos.x, y: 3 * c.pos.y - 2 * f.position.y, z: c.pos.z }, c.vel, { turn: c.acc, over: 25 }); } });
  say('into an airliner: over, with the reason', !r.result.ok && /çarpıştı/.test(r.result.reason), r.result.reason);
  // runs away from the one he leads
  const lead = base();
  r = await flyMission('tr-telsiz', { world: W, secs: 460, pilot: (f, inp, rt, t) => { if (rt.objective.def.type === 'air-lead') fly(f, inp, 48, 20, 640, { ab: true }); else lead(f, inp, rt, t); } });
  say('runs away from it: told to slow down, then lost', /gözden kaybetti/.test(r.result.reason) && r.says.some((x) => /yavaşla|hızlısın|hız kes/i.test(x)), r.result.reason);
  // over the runway with the wheels up: once more
  const up = base(); let passes = 0;
  r = await flyMission('tr-telsiz', { world: W, secs: 330, pilot: (f, inp, rt, t) => { up(f, inp, rt, t); if (rt.objective.def.type === 'air-overfly' && f.gearHandleDown && !passes) f.command('gear'); } });
  say('over the runway with the wheels up: told why it does not count', r.says.some((x) => /Takımların kapalı/.test(x)) && !r.result.ok, r.says.at(-1));
  // rolls before the bell
  r = await flyMission('tr-nobet', { world: W, params: { seed: 11 }, secs: 14, pilot: (f, inp, rt, t) => { if (rt.objective.cur.left > 0) seen.push(rt.objective.progress); inp.throttle = 1; } });
  say('rolls before the bell: told to wait', r.says.some((x) => /Alarm çalmadan/.test(x)), r.says.join(' | '));
  // rocks from behind: not seen
  r = await flyMission('tr-kim', { world: W, secs: 340, pilot: (() => { const p = base(); let hold = 0; return (f, inp, rt, t) => { const c = rt.systems.air.find('kim'); if (rt.objective.def.type !== 'air-rock' || hold > 25) return p(f, inp, rt, t); hold += 1 / 60; const v = Math.hypot(c.vel.x, c.vel.z), fx = c.vel.x / v, fz = c.vel.z / v; to(f, inp, { x: c.pos.x - fx * 260 + fz * 60, y: c.pos.y, z: c.pos.z - fz * 260 - fx * 60 }, c.vel, { turn: c.acc }); seen.push(rt.objective.progress); }; })() });
  say('behind it they do not see him: told to go ahead', r.says.some((x) => /görmüyorlar: öne geç/.test(x)) && r.result.ok, brief(r));
  // how they answer: late, and as gently as their aircraft allows
  for (const [id, who, lo, hi, g] of [['tr-telsiz', 'yolcu', 8, 16, 1.4], ['tr-kim', 'kim', 13, 24, 1.8], ['tr-gece-alarm', 'karanlik', 11, 24, 1.8]]) {
    const p = base(); let asked = -1, first = -1, max = 0, load = 0, lit = 0, dark = 0, follow = 0;
    r = await flyMission(id, { world: W, secs: 500, pilot: p, watch: (f, rt, t) => {
      const c = rt.systems.air.find(who); if (!c) return; const o = rt.objective; load = Math.max(load, c.n ?? 0);
      if (o.def.type !== 'air-rock' && asked < 0 && c.lights.nav) dark++;
      if (o.asked && asked < 0) asked = t;
      if (asked >= 0 && t - asked < 18) { if (first < 0 && Math.abs(c.roll) > 5) first = t - asked; max = Math.max(max, Math.abs(c.roll)); if (c.lights.landing) lit++; }
      if (c.brain.mode === 'follow') follow++;
    } });
    say(`${id}: they answer after 3 to 8 s, rock ${lo}–${hi}° and flash their lights`, r.result.ok && first > 2.5 && first < 8 && max > lo && max < hi && lit > 20, `after ${first.toFixed(1)} s, ${max.toFixed(0)}°, lit ${lit} frames, ${load.toFixed(2)} g`);
    say(`${id}: nothing sudden`, load < g, `${load.toFixed(2)} g`);
    if (id === 'tr-gece-alarm') say('the dark one shows no light before he is beside it', dark === 0, dark);
    if (id === 'tr-telsiz') { say('it follows, and lowers its wheels for the runway', follow > 3000 && r.rt.systems.air.find(who)?.brain.lowered, `${follow} frames`); }
  }
  // the same flights without the assisted flight, which is on unless the player switches it off
  for (const id of ['tr-alarm', 'tr-kim', 'tr-telsiz', 'tr-gece-alarm', 'tr-refakat']) { r = await flyMission(id, { world: W, secs: 500, pilot: base(), assist: false }); say(`${id}: without the assisted flight`, r.result.ok && r.result.stars >= (id === 'tr-alarm' ? 2 : 3), brief(r)); }
  // again: nobody left over, another event
  const names = new Set(); let count = 0;
  r = await flyMission('tr-nobet', { world: W, params: { seed: 5 }, secs: 2, pilot: () => {} });
  let prev = '', same = 0;
  for (let i = 0; i < 12; i++) { r.rt.resetFlight(); const a = r.rt.systems.air; names.add(a.scene.name); if (a.scene.kind === prev) same++; prev = a.scene.kind; count = Math.max(count, a.crafts.length); }
  say('a new attempt: a new event, nobody left over', names.size >= 3 && same === 0 && count <= 1, `${[...names].join(', ')} · ${count} aircraft`);
  console.log(JSON.stringify(out)); process.exit(0);
}
/** Players who do something else than they are told: the mission goes on, or says why not. */
if (args[0] === 'odd') {
  const W = trWorld({ fields: ['LTBF', 'LTBU', 'LTAP', 'LTBL', 'LTBY'] }), out = [], say = (name, ok, text = '') => out.push({ name, ok: !!ok, text: String(text) });
  const { traffic, ownContacts } = await import('../src/avionics/nav.js'), turned = (a, b) => Math.abs(((a - b + 540) % 360 + 360) % 360 - 180);
  // the airliner behind him: steady, whatever he does in the first minute
  const lead = async (first) => {
    const p = pilot(); let off = 0, far = 0, flips = 0, side = 0;
    const r = await flyMission('tr-telsiz', { world: W, secs: 600, pilot: (f, inp, rt, t) => { const o = rt.objective; if (o.def.type === 'air-lead' && first && first(f, inp, o)) return; p(f, inp, rt, t); }, watch: (f, rt) => {
      const o = rt.objective, c = rt.systems.air.find('yolcu'); if (o.def.type !== 'air-lead' || c.brain.mode !== 'follow') return;
      off = Math.max(off, turned(c.hdg, f.heading)); far = Math.max(far, near(f, c)); const b = c.roll > 8 ? 1 : c.roll < -8 ? -1 : 0; if (b && b !== side) { if (side) flips++; side = b; }
    } });
    return { r, off, far, flips, text: `${brief(r)} · ${Math.round(off)}° off his heading, ${Math.round(far)} m, ${flips} times from one bank to the other` };
  };
  const near = (f, c) => c.pos.distanceTo(f.position), hold = (secs, kt, by = 0) => (f, inp, o) => { if (o.t > secs) return false; o.h0 ??= f.heading; fly(f, inp, by ? f.heading + by : o.h0, 0, kt, { maxBank: 22 }); return true; };
  let L = await lead(null); say('he leads as he should: it follows calmly', L.r.result.ok && L.off < 40 && L.flips <= 2 && L.far < 3500, L.text);
  L = await lead(hold(60, 262)); say('a minute beside it first: it stays with him', L.r.result.ok && L.off < 45 && L.far < 3500, L.text);
  L = await lead(hold(40, 330)); say('330 kt for 40 s: it stays with him', L.r.result.ok && L.off < 45, L.text);
  L = await lead(hold(20, 250, 90)); say('he turns the wrong way first: it comes along', L.r.result.ok, L.text);
  // off before the bell
  const early = pilot(); let rang = false;
  let r = await flyMission('tr-nobet', { world: W, params: { seed: 11 }, secs: 540, pilot: (f, inp, rt, t) => { const o = rt.objective.cur; if (o.left > 0) { inp.throttle = 1; if (f.ias > f.vSpeeds.vr) inp.pitch = 0.4; return; } rang = true; early(f, inp, rt, t); } });
  say('off before the bell: it rings, no points for the start, the watch goes on', rang && r.result.ok && r.rows.some((x) => x[0] === 'Kalkış' && x[1] === 'alarmdan önce' && !x[2]), `${brief(r)} · ${r.rows.map((x) => x.join(' ')).join(', ')}`);
  // a tanker that does not take the call
  const calls = []; let gone = false, now = 0;
  r = await flyMission('tr-devriye', { world: W, secs: 40, pilot: (f, inp, rt, t) => {
    now = t; const air = rt.systems.air; air.tanker ||= { trip: null, full: false, active: false, key: 'F2', call() { calls.push(now); }, watch() {}, reset() {} };
    if (t > 20) { gone = true; air.tanker.trip = t < 25 ? { range: 900, unit: { frame: { position: f.position }, boom: { stage: 'clear' } }, transfer: { level: 0 }, assisted: true } : null; }
    fly(f, inp, 88, 0, 400);
  } });
  say('a call that is not taken is repeated; one he sent away he calls himself', calls.filter((t) => t < 20).length >= 3 && calls.every((t) => t < 26) && gone && /Yeniden çağır: F2/.test(r.rt.objective.progress), `${calls.map((t) => t.toFixed(0)).join(', ')} s · ${r.rt.objective.progress}`);
  // nobody there: the displays make nobody up; and a new attempt has only its own
  r = await flyMission('tr-nobet', { world: W, params: { seed: 32 }, secs: 1, pilot: () => {} });
  const a = r.rt.systems.air; say('a false alarm: nobody on the radar either', a.scene.name === 'Yanlış alarm' && ownContacts() && traffic(0).length === 0, `${a.scene.name}, ${traffic(0).length}`);
  let wrong = 0; for (let i = 0; i < 10; i++) { r.rt.resetFlight(); if (traffic(0).length !== a.crafts.length || traffic(0).some((x) => !a.crafts.includes(x.craft))) wrong++; } say('after "Tekrar dene" the radar shows the new aircraft only', wrong === 0, wrong);
  console.log(JSON.stringify(out)); process.exit(0);
}
/** What is told to the radio, when, and with which values; and what is written where nobody says it. */
if (args[0] === 'radio') {
  const W = trWorld({ fields: ['LTBF', 'LTBU', 'LTAP', 'LTBL', 'LTBY'] }), out = [], say = (name, ok, text = '') => out.push({ name, ok: !!ok, text: String(text) });
  const { bearing } = await import('../src/missions/util.js');
  let marks = 0, lift = 9, drop = 0;      // close by, the pointer's mark on an aircraft: how far under it (its lengths, m)
  const listen = async (id, o = {}) => {
    const log = []; let on = false, now = 0, last = null;
    const r = await flyMission(id, { world: W, secs: 620, ...o, watch: (f, rt, t) => {
      now = t; last = f; const a = rt.systems.air; if (!on) { on = true; a.heard = (e, d) => { const at = rt.objective.target, c = a.crafts[0] || at; log.push({ e, t: now, d, up: !f.onGround, brg: c && bearing(f.position.x, f.position.z, (c.pos || c).x, (c.pos || c).z), km: c && Math.hypot((c.pos || c).x - f.position.x, (c.pos || c).z - f.position.z) / 1000, ft: c && (c.pos || c).y / 0.3048 }); }; }
      const ob = rt.objective, m = ob.def.id && a.find(ob.def.id);
      if (m && ob.target && ob.status === 'active' && ['air-place', 'air-rock', 'air-stay', 'air-join'].includes(ob.def.type) && Math.hypot(ob.target.x - m.pos.x, ob.target.z - m.pos.z) < 0.01 && f.position.distanceTo(m.pos) < 380) { marks++; lift = Math.min(lift, (m.pos.y - ob.target.y) / m.T.length); drop = Math.max(drop, m.pos.y - ob.target.y); }
      o.watch?.(f, rt, t);
    } });
    for (const x of log) if (!LISTS[id].includes(x.e)) say(`${id}: '${x.e}' is not on its list`, false);
    return { r, log, names: log.map((x) => x.e).join(' '), of: (e) => log.find((x) => x.e === e) };
  };
  let L = await listen('tr-gece-alarm', { pilot: pilot() });
  say('night: alarm, the tower, where it is, who it is, their answer, stay, go home: in this order', L.r.result.ok && L.names === 'alarm takeoff contact-look identified answer stay released', L.names);
  const c = L.of('contact-look'); say('where it is: as it is at that moment', c && c.up && Math.abs(((c.d.brg - c.brg + 540) % 360) - 180) < 2 && Math.abs(c.d.km - c.km) < 0.4 && Math.abs(c.d.ft - c.ft) < 200, c && `${Math.round(c.d.brg)}°, ${c.d.km.toFixed(1)} km, ${Math.round(c.d.ft)} ft`);
  say('the tower clears him while he still stands there', L.of('takeoff') && !L.of('takeoff').up && L.of('takeoff').t - L.of('alarm').t < 5, L.of('takeoff')?.t.toFixed(1));
  say('what it is: its kind and its registration reach the radio, and the centre calls it unidentified no more', /TC-GÖK/.test(L.of('identified')?.d.craft) && /pervaneli/.test(L.of('identified').d.craft) && L.r.says.some((x) => /^Sen: .*TC-GÖK/.test(x)) && !L.r.says.slice(L.r.says.findIndex((x) => /TC-GÖK/.test(x))).some((x) => /tanımsız/i.test(x)), L.r.says.join(' | '));
  say('nothing sounds here: everything is written, whoever says it', [/^BHM: .*(tanımsız|temas)/i, /İstikamet \d{3}/, /yanında|eşlik/i, /ayrılabilir|serbest/i].every((x) => L.r.says.some((y) => x.test(y))), L.r.says.join(' | '));
  L = await listen('tr-alarm', { pilot: pilot() }); say('the first alert: nobody there after all, the wingman comes, home', L.r.result.ok && L.names === 'alarm takeoff wing-up contact-look false-alarm join home', L.names);
  L = await listen('tr-kim', { pilot: pilot() }); say('who is this: no alarm, no tower in the air', L.r.result.ok && L.names === 'contact-look identified answer stay released', L.names);
  let lamps = 0, still = 0; L = await listen('tr-kim', { pilot: pilot(), watch: (f, rt) => { const a = rt.systems.air; if (a.blink.mine) return; const was = a.blink; a.blink = (t) => { rt.objective.def.type === 'air-rock' ? lamps++ : still++; was(t); }; a.blink.mine = true; } });
  say('the lights flash only while the wings are rocked', lamps > 60 && !still, `${lamps} frames, elsewhere ${still}`);
  L = await listen('tr-refakat', { pilot: pilot() }); say('escort: stay with it, their answer, you may leave', L.r.result.ok && L.names === 'stay answer released', L.names);
  say('beside an aircraft the mark stands under it, not on it', marks > 1000 && lift >= 0.3 && drop < 25, `${marks}: ${lift.toFixed(2)} lengths, ${drop.toFixed(0)} m`);
  let kept = 0, app = 0; const T = pilot();
  L = await listen('tr-telsiz', { pilot: T, watch: (f, rt) => { if (rt.objective.def.type !== 'air-overfly' || !f.gearHandleDown) return; kept = f.assist?.app ? kept + 1 : 0; app = Math.max(app, kept); } });
  say('the silent airliner: it follows him, you may leave', L.r.result.ok && L.names === 'contact-look lead-in released', L.names);
  say('the wheels lowered as a signal are not taken for a landing', app < 10, `${app} frames`);
  // a false alarm: over the field, or on the ground there
  const none = { params: { seed: 32 } };
  L = await listen('tr-nobet', { ...none, pilot: pilot() }); say('false alarm, home over the field', L.r.result.ok && L.names === 'alarm takeoff contact-look false-alarm' && L.r.rows.some((x) => x[1] === 'meydanın üstünden'), `${L.names} · ${brief(L.r)}`);
  const over = L.r.result.score;
  L = await listen('tr-nobet', { ...none, pilot: pilot({ land: true }) }); say('… or landed there: more points', L.r.result.ok && L.names.endsWith('cleared landed') && L.r.result.score > over + 300 && L.r.result.stars === 3, `${L.names} · ${brief(L.r)}`);
  // seen the second time; a wing tipped too little
  const twice = pilot(); L = await listen('tr-nobet', { params: { seed: 11 }, pilot: (f, inp, rt, t) => { const a = rt.systems.air.crafts[0]; if (a && !twice.deaf && a.brain.signal && rt.objective.cur?.def.type === 'air-rock') { twice.deaf = 1; const go = a.brain.signal; let n = 0; a.brain.signal = (w) => { if (w === 'ask' && !n++) { a.brain.missed++; return; } go(w); }; } twice(f, inp, rt, t); } });
  say('they did not see him: said, and again', L.r.result.ok && L.names.includes('no-answer answer'), L.names);
  let shy = 0; const S = pilot(); L = await listen('tr-kim', { pilot: (f, inp, rt, t) => { S(f, inp, rt, t); const o = rt.objective; if (o.def.type === 'air-rock' && !o.asked && shy < 14) { shy += 1 / 60; inp.roll = clamp((8 * Math.sign(Math.sin(t * 2.4)) - f.roll) * 0.05, -0.5, 0.5); } } });
  say('he tips the wings too little: told to bank more', L.r.result.ok && L.r.says.some((x) => /Daha çok yatır/.test(x)), L.r.says.join(' | '));
  // leaves it alone on the way out: called back, the way does not count meanwhile
  let gone = 0; const G = pilot(); L = await listen('tr-kim', { pilot: (f, inp, rt, t) => { if (rt.objective.def.type === 'air-stay' && gone < 30) { gone += 1 / 60; fly(f, inp, f.heading - 60, 0, 420); return; } G(f, inp, rt, t); } });
  say('he leaves it on its way out: told to come back, and it still ends well', L.r.result.ok && L.r.says.some((x) => /yanına dön/.test(x)), L.r.says.join(' | '));
  // every event a mission tells is on its list, and every flight that has a list says nothing else
  for (const id of ['tr-alarm', 'tr-kim', 'tr-telsiz', 'tr-gece-alarm', 'tr-devriye', 'tr-refakat', 'tr-nobet']) say(`${id}: a list of what may be said`, Array.isArray(LISTS[id]) && LISTS[id].length > 1, LISTS[id]?.join(' '));
  console.log(JSON.stringify(out)); process.exit(0);
}
/** The way home flown in every way but the usual one, and the wheels let down where nobody lands. */
if (args[0] === 'home') {
  const W = trWorld({ fields: ['LTBF', 'LTBU', 'LTAP', 'LTBL', 'LTBY'] }), out = [], say = (name, ok, text = '') => out.push({ name, ok: !!ok, text: String(text) });
  const step = (rt) => (rt.objective?.def.type === 'air-duty' ? rt.objective.cur : rt.objective), at = (rt) => rt.systems.air.home, way = (f, h) => bearing(f.position.x, f.position.z, h.x, h.z);
  /** A false alarm (watch 53), flown as usual until he is sent home: then as `go` does. */
  const back = (go, secs = 420) => { const p = pilot(); let since = -1; return flyMission('tr-nobet', { world: W, params: { seed: 53 }, secs, pilot: (f, inp, rt, t) => { if (step(rt)?.def.type !== 'air-home') return p(f, inp, rt, t); if (since < 0) since = t; go(f, inp, rt, t - since); } }); };
  for (const kt of [420, 500, 600]) { const r = await back((f, inp, rt) => fly(f, inp, way(f, at(rt)), clamp((at(rt).y + 700 - f.position.y) / 8, -30, 30), kt, { ab: kt > 500 })); say(`home at ${kt} kt: over the field, not round it`, r.result.ok && r.result.time < (kt > 500 ? 400 : 300), brief(r)); }
  let r = await back((f, inp, rt) => fly(f, inp, way(f, at(rt)), clamp((at(rt).y + 170 + Math.max(0, Math.hypot(at(rt).x - f.position.x, at(rt).z - f.position.z) - 3000) * 0.12 - f.position.y) / 6, -25, 25), 330)); say('home low over the field, the wheels up: it counts', r.result.ok, brief(r));
  r = await back((f, inp, rt, t) => { if (t > 20 && t < 20.02) f.command('gear'); f.assist?.cancelApproach?.(true); fly(f, inp, way(f, at(rt)), clamp((at(rt).y + 500 - f.position.y) / 8, -20, 20), 240); }, 330);
  say('over the field with the wheels down and no landing: told what to do', r.says.some((x) => /Takımların açık/.test(x)), r.says.join(' | '));
  // the wheels down too early, on the way to the runway: no landing begins, and whoever lets go then stays in the air
  for (const km of [14, 6, 3]) {
    const p = pilot(); let down = false, low = 1e9, app = 0, over = false;
    r = await flyMission('tr-telsiz', { world: W, secs: 330, pilot: (f, inp, rt, t) => {
      if (f.pendingThrottle != null && down) { inp.throttle = f.pendingThrottle; f.pendingThrottle = null; }      // (as src/flight/input.js does)
      if (f.assist?.app) app++; const o = step(rt); if (down) { inp.pitch = inp.roll = 0; over ||= o?.def.type === 'air-overfly'; low = Math.min(low, f.agl); return; }
      p(f, inp, rt, t); if (o?.def.type === 'air-lead' && o.t > 5 && Math.hypot(o.def.x - f.position.x, o.def.z - f.position.z) < km * 1000) { down = true; f.command('gear'); if (inp.air) f.command('speedbrakeRelease'); }
    } });
    say(`wheels down ${km} km before the runway, then hands off: no landing, no crash`, down && over && app <= 2 && low > 100 && r.result.reason === 'no end', `${brief(r)}, lowest ${Math.round(low)} m`);
  }
  // far behind it the way out does not count
  let far = 0, left0 = -1, left1 = -1; const F = pilot(); r = await flyMission('tr-kim', { world: W, secs: 420, pilot: (f, inp, rt, t) => { const o = step(rt); if (o?.def.type === 'air-stay' && far < 60) { far += 1 / 60; const c = rt.systems.air.find('kim'); if (c.pos.distanceTo(f.position) > 900) { if (left0 < 0) left0 = o.left; left1 = o.left; } if (far < 14) fly(f, inp, bearing(0, 0, c.vel.x, c.vel.z) - 70, 0, 280); else to(f, inp, { x: c.pos.x - c.vel.x * 12, y: c.pos.y, z: c.pos.z - c.vel.z * 12 }, c.vel); return; } F(f, inp, rt, t); } });
  say('1.5 km behind it for a minute: that way does not count', r.result.ok && left0 > 0 && left0 - left1 < 1 && r.says.some((x) => /yanına dön/.test(x)), `${Math.round(left0)} → ${Math.round(left1)} m to go · ${r.rows.map((x) => x.join(' ')).join(' · ')}`);
  // tips only the one wing
  let one = 0; const O = pilot(); r = await flyMission('tr-kim', { world: W, secs: 420, pilot: (f, inp, rt, t) => { O(f, inp, rt, t); const o = step(rt); if (o?.def.type === 'air-rock' && !o.asked && one < 16) { one += 1 / 60; inp.roll = clamp(((Math.sin(one * 1.6) > 0 ? -30 : 0) - f.roll) * 0.05, -0.6, 0.6); } } });
  say('tips only the left wing: told how', r.result.ok && r.says.some((x) => /önce sola, sonra sağa/.test(x)), r.says.join(' | '));
  console.log(JSON.stringify(out)); process.exit(0);
}
/** This file runs itself once per share of the flights, all at the same time. */
if (args[0] === 'part') {
  const [, k, n, id] = args, W = trWorld({ fields: ['LTBF', 'LTAP', 'LTBU', 'LTBL', 'LTBY'] }), out = [];
  for (const [i, F] of FLIGHTS.filter((x) => !id || x.id === id).entries()) {
    if (i % +n !== +k) continue;
    const log = verbose ? (s) => console.error('      ' + s) : null, p = pilot({ log, land: F.land });
    const heard = new Set(), ear = (rt) => { const a = rt.systems.air; if (a) a.heard ||= (e) => heard.add(e); };
    const r = await flyMission(F.id, { world: W, day: F.day, params: F.params, pilot: F.novice ? novice(p, F.novice) : F.clumsy ? clumsy(p, F.clumsy) : p, secs: 700,
      watch: (f, rt, t) => { ear(rt); if (log && Math.abs(t % 10) < 1 / 60) log(`${t.toFixed(0)} s  ${Math.round(f.airspeed / KT)} kt ${Math.round(f.position.y)} m  bank ${Math.round(f.roll)}  «${rt.objective.progress}»`); } });
    if (log) { for (const x of r.rows) log(x.join(' · ')); log(r.says.join(' | ')); }
    const best = r.rt.mission.score.duty ? r.result.score <= 2500 : true;
    out.push({ i, F, ok: r.result.ok && r.result.stars >= F.stars && r.result.stars <= (F.most || 3) && best && r.warned < 3 && !(F.land && !r.card) && !(r.result.time > (F.by || 1e9)), text: brief(r), scene: r.rt.systems.air.scene?.name || '', heard: [...heard], extra: [...heard].filter((e) => !LISTS[F.id].includes(e)) });
  }
  console.log(JSON.stringify(out)); process.exit(0);
}
const { spawn } = await import('node:child_process'), { fileURLToPath } = await import('node:url'), N = Math.max(2, Math.min(6, (await import('node:os')).availableParallelism() - 3));
/** This file with other arguments, its last line of output as JSON. */
const self = (...a) => new Promise((done, fail) => {
  const c = spawn(process.execPath, [fileURLToPath(import.meta.url), ...a.map(String), ...(verbose ? ['-v'] : [])], { stdio: ['ignore', 'pipe', verbose ? 'inherit' : 'ignore'] }); let s = '';
  c.stdout.on('data', (d) => { s += d; }); c.on('close', (code) => (code ? fail(new Error(`${a.join(' ')}: ${code}`)) : done(JSON.parse(s.trim().split('\n').pop()))));
});
const parts = Array.from({ length: N }, (_, k) => self('part', k, N, ...args));
const tanks = args.length && args[0] !== 'tr-devriye' ? [] : [['on its own', 'auto', '-', 1], ['the stick moves his place', 'hand', '-', 3], ['by hand, no help', 'raw', '-', 3], ['by hand with real keys', 'keys', '-', 3], ['by hand with a real gamepad', 'kol', '-', 3], ['sent away and called again', 'away', '-', 0], ['again from the start', 'retry', '-', 0], ...DAYS.map((day) => [`on ${day}`, 'auto', day, 1])].map(([name, how, day, stars]) => [name, stars, self('tanker', how, day)]);
const others = !args.length || args[0] === 'behaviour' ? Promise.all([self('wrong'), self('odd'), self('radio'), self('home')]).then((x) => x.flat()) : [];
for (const [name, stars, run] of tanks) {
  const r = await run;
  check(`tr-devriye, ${name}`, r.ok && (r.stars === stars || !stars) && r.fuel[0] < 1700 && r.fuel[1] > 3000 && r.warm >= 1, `${r.text}, fuel ${Math.round(r.fuel[0])} → ${Math.round(r.fuel[1])} kg`);
  const L = r.lead;
  check(`tr-devriye, ${name}: the leader first`, L.linked > (name === 'again from the start' ? 100 : 60) && !L.turn && L.own > 0 && L.near > 30 && (L.jump < 6 && L.bank < 12 || name.startsWith('sent away')) && L.right > 40 && L.end < 300,   // (he falls back at first from a fighter that has no more fuel than it has, then runs past it: 243 m ahead as the mission ends)
    `${Math.round(L.linked)} s on the boom, never nearer than ${Math.round(L.near)} m, at most ${L.jump.toFixed(1)} m/s beside the tanker, ${L.bank.toFixed(0)}° of bank, ${Math.round(L.right)} m to the right while the player fuels from ${Math.round(L.own)} s on, ${Math.round(L.end)} m away at the end`);
}
if (tanks.length) {
  const r = await self('tanker', 'stuck', '-');
  check('tr-devriye, taken over and never on the boom: told how to hand it back, and that ends well', r.ok && r.hints === 2 && r.stars === 1 && r.hand === 'otomatik' && r.back - r.took < 125, `${r.text}, by hand from ${Math.round(r.took)} s, back at ${Math.round(r.back)} s`);
}
if (tanks.length) { const r = await self('tanker', 'idle', '-'); check('tr-devriye, nobody at the stick: full tanks, but not back on patrol', !r.ok && r.fuel[1] > 2500, `${r.text}, fuel ${Math.round(r.fuel[1])} kg`); }
for (const r of await others) check(r.name, r.ok, r.text.slice(0, 160));
const all = (await Promise.all(parts)).flat().sort((a, b) => a.i - b.i);
for (const { F, ok, text, scene } of all) check(`${F.id}${F.day ? ` on ${F.day}` : ''}${F.params ? ` watch ${F.params.seed}` : ''}${F.land ? ', landing' : ''}${F.novice ? ', his first flight' : F.clumsy ? ', unsteady hands' : ''}${scene ? `: ${scene}` : ''}`, ok, text);
for (const id of new Set(all.map((x) => x.F.id))) { const L = all.filter((x) => x.F.id === id), extra = new Set(L.flatMap((x) => x.extra)); check(`${id}: whatever it says on the radio is on its list`, !extra.size && L.some((x) => x.heard.length), `${[...new Set(L.flatMap((x) => x.heard))].join(' ')}${extra.size ? ` · not on it: ${[...extra].join(' ')}` : ''}`); }
for (const x of all.filter((x) => x.F.land)) if (!x.heard.includes('cleared') || !x.heard.includes('landed')) check(`${x.F.id}, landing: the tower clears him and sees him down`, false, x.heard.join(' '));
if (!args.length) check('a watch brings every kind of event', new Set(all.map((x) => x.scene).filter(Boolean)).size >= 4, [...new Set(all.map((x) => x.scene).filter(Boolean))].join(', '));
if (!args.length || args[0] === 'marks') await marks();
console.log(bad ? `${bad} FAILED` : 'all passed');
process.exit(bad ? 1 : 0);

/** Whose marks each paint carries: a Turkish aircraft has red ones and no blue, a Greek one blue ones and no red, the others neither
 *  nation's (counted on the maps themselves; one small patch of plain red is the glass of the wing-tip light). */
async function marks() {
  const { existsSync, readFileSync } = await import('node:fs'), { createRequire } = await import('node:module'), { PAINTS, DIR } = await import('../src/missions/systems/air/fleet.js');
  const file = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url)), lib = file('node_modules/three/examples/jsm/libs/basis/');
  if (!existsSync(file(`${DIR}f16-tr.glb`)) || !existsSync(`${lib}basis_transcoder.wasm`)) { console.log('SKIP  the marks: no asset files here'); return; }
  const m = { exports: {} }; new Function('module', 'exports', 'require', '__dirname', '__filename', `${readFileSync(`${lib}basis_transcoder.js`, 'utf8')};module.exports=BASIS`)(m, m.exports, createRequire(import.meta.url), lib, `${lib}x.js`);
  const B = await new Promise((ok) => { m.exports({ wasmBinary: readFileSync(`${lib}basis_transcoder.wasm`) }).then((b) => { delete b.then; b.initializeBasis(); ok({ b }); }); });
  for (const [type, P] of Object.entries(PAINTS)) for (const [paint, { nation, marks: list }] of Object.entries(P)) for (const phone of ['', '.phone']) {
    const path = file(`${DIR}${type}-${paint}${phone}.glb`); if (!existsSync(path)) continue;
    const buf = readFileSync(path), n = buf.readUInt32LE(12), j = JSON.parse(buf.subarray(20, 20 + n)), v = j.bufferViews[j.images[0].bufferView], at = 28 + n + (v.byteOffset || 0);
    const k = new B.b.KTX2File(new Uint8Array(buf.subarray(at, at + v.byteLength))), all = k.getWidth() * k.getHeight(); k.startTranscoding();
    const px = new Uint8Array(k.getImageTranscodedSizeInBytes(0, 0, 0, 13)); k.transcodeImage(px, 0, 0, 0, 13, 0, -1, -1); k.close(); k.delete();
    let red = 0, blue = 0;
    for (let i = 0; i < px.length; i += 4) { const r = px[i], g = px[i + 1], b = px[i + 2]; if (r > 140 && g < 70 && b < 70) red++; else if (b > 110 && r < 60 && g < 110 && b - g > 45) blue++; }
    const r = red / all * 1e6, b = blue / all * 1e6, patch = 260;      // (parts of a million; the glass: 32² of 2048²)
    const ok = nation === 'tr' ? r > 1500 && b === 0 && list.every((x) => !/blue|Greek/i.test(x)) : nation === 'gr' ? b > 2500 && r < patch && list.every((x) => !/red|Turkish/i.test(x)) : r < patch && b < 600 && !list.some((x) => /roundel|flag/i.test(x));
    check(`${type} '${paint}'${phone && ' (phone)'}: ${nation === 'tr' ? 'Turkish marks, nothing Greek' : nation === 'gr' ? 'Greek marks, nothing Turkish' : 'no nation'}`, ok, `red ${Math.round(r)}, blue ${Math.round(b)} per million · ${list.join(', ') || 'none'}`);
  }
}
