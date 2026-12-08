// Behaviour of the mission and free-flight runtimes as the game drives them (src/missions/runtime.js,
// src/missions/ff-runtime.js), in Node: only the DOM views and the network are replaced (loader hooks below: the
// missions HUD, the challenges panel, the mission retention hooks, retention/lb.js). Everything else is the real code —
// the tracker, the objectives, the progress store, the markers (three without a renderer), the weekly pick.
//   - SAR: a search that fails during the hover over the boat (the strobe armed) shows its result with the strobe dark
//   - free flight: a quiet submission is "sent" while in flight, offered again in "Sıralama" when the POST failed;
//     a Günün inişi touchdown at 23:59:59 rated after midnight is recorded for its own day; a series begun then goes
//     to the weekly board of the week it began in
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
    return { c, td };
  };
  const make = () => {
    const listeners = [];
    const landing = { onResult: (cb) => listeners.push(cb), reset() {}, setProfile() {}, debug: () => ({ pending: null }) };
    const ffc = createFreeFlightChallenges({ state: { world: world(RW.sf), flight: fakeFlight(), def: { id: 'a320neo', spec: { category: 'airliner' } } }, camera: null, hud: null, landing, set, aircraft: 'a320neo', canToggle: () => true });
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

  // Günün inişi at 23:59:59 yesterday (İstanbul), rated after midnight: yesterday's record and submission
  {
    for (const k of Object.keys(mem)) delete mem[k];
    lbCalls.length = 0; globalThis.__lb.reply = async () => ({ rank: 1 });
    const yday = istanbulDay(new Date(dayMs(day) - 12 * 3600e3)), at = dayMs(day) - 21 * 3600e3 - 1000;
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

// ---- report -------------------------------------------------------------------------------------------------------------
const w = Math.max(...rows.map((r) => r.name.length));
for (const r of rows) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(w)}  ${r.ok ? '' : r.detail}`);
const failed = rows.filter((r) => !r.ok).length;
console.log(`\n${rows.length - failed}/${rows.length} passed`);
process.exit(failed ? 1 : 0);
