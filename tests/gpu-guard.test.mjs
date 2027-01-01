// The graphics guard's two ways back from a lost WebGL context (src/core/gpu-guard.js): in front of the player one
// quality step lower, remembered; in the background (Safari takes the context when the player switches apps) the same
// quality, once the player is back, nothing remembered. Run: node tests/gpu-guard.test.mjs (no browser: a small stand-in page).
import assert from 'node:assert/strict';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const target = () => { const on = {}; return { on, addEventListener: (t, f) => (on[t] ||= new Set()).add(f), removeEventListener: (t, f) => on[t] && on[t].delete(f), fire: (t, e = {}) => { for (const f of [...(on[t] || [])]) f({ preventDefault() {}, ...e }); } }; };
const node = () => ({ style: {}, textContent: '', children: [], setAttribute() {}, append(...c) { this.children.push(...c); }, addEventListener() {}, focus() {}, get firstChild() { return this.children[0]; } });
let went = [], wentAt = 0, timers = [], clock = 1e6;
globalThis.localStorage = mem(); globalThis.sessionStorage = mem();
globalThis.document = { ...target(), hidden: false, createElement: node, body: node() };
globalThis.location = { search: '?map=ist&pr=1&token=1', pathname: '/', hostname: 'localhost', origin: 'http://localhost', replace: (u) => { went.push(u); wentAt = Date.now(); } };
const win = target(); globalThis.addEventListener = win.addEventListener; globalThis.window = globalThis;
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'x', platform: 'MacIntel', maxTouchPoints: 5 } });
let beats = []; globalThis.setInterval = (f) => { beats.push(f); return beats.length; };
globalThis.setTimeout = (f) => { timers.push(f); return timers.length; };
performance.now = () => clock; Date.now = () => 1.7e12 + clock;
console.warn = () => {};
const { createGpuGuard } = await import('../src/core/gpu-guard.js');
const { resolveQuality, getQualityCap } = await import('../src/core/quality.js');
const { readResume } = await import('../src/core/gpu-resume.js');

/** Lets s seconds pass, a fifth at a time (the timers of the page are all shorter). */
const run = (s = 8) => { for (let k = 0; k < s * 5; k++) { clock += 200; const t = timers; timers = []; for (const f of t) f(); } };
let resuming = false;
function page(quality, { hidden = false, readyAt = 1, t0 = 1, pr = 1, mission = null, choice = null, ...more } = {}) {
  went = []; timers = []; beats = []; document.hidden = hidden; for (const k in document.on) document.on[k].clear();
  let lostBy = 0, gone = false; const canvas = { ...target(), width: 800, height: 600 };
  const gl = new Proxy({ canvas, isContextLost: () => gone, getExtension: (n) => (n === 'WEBGL_lose_context' ? { loseContext: () => { lostBy++; } } : null), getParameter: () => 'Apple GPU' }, { get: (o, k) => (k in o ? o[k] : typeof k !== 'string' || /gpu|meter|^_/i.test(k) ? undefined : k === k.toUpperCase() ? 1 : () => null), set: (o, k, v) => { o[k] = v; return true; } });
  const renderer = { domElement: canvas, getContext: () => gl, getPixelRatio: () => pr, info: { memory: { geometries: 0, textures: 0 } }, capabilities: {}, extensions: { has: () => false } };
  const state = { t0, readyAt, mission, choice: { aircraftId: 'f16', spawnId: 'IST', map: 'ist', ...choice }, ...more, flight: { position: { x: 1, y: 900, z: 2 }, heading: 90, airspeed: 200, verticalSpeed: 0, roll: 0, throttle: 0.7, autopilot: {} } };
  let halted = 0;
  createGpuGuard({ renderer, state, getQuality: () => resolveQuality(quality), resuming: () => resuming, onHalt: () => { halted++; } });
  return { canvas, hide(h) { document.hidden = h; document.fire('visibilitychange'); }, get halted() { return halted; }, get lostBy() { return lostBy; }, set gone(v) { gone = v; } };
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

// the page stood still for 15 s and Safari ended its graphics process: a card that did not answer. One step lower for this flight, no lasting limit
const beat = () => { for (const f of beats) f(); };
sessionStorage.removeItem('gokyuzu.gpuLosses'); localStorage.removeItem('gokyuzu.gpuCap');
p = page('medium'); beat(); clock += 1000; beat(); clock += 15000; p.canvas.fire('webglcontextlost'); run();
assert.equal(param('quality'), 'low'); assert.equal(getQualityCap(), null, 'a card that did not answer once is no weaker for it');
p = page('medium'); beat(); clock += 15000; beat(); clock += 200; p.canvas.fire('webglcontextlost'); run(); assert.equal(getQualityCap(), null, 'the clock ran once before the event came');
sessionStorage.removeItem('gokyuzu.gpuLosses');
p = page('medium'); beat(); clock += 4000; beat(); clock += 200; p.canvas.fire('webglcontextlost'); run(); assert.equal(getQualityCap().q, 'low', 'four seconds are no time-out');
sessionStorage.removeItem('gokyuzu.gpuLosses'); localStorage.removeItem('gokyuzu.gpuCap');
p = page('medium'); beat(); p.hide(true); clock += 60000; p.hide(false); clock += 1000; beat(); clock += 11000; for (let i = 0; i < 11; i++) beat(); p.canvas.fire('webglcontextlost'); run();
assert.equal(getQualityCap().q, 'low', 'a clock that slept in the background is no standstill');

// left by a link while the browser keeps the page for "back" (Safari, a tablet): the card is let go at once, and back again the same flight starts anew at the same quality
sessionStorage.removeItem('gokyuzu.gpuLosses'); localStorage.removeItem('gokyuzu.gpuCap'); for (const k of ['pagehide', 'pageshow']) win.on[k]?.clear();
p = page('medium'); clock += 60000; win.fire('pagehide', { persisted: false }); assert.deepEqual([p.lostBy, p.canvas.width, p.halted], [0, 800, 0], 'a page that is thrown away needs no help');
for (const k of ['pagehide', 'pageshow']) win.on[k].clear();
p = page('medium'); clock += 60000; win.fire('pagehide', { persisted: true }); assert.deepEqual([p.lostBy, p.canvas.width, p.halted, went.length], [1, 1, 1, 0]);
p.canvas.fire('webglcontextlost'); run(); assert.equal(went.length, 0, 'our own loss is no failure'); assert.equal(getQualityCap(), null);
clock += 3600000; win.fire('pageshow', { persisted: true }); assert.equal(went.length, 1); assert.equal(param('quality'), 'medium'); assert.equal(param('resume'), '1'); assert.ok(readResume(new URLSearchParams('resume=1')));
for (const k of ['pagehide', 'pageshow']) win.on[k].clear();

// again and again in the background within half an hour: lower after the third
sessionStorage.removeItem('gokyuzu.gpuBehind'); const got = [];
for (let i = 0; i < 4; i++) { p = page('medium'); clock += 60000; p.hide(true); clock += 1000; p.canvas.fire('webglcontextlost'); p.hide(false); run(); got.push(param('quality')); }
assert.deepEqual(got, ['medium', 'medium', 'medium', 'low']);

// opened out of sight (a link in a new tab) and taken there: the background's, although no event ever said so
sessionStorage.removeItem('gokyuzu.gpuBehind'); sessionStorage.removeItem('gokyuzu.gpuLosses'); localStorage.removeItem('gokyuzu.gpuCap');
p = page('medium', { hidden: true, readyAt: 0 }); clock += 5000;
p.canvas.fire('webglcontextlost'); run(); assert.equal(went.length, 0);
p.hide(false); run(); assert.equal(param('quality'), 'medium'); assert.equal(getQualityCap(), null);

// back for half a second and gone again: no reload out of sight, then one when the player is really back
p = page('medium'); clock += 60000; p.hide(true); clock += 5000; p.canvas.fire('webglcontextlost');
p.hide(false); clock += 300; p.hide(true); run(); assert.equal(went.length, 0, 'gone again before the reload');
// (forty minutes away: the time to recover counts from the reload, not from the loss)
clock += 40 * 60000; p.hide(false); run(); assert.equal(went.length, 1); assert.equal(param('quality'), 'medium');
assert.equal(Number(sessionStorage.getItem('gokyuzu.loss')), wentAt, 'the time to recover starts at the reload');

// lost again while the saved flight is loading: the next page loads that flight, not the runway; without one it starts afresh
sessionStorage.removeItem('gokyuzu.gpuLosses'); location.search = '?map=ist&resume=1'; resuming = true;
p = page('medium', { readyAt: 0 }); clock += 4000; p.canvas.fire('webglcontextlost'); run(); assert.equal(param('resume'), '1');
sessionStorage.removeItem('gokyuzu.gpuBehind');
p = page('medium', { readyAt: 0 }); clock += 4000; p.hide(true); clock += 1000; p.canvas.fire('webglcontextlost'); clock += 20 * 60000; p.hide(false); run();
assert.equal(param('resume'), '1'); assert.ok(readResume(new URLSearchParams('resume=1')), 'still fresh after twenty minutes away');
resuming = false; p = page('medium', { readyAt: 0 }); clock += 4000; p.canvas.fire('webglcontextlost'); run(); assert.equal(param('resume'), null);

// taken from the menu with nothing loaded: the same quality, nothing remembered, no flight to come back to; once the world loads it is a memory failure
sessionStorage.removeItem('gokyuzu.gpuBehind'); sessionStorage.removeItem('gokyuzu.gpuLosses'); localStorage.removeItem('gokyuzu.gpuCap'); location.search = '';
p = page('medium', { readyAt: 0, t0: 0 }); clock += 4000; p.canvas.fire('webglcontextlost'); run();
assert.equal(param('quality'), 'medium'); assert.equal(param('resume'), null); assert.equal(getQualityCap(), null); assert.equal(sessionStorage.getItem('gokyuzu.gpuLosses'), null);
p = page('medium', { readyAt: 0 }); clock += 4000; p.canvas.fire('webglcontextlost'); run(); assert.equal(param('quality'), 'low'); assert.equal(getQualityCap().q, 'low');
localStorage.removeItem('gokyuzu.gpuCap'); sessionStorage.removeItem('gokyuzu.gpuLosses'); sessionStorage.removeItem('gokyuzu.gpuBehind'); const menu = [];
for (let i = 0; i < 4; i++) { p = page('medium', { readyAt: 0, t0: 0 }); clock += 5000; p.canvas.fire('webglcontextlost'); run(); menu.push(param('quality')); }
assert.deepEqual(menu, ['medium', 'medium', 'medium', 'low'], 'the fourth within half an hour is the device\'s limit after all');

// the last resort's pixel ratio has left the address by the time the flight is on: taken in the background, it comes back with it
sessionStorage.removeItem('gokyuzu.gpuBehind'); location.search = '?map=ist&quality=low&pr=0.75&resume=1&gfx=1';
p = page('low'); location.search = '?map=ist'; clock += 60000; p.hide(true); clock += 1000; p.canvas.fire('webglcontextlost'); p.hide(false); run();
assert.deepEqual([param('quality'), param('pr')], ['low', '0.75']);

// lost in front of the player while a flight of twenty minutes ago is loading: it can still be had
sessionStorage.removeItem('gokyuzu.gpuLosses'); location.search = '?map=ist&resume=1'; resuming = true; clock += 20 * 60000;
p = page('medium', { readyAt: 0 }); clock += 4000; p.canvas.fire('webglcontextlost'); run();
assert.equal(param('resume'), '1'); assert.ok(readResume(new URLSearchParams('resume=1')), 'its time is now'); resuming = false;

// the page starts again only once the browser has given the picture back (before that Chromium gives the new page none), at the latest
// after six seconds in front of the player; a second return changes nothing
{
  const clean = () => { sessionStorage.removeItem('gokyuzu.gpuLosses'); sessionStorage.removeItem('gokyuzu.gpuBehind'); localStorage.removeItem('gokyuzu.gpuCap'); location.search = '?map=ist'; };
  const lose = (q, o) => { clean(); p = page(q, o); clock += 60000; p.gone = true; p.canvas.fire('webglcontextlost'); };
  const back = () => { p.gone = false; p.canvas.fire('webglcontextrestored'); };
  // in flight, on the last resort (low, three quarters of the pixels) and in the empty menu, where nothing is lowered
  for (const [q, o, next] of [['medium', {}, 'low'], ['low', { pr: 0.75 }, 'low'], ['medium', { readyAt: 0, t0: 0 }, 'medium']]) {
    lose(q, o); run(3); assert.equal(went.length, 0, 'still gone: no reload'); back(); run(0.4); assert.equal(went.length, 1); assert.equal(param('quality'), next);
    back(); run(); assert.equal(went.length, 1, 'one reload');
    lose(q, o); back(); run(0.4); assert.equal(went.length, 0, 'the words are there to be read'); run(1.4); assert.equal(went.length, 1);
    lose(q, o); run(5.4); assert.equal(went.length, 0); run(1); assert.equal(went.length, 1, 'it never comes: the start gate of the next page waits');
    // out of sight nothing counts and nothing reloads, whether it comes back there or not
    lose(q, o); run(2); p.hide(true); run(30); assert.equal(went.length, 0); p.hide(false); run(3); assert.equal(went.length, 0); run(1.4); assert.equal(went.length, 1);
    lose(q, o); run(1); p.hide(true); back(); run(30); assert.equal(went.length, 0); clock += 3600000; p.hide(false); run(1); assert.equal(went.length, 1, 'an hour asleep is no wait');
    if (o.t0 !== 0) assert.ok(readResume(new URLSearchParams('resume=1')), 'and the flight is still the one to come back to');
  }
  clean();
}

// a mission cannot start again from its middle: a page the browser keeps stays as it is
for (const k of ['pagehide', 'pageshow']) win.on[k]?.clear();
p = page('medium', { mission: {} }); clock += 60000; win.fire('pagehide', { persisted: true }); assert.deepEqual([p.lostBy, p.canvas.width, p.halted], [0, 800, 0]);
clock += 60000; win.fire('pageshow', { persisted: true }); assert.equal(went.length, 0); for (const k of ['pagehide', 'pageshow']) win.on[k].clear();

// already on the last resort: the same again, twice within half an hour, then buttons
sessionStorage.removeItem('gokyuzu.gpuLosses'); sessionStorage.removeItem('gokyuzu.gpuBehind'); location.search = '?map=ist'; const last = [];
for (let i = 0; i < 3; i++) { p = page('low', { pr: 0.75 }); clock += 60000; p.canvas.fire('webglcontextlost'); run(); last.push(went.length && [param('quality'), param('pr'), param('resume')].join()); }
assert.deepEqual(last, ['low,0.75,1', 'low,0.75,1', 0]);
sessionStorage.removeItem('gokyuzu.gpuLosses'); localStorage.removeItem('gokyuzu.gpuCap');

// site data blocked and a card that fails every time, in flight and in the menu: every page starts lower, and the last one stops and asks
{
  const { staleRecovery } = await import('../src/core/gpu-resume.js'), kept = [sessionStorage, localStorage], closed = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } };
  globalThis.sessionStorage = globalThis.localStorage = closed;
  for (const at of [{ readyAt: 1, t0: 1 }, { readyAt: 0, t0: 0 }]) {
    const seen = []; let search = '?map=ist';
    for (let i = 0; i < 12; i++) {
      const q = new URLSearchParams(search); if (staleRecovery(q, null)) for (const k of ['resume', 'gfx', 'quality', 'pr']) q.delete(k);   // (as main.js starts)
      location.search = `?${q}`; seen.push(`${q.get('quality') || 'high'} ${q.get('pr') || 1}`);
      p = page(q.get('quality') || 'high', { ...at, pr: Number(q.get('pr')) || 1 }); clock += 5000; p.canvas.fire('webglcontextlost'); run();
      if (!went.length) break; search = `?${went[0].split('?')[1]}`;
    }
    assert.deepEqual(seen, ['high 1', 'medium 1', 'low 1', 'low 0.75']); assert.equal(went.length, 0, 'buttons instead of another reload');
  }
  [globalThis.sessionStorage, globalThis.localStorage] = kept; location.search = '';
}

// lost under the loading screen: what was chosen in the menu is asked for again, whatever an older choice left in the address
{
  const params = () => { const q = new URLSearchParams(went[0].split('?')[1]); for (const k of ['quality', 'gfx', 'time']) q.delete(k); return Object.fromEntries(q); };
  const lose = (choice, more = {}) => { sessionStorage.removeItem('gokyuzu.gpuLosses'); p = page('medium', { readyAt: 0, choice, ...more }); clock += 4000; p.canvas.fire('webglcontextlost'); run(); return params(); };
  location.search = '?aircraft=b737&spawn=OLD&livery=solo&to=LTAC&night=1&fuel=unlimited&token=1';
  assert.deepEqual(lose({ mission: { id: 'ist-bogaz', daily: '20261223' } }, { night: true }), { token: '1', map: 'ist', mission: 'ist-bogaz', daily: '20261223' });
  assert.deepEqual(lose({ duel: 'hard', round: 2 }, { fuelUnlimited: true, night: true }), { token: '1', map: 'ist', fuel: 'unlimited', aircraft: 'f16', spawn: 'IST', night: '1', mode: 'dogfight', difficulty: 'hard', round: '2' });
  assert.deepEqual(lose({ livery: '', destination: 'LTFJ' }), { token: '1', map: 'ist', aircraft: 'f16', spawn: 'IST', livery: '', to: 'LTFJ' });
  // what hangs under the wings (src/weapons/carry.js) is asked for again too; one taken off in the menu does not come back from an older link
  location.search = '?aircraft=f4&spawn=OLD&stores=mk82&ammo=unlimited&token=1';
  assert.equal(lose({ stores: 'gbu12', ammo: 'unlimited' }).ammo, 'unlimited');
  assert.equal(lose({ duel: 'hard', stores: 'gbu12', ammo: 'unlimited' }).ammo, undefined);
  assert.equal(lose({ duel: 'hard', duelAmmo: 'unlimited' }).ammo, 'unlimited');
  assert.equal(lose({ duel: 'hard', duelAmmo: 'limited' }).ammo, undefined);
  assert.deepEqual(lose({ livery: '', stores: 'gbu12' }), { token: '1', map: 'ist', aircraft: 'f16', spawn: 'IST', livery: '', stores: 'gbu12' });
  for (const stores of ['sade', '', undefined]) assert.deepEqual(lose({ livery: '', stores }), { token: '1', map: 'ist', aircraft: 'f16', spawn: 'IST', livery: '' }, `stores ${stores}`);
  assert.equal(lose({ duel: 'hard', stores: 'gbu12' }).stores, undefined, 'a duel is flown clean');
  // in flight: back to the saved flight, as free flight; where nothing can be saved the mission starts from its beginning
  location.search = '?mission=ist-bogaz&daily=20261223';
  assert.deepEqual(lose({ mission: { id: 'ist-bogaz', daily: '20261223' } }, { readyAt: 1 }), { map: 'ist', aircraft: 'f16', spawn: 'IST', resume: '1' });
  const kept = sessionStorage; globalThis.sessionStorage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() {} };
  p = page('medium', { choice: { mission: { id: 'ist-bogaz' } } }); clock += 4000; p.canvas.fire('webglcontextlost'); run(); globalThis.sessionStorage = kept;
  assert.deepEqual(params(), { map: 'ist', mission: 'ist-bogaz', resume: '1' });
  // the card before a mission or a duel is still up, or it counts down: that one again from its beginning, and no flight a refresh would bring back
  for (const phase of ['brief', 'countdown']) {
    const at = (choice, runtime = { phase, hold: true }) => { sessionStorage.setItem('gokyuzu.resume', JSON.stringify({ v: 1, t: Date.now(), alive: true, x: 1, z: 2, aircraft: 'f16' })); return lose(choice, { readyAt: 1, mission: runtime }); };
    location.search = '';
    assert.deepEqual(at({ mission: { id: 'ist-bogaz', daily: '20261223' } }), { map: 'ist', mission: 'ist-bogaz', daily: '20261223' }, phase);
    assert.equal(readResume(new URLSearchParams(went[0].split('?')[1]), 'reload'), null, 'no flight kept beside it');
    assert.deepEqual(at({ duel: 'zor', round: 2 }), { map: 'ist', aircraft: 'f16', spawn: 'IST', mode: 'dogfight', difficulty: 'zor', round: '2' }, phase);
    assert.deepEqual(at({ mission: { id: 'ist-bogaz' } }, { phase: 'run', hold: false }), { map: 'ist', aircraft: 'f16', spawn: 'IST', resume: '1' }, 'on its way: the flight');
    // in the background too, at the same quality
    p = page('medium', { mission: { phase, hold: true }, choice: { mission: { id: 'ist-bogaz' } } }); clock += 60000; p.hide(true); clock += 5000; p.canvas.fire('webglcontextlost'); run(); assert.equal(went.length, 0);
    p.hide(false); run(); assert.deepEqual([param('mission'), param('resume'), param('quality')], ['ist-bogaz', null, 'medium']);
    sessionStorage.removeItem('gokyuzu.gpuLosses'); sessionStorage.removeItem('gokyuzu.gpuBehind'); sessionStorage.removeItem('gokyuzu.resume'); localStorage.removeItem('gokyuzu.gpuCap');
  }
  // nothing chosen yet (the start failed before the menu): the link that was opened stays as it is
  const { writeChoice } = await import('../src/core/start-url.js'), link = 'aircraft=f16&spawn=X&night=1&fuel=unlimited&to=LTAC';
  assert.equal(String(writeChoice(new URLSearchParams(link), { fuelUnlimited: undefined })), link);
  location.search = ''; localStorage.removeItem('gokyuzu.gpuCap'); sessionStorage.removeItem('gokyuzu.gpuLosses');
}

// what the reload put in the address leaves it again; an address of the player's own stays
{
  const { withoutRecovery, staleRecovery } = await import('../src/core/gpu-resume.js');
  assert.equal(withoutRecovery('?aircraft=f16&spawn=IST&map=ist&quality=low&gfx=1&pr=0.75&resume=1'), '?aircraft=f16&spawn=IST&map=ist');
  assert.equal(withoutRecovery('?quality=low&gfx=1'), ''); assert.equal(withoutRecovery('?quality=ultra&pr=1&map=sf'), null); assert.equal(withoutRecovery(''), null);
  const q = new URLSearchParams('resume=1&quality=low');
  assert.equal(staleRecovery(q, null), true); assert.equal(staleRecovery(q, { x: 1 }), false); assert.equal(staleRecovery(new URLSearchParams('quality=low'), null), false);
}
console.log('gpu-guard: ok');
