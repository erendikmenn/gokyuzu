// The test pilot (tools/missions/): it can fly at all. Its drills are flown in Node with the real flight models, ground, runtime and input code, by the
// good pilot (gamepad) and the clumsy one (keys); the way it draws is a way an aircraft can fly; what its hands do is what the game reads.
// So a mission that fails in tools/missions/ says something about the mission.   Run: node tests/missions-pilot.test.mjs
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { missing } from './tr-mission-flight.mjs';
import { curve, unexpo } from '../tools/missions/pilot.js';
import { createHands } from '../tools/missions/hands.js';
import { createInput } from '../src/flight/input.js';
import { createLook } from '../tools/missions/look.js';
import { GROUPS } from '../src/sim/schema.js';

let failed = 0, n = 0;
const check = (name, ok, detail = '') => { n++; if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`); };

// the way: starts and ends where it should, in the direction it should, never turns tighter than its radius, and no other of its kind is far shorter
{
  let worst = 0, tight = 0, long = 0, r = 7;
  const rnd = () => { r = (r * 16807) % 2147483647; return r / 2147483647; };
  for (let k = 0; k < 400; k++) {
    const a = { x: rnd() * 9000, z: rnd() * 9000, h: rnd() * 360 }, b = { x: rnd() * 9000, z: rnd() * 9000, h: rnd() * 360 }, R = 400 + rnd() * 1500, p = curve(a, b, R), e = p[p.length - 1], f = p[p.length - 2];
    const h = Math.atan2(e.x - f.x, -(e.z - f.z)) * 180 / Math.PI, turn = Math.abs(((h - b.h) % 360 + 540) % 360 - 180);
    worst = Math.max(worst, Math.hypot(e.x - b.x, e.z - b.z) + (turn > 3 ? turn * 10 : 0));
    for (let i = 2; i < p.length; i++) { const h1 = Math.atan2(p[i - 1].x - p[i - 2].x, p[i - 1].z - p[i - 2].z), h2 = Math.atan2(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z), d = Math.abs(((h2 - h1) * 180 / Math.PI + 540) % 360 - 180) * Math.PI / 180, s = (p[i].s - p[i - 2].s) / 2; if (s > 1) tight = Math.max(tight, d / s * R); }
    long = Math.max(long, p.length_ / (Math.hypot(b.x - a.x, b.z - a.z) + 4 * Math.PI * R));
  }
  check('the way between two places and headings arrives there, with turns no tighter than asked', worst < 1 && tight < 1.03 && long < 1, `${worst.toFixed(2)} m, ${tight.toFixed(3)} R`);
  check('the stick for a share of an axis undoes the law\'s curve', [0, 0.1, 0.5, 0.9, 1].every((v) => [0, 0.3, 0.6].every((e) => { const s = unexpo(v, e); return Math.abs(s * ((1 - e) + e * s * s) - v) < 1e-6; })));
}

// the hands: what is asked for arrives in the game's own input code, through the afterburner's stop too
class Key extends Event { constructor(type, code) { super(type, { cancelable: true }); this.code = code; this.key = code; } }
for (const kind of ['pad', 'keys']) {
  const target = new EventTarget(), input = createInput(target), spec = (await import('../src/aircraft/f16/spec.js')).default, pressed = [];
  input.setAircraft(spec); input.setThrottle(0.5); globalThis.__game = {};
  for (const a of ['gear', 'speedbrake', 'flapsDown', 'autopilot']) input.on(a, () => pressed.push(a));
  const h = createHands(kind, { target, state: () => input.state, detent: () => spec.abDetent, category: 'fighter', Key: (t, c) => new Key(t, c) }), want = { pitch: 0, roll: 0, yaw: 0, lever: 0.5, brake: 0, press: [], flare: false };
  let off = 0, sum = 0;
  const go = (w, s) => { Object.assign(want, { press: [] }, w); for (let t = 0; t < s; t += 1 / 60) { h.move(want); input.update(1 / 60); want.press = []; } };
  for (const v of [0.2, -0.5, 0.8, 0]) { go({ pitch: v, roll: -v }, 1.2); sum = 0; for (let k = 0; k < 60; k++) { h.move(want); input.update(1 / 60); sum += input.state.pitch; } off = Math.max(off, Math.abs(sum / 60 - v), Math.abs(input.state.roll + v)); }
  go({ lever: 1 }, 4); const up = input.state.throttle; go({ lever: 0.3 }, 5); const down = input.state.throttle;
  go({ press: ['gear'] }, 0.2); go({ press: ['speedbrake'] }, 0.2); go({ press: ['gear'] }, 0.2);
  check(`${kind}: stick, throttle through the detent both ways, one press per press`, off < (kind === 'pad' ? 0.01 : 0.12) && up > 0.97 && Math.abs(down - 0.3) < 0.05 && pressed.join() === 'gear,speedbrake,gear', `off by ${off.toFixed(3)}, up ${up.toFixed(2)}, down ${down.toFixed(2)}, ${pressed}`);
  h.letGo(); input.update(1 / 60);
}

// it reads nothing from the flight that the page's FlightView does not have (in Node it gets the model itself, which has more)
{
  const has = (id) => new Set(GROUPS.find((g) => g.id === id).fields.map((f) => f.name)), root = has('root'), strange = new Set();
  const spy = (id, o) => new Proxy(o, { get: (t, k) => { if (typeof k === 'string' && !has(id).has(k) && !GROUPS.some((g) => g.parent === id && g.key === k)) strange.add(`${id}.${k}`); return t[k]; } });
  const v = { x: 0, y: 0, z: 0 }, f = spy('root', { position: v, velocity: v, ias: 0, heading: 90, pitch: 0, roll: 0, onGround: true, autopilot: spy('autopilot', { on: false }), assist: spy('assist', { on: true }), vSpeeds: spy('vSpeeds', {}) });
  const w = createLook({ world: { getGroundHeight: () => 0 }, spec: {}, ends: [{ x: -100, z: 0, dx: 1, dz: 0, course: Math.PI / 2, length: 1500 }] })(f, null, 1 / 60);
  check('what it sees is in the FlightView too; a short runway under it is seen as one', root.size > 40 && !strange.size && w.short && w.assist, [...strange].join());
}

if (missing) console.log(`SKIP the drills: ${missing}`);
else {
  const { MISSIONS } = await import('../src/missions/tr/catalog.js'), { ENDS, useRunways } = await import('../src/missions/tr/geo.js'), { drills } = await import('../tools/missions/drill.mjs'), { flyNode } = await import('../tools/missions/rig.mjs');
  useRunways(JSON.parse(readFileSync(new URL('../data/tr/runways.json', import.meta.url))));
  const list = drills(ENDS), count = MISSIONS.length; MISSIONS.push(...list);
  const both = ['land-f16', 'up-nf5', 'gates-uh60', 'orbit-f16', 'hover-uh60', 'pad-uh60'], good = ['circuit-f4', 'gates-f4', 'land-a320neo', 'land-b737', 'land-kaan'];
  for (const [skill, names] of [['good', [...both, ...good]], ['clumsy', both]]) for (const id of names) {
    const r = await flyNode(id, { skill, secs: 900 });
    check(`${id}, ${skill} pilot (${r.hands})`, r.result.ok && !r.notes.length, r.result.ok ? `${Math.round(r.result.time)} s${r.card ? `, landing ${r.card.points}` : ''}` : r.result.reason);
  }
  MISSIONS.length = count;
}

// the pilot has a way for every step a mission may ask for (one it does not know it flies past: the mission looks broken)
{
  const { createPilot } = await import('../tools/missions/pilot.js'), { addSystems } = await import('../tools/missions/systems.js'), P = createPilot({}), read = (f) => readFileSync(new URL(`../src/missions/${f}`, import.meta.url), 'utf8');
  addSystems(P); const strange = new Set(), asked = new Set();
  for (const f of ['systems/air/steps.js', 'systems/combat/aims.js', 'systems/rescue/objectives.js', 'systems/show/objectives.js']) {
    const src = read(f), all = /export const objectives = \{([^;]*)\};/.exec(src)?.[1]; if (!all) { strange.add(`${f}: no list found`); continue; }
    for (const [, type, cls] of all.matchAll(/'?([a-z][\w-]*)'?\s*:\s*([A-Z]\w*)/g)) {
      const as = new RegExp(`class ${cls} [\\s\\S]*?super\\(\\{[^}]*type: '([\\w-]+)'`).exec(src.slice(src.indexOf(`class ${cls} `)).split(/\n(?:export )?class /)[0])?.[1] || type;      // (a pick-up in the hover says that it is a hover)
      asked.add(type); if (!P.knows(as)) strange.add(type);
    }
  }
  check('the pilot knows every step of the mission systems', !strange.size && asked.size > 20, strange.size ? [...strange].join(', ') : `${asked.size} steps`);
}

// what spoils a flight that reached its end
{
  const { faults, line } = await import('../tools/missions/fly.mjs'), R = { id: 'x', skill: 'good', hands: 'pad', device: 'desktop', result: { ok: true, stars: 3, score: 1, time: 10 } };
  check('a clean flight has no faults', !faults(R) && line(R).startsWith('PASS'));
  check('an error in the console is a fault', line({ ...R, errors: ['[pageerror] x'] }).startsWith('FAULT'));
  check('something over the picture is a fault', /gkl over the picture 0–9 s, blurs it/.test(line({ ...R, over: { 'div.gkl': { from: 0, to: 9, blur: true } } })));
  const two = { 'toast × cue': { from: 3, to: 15, n: 5, px: 1815, real: 1.6 } }, fast = line({ ...R, rate: 2, clash: two }), slow = line({ ...R, rate: 1, clash: two });
  check('text over text: on a hurried clock the line says so, and how long it really was', /hurried clock.*3–15 s, really 1\.6 s/.test(fast) && !/hurried/.test(slow), fast.slice(-140));
}

// how long nothing happens: a radio call in between counts, one after the end does not, and a record without words says nothing about it
{
  const { lulls } = await import('../tools/missions/table.mjs'), events = [{ t: 0.1, phase: 'run', i: 0 }, { t: 40, phase: 'run', i: 1 }, { t: 300, phase: 'ending' }];
  const f = (words) => lulls({ events, words })?.map((g) => `${Math.round(g.s)}@${g.from}`).join();
  check('the longest stretches in which nothing happens', f([]) === '260@40' && f([[130, 'Leader: with you']]) === '170@130,90@40' && f([[90, 'a'], [140, 'b'], [190, 'c'], [245, 'd'], [310, 'late']]) === '' && f() === undefined, `${f([])} | ${f([[130, 'x']])}`);
}

// hands off: the page's pilot looks on, and no key, stick or button is touched (page.js as the browser gets it, with a small game around it)
{
  const { pilotScript } = await import('../tools/missions/fly.mjs'), { runInNewContext } = await import('node:vm');
  const flown = (skill, { def = { type: 'climb', alt: 3000 }, app = null, approach = null } = {}) => {
    let heard = null, touched = 0, frames = [], t = 0; const none = () => null, target = { dispatchEvent: () => { touched++; } };
    const view = { position: { x: 0, y: 900, z: 0 }, velocity: { x: 0, y: 0, z: -120 }, quaternion: { x: 0, y: 0, z: 0, w: 1 }, ias: 120, throttle: 0.5, assist: { on: true, app } };
    const rt = { phase: 'run', objective: { def, lands: def.type === 'land', onLanding: (card) => { heard = card.runway; } }, update() {}, ui: {}, debug: () => ({ t }) }; rt.objectives = [rt.objective];
    const page = { ...target, console, innerWidth: 1280, innerHeight: 720, performance: { now: () => t * 1000 }, requestAnimationFrame: (f) => frames.push(f), setInterval: none, clearInterval: none, addEventListener: none, navigator: {}, NodeFilter: { SHOW_TEXT: 4 }, document: { querySelector: none, querySelectorAll: () => [], body: { children: [] }, createRange: none, createTreeWalker: () => ({ nextNode: none }) },
      KeyboardEvent: class { constructor(type, o) { Object.assign(this, { type }, o); } }, __game: { def: { spec: { category: 'fighter' } }, input: { state: { pitch: 0, roll: 0, yaw: 0, throttle: 0.5 } }, view, mission: rt, world: { ground: () => 0, getGroundHeight: () => 0 } } };
    page.window = page; runInNewContext(pilotScript({ dt: 0 }), page); page.__fly.start({ skill, hands: 'keys', seed: 1, ends: [], approach });
    for (let i = 0; i < 240; i++) { t += 1 / 60; for (const f of frames.splice(0)) f(t * 1000); }
    rt.objective.onLanding({ runway: 'LTAC 03L', onRunway: true, stars: 3 }, { x: 1, z: 2 });
    return { touched, heard, samples: page.__fly.samples.length, apps: page.__fly.apps.map((x) => x[1]).join(), landed: page.__fly.landings.map((x) => `${x.runway} asked ${x.asked}`).join() };
  };
  let a, b, why = ''; try { a = flown('clumsy'); b = flown('idle'); } catch (e) { why = e.stack.split('\n').slice(0, 3).join(' '); }
  const land = { type: 'land', airports: ['LTAC'] }, app = { rw: { name: 'LTAC 03L' }, stage: 'in', dist: 9000 }; let c, d;
  try { c = flown('clumsy', { def: land, app, approach: 0 }); d = flown('clumsy', { def: land, app }); } catch (e) { why = e.stack.split('\n').slice(0, 3).join(' '); }
  check('"İnişe geç" flies: with --approach the sticks are let go; the runway the card names is noted, and what was asked', c?.touched === 0 && d.touched > 0 && c.apps === 'LTAC 03L in' && c.landed === 'LTAC 03L asked LTAC' && c.heard === 'LTAC 03L', why || JSON.stringify({ c, d }));
  check('hands off: the flight is watched and nothing is touched', a?.touched > 0 && b.touched === 0 && b.samples > 5, why || `with hands ${a.touched} keys, hands off ${b.touched}, ${b.samples} samples`);
}

// the browser tool gets as far as its scenes (fly.mjs and scenes.mjs import each other: once they waited for each other, and every scene ended without a word)
{
  const out = mkdtempSync(`${tmpdir()}/fly-`), r = spawnSync(process.execPath, [new URL('../tools/missions/fly.mjs', import.meta.url).pathname, '--out', out, '--do', 'menu', 'no such mission'], { encoding: 'utf8', timeout: 20000 });
  check('fly.mjs --do loads its scenes', r.status === 0 && !r.stderr, r.stderr.trim().split('\n')[0]); rmSync(out, { recursive: true, force: true });
}
console.log(failed ? `${failed} of ${n} FAILED` : `all ${n} passed`);
process.exit(failed ? 1 : 0);
