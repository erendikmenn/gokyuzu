// Flies missions in the real game: a headless Chrome opens ?map=tr&mission=<id>, presses "Başla" with the mouse, and the test pilot (pilot.js) flies
// with a player's own inputs (gamepad, keys or fingers on the screen) until the result card. Never by moving the aircraft.
//
//   node tools/serve.mjs 5206 --loopback &
//   node tools/missions/fly.mjs --base http://localhost:5206/ --out <dir> [id …]      every mission of the map, good and clumsy
//     --map tr|ist|sf  --skill good|clumsy|idle (idle: "Başla" and then hands off)  --hands pad|keys|touch  --seed 1  --day 20270318  --quality low|medium|high|ultra  --rate 2 (1 = the real clock)
//     --device phone|phone-land|tablet  --net slow4g  --night  --query '&view=cockpit'  --limit 900 (s of the game's clock; else 900, or a minute more than the mission's own; idle: that, or 420)  --no-cost  --headed
//     --beside                                     comes down right beside the one on the ground first, under the blades: is he told, and does it go on after that
//     --approach 0|<km>                            in the landing step the autopilot is switched off and "İnişe geç" clicked (at once, or that near the runway), then the sticks are let go: which runway does it land on
//     --seen '<said>=<name>;…'                     a picture when the game says that (a regular expression; '<said>@2=<name>': only in the step 2, counted from 0; '<90@2=<name>': 90 m from its mark)
//     --view cockpit                               into the cockpit after "Başla", with the player's key or button
//     --do retry:10 | pause | menu | lose           what else happens on the way (scenes below)
// How long a text is on the screen, and what it covers meanwhile, only --rate 1 tells: messages go away by the real clock.
// Per run <dir>/<id>-<skill>.json and pictures (brief, start, middle, each objective, end, card); <dir>/tablo.md over all of them.
// The clock: with --rate the game's time advances 1/30 s (rate 2 at 60 pictures a second) per drawn frame, so the flight does not depend on how busy the
// computer is; frame times are then the CPU time of each frame, and cost() compares drawing with and without the mission's own things.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, NETWORKS, sleep } from '../perf/lib.mjs';
import { runwayEnds } from '../../src/flight/fixedwing-autopilot.js';
import { lulls } from './table.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../..'), read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const av = process.argv.slice(2), VAL = new Set(['base', 'out', 'map', 'skill', 'hands', 'seed', 'day', 'quality', 'rate', 'device', 'net', 'query', 'limit', 'do', 'width', 'height', 'pr', 'view', 'approach', 'seen', 'tag']);
const O = { base: 'http://localhost:5206/', out: 'missions-out', map: 'tr', quality: 'high', rate: '2', seed: '1', width: '1280', height: '720' }, ids = [];
for (let i = 0; i < av.length; i++) { const k = av[i].replace(/^--/, ''); if (!av[i].startsWith('--')) ids.push(av[i]); else if (VAL.has(k)) O[k] = av[++i]; else O[k] = true; }

/** The pilot as one plain script: the modules without their exports, then page.js. */
export function pilotScript(cfg) {
  const strip = (f) => read(`tools/missions/${f}`).replace(/^export /gm, '');
  const mods = [['pilot.js', 'createPilot, curve, wrap, bearing'], ['hands.js', 'createHands'], ['look.js', 'createLook'], ['systems.js', 'addSystems']];
  return `window.__FLY_CFG = ${JSON.stringify(cfg)}; window.__pilot = {};\n${mods.map(([f, names]) => `{ ${strip(f)}\n Object.assign(window.__pilot, { ${names} }); }`).join('\n')}\n${read('tools/missions/page.js')}`;
}
export function endsFor(map) {
  const e = runwayEnds(JSON.parse(read(`data/${map}/runways.json`)));
  return e.map((x) => ({ name: x.name, x: x.x, z: x.z, dx: x.dx, dz: x.dz, course: x.course, elevation: x.elevation, length: x.length, gsTan: x.gsTan, landing: x.landing }));
}
export const DEVICES = {
  phone: { width: 390, height: 844, dpr: 2, hasTouch: true, isMobile: true, q: '&device=phone&touch=1' },
  'phone-land': { width: 844, height: 390, dpr: 2, hasTouch: true, isMobile: true, q: '&device=phone&touch=1' },
  tablet: { width: 1180, height: 820, dpr: 1.5, hasTouch: true, isMobile: true, q: '&device=tablet&touch=1' },
};
/** What went wrong in a page, each named once: { errors in the console, http: downloads that failed } (the console's own line about a download has no address).
 *  The aircraft's small pictures are made when the game is built: a plain checkout on this computer has none. */
export function missed(L) {
  const http = [...L.log.http, ...(L.failed || [])].filter((x) => !HARMLESS.test(x) && !/(localhost.*| )\/renders\/aircraft\/[^/]+\/thumb\.jpg/.test(x));
  return { errors: [...new Set(L.log.errors.filter((x) => !/^Failed to load resource/.test(x)))].slice(0, 30), http: [...new Set(http)].slice(0, 30) };
}
const HARMLESS = /favicon|\/_e\b|\/api\/|telemetry|beacon/i;

/** One browser page with the pilot in it, at the mission's briefing. */
export async function openMission(id, o = {}) {
  const dev = DEVICES[o.device] || { width: +(o.width || 1280), height: +(o.height || 720), dpr: 1, q: '' }, rate = +(o.rate ?? 2);
  const L = await launch({ ...dev, gl: 'light', network: o.net ? NETWORKS[o.net] : null, uncapped: rate !== 1, settings: { tutorial: false } });
  const { page } = L; L.failed = []; L.late = [];
  page.on('pageerror', (e) => { const i = L.log.errors.findIndex((x) => x === `[pageerror] ${e.message}`), at = String(e.stack || '').split('\n').slice(1, 4).map((l) => l.trim().replace(/\(?https?:\/\/[^/]+/, '(')).join(' '), t = `[pageerror] ${e.message} ${at}`; if (i >= 0) L.log.errors[i] = t; else L.log.errors.push(t); });      // (with where it happened)
  page.on('requestfailed', (r) => { if (!HARMLESS.test(r.url()) && !/ABORTED/.test(r.failure()?.errorText || '')) L.failed.push(`${r.failure()?.errorText} ${new URL(r.url()).pathname}`); });
  L.models = new Set(); page.on('request', (r) => { const m = /\/assets\/((?:aircraft|missions\/air|refuel)\/[^?]+\.(?:glb|ktx2))/.exec(r.url()); if (m) L.models.add(m[1]); });      // (which aircraft in which paint)
  page.on('request', (r) => { if (L.flying && !HARMLESS.test(r.url())) { const p = new URL(r.url()).pathname; if (!/terrain|city|imagery|trees|roads|\/map\//.test(p)) L.late.push(p); } });
  if (o.before) await o.before(page);   // (a probe's own routes)
  await page.addInitScript(pilotScript({ dt: rate === 1 ? 0 : 1 / 30 }));
  const q = new URLSearchParams({ map: o.map || 'tr', mission: id, telemetry: '0' });
  if (o.quality) q.set('quality', o.quality); if (o.pr) q.set('pr', o.pr); if (o.day) q.set('daily', o.day); if (o.night) q.set('night', '1');
  L.url = `${o.base}?${q}${dev.q}${o.query || ''}`; const t0 = Date.now();
  await page.goto(L.url, { waitUntil: 'load', timeout: 120000 });
  const first = await page.title(); if (/just a moment|attention required|bir dakika/i.test(first)) throw new Error(`the site asks for a check (Cloudflare): "${first}"; not passed`);
  await page.waitForFunction(() => window.__game?.readyAt && window.__game.mission && window.__fly?.now().phase, null, { timeout: o.net ? 600000 : 240000, polling: 200 });
  L.loadSec = +((Date.now() - t0) / 1000).toFixed(1);
  await page.waitForFunction(() => !document.querySelector('.gkl'), null, { timeout: 30000, polling: 100 }).catch(() => {});      // (the loading screen has faded)
  L.shot = async (name) => { try { await page.screenshot({ path: path.join(o.out, `${name}.jpg`), type: 'jpeg', quality: 78, timeout: 60000 }); return `${name}.jpg`; } catch (e) { return `(${e.message.split('\n')[0]})`; } };
  L.now = () => page.evaluate(() => window.__fly.now());
  /** A button of the card that is open, pressed where it is with the mouse (a finger on a phone). */
  L.press = async (label) => {
    const b = page.locator('.gkq-back.on .gkq-card button', { hasText: label }).first(); await b.waitFor({ state: 'visible', timeout: 20000 });
    const r = await b.boundingBox(), v = page.viewportSize(); if (r && (r.y + r.height > v.height + 1 || r.y < -1)) await b.scrollIntoViewIfNeeded();
    if (dev.hasTouch) await b.tap(); else await b.click();
  };
  L.start = (p) => page.evaluate((p) => window.__fly.start(p), p);
  return L;
}

/** The telephone turned on its side (or upright): is the screen that asks for it gone (or there)? */
async function turn(L, side) {
  const { width: w, height: h } = L.page.viewportSize(), [a, b] = [Math.min(w, h), Math.max(w, h)]; await L.page.setViewportSize(side ? { width: b, height: a } : { width: a, height: b });
  return L.page.waitForFunction((side) => { const e = [...document.querySelectorAll('h2')].find((x) => /yan çevir/.test(x.textContent)), r = e?.getBoundingClientRect(), on = !!r?.width && getComputedStyle(e.parentElement).visibility !== 'hidden' && +getComputedStyle(e.parentElement).opacity > 0.05; return on !== side; }, side, { timeout: 8000, polling: 100 }).then(() => true, () => false);
}

/** Until the card with the result (or a tribute's sentence) stands there. each(state): called about four times a second. */
export async function untilCard(L, { limit = 900, each = null, real = 1500 } = {}) {
  const t0 = Date.now(); let s, stuck = 0, last = -1;
  for (;;) {
    s = await L.now();
    if (s.phase === 'result' && s.card) return s;
    if (each) await each(s);
    if (s.t > limit) return { ...s, gaveUp: `still flying after ${limit} s` };
    if (s.phase === 'run' && !s.paused) { stuck = s.t === last ? stuck + 1 : 0; last = s.t; if (stuck > 240) return { ...s, gaveUp: 'the clock stands still' }; }
    if ((Date.now() - t0) / 1000 > real) return { ...s, gaveUp: `${real} s of real time over` };
    await sleep(250);
  }
}

export async function flyMission(id, o) {
  const skill = o.skill || 'good', hands = o.hands || (skill === 'idle' ? 'none' : DEVICES[o.device] ? 'touch' : skill === 'good' ? 'pad' : 'keys'), name = `${id}-${skill}${tagOf(o)}`;
  const R = { id, skill, hands, seed: +o.seed, day: o.day || null, quality: o.quality, device: o.device || 'desktop', rate: +o.rate, shots: [], cost: [], when: new Date().toISOString() };
  let L;
  try {
    L = await openMission(id, o); const { page } = L;
    R.build = await page.evaluate(() => fetch('build.json').then((r) => (r.ok ? r.json() : null)).then((b) => b?.commit || null).catch(() => null));      // (a site may be renewed between two flights)
    R.loadSec = L.loadSec; let s = await L.now(); R.brief = s.card; R.shots.push(await L.shot(`${name}-0-brief`));
    R.card0 = await page.evaluate(cardFit);
    if (o.device === 'phone') { if (!await turn(L, true)) R.turn = 'turned on its side, the telephone still asks to be turned'; R.shots.push(await L.shot(`${name}-0-turned`)); R.card0 = await page.evaluate(cardFit); }
    await L.press('Başla'); L.flying = true; await L.start({ skill, hands, seed: +o.seed, ends: endsFor(o.map || 'tr'), beside: !!o.beside, approach: o.approach == null ? null : +o.approach });
    await page.waitForFunction(() => window.__fly.now().phase !== 'brief', null, { timeout: 20000 });
    if (o.view === 'cockpit') R.view = await cockpit(L, !!DEVICES[o.device]);
    await sleep(600); R.shots.push(await L.shot(`${name}-1-start`));
    let cur = 0, mid = false, costs = 0, n = s.n || 1; const field = new Set(), seen = String(o.seen || '').split(';').filter(Boolean).map((x) => { const [, re, at, as] = x.match(/^(.*?)(?:@(\d+))?=(.*)$/); return { re: /^<\d+$/.test(re) ? null : new RegExp(re), m: +re.slice(1), at: at == null ? null : +at, as }; });
    const limit = +o.limit || (skill === 'idle' ? (s.limit ? s.limit + 60 : 420) : Math.max(900, (s.limit || 0) + 60));      // (hands off in a mission without a limit: it may stand on the runway for ever)
    s = await untilCard(L, { limit, real: Math.max(1500, limit), each: async (s) => {
      if (s.phase !== 'run') return;
      for (const q of seen) if (!q.done && (q.at == null || q.at === s.cur) && (q.re ? q.re.test(s.said || '') : s.to != null && s.to < q.m)) { q.done = true; R.shots.push(await L.shot(`${name}-${q.as}`)); }
      if (o.approach != null && !R.pressed && s.lands && !s.app && (!+o.approach || s.toAsked < o.approach * 1000)) {
        const b = page.locator('.gka-btn.on', { hasText: 'İNİŞE GEÇ' }).first();
        if (await b.isVisible().catch(() => false)) { await b.click({ timeout: 3000 }).then(() => { R.pressed = { t: s.t, at: s.at, km: s.toAsked && Math.round(s.toAsked / 1000) }; }, () => {}); await sleep(400); R.shots.push(await L.shot(`${name}-2-approach`)); }
      }
      if (s.cur !== cur) { cur = s.cur; R.shots.push(await L.shot(`${name}-2-obj${cur}`)); if (!o['no-cost']) R.cost.push(await page.evaluate(() => window.__fly.cost())); }
      if (o.device === 'phone' && !R.turned && s.t > 12) {      // upright once in the middle of the flight: it stops, and goes on when turned back
        await turn(L, false); await sleep(500); const a = await L.now(); await sleep(1200); const b = await L.now(); const back = await turn(L, true); R.turned = { stood: b.t - a.t < 0.05, back };
        if (!R.turned.stood || !back) R.turn = R.turned.stood ? 'does not come back when turned back' : 'flies on behind "Telefonu yan çevir"';
      }
      for (const m of [3000, 1000]) if (s.toField && s.toField < m && !field.has(m)) { field.add(m); if (s.toField > m - 700) R.shots.push(await L.shot(`${name}-3-field${m}`)); }      // (is the runway to be seen: snow, night, rain)
      if (!mid && s.t > 25 && (s.cur >= n / 2 || s.t > 45)) { mid = true; R.shots.push(await L.shot(`${name}-3-mid`)); }
      if (!o['no-cost'] && s.t > 8 + costs * 40 && costs < 5) { costs++; R.cost.push(await page.evaluate(() => window.__fly.cost())); }
    } });
    await sleep(s.tribute ? 4200 : 400); R.shots.push(await L.shot(`${name}-4-card`)); s = { ...await L.now(), gaveUp: s.gaveUp };   // (a commemorative card comes up slowly)
    R.card1 = await page.evaluate(cardFit);
    Object.assign(R, { result: s.result, tribute: s.tribute, card: s.card, gaveUp: s.gaveUp || null, notes: s.notes, missing: s.missing, last: { t: s.t, at: s.at, kt: s.kt, reason: s.reason } }, await page.evaluate(() => window.__fly.report()));
    R.hud = await page.evaluate(() => document.querySelector('.gkq-strip')?.innerText || null);
  } catch (e) { R.error = String(e.stack || e).split('\n').slice(0, 4).join(' | '); if (L) R.shots.push(await L.shot(`${name}-error`)); }
  if (L) { Object.assign(R, missed(L)); R.warnings = [...new Set(L.log.warnings)].slice(0, 12); R.late = [...new Set(L.late)].slice(0, 40); R.models = [...L.models]; await L.browser.close().catch(() => {}); }
  fs.writeFileSync(path.join(o.out, `${name}.json`), JSON.stringify(R));
  return R;
}

/** Into the cockpit as a player goes there: the key T, on a telephone the button KOKPİT. */
async function cockpit(L, touch) {
  if (touch) await L.page.getByText('KOKPİT', { exact: true }).first().tap({ timeout: 8000 }).catch(() => {}); else await L.page.keyboard.press('KeyT');
  return L.page.waitForFunction(() => /Kokpit/.test(document.querySelector('.gkc button.on')?.textContent || ''), null, { timeout: 6000, polling: 100 }).then(() => 'cockpit', () => 'not seen in the cockpit');
}

/** What sets a run apart from the plain one, in its files' names: telephone, night, quality, line, day, hands; or a tag of one's own. */
export const tagOf = (o) => (o.tag ? [o.tag] : [o.device !== 'desktop' && o.device, o.night && 'night', o.quality !== 'high' && o.quality, o.net, o.day, o.hands, o.view, o.beside && 'beside']).filter((v) => v && v !== true).map((v) => `-${v}`).join('');

/** In the page: does the open card fit the screen, is any of its texts cut off? */
export function cardFit() {
  const c = document.querySelector('.gkq-back.on .gkq-card'); if (!c) return null;
  const r = c.getBoundingClientRect(), cut = [];
  for (const e of c.querySelectorAll('*')) { if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible' && e.clientWidth) cut.push(`${e.className || e.tagName}: ${e.textContent.slice(0, 40)}`); const q = e.getBoundingClientRect(); if (q.width && (q.left < -1 || q.right > innerWidth + 1)) cut.push(`beside the screen: ${e.textContent.slice(0, 40)}`); }
  const b = [...c.querySelectorAll('button')].map((x) => { const q = x.getBoundingClientRect(); return { t: x.textContent, in: q.top >= 0 && q.bottom <= innerHeight + 1, h: Math.round(q.height) }; });
  return { w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top), bottom: Math.round(r.bottom), screen: [innerWidth, innerHeight], scrolls: c.scrollHeight > c.clientHeight + 1, cut: cut.slice(0, 6), buttons: b };
}

/** A mission flown to its end with an error in the console, or with something lying over the picture, is not a success. */
export const faults = (R) => [R.errors?.length && `${R.errors.length} console errors`, ...Object.entries(R.over || {}).map(([k, v]) => `${k} over the picture ${Math.round(v.from)}–${Math.round(v.to)} s${v.blur ? ', blurs it' : ''}`), /not seen/.test(R.view || '') && R.view].filter(Boolean).join('; ');

export const line = (R) => `${R.error ? 'ERROR' : R.gaveUp ? 'STUCK' : R.tribute ? (faults(R) ? 'FAULT' : 'ENDED') : R.result?.ok ? (faults(R) ? 'FAULT' : 'PASS ') : 'FAIL '} ${R.id} ${R.skill} (${R.hands}${R.device !== 'desktop' ? `, ${R.device}` : ''}): ${R.error || R.gaveUp || (R.tribute ? R.card : `${R.result?.stars}★ ${R.result?.score} in ${R.result?.time?.toFixed?.(1)} s${R.result?.ok ? '' : ` — ${R.result?.reason}`}`)}`
  + (R.frames ? ` · CPU ${R.frames.cpu.med}/${R.frames.cpu.p99}/${R.frames.cpu.max} ms, mission ${R.mission.cpu} (max ${R.mission.max}) · >50 ms: ${R.frames.over50} · compiles ${R.frames.links}` : '')
  + (R.cost?.length ? ` · draw +${Math.max(...R.cost.filter(Boolean).map((c) => c.with - c.without)).toFixed(2)} ms` : '') + (faults(R) ? ` · ${faults(R)}` : '') + (R.http?.length ? ` · ${R.http.length} failed downloads` : '') + (lulls(R)?.length ? ` · nothing happens for ${lulls(R).slice(0, 3).map((g) => `${Math.round(g.s)} s (${Math.round(g.from)}–${Math.round(g.to)})`).join(', ')}` : '') + (R.turn ? ` · ${R.turn}` : R.turned ? ' · turned upright and back' : '') + (R.notes?.length ? ` · ${R.notes.join('; ')}` : '')
  + (Object.keys(R.strip || {}).length ? ` · strip: ${Object.entries(R.strip).map(([t, v]) => `"${t}" ${v.lines} lines${v.over || v.out ? ', runs over' : ''}`).join(', ')}` : '')
  + (Object.keys(R.clash || {}).length ? ` · written over each other${R.rate !== 1 ? ' (hurried clock, see --rate 1)' : ''}: ${Object.entries(R.clash).map(([k, v]) => `${k} (${v.n}×, ${v.px} px, ${Math.round(v.from)}–${Math.round(v.to)} s${v.real != null ? `, really ${v.real} s` : ''})`).slice(0, 4).join('; ')}` : '');

// (a function of its own, not awaited here: scenes.mjs imports this file, and would wait for it for ever)
async function main() {
  fs.mkdirSync(O.out, { recursive: true });
  let list = ids;
  if (!ids.length || ids.some((i) => !/^[a-z]+-/.test(i))) {
    const { loadMissionCatalog } = await import('../../src/missions/catalog.js'), cat = await loadMissionCatalog(O.map, JSON.parse(read(`data/${O.map}/runways.json`)));
    list = cat.MISSIONS.map((m) => m.id).filter((id) => !ids.length || ids.some((i) => id.includes(i)));
  }
  let bad = 0; const scenes = O.do ? await import('./scenes.mjs') : null;
  for (const id of list) for (const skill of O.skill ? [O.skill] : ['good', 'clumsy']) {
    const R = scenes ? await scenes.play(String(O.do), id, { ...O, skill }) : await flyMission(id, { ...O, skill });
    if (R.error || R.gaveUp || R.turn || (!R.tribute && !scenes && skill !== 'idle' && !R.result?.ok) || faults(R) || R.http?.length) bad++;
    console.log(R.line || line(R));
  }
  const { table } = await import('./table.mjs'); fs.writeFileSync(path.join(O.out, 'tablo.md'), table(O.out));
  process.exit(bad ? 1 : 0);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e); process.exit(2); });
