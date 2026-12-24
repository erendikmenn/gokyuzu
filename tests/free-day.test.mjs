// A free flight counts for the day on every map: the same flight (two minutes in the air, three landings, a crash) over San Francisco, İstanbul and
// Türkiye, which has no free-flight challenges. src/app/main.js's own loadChallenges with the real runtime and the real streak; the page is a stand-in.
// Whatever clock the computer has, a day ends at midnight in İstanbul, as the menu's: a flight across it counts for both days.
// Run: node tests/free-day.test.mjs
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { setupPage } from './small-dom.mjs';
import { readMarkup } from './small-html.mjs';

let failed = 0; const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  ${detail}`}`); };
setupPage(); readMarkup(); Object.assign(globalThis, { innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1, screen: { width: 1280, height: 720 } });
globalThis.fetch = async () => new Response('{}', { status: 404 });
let later = []; const wait = globalThis.setTimeout; const quiet = () => { globalThis.setTimeout = (f, ms = 0) => { later.push([ms, f]); return later.length; }; };
const ffm = await import('../src/missions/ff-runtime.js'), { istanbulDay } = await import('../src/missions/util.js'), spec = (await import('../src/aircraft/f16/spec.js')).default;
const main = readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8'), src = main.match(/function loadChallenges\(\) \{[\s\S]*?\n\}\n/)[0].replace("import('../missions/ff-runtime.js')", 'Promise.resolve(ffm)');
const settle = async () => { for (let k = 0; k < 60; k++) await new Promise(setImmediate); }, stored = () => JSON.parse(localStorage.getItem('gokyuzu.streak') || 'null');
const today = istanbulDay(), before = (n) => { const d = new Date(Date.UTC(+today.slice(0, 4), +today.slice(4, 6) - 1, +today.slice(6)) - n * 864e5); return d.toISOString().slice(0, 10).replace(/-/g, ''); };

async function game(map, { phone = false } = {}) {      // (phone: with unlimited fuel as well: no challenge takes the landing, so nothing but the lines tells of the day)
  while (localStorage.length) localStorage.removeItem(localStorage.key(0));
  localStorage.setItem('gokyuzu.streak', JSON.stringify({ v: 1, days: [before(3), before(2), before(1)], best: 3, land: { cur: 0, best: 0 }, badges: { d3: before(1) }, pick: 'd3' })); document.documentElement.removeAttribute('data-gk-accent');
  const runways = JSON.parse(readFileSync(new URL(`../data/${map}/runways.json`, import.meta.url), 'utf8')), said = [], heard = []; later = [];
  const f = { position: { x: 0, y: 3, z: 0 }, velocity: { x: 0, y: 0, z: 0 }, spec, agl: 0, ias: 0, verticalSpeed: 0, heading: 0, pitch: 0, roll: 0, gear: 1, flaps: 0, throttle: 0.4, onGround: true, crashed: false, ditched: false, autopilot: { on: false }, failures: { active: new Set(), random: {}, inject: () => true, clear() {} }, on() {}, reset() {} };
  const state = { fuelUnlimited: phone, flight: f, view: f, aircraftId: 'f16', def: { id: 'f16', spec }, world: { runways, getGroundHeight: () => 0, getObstacleHeight: () => -Infinity, isWater: () => false, isOnRunway: () => true, getObstacleSpan: null }, input: { setThrottle() {} } };
  const env = { ffm, state, params: new URLSearchParams(), loadCode: (g) => g(), landingP: Promise.resolve(), mapId: map, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(60, 1.7, 1, 6e4), hud: { showMessage: (t) => said.push(t) }, landing: { reset() {}, setProfile() {}, onResult: (h) => heard.push(h), debug: () => ({ pending: null }) },
    touchUI: { active: phone }, clearResume() {}, goTo() {}, renderer: { compileAsync: async () => {} }, navMap: { isOpen: false }, flightShortcuts() {}, isNetworkError: () => false, inQuiet: (g) => g(), console };
  globalThis.setTimeout = wait; const run = new Function('E', `with (E) { let ffc = null, ffcLoading = false; ${src}; loadChallenges(); return () => ffc; }`)(env); await settle(); quiet();
  const c = run(), g = { f, c, said, frame: (s, paused = false) => { for (let k = 0; k < s * 10; k++) { if (!paused) f.position.z -= f.onGround ? 0 : 13; c?.update(0.1, { paused }); } }, tell: () => { for (const [, h] of later.splice(0)) h(); } };
  g.up = () => { f.onGround = false; Object.assign(f, { agl: 1500, ias: 130 }); f.position.y = 1500; f.velocity.z = -130; };
  g.land = (onRunway = true, stands = 7) => { f.onGround = true; for (const h of heard) h({ stars: 3, points: 95, onRunway, label: 'Harika', runway: 'x', bounces: 0, fpm: 100, stands }, { x: 0, z: 0 }); g.frame(0.3); f.onGround = false; };
  return g;
}
for (const map of ['sf', 'ist', 'tr']) {
  let g = await game(map); const told = map !== 'tr';   // (where the landing is a result, the result's card says it)
  check(`${map}: the picked badge colours the displays`, document.documentElement.getAttribute('data-gk-accent') === 'd3');
  g.up(); g.frame(100); g.frame(60, true); check(`${map}: 100 s in the air and a minute of pause are no flight yet`, stored().days.length === 3, JSON.stringify(stored().days));
  g.frame(25); g.tell(); check(`${map}: two minutes in the air: the day is in the streak, and it is said once`, stored().days.at(-1) === today && g.said.filter((t) => /4 günlük seri/.test(t)).length === 1, JSON.stringify([stored().days, g.said]));
  g.frame(300); g.tell(); check(`${map}: once a day`, stored().days.length === 4 && g.said.filter((t) => /günlük seri/.test(t)).length === 1);
  g = await game(map); g.up(); g.land(); g.tell(); check(`${map}: a landing alone is a flight`, stored().days.at(-1) === today && (told || g.said.some((t) => /4 günlük seri/.test(t))), JSON.stringify([stored(), g.said]));
  g.land(); g.land(); g.tell(); check(`${map}: three runway landings in a row: the badge`, stored().land.cur === 3 && !!stored().badges.l3 && (told || g.said.some((t) => /Yeni rozet/.test(t))), JSON.stringify([stored(), g.said]));
  g.c?.onCrash(g.f); check(`${map}: a crash ends them, the day stays`, stored().land.cur === 0 && stored().land.best === 3 && stored().days.length === 4, JSON.stringify(stored()));
  if (map === 'tr') check('tr: no challenges, no panel, nothing for a board', !!g.c && !g.c.panel && !g.c.entries && !g.c.onCrash(g.f) && g.c.onReset() === undefined);
}
// on a telephone the streak's words wait for the real landing card to go, the browser's first landing's (12 s) as well
const { createLandingCard } = await import('../src/ui/landing.js'), { createFreeDay } = await import('../src/retention/free-day.js');
for (const first of [true, false]) {
  while (localStorage.length) localStorage.removeItem(localStorage.key(0)); if (!first) localStorage.setItem('gokyuzu.firstLanding', '1'); later = [];
  let t = 0, stood = 0; const said = [], h = {}, lc = createLandingCard({ getWorld: () => ({ runways: null }) });
  const f = { on: (k, cb) => { h[k] = cb; }, onGround: false, crashed: false, position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: -1, z: -70 }, pitch: 5, roll: 0, heading: 0, ias: 70, spec, assist: { on: false } };
  lc.attach(f, { spec }); createFreeDay({ state: { view: f }, hud: { showMessage: (x) => said.push([x, lc.debug().visible]) }, landing: lc, touch: true });
  f.onGround = true; h.touchdown({ verticalSpeed: -1, onRunway: true });
  for (let due = []; t < 25; t += 0.1) { lc.update(0.1, f); due.push(...later.splice(0).map(([ms, g]) => [t + ms / 1000, g])); due = due.filter(([at, g]) => at > t || (g(), false)); stood += lc.debug().visible ? 0.1 : 0; }
  check(`a telephone's ${first ? 'first' : 'later'} landing: the card for ${first ? 12 : 7} s, then the streak`, Math.abs(stood - (first ? 12 : 7)) < 0.3 && said.length === 1 && !said[0][1], JSON.stringify([stood, said]));
}
for (const map of ['sf', 'ist']) for (const stands of [12, 7]) {
  const g = await game(map, { phone: true }); g.up(); g.land(true, stands); const asked = later.filter(([, h]) => /suggestInstall/.test(String(h))).map(([ms]) => ms / 1000), at = later.splice(0).map(([ms, h]) => { const n = g.said.length; h(); return g.said.slice(n).some((t) => /günlük seri/.test(t)) ? ms / 1000 : null; }).filter((t) => t !== null);
  check(`${map}, a telephone, unlimited fuel: a landing's card stands for ${stands} s, then the streak`, at.length === 1 && at[0] > stands && at[0] < stands + 1, JSON.stringify([at, g.said]));
  check(`${map}, a telephone: "Ana ekrana ekle" after that card and those words`, asked.length === 1 && asked[0] > stands + 2 && asked[0] < stands + 4, JSON.stringify(asked));
}
// across midnight, on computers in other time zones (the zone is read anew by every Date)
const RealDate = Date, zone = process.env.TZ; let now = 0;
globalThis.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(now); } static now() { return now; } };
for (const tz of ['Europe/Istanbul', 'America/Los_Angeles', 'Asia/Tokyo', 'UTC']) for (const map of ['tr']) {   // (the other maps' runtime: tests/retention.test.mjs)
  process.env.TZ = tz; const midnight = RealDate.UTC(2026, 11, 24, 21); now = midnight - 180e3;   // 24.12, 23:57 in İstanbul
  const g = await game(map); localStorage.setItem('gokyuzu.streak', JSON.stringify({ v: 1, days: ['20261221', '20261222', '20261223'], best: 3, land: { cur: 0, best: 0 }, badges: { d3: '20261223' } }));
  g.up(); const fly = (s) => { for (let k = 0; k < s; k++) { now += 1000; g.frame(1); } g.tell(); };
  fly(150); const first = stored().days.slice(); fly(60); const over = stored().days.slice(); fly(120); const second = stored().days.slice(), told = g.said.filter((t) => /günlük seri/.test(t));
  check(`${map}, a clock in ${tz}: 23:57 → 00:02 counts for the 24th and, after two minutes, for the 25th`, first.at(-1) === '20261224' && over.at(-1) === '20261224' && second.join() === '20261221,20261222,20261223,20261224,20261225' && told.length === 2, JSON.stringify([first, over, second, told]));
  now = midnight + 3600e3; const h = await game(map); localStorage.setItem('gokyuzu.streak', JSON.stringify({ v: 1, days: ['20261224'], best: 1, land: { cur: 0, best: 0 }, badges: {} })); h.up(); h.land();
  check(`${map}, a clock in ${tz}: a landing at 01:00 is the 25th's`, stored().days.join() === '20261224,20261225', JSON.stringify(stored().days));
}
globalThis.Date = RealDate; if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone;
check('the key of the challenges\' list is told only where there is one', /if \(ffc && ffc\.panel\) rows\.push/.test(main));
console.log(failed ? `\n${failed} FAILED` : '\nPASS free flights count for the day on every map'); process.exit(failed ? 1 : 0);
