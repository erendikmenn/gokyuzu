// What src/app/main.js itself does around a lost picture, its own lines run here with the real settings, quality and resume modules:
// the quality only a pick moves, the flight that comes back paused, the pad that waits for the flight. Run: node tests/lost-picture-start.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';

const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
globalThis.localStorage = mem(); globalThis.sessionStorage = mem(); globalThis.window = new EventTarget(); globalThis.location = { search: '', hostname: 'localhost' };
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140 Safari/537.36', platform: 'Win32', maxTouchPoints: 0 } });
const S = await import('../src/core/settings.js'), Q = await import('../src/core/quality.js'), R = await import('../src/core/gpu-resume.js');
const main = fs.readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8');
const cut = (from, to, after = 0) => { const i = main.indexOf(from), j = main.indexOf(to, i); assert.ok(i >= 0 && j > i, `main.js: ${from}`); return main.slice(i, j + after); };

// ---- the quality ----
const settingsLines = cut('function applySettings', 'Object.assign(state, { settings, quality });');
const missionLines = cut('const cur = state.settings || settings;', 'state.mission.begin();').replace(/onboarding\.begin\(.*\n/, '\n');
function page({ own, link = null, mission = false }) {
  globalThis.window = new EventTarget(); localStorage.removeItem('gokyuzu.gpuCap'); S.patchSettings({ quality: own });
  return new Function('S', 'Q', 'window', `
    const { loadSettings } = S, { isQuality, resolveQuality } = Q, params = new URLSearchParams(''), audio = {}, pacer = { setSetting() {} }, state = {}, log = [];
    let settings = loadSettings(); if (${JSON.stringify(link)}) settings.quality = ${JSON.stringify(link)}; let quality = resolveQuality(settings.quality);
    const setQualityLive = (q) => { if (!q || q === quality) return; log.push(q.id); quality = q; };
    ${settingsLines}
    Object.assign(state, { settings, quality });
    if (${mission}) { ${missionLines} }
    return { log, get id() { return quality.id; }, lower: (id) => setQualityLive(resolveQuality(id)) };`)(S, Q, globalThis.window);
}
let p = page({ own: 'high' }); p.lower('medium');   // (the card is full)
S.patchSettings({ muted: true }); assert.equal(p.id, 'medium', 'the sound switch does not raise it again');
S.patchSettings({ quality: 'high' }); assert.equal(p.id, 'high', '"Yüksek" picked again, though it stood there');
S.patchSettings({ quality: 'low' }); assert.equal(p.id, 'low');
p = page({ own: 'high' }); S.patchSettings({ quality: 'high' }); assert.deepEqual(p.log, [], 'the one that runs: nothing to do');
for (const own of ['high', null]) for (const mission of [false, true]) {   // back from a lost picture, or by a link
  p = page({ own, link: 'low', mission });
  S.patchSettings({ hudMode: 'compact' }); S.patchSettings({ muted: true }); assert.equal(p.id, 'low', `${own} ${mission ? 'mission' : 'free'}`);
  S.patchSettings({ quality: 'high' }); assert.equal(p.id, 'high');
}

// ---- back in a flight that was left paused ----
const { $t } = await import('../src/i18n/index.js');
const back = cut('if (resumed) {   // robustness hook: back in the same flight', '\n  }\n', 4);
for (const paused of [true, false]) {
  const flight = { position: { x: 1, y: 900, z: 2 }, heading: 90, airspeed: 200, verticalSpeed: -5, roll: 25, throttle: 0.4, autopilot: {} };
  const choice = { aircraftId: 'f16', spawnId: 's', map: 'ist' };
  R.saveSnapshot({ flight, paused, choice }, { alive: false, reason: 'gpu' });
  R.renewSnapshot();   // (and lost once more while it loaded)
  const resumed = R.readResume(new URLSearchParams('resume=1')), state = { paused: false, view: {}, def: {} }, told = [];
  const say = (who) => ({ showMessage() {}, setPaused: (on) => told.push(who, on) });
  new Function('resumed', 'gpu', 'choice', 'onboarding', 'state', 'spawn', 'hud', 'audio', 'quality', 'resumeNote', 'loadChallenges', '$t', 'back', back)(
    resumed, { report() {} }, choice, { track() {} }, state, {}, say('hud'), say('audio'), { label: '' }, '', () => {}, $t, null);      // (back: into an online room, or why not)
  assert.equal(state.paused, paused); assert.deepEqual(told, paused ? ['hud', true, 'audio', true] : []);
}

// ---- the pad's buttons: shut from the first line, open when the flight is ----
const at = (s) => { assert.equal(main.split(s).length, 2, s); return main.indexOf(s); };
assert.ok(at('const input = createInput(window);') < at('input.setPadActions(false);')); assert.ok(at('state.readyAt = performance.now();') < at('input.setPadActions(() =>'));
console.log('PASS only a pick moves the quality, a paused flight comes back paused, the pad waits for the flight');
process.exit(0);
