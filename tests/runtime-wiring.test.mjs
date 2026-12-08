// Behaviour of the mission and free-flight runtimes as the game drives them (src/missions/runtime.js,
// src/missions/ff-runtime.js), in Node: only the DOM views and the network are replaced (loader hooks below: the
// missions HUD, the challenges panel, the mission retention hooks, retention/lb.js). Everything else is the real code —
// the tracker, the objectives, the progress store, the markers (three without a renderer), the weekly pick.
//   - SAR: a search that fails during the hover over the boat (the strobe armed) shows its result with the strobe dark
//   - free flight: a quiet submission is "sent" while in flight, offered again in "Sıralama" when the POST failed;
//     a Günün inişi touchdown at 23:59:59 rated after midnight is recorded for its own day; a series begun then goes
//     to the weekly board of the week it began in
//   - the real landing card (src/ui/landing.js, a minimal fake DOM) with the clock frozen across a Sunday 23:59:59
//     touchdown and its Monday 00:00:01.5 rating: the POSTs it leads to pass the shipped validator
import * as nodeModule from 'node:module';
import { readFileSync } from 'node:fs';

// ---- the replaced modules ------------------------------------------------------------------------------------------
const ANY = `const any = new Proxy(function () {}, { get: (t, k) => (k === 'then' || typeof k === 'symbol' ? undefined : any), apply: () => any });`;
const STUBS = {
  '/src/ui/missions-hud.js': `${ANY} export function createMissionUI() { return any; }`,
  '/src/retention/mission-hooks.js': `${ANY} export function createMissionRetention() { return any; }`,
  '/src/ui/challenges-panel.js': `${ANY}
    export function createChallengesPanel(hud, o) {
      const p = { view: 'list', root: { appendChild() {} }, shown: [], opts: o,
        showResult(r, x) { p.view = 'result'; p.shown.push({ r, x }); }, showList() { p.view = 'list'; } };
      return new Proxy(p, { get: (t, k) => (k in t ? t[k] : any) });
    }`,
  '/src/ui/share.js': `export async function prepareMission() { return null; } export async function prepareLanding() { return null; }
    export function missionLink() { return ''; } export function streakTag() { return ''; }`,
  '/src/retention/lb.js': `export function submitQuiet(o) { return globalThis.__lb.submit(o); }
    export async function boardTop() { return null; }`,
};
if (!nodeModule.registerHooks) { console.log('runtime wiring: skipped (module.registerHooks needs Node ≥ 22.15)\n\n0/0 passed'); process.exit(0); }
nodeModule.registerHooks({
  load(url, context, next) {
    for (const [end, source] of Object.entries(STUBS)) if (url.endsWith(end)) return { format: 'module', source, shortCircuit: true };
    return next(url, context);
  },
});

// ---- browser globals the runtimes read -----------------------------------------------------------------------------
const mem = {};
globalThis.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
globalThis.location = { search: '?mbrief=0&telemetry=0', pathname: '/', hostname: 'localhost', origin: 'http://localhost', href: 'http://localhost/' };
globalThis.addEventListener = () => {};
const lbCalls = [];
globalThis.__lb = { mode: 'ok', submit(o) { lbCalls.push(o); return globalThis.__lb.reply(o); }, reply: async () => ({ rank: 1 }) };

const { planMission, createMissionRuntime } = await import('../src/missions/runtime.js');
const { createFreeFlightChallenges } = await import('../src/missions/ff-runtime.js');
const { loadChallengeSet, submissionKey } = await import('../src/missions/challenges.js');
const { useRunways } = await import('../src/missions/ist/catalog.js');
const { runwayEnds } = await import('../src/flight/fixedwing-autopilot.js');
const { scoreLanding } = await import('../src/missions/landing-score.js');
const { landingEndNames, dailyLandingEnd } = await import('../src/missions/landing-challenges.js');
const { weeklyFor } = await import('../src/retention/weekly.js');
const { istanbulDay, DEG, FPM } = await import('../src/missions/util.js');

const rows = [];
function check(name, ok, detail = '') { rows.push({ name, ok: !!ok, detail }); }
const RW = { sf: JSON.parse(readFileSync(new URL('../data/sf/runways.json', import.meta.url), 'utf8')), ist: JSON.parse(readFileSync(new URL('../data/ist/runways.json', import.meta.url), 'utf8')) };
const fakeFlight = (o = {}) => ({
  position: { x: 0, y: 100, z: 0 }, velocity: { x: 0, y: 0, z: 0 }, onGround: false, crashed: false, heading: 0, pitch: 0, roll: 0,
  reset() {}, setWeather() {}, command() {}, failures: { inject: () => true, clear() {}, active: new Set(), random: {} }, ...o,
});
const world = (runways) => ({ runways, getGroundHeight: () => 0, getObstacleHeight: () => -Infinity, isWater: () => true, isOnRunway: () => true });

// ---- 1. SAR: the result screen of a search failed during the armed hover ---------------------------------------------
{
  useRunways(RW.ist);
  const plan = await planMission({ id: 'ist-arama-kurtarma' }, RW.ist, 'ist');
  const added = [];
  const boat = plan.mission.props[0];
  const far = { position: { x: boat.x - 7000, y: 300, z: boat.z } };
  const f = fakeFlight();
  const rt = createMissionRuntime(plan, { state: { world: world(RW.ist), flight: f, def: { spec: { category: 'helicopter' } } }, scene: { add: (o) => added.push(o), remove() {} }, camera: far, hud: null, touch: false, goToMenu() {}, resetFlight() {}, leave() {} });
  rt.resetFlight();
  rt.begin();
  const pg = added.map((o) => o.getObjectByName && o.getObjectByName('mission-props')).find(Boolean);
  const strobe = pg && pg.children[0] && pg.children[0].children.find((c) => c.isSprite);
  const flashes = () => { let n = 0; for (let i = 0; i < 60; i++) { rt.update(1 / 60); if (strobe.visible) n++; } return n; };
  const types = rt.objectives.map((o) => o.def.type).join(',');
  rt.objectives[0].status = 'done'; rt.update(1 / 60);   // the search ring found: the hover over the boat (armed)
  const hoverArmed = rt.objective && rt.objective.def.type === 'hover' && strobe ? flashes() : -1;
  const o = rt.objective; o.status = 'fail'; o.failReason = 'Asılı kalamadın'; o.failCode = 'obj';
  for (let i = 0; i < 40 && rt.phase !== 'result'; i++) rt.update(0.1);
  const atResult = rt.phase === 'result' && strobe ? flashes() : -1;
  check('SAR (the mission runtime): armed during the hover the strobe flashes from 7 km; the failed search\'s result screen keeps it dark (the boat stays)',
    hoverArmed > 0 && rt.phase === 'result' && atResult === 0 && pg.children.length === 1, `objectives ${types}, hover ${hoverArmed}, result ${atResult}, phase ${rt.phase}`);
}

// ---- 2. free flight (San Francisco, A320neo): quiet submissions, the day and week of a touchdown ----------------------
{
  const set = await loadChallengeSet('sf');
  const ENDS = runwayEnds(RW.sf);
  const card = (name, o = {}) => {
    const e = ENDS.find((r) => r.name === name);
    const along = o.along ?? 380;
    const td = { x: e.x + e.dx * along, z: e.z + e.dz * along, heading: e.course / DEG, track: e.course / DEG, vs: -(o.fpm ?? 120) / FPM, roll: 0, pitch: 4, gs: 70, onRunway: true };
    const c = scoreLanding(td, { category: 'airliner', ends: ENDS });
    if (o.at) c.at = o.at;
    if (o.assisted) c.assisted = true;
    return { c, td };
  };
  const make = () => {
    const listeners = [];
    const landing = { onResult: (cb) => listeners.push(cb), reset() {}, setProfile() {}, debug: () => ({ pending: null }) };
    const fl = fakeFlight();
    const ffc = createFreeFlightChallenges({ state: { world: world(RW.sf), flight: fl, def: { id: 'a320neo', spec: { category: 'airliner' } } }, scene: { add() {}, remove() {} }, camera: null, hud: null, landing, set, aircraft: 'a320neo', canToggle: () => true });
    ffc.__f = fl;
    return { ffc, land: (name, o) => { const { c, td } = card(name, o); for (const cb of listeners) cb(c, td); return c; } };
  };
  const board = (ffc, id) => { ffc.panel.opts.onBoard(id); const v = ffc.panel.shown[ffc.panel.shown.length - 1]; return v && v.x.submit; };
  const tick = () => new Promise((ok) => setTimeout(ok, 0));

  // a landing whose card does not open (the series' does): its best goes out quietly
  const day = istanbulDay(), dayMs = (d) => Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8));
  const runOnce = async (reply) => {
    for (const k of Object.keys(mem)) delete mem[k];
    lbCalls.length = 0;
    let release = null;
    globalThis.__lb.reply = reply === 'pending' ? () => new Promise((ok) => { release = ok; }) : async () => reply;
    const { ffc, land } = make();
    land('KSFO 28R', { fpm: 200 }); land('KOAK 30', { fpm: 200 }); land('KNGZ 24', { fpm: 90 });
    const quiet = lbCalls.filter((o) => o.board === 'ff-landing').pop();   // (the last: this landing's best)
    const inFlight = board(ffc, 'landing');
    await tick();
    const after = board(ffc, 'landing');
    if (release) { release(null); await tick(); }
    const afterRelease = release ? board(ffc, 'landing') : undefined;
    return { quiet, inFlight, after, afterRelease };
  };
  const ok = await runOnce({ rank: 2 }), bad = await runOnce(null), pend = await runOnce('pending');
  check('Free flight: a landing best sent quietly (its card did not open) is not offered in "Sıralama" in flight or once taken; a failed POST is offered again',
    ok.quiet && ok.after === null && bad.quiet && bad.after && bad.after.score === bad.quiet.score && pend.inFlight === null && pend.after === null && pend.afterRelease && pend.afterRelease.score === pend.quiet.score,
    JSON.stringify({ ok: [!!ok.quiet, ok.after], bad: bad.after, pend: [pend.inFlight, pend.after, pend.afterRelease && pend.afterRelease.score] }));

  // an assisted landing under a better manual one: its card does not open (the series' does), and it leads the
  // "Destekli" list → it goes out quietly to as-ff-landing
  {
    for (const k of Object.keys(mem)) delete mem[k];
    lbCalls.length = 0; globalThis.__lb.reply = async () => ({ rank: 1 });
    const { land } = make();
    land('KSFO 28R', { fpm: 90 }); land('KOAK 30', { fpm: 200 });
    const c3 = land('KNGZ 24', { fpm: 260, assisted: true });
    await tick();
    const as = lbCalls.find((o) => o.board === 'as-ff-landing');
    check('Free flight: an assisted landing below the manual best (the first on the "Destekli" list) goes out quietly to as-ff-landing',
      as && as.score === c3.points * 20 && as.assisted, JSON.stringify(lbCalls.map((o) => [o.board, o.score])));
  }

  // a timed run (Alçak geçiş, 5 gates): its time goes with the stored record, so "Sıralama" and the result are one
  // submission (the same board, score, stars, sec, aircraft)
  {
    for (const k of Object.keys(mem)) delete mem[k];
    lbCalls.length = 0;
    const { ffc } = make();
    const f = ffc.__f, e = ffc.tracker.byId['low-pass'], G = e.gates;
    const put = (x, y, z, dt) => { f.position = { x, y, z }; f.velocity = { x: 0, y: 0, z: 0 }; ffc.update(dt); };
    put(G[0].x - G[0].nx * 300, 40, G[0].z - G[0].nz * 300, 0.1);
    for (const g of G) { put(g.x - g.nx * 60, 40, g.z - g.nz * 60, 6); put(g.x + g.nx * 60, 40, g.z + g.nz * 60, 0.5); }
    const r = ffc.session.find((x) => x.id === 'low-pass');
    await new Promise((ok) => setTimeout(ok, 1300));
    const res = ffc.panel.shown.find((v) => v.r.id === 'low-pass');
    const o = board(ffc, 'low-pass');
    check('Free flight: a timed run\'s "Sıralama" offer carries its time — the same submission as its result (score, stars, sec)',
      r && r.ok && Number.isFinite(r.time) && o && res && res.x.submit && o.sec === r.time && o.score === res.x.submit.score && o.stars === res.x.submit.stars && o.sec === res.x.submit.sec,
      JSON.stringify({ r: r && [r.ok, r.score, r.time], o, sub: res && res.x.submit }));
  }

  // Günün inişi at 23:59:59 yesterday (İstanbul), rated after midnight: yesterday's record and submission
  {
    for (const k of Object.keys(mem)) delete mem[k];
    lbCalls.length = 0; globalThis.__lb.reply = async () => ({ rank: 1 });
    const yday = istanbulDay(new Date(dayMs(day) - 12 * 3600e3)), at = dayMs(day) - 3 * 3600e3 - 1000;   // (İstanbul UTC+3: 23:59:59 yesterday)
    const names = landingEndNames(RW.sf), yEnd = dailyLandingEnd(names, yday, 'sf');
    const { ffc, land } = make();
    land(yEnd, { fpm: 120, at });
    await new Promise((ok) => setTimeout(ok, 1300));   // (desktop: the result opens 1.2 s after its toast)
    const store = JSON.parse(mem['gokyuzu.ffc'] || '{"e":{}}').e;
    // (its result opens — a new best — so nothing goes out quietly: "Sıralama" of that result submits with r.day)
    const res = ffc.panel.shown.map((v) => v.r).find((r) => r.id === 'daily-land') || null;
    check(`Free flight: a Günün inişi touchdown at 23:59:59 (${yday}) rated after midnight is ${yday}'s record (not ${day}'s)`,
      store[`daily-land@${yday}`] && store[`daily-land@${yday}`].done && !store[`daily-land@${day}`] && res && res.day === yday,
      JSON.stringify({ keys: Object.keys(store), res: res && res.day }));
  }

  // İniş serisi begun on a Sunday 23:59:59 of a week whose pick it is, finished now: that week's weekly board
  {
    let sun = null;
    for (let w = 1; w < 80 && !sun; w++) {
      const t = dayMs(day) - w * 7 * 86400e3;
      const dow = new Date(t).getUTCDay(), sunMs = t + ((7 - dow) % 7) * 86400e3;   // (a Sunday in that week)
      if (sunMs < dayMs(day) - 86400e3 && weeklyFor({ ff: 'land-series' }, new Date(sunMs + 12 * 3600e3))) sun = sunMs;
    }
    for (const k of Object.keys(mem)) delete mem[k];
    lbCalls.length = 0; globalThis.__lb.reply = async () => ({ rank: 1 });
    const at = sun ? sun + 21 * 3600e3 - 1000 : 0;   // 23:59:59 İstanbul that Sunday
    const wk = sun ? weeklyFor({ ff: 'land-series' }, new Date(at)) : null;
    const { land } = make();
    if (sun) { land('KSFO 28R', { fpm: 120, at }); land('KOAK 30', { fpm: 120 }); land('KNGZ 24', { fpm: 120 }); }
    const weekly = lbCalls.find((o) => o.weekly);
    check('Free flight: an İniş serisi begun on a Sunday 23:59:59 (the week\'s pick) and finished now goes to that week\'s weekly board',
      wk && weekly && weekly.board === wk.board, JSON.stringify({ sun: sun && new Date(sun).toISOString(), want: wk && wk.board, got: weekly && weekly.board }));
  }
}

// ---- 3. the real landing card across a real midnight (clock frozen: Sunday 23:59:59 → Monday 00:00:01.5 İstanbul) ----
{
  const { createLandingCard } = await import('../src/ui/landing.js');
  const { checkScore } = await import('../infra/leaderboard/lambda/validate.mjs');
  const RULES = JSON.parse(readFileSync(new URL('../infra/leaderboard/lambda/rules.json', import.meta.url), 'utf8'));
  // a minimal DOM: elements that take what the card writes; a missing child is a fresh element
  class FakeEl {
    constructor(tag) {
      this.tagName = tag; this.style = {}; this.dataset = {}; this.attrs = {}; this.kids = [];
      this.classList = { add() {}, remove() {}, toggle() {}, contains: () => false };
      this.children = new Proxy(this.kids, { get: (t, k) => (k in t ? t[k] : /^\d+$/.test(String(k)) ? (t[k] = new FakeEl('i')) : undefined) });
    }
    appendChild(c) { this.kids.push(c); return c; } append(...c) { this.kids.push(...c); } prepend() {} remove() {} replaceChildren() {}
    setAttribute(k, v) { this.attrs[k] = v; } getAttribute(k) { return this.attrs[k] ?? null; } removeAttribute(k) { delete this.attrs[k]; }
    addEventListener() {} removeEventListener() {} contains() { return false; } querySelector() { return null; } querySelectorAll() { return []; }
    blur() {} focus() {} getBoundingClientRect() { return { width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 }; }
  }
  const savedDoc = globalThis.document;
  globalThis.document = { createElement: (t) => new FakeEl(t), body: new FakeEl('body'), head: new FakeEl('head'), documentElement: new FakeEl('html'),
    activeElement: null, getElementById: () => null, querySelector: () => null, addEventListener() {} };
  const RealDate = Date;
  let NOW = RealDate.now();
  globalThis.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
  try {
    // a Sunday (İstanbul) of a week whose free-flight pick is İniş serisi
    const today = RealDate.UTC(2026, 11, 9);
    let sun = null;
    for (let w = 1; w < 120 && !sun; w++) {
      const t = today - w * 7 * 86400e3, dow = new RealDate(t).getUTCDay(), s0 = t + ((7 - dow) % 7) * 86400e3;
      if (weeklyFor({ ff: 'land-series' }, new RealDate(s0 + 12 * 3600e3))) sun = s0;
    }
    const at = (h, m, sec) => sun + (h - 3) * 3600e3 + m * 60e3 + sec * 1000;   // (İstanbul UTC+3 on day `sun`)
    const sunDay = istanbulDay(new RealDate(sun + 12 * 3600e3)), names = landingEndNames(RW.sf), dEnd = dailyLandingEnd(names, sunDay, 'sf');
    const ENDS = runwayEnds(RW.sf), others = ['KOAK 30', 'KNGZ 24', 'KSFO 28R', 'KSFO 10L'].filter((n) => n !== dEnd);
    const handlers = {};
    const f = fakeFlight({ on: (ev, cb) => { (handlers[ev] = handlers[ev] || []).push(cb); }, spec: { category: 'airliner' }, onGround: true });
    const lc = createLandingCard({ hud: { mountLayer() {} }, getWorld: () => ({ runways: RW.sf }) });
    lc.attach(f, { id: 'a320neo', spec: { category: 'airliner' } });
    for (const k of Object.keys(mem)) delete mem[k];
    lbCalls.length = 0;
    globalThis.__lb.reply = async (o) => (o.board === 'ff-daily-land' ? null : { rank: 1 });   // (the daily POST fails)
    const set = await loadChallengeSet('sf');
    const ffc = createFreeFlightChallenges({ state: { world: world(RW.sf), flight: f, def: { id: 'a320neo', spec: { category: 'airliner' } } }, camera: null, hud: null, landing: lc, set, aircraft: 'a320neo', canToggle: () => true });
    // a touchdown at `t0`: the card rates it once 2.5 s on the ground have passed (the clock runs on)
    const touch = (name, t0) => {
      const e = ENDS.find((r) => r.name === name), sp = 70;
      f.position = { x: e.x + e.dx * 380, y: e.elevation || 0, z: e.z + e.dz * 380 };
      f.velocity = { x: e.dx * sp, y: 0, z: e.dz * sp };
      f.heading = e.course / DEG; f.verticalSpeed = -120 / FPM; f.onGround = true;
      NOW = t0;
      for (const cb of handlers.touchdown) cb({ verticalSpeed: -120 / FPM, onRunway: true });
      for (let i = 0; i < 60 && lc.debug().pending; i++) { NOW += 100; lc.update(0.1, f); }
    };
    touch(others[0], at(23, 50, 0)); touch(others[1], at(23, 55, 0));
    touch(dEnd, at(23, 59, 59));   // rated Monday 00:00:01.5: the series completes, Günün inişi goes out quietly (and fails)
    const rated = NOW;
    await new Promise((ok) => setTimeout(ok, 0));
    const sctx = { rules: RULES, stage: 'production', now: rated };
    const body = (o) => ({ mission: o.board, day: o.day || undefined, score: o.score, stars: o.stars, ac: o.ac, sec: o.sec, sid: 'abcdefghijklmnopqrstuv' });
    const daily = lbCalls.find((o) => o.board === 'ff-daily-land'), weekly = lbCalls.find((o) => o.weekly);
    const wk = weeklyFor({ ff: 'land-series' }, new RealDate(at(23, 50, 0)));
    // Monday: "Sıralama" of Günün inişi offers Sunday's failed result, for Sunday
    NOW = rated + 60e3;
    ffc.panel.opts.onBoard('daily-land');
    const v = ffc.panel.shown[ffc.panel.shown.length - 1];
    check(`Landing card across midnight (${sunDay} 23:59:59 → Monday 00:00:01.5): Günün inişi POST for ${sunDay} and the series' weekly POST (${wk && wk.board}) pass the shipped validator; Monday's "Sıralama" offers the failed daily result for ${sunDay}`,
      istanbulDay(new RealDate(rated)) !== sunDay && daily && daily.day === sunDay && checkScore(body(daily), sctx).ok
      && wk && weekly && weekly.board === wk.board && checkScore(body(weekly), sctx).ok
      && v && v.r.id === 'daily-land' && v.r.day === sunDay && v.x.submit && v.x.submit.score === daily.score && v.x.submit.stars === daily.stars,
      JSON.stringify({ sunDay, rated: new RealDate(rated).toISOString(), daily, weekly, dv: daily && checkScore(body(daily), sctx), wv: weekly && checkScore(body(weekly), sctx), offer: v && [v.r.id, v.r.day, v.x.submit] }));
  } finally { globalThis.Date = RealDate; if (savedDoc === undefined) delete globalThis.document; else globalThis.document = savedDoc; }
}

// ---- report -------------------------------------------------------------------------------------------------------------
const w = Math.max(...rows.map((r) => r.name.length));
for (const r of rows) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(w)}  ${r.ok ? '' : r.detail}`);
const failed = rows.filter((r) => !r.ok).length;
console.log(`\n${rows.length - failed}/${rows.length} passed`);
process.exit(failed ? 1 : 0);
