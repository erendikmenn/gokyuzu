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
const onPage = {};
globalThis.addEventListener = (type, f) => { (onPage[type] ||= []).push(f); };
const lbCalls = [];
globalThis.__lb = { mode: 'ok', submit(o) { lbCalls.push(o); return globalThis.__lb.reply(o); }, reply: async () => ({ rank: 1 }) };

const { planMission, createMissionRuntime } = await import('../src/missions/runtime.js');
const { createFreeFlightChallenges } = await import('../src/missions/ff-runtime.js');
const { loadChallengeSet, submissionKey, recordChallenge } = await import('../src/missions/challenges.js');
const { useRunways } = await import('../src/missions/ist/catalog.js');
const { runwayEnds } = await import('../src/flight/fixedwing-autopilot.js');
const { scoreLanding } = await import('../src/missions/landing-score.js');
const { landingEndNames, dailyLandingEnd } = await import('../src/missions/landing-challenges.js');
const { weeklyFor } = await import('../src/retention/weekly.js');
const { istanbulDay, DEG, FPM, dirOf } = await import('../src/missions/util.js');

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

// ---- 1b. the page is left during a mission: over for good, or kept by the browser and shown again ---------------------
for (const persisted of [true, false]) {
  const plan = await planMission({ id: 'gg-under' }, RW.sf, 'sf'), at = { x: plan.mission.start.x, y: 300, z: plan.mission.start.z };
  const f = fakeFlight({ position: at });
  onPage.pagehide = [];
  const rt = createMissionRuntime(plan, { state: { world: world(RW.sf), flight: f, def: { spec: { category: 'fighter' } } }, scene: { add() {}, remove() {} }, camera: f, hud: null, touch: false, goToMenu() {}, resetFlight() {}, leave() {} });
  rt.resetFlight(); rt.begin();
  for (let i = 0; i < 300; i++) rt.update(1 / 60);
  for (const h of onPage.pagehide) h({ persisted });
  const left = rt.phase;
  for (let t = 5; t < plan.mission.limit + 5; t += 0.1) rt.update(0.1);
  check(persisted ? 'the browser kept the page and shows it again: the mission goes on, its clock runs to the limit' : 'a page that is gone: the mission is over',
    persisted ? left === 'run' && rt.phase === 'result' && rt.debug().result?.ok === false : left === 'result' && !rt.debug().result, JSON.stringify({ left, now: rt.debug() }));
}

// ---- 1c. the result waits for the last words on the radio, not for ever -------------------------------------------------
{
  const until = async (talks) => {
    const plan = await planMission({ id: 'gg-under' }, RW.sf, 'sf'), f = fakeFlight({ position: { x: plan.mission.start.x, y: 300, z: plan.mission.start.z } });
    let t = 0, said = 0, over = false;
    plan.systems = [...(plan.systems || []), { id: 'talk', mod: { create: () => ({ busy: () => said < talks, finish() { over = true; }, update(dt) { if (over) said += dt; } }) } }];      // (his words only go on when time does)
    const rt = createMissionRuntime(plan, { state: { world: world(RW.sf), flight: f, def: { spec: { category: 'fighter' } } }, scene: { add() {}, remove() {} }, camera: f, hud: null, touch: false, goToMenu() {}, resetFlight() {}, leave() {} });
    rt.resetFlight(); rt.begin(); for (let i = 0; i < 60; i++) rt.update(1 / 60);
    f.crashed = true; for (; rt.phase !== 'result' && t < 20; t += 0.05) rt.update(0.05);
    return t;
  };
  const quiet = await until(0), short = await until(quiet + 1.5), long = await until(1e9);
  check('the result card: at its time when nobody speaks, after the last words when somebody does, 3.5 s late at the most',
    Math.abs(short - quiet - 1.5) < 0.16 && long - quiet > 3.3 && long - quiet < 3.7, JSON.stringify({ quiet, short, long }));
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
  const make = (extra = {}) => {
    const listeners = [];
    const landing = { onResult: (cb) => listeners.push(cb), reset() {}, setProfile() {}, debug: () => ({ pending: null }) };
    const fl = fakeFlight();
    const ffc = createFreeFlightChallenges({ state: { world: world(RW.sf), flight: fl, def: { id: 'a320neo', spec: { category: 'airliner' } }, ...extra }, scene: { add() {}, remove() {} }, camera: null, hud: null, landing, set, aircraft: 'a320neo', canToggle: () => true });
    ffc.__f = fl;
    return { ffc, land: (name, o) => { const { c, td } = card(name, o); for (const cb of listeners) cb(c, td); return c; } };
  };
  const view = (ffc, id) => { ffc.panel.opts.onBoard(id); return ffc.panel.shown[ffc.panel.shown.length - 1]; };
  const board = (ffc, id) => { const v = view(ffc, id); return v && v.x.submit; };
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
  // the menu's "Sınırsız yakıt": the same landings finish nothing — no personal best, no submission, the panel says why
  {
    for (const k of Object.keys(mem)) delete mem[k];
    lbCalls.length = 0;
    globalThis.__lb.reply = async () => ({ rank: 1 });
    const { ffc, land } = make({ fuelUnlimited: true });
    land('KSFO 28R', { fpm: 200 }); land('KOAK 30', { fpm: 200 }); land('KNGZ 24', { fpm: 90 });
    await tick();
    const ffcKeys = Object.keys(mem).filter((k) => /ffc/.test(k) && mem[k] && /"best"/.test(mem[k]));
    const dbg = ffc.debug();
    check('unlimited fuel: landings submit nothing and write no personal best (challenges off)', lbCalls.length === 0 && ffcKeys.length === 0 && dbg.session.length === 0,
      JSON.stringify({ calls: lbCalls.length, ffcKeys, session: dbg.session.length }));
  }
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

  // İniş serisi begun on a Sunday 23:59:59 of a week whose pick it is, finished now (days later): that week's board no
  // longer takes scores (the leaderboard writes a week within a day of it) → no weekly POST; the series' own result stays
  // (finished within the day of grace: section 3)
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
    const { ffc, land } = make();
    if (sun) { land('KSFO 28R', { fpm: 120, at }); land('KOAK 30', { fpm: 120 }); land('KNGZ 24', { fpm: 120 }); }
    await tick();
    const weekly = lbCalls.find((o) => o.weekly), r = ffc.session.find((x) => x.id === 'land-series');
    check('Free flight: an İniş serisi begun on a Sunday 23:59:59 (the week\'s pick) and finished days later sends nothing to that week\'s expired weekly board; its own result stays',
      wk && !weekly && r && r.ok && !r.weekly, JSON.stringify({ sun: sun && new Date(sun).toISOString(), week: wk && wk.board, got: weekly && weekly.board, r: r && [r.ok, r.score] }));
  }
  // across a reload: a failed assisted record (the manual one confirmed) is still offered by "Sıralama" — the next page
  // neither re-offers the confirmed manual one nor loses the assisted one (a tie at the maximum could never resend it)
  {
    for (const k of Object.keys(mem)) delete mem[k];
    lbCalls.length = 0; globalThis.__lb.reply = async (o) => (o.board === 'as-ff-landing' ? null : { rank: 1 });
    const dEnd = dailyLandingEnd(landingEndNames(RW.sf), day, 'sf'), rw = ['KSFO 28R', 'KOAK 30', 'KNGZ 24', 'KSFO 10L'].filter((n) => n !== dEnd);
    const a = make();
    const cm = a.land(rw[0], { fpm: 90 });   // (not the day's runway: its result opens, nothing goes out quietly)
    const vm = view(a.ffc, 'landing'), m = vm && vm.x.submit;
    if (vm && vm.x.onSubmitted) vm.x.onSubmitted({ rank: 1, improved: true, best: { score: m.score } });   // ("Sıralama": the manual best taken)
    a.land(rw[1], { fpm: 200 }); const ca = a.land(rw[2], { fpm: 260, assisted: true });
    await tick();
    const b = make();   // (a reload: a new page, the same store)
    const o = board(b.ffc, 'landing');
    check('Free flight, after a reload: "Sıralama" offers the failed assisted landing (as-ff-landing), not the manual best already taken',
      m && m.score === cm.points * 20 && o && o.assisted === true && o.score === ca.points * 20,
      JSON.stringify({ m, o, calls: lbCalls.map((x) => [x.board, x.score]) }));
  }

  // a failed submission of the stored record's score with fewer stars (a tie flown worse): "Sıralama" offers the stored
  // 3★ one — once sent, the equal 3★ could no longer repair a 2★ entry
  {
    for (const k of Object.keys(mem)) delete mem[k];
    const pk = 'land-series', k = submissionKey(pk, 'ff-land-series', false, 2700);
    mem['gokyuzu.ffc'] = JSON.stringify({ v: 1, e: { [pk]: { best: 2700, stars: 3, runs: 2, done: true, ac: 'a320neo',
      bb: { best: 2700, stars: 3, ac: 'a320neo' }, sb: { b: 'ff-land-series', best: 2700, stars: 3, ac: 'a320neo' }, lb: { m: 2700 },
      unsent: { 'ff-land-series|m': { k, o: { score: 2700, stars: 2, ac: 'a320neo', assisted: false }, day: '' } } } } });
    const { ffc } = make();
    const o = board(ffc, 'land-series');
    check('Free flight: a failed tie with fewer stars (2★) gives way to the stored 3★ record in "Sıralama"',
      o && o.score === 2700 && o.stars === 3, JSON.stringify(o));
  }

  // a failed payload kept from an older page for another board (the challenge since retuned: ff-landing → a versioned
  // board) or outside the board's score rules is never offered to the current board
  {
    for (const k of Object.keys(mem)) delete mem[k];
    const e = make().ffc.tracker.byId['landing'], pk = 'landing';
    const old = submissionKey(pk, 'ff-landing-v0', true, 1900), big = submissionKey(pk, e.board, false, 999999);
    mem['gokyuzu.ffc'] = JSON.stringify({ v: 1, e: { [pk]: { best: 0, stars: 0, runs: 1, done: false,
      unsent: { 'ff-landing-v0|as': { k: old, o: { score: 1900, stars: 3, ac: 'a320neo', assisted: true }, day: '' },
        [`${e.board}|m`]: { k: big, o: { score: 999999, stars: 3, ac: 'a320neo', assisted: false }, day: '' } } } } });
    const { ffc } = make();
    const o = board(ffc, 'landing');
    check('Free flight: a failed payload kept for another board (a retuned challenge\'s old one) or outside the board\'s rules is not offered',
      o === null || o === undefined, JSON.stringify({ board: e.board, o }));
  }

  // an older client (another tab) raised the lifetime best past its list's noted best: a lower run of that list is no
  // longer the list's best (not sent quietly as one)
  {
    for (const k of Object.keys(mem)) delete mem[k];
    mem['gokyuzu.ffc'] = JSON.stringify({ v: 1, e: { landing: { best: 2000, stars: 3, runs: 3, done: true, ac: 'a320neo', lb: { m: 1800 } } } });
    const r = recordChallenge('landing', { ok: true, score: 1900, stars: 3, ac: 'a320neo', board: 'ff-landing' }, 'sf');
    const ra = recordChallenge('landing', { ok: true, score: 1700, stars: 2, ac: 'a320neo', assisted: true, board: 'ff-landing' }, 'sf');
    check('Free flight: the lifetime best counts for its own list even when lb exists (an older tab\'s 2000 over lb.m 1800: a manual 1900 is not the list\'s best; the assisted list\'s first is)',
      r.newListBest === false && ra.newListBest === true, JSON.stringify({ r, ra }));
  }
}

// ---- 2b. free flight in İstanbul: under each Boğaz bridge, untracked, real and unlimited fuel ------------------------
// (the bridges' deck underside from data/ist/bridges.json, the landmark model's own profile; flown at 150 m/s, 60 Hz)
{
  useRunways(RW.ist);
  const set = await loadChallengeSet('ist', RW.ist);
  const { BRIDGES } = await import('../src/missions/ist/catalog.js');
  const DATA = JSON.parse(readFileSync(new URL('../data/ist/bridges.json', import.meta.url), 'utf8')).bridges;
  const decks = Object.entries(BRIDGES).map(([id, b]) => ({ b, ax: dirOf(b.axis), deck: DATA.find((x) => x.id === id).deck }));
  const spanAt = (x, z, out = {}) => {
    out.bottom = -Infinity; out.top = -Infinity;
    for (const d of decks) {
      const vx = x - d.b.x, vz = z - d.b.z, s = vx * d.ax.dx + vz * d.ax.dz, c = vx * -d.ax.dz + vz * d.ax.dx;
      if (Math.abs(c) > 16) continue;
      let best = null;
      for (const p of d.deck) if (!best || Math.abs(p.s - s) < Math.abs(best.s - s)) best = p;
      if (Math.abs(best.s - s) > 30) continue;
      out.bottom = best.bottom; out.top = best.top;
    }
    return out;
  };
  const fly = (bid, fuelUnlimited, along, y) => {
    for (const k of Object.keys(mem)) delete mem[k];
    lbCalls.length = 0;
    const b = BRIDGES[bid], ax = dirOf(b.axis), n = { dx: -ax.dz, dz: ax.dx };
    const msgs = [];
    const fl = fakeFlight({ position: { x: 0, y, z: 0 } });
    const w = { ...world(RW.ist), getObstacleSpan: spanAt };
    const ffc = createFreeFlightChallenges({ state: { world: w, flight: fl, def: { id: 'f16', spec: { category: 'fighter' } }, fuelUnlimited }, scene: { add() {}, remove() {} }, camera: null,
      hud: { showMessage: (t) => msgs.push(String(t)) }, landing: null, set, aircraft: 'f16', canToggle: () => true });
    for (let d = -600; d <= 600; d += 2.5) {   // 150 m/s
      fl.position.x = b.x + ax.dx * along + n.dx * d; fl.position.z = b.z + ax.dz * along + n.dz * d;
      fl.velocity = { x: n.dx * 150, y: 0, z: n.dz * 150 };
      ffc.update(1 / 60);
    }
    const store = Object.keys(mem).filter((k) => /ffc/.test(k) && /"best"/.test(mem[k] || ''));
    const later = ffc.panel.shown.length;   // (the desktop result opens 1.2 s later: counted by the caller after a wait)
    return { msgs, store, sent: lbCalls.length, weeklyOnly: lbCalls.every((o) => o.weekly), streak: Object.keys(mem).some((k) => /streak/.test(k)), ffc, later };
  };
  const out = []; let ok = true;
  for (const bid of ['bogazici', 'fsm', 'yss']) {
    const b = BRIDGES[bid], title = new RegExp(`✓ ${b.name}.*: [\\d.]+ puan ★`);
    const deck = fly(bid, false, 30, 60), udeck = fly(bid, true, 30, 60);   // 60 m: under the model's deck (64 / 64 / 73 m), not under İstanbul's 57 m fallback
    const mid = fly(bid, false, 30, 35), tower = fly(bid, false, b.half - 70, 35), over = fly(bid, false, 30, 110);
    const umid = fly(bid, true, 30, 35), utower = fly(bid, true, b.half - 70, 35), uover = fly(bid, true, 30, 110);
    const cheer = (r) => r.msgs.find((m) => title.test(m));
    const pts = (r) => { const m = cheer(r); return m ? +m.match(/([\d.]+) puan/)[1].replace(/\./g, '') : 0; };
    await new Promise((ok) => setTimeout(ok, 1400));   // (present(): the result panel 1.2 s after the toast)
    // a real-fuel pass may go to this week's board when the week's pick is this bridge; unlimited fuel: nothing at all
    const good = cheer(mid) && /★★★/.test(cheer(mid)) && mid.store.length === 1 && mid.weeklyOnly && mid.ffc.panel.shown.length === 1
      && cheer(deck) && cheer(udeck) && udeck.store.length === 0
      && umid.sent === 0 && !umid.streak && umid.ffc.panel.shown.length === 0
      && cheer(tower) && pts(tower) < pts(mid) && !cheer(over) && over.store.length === 0
      && cheer(umid) && /★★★/.test(cheer(umid)) && /skor kaydedilmez/.test(cheer(umid)) && umid.store.length === 0 && umid.sent === 0
      && cheer(utower) && utower.store.length === 0 && !cheer(uover);
    if (!good) ok = false;
    out.push(`${bid}: 60 m ${pts(deck)}/${pts(udeck)}, mid ${pts(mid)} [${mid.msgs.join(' / ')}] store ${mid.store.length}, tower ${pts(tower)}, over ${over.msgs.length}; unlimited mid [${umid.msgs.join(' / ')}] store ${umid.store.length} sent ${umid.sent}, tower ${pts(utower)}, over ${uover.msgs.length}`);
  }
  check('İstanbul free flight, untracked: under 15 Temmuz / FSM / YSS mid-span → toast with points + ★★★ (recorded); beside a tower → fewer points; at 60 m under the model deck → done; over the deck → none; unlimited fuel → the same toast, "skor kaydedilmez", nothing stored, sent, opened or added to the streak',
    ok, out.join(' || '));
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

    // Monday's own Günün inişi, taken from "Sıralama": Sunday's failed one is offered again, for Sunday
    const monDay = istanbulDay(new RealDate(at(23, 59, 59) + 12 * 3600e3)), mEnd = dailyLandingEnd(names, monDay, 'sf');
    touch(mEnd, at(24, 10, 0));
    const vm = (() => { ffc.panel.opts.onBoard('daily-land'); return ffc.panel.shown[ffc.panel.shown.length - 1]; })();
    const mon = vm && vm.x.submit && vm.r.day === monDay ? vm.x.submit : null;
    if (mon) vm.x.onSubmitted({ rank: 1, improved: true, best: { score: mon.score } });
    const offerAt = (t) => { NOW = t; ffc.panel.opts.onBoard('daily-land'); const x = ffc.panel.shown[ffc.panel.shown.length - 1]; return x && x.x.submit ? { day: x.r.day, ...x.x.submit } : null; };
    const o1 = offerAt(at(24, 20, 0));
    check(`Günün inişi: with Monday's own record taken, "Sıralama" still offers Sunday's failed one for ${sunDay}`,
      mon && o1 && o1.day === sunDay && o1.score === daily.score, JSON.stringify({ monDay, mon, o1 }));
    // the days the server takes are UTC ones: Tuesday 00:30 İstanbul (Monday UTC) still Sunday's; Tuesday 03:30 (Tuesday
    // UTC) no longer
    const tue1 = at(48, 30, 0), tue2 = at(51, 30, 0), o2 = offerAt(tue1), o3 = offerAt(tue2);
    check(`Günün inişi: a failed daily result is offered as long as the leaderboard takes its day (UTC yesterday … tomorrow): ${sunDay} at Tuesday 00:30 İstanbul yes, at 03:30 no`,
      o2 && o2.day === sunDay && checkScore(body({ ...o2, board: 'ff-daily-land', ac: daily.ac }), { ...sctx, now: tue1 }).ok && o3 === null
      && !checkScore(body({ ...daily }), { ...sctx, now: tue2 }).ok,
      JSON.stringify({ o2, o3 }));
  } finally { globalThis.Date = RealDate; if (savedDoc === undefined) delete globalThis.document; else globalThis.document = savedDoc; }
}

// ---- report -------------------------------------------------------------------------------------------------------------
const w = Math.max(...rows.map((r) => r.name.length));
for (const r of rows) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(w)}  ${r.ok ? '' : r.detail}`);
const failed = rows.filter((r) => !r.ok).length;
console.log(`\n${rows.length - failed}/${rows.length} passed`);
process.exit(failed ? 1 : 0);
