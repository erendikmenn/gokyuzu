// The way into a mission through the menu, as a player goes it.   node tools/missions/menu.mjs [--base http://localhost:5206/] [--out dir] [--map tr] [--device phone] days|list|<YYYYMMDD …>
//   days   every day of the year that has a mission of its own: the browser's clock stands on that day; the menu, "Günün görevi", Başla, the briefing
//   list   every card of the panel opened once: is its text cut off, is its button on the screen, how many are locked for a new player
// A picture of each; exit 1 when something is wrong.
import fs from 'node:fs';
import path from 'node:path';
import { launch } from '../perf/lib.mjs';
import { DEVICES, missed } from './fly.mjs';

const O = { base: 'http://localhost:5206/', out: 'missions-out', map: 'tr', device: 'desktop' }, what = [];
for (let i = 2; i < process.argv.length; i++) { const a = process.argv[i]; if (a.startsWith('--')) O[a.slice(2)] = process.argv[++i]; else what.push(a); }
fs.mkdirSync(O.out, { recursive: true });
const { loadMissionCatalog } = await import('../../src/missions/catalog.js'), cat = await loadMissionCatalog(O.map, JSON.parse(fs.readFileSync(new URL(`../../data/${O.map}/runways.json`, import.meta.url), 'utf8')));
const dev = DEVICES[O.device] || { width: 1280, height: 720, dpr: 1, q: '' }, tag = O.device === 'desktop' ? '' : `-${O.device}`; let bad = 0;

/** The menu, with the browser's clock on noon of a day in Türkiye (its own speed). */
async function menu(day) {
  const L = await launch({ ...dev, gl: 'light', settings: { tutorial: false } }), { page } = L;
  if (day) await page.addInitScript((to) => { const D = Date, off = to - D.now(); window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + off); } static now() { return D.now() + off; } }; }, Date.UTC(+day.slice(0, 4), +day.slice(4, 6) - 1, +day.slice(6), 9));
  await page.goto(`${O.base}?map=${O.map}&telemetry=0${dev.q}`, { waitUntil: 'load', timeout: 120000 });
  if (/just a moment|attention required|bir dakika/i.test(await page.title())) throw new Error('the site asks for a check (Cloudflare); not passed');
  await page.locator('.gkmm-eb.daily').waitFor({ state: 'visible', timeout: 120000 });
  await page.waitForTimeout(700); const ok = page.locator('.gkr-news button', { hasText: 'Tamam' }).first(); if (await ok.isVisible()) { await ok[dev.hasTouch ? 'tap' : 'click'](); await page.locator('.gkr-news').waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {}); }   // (what is new, read once)
  return L;
}
const hit = (page, sel) => (dev.hasTouch ? page.locator(sel).first().tap() : page.locator(sel).first().click());
const shot = (page, name) => page.screenshot({ path: path.join(O.out, `${name}${tag}.jpg`), type: 'jpeg', quality: 80 });
/** In the page: what of an element's texts does not fit. */
const cuts = (sel) => { const root = document.querySelector(sel), out = []; if (!root) return ['not there'];
  for (const e of root.querySelectorAll('*')) { const r = e.getBoundingClientRect(); if (!r.width || !e.textContent.trim() || e.children.length) continue; if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth && getComputedStyle(e).overflowX !== 'visible') out.push(e.textContent.slice(0, 50)); else if (r.right > innerWidth + 1 || r.left < -1) out.push(`beside the screen: ${e.textContent.slice(0, 40)}`); } return out; };

async function day(d) {
  const id = cat.dailyMissionId(d), m = cat.buildMission(id, d); let L;
  try {
    L = await menu(d); const { page } = L; await hit(page, '.gkmm-eb.daily'); await page.locator('.gkmm-det h3').waitFor({ state: 'visible' }); await page.waitForTimeout(300);
    const t = await page.evaluate(() => ({ title: document.querySelector('.gkmm-det h3').textContent, k: document.querySelector('.gkmm-det .k').textContent, card: document.querySelector('.gkmm-day').innerText.replace(/\n/g, ' · ') })), cut = await page.evaluate(cuts, '.gkmm-det'); await shot(page, `menu-${d}`);
    await hit(page, '.gkmm-go'); await page.waitForFunction(() => window.__game?.readyAt && document.querySelector('.gkq-back.on .gkq-card') && !document.querySelector('.gkl'), null, { timeout: 240000, polling: 200 }); await page.waitForTimeout(500);
    const b = await page.evaluate(() => ({ text: document.querySelector('.gkq-card').innerText, id: window.__game.mission.def?.id, day: window.__game.mission.def?.day })); await shot(page, `brief-${d}`);
    const p = []; if (t.title !== m.title) p.push(`the menu says "${t.title}", not "${m.title}"`); if (!b.text.includes(m.title)) p.push('the briefing is another mission\'s'); if (b.id && b.id !== id) p.push(`runs ${b.id}`); if (cut.length) p.push(`cut off: ${cut.join(' | ')}`); if (!b.text.includes('Günün görevi') && !/GÜNÜN GÖREVİ/.test(b.text)) p.push('the briefing does not say "Günün görevi"'); p.push(...Object.values(missed(L)).flat());
    if (p.length) bad++; console.log(`${p.length ? 'FAIL ' : 'PASS '} ${d} ${id}${m.tribute ? ' (tribute)' : ''}: ${t.card}${p.length ? ` · ${p.join(' · ')}` : ''}`);
  } catch (e) { bad++; console.log(`ERROR ${d} ${id}: ${String(e.message).split('\n')[0]}`); } finally { await L?.browser.close().catch(() => {}); }
}

async function cards() {
  const L = await menu(), { page } = L; await page.locator('.gkmm-eb').first()[dev.hasTouch ? 'tap' : 'click'](); await page.locator('.gkmm-grid').waitFor(); await page.waitForTimeout(600); await shot(page, 'menu-list');
  const ids = await page.evaluate(() => [...document.querySelectorAll('.gkmm-grid [data-id]')].map((c) => c.dataset.id)), odd = await page.evaluate(cuts, '.gkmm-list'); let locked = 0; const p = odd.map((t) => `list: ${t}`);
  if (ids.length !== cat.MISSIONS.length) p.push(`${ids.length} cards for ${cat.MISSIONS.length} missions`);
  for (const id of ids) {
    await hit(page, `.gkmm-grid [data-id="${id}"]`); await page.locator('.gkmm-det h3').waitFor({ state: 'visible' });
    const r = await page.evaluate(() => { const g = document.querySelector('.gkmm-go'), q = g.getBoundingClientRect(), s = document.querySelector('.gkmm-det').parentElement; return { title: document.querySelector('.gkmm-det h3').textContent, locked: g.disabled, seen: q.top >= 0 && q.bottom <= innerHeight + 1, scrolls: s.scrollHeight > s.clientHeight + 1 }; }), cut = await page.evaluate(cuts, '.gkmm-det');
    locked += r.locked; if (r.title !== cat.buildMission(id).title) p.push(`${id}: "${r.title}"`); if (!r.seen) p.push(`${id}: its button is not on the screen${r.scrolls ? ' (it scrolls)' : ''}`); for (const c of cut) p.push(`${id}: ${c}`);
    if (/eksik|baskent|orman/.test(id)) await shot(page, `menu-${id}`);
    if (await page.evaluate(() => document.querySelector('.gkmm').classList.contains('detail'))) await hit(page, '.gkmm-back');
  }
  p.push(...Object.values(missed(L)).flat()); await L.browser.close(); if (p.length) bad++;
  console.log(`${p.length ? 'FAIL ' : 'PASS '} ${O.device}: ${ids.length} cards, ${locked} locked for a new player${p.length ? `\n  ${p.slice(0, 40).join('\n  ')}` : ''}`);
}

const year = [...new Set(cat.MISSIONS.flatMap((m) => m.on || []))].sort().map((d) => (d >= '1224' ? '2026' : '2027') + d);
for (const w of what.length ? what : ['list', 'days']) { if (w === 'list') await cards(); else if (w === 'days') for (const d of year) await day(d); else await day(w); }
process.exit(bad ? 1 : 0);
