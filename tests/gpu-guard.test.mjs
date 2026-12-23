// The graphics guard's two ways back from a lost WebGL context (src/core/gpu-guard.js): in front of the player one
// quality step lower, remembered; in the background (Safari takes the context when the player switches apps) the same
// quality, once the player is back, nothing remembered. Run: node tests/gpu-guard.test.mjs (no browser: a small stand-in page).
import assert from 'node:assert/strict';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const target = () => { const on = {}; return { on, addEventListener: (t, f) => (on[t] ||= new Set()).add(f), removeEventListener: (t, f) => on[t] && on[t].delete(f), fire: (t, e = {}) => { for (const f of [...(on[t] || [])]) f({ preventDefault() {}, ...e }); } }; };
const node = () => ({ style: {}, textContent: '', children: [], setAttribute() {}, append(...c) { this.children.push(...c); }, addEventListener() {}, focus() {}, get firstChild() { return this.children[0]; } });
let went = [], timers = [], clock = 1e6;
globalThis.localStorage = mem(); globalThis.sessionStorage = mem();
globalThis.document = { ...target(), hidden: false, createElement: node, body: node() };
globalThis.location = { search: '?map=ist&pr=1&token=1', pathname: '/', hostname: 'localhost', origin: 'http://localhost', replace: (u) => went.push(u) };
const win = target(); globalThis.addEventListener = win.addEventListener; globalThis.window = globalThis;
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'x', platform: 'MacIntel', maxTouchPoints: 5 } });
globalThis.setTimeout = (f) => { timers.push(f); return timers.length; };
performance.now = () => clock; Date.now = () => 1.7e12 + clock;
console.warn = () => {};
const { createGpuGuard } = await import('../src/core/gpu-guard.js');
const { resolveQuality, getQualityCap } = await import('../src/core/quality.js');
const { readResume } = await import('../src/core/gpu-resume.js');

const run = () => { const t = timers; timers = []; for (const f of t) f(); };
function page(quality) {
  went = []; timers = []; document.hidden = false; for (const k in document.on) document.on[k].clear();
  const canvas = { ...target(), width: 800, height: 600 };
  const gl = new Proxy({ canvas, isContextLost: () => false, getExtension: () => null, getParameter: () => 'Apple GPU' }, { get: (o, k) => (k in o ? o[k] : typeof k !== 'string' || /gpu|meter|^_/i.test(k) ? undefined : k === k.toUpperCase() ? 1 : () => null), set: (o, k, v) => { o[k] = v; return true; } });
  const renderer = { domElement: canvas, getContext: () => gl, getPixelRatio: () => 1, info: { memory: { geometries: 0, textures: 0 } }, capabilities: {}, extensions: { has: () => false } };
  const state = { readyAt: 1, choice: { aircraftId: 'f16', spawnId: 'IST', map: 'ist' }, flight: { position: { x: 1, y: 900, z: 2 }, heading: 90, airspeed: 200, verticalSpeed: 0, roll: 0, throttle: 0.7, autopilot: {} } };
  let halted = 0;
  createGpuGuard({ renderer, state, getQuality: () => resolveQuality(quality), onHalt: () => { halted++; } });
  return { canvas, hide(h) { document.hidden = h; document.fire('visibilitychange'); }, get halted() { return halted; } };
}
const param = (k) => new URLSearchParams(went[0].split('?')[1]).get(k);

// in front of the player: one step lower, and later sessions start there
let p = page('medium'); clock += 60000;
p.canvas.fire('webglcontextlost'); run();
assert.equal(p.halted, 1); assert.equal(went.length, 1); assert.equal(param('quality'), 'low'); assert.equal(param('resume'), '1'); assert.equal(getQualityCap().q, 'low');

// in the background: nothing happens until the player is back, then the same flight at the same quality; nothing remembered
localStorage.removeItem('gokyuzu.gpuCap'); sessionStorage.removeItem('gokyuzu.gpuLosses');
p = page('medium'); clock += 60000; p.hide(true); clock += 5000;
p.canvas.fire('webglcontextlost'); run();
assert.equal(went.length, 0, 'no reload out of sight');
assert.ok(readResume(new URLSearchParams(''), 'reload').background, 'a tab discarded meanwhile still resumes its flight');
clock += 25 * 60000; p.hide(false); run();
assert.equal(went.length, 1); assert.equal(param('quality'), 'medium'); assert.equal(param('resume'), '1'); assert.equal(param('pr'), '1'); assert.equal(param('aircraft'), 'f16');
assert.ok(readResume(new URLSearchParams('resume=1')), 'away for 25 minutes: the flight is still fresh enough to resume');
assert.equal(getQualityCap(), null); assert.equal(sessionStorage.getItem('gokyuzu.gpuLosses'), null);

// noticed just after the return (Safari sends no event): the background's, too; long after it: a memory failure
p = page('medium'); clock += 60000; p.hide(true); clock += 30000; p.hide(false); clock += 2000;
p.canvas.fire('webglcontextlost'); run(); assert.equal(param('quality'), 'medium');
p = page('medium'); clock += 60000; p.hide(true); clock += 30000; p.hide(false); clock += 20000;
p.canvas.fire('webglcontextlost'); run(); assert.equal(param('quality'), 'low');

// again and again in the background within half an hour: lower after the third
sessionStorage.removeItem('gokyuzu.gpuBehind'); const got = [];
for (let i = 0; i < 4; i++) { p = page('medium'); clock += 60000; p.hide(true); clock += 1000; p.canvas.fire('webglcontextlost'); p.hide(false); run(); got.push(param('quality')); }
assert.deepEqual(got, ['medium', 'medium', 'medium', 'low']);
console.log('gpu-guard: ok');
