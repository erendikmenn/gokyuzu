#!/usr/bin/env node
// The load of the fighters as a player meets it: chosen in the menu, carried in the flight, read in the cockpit (F6). Every step ends as `ok` or `FAIL`.
//   node tools/qa/stores.mjs --base http://127.0.0.1:5512/ --out <results.jsonl> [--quality medium] [--from KJFK] [--only <regexp>] [--low]
// Windows: the installed browser in a window, waits while somebody uses the computer; --low / --high: the graphics card asked for.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { newSilentPage } from './silent-page.mjs';
import { GPU_ARGS, arg, sleep } from '../perf/lib.mjs';
import { free } from '../perf/win/free.mjs';

const WIN = process.platform === 'win32', base = arg('--base'), out = arg('--out'), quality = arg('--quality', 'medium'), from = arg('--from', 'KJFK'), only = arg('--only', '') && new RegExp(arg('--only'));
const shots = out.replace(/\.jsonl$/, '') + '-resim', card = process.argv.includes('--low') ? ['--force_low_power_gpu'] : process.argv.includes('--high') ? ['--force_high_performance_gpu'] : [];
fs.mkdirSync(shots, { recursive: true }); const home = new URL(base).origin, need = (ok, text) => { if (!ok) throw new Error(text); };

await free();
const b = await chromium.launch({ ...(WIN ? { channel: 'chrome', headless: false } : {}), args: [...GPU_ARGS, ...card] });
async function open() {
  const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } }); await ctx.route((u) => u.origin !== home && !['data:', 'blob:'].includes(u.protocol), (r) => r.abort());
  const p = await newSilentPage(ctx), W = { ctx, p, errors: [] };
  p.on('pageerror', (e) => W.errors.push(`[page] ${e.message}`)); p.on('dialog', (d) => (d.type() === 'beforeunload' ? d.accept() : d.dismiss()).catch(() => {}));
  p.on('console', (m) => { if (m.type() === 'error' && !/net::ERR_|status of 404/.test(m.text())) W.errors.push(m.text().slice(0, 300)); });
  p.on('response', (r) => { const u = new URL(r.url()).pathname; if (r.status() >= 400 && !/missions\/world\/catalog\.js$|^\/(cdn-cgi|renders)\/|^\/online$/.test(u)) W.errors.push(`${r.status()} ${u}`); });
  // (the card with the news lies over the aircraft on a second visit: seen; the pictures of the aircraft and the online service are not on this server)
  await p.addInitScript(() => {   // what the displays write: every text of the last moments, by canvas
    try { localStorage.setItem('gokyuzu.seen', '9999'); const k = 'gokyuzu.settings'; localStorage.setItem(k, JSON.stringify({ tutorial: false, muted: true, radio: 'off', ...JSON.parse(localStorage.getItem(k) || '{}') })); } catch { /* blocked */ }
    window.__said = []; for (const C of [window.CanvasRenderingContext2D, window.OffscreenCanvasRenderingContext2D]) if (C) { const f = C.prototype.fillText; C.prototype.fillText = function (s, ...a) { const l = window.__said; l.push([performance.now(), String(s)]); if (l.length > 6000) l.splice(0, 3000); return f.call(this, s, ...a); }; }
  });
  W.ready = () => p.waitForFunction(() => window.__game?.readyAt && window.__game.flight && !window.__game.standIn && !window.__game.upgrade, null, { timeout: 240000, polling: 200 });
  W.said = async (ms = 2500) => { const t = await p.evaluate(() => performance.now()); await sleep(ms); return p.evaluate((t) => [...new Set(window.__said.filter((x) => x[0] >= t).map((x) => x[1]))], t); };
  W.state = () => p.evaluate(() => { const g = window.__game, s = g.def.spec, o = g.stores; return { aircraft: g.def.id, load: s.load ? { mass: Math.round(s.load.mass), fuel: Math.round(s.load.fuel || 0), list: s.load.list.map((e) => `${e.station}:${e.name}×${e.count}`) } : null, typical: Math.round(s.mass.typical), mtow: s.mass.mtow, mass: Math.round(g.flight.mass || 0), hung: !!(o && o.gltf) }; });
  W.shot = (n) => p.screenshot({ path: path.join(shots, `${n}.jpg`), type: 'jpeg', quality: 85, timeout: 30000 }).catch(() => {});
  return W;
}
const url = (q = '') => `${base}?telemetry=0&quality=${quality}${q}`, direct = (a, q = '') => url(`&map=world&live=0&from=${from}&aircraft=${a}&livery=${q}`);
/** The menu with this aircraft in its standard paint, and the load's own page. */
async function menu(W, a) {
  await W.p.goto(url(), { waitUntil: 'load' }); await W.p.waitForSelector('.gkm-fly', { timeout: 90000 }); await W.p.click(`.gkm-card[data-id="${a}"]`);
  await sleep(1500); const std = W.p.locator('[role=radiogroup][aria-label="Boya"] button', { hasText: 'Standart' }); if (await std.count()) await std.first().click(); await sleep(300);
}
const row = (W) => W.p.locator('[data-set=stores] button'), rowText = async (W) => (await row(W).textContent()).replace(/\s*›$/, '');
const dialog = async (W) => { await row(W).click(); const d = W.p.locator('dialog.gkld'); await d.waitFor({ timeout: 20000 }); return d; };
const pick = (d, station) => d.locator('label.st', { has: d.page().locator(`b:text-is("${station}")`) }).locator('select');
const fly = async (W) => { await W.p.click('.gkm-fly'); await W.ready(); };
const cockpit = async (W) => { await W.p.evaluate(() => { const g = window.__game; g.cameraRig.setMode('cockpit'); if (g.loadCockpit) { const l = g.loadCockpit; g.loadCockpit = null; l(); } }); await W.p.waitForFunction(() => window.__game.rig?.cockpitReady && window.__game.displays.length, null, { timeout: 60000, polling: 200 }); await sleep(2500); };

const T = {};
for (const [a, preset, name] of [['f16', 'mk82', 'Mk 82'], ['f4', 'hava', 'Hava-hava'], ['kaan', 'kgk82', 'KGK-82']]) {
  T[`${a}: hazır yük menüden kokpite`] = async (W) => {
    await menu(W, a); const bare = await rowText(W), d = await dialog(W); await d.getByRole('button', { name, exact: true }).click(); const sum = await d.locator('.gkld-sum').textContent(); await W.shot(`${a}-secim`);
    await d.getByRole('button', { name: 'Tak', exact: true }).click(); await sleep(300); const now = await rowText(W); need(now === name, `the row says "${now}"`);
    await fly(W); await W.p.waitForFunction(() => window.__game.stores?.gltf, null, { timeout: 60000 }); const s = await W.state(); need(s.load && s.load.list.length && s.typical <= s.mtow, `load in flight: ${JSON.stringify(s)}`); await sleep(1500); await W.shot(`${a}-disaridan`);
    await cockpit(W); const map = await W.said(); need(!map.some((t) => /^STORES \d/.test(t)), 'the stores page is there before F6'); await W.shot(`${a}-harita`);
    await W.p.keyboard.press('F6'); await sleep(500); const page = await W.said(); await W.shot(`${a}-f6`); const wide = a === 'kaan', want = `${Math.round(s.load.mass / 10) * 10} KG`;   // (KAAN's one wide display: its engines give way, and there is no gross weight)
    const kg = wide ? page.find((t) => t === want) && `STORES ${want}` : page.find((t) => /^STORES \d/.test(t)), gw = wide ? (page.some((t) => /^MOT/.test(t)) ? '' : 'motorların yerinde') : page.find((t) => /^GW \d/.test(t));
    need(kg && gw, `no stores page after F6: ${page.slice(0, 12).join(' | ')}`); need(Math.abs(parseInt(kg.slice(7)) - s.load.mass) <= 10, `${kg}, the flight has ${s.load.mass}`); for (const e of s.load.list) need(page.includes(e.split(':')[0]), `station ${e} is not on the page`);
    await W.p.keyboard.press('F6'); await sleep(500); const back = await W.said(); need(wide ? back.some((t) => /^MOT/.test(t)) : !back.some((t) => /^STORES \d/.test(t)), 'the page stays after the second F6'); return `${bare} → ${name}; ${sum}; ${kg}, ${gw}; ${s.load.list.length} stations`;
  };
}
T['askı başına seçim, iki kanat aynı'] = async (W) => { await menu(W, 'f16'); const d = await dialog(W); await d.getByRole('button', { name: 'Temiz', exact: true }).click(); await pick(d, '3').selectOption('som'); need(await pick(d, '7').inputValue() === 'som', 'the other wing does not follow'); await d.getByRole('button', { name: 'Tak', exact: true }).click(); await sleep(300); const t = await rowText(W); need(t === 'Kendi seçimim', t); await fly(W); const s = await W.state(); need(s.load?.list.length === 2, JSON.stringify(s)); return s.load.list.join(', '); };
T['tek kanat: uyarı ve uçuş'] = async (W) => { await menu(W, 'f16'); const d = await dialog(W); await d.getByRole('button', { name: 'Temiz', exact: true }).click(); await d.locator('.gkld-same input').uncheck(); await pick(d, '3').selectOption('mk84'); need(await pick(d, '7').inputValue() === '', 'both wings'); const w = await d.locator('.gkld-warn').textContent(); need(/Tek yana/.test(w), `warning: ${w}`); await d.getByRole('button', { name: 'Tak', exact: true }).click(); await fly(W); const s = await W.state(); need(s.load?.list.length === 1, JSON.stringify(s)); return w; };
T['fazla ağır yük alınmıyor'] = async (W) => { await menu(W, 'f4'); const d = await dialog(W); await d.getByRole('button', { name: 'Hava-hava', exact: true }).click(); await pick(d, '2').selectOption('hgk84'); const w = await d.locator('.gkld-warn').textContent(), off = await d.getByRole('button', { name: 'Tak', exact: true }).isDisabled(); await W.shot('f4-agir'); need(off && /fazla/.test(w), `${w}, Tak ${off ? 'kapalı' : 'açık'}`); await d.getByRole('button', { name: 'Vazgeç', exact: true }).click(); await sleep(300); return `${w}; sonra: ${await rowText(W)}`; };
T['Vazgeç ve Esc değiştirmiyor'] = async (W) => { await menu(W, 'f16'); const a = await rowText(W); let d = await dialog(W); await d.getByRole('button', { name: 'SOM', exact: true }).click(); await d.getByRole('button', { name: 'Vazgeç', exact: true }).click(); await sleep(300); need(await rowText(W) === a, 'Vazgeç'); d = await dialog(W); await d.getByRole('button', { name: 'SOM', exact: true }).click(); await W.p.keyboard.press('Escape'); await sleep(300); need(await rowText(W) === a && await W.p.locator('.gkm-fly').isVisible(), 'Esc'); return a; };
T['seçim uçağa göre saklanıyor'] = async (W) => { await menu(W, 'f16'); let d = await dialog(W); await d.getByRole('button', { name: 'GBU-12', exact: true }).click(); await d.getByRole('button', { name: 'Tak', exact: true }).click(); await menu(W, 'f16'); await sleep(1500); const a = await rowText(W); await W.p.click('.gkm-card[data-id="kaan"]'); await sleep(1500); const k = await rowText(W); need(a === 'GBU-12' && k === 'Temiz', `${a} / ${k}`); return `f16 ${a}, kaan ${k}`; };
T['gösteri boyasında takılmıyor'] = async (W) => { await W.p.goto(url(), { waitUntil: 'load' }); await W.p.waitForSelector('.gkm-fly', { timeout: 90000 }); await W.p.click('.gkm-card[data-id="f16"]'); await sleep(2000); const solo = W.p.locator('[role=radiogroup][aria-label="Boya"] button', { hasText: /solot/i }); need(await solo.count(), 'no display paint in this menu'); await solo.first().click(); await sleep(400); const t = await row(W).textContent(), off = await row(W).isDisabled(); need(off, t); return t; };
T['bağlantıdan yük, yanlış yük yok sayılıyor'] = async (W) => { await W.p.goto(direct('f16', '&stores=1:aim120c,9:aim120c'), { waitUntil: 'commit' }); await W.ready(); const a = await W.state(); need(a.load?.list.length === 2, JSON.stringify(a)); await W.p.goto(direct('f16', '&stores=3:nothing'), { waitUntil: 'commit' }); await W.ready(); const c = await W.state(); need(!c.load, JSON.stringify(c)); return a.load.list.join(', '); };
T['boş uçakta F6 bir şey açmıyor, model inmiyor'] = async (W) => { const got = []; W.p.on('request', (r) => { if (/stores\.glb/.test(r.url())) got.push(r.url()); }); await W.p.goto(direct('f16'), { waitUntil: 'commit' }); await W.ready(); await cockpit(W); await W.p.keyboard.press('F6'); await sleep(500); const t = await W.said(); need(!t.some((x) => /^(STORES \d|NO STORES)/.test(x)), 'a page came'); need(!got.length, 'stores.glb was fetched'); return 'ok'; };
T['Tekrar dene sonrası yük duruyor'] = async (W) => {   // (the aircraft's files do not come: the error screen, and from there into the same flight)
  await menu(W, 'f16'); const d = await dialog(W); await d.getByRole('button', { name: 'Mk 82', exact: true }).click(); await d.getByRole('button', { name: 'Tak', exact: true }).click(); await sleep(300);
  const deaf = (u) => /\/aircraft\/f16\/.*\.glb$/.test(u.pathname), no = (r) => r.abort('connectionfailed'); await W.p.route(deaf, no); await W.p.click('.gkm-fly');
  const again = W.p.getByRole('button', { name: 'Tekrar dene' }); await again.waitFor({ timeout: 180000 }); await W.shot('tekrar-dene'); await W.p.unroute(deaf, no); const by = await again.click({ timeout: 3000 }).then(() => 'düğmeyle', () => 'kendiliğinden');
  await W.p.waitForURL(/[?&]stores=/, { timeout: 30000 }); await W.ready(); await W.p.waitForFunction(() => window.__game.stores?.gltf, null, { timeout: 60000 }); const s = await W.state(); need(s.load?.list.length, JSON.stringify(s)); W.errors = W.errors.filter((e) => !/start failed|Failed to fetch|connection/i.test(e)); await W.shot('tekrar-dene-sonra'); return `${by}; ${s.load.list.join(', ')}; ${new URL(W.p.url()).searchParams.get('stores')}`;
};
T['F6 yirmi kez, kare süresi'] = async (W) => { await W.p.goto(direct('f16', '&stores=mk82'), { waitUntil: 'commit' }); await W.ready(); await cockpit(W); await sleep(6000); const run = (keys) => W.p.evaluate((ms) => new Promise((r) => { const d = []; let a = performance.now(); const t0 = a, f = (t) => { d.push(t - a); a = t; if (t - t0 < ms) requestAnimationFrame(f); else { d.sort((x, y) => x - y); r({ fps: Math.round(1000 * d.length / ms), max: Math.round(d.at(-1)), over50: d.filter((x) => x > 50).length }); } }; requestAnimationFrame(f); }), 8000).then(async (r) => { await keys; return r; }); const a = await run(null), k = (async () => { for (let i = 0; i < 20; i++) { await W.p.keyboard.press('F6'); await sleep(350); } })(), c = await run(k); return `önce ${a.fps} fps en uzun ${a.max} ms, basarken ${c.fps} fps en uzun ${c.max} ms, >50: ${a.over50} → ${c.over50}`; };
T['gece: takılı yük görünüyor'] = async (W) => { await W.p.goto(direct('f16', '&stores=hgk84&night=1'), { waitUntil: 'commit' }); await W.ready(); await W.p.waitForFunction(() => window.__game.stores?.gltf, null, { timeout: 60000 }); await sleep(3000); await W.shot('f16-gece'); await cockpit(W); await W.p.keyboard.press('F6'); await sleep(1500); await W.shot('f16-gece-f6'); return 'pictures'; };

let bad = 0;
for (const [n, f] of Object.entries(T)) {
  if (only && !only.test(n)) continue; await free(); const W = await open(), t0 = Date.now(); let r;
  try { const text = await f(W); need(!W.errors.length, `errors: ${W.errors.slice(0, 4).join(' | ')}`); r = { ok: true, text }; } catch (e) { r = { ok: false, text: String(e.message || e).slice(0, 600), errors: W.errors.slice(0, 6) }; await W.shot('HATA-' + n.replace(/[^\p{L}\d]+/gu, '-')); bad++; }
  fs.appendFileSync(out, JSON.stringify({ name: n, ...r, secs: Math.round((Date.now() - t0) / 1000) }) + '\n'); console.log(r.ok ? 'ok  ' : 'FAIL', n, '·', r.text); await W.ctx.close().catch(() => {});
}
await b.close(); console.log(bad ? `${bad} failed` : 'all ok'); process.exit(bad ? 1 : 0);
