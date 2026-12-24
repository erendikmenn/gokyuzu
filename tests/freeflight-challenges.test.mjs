// The free-flight challenges as the player has them: every challenge of both maps with every aircraft that can do it, the panel "Görevler" with its
// rows, buttons, results and boards, the markers, the streak's toasts, "Son yaklaşmaya git", what is stored and what is sent. The runtime
// (src/missions/ff-runtime.js), its tracker and panel, the retention lines, the leaderboard client and the service's own handler with its real rules
// are the shipped code; only the page (small-dom.mjs), the flight (a point that a pilot moves) and the timers are stand-ins.
// Run: node tests/freeflight-challenges.test.mjs
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { setupPage, Ev } from './small-dom.mjs';
import { readMarkup } from './small-html.mjs';
import { createApp } from '../infra/leaderboard/lambda/app.mjs';
import { createMemoryDb } from '../infra/leaderboard/lambda/memdb.mjs';

const json = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const page = setupPage();
readMarkup();
Object.assign(globalThis, { innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1, screen: { width: 1280, height: 720 } });

// the timers move when the test lets them
let now = 0, timers = [], order = 0;
globalThis.setTimeout = (f, ms = 0, ...a) => { timers.push({ id: ++order, at: now + Math.max(0, +ms || 0), run: () => f(...a) }); return order; };
globalThis.clearTimeout = (id) => { timers = timers.filter((t) => t.id !== id); };
const settle = async (n = 12) => { for (let k = 0; k < n; k++) await new Promise(setImmediate); };
const pass = (ms) => {
  const end = now + ms;
  for (;;) { let t = null; for (const o of timers) if (o.at <= end && (!t || o.at < t.at)) t = o; if (!t) break; timers.splice(timers.indexOf(t), 1); now = t.at; t.run(); }
  now = end;
};

crypto.subtle.digest = async (kind, bytes) => new Uint8Array(createHash('sha256').update(bytes).digest()).buffer;   // (no other thread to wait for)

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
  if (u.pathname === '/api/score') { const b = JSON.parse(init.body); posts.push(b); if (r.statusCode !== 200) refused.push(`${b.mission} ${b.ac} ${b.score}/${b.stars}★ ${b.sec} s: ${r.body}`); }
  return new Response(r.body, { status: r.statusCode, headers: r.headers });
};

const { createFreeFlightChallenges, loadChallengeSet } = await import('../src/missions/ff-runtime.js');
page.window.dispatchEvent(new Ev('pagehide'));   // (the statistics no longer wait for the version)
const { boardScoreRange } = await import('../src/missions/challenges.js');
const { scoreLanding } = await import('../src/missions/landing-score.js');
const { runwayEnds } = await import('../src/flight/fixedwing-autopilot.js');
const { fmtInt, istanbulDay, rng, KT, DEG, FPM, FT } = await import('../src/missions/util.js');
const { shared } = await import('../src/ui/shared.js');
const { pickMap } = await import('../src/maps/index.js');
const { AIRCRAFT } = await import('../src/aircraft/registry.js');

const MAPS = {};
for (const map of ['sf', 'ist']) {
  const runways = json(`../data/${map}/runways.json`);
  MAPS[map] = { id: map, runways, ends: runwayEnds(runways), set: await loadChallengeSet(map, runways) };
}
const SPEC = {};
for (const a of AIRCRAFT) SPEC[a.id] = (await import(`../src/aircraft/${a.id}/spec.js`)).default;

let failed = 0, count = 0;
const check = (name, ok, detail = '') => { count++; if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && (!ok || detail.length < 60) ? `  ${detail}` : ''}`); };
const NONSENSE = /undefined|NaN|\bnull\b|Infinity|\[object|\bfunction\b/;
const stored = (map) => JSON.parse(localStorage.getItem(map === 'sf' ? 'gokyuzu.ffc' : `gokyuzu.ffc.${map}`) || '{"e":{}}').e;

/** A free flight with its challenges. fresh: a player who has not been here. */
async function open(map, ac, { touch = false, fresh = true, intent = null, ground = () => 0, water = () => true, state: more = {} } = {}) {
  for (const n of [...document.body.children]) n.remove();
  page.window._l = []; document._l = []; timers = []; shared.modalOpen = 0; shared.hudVisible = true; shared.mapOpen = false; shared.retentionIntent = intent;
  document.documentElement.className = '';
  if (fresh) while (localStorage.length) localStorage.removeItem(localStorage.key(0));
  const M = MAPS[map], on = {};
  const g = { M, map, ac, touch, said: [], left: null, landed: null, profile: null, resets: [], bad: null, injected: [], paused: false };
  const f = g.f = { position: { x: 0, y: 3, z: 0 }, velocity: { x: 0, y: 0, z: 0 }, spec: SPEC[ac], agl: 0, ias: 0, verticalSpeed: 0, heading: 0, pitch: 0, roll: 0, gear: 1, flaps: 0, throttle: 0.4, onGround: true,
    crashed: false, ditched: false, crashReason: '', autopilot: { on: false },
    failures: { active: new Set(), random: { suspended: false }, inject(kind) { g.injected.push(kind); this.active.add(kind); return true; }, clear(kind) { this.active.delete(kind); } },
    on(t, h) { (on[t] ||= []).push(h); }, fire(t, i) { for (const h of on[t] || []) h(i); },
    reset(s) { g.resets.push(s); f.crashed = f.ditched = false; Object.assign(f.position, { x: s.x, y: s.altitude ?? 3, z: s.z }); f.velocity = { x: 0, y: 0, z: 0 }; f.agl = f.position.y; f.onGround = s.altitude == null; } };
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 1, 60000), scene = new THREE.Scene();
  const spanAt = null;
  g.state = { flight: f, def: { id: ac, spec: f.spec }, world: { runways: M.runways, getGroundHeight: ground, getObstacleHeight: () => -Infinity, isWater: water, isOnRunway: () => true, getObstacleSpan: spanAt }, input: { setThrottle: (v) => { g.lever = v; } }, ...more };
  const c = g.c = createFreeFlightChallenges({ state: g.state, scene, camera, hud: { showMessage: (t) => g.said.push(t) }, touch, aircraft: ac, set: M.set, leave: (u) => { g.left = u; }, compile: async () => {}, canToggle: () => !g.paused,
    landing: { reset() {}, setProfile(p) { g.profile = p; }, onResult(h) { g.landed = h; }, debug: () => ({ pending: null }) } });
  g.$ = (s) => document.body.querySelector(s);
  g.text = (s) => g.$(s)?.textContent ?? null;
  g.row = (id) => { const t = M.set.challenges.concat(c.entries.map((e) => e.def)).find((d) => d.id === id).title; return document.body.querySelectorAll('.gkf-item').find((n) => n.querySelector('.gkf-ti').textContent === t); };
  g.press = (id, label) => { const b = g.row(id)?.querySelectorAll('button').find((x) => x.textContent === label); if (!b || b.disabled) return false; b.click(); return true; };
  g.key = (code) => document.body.dispatchEvent(new Ev('keydown', { code, target: document.body }));
  g.frame = (dt = 0.05) => {
    camera.position.set(f.position.x, f.position.y + 5, f.position.z + 20); camera.updateMatrixWorld(); camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    c.update(dt, { paused: g.paused });
    const t = document.body.textContent + g.said.join(' ');
    if (!g.bad && NONSENSE.test(t)) g.bad = t.match(new RegExp(`.{0,60}(?:${NONSENSE.source}).{0,40}`))?.[0];
  };
  /** The flight goes to a point in `n` frames of dt seconds (its speeds come from that); far: it is put there. */
  g.to = (x, y, z, n = 1, dt = 0.05, ias = null) => {
    const p = f.position, a = { ...p };
    for (let k = 1; k <= n && !f.crashed; k++) {
      const q = { ...p }, u = k / n;
      p.x = a.x + (x - a.x) * u; p.y = a.y + (y - a.y) * u; p.z = a.z + (z - a.z) * u;
      f.velocity = { x: (p.x - q.x) / dt, y: (p.y - q.y) / dt, z: (p.z - q.z) / dt };
      f.verticalSpeed = f.velocity.y; f.agl = p.y; f.onGround = false; f.ias = ias ?? Math.hypot(f.velocity.x, f.velocity.z);
      g.frame(dt);
    }
  };
  g.stand = () => { f.velocity = { x: 0, y: 0, z: 0 }; f.agl = 0; f.position.y = 3; f.onGround = true; f.ias = f.verticalSpeed = 0; g.frame(0.3); g.frame(0.3); };
  g.crash = (why = 'Yere çarptı') => { f.crashed = true; f.crashReason = why; const r = c.onCrash(f); g.frame(); return r; };
  g.reset = () => { f.crashed = f.ditched = false; f.failures.active.clear(); g.stand(); c.onReset(); g.frame(); };
  g.frame();
  await settle(2);
  return g;
}

/** A landing on the aim point of a runway end, `fpm` hard, `off` metres beside the line; end null: beside the runways. */
function touchdown(g, end, { fpm = 120, off = 1, x = null, z = null, at = undefined, assisted = false } = {}) {
  const cat = g.f.spec.category, along = 450;
  const td = { x: x ?? end.x + end.dx * along - end.dz * off, y: end ? end.elevation : 0, z: z ?? end.z + end.dz * along + end.dx * off, vs: -fpm / FPM, roll: 0, pitch: 4, gs: cat === 'helicopter' ? 0.5 : 70, ias: 70, onRunway: x === null,
    heading: end ? end.course / DEG : 0, track: end ? end.course / DEG : 0 };
  g.f.fire('touchdown', { verticalSpeed: td.vs, onRunway: td.onRunway });
  const card = scoreLanding(td, { category: cat, ends: g.M.ends, profile: g.profile });
  if (at) card.at = at;
  if (assisted) card.assisted = true;
  g.landed(card, td);
  return card;
}
/** A long runway, never the one of "Günün inişi" (that changes with the date: a landing there does two challenges at once). */
const mainEnd = (g) => { const day = g.c.entries.find((e) => e.def.kind === 'daily-land')?.targetEnd?.name, long = g.M.ends.filter((e) => e.landing !== false && e.length > 2500 && e.name !== day); return long.find((e) => /^(KSFO 28|LTFM 35)/.test(e.name)) || long[0]; };

/** The pilot: does one challenge. sloppy: 0 = in the middle of everything. upTo: the gates passed before he leaves off. */
async function fly(g, id, sloppy = 0, upTo = Infinity) {
  const { f, c } = g, e = c.tracker.byId[id], p = f.position, k = e.def.kind;
  if (k === 'bridge') {
    const o = e.obj, b = o.b, n = o.n, off = sloppy * 60, x = b.x + o.axis.dx * off, z = b.z + o.axis.dz * off;
    g.to(x + n.dx * 300, 35, z + n.dz * 300); g.to(x - n.dx * 300, 35, z - n.dz * 300, 20, 0.15);
  } else if (k === 'gates' && e.obj.def.type === 'orbit') {
    const o = e.obj, d = o.def, r = o.rMid + sloppy * 0.3 * (d.rmax - d.rmin), a0 = o.a0 * DEG;
    for (let i = 0; i <= 90 && !(e.runs && e.status === 'idle') && o.index < upTo; i++) { const a = a0 + o.sgn * i * 5 * DEG; g.to(d.x + Math.sin(a) * r, o.yMid, d.z - Math.cos(a) * r, 1, 0.5); }
  } else if (k === 'gates') {
    for (let i = 0; i < Math.min(upTo, e.obj.gates.length); i++) {
      const q = e.obj.gates[i], off = sloppy * (q.hw || q.r) * 0.6, x = q.x - q.nz * off, z = q.z + q.nx * off, kt = (q.kt ?? e.obj.def.kt ?? 120) * KT;
      g.to(x - q.nx * 60, q.y, z - q.nz * 60, 1, 0.05, kt); g.to(x + q.nx * 60, q.y, z + q.nz * 60, 8, 0.2, kt);
    }
  } else if (k === 'climb') {
    g.stand(); f.onGround = true;
    for (let v = 0; v < 80; v += 4) { f.velocity = { x: v, y: 0, z: 0 }; p.x += v * 0.5; f.ias = v; g.frame(0.5); }
    g.to(p.x + 9000, 10050 * FT, p.z, 60 + sloppy * 60, 2);
  } else if (k === 'alcatraz') {
    const h = e.hover.def, d = e.padDef;
    g.to(h.x + sloppy * h.r * 0.5, h.y + (h.hmin + h.hmax) / 2, h.z);
    for (let t = 0; t < h.t + 1.5 && e.status === 'idle'; t += 0.25) g.to(p.x, p.y, p.z, 1, 0.25);
    if (upTo < 2) return;
    g.to(d.x, d.y + 1, d.z, 10, 1); touchdown(g, null, { fpm: 60, x: d.x + 1 + sloppy * d.r * 0.4, z: d.z });
  } else if (k === 'landing' || k === 'daily-land') {
    const end = e.targetEnd || mainEnd(g);
    g.to(end.x, 5, end.z, 20, 1); touchdown(g, end, { fpm: 100 + sloppy * 120, off: 1 + sloppy * 8 });
  } else if (k === 'series') {
    for (let i = 0; i < Math.min(3, upTo); i++) { const end = mainEnd(g); g.to(end.x, 5, end.z, 5, 1); touchdown(g, end, { fpm: 100 + 30 * i }); g.frame(); g.stand(); c.onReset(); }
  } else if (k === 'emergency') {
    const end = mainEnd(g);
    g.to(end.x - end.dx * 4000, 4200 * FT, end.z - end.dz * 4000); g.frame(0.2);
    if (!c.panel.isOpen) g.key('Enter');
    g.frame(0.2);
    g.started = g.press(id, 'Başlat'); g.frame(0.2);
    if (upTo < 2 || e.status !== 'run') return;
    if (e.def.objective.type === 'ditch') { g.to(p.x, 5, p.z, 20, 4); f.ditched = true; f.fire('ditch', { verticalSpeed: -(150 + sloppy * 300) / FPM, pitch: 9, roll: 1, ias: 125 * KT }); }
    else { const t = e.targetEnd; g.to(t.x, 5, t.z, 20, 4); touchdown(g, t, { fpm: f.spec.category === 'helicopter' ? 250 : 120 }); }
  } else throw new Error(`the pilot does not know "${k}"`);
  g.frame();
}
const rowsOf = (g) => g.$('.gkf-res').querySelectorAll('.gkq-row').map((r) => Number(r.querySelector('b').textContent.replace(/\./g, '').replace('−', '-').replace('+', '')) || 0);
const today = istanbulDay();
const keyOf = (e) => (e.def.daily ? `${e.id}@${e.day}` : e.id);

// ---- every challenge of both maps, with every aircraft that can do it ---------------------------------------------------------------------------
let runs = 0;
for (const [map, M] of Object.entries(MAPS)) for (const { id: ac } of AIRCRAFT) {
  const no = [], touch = runs % 2 === 1, ids = (await open(map, ac)).c.entries.map((e) => e.id);
  newService();
  for (const [i, id] of ids.entries()) {
    const g = await open(map, ac, { touch }), { c } = g, e = c.tracker.byId[id], n = posts.length;
    const say = (what, ok) => { if (!ok) no.push(`${id}: ${what}`); };
    runs++;
    say('listed with its hint', g.row(id)?.textContent.includes(e.def.hint));
    say('nothing done yet', g.text('.gkf-tab b') === `0/${ids.length}`);
    await fly(g, id, (i % 3) / 3);
    if (e.def.kind === 'emergency') say('started from its button', g.started);
    const r = c.session.find((x) => x.id === id);
    if (!r?.ok) { say(`flown (${JSON.stringify(r)?.slice(0, 160)} ${e.status})`, false); continue; }
    pass(1300);
    if (touch) { say('the compact card says it', g.$('.gkf-note.on')?.textContent.includes(fmtInt(c.session.at(-1).score)) || g.$('.gkf-note.on')?.textContent.includes(e.def.title)); g.$('.gkf-note').click(); }
    say('the panel opens with the result', c.panel.isOpen && c.panel.view === 'result' && document.documentElement.classList.contains('gk-result-open'));
    // (one landing can do several: the most important one is on the panel, the others under it)
    const shown = c.session.find((x) => x.title === g.text('.gkf-res h3') && x.ok);
    say(`its rows add up (${rowsOf(g)} = ${shown?.score})`, shown && rowsOf(g).reduce((a, b) => a + b, 0) === shown.score);
    say('its stars', shown && g.$('.gkq-big').querySelectorAll('svg').filter((x) => x.classList.contains('on')).length === shown.stars && shown.stars >= 1 && shown.stars <= 3);
    say('or is named under it', shown?.id === id || g.$('.gkf-res .gkf-sess')?.textContent.includes(e.def.kind === 'landing' ? 'İniş:' : e.def.title));
    for (const x of c.session.filter((y) => y.ok)) { const range = boardScoreRange(M.set, c.tracker.byId[x.id].def); say(`${x.id} ${x.score} is outside its board's ${range}`, !range || (x.score >= range[0] && x.score <= range[1])); }
    await settle();
    const sent = posts.slice(n);
    say(`sent to its board (${sent.map((p) => p.mission)})`, sent.some((p) => p.mission === e.board && p.score === r.score && p.stars === r.stars && p.ac === ac && (p.day || '') === (e.def.daily ? today : '')));
    say('in the list of the board', new RegExp(`^Sıran: 1`).test(g.text('.gkf-res .gkq-lb small') || ''));
    const s = stored(map)[keyOf(e)];
    say('stored', s?.done && s.best === r.score && s.stars === r.stars);
    say('counted', Number(g.text('.gkf-tab b').split('/')[0]) === Object.values(stored(map)).filter((x) => x.done).length);
    // back to the list: its row has the stars and the best; its board; its mission
    g.$('.gkf-back').click(); for (let k = 0; k < 4; k++) g.frame();
    const sub = g.row(id).querySelector('.gkf-sub').textContent;
    say(`the row is done (${sub})`, c.panel.view === 'list' && g.row(id).classList.contains('done') && (e.def.kind === 'emergency' ? /^(En az|Önce|Hazır)/.test(sub) : c.tracked === id ? /^Hedef [\d.,]+\s?k?m/.test(sub) : sub.includes(fmtInt(r.score))));
    say('"Sıralama"', g.press(id, 'Sıralama') && c.panel.view === 'result' && g.text('.gkf-best')?.includes(fmtInt(r.score)));
    await settle();
    say('nothing is sent twice', posts.length === n + sent.length);
    g.$('.gkf-back').click();
    say('"Görev olarak oyna"', g.press(id, 'Görev olarak oyna ›'));
    const q = new URLSearchParams(g.left?.split('?')[1]);
    say(`its mission is one of this map (${g.left})`, M.set.catalog.missionById(q.get('mission')) && pickMap(q) === map && q.get('from') === 'ff');
    say(`nothing unreadable on the page (${g.bad})`, !g.bad);
    // the next visit
    const h = await open(map, ac, { touch, fresh: false });
    say('there at the next visit', h.row(id).classList.contains('done') && h.text('.gkf-tab b') === g.text('.gkf-tab b'));
  }
  check(`${map}, ${ac}: ${ids.length} challenges flown, shown, stored, sent${touch ? ' (touch)' : ''}`, !no.length, no.slice(0, 6).join(' · '));
}
check('the leaderboard service refused no result of a challenge', !refused.length && posts.length > runs, refused.slice(0, 4).join(' | ') || `${posts.length} results of ${runs} flights`);

// ---- a tour begun anywhere, a take-off after a hop ------------------------------------------------------------------------------------------------
{
  const no = []; let tours = 0;
  for (const [map, ac, kt] of [['ist', 'a320neo', 200], ['ist', 'uh60', 60]]) {
    const ids = (await open(map, ac)).c.entries.filter((e) => e.obj?.def.type === 'orbit').map((e) => e.id);
    for (const id of ids) for (let from = 0; from < 360; from += 30) {
      const g = await open(map, ac), o = g.c.tracker.byId[id].obj, d = o.def, r = o.rMid, y = o.yMid, step = 3 * DEG, dt = r * step / (kt * KT), at = (a) => [d.x + Math.sin(a) * r, y, d.z - Math.cos(a) * r];
      let a = from * DEG, flown = 0; const [x, , z] = at(a), tx = Math.cos(a) * o.sgn, tz = Math.sin(a) * o.sgn, n = Math.round(4000 / (r * step));
      g.to(x - tx * 4000, y, z - tz * 4000); g.to(x, y, z, n, 4000 / (kt * KT) / n);                       // (in along the tangent, then round)
      while (flown < 720 && !g.c.session.length) { a += step * o.sgn; flown += 3; g.to(...at(a), 1, dt); }
      tours++;
      if (!g.c.session[0]?.ok || flown > 330) no.push(`${id} from ${from}°: ${g.c.session.length ? '' : 'not '}done after ${flown}°`);
    }
  }
  check(`${tours} tours from every side: each done within one round`, !no.length && tours > 20, no.slice(0, 5).join(' · '));
}
{
  const no = [];
  for (const [map, id] of [['sf', 'climb'], ['ist', 'ist-tirmanis']]) for (const hop of [0, 1, 2.8, 3.4]) {
    const g = await open(map, 'f16'), e = g.c.tracker.byId[id], p = g.f.position; if (!e) { no.push(`${map}: no climb`); continue; }
    const roll = (v, s) => { for (let t = 0; t < s; t += 0.2) { g.f.velocity = { x: v, y: 0, z: 0 }; g.f.onGround = true; g.f.ias = v; p.x += v * 0.2; g.frame(0.2); } };
    g.stand(); roll(60, 8); if (hop) { g.to(p.x + 60 * hop, 5, p.z, Math.round(hop / 0.2), 0.2); p.y = 3; } roll(30, 6); g.stand(); roll(0, 90);
    await fly(g, id);
    const r = g.c.session.find((q) => q.id === id), sec = r?.time ?? r?.sec;
    if (!r?.ok || !(sec < 150)) no.push(`${id}, a hop of ${hop} s, a stop: ${r?.ok ? `${Math.round(sec)} s counted` : 'no result'}`);
  }
  check('a take-off broken off after a hop: the next one has its own time', !no.length, no.join(' · '));
}

{
  const no = [];
  for (const [map, id] of [['sf', 'alcatraz'], ['ist', 'ist-yenikapi-ped']]) for (const slides of [true, false]) {
    const g = await open(map, 'uh60'), e = g.c.tracker.byId[id], d = e.padDef, p = g.f.position, rest = (s) => { for (let t = 0; t < s; t += 0.25) { g.f.onGround = true; g.f.velocity = { x: 0, y: 0, z: 0 }; g.frame(0.25); } };
    await fly(g, id, 0, 1); g.to(d.x + d.r + 3, d.y + 1, d.z, 10, 1); touchdown(g, null, { fpm: 60, x: d.x + d.r + 3, z: d.z }); rest(8);
    if (g.c.session.length || e.status !== 'run') no.push(`${id}: down beside the pad is not the end (${e.status})`);
    if (slides) p.x = d.x + 2; rest(8); const r = g.c.session.find((q) => q.id === id);
    if (!!r?.ok !== slides) no.push(`${id}, ${slides ? 'slid onto it' : 'stays there'}: ${JSON.stringify(r)?.slice(0, 120)}`);
  }
  check('touched down beside the pad: slid onto it that is the landing, else he goes on', !no.length, no.join(' · '));
}
{ // on a telephone a landing's words wait for its card to go: by then the pad may have been landed on, and nobody is told to take off again
  const no = [];
  for (const [map, id] of [['sf', 'alcatraz'], ['ist', 'ist-yenikapi-ped']]) for (const touch of [true, false]) for (const slides of [true, false]) {
    const g = await open(map, 'uh60', { touch }), d = g.c.tracker.byId[id].padDef, p = g.f.position; await fly(g, id, 0, 1); g.to(d.x + d.r + 3, d.y + 1, d.z, 10, 1); pass(15000);
    const from = g.said.length, order = []; touchdown(g, null, { fpm: 60, x: d.x + d.r + 3, z: d.z }); if (slides) p.x = d.x + 2;
    for (let t = 0, n = from; t < 15; t += 0.25) { g.f.onGround = true; g.f.velocity = { x: 0, y: 0, z: 0 }; g.frame(0.25); pass(250); for (; n < g.said.length; n++) if (/Ped dışı/.test(g.said[n])) order.push(g.c.session.length ? 'late' : 'said'); }
    if (order.join() !== (touch && slides ? '' : 'said') || !!g.c.session[0]?.ok !== slides) no.push(`${id}${touch ? ', touch' : ''}, ${slides ? 'slides' : 'stays'}: ${order.join() || 'nothing'} (${g.c.session.length} results)`);
  }
  check('beside the pad: "take off" is said, on a telephone not after the pad is done', !no.length, no.join(' · '));
}

// ---- runs that end without a result ---------------------------------------------------------------------------------------------------------------
{
  const no = [], say = (what, ok) => { if (!ok) no.push(what); };
  const begin = async (o) => { const g = await open('sf', 'f16', o); await fly(g, 'low-pass', 0, 2); return { g, e: g.c.tracker.byId['low-pass'] }; };
  { const { g, e } = await begin(); say(`running (${e.status} ${e.obj.index})`, e.status === 'run' && e.obj.index === 2 && g.c.tracked === 'low-pass' && g.$('.gkf-tab').classList.contains('run'));
    g.frame(0.2); say('its progress on the row', (g.key('Enter'), g.frame(0.2), /^2\/5 · /.test(g.row('low-pass').querySelector('.gkf-sub').textContent)));
    say('its markers are there', g.c.debug().markers?.visible);
    for (let t = 0; t < 152; t++) g.frame(1);
    say('two and a half minutes without a gate: over', e.status === 'idle' && g.said.at(-1) === 'Alçak geçiş: yarıda kaldı' && !g.c.session.length); }
  { const { g, e } = await begin(); g.to(60000, 300, 60000); say('far away: over', e.status === 'idle' && !g.c.session.length); }
  { const { g, e } = await begin(); g.c.onReset(); g.frame(); say('R: over, nothing said', e.status === 'idle' && !g.c.session.length && !g.$('.gkf-tab').classList.contains('run')); }
  { const { g } = await begin(), n = posts.length; g.crash(); say('a crash: the flight\'s results beside the crash card', g.c.panel.isOpen && /^Kaza/.test(g.text('.gkf-kick')) && g.text('.gkf-reason') === 'Kaza: Yere çarptı' && /başarısız/.test(g.text('.gkf-res .gkf-sess')));
    await settle(); say('a failed run is not sent', posts.length === n); say(`words (${g.bad})`, !g.bad); }
  { const { g } = await begin({ touch: true }); g.crash(); say('on a phone not over the crash card', !g.c.panel.isOpen); g.reset(); say('...but after the new start', g.c.panel.isOpen && /^Kaza/.test(g.text('.gkf-kick'))); }
  { const { g } = await begin(); g.crash(); g.c.panel.close(); g.reset(); g.to(0, 300, 0); g.crash(); say('a second crash without a new result opens nothing', !g.c.panel.isOpen); }
  { const g = await open('sf', 'a320neo'), end = mainEnd(g), land = async (n) => { for (let i = 0; i < n; i++) { g.to(end.x, 5, end.z, 5, 1); touchdown(g, end, { fpm: 100 + (i * 37) % 200 }); g.frame(); } pass(20000); await settle(); g.c.panel.close(); };
    await land(22); g.crash(); say('a crash after 22 landings: the results', g.c.panel.isOpen && g.c.session.length === 20); g.c.panel.close(); g.reset(); g.crash(); say('nothing new: closed', !g.c.panel.isOpen);
    g.reset(); await land(2); g.crash(); say('two landings more and a crash: the results again', g.c.panel.isOpen); }
  check('a gate run that is left, broken off, reset or crashed', !no.length, no.join(' · '));
}
{
  // the longest leg there is (Boğaz turu, 13 km) at a helicopter's pace, and the ways to lose it
  const no = [], say = (what, ok) => { if (!ok) no.push(what); }, id = 'ist-bogaz-turu';
  const begin = async (upTo, kt = 80) => {
    const g = await open('ist', 'uh60'), e = g.c.tracker.byId[id], gates = e.obj.gates, p = g.f.position, leg = (x, y, z) => g.to(x, y, z, Math.max(1, Math.round(Math.hypot(x - p.x, z - p.z) / (kt * KT))), 1);
    for (const [i, q] of gates.slice(0, upTo).entries()) { if (i) leg(q.x - q.nx * 60, q.y, q.z - q.nz * 60); else g.to(q.x - q.nx * 60, q.y, q.z - q.nz * 60); leg(q.x + q.nx * 60, q.y, q.z + q.nz * 60); }
    return { g, e, p, a: gates.at(-2), b: gates.at(-1) };
  };
  { const { g } = await begin(99), r = g.c.session.find((x) => x.id === id); say(`the whole tour at 80 kt (${JSON.stringify(r)?.slice(0, 90)})`, r?.ok && r.stars >= 1); }
  { const { g, e, p, a, b } = await begin(-1), L = Math.hypot(b.x - a.x, b.z - a.z), ux = (a.x - b.x) / L, uz = (a.z - b.z) / L; say(`before the last gate (${e.status}, ${Math.round(L)} m)`, e.status === 'run' && L > 12000);
    g.to(a.x + ux * 4000, p.y, a.z + uz * 4000, 40, 1); say('a wide turn at its start is allowed', e.status === 'run'); g.to(a.x + ux * 6000, p.y, a.z + uz * 6000, 20, 1); say('leaving is not', e.status === 'idle'); }
  { const { g, e } = await begin(-1); for (let t = 0; t < 300; t++) g.frame(1); say('five minutes on this leg: still running', e.status === 'run'); for (let t = 0; t < 120; t++) g.frame(1); say('seven: over', e.status === 'idle'); }
  { const g = await open('sf', 'f16', { touch: true }); await fly(g, 'bridge'); pass(12000); await settle(); const dot = () => g.$('.gkf-tab').classList.contains('badge'); say('a result nobody has opened: a dot on GÖREV', dot()); g.reset(); say('still there after R', dot()); }
  { const { createChallengesPanel } = await import('../src/ui/challenges-panel.js'), p = createChallengesPanel({ root: document.body }, { touch: true, keyCode: ['Enter'], onToggle() {} }), of = (id, title) => ({ id, board: id, title, ok: true, score: 100, stars: 1, time: 5, rows: [] }), tab = () => p.root.querySelector('.gkf-tab').click();
    const old = of('a', 'Eski'), young = of('b', 'Yeni'), shown = () => (p.isOpen ? p.view === 'result' ? /Yeni/.test(p.root.textContent) ? 'new' : 'old' : 'list' : 'closed');
    p.setEntries([]); p.notify(old, () => p.showResult(old)); tab(); say(`GÖREV opens the result nobody has opened (${shown()})`, shown() === 'old'); p.close(); tab(); say(`and then the list (${shown()})`, shown() === 'list'); p.close();
    p.notify(old, () => p.showResult(old)); p.showResult(young); say('a later one opens by itself', shown() === 'new'); p.close(); tab(); say(`after it GÖREV opens the list, not the old one (${shown()})`, shown() === 'list'); p.close();
    p.notify(old, () => p.showResult(old)); p.showResult({ ...young, noRun: true }); p.close(); tab(); say(`a stored best looked at in between leaves it for GÖREV (${shown()})`, shown() === 'old'); p.close(); p.root.remove(); }
  // (a telephone's first landing of the day, no record, a badge earned: "Ana ekrana ekle" comes after the last of the words said one after the other)
  { const day = (n) => istanbulDay(new Date(Date.now() - n * 864e5)); let g = await open('sf', 'a320neo', { touch: true }); await fly(g, g.c.entries.find((e) => e.def.kind === 'landing').id, 0); pass(30000); await settle();
    localStorage.setItem('gokyuzu.streak', JSON.stringify({ v: 1, days: [day(3), day(2), day(1)], best: 3, land: { cur: 2, best: 2 }, badges: { d3: day(1) }, pick: 'd3' })); localStorage.removeItem('gokyuzu.install');
    g = await open('sf', 'a320neo', { touch: true, fresh: false }); g.frame(); g.to(0, 300, 0, 3, 1); const end = mainEnd(g), landed = g.landed; g.landed = (c, td) => landed({ ...c, stands: 7, stars: 2 }, td); g.to(end.x, 5, end.z, 5, 1);
    const was = Object.getOwnPropertyDescriptor(globalThis, 'navigator'), media = globalThis.matchMedia; Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'iPhone Safari', platform: 'iPhone', maxTouchPoints: 5 }, configurable: true }); globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
    let n = g.said.length, last = -1, asked = -1; touchdown(g, end, { fpm: 420, off: 12 }); for (let k = 0; k < 400; k++) { pass(100); if (g.said.length > n) { n = g.said.length; last = k; } if (asked < 0 && document.body.querySelector('.gkr-inst')) asked = k; }
    say(`the first landing of a day: "Ana ekrana ekle" after the last words (${last / 10} s, ${asked / 10} s)`, last > 100 && asked > last); Object.defineProperty(globalThis, 'navigator', was); globalThis.matchMedia = media; }
  // (a new best whose card nobody tapped goes to its board all the same, once a later result has taken its place)
  for (const after of ['a crash', 'a second new best']) { posts.length = 0; const g = await open('sf', after === 'a crash' ? 'f16' : 'kaan', { touch: true }), sent = () => posts.filter((b) => b.mission === 'ff-bridge').length; await fly(g, 'bridge'); pass(12000); await settle(); const first = sent();   // (two aircraft: one page sends the same result of one once)
    await fly(g, 'low-pass', 0, after === 'a crash' ? 2 : Infinity); if (after === 'a crash') { g.crash(); pass(12000); await settle(); say(`… and after the crash the player leaves (${sent()})`, sent() === 1); g.reset(); } pass(12000); await settle(); say(`a new best whose card nobody tapped, then ${after}: sent once (${first} → ${sent()})`, first === 0 && sent() === 1); g.c.panel.close(); g.frame(0.2); g.$('.gkf-tab').click(); await settle(); say(`${after}: still once`, sent() === 1); }
  // (… also when it is the flight's last result: the crash card hides it until the reset, and who leaves for the menu never has that. After the reset its card asks for the name as ever)
  { posts.length = 0; const g = await open('sf', 'f22', { touch: true }), sent = () => posts.filter((b) => b.mission === 'ff-bridge').length; await fly(g, 'bridge'); pass(12000); await settle(); const first = sent(); g.crash(); pass(12000); await settle(); const left = sent();
    g.reset(); pass(12000); await settle(); const card = g.text('.gkf-res') || '';
    say(`a new best as the last result, then a crash: sent before the player leaves (${first} → ${left})`, first === 0 && left === 1);
    say(`… and after the reset its card has the place, the name to add and one line of it (${card.slice(-260)})`, /Sıran/.test(card) && /Adımı ekle/.test(card) && card.split('İsimsiz pilotF-22A').length === 2); }
  check('the long leg: slow, wide, left, waited out; the dot of an unread result', !no.length, no.join(' · '));
}
{
  const no = [], say = (what, ok) => { if (!ok) no.push(what); };
  let g = await open('sf', 'a320neo'); g.key('Enter'); g.frame(0.2);
  say('on the ground no emergency', !g.press('eng', 'Başlat') && g.row('eng').querySelector('.gkf-sub').textContent === 'Önce havalan');
  await fly(g, 'eng', 0, 1);
  say('begun: one engine, no random ones', g.injected.length === 1 && g.f.failures.random.suspended && /motor arızası/.test(g.said.at(-1)));
  say('no second one beside it', !g.press('ditch', 'Başlat') && /Önce süren/.test(g.row('ditch').querySelector('.gkf-sub').textContent));
  say('no "Son yaklaşmaya git" now', (g.press('land-series', 'Son yaklaşmaya git'), !g.resets.length && g.said.at(-1) === 'Önce süren acil durumu bitir'));
  say('"Vazgeç"', g.press('eng', 'Vazgeç') && g.c.tracker.byId.eng.status === 'idle' && !g.f.failures.active.size && !g.f.failures.random.suspended && !g.c.session.length);
  await fly(g, 'eng', 0, 1); g.crash();
  say('a crash ends it: failed, the aircraft\'s failures as they are', g.c.session.at(-1).id === 'eng' && !g.c.session.at(-1).ok && !g.f.failures.random.suspended);
  g = await open('sf', 'a320neo', { water: () => false }); await fly(g, 'ditch', 0, 1);
  say('no ditching over land', !g.started && !g.injected.length);
  g = await open('sf', 'a320neo'); await fly(g, 'ditch', 0, 1);
  Object.assign(g.f, { verticalSpeed: -2, pitch: 9, roll: 25, ias: 125 * KT, gear: 0 }); g.frame();
  say('a wing into the water while ditching: a crash, and why', g.crash('Suya çarptı') === false && /^Kanat suya/.test(g.c.session.at(-1).reason));
  g = await open('sf', 'a320neo'); await fly(g, 'eng', 0, 1); g.f.ditched = true; g.f.fire('ditch', {});
  say('into the water with one engine: failed', g.c.session.at(-1).reason === 'Suya indin');
  g = await open('sf', 'uh60'); await fly(g, 'autorot', 0, 1);
  say('an autorotation is rated as one', g.profile === 'autorotation' && (g.press('autorot', 'Vazgeç'), g.profile === null));
  check('emergencies: when they start, when they end, what they leave', !no.length, no.join(' · '));
}
{
  const no = [], say = (what, ok) => { if (!ok) no.push(what); };
  let g = await open('sf', 'a320neo'); await fly(g, 'land-series', 0, 2); const s = g.c.tracker.byId['land-series'];
  say('two of three, over a reset', s.count === 2 && s.progress() === '2/3 iniş');
  touchdown(g, null, { x: -9000, z: -9000 });
  say('beside the runway: from the start', s.count === 0);
  await fly(g, 'land-series', 0, 2); g.crash(); say('a crash: from the start', s.count === 0);
  // the day's runway and another one
  g = await open('sf', 'a320neo'); const d = g.c.tracker.byId['daily-land'], other = g.M.ends.find((e) => e.landing !== false && e.name !== d.targetEnd.name && e.length > 2500);
  g.c.track('daily-land'); touchdown(g, other); pass(4000);
  say('another runway: said which one is the day\'s', !g.c.session.some((r) => r.id === 'daily-land') && (g.said.join('|') + g.text('.gkf-res')).includes('Günün inişi bugün'));
  // assisted / on the autopilot: its own list
  for (const how of ['assisted', 'autoland']) {
    newService(); const n = posts.length; g = await open('sf', 'a320neo'); g.f.autopilot.on = how === 'autoland';
    touchdown(g, other, { fpm: how === 'assisted' ? 120 : 200, assisted: how === 'assisted' }); pass(1300); await settle();
    say(`${how}: to the assisted list`, posts.slice(n).length > 0 && posts.slice(n).every((p) => /(^|-)as-/.test(p.mission)) && /Destekli/.test(g.text('.gkf-res .gkq-lb small')));
  }
  // a worse landing afterwards: no card over the flight, the best stays
  g = await open('sf', 'a320neo'); touchdown(g, other, { fpm: 60 }); pass(1300); await settle();
  const best = stored('sf').landing.best, n = posts.length;
  g.c.panel.close(); g.said.length = 0; touchdown(g, other, { fpm: 330, off: 9 }); pass(9000); await settle();
  say(`a worse landing: a line only (${g.said})`, !g.c.panel.isOpen && stored('sf').landing.best === best && posts.length === n && g.said.some((t) => /^İniş: .* en iyin /.test(t)));
  check('landings: the series, the day\'s runway, assisted ones, a worse one', !no.length, no.join(' · '));
}
{
  const no = [], say = (what, ok) => { if (!ok) no.push(what); }, n = posts.length;
  let g = await open('sf', 'f16', { state: { fuelUnlimited: true } });
  g.key('Enter'); await fly(g, 'bridge'); await fly(g, 'low-pass'); touchdown(g, mainEnd(g)); pass(9000); await settle();
  say(`free fuel: the pass is cheered, nothing kept or sent (${g.said})`, g.said.some((t) => /^✓ Golden Gate.*Sınırsız yakıt: skor kaydedilmez$/.test(t)) && !g.c.session.length && posts.length === n && !Object.keys(stored('sf')).length);
  g = await open('sf', 'f16'); await fly(g, 'low-pass', 0, 3); g.state.refuelUsed = true; g.frame(); g.state.refuelUsed = false; await fly(g, 'low-pass', 0, 0);
  say('fuel from a tanker in the middle of a run ends it', g.c.tracker.byId['low-pass'].status === 'idle' && !g.c.session.length);
  // no connection: kept and offered again
  service = 'down'; g = await open('sf', 'f16'); await fly(g, 'bridge'); pass(1300); await settle();
  say('no connection: the result is whole', g.text('.gkf-res h3') === g.c.tracker.byId.bridge.def.title && !g.$('.gkf-res .gkq-lb').classList.contains('on'));
  service = 'up'; const m = posts.length; g = await open('sf', 'f16', { fresh: false }); g.key('Enter'); g.press('bridge', 'Sıralama'); await settle();
  say(`at the next visit "Sıralama" sends it (${posts.slice(m).map((p) => p.mission)})`, posts.length === m + 1 && posts.at(-1).mission === 'ff-bridge');
  check('free fuel, a tanker, no connection', !no.length, no.join(' · '));
}
{
  const no = [], say = (what, ok) => { if (!ok) no.push(what); };
  for (const [map, ac] of [['sf', 'f16'], ['sf', 'a320neo'], ['sf', 'uh60'], ['ist', 'b737'], ['ist', 'uh60']]) {
    const pre = map === 'sf' ? '' : 'ist-', g = await open(map, ac); g.key('Enter'); g.frame(0.2);
    say(`${map} ${ac}: the day's final`, g.press(`${pre}daily-land`, 'Son yaklaşmaya git') && g.resets.length === 1);
    const s = g.resets[0], end = g.c.tracker.byId[`${pre}daily-land`].targetEnd, D = Math.hypot(end.x - s.x, end.z - s.z);
    say(`${map} ${ac}: before the runway, on the glide path (${s && Math.round(s.altitude)} m at ${Math.round(D)} m)`, (end.x - s.x) * end.dx + (end.z - s.z) * end.dz > 900 && Math.abs(s.altitude - (end.elevation || 0) - (D + 300) * end.gsTan) < 40 && Math.abs(s.heading - end.course) < 1e-6);
    say(`${map} ${ac}: the nearest final`, g.press(`${pre}land-series`, 'Son yaklaşmaya git') && g.resets.length === 2 && !g.bad);
    g.f.crashed = true; g.press(`${pre}land-series`, 'Son yaklaşmaya git'); say('not out of a wreck', g.resets.length === 2 && g.said.at(-1) === 'Önce yeniden başla (R)');
  }
  // ground everywhere above the glide path: refused, not into it
  const h = await open('sf', 'a320neo', { ground: () => 900 }); h.key('Enter'); h.frame(0.2); h.press('daily-land', 'Son yaklaşmaya git');
  say('a final behind a hill is refused', !h.resets.length && /arazi yüzünden/.test(h.said.at(-1)));
  // from the menu
  const g = await open('sf', 'f16', { intent: { track: 'daily-land', final: true } });
  say('"Günün inişi" from the menu: followed, on its final, the panel open', g.c.tracked === 'daily-land' && g.resets.length === 1 && g.c.panel.isOpen && shared.retentionIntent === null && g.$('.gkq-ptr').classList.contains('on'));
  check('"Son yaklaşmaya git" and the menu\'s wish', !no.length, no.join(' · '));
}
{
  const g = await open('sf', 'f16', { touch: true }), no = [], say = (what, ok) => { if (!ok) no.push(what); };
  g.$('.gkf-tab').click(); say('GÖREV opens', g.c.panel.isOpen);
  document.body.dispatchEvent(new Ev('pointerdown')); say('a touch beside it closes', !g.c.panel.isOpen);
  g.$('.gkf-tab').click(); g.row('bridge').click(); g.frame(0.2); g.frame(0.2); say('a touch on a row follows it', g.c.tracked === 'bridge' && g.row('bridge').classList.contains('tracked') && /km|m/.test(g.text('.gkq-ptr b')));
  g.row('bridge').click(); g.frame(0.2); say('a second one leaves it', g.c.tracked === null && !g.$('.gkq-ptr').classList.contains('on'));
  shared.hudVisible = false; g.frame(); say('gone with the displays', g.$('.gkf').classList.contains('gkf-hide')); shared.hudVisible = true; g.frame();
  const h = await open('sf', 'f16'); h.paused = true; h.key('Enter'); say('Enter behind the pause screen opens nothing', !h.c.panel.isOpen);
  h.paused = false; const typed = new Ev('keydown', { code: 'Enter' }), box = document.createElement('input'); document.body.append(box); box.dispatchEvent(typed);
  say('nor Enter in a text field', !h.c.panel.isOpen && !typed.defaultPrevented);
  for (let t = 0; t < 121; t++) { h.f.onGround = false; h.f.agl = 500; h.frame(1); }
  pass(3100); say(`two minutes in the air: the day counts (${h.said})`, h.said.some((t) => /1/.test(t) && /gün/i.test(t)));
  { const Real = Date, air = (n) => { h.said.length = 0; for (let t = 0; t < n; t++) { h.f.onGround = false; h.f.agl = 500; h.frame(1); } pass(3100); return h.said.filter((t) => /gün/i.test(t)); };
    say('the same day counts once', !air(300).length); globalThis.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + 864e5); } static now() { return Real.now() + 864e5; } };
    const next = air(121); say(`the page still open on the next day: that day counts too (${next})`, next.some((t) => /2/.test(t))); globalThis.Date = Real; }
  check('the panel: touch, Enter, following, hidden displays, the streak', !no.length, no.join(' · '));
}

// ---- random players: whatever is flown, pressed or broken, the panel, the runs and the store agree ------------------------------------------------
{
  const R = rng(20261223), pick = (a) => a[Math.floor(R() * a.length)], no = [], seen = {}, before = refused.length;
  newService();
  for (let game = 0; game < 120 && no.length < 5; game++) {
    const map = pick(['sf', 'ist']), ac = pick(AIRCRAFT).id, touch = R() < 0.5, g = await open(map, ac, { touch }), { c, f } = g, log = [];
    for (let step = 0; step < 40; step++) {
      const e = pick(c.entries), a = pick(['fly', 'fly', 'fly', 'part', 'part', 'frames', 'frames', 'crash', 'crash', 'reset', 'reset', 'open', 'track', 'board', 'final', 'start', 'start', 'cancel', 'land', 'land', 'off', 'wait', 'pause', 'fuel', 'card', 'back']);
      log.push(a === 'fly' || a === 'part' || a === 'start' ? `${a} ${e.id}` : a);
      if (a === 'reset' || ((f.crashed || f.ditched) && R() < 0.2)) g.reset();
      else if (a === 'open') { if (R() < 0.5) g.key('Enter'); else g.$('.gkf-tab').click(); }
      else if (a === 'track') g.row(e.id).click();
      else if (a === 'board') g.press(e.id, 'Sıralama');
      else if (a === 'final') g.press(pick(c.entries.filter((x) => x.def.final)).id, 'Son yaklaşmaya git');
      else if (a === 'start') g.press(e.id, 'Başlat');
      else if (a === 'cancel') { const x = c.entries.find((y) => y.def.kind === 'emergency' && y.status === 'run'); if (x) g.press(x.id, 'Vazgeç'); }
      else if (a === 'wait') { pass(R() * 6000); if (R() < 0.5) await settle(4); }
      else if (a === 'pause') g.paused = !g.paused;
      else if (a === 'fuel') g.state.refuelUsed = !g.state.refuelUsed;
      else if (a === 'card') { if (g.$('.gkf-note.on')) g.$('.gkf-note').click(); }
      else if (a === 'back') { if (c.panel.view === 'result') g.$('.gkf-back').click(); }
      else if (!f.crashed && !f.ditched && !g.paused) {
        if (a === 'fly') await fly(g, e.id, R());
        else if (a === 'part') await fly(g, e.id, R(), 1);
        else if (a === 'frames') for (let k = 0; k < 15; k++) { f.onGround = R() < 0.1; g.frame(R()); }
        else if (a === 'crash') { if (R() < 0.5) await fly(g, pick(c.entries.filter((x) => x.def.kind === 'gates')).id, 0, 1); g.crash(pick(['', 'Suya çarptı', 'Dağa çarptı'])); }
        else if (a === 'land') touchdown(g, pick(g.M.ends), { fpm: R() * 700, off: R() * 40, assisted: R() < 0.2 });
        else if (a === 'off') touchdown(g, null, { x: 20000 * R(), z: 20000 * R() });
      }
      g.frame(0.2);
      const bad = [], running = c.entries.filter((x) => x.status === 'run'), em = running.filter((x) => x.def.kind === 'emergency'), st = stored(map);
      for (const r of c.session.slice(g.known || 0)) seen[r.ok ? 'ok' : 'fail'] = (seen[r.ok ? 'ok' : 'fail'] || 0) + 1;
      g.known = c.session.length;
      const signal = document.documentElement.classList.contains('gk-result-open'), isUp = (c.panel.isOpen && c.panel.view === 'result') || !!g.$('.gkf-note.on');
      if (signal !== isUp) bad.push(`"a result is open": ${signal}, on the page: ${isUp}`);
      if (em.length > 1) bad.push(`${em.length} emergencies at once`);
      if (f.failures.random.suspended !== em.length > 0) bad.push(`random failures held: ${f.failures.random.suspended}, emergencies: ${em.length}`);
      if (g.profile && !em.length) bad.push('landings are still rated as an autorotation');
      if (Number(g.text('.gkf-tab b').split('/')[0]) !== c.entries.filter((x) => st[keyOf(x)]?.done).length) bad.push(`count ${g.text('.gkf-tab b')}, stored ${Object.keys(st)}`);
      if (!g.paused && g.$('.gkf-tab').classList.contains('run') !== running.length > 0) bad.push(`the tab's sign of a run: ${g.$('.gkf-tab').classList.contains('run')}, running: ${running.map((x) => x.id)}`);
      if (f.crashed && running.some((x) => x.def.kind !== 'series')) bad.push(`running in a wreck: ${running.map((x) => x.id)}`);
      if (c.tracked && !c.tracker.byId[c.tracked]) bad.push('follows nothing');
      for (const x of c.entries) { const v = st[keyOf(x)], range = boardScoreRange(g.M.set, x.def); if (v?.done && range && (v.best < range[0] || v.best > range[1])) bad.push(`${x.id}: best ${v.best} outside ${range}`); }
      const list = document.body.querySelectorAll('.gkf-item'); if (list.length !== c.entries.length) bad.push(`${list.length} rows`);
      const rs = c.panel.view === 'result' && g.$('.gkf-res .gkq-score'), v = rs && Number(rs.textContent.split('puan')[0].replace(/\./g, ''));
      if (rs && v > 0 && rowsOf(g).length && rowsOf(g).reduce((x, y) => x + y, 0) !== v) bad.push(`rows ${rowsOf(g)} ≠ ${v}`);
      if (g.bad) bad.push(g.bad);
      if (bad.length) { no.push(`${map} ${ac}${touch ? ' touch' : ''}: ${bad.join(' · ')} after ${log.slice(-7).join(', ')}`); break; }
    }
    await settle(3);
  }
  check('120 random flights of 40 steps: panel, runs, failures and store always agree', !no.length && seen.ok > 300 && seen.fail > 50, no.length ? no.join('\n      ') : JSON.stringify(seen));
  check('the service refused nothing of them', refused.length === before, refused.slice(before, before + 4).join(' | '));
}

console.log(`\n${count - failed}/${count} passed`);
process.exit(failed ? 1 : 0);
