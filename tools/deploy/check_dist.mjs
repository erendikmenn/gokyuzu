#!/usr/bin/env node
// Loads the game from a publish-build server and lists every HTTP >= 400 response per aircraft/spawn.
// Usage: node tools/deploy/check_dist.mjs [baseUrl] [--ist] [--part i/n]   (default http://localhost:5190/, served by
// `node tools/serve.mjs 5190 --root dist`; --part 1/3, 2/3, 3/3: three processes share the cases; --ist adds İstanbul flights, whose
// map is chosen by its spawn ids: src/maps/index.js)
import { chromium } from 'playwright';
import { newSilentPage } from '../qa/silent-page.mjs';
import { AIRCRAFT } from '../../src/aircraft/registry.js';
const base = process.argv.slice(2).find((a) => !a.startsWith('--')) || 'http://localhost:5190/';
const cases = [['f16', 'KNGZ-24'], ['f22', 'AIR-GGB'], ['a320neo', 'KSFO-28R'], ['b737', 'AIR-SFO-FINAL'], ['uh60', 'AIR-CITY'], ['a320neo', 'KOAK-30'], ['nf5', 'KNGZ-24'], ['f4', 'KNGZ-24']];
// the worker host and the WASM flight core from the build's own js/ (content-hashed): both fall back silently (a console
// warning), so these cases assert that they ran (a --no-wasm build: pass --no-fdm, the worker case then expects JS)
const fdmCases = process.argv.includes('--no-fdm') ? [['uh60', 'KNGZ-24', '&sim=worker', { fdm: 'js', sim: 'worker' }]]
  : [['uh60', 'KNGZ-24', '&sim=worker&fdm=wasm', { fdm: 'wasm', sim: 'worker' }], ['f16', 'KNGZ-24', '&fdm=wasm', { fdm: 'wasm', sim: 'thread' }]];
cases.push(...fdmCases);
for (const ac of ['kaan', 'f35']) cases.push([ac, 'KNGZ-24', '&lod=1']);
cases.push(['f16', 'KNGZ-24', '&lang=en']);   // the English table is a chunk of its own (src/app/start.js); the other cases open in Turkish
if (process.argv.includes('--ist')) for (const ac of ['kaan', 'f35']) cases.push([ac, 'IST-AIR-BOGAZ', '&view=cockpit']);
if (process.argv.includes('--ist')) cases.push(['f16', 'LTBA-05'], ['a320neo', 'LTFM-35L'], ['b737', 'IST-AIR-LTFJ-FINAL'], ['uh60', 'IST-HOVER-GALATA'], ['f22', 'IST-AIR-BOGAZ'], ['nf5', 'IST-AIR-BOGAZ'], ['f4', 'LTBA-05']);
// night smoke (docs/visual/gece.md "ground"), İstanbul only (night is offered there alone; San Francisco ignores
// &night=1 and opens by day): the light map pair really loads (not the black fallback), and with both files of the
// pair forced to 404 the ground falls back ('missing') and nothing else fails
if (process.argv.includes('--ist')) cases.push(['a320neo', 'IST-AIR-LTFJ-FINAL', '&night=1', null, 'loaded'], ['b737', 'IST-AIR-LTFJ-FINAL', '&night=1', null, 'missing']);
const [part, parts] = process.argv.includes('--part') ? process.argv[process.argv.indexOf('--part') + 1].split('/').map(Number) : [1, 1];
if (!(part >= 1 && part <= parts)) throw new Error('--part i/n');
const UNVERSIONED_OK = new Set(['/assets/versions.json', '/assets/audio/manifest.json']);
// the İstanbul pair, exactly: the build's origin and its two pathnames (any query); forced to 404 in the 'missing' case
const BASE_URL = new URL(base);
const PAIR = new Set(['png', 'json'].map((e) => new URL(`assets/ist/terrain/night_lights.${e}`, BASE_URL).pathname));
const isPair = (url) => { try { const u = new URL(url); return u.origin === BASE_URL.origin && PAIR.has(u.pathname); } catch { return false; } };
// page.evaluate with a deadline (a hung page must not stall the check); undefined on timeout or error
const evalT = (page, fn, ms = 10000) => Promise.race([page.evaluate(fn).catch(() => undefined), new Promise((r) => setTimeout(r, ms, undefined))]);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
let bad = 0;
for (const [ac, sp, extra = '', expect = null, night = null] of cases.filter(([id]) => AIRCRAFT.some((a) => a.id === id)).filter((_, i) => i % parts === part - 1)) {   // (only what the game offers)
  const page = await newSilentPage(browser, { viewport: { width: 1440, height: 900 } });
  const errors = new Set();
  // 'missing' case: both files of the pair answer 404 here (whatever the origin says: S3 answers 403 for a missing key),
  // and both must have been asked for
  const nightAsked = new Set();
  if (night === 'missing') {
    await page.route(isPair, (route) => {
      nightAsked.add(new URL(route.request().url()).pathname.split('.').pop());
      return route.fulfill({ status: 404, body: 'not found' });
    });
  }
  page.on('response', (r) => {
    if (r.status() < 400) return;
    if (night === 'missing' && isPair(r.url())) return;   // (expected)
    errors.add(`${r.status()} ${r.url().replace(base, '/')}`);
  });
  // CONTRACTS-SF.md §9: every game file under assets/ and renders/ is requested with ?v=<hash> (except the two maps
  // that are always revalidated: the version map itself and the audio manifest, whose entries carry per-file hashes)
  page.on('request', (r) => {
    const u = new URL(r.url());
    // the source tree is not published: a request for it is a path the bundle did not rewrite
    if (u.origin === new URL(base).origin && (/^\/rust\//.test(u.pathname) || /^\/src\/.*\.m?js$/.test(u.pathname))) errors.add(`source path ${u.pathname}`);
    if (u.origin !== new URL(base).origin || !/^\/(assets|renders)\//.test(u.pathname)) return;
    if (!u.searchParams.has('v') && !UNVERSIONED_OK.has(u.pathname)) errors.add(`unversioned ${u.pathname}`);
  });
  page.on('pageerror', (e) => errors.add(`pageerror ${e.message}`));
  page.on('console', (m) => {
    if (m.type() !== 'error' || /ERR_ABORTED/.test(m.text())) return;
    if (night === 'missing' && /status of 40[34]/.test(m.text()) && isPair((m.location() || {}).url || '')) return;   // (expected)
    errors.add(`console ${m.text().slice(0, 160)}`);
  });
  await page.goto(`${base}index.html?aircraft=${ac}&spawn=${sp}${extra}`);
  // ready = the game's own start mark (__game.readyAt, as tools/deploy/live_check.mjs), waited for up to 90 s; the 5 s
  // observation window for late requests / errors starts there; then the flight and its rig must exist
  const started = await page.waitForFunction(() => window.__game && window.__game.readyAt, null, { timeout: 90000, polling: 100 }).then(() => true, () => false);
  await page.waitForTimeout(5000);
  // (a page whose evaluate times out is hung: its later checks are skipped and it counts as not ready)
  let hung = false;
  if (night && started) {   // the loader's own result (night_ground.js): waited for any final state, then compared
    const st = await page.waitForFunction(() => globalThis.__gkNightGround && globalThis.__gkNightGround.state, null, { timeout: 60000 }).then((h) => h.jsonValue(), () => null);
    if (st !== night) {
      const ng = await evalT(page, () => globalThis.__gkNightGround || null);
      if (ng === undefined) hung = true;
      errors.add(`night light map: expected ${night}, got ${JSON.stringify(ng)}`);
    }
    if (night === 'missing' && !(nightAsked.has('png') && nightAsked.has('json'))) errors.add(`night light map: expected requests for .png and .json, got ${[...nightAsked].join(' ') || 'none'}`);
  }
  if (extra.includes('lang=en') && started && !hung) {
    const lang = await evalT(page, () => document.documentElement.lang);
    if (lang !== 'en') errors.add(`expected the page in English, got ${lang}`);
  }
  if (expect && started && !hung) {
    const got = (await evalT(page, () => ({ fdm: window.__game.fdm, sim: window.__game.simHost && window.__game.simHost.kind, reason: window.__game.fdmReason }))) || {};
    if (got.fdm !== expect.fdm || got.sim !== expect.sim) errors.add(`expected ${JSON.stringify(expect)}, got ${JSON.stringify(got)}`);
  }
  // last, one bounded probe: the flight and its rig exist and the game did not halt meanwhile (an FDM failure stops it)
  const fin = started && !hung ? await evalT(page, () => ({ flight: !!(window.__game && window.__game.flight), rig: !!(window.__game && window.__game.rig), halted: !!(window.__game && window.__game.halted) })) : null;
  if (started && !hung && fin === undefined) hung = true;
  if (hung) errors.add('page did not answer within 10 s');
  const ok = !!(fin && fin.flight && fin.rig && !fin.halted);
  if (fin && fin.halted) errors.add('game halted');
  console.log(`${ac}@${sp}${extra}: ready=${ok} problems=${errors.size}`);
  for (const e of errors) console.log('   ', e);
  bad += errors.size + (ok ? 0 : 1);
  await page.close();
}
for (const p of part === 1 ? ['galeri.html', 'ada.html', 'kaynaklar.html', 'sources.html'] : []) {
  const page = await newSilentPage(browser); const errors = [];
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  await page.goto(base + p); await page.waitForTimeout(3000);
  console.log(`${p}: problems=${errors.length}`); errors.slice(0, 5).forEach((e) => console.log('   ', e)); bad += errors.length; await page.close();
}
await browser.close();
process.exit(bad ? 1 : 0);
