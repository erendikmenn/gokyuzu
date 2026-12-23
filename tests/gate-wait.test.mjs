// The start gate after a graphics loss (src/ui/touch-gate.js, runDeviceGate): a browser that has just taken the game's graphics
// away may refuse every new WebGL context for a while. The page then waits, asks again and goes on by itself; the saved flight
// is kept meanwhile. Without a loss the screen is the old one. The page is a small one of its own with a made-up context and a
// made-up clock: no graphics card, no waiting. Starts its own dev server; needs Playwright's Chromium (skipped with a note).
// Run: node tests/gate-wait.test.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { blockedText } from '../src/ui/touch-gate.js';
import { sinceLoss, rememberLoss, recoveredAfter } from '../src/core/loss-context.js';

// ---- the time since the loss, read without using it up
const box = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
const st = box(), T = 1.8e12;
assert.equal(sinceLoss(st, T), -1, 'no loss');
rememberLoss(st, T);
assert.equal(sinceLoss(st, T + 42000), 42);
assert.equal(sinceLoss(st, T + 43000), 43, 'asking leaves it there');
assert.equal(sinceLoss(st, T - 1), -1, 'a clock set back');
assert.equal(sinceLoss(st, T + 31 * 60000), -1, 'an old loss is forgotten');
assert.equal(sinceLoss({ getItem() { throw new Error('blocked'); } }, T), -1, 'storage blocked');
assert(recoveredAfter(st, T + 44000) >= 0, 'the guard still finds it');

// ---- the words
assert.deepEqual([blockedText(0, true).line, blockedText(31.2, true).line, blockedText(149.5, true).line], ['Bekleniyor: en çok 2:30', 'Bekleniyor: en çok 1:59', 'Bekleniyor: en çok 0:01']);
assert(blockedText(10, true).text.includes('kaldığın yerden') && !blockedText(10, false).text.includes('kaldığın yerden'));
assert(blockedText(150, true).late && !blockedText(149, true).late);
for (const s of [10, 150]) {   // the one way that works at once; an app's page has no such button
  assert(blockedText(s, true).text.includes('kendi yenile düğmesine bas'));
  assert(!/yenile|tarayıcıyı/.test(blockedText(s, true, true).text));
}

let chromium, browser;
try { ({ chromium } = await import('playwright')); browser = await chromium.launch(); } catch (e) {
  if (!/Cannot find package|Executable doesn't exist|npx playwright install/i.test(String(e.message))) throw e;
  console.log('gate-wait: PASS (words and times; the page: SKIP, Playwright Chromium not installed)'); process.exit(0);
}
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), port = 6001 + Math.floor(Math.random() * 89);   // (browsers refuse port 6000)
const server = spawn(process.execPath, [path.join(REPO, 'tools/serve.mjs'), String(port), '--loopback'], { cwd: REPO, stdio: 'ignore' });
process.on('exit', () => server.kill());
const base = `http://127.0.0.1:${port}/`;
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${base}index.html`)).ok) break; } catch { /* not yet */ } await new Promise((r) => setTimeout(r, 100)); }

const PAGE = `<!doctype html><body><script>
  const real = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...a) {
    if (kind !== 'webgl2' && kind !== 'webgl') return real.call(this, kind, ...a);
    window.asked = (window.asked || 0) + 1;
    return Date.now() < +localStorage.allowAt ? null : { getExtension: (n) => n === 'WEBGL_lose_context' ? { loseContext() { localStorage.given = +(localStorage.given || 0) + 1; } } : null, getParameter: () => 8192, getContextAttributes: () => ({}) };
  };
</script><script type="module">
  import { runDeviceGate } from '/src/ui/touch-gate.js';
  runDeviceGate(document.body).then(() => { window.passed = true; });
  window.started = true;
</script>`;
const FLIGHT = { v: 1, alive: false, reason: 'gpu', aircraft: 'f16', spawn: 'x', x: 1, y: 2, z: 3 };
/** A page whose browser refuses WebGL for `block` s, `ago` s after a loss (null: no loss). */
async function open({ query = '', ago = null, block = 1e9, flightAge = 0, ua }) {
  const ctx = await browser.newContext(ua ? { userAgent: ua } : {}), page = await ctx.newPage(), t0 = 1.8e12;
  let loads = 0;
  const sent = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.endsWith('/_e') && u.searchParams.get('t') === 'gate') sent.push(Object.fromEntries(u.searchParams)); });
  await ctx.route('**/gate-page*', (r) => { loads++; return r.fulfill({ contentType: 'text/html', body: PAGE }); });
  await ctx.route('**/empty-page', (r) => r.fulfill({ contentType: 'text/html', body: '' }));
  await page.clock.install({ time: t0 });
  await page.goto(`${base}empty-page`);
  await page.evaluate(([ago, block, flight, age]) => {
    localStorage.allowAt = Date.now() + block * 1000;
    if (ago !== null) sessionStorage['gokyuzu.loss'] = Date.now() - ago * 1000;
    sessionStorage['gokyuzu.resume'] = JSON.stringify({ ...flight, t: Date.now() - age * 1000 });
  }, [ago, block, FLIGHT, flightAge]);
  await page.goto(`${base}gate-page${query}`);
  await page.waitForFunction(() => window.started);
  const text = () => page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
  const age = () => page.evaluate(() => (Date.now() - JSON.parse(sessionStorage['gokyuzu.resume']).t) / 1000);
  const flight = () => page.evaluate(() => JSON.parse(sessionStorage['gokyuzu.resume']));
  return { page, text, age, flight, sent, loads: () => loads, run: (s) => page.clock.runFor(s * 1000), close: () => ctx.close() };
}
try {
  // a loss five seconds ago, the browser opens again after 60 s: the page waits, then starts again by itself into the flight
  let p = await open({ query: '?resume=1&telemetry=1', ago: 5, block: 60 });
  assert.match(await p.text(), /kısa süreliğine kapattı.*kaldığın yerden dönülecek.*Bekleniyor: en çok 2:2\d/);
  await p.run(30);
  assert.match(await p.text(), /Bekleniyor: en çok 1:5\d/);
  assert.equal(p.loads(), 1, 'still waiting');
  const again = p.page.waitForEvent('load');
  await p.run(40);
  await again;
  await p.page.waitForFunction(() => window.passed);
  assert.equal(p.loads(), 2, 'one new start');
  assert(p.page.url().includes('?resume=1'), 'into the saved flight');
  assert.equal((await p.flight()).waited, 1, 'after more than 20 s it comes back paused');
  assert(await p.page.evaluate(() => +localStorage.given) >= 1, 'the context asked with is given back');
  assert.deepEqual(p.sent.map((e) => [e.r, e.x, e.al]), [['webgl2', undefined, '5'], ['webgl2', 'auto', '60']]);
  assert.equal(await p.page.evaluate(() => document.querySelectorAll('.gkg').length), 0);
  await p.close();

  // a browser that never opens: after 150 s other words; the flight on the shelf (8 minutes old at the start) stays usable
  p = await open({ query: '?resume=1', ago: 5, flightAge: 480 });
  await p.run(160);
  assert.match(await p.text(), /hâlâ açmadı.*tamamen kapatıp yeniden aç.*denemeyi sürdürüyor/);
  assert.doesNotMatch(await p.text(), /kısa süreliğine/);
  assert.doesNotMatch(await p.text(), /Bekleniyor/);
  await p.run(120);
  assert(await p.age() < 30, `the saved flight is kept fresh (${await p.age()} s)`);
  assert.equal(p.loads(), 1);
  const asked = await p.page.evaluate(() => window.asked);
  assert(asked > 20 && asked < 45, `asks every 5 s, later every 20 s (${asked})`);
  await p.close();

  // back within seconds: nobody has left, the flight goes on at once
  p = await open({ query: '?resume=1', ago: 2, block: 8 });
  const soon = p.page.waitForEvent('load');
  await p.run(12);
  await soon;
  assert.equal((await p.flight()).waited, undefined);
  await p.close();

  // the clock was set back while it waited: the time since the loss is not known, and not made up
  p = await open({ query: '?resume=1&telemetry=1', ago: 5 });
  await p.page.evaluate(() => { sessionStorage['gokyuzu.loss'] = Date.now() + 3600e3; localStorage.allowAt = 0; });
  const back = p.page.waitForEvent('load');
  await p.run(7);
  await back;
  assert.deepEqual(p.sent.filter((e) => e.x === 'auto').map((e) => 'al' in e), [false]);
  await p.close();

  // in the background it asks nothing, and goes on when the player is back; the button starts the page again with the flight kept
  p = await open({ query: '?resume=1', ago: 5, flightAge: 480 });
  await p.page.evaluate(() => Object.defineProperty(document, 'hidden', { configurable: true, get: () => window.away }));
  await p.page.evaluate(() => { window.away = true; window.before = window.asked; });
  await p.run(60);
  assert.equal(await p.page.evaluate(() => window.asked - window.before), 0, 'hidden: no question');
  const pressed = p.page.waitForEvent('load');
  await p.page.evaluate(() => [...document.querySelectorAll('.gkg-btn')].find((b) => b.textContent === 'Yeniden dene').click());
  await pressed;
  assert.equal(p.loads(), 2);
  assert(await p.age() < 5, 'the button keeps the flight');
  await p.close();

  // inside a social app: the way out to the real browser stays on the screen
  for (const [ua, app] of [['Mozilla/5.0 (Linux; Android 14; SM-A155F; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0 Mobile Safari/537.36 Instagram 400.0', /Instagram içindeki tarayıcıdasın.*Chrome/]]) {
    p = await open({ query: '?resume=1', ago: 5, ua });
    assert.match(await p.text(), app);
    assert.doesNotMatch(await p.text(), /yenile düğmesi/);
    await p.close();
  }

  // no flight to go back to: the snapshot of an earlier one is not touched
  p = await open({ ago: 5, flightAge: 480 });
  assert.match(await p.text(), /oyun kendiliğinden başlayacak/);
  await p.run(60);
  assert(await p.age() > 530, 'an old flight is not made new');
  await p.close();

  // no loss, or one long ago: the old screen, and it asks nothing
  for (const ago of [null, 700]) {
    p = await open({ ago });
    assert.match(await p.text(), /3B grafikler başlatılamadı/);
    const before = await p.page.evaluate(() => window.asked);
    await p.run(60);
    assert.equal(await p.page.evaluate(() => window.asked), before);
    await p.close();
  }
  // the test address shows the old screen, whatever happened before
  p = await open({ query: '?gate=webgl2', ago: 5 });
  assert.match(await p.text(), /3B grafikler başlatılamadı/);
  await p.close();
  console.log('gate-wait: PASS');
} finally { await browser.close(); server.kill(); }
