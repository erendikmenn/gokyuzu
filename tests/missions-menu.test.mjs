// The menu's missions panel ("Görevler", the day's and the week's mission, the day's landing) in the hands of players who press anything: both maps,
// mouse, keys and touch, any progress, a leaderboard that is up, slow, empty or away, midnight and Monday while the panel is open. What starts is what
// the panel shows; a locked mission never does; the lists are those of the board, the side and the day on screen; every text is one a player can read.
// The panel, the catalogs, the week's pick and the leaderboard client are the shipped code; the page, the clock and the service are stand-ins.
// Run: node tests/missions-menu.test.mjs [players]
import { readFileSync } from 'node:fs';
import { setupPage, Ev } from './small-dom.mjs';
import { readMarkup } from './small-html.mjs';

const json = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const page = setupPage(), W = page.window;
readMarkup();

// the clock: the page's Date, moved by the test; the panel's one-second timer runs when the test says so
const RealDate = Date;
let now = RealDate.UTC(2026, 11, 23, 9);
globalThis.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(now); } static now() { return now; } };
const timers = new Map();
let timerNo = 0;
globalThis.setInterval = (f, ms) => { timers.set(++timerNo, { f, ms }); return timerNo; };
globalThis.clearInterval = (n) => { timers.delete(n); };
const realTimeout = setTimeout;
const turn = () => new Promise((r) => { setImmediate(r); });
const settle = async () => { for (let i = 0; i < 12; i++) await turn(); };

// the page's width: narrow or wide, and the panel hears of it
let isNarrow = false, heard = [];
globalThis.matchMedia = W.matchMedia = (q) => ({ get matches() { return /max-(height|width)/.test(q) && isNarrow; }, addEventListener: (_t, f) => { heard.push(f); }, removeEventListener() {} });

// the service: every row says which board and day it was asked for; answers wait until the test lets them go
let service = 'up', waiting = [];
const asked = [], told = [];
globalThis.fetch = (url, init = {}) => {
  const u = new URL(url, 'https://example.org');
  if (u.pathname === '/_e') { told.push(Object.fromEntries(u.searchParams)); return Promise.resolve(new Response(null, { status: 204 })); }
  if (u.pathname === '/build.json') return Promise.resolve(new Response('{"version":"test"}', { headers: { 'content-type': 'application/json' } }));
  if (u.pathname !== '/api/top') return Promise.resolve(new Response('{}', { status: 404 }));
  const board = u.searchParams.get('mission'), day = u.searchParams.get('day') || '', mode = service;
  asked.push(`${board}|${day}`);
  const answer = () => {
    if (mode === 'down') throw new TypeError('no connection');
    if (mode === 'error') return new Response('<html>', { status: 503, headers: { 'content-type': 'text/html' } });
    const n = mode === 'empty' ? 0 : 1 + (board.length * 7 + day.length) % 10;
    const entries = Array.from({ length: n }, (_, i) => ({ rank: i + 1, name: i % 4 === 3 ? null : `${board}|${day}`, score: 9000 - i * 137, stars: 3, ac: ['f16', 'a320neo', 'uh60'][i % 3], ...(i === 0 ? { lv: 'soloturk' } : {}), sec: 60 }));
    return new Response(JSON.stringify({ mission: board, day, entries, at: 1 }), { headers: { 'content-type': 'application/json' } });
  };
  return new Promise((ok, no) => { const go = () => { try { ok(answer()); } catch (e) { no(e); } }; if (mode === 'slow') waiting.push(go); else go(); void init; });
};
const letGo = (r) => { for (const go of waiting.splice(0).sort(() => r() - 0.5)) go(); };

const { loadMissionCatalog, AIRCRAFT_SHORT, SF_CATALOG } = await import('../src/missions/catalog.js');
const { mountMissions, loadMenuMissions } = await import('../src/ui/missions-menu.js');
const { landingChallenges, landingEndNames, dailyLandingEnd, endLabel } = await import('../src/missions/landing-challenges.js');
const { loadChallengeSet } = await import('../src/missions/challenges.js');
const { weeklyPick, WEEKLY_POOL } = await import('../src/retention/weekly.js');
const { shared } = await import('../src/ui/shared.js');
const { rng, fmtInt } = await import('../src/missions/util.js');
W.dispatchEvent(new Ev('pagehide'));   // (the statistics no longer wait for the version)

const RUNWAYS = { sf: json('../data/sf/runways.json'), ist: json('../data/ist/runways.json'), tr: json('../data/tr/runways.json') };
const CATALOG = { sf: SF_CATALOG, ist: await loadMissionCatalog('ist', RUNWAYS.ist), tr: await loadMissionCatalog('tr', RUNWAYS.tr) };
const FOLLOWED = {}; for (const m of Object.keys(CATALOG)) FOLLOWED[m] = !!((await loadChallengeSet(m))?.challenges?.length);   // (maps whose free flight has challenges: elsewhere nothing would follow the day's landing)
const MONTH = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const NONSENSE = /undefined|NaN|\bnull\b|Infinity|\[object|\bfunction\b|\{|\}|  \S.*  \S/;

let failed = 0, count = 0;
const problems = new Map();
const wrong = (what, where) => { if (!problems.has(what)) problems.set(what, where); };
const check = (name, ok, detail = '') => { count++; if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  ${detail}` : ''}`); };

// ---- the calendar, worked out here once more: Istanbul is three hours ahead of UTC all year ----
const local = () => new RealDate(now + 3 * 3600e3);
const dayOf = (d) => `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
const today = () => dayOf(local());
const toMidnight = () => 86400 - Math.floor(((now + 3 * 3600e3) % 86400e3) / 1000);
function week() {   // ISO: the week of its Thursday
  const d = local(), th = new RealDate(RealDate.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 3 - (d.getUTCDay() + 6) % 7));
  return `${th.getUTCFullYear()}${String(1 + Math.floor((th - RealDate.UTC(th.getUTCFullYear(), 0, 1)) / (7 * 86400e3))).padStart(2, '0')}`;
}
const label = (day) => `${+day.slice(6)} ${MONTH[+day.slice(4, 6) - 1]}`;
const clock = (s) => [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((x) => String(x).padStart(2, '0')).join(':');

const seenKinds = new Map(), started = { mission: 0, daily: 0, weekly: 0, free: 0, dland: 0 };
let steps = 0, looks = 0;

async function player(no) {
  const r = rng(no * 7919 + 13), pick = (a) => a[Math.floor(r() * a.length)];
  const map = pick(['sf', 'ist', 'tr']), touch = r() < 0.4, cat = CATALOG[map];
  for (const k of [...page.store.keys()]) page.store.delete(k);
  for (const n of [...document.body.children]) n.remove();
  W._l = []; document._l = []; heard = []; timers.clear(); waiting = []; told.length = 0; shared.modalOpen = 0;
  isNarrow = touch ? r() < 0.8 : r() < 0.15;
  service = pick(['up', 'up', 'slow', 'slow', 'empty', 'down', 'error']);
  now = RealDate.UTC(2026, 11, 23) + Math.floor(r() * 500) * 86400e3 + Math.floor(r() * 86400e3);
  if (r() < 0.4) { const d = local(); if (r() < 0.6) now += ((7 - d.getUTCDay()) % 7) * 86400e3; now += (toMidnight() - 1 - Math.floor(r() * 90)) * 1000; }   // (a minute before Monday, or before the next day)
  // the progress so far
  const have = r(), stars = {}, best = {}, flown = new Set();   // (flown: the commemorative flights, that give no points and no stars)
  for (const m of cat.MISSIONS) if (r() < have) { if (m.tribute) { cat.recordResult(m.id, { ok: true, score: 0, stars: 0 }); flown.add(m.id); continue; } const s = Math.floor(r() * 4), b = 100 + Math.floor(r() * 9000); cat.recordResult(m.id, { ok: s > 0, score: b, stars: s }); if (s > 0) { stars[m.id] = s; best[m.id] = b; } }
  if (r() < 0.3) { const id = cat.dailyMissionId(today()); const b = 100 + Math.floor(r() * 3000); cat.recordResult(id, { ok: true, score: b, stars: 1, day: today() }); stars[id] = Math.max(stars[id] || 0, 1); best[id] = Math.max(best[id] || 0, b); best[today()] = b; }
  const sum = Object.values(stars).reduce((a, b) => a + b, 0);
  const locked = (id) => { const m = cat.MISSIONS.find((x) => x.id === id); return !!m.unlock && sum < m.unlock; };
  const pk0 = weeklyPick(week());
  if (r() < 0.3) page.store.set('gokyuzu.lbList', JSON.stringify({ [pk0.board]: 'a' }));
  const dl = landingChallenges(map).find((c) => c.kind === 'daily-land'), names = landingEndNames(RUNWAYS[map]);

  const div = (cls) => { const d = document.createElement('div'); d.className = cls; document.body.appendChild(d); return d; };
  const root = div('gkm'), brand = document.createElement('div'), foot = document.createElement('div');
  root.appendChild(brand); root.appendChild(foot);
  const begun = [], trail = [];
  const menu = mountMissions({ root, brand, foot, container: root, touch, catalog: cat, runways: RUNWAYS[map], start: (s) => begun.push(s) });
  const where = () => `player ${no} (${map}, ${touch ? 'touch' : 'keys'}${isNarrow ? ', narrow' : ''}, service ${service}, ${new RealDate(now).toISOString()}): ${trail.slice(-6).join(' → ')}`;
  const bad = (what, more = '') => wrong(what, `${more ? `${more}  · ` : ''}${where()}`);
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const panel = () => root.querySelector('.gkmm');
  const chosen = () => [...panel().querySelectorAll('.gkmm-day, .gkmm-spc, .gkmm-card')].filter((b) => b.getAttribute('aria-selected') === 'true');
  const kindOf = (b) => (b.matches('.gkmm-day') ? 'daily' : b.matches('.wk') ? 'weekly' : b.matches('.dl') ? 'dland' : b.dataset.id);

  /** Everything on screen, held against what the test worked out itself. */
  async function look() {
    looks++;
    const w = weeklyPick(week()), day = today(), daily = cat.buildMission(cat.dailyMissionId(day), day);
    const [eMain, eDay, eWeek] = root.querySelectorAll('.gkmm-eb');
    if (!text(eDay).includes(daily.title)) bad('the entry shows another daily mission', text(eDay));
    if (text(eDay).slice(-8) !== clock(toMidnight())) bad('the countdown to the next daily mission', `${text(eDay)} ≠ ${clock(toMidnight())}`);
    if (!panel() && !text(eMain).includes(`${sum}/${cat.MISSIONS.filter((m) => !m.tribute).length * 3}`)) bad('the stars on the entry', `${text(eMain)} (${sum})`);
    const wt = w.kind === 'mission' ? CATALOG[w.map].buildMission(w.mission).title : null;
    if (wt && !text(eWeek).includes(wt)) bad('the entry shows another weekly mission', `${text(eWeek)} ≠ ${wt}`);
    const dots = [...root.querySelectorAll('small')].map(text).find((t) => /^·|·$|· ·/.test(t)); if (dots) bad('a line with nothing beside its dot', dots);   // ("NF-5A · ": a day\'s mission without a note)
    const lead = root.querySelector('.gkmm-entry .weekly small b');
    if (lead && /lider/.test(text(eWeek)) && text(lead) !== fmtInt(9000)) bad('the week\'s leader', text(eWeek));
    const all = [text(root.querySelector('.gkmm-entry')), text(panel())];
    for (const t of all) if (NONSENSE.test(t)) bad('a text no player can read', NONSENSE.exec(t)[0] + ' in ' + t.slice(0, 160));
    if (shared.modalOpen !== (panel() ? 1 : 0)) bad('the count of open panels', String(shared.modalOpen));
    if (!panel()) return;
    if (wt && !text(panel().querySelector('.gkmm-spc.wk')).includes(wt)) bad('the week\'s card names another mission, or none', `${text(panel().querySelector('.gkmm-spc.wk'))} ≠ ${wt}`);
    const c = chosen();
    if (c.length !== 1) { bad('one thing is chosen', String(c.length)); return; }
    const k = kindOf(c[0]), h = text(panel().querySelector('.gkmm-det h3')), top = text(panel().querySelector('.gkmm-det .k'));
    seenKinds.set(k === 'daily' || k === 'weekly' || k === 'dland' ? k : `${map}:${k}`, true);
    const go = panel().querySelector('.gkmm-go');
    for (const b of panel().querySelectorAll('.gkmm-card')) if (b.classList.contains('locked') !== locked(b.dataset.id)) bad('a card says locked, or open, and is not', b.dataset.id);
    for (const b of panel().querySelectorAll('.gkmm-card')) if (best[b.dataset.id] && !text(b).includes(`${fmtInt(best[b.dataset.id])} puan`)) bad('a card\'s best score', text(b));
    for (const b of panel().querySelectorAll('.gkmm-card')) if (cat.MISSIONS.find((m) => m.id === b.dataset.id)?.tribute && !text(b).includes(flown.has(b.dataset.id) ? 'uçuldu' : 'anma uçuşu')) bad('a commemorative flight\'s card', text(b));
    if (!!panel().querySelector('.gkmm-spc.dl') !== FOLLOWED[map]) bad('the day\'s landing is offered where free flight follows it, and only there', text(panel().querySelector('.gkmm-spc.dl')));
    const rows = [...panel().querySelectorAll('.gkmm-lb li')], side = panel().querySelector('.gkmm-seg button[aria-pressed="true"]');
    let board = null;
    if (k === 'daily') {
      if (h !== daily.title || !top.includes(label(day))) bad('the day\'s mission in the details', `${h} · ${top}`);
      if (best[day] && !text(panel().querySelector('.gkmm-best')).includes(fmtInt(best[day]))) bad('the day\'s best');
    } else if (k === 'weekly') {
      if (wt ? h !== wt : !h || h === 'Yükleniyor…') bad('the week\'s mission in the details', `${h} ≠ ${wt}`);
      board = w.board;
    } else if (k === 'dland') {
      if (h !== `Günün inişi: ${endLabel(dailyLandingEnd(names, day, map))}` || !top.includes(label(day))) bad('the day\'s landing in the details', `${h} · ${top}`);
      board = dl.board;
    } else {
      const m = cat.buildMission(k), i = cat.MISSIONS.findIndex((x) => x.id === k);
      if (h !== m.title || !top.includes(`Görev ${i + 1}`) || !top.includes(AIRCRAFT_SHORT[m.aircraft])) bad('a mission\'s details', `${k}: ${h} · ${top}`);
      if (go.disabled !== locked(k) || text(go).startsWith('Kilitli') !== locked(k)) bad('the start button of a locked mission', `${k}: ${text(go)}`);
      if (locked(k) && !text(panel()).includes(`şu an ${sum}`)) bad('what a locked mission still needs', k);
    }
    if (rows.length) {
      const as = text(side) === 'Destekli', want = `${!as ? board : /^w-\d{6}-/.test(board) ? board.replace(/^(w-\d{6}-)/, '$1as-') : `as-${board}`}|${k === 'dland' ? day : ''}`;
      const got = text(rows[0].querySelector('span'));
      if (got !== want) bad('a list of another board, side or day', `${got} ≠ ${want}`);
      if (rows.length > 3 && text(rows[3].querySelector('span')) !== 'İsimsiz pilot') bad('a player without a name', text(rows[3]));
    } else if (board && service !== 'slow' && side && !/Henüz skor yok|ulaşılamıyor/.test(text(panel().querySelector('.gkmm-lb')))) bad('an empty list says nothing', text(panel().querySelector('.gkmm-lb')));
    const big = panel().querySelector('.gkmm-cd b');
    if (text(big) !== clock(toMidnight())) bad('the panel\'s countdown', text(big));
  }

  /** What was started, held against what stood on screen the moment before. */
  function begin(before) {
    const s = begun[0];
    if (begun.length !== 1) bad('one press starts more than one', String(begun.length));
    if (!before) { bad('something started with the panel closed', JSON.stringify(s)); return; }
    if (s.free) {
      const m = CATALOG[s.map] && s.map;
      if (before.k === 'dland') { started.dland++; if (`Günün inişi: ${endLabel(`${s.airport} ${s.ident}`)}` !== before.h || s.track !== dl.id || !s.final || s.map !== map) bad('the landing that starts is not the one shown', JSON.stringify(s)); }
      else { started.free++; if (before.k !== 'weekly' || s.track !== before.w.ff || !m || !s.spawn) bad('the free flight that starts is not the one shown', JSON.stringify(s)); }
    } else {
      const on = s.map || map, m = CATALOG[on].buildMission(s.id, s.daily || undefined);
      if (m.title !== before.h) bad('the mission that starts is not the one shown', `${m.title} ≠ ${before.h}`);
      started[before.k === 'daily' ? 'daily' : before.k === 'weekly' ? 'weekly' : 'mission']++;
      if (before.k === 'daily' ? s.daily !== before.day : s.daily) bad('the day of the mission that starts', JSON.stringify(s));
      if (before.k !== 'daily' && before.k !== 'weekly' && locked(s.id)) bad('a locked mission starts', s.id);
    }
    if (panel() || shared.modalOpen || timers.size || W._l.some((x) => x.t === 'keydown')) bad('something of the panel stays behind in flight', `${!!panel()} ${shared.modalOpen} ${timers.size}`);
  }

  await settle();
  await look();
  const patience = Math.floor(r() * 30);   // (a player looks around first: nothing is started before)
  for (let i = 0; i < 40 && !begun.length; i++) {
    steps++;
    const early = i < patience, p = panel(), before = p && chosen()[0] ? { k: kindOf(chosen()[0]), h: text(p.querySelector('.gkmm-det h3')), day: today(), w: weeklyPick(week()) } : null;
    const key = (code, target = document.body) => { const e = new Ev('keydown', { code, key: code }); trail.push(code); target.dispatchEvent(e); return e.defaultPrevented; };
    const press = (b, how = 'click') => { trail.push(`${how} ${b.className.split(' ').slice(0, 2).join('.')}${b.dataset.id ? `#${b.dataset.id}` : ''}`); if (how === 'dblclick') { b.dispatchEvent(new Ev('click', { detail: 1 })); if (!begun.length) b.dispatchEvent(new Ev('click', { detail: 2 })); if (!begun.length) b.dispatchEvent(new Ev('dblclick')); } else b.dispatchEvent(new Ev('click', { detail: touch ? 1 : r() < 0.5 ? 1 : 0 })); };
    const a = r();
    let double = false;
    if (a < 0.16) {   // time goes by: seconds, or to just before midnight and over it, or days with the tab in the background
      const s = pick([1, 1, 7, 65, toMidnight() - 1, toMidnight() + 2, 86400 * 3]);
      now += s * 1000; trail.push(`${s} s`);
      for (const t of [...timers.values()]) t.f();
    } else if (a < 0.2) { isNarrow = !isNarrow; trail.push(isNarrow ? 'narrow' : 'wide'); for (const f of heard) f(); }
    else if (a < 0.26 && service === 'slow') { trail.push('answers'); letGo(r); }   // (in any order, maybe after midnight)
    else if (!p) press(pick(root.querySelectorAll('.gkmm-eb')));
    else if (a < 0.5 && !touch) key(pick(['ArrowDown', 'ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'KeyG', early ? 'ArrowDown' : 'Escape', early ? 'ArrowUp' : 'Enter']), pick([document.body, ...p.querySelectorAll('.gkmm-card')]));
    else {
      const b = pick([...p.querySelectorAll(r() < 0.3 ? '.gkmm-day, .gkmm-spc, .gkmm-seg button, .gkmm-go' : 'button')].filter((x) => !x.disabled && !(early && x.matches('.gkmm-go, .gkmm-back'))));
      double = b.matches('.gkmm-card, .gkmm-day, .gkmm-spc') && !early && r() < 0.15;
      if (double) before.k = null;
      press(b, double ? 'dblclick' : 'click');
      if (double && begun.length) { const k = b.dataset.id || (b.matches('.gkmm-day') ? 'daily' : b.matches('.wk') ? 'weekly' : 'dland'); before.k = k; before.h = begun[0].free ? (k === 'dland' ? `Günün inişi: ${endLabel(`${begun[0].airport} ${begun[0].ident}`)}` : before.h) : CATALOG[begun[0].map || map].buildMission(begun[0].id, begun[0].daily || undefined).title; }
    }
    if (begun.length) { begin(before); break; }
    await settle();
    await look();
  }
  const once = new Map();
  for (const t of told) if (t.st === 'detail') once.set(t.id, (once.get(t.id) || 0) + 1);
  if ([...once.values()].some((n) => n > 1)) bad('a mission\'s details are counted more than once');
  menu.destroy();
  letGo(r);
  await settle();
  if (panel() || root.querySelector('.gkmm-entry') || shared.modalOpen || timers.size) bad('something stays behind when the menu switches maps');
}

// the connection is away while the week's name is asked for: it is asked again when the panel opens and when "Başla" is pressed, until it is there
{
  for (const n of [...document.body.children]) n.remove();
  W._l = []; document._l = []; timers.clear(); shared.modalOpen = 0; service = 'down'; isNarrow = false;
  now = RealDate.UTC(2026, 11, 23, 9);
  const w = weeklyPick(week()), cat = CATALOG[w.map], begun = [], root = document.createElement('div'), brand = document.createElement('div'), foot = document.createElement('div');
  let away = true, tries = 0;
  root.className = 'gkm'; document.body.appendChild(root); root.appendChild(brand); root.appendChild(foot);
  const menu = mountMissions({ root, brand, foot, container: root, touch: false, runways: RUNWAYS[w.map], start: (s) => begun.push(s),
    catalog: { ...cat, buildMission: (id, day) => { if (id === w.mission && !day) { tries++; if (away) throw new TypeError('no connection'); } return cat.buildMission(id, day); } } });
  const title = cat.buildMission(w.mission).title, card = () => root.querySelector('.gkmm-spc.wk').textContent, go = async () => { root.querySelector('.gkmm-go').click(); await settle(); };
  await settle(); root.querySelector('.gkmm-eb.weekly').click(); await settle();
  const first = tries; await go();
  check('without a connection the week\'s mission does not start, and is asked for at each press', !begun.length && !card().includes(title) && first === 2 && tries === 3, `asked ${first}, ${tries}`);
  away = false; await go();
  check('with the connection back "Başla" brings its name, and once more starts it', card().includes(title) && !begun.length);
  await go();
  check('the week\'s mission starts', begun.length === 1 && begun[0].id === w.mission, JSON.stringify(begun));
  menu.destroy(); service = 'up';
}

const N = +process.argv[2] || 150;
for (let i = 1; i <= N; i++) await player(i);
check(`${N} players, ${steps} presses, ${looks} looks at the screen: what is shown is right and what starts is what is shown`, !problems.size, `${JSON.stringify(started)}`);
for (const [what, w] of problems) { console.log(`      ${what}: ${w}`); }
const every = Object.values(CATALOG).reduce((n, c) => n + c.MISSIONS.length, 0) + 3;
check('every mission of the three maps, the day\'s, the week\'s and the landing were looked at', N < 150 || seenKinds.size === every, `${seenKinds.size}/${every}`);
check('every kind of start was tried', N < 150 || Object.values(started).every((n) => n > 0), JSON.stringify(started));
// what the menu tells of a mission is the flight "Başla" builds a moment later (Nöbet drew another base: "Merzifon meydanında nöbettesin", and the flight stood at Çiğli)
{
  const other = []; for (const [map, c] of Object.entries(CATALOG)) for (const { id } of c.MISSIONS) for (let k = 0; k < 5; k++) { const [a, b] = [0, 1].map(() => { const m = c.buildMission(id); return JSON.stringify([m.brief, m.touchBrief, m.goal, m.start, m.night, m.weather, m.minutes]); }); if (a !== b) other.push(`${map} ${id}`); }
  check('a mission built for the menu and again for the flight is the same one', !other.length, [...new Set(other)].join(', '));
}
// the week's picks: every one of the pool can be shown and started
for (const e of WEEKLY_POOL) {
  const map = e.map || 'sf', c = e.mission ? CATALOG[map].buildMission(e.mission) : landingChallenges(map).find((x) => x.id === e.ff) || (await loadChallengeSet(map)).challenges.find((x) => x.id === e.ff);
  if (!c || !c.title || (e.ff && !e.spawn)) check(`the week's ${map} ${e.mission || e.ff} can be shown and started`, false);
}
const TR_RUNWAYS = json('../data/tr/runways.json'), TR = await loadMenuMissions('tr', TR_RUNWAYS);
check('Türkiye has scored missions: an entry', TR !== null);
// a phone has no rudder in the air: what the menu tells of Rize's cross wind is what the card before the flight tells
{
  const m = TR.buildMission('tr-rize-ruzgar'), told = [];
  for (const touch of [true, false]) {
    for (const n of [...document.body.children]) n.remove();
    W._l = []; document._l = []; timers.clear(); shared.modalOpen = 0; isNarrow = touch;
    const [root, brand, foot] = ['div', 'div', 'div'].map((n) => document.createElement(n)); root.className = 'gkm'; document.body.appendChild(root); root.appendChild(brand); root.appendChild(foot);
    const menu = mountMissions({ root, brand, foot, container: root, touch, catalog: TR, runways: TR_RUNWAYS, start() {} }); await settle();
    root.querySelector('.gkmm-entry .gkmm-eb').click(); await settle(); root.querySelectorAll('[data-id]').find((e) => e.dataset.id === m.id)?.click(); await settle();
    told.push(root.querySelector('.gkmm-det p')?.textContent); menu.destroy();
  }
  check('Rize on a phone: the menu asks for no rudder', m.touchBrief !== m.brief && told[0] === m.touchBrief && told[1] === m.brief, JSON.stringify(told));
}
void realTimeout;
console.log(failed ? `\n${failed} of ${count} failed` : `\nall ${count} passed`);
process.exit(failed ? 1 : 0);
