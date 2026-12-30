// The page's loop (src/app/main.js frame + simulate): an error in one part of the step, in every step, leaves the other parts and the
// picture alone and is told once; an error of the flight model itself still ends the step. The two functions run as they stand in the
// file, with stand-ins for everything they name (main.js needs a browser). Run: node tests/frame-parts.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8');
const cut = (from) => { const a = src.indexOf(from); assert.ok(a >= 0, `main.js: ${from}`); return src.slice(a, src.indexOf('\n}', a) + 2); };
const code = `${cut('\nfunction frame(ts) {')}\n${cut('\nconst partErrors = new Set();')}\n${cut('\nfunction simulate(dt, t0) {')}`;

/** 60 refreshes with `bad` (a part's name) throwing in every one: how often each part ran, how many pictures, what was told. */
function fly(bad) {
  const ran = {}, told = []; let drawn = 0, thrown = 0;
  const part = (name) => ({ update() { ran[name] = (ran[name] || 0) + 1; if (name === bad) throw new TypeError(`${name} is broken`); } });
  const any = () => new Proxy(function () {}, { get: (o, k) => (k === Symbol.toPrimitive ? () => 0 : k in o ? o[k] : any()), apply: () => any() });
  const view = { crashed: false, warnings: {} };
  const scope = {
    Math, Set, String, TypeError, performance, console, reportError: (e) => told.push(e.message), requestAnimationFrame() {},
    timer: { update() {}, getDelta: () => 1 / 60 }, simAcc: 0, panelWorkMs: 0, fpsAcc: 0, fpsFrames: 0, fpsCpu: 0, fpsHitch: false, renderCount: 0, lastInteraction: 0, displayAcc: 1, displayInterval: 0,
    resizedUnderCover: false, wasUnderMap: false, displaysStale: false, lowPowerSeen: false, submitCockpit: false, telemetryOn: false, DISPLAYS_BY_CPU: false, refitting: false, lastWarnMask: 0, FDM_WASM: false, undefined,
    pacer: { raf() {}, decide: () => ({ sim: true, draw: true }), lowPower: false, drawn() {}, cap: () => 60, stats: {} }, paceMode: () => 'flight', PACE: { interactMs: 1 },
    renderer: { render() { drawn++; } }, gpu: { tick() {}, renderOk() {}, renderFailed(e) { throw e; } }, paceShadows() {}, perf: { frame() {}, carry() {}, gpuBegin() {}, gpuEnd() {}, lap() {} },
    settings: {}, input: { update() {}, state: {} }, warnMask: () => 0, fdmFailed: () => false, cameraRig: { view: 'chase', update() {} }, quality: {}, NIGHTFX: {},
    simHost: { kind: 'thread', step() { part('model').update(); }, frame: () => ({}), resetting: false },
    legMetrics: { frame: part('leg').update }, document: { hidden: false },
    hud: part('hud'), navMap: { ...part('map'), isOpen: false }, onboarding: part('onboarding'), landing: part('landing'), ffc: null, touchUI: { ...part('touch'), sample() {} }, audio: part('audio'),
    state: { halted: false, readyAt: 1, warming: false, paused: false, texQueue: [], upgrade: null, refuel: null, duel: null, crashTimer: 0, rig: { update() {}, setView() {}, object: {} }, view, flight: view,
      world: { ...part('world'), environment: null }, displays: [{ display: part('display A') }, { display: part('display B') }], mission: part('mission') },
  };
  const P = new Proxy(scope, { has: () => true, get: (o, k) => (k === Symbol.unscopables ? undefined : k in o ? o[k] : any()), set: (o, k, v) => { o[k] = v; return true; } });
  const frame = new Function('P', `with (P) { ${code}; return frame; }`)(P);
  for (let i = 0; i < 60; i++) try { frame(i * 16.7); } catch { thrown++; }
  return { ran, told, drawn, thrown };
}

const PARTS = ['world', 'display A', 'display B', 'hud', 'map', 'onboarding', 'landing', 'mission', 'leg', 'touch', 'audio'];
const all = fly(null);
assert.deepEqual([all.drawn, all.thrown, all.told], [60, 0, []]); for (const p of ['model', ...PARTS]) assert.equal(all.ran[p], 60, p);
// what stands behind the broken part in the same group waits with it; nothing else does
const WITH = { hud: ['map'], onboarding: ['landing', 'mission'], landing: ['mission'], touch: ['audio'] };
for (const bad of PARTS) {
  const r = fly(bad);
  assert.deepEqual([r.drawn, r.thrown, r.told], [60, 0, [`${bad} is broken`]], bad);
  for (const p of ['model', ...PARTS]) assert.equal(r.ran[p] || 0, (WITH[bad] || []).includes(p) ? 0 : 60, `${p} with a broken ${bad}`);
}
const model = fly('model'); assert.deepEqual([model.drawn, model.thrown, model.told], [0, 60, []], 'the flight model itself: as before');
console.log(`frame parts: ok (${PARTS.length} parts)`);
