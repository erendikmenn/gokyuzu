// Every mission of both maps as the player sees it: the briefing, the strip in flight, the result card, "Tekrar dene" / "Sonraki görev" / "Paylaş" /
// "Menü", challenge links, the week's mission and the leaderboard. The runtime (src/missions/runtime.js), its screens (src/ui/missions-hud.js,
// mission-parts.js, share.js), the retention lines (src/retention/mission-hooks.js), the leaderboard client and the service's own handler with its
// real rules are the shipped code; only the page (small-dom.mjs), the flight (a point that a pilot moves) and the time are stand-ins.
// Run: node tests/mission-screens.test.mjs
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { setupPage, Ev, SmallNode } from './small-dom.mjs';
import { readMarkup } from './small-html.mjs';
import { keyHintDue } from '../src/app/display-tips.js';
import { unbroken } from '../src/missions/util.js';
import { createApp } from '../infra/leaderboard/lambda/app.mjs';
import { createMemoryDb } from '../infra/leaderboard/lambda/memdb.mjs';

const json = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const page = setupPage();
readMarkup();
Object.assign(globalThis, { innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1, screen: { width: 1280, height: 720 } });

// a canvas that notes what is written on it (the share card)
const written = [];
SmallNode.prototype.getContext = function () {
  if (this.tagName !== 'CANVAS') return null;
  return new Proxy({}, { get: (t, k) => (k in t ? t[k] : k === 'measureText' ? (s) => ({ width: String(s).length * 12 }) : k === 'fillText' ? (s) => { written.push(String(s)); }
    : /^create/.test(k) ? () => ({ addColorStop() {} }) : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
};
SmallNode.prototype.toBlob = (f) => f(new Blob(['png']));
const copied = [];
Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { copied.push(t); } } });

// the service: the handler and the rules that are deployed, its store in memory; and the statistics
const RULES = json('../infra/leaderboard/lambda/rules.json');
let service = 'up', app = null;
const posts = [], refused = [], told = [];
const newService = () => { app = createApp({ db: createMemoryDb(), salt: 'x'.repeat(40), rules: RULES, stage: 'production', limits: { post: 1e6, get: 1e6 } }); };
newService();
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url, 'https://example.org');
  if (u.pathname === '/_e') { told.push(Object.fromEntries(u.searchParams)); return new Response(null, { status: 204 }); }
  if (u.pathname === '/build.json') return new Response('{"version":"test"}', { headers: { 'content-type': 'application/json' } });
  if (!u.pathname.startsWith('/api/')) return new Response('{}', { status: 404 });
  if (service === 'down') throw new TypeError('no connection');
  const r = await app({ requestContext: { http: { method: init.method || 'GET' } }, rawPath: u.pathname, queryStringParameters: Object.fromEntries(u.searchParams), body: init.body, isBase64Encoded: false,
    headers: { ...init.headers, 'cloudfront-viewer-address': '203.0.113.200:1' } });
  if (u.pathname === '/api/score') { const b = JSON.parse(init.body); posts.push(b); if (r.statusCode !== 200) refused.push(`${b.mission} ${b.score}/${b.stars}★ ${b.sec} s: ${r.body}`); }
  return new Response(r.body, { status: r.statusCode, headers: r.headers });
};
const { loadMissionCatalog, AIRCRAFT_SHORT } = await import('../src/missions/catalog.js');
const { createLandingCard } = await import('../src/ui/landing.js');
const { planMission, createMissionRuntime } = await import('../src/missions/runtime.js');
page.window.dispatchEvent(new Ev('pagehide'));   // (the statistics no longer wait for the version)
const { missionMaxScore } = await import('../src/missions/score-max.js');
const { scoreLanding } = await import('../src/missions/landing-score.js');
const { runwayEnds } = await import('../src/flight/fixedwing-autopilot.js');
const { fmtInt, istanbulDay, dayLabel, rng, KT, DEG, FPM } = await import('../src/missions/util.js');
const { weeklyFor } = await import('../src/retention/weekly.js');
const { shared } = await import('../src/ui/shared.js');

const MAPS = {};
for (const map of ['sf', 'ist']) {
  const runways = json(`../data/${map}/runways.json`);
  MAPS[map] = { id: map, runways, region: json(`../data/${map}/region.json`), ends: runwayEnds(runways), catalog: await loadMissionCatalog(map, runways) };
}
const SPEC = {};
for (const id of new Set(Object.values(MAPS).flatMap((m) => m.catalog.MISSIONS.map((x) => x.aircraft)))) SPEC[id] = (await import(`../src/aircraft/${id}/spec.js`)).default;

let failed = 0, count = 0;
const check = (name, ok, detail = '') => { count++; if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && (!ok || detail.length < 60) ? `  ${detail}` : ''}`); };
const wait = (ms = 0) => new Promise((r) => { setTimeout(r, ms); });
/** Until the page says so (the service answers over several steps). */
const until = async (f, ms = 4000) => { for (let t = 0; t < ms; t += 5) { if (f()) return true; await wait(5); } return !!f(); };
const NONSENSE = /undefined|NaN|\bnull\b|Infinity|\[object|\bfunction\b/;

/** One mission on a page: the runtime with its real screens. */
async function open(map, id, { day = null, touch = false, search = '', liveCard = false } = {}) {
  for (const n of [...document.body.children]) n.remove();
  page.window._l = []; document._l = []; shared.modalOpen = 0;
  document.documentElement.className = '';
  globalThis.location.search = search;
  const M = MAPS[map], plan = await planMission({ id, daily: day }, M.runways, map);
  const on = {}, g = { plan, mission: plan.mission, M, touch, paused: false, menu: 0, left: null, audio: [], said: [], landed: null, resets: 0, bad: null };
  const f = g.f = { position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 }, spec: SPEC[plan.mission.aircraft], agl: 0, ias: 0, verticalSpeed: 0, heading: 0, pitch: 0, roll: 0, gear: 0, flaps: 0, onGround: false,
    crashed: false, crashReason: '', assist: { on: false }, autopilot: { on: false }, failures: { inject: () => true, clear() {}, active: new Set(), random: {} },
    on(t, h) { (on[t] ||= []).push(h); }, fire(t, i) { for (const h of on[t] || []) h(i); }, setWeather() {}, command() {},
    reset(s) { Object.assign(f.position, { x: s.x, y: s.altitude ?? 3, z: s.z }); f.velocity = { x: 0, y: 0, z: 0 }; if (liveCard) f.ditched = false; f.crashed = false; f.crashReason = ''; f.onGround = s.altitude == null; f.heading = s.heading / DEG; } };
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 1, 60000);
  const state = g.state = { flight: f, def: { spec: f.spec }, get paused() { return g.paused; }, world: { runways: M.runways, region: M.region, getGroundHeight: () => 0, getObstacleHeight: () => -Infinity, isWater: () => true, isOnRunway: () => true } };
  if (liveCard) {
    g.landing = createLandingCard({ getWorld: () => state.world });
    g.landing.attach(f, state.def);
  }
  const rt = g.rt = createMissionRuntime(plan, { state, scene: new THREE.Scene(), camera, hud: { showMessage: (t) => g.said.push(t) }, input: null, touch, map: { id: map, shareTitle: 'Uçuş simülatörü' }, via: 'menu', navRoute: null,
    audio: { setPaused: (v, who) => g.audio.push(`${who}:${v}`) }, landing: g.landing || { reset() {}, setMissionMode() {}, setProfile(p) { g.profile = p; }, onResult(h) { g.landed = h; } },
    resetFlight() { g.resets++; rt.resetFlight(); }, goToMenu() { g.menu++; }, leave(u) { g.left = u; }, snapshot: () => null });
  g.$ = (s) => document.body.querySelector(s);
  g.card = () => g.$('.gkq-back.on .gkq-card');
  g.text = (s) => g.$(s)?.textContent ?? null;
  g.press = (label) => { const b = g.card()?.querySelectorAll('button').find((x) => x.textContent.replace(/Enter$/, '') === label); if (b) b.click(); return !!b; };
  g.key = (code) => { const e = new Ev('keydown', { code, target: document.body }); document.body.dispatchEvent(e); return e; };
  g.frame = (dt = 0.05) => {   // as main.js: the camera follows the flight; a held flight is not stepped
    camera.position.set(f.position.x, f.position.y + 5, f.position.z + 20); camera.updateMatrixWorld(); camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    g.landing?.update(dt, f);
    rt.update(dt, { paused: g.paused });
    const t = document.body.textContent;
    if (!g.bad && NONSENSE.test(t)) g.bad = t.match(new RegExp(`.{0,60}(?:${NONSENSE.source}).{0,40}`))?.[0];
  };
  /** The flight goes to a point in `n` frames of dt seconds (its speeds come from that). */
  g.to = (x, y, z, n = 1, dt = 0.05, ias = null) => {
    const p = f.position, a = { ...p };
    for (let k = 1; k <= n && rt.phase === 'run'; k++) {
      const q = { ...p }, u = k / n;
      p.x = a.x + (x - a.x) * u; p.y = a.y + (y - a.y) * u; p.z = a.z + (z - a.z) * u;
      f.velocity = { x: (p.x - q.x) / dt, y: (p.y - q.y) / dt, z: (p.z - q.z) / dt };
      f.verticalSpeed = f.velocity.y; f.agl = p.y; f.onGround = false; f.ias = ias ?? Math.hypot(f.velocity.x, f.velocity.z);
      g.frame(dt);
    }
  };
  rt.resetFlight();
  g.frame();
  return g;
}

/** A touchdown for the landing card's callback: on the aim point of a runway end, `fpm` hard, `off` metres beside the line. */
function touchdown(g, end, { fpm = 120, off = 1, x = null, z = null } = {}) {
  const cat = g.f.spec.category, along = 450;
  const td = { x: x ?? end.x + end.dx * along - end.dz * off, y: end ? end.elevation : 0, z: z ?? end.z + end.dz * along + end.dx * off, vs: -fpm / FPM, roll: 0, pitch: 4, gs: cat === 'helicopter' ? 0.5 : 70, ias: 70, onRunway: x === null,
    heading: end ? end.course / DEG : 0, track: end ? end.course / DEG : 0 };
  g.landed(scoreLanding(td, { category: cat, ends: g.M.ends, profile: g.profile }), td);
}

/** The pilot: does what the active objective asks for (sloppy: 0 = in the middle of everything). */
function fly(g, sloppy = 0) {
  const { rt, f } = g, limit = 400;
  for (let guard = 0; guard < limit && rt.phase === 'run'; guard++) {
    const o = rt.objective, d = o.def, p = f.position;
    if (d.type === 'altitude' || d.type === 'goaround') g.to(p.x + 10, d.min + 5, p.z, 40 + Math.round(sloppy * 40), 0.1);
    else if (d.type === 'bridge') {
      const b = o.b, n = o.n, side = (p.x - b.x) * n.dx + (p.z - b.z) * n.dz > 0 ? 1 : -1, off = sloppy * 60, ax = o.axis;
      const x = b.x + ax.dx * off, z = b.z + ax.dz * off;
      g.to(x + n.dx * 300 * side, 35, z + n.dz * 300 * side); g.to(x - n.dx * 300 * side, 35, z - n.dz * 300 * side, 20, 0.15);
    } else if (d.type === 'gates') {
      const q = o.gates[o.index], y = q.y, off = sloppy * (q.hw || q.r) * 0.6, kt = (q.kt ?? d.kt ?? 120) * KT, x = q.x - q.nz * off, z = q.z + q.nx * off;
      g.to(x - q.nx * 60, y, z - q.nz * 60, 1, 0.05, kt); g.to(x + q.nx * 60, y, z + q.nz * 60, 8, 0.2, kt);
    } else if (d.type === 'hover') {
      g.to(d.x + sloppy * d.r * 0.6, d.y + (d.hmin + d.hmax) / 2, d.z); g.f.velocity = { x: 0, y: 0, z: 0 };
      for (let t = 0; t < d.t + 1 && rt.phase === 'run' && rt.objective === o; t += 0.25) g.to(p.x, p.y, p.z, 1, 0.25);
    } else if (d.type === 'orbit') {
      const r = o.rMid + sloppy * 0.3 * (d.rmax - d.rmin), a0 = o.a0 * DEG;
      for (let k = 0; k <= 80 && rt.phase === 'run' && rt.objective === o; k++) { const a = a0 + o.sgn * k * 5 * DEG; g.to(d.x + Math.sin(a) * r, o.yMid, d.z - Math.cos(a) * r, 1, 0.5); }
    } else if (d.type === 'pad') {
      g.to(d.x, d.y + 1, d.z, 30, 1); touchdown(g, null, { fpm: 60, x: d.x + 1 + sloppy * d.r * 0.5, z: d.z }); g.frame();
    } else if (d.type === 'land') {
      const e = o.targetEnd || g.M.ends.find((x) => (d.runways ? d.runways.includes(x.name) : d.airports ? d.airports.includes(x.name.split(' ')[0]) : true) && !(d.exclude || []).includes(x.name));
      g.to(e.x, e.elevation + 5, e.z, 40, 1); touchdown(g, e, { fpm: g.f.spec.category === 'helicopter' ? 80 : 120 + sloppy * 120, off: 1 + sloppy * 8 }); g.frame();
    } else if (d.type === 'ditch') { g.to(p.x + 100, 20, p.z, 60, 1); f.fire('ditch', { verticalSpeed: -(200 + sloppy * 300) / FPM, pitch: 9, roll: 1, ias: 125 * KT }); g.frame(); }
    else throw new Error(`the pilot does not know "${d.type}"`);
  }
}
/** The end of a run up to the result card. */
const toResult = (g) => { for (let k = 0; k < 60 && g.rt.phase !== 'result'; k++) g.frame(0.1); return g.rt.phase === 'result'; };
const rowsOf = (g) => g.card().querySelectorAll('.gkq-row').map((r) => { const b = r.querySelector('b').textContent; return Number(b.replace(/\./g, '').replace('−', '-').replace('+', '')) || 0; });

const start = async (map, id, o) => { const g = await open(map, id, o); g.rt.begin(); g.key('Enter'); g.frame(); return g; };

// ---- the ways to fail (first: a page tells 40 events of a kind) -------------------------------------------------------------------------------------------------------------------------
{
  const FAILS = [
    ['a crash', 'sf', 'gg-under', (g) => { g.f.crashed = true; g.f.crashReason = 'Yere çarptı'; g.frame(); }, /^Kaza: Yere çarptı$/, 'crash'],
    ['the time is over', 'sf', 'climb', (g) => { for (let t = 0; t <= g.mission.limit + 1; t += 0.5) g.frame(0.5); }, /^Süre doldu$/, 'time'],
    ['out of the area', 'ist', 'ist-fsm', (g) => g.to(9e5, 300, 0), /dışına çıktın/, 'bounds'],
    ['water outside a ditching', 'sf', 'sfo-28r', (g) => { g.f.fire('ditch', {}); g.frame(); }, /^Suya indin$/, 'water'],
    ['the wrong runway', 'sf', 'sfo-28r', (g) => { touchdown(g, g.M.ends.find((e) => e.name === 'KSFO 28L')); g.frame(); }, /Yanlış pist: SFO.28R/, 'wrongrw'],
    ['beside the runway', 'sf', 'sfo-28r', (g) => { touchdown(g, null, { x: -9000, z: -9000 }); g.frame(); }, /Pist dışına indin/, 'offrw'],
    ['a very hard landing', 'sf', 'sfo-28r', (g) => { touchdown(g, g.M.ends.find((e) => e.name === 'KSFO 28R'), { fpm: 1100 }); g.frame(); }, /çok sert \(1100 ft\/dk\)/, 'hard'],
    ['above the corridor', 'ist', 'ist-bogaz-alcak', (g) => { const q = g.rt.objective.gates[0]; g.to(q.x - q.nx * 60, q.y, q.z - q.nz * 60); g.to(q.x + q.nx * 60, q.y, q.z + q.nz * 60, 4, 0.1); g.to(q.x + q.nx * 90, 900, q.z + q.nz * 90, 80, 0.1); }, /^Alçak kalmadın/, 'corridor'],
    ['a sinking ditching', 'sf', 'ditch', (g) => { Object.assign(g.f, { verticalSpeed: -2, pitch: 9, roll: 25, ias: 125 * KT, crashReason: 'Suya çarptı' }); g.frame(); g.f.crashed = true; g.rt.claimCrash(g.f); g.frame(); }, /^Kanat suya saplandı/, 'ditch'],
  ];
  for (const [name, map, id, act, reason, why] of FAILS) {
    const g = await start(map, id), n = posts.length, no = [];
    const before = told.length;
    act(g);
    if (g.rt.phase !== 'ending') no.push(`phase ${g.rt.phase}`);
    if (!toResult(g)) no.push('no card');
    const c = g.card();
    if (c) {
      if (!/Görev başarısız/.test(c.textContent) || !reason.test(g.text('.gkq-reason') || '')) no.push(`said: ${g.text('.gkq-reason')}`);
      if (!c.querySelector('.gkq-score').textContent.startsWith('—') || c.querySelectorAll('.gkq-big svg').some((x) => x.classList.contains('on')) || c.querySelector('.gkq-rows')) no.push('points for a failed run');
      const e = told.slice(before).find((q) => q.t === 'mission' && q.st === 'fail');
      if (!e || e.why !== why) no.push(`statistics: ${JSON.stringify(e)}`);
      g.key('Enter');   // (the first button: again)
      if (g.rt.phase !== 'brief') no.push('Enter is not "Tekrar dene"');
    }
    await wait(); await wait();
    if (posts.length !== n) no.push('a failed run was sent');
    if (g.bad) no.push(g.bad);
    check(`${name}: the card says why, no points, Enter tries again`, !no.length, no.join(' · '));
  }
}

// ---- every mission, plain and as the day's: the briefing → the run → the result → again ------------------------------------------------------
const today = istanbulDay();
const notes = [];
let best = 0;
check('a number and its unit stay on one line, a word that only begins like one is left alone', unbroken('250 kt ile 386 km, 5 metre') === '250\u00a0kt ile 386\u00a0km, 5 metre');
for (const [map, M] of Object.entries(MAPS)) for (const [k, m0] of M.catalog.MISSIONS.entries()) for (const day of [null, today]) {
  if (!day) best = 0;
  const touch = !!(k % 2) !== !!day, g = await open(map, m0.id, { day, touch }), m = g.mission, r = g.rt, no = [];
  const say = (what, ok) => { if (!ok) no.push(what); };
  r.begin(); g.frame();
  let c = g.card();
  say('briefing: title, text, goal', c && c.querySelector('h2').textContent === m.title && c.textContent.includes(unbroken(m.brief)) && c.textContent.includes(unbroken(m.goal)));
  say('briefing: aircraft, minutes', c?.textContent.includes(AIRCRAFT_SHORT[m.aircraft]) && c.textContent.includes(`~${m.minutes} dk`));
  say('briefing: number or day', day ? c?.textContent.includes(dayLabel(day)) : c?.textContent.includes(`Görev ${k + 1}/${M.catalog.MISSIONS.length}`));
  say('briefing: keys', (c?.querySelectorAll('.gkq-keys div').length || 0) >= 3);
  if (m.manual || m.autopilot === false) say('briefing: no autopilot key where it is refused', !/Otopilot/.test(c?.querySelector('.gkq-keys')?.textContent || ''));
  say('briefing: held, silent', r.hold && g.audio.at(-1) === 'mission:true' && shared.modalOpen === 1);
  say('briefing: the best so far (none before the first run)', (g.text('.gkq-back .gkq-best') ?? '') === (day ? `En iyin: ${fmtInt(best)} puan · ` : ''));
  g.paused = true; g.key('Enter'); g.frame();
  say('Enter behind the pause screen starts nothing', r.phase === 'brief');
  g.paused = false;
  if (touch) say('"Başla" is there', g.press('Başla')); else g.key('Enter');
  g.frame();
  say('the run: card gone, flight free, sound on', r.phase === 'run' && !g.card() && !r.hold && g.audio.at(-1) === 'mission:false' && shared.modalOpen === 0);
  say('strip: title and goal', g.text('.gkq-title') === m.title && g.text('.gkq-obj') === r.objectives[0].label && (g.$('.gkq-steps').children.length === (r.objectives.length)));
  fly(g, k % 3 / 3);
  say('flown', r.phase === 'ending' && r.result.ok);
  say('the result card comes', toResult(g));
  say('the strip\'s last number is the last one, not the one before', (g.text('.gkq-prog') || '') === (r.objectives.at(-1).progress || ''));
  c = g.card();
  const s = r.result;
  if (c && s?.ok) {
    best = Math.max(best, s.score);
    say(`result: the numbers add up (${rowsOf(g).join(' + ')} = ${s.score})`, rowsOf(g).reduce((a, b) => a + b, 0) === s.score);
    say('result: score and stars shown', c.querySelector('.gkq-score').textContent.startsWith(fmtInt(s.score)) && c.querySelectorAll('.gkq-big svg').filter((x) => x.classList.contains('on')).length === s.stars && s.stars >= 1 && s.stars <= 3);
    say(`result: not above the most this mission can give (${s.score} > ${missionMaxScore(m)})`, s.score <= missionMaxScore(m));
    say('result: held', r.hold && document.documentElement.classList.contains('gk-result-open'));
    say('the service took it', await until(() => /^Sıran: 1$|Skorun gönderilemedi/.test(g.text('.gkq-lb small') || '')) && /^Sıran: 1/.test(g.text('.gkq-lb small')));
    say('the list has it', g.card().querySelectorAll('.gkq-lb li.me').length === 1 && g.text('.gkq-lb li.me b') === fmtInt(s.score));
    const next = m0.next || null;
    if (g.press('Sonraki görev')) { const q = new URLSearchParams(g.left.split('?')[1]); say('next mission', q.get('mission') !== m.id && M.catalog.missionById(q.get('mission')) && (!next || q.get('mission') === next) && !q.get('daily')); } else say('"Sonraki görev"', false);
    say('"Menü"', g.press('Menü') && g.menu === 1);
    say('"Tekrar dene"', g.press('Tekrar dene') && r.phase === 'brief' && g.card().classList.contains('again') && g.text('.gkq-back .gkq-best')?.includes(fmtInt(best)));
    g.key('Enter'); g.frame();
    say('a second run starts from nothing', r.phase === 'run' && r.debug().t < 0.2 && r.objectives.every((o) => o.status === 'active' && !o.points) && !r.result);
  }
  say(`nothing unreadable on the page (${g.bad})`, !g.bad);
  notes.push(`${m.id}${day ? ' (day)' : ''}: ${s?.score ?? '—'}/${s?.stars ?? 0}★`);
  check(`${m.id}${day ? ', the day\'s mission' : ''}: briefing → flight → result → again${touch ? ' (touch)' : ''}`, !no.length, no.join(' · '));
  if (!day) newService();   // (each mission alone on its board)
}
check('the leaderboard service refused no result of a mission', !refused.length, refused.slice(0, 4).join(' | '));
check('what was sent: board, stars, seconds, the day only for the day\'s mission', posts.length >= 72 && posts.every((p) => p.score > 0 && p.stars >= 1 && p.sec > 0 && (!p.day || p.day === today)), `${posts.length} results`);
{
  const e = told.filter((q) => q.t === 'mission').slice(-4), id = MAPS.sf.catalog.MISSIONS[0].id;
  check('statistics: the attempt and what was pressed on its card', e.map((q) => q.st).join() === 'brief,start,done,next' && e.every((q) => q.id === id) && e[2].stars === '3' && Number(e[2].sec) > 0, JSON.stringify(e));
}

{
  const g = await start('sf', 'ditch');   // the water contact the ditching mission rates itself
  Object.assign(g.f, { verticalSpeed: -1.2, pitch: 9, roll: 0, ias: 125 * KT, gear: 0, crashReason: 'Suya çarptı' }); g.frame();
  check('a water contact in the ditching mission is rated, not a crash', g.rt.claimCrash(g.f) === true && (g.frame(), g.rt.phase === 'ending' && g.rt.result.ok), `${g.rt.phase} ${g.rt.objectives[0].failReason}`);
  const h = await start('sf', 'gg-under');
  check('elsewhere a crash into the water is one', h.rt.claimCrash({ crashReason: 'Suya çarptı' }) === false);
}

// ---- commemorative flights: no crash card, a dark screen, their sentence; a scored one that ends with the dead ------------------------------------------
{
  const root = document.documentElement.classList, said = { line: 'Saygıyla anıyoruz.', date: '18 Mart' };
  const g = await open('sf', 'climb', { search: '' }); g.rt.mission.tribute = said; g.rt.begin(); g.frame();
  const kick = g.text('.gkq-kick'), tag = root.contains('gkq-tribute'); g.key('Enter'); g.frame();
  const took = g.rt.claimCrash({ crashReason: 'Yere çarptı' }), again = g.rt.claimCrash({ crashReason: 'Yere çarptı' }), dark = document.body.querySelector('.gkq-fade')?.classList.contains('on');
  for (let k = 0; k < 60 && g.rt.phase !== 'brief'; k++) g.frame(0.1);
  check('a commemorative flight: its briefing has no number and no level; in the ground: the screen goes dark, no card, back to the start', /^Anma uçuşu/.test(kick) && !/Görev|Kolay|Orta|Zor/.test(kick) && tag && took && again && dark && g.rt.phase === 'brief', JSON.stringify([kick, tag, took, again, dark, g.rt.phase]));
  g.key('Enter'); g.frame(); fly(g); const late = g.rt.phase === 'ending' && g.rt.claimCrash({ crashReason: 'Yere çarptı' }); toResult(g);
  g.key('Enter'); check('… its end: the sentence, no points; a key still pressed from the flight does not turn the page', late && g.text('.gkq-line') === said.line && !g.card().querySelector('.gkq-score') && !g.left && g.press('Sonraki görev') && !!g.left, JSON.stringify([late, g.text('.gkq-line'), g.left]));
  // (near a monument a warning's sound goes down, its word stays: small and white; only behind the closing card there is none)
  const css = readFileSync(new URL('../src/ui/missions-hud.js', import.meta.url), 'utf8').split('\n').filter((l) => /^html\.gkq-(silent|end)/.test(l)), hides = css.filter((l) => /gkh-w/.test(l) && /display: none/.test(l)), word = css.find((l) => /gkh-w, /.test(l)) || '';
  const k = await open('sf', 'climb', { search: '' }); k.rt.mission.tribute = said; k.rt.begin(); k.frame(); k.key('Enter'); k.frame(); fly(k); toResult(k);
  const end = root.contains('gkq-end'); k.press('Yeniden uç'); k.frame(); k.key('Enter'); k.frame(); const back = root.contains('gkq-end') || root.contains('gkq-silent');
  check('… near the monument a warning is still written, small and white, without blinking; only behind the closing card there is no word', end && !back && hides.length === 1 && /gkq-end :is\(\.gkh-warn/.test(hides[0]) && !/gkq-silent :is\(\.gkh-warn/.test(hides[0]) && /color: #fff/.test(word) && /animation: none/.test(word), JSON.stringify([end, back, hides, word]));
  const held = readFileSync(new URL('../src/ui/missions-hud.js', import.meta.url), 'utf8');
  check('… and on the whole flight only a warning that lasts half a second is written, and none blinks', /html\.gkq-tribute \.gkh-w\.on \{ animation: gkq-held \.5s step-end; \}/.test(held) && /@keyframes gkq-held \{ from \{ visibility: hidden; \} to \{ visibility: visible; \} \}/.test(held));
  // (on its own day it is still a commemorative flight first; out of its area one calm line says why the screen goes dark)
  const n = await open('sf', 'climb', { search: '' }); n.rt.mission.tribute = said; n.rt.mission.day = '2026-03-18'; n.rt.begin(); n.frame(); const own1 = n.text('.gkq-kick b'), small = n.text('.gkq-kick'); n.key('Enter'); n.frame();
  n.f.position.x = 1e6; n.frame(); n.frame();
  check('… on its own day: "Anma uçuşu", then the day\'s mission in small; out of its area one line says so, nothing else', own1 === 'Anma uçuşu' && /Günün görevi/.test(small) && n.text('.gkq-fade') === 'Görev alanından çıktın.' && !n.card(), JSON.stringify([own1, small, n.text('.gkq-fade')]));
  // (the hints for the display smoke and the flares, src/app/main.js updateSmoke and updateFlares, read the running mission)
  const hint = async (tribute) => { const w = await open('sf', 'climb', { search: '' }), at = []; w.rt.mission.tribute = tribute; w.rt.begin(); at.push(keyHintDue(w.rt, 60, false)); w.frame(); w.key('Enter'); w.frame(); at.push(w.said.at(-1) === w.rt.objective.label || w.said.at(-1), keyHintDue(w.rt, 2, true), keyHintDue(w.rt, 8, false)); return at.join(); };
  const hints = [await hint(undefined), await hint(said)];
  check('which key the smoke and the flares have: said in a mission after its own first words, on a commemorative flight not at all', hints[0] === 'false,true,false,true' && hints[1] === 'false,true,false,false', JSON.stringify(hints));
  const h = await open('sf', 'climb', { search: '' }); h.rt.mission.memory = { line: 'İniş', date: '12 Şubat 1914', after: { line: 'Yas', date: '27 Şubat 1914' } }; h.rt.begin(); h.frame(); h.key('Enter'); h.frame(); fly(h); toResult(h);
  const card = [h.text('.gkq-line'), !!h.card().querySelector('.gkq-score'), root.contains('gkq-tribute')]; h.press('Sonraki görev'); const own = [h.text('.gkq-line'), !!h.card().querySelector('.gkq-score'), !!h.left]; h.press('Sonraki görev');
  check('a scored flight that ends with the dead: their sentence comes on its own card, without points, before one leaves', card.join() === 'İniş,true,false' && own.join() === 'Yas,false,false' && !!h.left, JSON.stringify([card, own, h.left]));
  const v = await open('sf', 'climb', { search: '' }); v.rt.mission.memory = h.rt.mission.memory; v.rt.begin(); v.frame(); v.key('Enter'); v.frame(); fly(v); toResult(v);
  const order = v.card().textContent, flame = v.$('.gkr-line.st'), was = v.resets; v.press('Tekrar dene'); const last = [v.text('.gkq-line'), v.resets - was]; v.press('Yeniden uç');
  check('… also before flying again; the day\'s sentence stands before the points, no streak under it', last.join() === 'Yas,0' && v.resets - was === 1 && order.indexOf('İniş') < order.indexOf('Süre') && !flame, JSON.stringify([last, v.resets - was, !!flame]));
}

// ---- a friend's challenge ---------------------------------------------------------------------------------------------------------------------
{
  const q = (n, day) => `?mission=climb&challenge=${n}${day ? `&daily=${day}` : ''}`;
  const run = async (search, o = {}) => { const g = await open('sf', 'climb', { search, ...o }); g.rt.begin(); g.frame(); const brief = g.text('.gkr-chl'); g.key('Enter'); g.frame(); fly(g); toResult(g); return { g, brief, res: g.$('.gkr-res'), score: g.rt.result.score }; };
  const own = (await run('')).score;
  const a = await run(q(own - 1)), b = await run(q(own)), c = await run(q(own + 1));
  check('a friend\'s score: named on the briefing, beaten / equal / short on the result', a.brief === `Arkadaşın ${fmtInt(own - 1)} puan yaptı — geçebilir misin?` && a.res.classList.contains('beat') && /Arkadaşını geçtin/.test(a.res.textContent)
    && /Berabere/.test(b.res.textContent) && !b.res.classList.contains('beat') && /Az kaldı/.test(c.res.textContent) && /1 puan kaldı/.test(c.res.textContent), `${a.brief} | ${b.res?.textContent} | ${c.res?.textContent}`);
  check('a score nobody can fly is not shown', (await run(q(999999))).brief === null && (await run('?mission=gg-under&challenge=900')).brief === null && (await run('?mission=climb&challenge=<b>1</b>')).brief === null);
  // "Skorunu gönder" and "Paylaş"
  const again = await run(q(own - 1));
  written.length = 0;
  again.res.querySelector('button').click();
  await until(() => document.body.querySelector('.gks-pop'));
  const pop = document.body.querySelector('.gks-pop'), xLink = new URL(pop.querySelector('a').href), link = new URL(xLink.searchParams.get('url'));
  check('the score is sent back as a link that challenges the friend', link.searchParams.get('mission') === 'climb' && Number(link.searchParams.get('challenge')) === own && link.host === 'example.org' && /arkadaşımın/.test(xLink.searchParams.get('text')), link.href);
  pop.querySelectorAll('button')[0].click();
  await until(() => /Kopyalan/.test(pop.textContent));
  check('copied: the same link, and the button says so', copied.at(-1) === link.href && /Kopyalandı/.test(pop.textContent), copied.at(-1));
  await wait(5);
  document.body.dispatchEvent(new Ev('pointerdown'));
  check('a touch beside it closes the sheet', !document.body.querySelector('.gks-pop'));
}
{
  const g = await open('ist', 'ist-saw-inis', { day: today }); g.rt.begin(); g.key('Enter'); g.frame(); fly(g); written.length = 0; toResult(g);
  await until(() => written.length > 6);
  g.press('Paylaş'); await until(() => document.body.querySelector('.gks-pop'));
  const u = new URL(new URL(document.body.querySelector('.gks-pop a').href).searchParams.get('url'));
  check('"Paylaş" of the day\'s mission: its day is in the link; the picture has the title, the score and the link', u.searchParams.get('daily') === today && u.searchParams.get('mission') === 'ist-saw-inis'
    && [g.mission.title, fmtInt(g.rt.result.score), u.href.replace('https://', '')].every((x) => written.includes(x)) && !written.some((x) => NONSENSE.test(x)), JSON.stringify(written));
}

// ---- the week's mission, assisted flight, a nickname, a service that does not answer ------------------------------------------------------------
{
  let week = null;
  for (const [map, M] of Object.entries(MAPS)) for (const m of M.catalog.MISSIONS) if (weeklyFor({ mission: m.id, daily: null })) week = { map, id: m.id };
  if (week) {
    newService(); posts.length = 0;
    const g = await open(week.map, week.id); g.rt.begin(); g.frame();
    const tag = g.text('.gkr-wk'); g.key('Enter'); g.frame(); fly(g, 0.5); toResult(g);   // (a result of its own: the same one is not sent twice)
    await until(() => /1\. sıradasın/.test(g.text('.gkr-line.wk') || ''));
    check('the week\'s mission: said on the briefing, sent to the week\'s board too, the place on the card', /Haftanın görevi/.test(tag) && /bu hafta 1\. sıradasın/.test(g.text('.gkr-line.wk')) && posts.some((p) => p.mission.startsWith('w-')) && !refused.length, `${week.id}: ${g.text('.gkr-line.wk')} ${refused.join()}`);
  } else console.log('  (this week\'s challenge is not a mission: the week\'s line is not tried)');

  newService(); posts.length = 0;
  const own = () => posts.filter((p) => /^(as-)?bay-tour$/.test(p.mission));   // (in some weeks this mission is the week's, too: that board gets its own; a slow machine may still send the card before)
  const g = await open('sf', 'bay-tour'); g.rt.begin(); g.key('Enter'); g.f.assist.on = true; g.frame(); g.f.assist.on = false; fly(g); toResult(g);
  await until(() => /^Sıran/.test(g.text('.gkq-lb small') || ''));
  check('assisted flight for a moment: the result goes to the assisted list and says so', own().length === 1 && own()[0].mission === 'as-bay-tour' && g.text('.gkq-lb small') === 'Sıran (Destekli): 1' && g.$('.gkq-seg').children[1].getAttribute('aria-pressed') === 'true', `${posts.map((p) => p.mission)} ${g.text('.gkq-lb small')}`);
  const form = g.$('.gkq-lb form'), input = form.querySelector('input');
  input.value = 'siktir git'; form.dispatchEvent(new Ev('submit'));
  await wait(20);
  check('a rude nickname is refused on the spot', own().length === 1 && /kullanılamıyor/.test(form.parentNode.textContent) && !form.querySelector('button').disabled);
  const typed = new Ev('keydown', { code: 'Enter' });
  input.dispatchEvent(typed);
  check('Enter in the name field does not press the card\'s button', g.rt.phase === 'result' && !typed.defaultPrevented);
  input.value = 'Çağrı Pilot'; form.dispatchEvent(new Ev('submit'));
  await until(() => /Kaydedildi/.test(g.text('.gkq-lb')));
  check('a nickname names the entry just sent', /Kaydedildi: Çağrı Pilot/.test(g.text('.gkq-lb')) && g.text('.gkq-lb li.me span') === 'Çağrı Pilot' && !g.$('.gkq-lb form') && g.card().querySelectorAll('.gkq-lb li').length === 1, g.text('.gkq-lb'));

  service = 'down';
  const h = await open('sf', 'gg-under'); h.rt.begin(); h.key('Enter'); h.frame(); fly(h, 0.8); toResult(h);
  await wait(100);
  check('no connection: the card is whole, without the list', h.card() && !h.$('.gkq-lb').classList.contains('on') && h.press('Tekrar dene') && h.rt.phase === 'brief');
  service = 'up';
  h.key('Enter'); h.frame(); fly(h, 0.8); toResult(h);
  check('the connection is back: the next run is sent', await until(() => /^Sıran/.test(h.text('.gkq-lb small') || '')), h.text('.gkq-lb'));
  await wait(450);
  h.press('Tekrar dene'); await wait(450);
  check('the sign "a result is open" goes with the card', !document.documentElement.classList.contains('gk-result-open'));
}

// ---- random players: whatever is pressed, flown or broken, the screen and the run agree ---------------------------------------------------------
{
  const R = rng(20261223), pick = (a) => a[Math.floor(R() * a.length)], no = [];
  const all = Object.entries(MAPS).flatMap(([map, M]) => M.catalog.MISSIONS.map((m) => ({ map, id: m.id })));
  const seen = { run: 0, ok: 0, fail: 0, brief: 0 };
  for (let game = 0; game < 120 && no.length < 5; game++) {
    const w = pick(all), g = await open(w.map, w.id, { day: R() < 0.3 ? today : null, touch: R() < 0.5 }), log = [];
    g.rt.begin(); g.frame();
    for (let step = 0; step < 40; step++) {
      const a = pick(['enter', 'enter', 'frames', 'frames', 'frames', 'objective', 'objective', 'objective', 'pause', 'crash', 'restart', 'retry', 'far', 'late', 'land', 'assist', 'leave']);
      log.push(a);
      const was = g.rt.phase;
      if (a === 'enter') g.key(R() < 0.5 ? 'Enter' : 'NumpadEnter');
      else if (a === 'frames') for (let k = 0; k < 12; k++) g.frame(R() * 0.2);
      else if (a === 'objective' && was === 'run' && !g.paused) { const o = g.rt.objective; o.points = Math.floor(R() * 900); o.parts = [['Deneme', '', o.points]]; o.status = 'done'; g.frame(); }
      else if (a === 'pause') g.paused = !g.paused;
      else if (a === 'crash') { g.f.crashed = true; g.f.crashReason = pick(['', 'Suya çarptı', 'Dağa çarptı']); if (!g.rt.claimCrash(g.f)) g.frame(); }
      else if (a === 'restart') g.rt.resetFlight();
      else if (a === 'retry') g.press('Tekrar dene');
      else if (a === 'far' && was === 'run' && R() < 0.2) g.to(9e5, 100, 0);
      else if (a === 'late' && was === 'run' && R() < 0.3) for (let k = 0; k < 30; k++) g.frame(g.mission.limit / 28);
      else if (a === 'land') touchdown(g, pick(g.M.ends), { fpm: R() * 900, off: R() * 40 });
      else if (a === 'assist') g.f.assist.on = !g.f.assist.on;
      else if (a === 'leave') { const p = was; page.window.dispatchEvent(new Ev('pagehide', { persisted: true })); if (g.rt.phase !== p) no.push(`${w.id}: ${p} → ${g.rt.phase} after the browser kept the page`); }
      g.frame(0.01);
      const ph = g.rt.phase, c = g.card(), s = g.rt.result, bad = [];
      seen[ph === 'ending' || ph === 'result' ? (s.ok ? 'ok' : 'fail') : ph]++;
      if (!!c !== (ph === 'brief' || ph === 'result')) bad.push(`card in ${ph}: ${!!c}`);
      if (g.rt.hold !== (ph === 'brief' || ph === 'result')) bad.push(`held in ${ph}: ${g.rt.hold}`);
      if (g.audio.at(-1) !== `mission:${g.rt.hold}`) bad.push(`sound ${g.audio.at(-1)}, held ${g.rt.hold}`);
      if ((shared.modalOpen || 0) !== (c ? 1 : 0)) bad.push(`cards counted: ${shared.modalOpen}`);
      if (ph === 'result' && c.classList.contains('result') !== true) bad.push('another card on the result');
      if (ph === 'brief' && c.classList.contains('result')) bad.push('the result card at the briefing');
      if (ph === 'result' && s.ok && rowsOf(g).reduce((x, y) => x + y, 0) !== s.score) bad.push(`rows ${rowsOf(g)} ≠ ${s.score}`);
      if (s && (s.ok ? s.stars < 1 || s.stars > 3 || !Number.isFinite(s.score) : s.stars || s.score)) bad.push(`result ${JSON.stringify(s)}`);
      if (ph === 'run' && s) bad.push('a result during the run');
      if (g.paused && a === 'enter' && ph !== was) bad.push('Enter behind the pause screen');
      if (g.bad) bad.push(g.bad);
      if (bad.length) { no.push(`${w.id}: ${bad.join(' · ')} after ${log.slice(-6).join(', ')}`); break; }
    }
  }
  check('120 random games of 40 steps: card, hold, sound and result always agree', !no.length && seen.run > 300 && seen.ok > 100 && seen.fail > 300 && seen.brief > 300, no.length ? no.join(' | ') : JSON.stringify(seen));
}

// A surviving aircraft is distinct from a water crash. The mission alone owns the card and its hold.
for (const [id, touch] of [['ditch', true], ['sfo-28r', false]]) {
  const g = await start('sf', id, { liveCard: true, touch }), { f, rt } = g;
  const ok = [];
  for (let n = 0; n < 2; n++) {
    g.to(3000, 10, -4000, 20, 4);
    f.ditched = f.onGround = true;
    const info = { verticalSpeed: -1, pitch: 9, roll: 1, ias: 125 * KT };
    f.fire('ditch', info); f.fire('touchdown', { ...info, water: true, ditched: true }); g.frame();
    ok.push(toResult(g) && rt.hold && rt.result.ok === (id === 'ditch') && !g.landing.debug().visible && shared.modalOpen === 1
      && g.card().textContent.includes('Kontrollü suya iniş') && !g.card().textContent.includes('Kaza'));
    ok.push(g.press('Ana menü') && g.menu === n + 1);
    if (touch) ok.push(g.press('Yeniden başla'));
    else { g.key('Tab'); ok.push(document.activeElement.getAttribute('aria-label') === 'Yeniden başla'); g.key('Enter'); }
    ok.push(rt.phase === 'brief' && g.resets === n + 1 && !f.ditched);
    g.key('Enter'); g.frame();
    ok.push(rt.phase === 'run' && !rt.hold && !rt.result && shared.modalOpen === 0);
  }
  check(`${id}: two water landings, one mission result each, retry releases the hold`, ok.every(Boolean));
}

// A rollout in a mission is still live. No early victory or hold, even if the compact card has faded.
for (const end of ['stop', 'crash', 'takeoff', 'touch-and-go', 'reset']) {
  const g = await start('sf', 'sfo-28r', { liveCard: true }), { f, rt, landing } = g;
  const e = g.M.ends.find((x) => x.name === 'KSFO 28R');
  Object.assign(f.position, { x: e.x + e.dx * 360, z: e.z + e.dz * 360, y: e.elevation });
  f.onGround = true; f.heading = e.course / DEG;
  Object.assign(f.velocity, { x: e.dx * 60, z: e.dz * 60 });
  f.fire('touchdown', { verticalSpeed: -1, pitch: 3, roll: 0, onRunway: true });
  if (end === 'touch-and-go') {
    g.frame(0.6); f.onGround = false; f.fire('takeoff');
    check('mission: early touch-and-go is rated without freezing the climb',
      !toResult(g) && rt.phase === 'run' && !rt.hold && landing.last?.onRunway && !landing.rolling);
    continue;
  }
  for (let i = 0; i < 150; i++) g.frame(0.1);
  const rolling = landing.rolling && rt.phase === 'run' && !rt.hold && !g.card();
  if (end === 'crash') { f.crashed = true; f.fire('crash'); }
  if (end === 'takeoff') { f.onGround = false; f.fire('takeoff'); }
  if (end === 'reset') rt.resetFlight();
  f.velocity.x = f.velocity.z = 0;
  const shown = toResult(g);
  const ok = end === 'stop' ? shown && rt.result.ok && g.card().textContent.includes('Uçuş tamamlandı')
    : end === 'crash' ? shown && !rt.result.ok && !rt.result.runway : !shown && !rt.result && rt.phase === (end === 'reset' ? 'brief' : 'run');
  check(`mission rollout → ${end}: no early hold or duplicate ending`, rolling && ok && !landing.ending && !landing.rolling);
}

console.log(`\n${count - failed}/${count} passed`);
if (process.argv.includes('--notes')) console.log(notes.join('\n'));
process.exit(failed ? 1 : 0);
