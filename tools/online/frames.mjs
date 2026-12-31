// What seven other aircraft close by cost a frame: the same flight alone and with them, in turns, on this machine.
//
//   node tools/serve.mjs 5391 --assets-from --online --loopback      (in another window)
//   node tools/online/frames.mjs http://localhost:5391 [--secs 15] [--turns 3] [--map ist] [--quality high] [--phone] [--shot <png>]
//
// Prints for "alone" and "eight": the time between frames, the work of the page in one (all of it, and the online part), and the
// graphics card's time where the browser tells it. "joining" is the first ten seconds of seven players coming at once, their models
// loaded and linked in flight (the first turn; later ones have them). Every other turn begins with the eight. The room's server and the bots run here too, so the numbers are on the safe side.
import { spawn } from 'node:child_process';
import { chromium, devices } from 'playwright';

const args = process.argv.slice(2), value = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; };
const base = args[0], secs = Number(value('secs', 15)), turns = Number(value('turns', 3));
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu'] });
const screen = args.includes('--phone') ? { ...devices['iPhone 14 landscape'], defaultBrowserType: undefined } : { viewport: { width: 1920, height: 1080 } };
const page = await (await browser.newContext({ ...screen, locale: 'tr-TR' })).newPage();
page.on('pageerror', (e) => console.log('page error', e.message));
await page.goto(`${base}/?map=${value('map', 'ist')}&quality=${value('quality', 'high')}`); await page.waitForSelector('.gkm-online', { timeout: 60000 });
await page.getByText('Boğaz, 15 Temmuz').first().click(); await page.click('.gkm-online'); await page.click('.gkol-go');
await page.waitForFunction(() => window.__game?.readyAt, null, { timeout: 240000 });
const room = new URL(page.url()).searchParams.get('oda');
await page.evaluate(() => {
  const g = window.__game, o = g.online, m = window.__m = { on: false, gap: [], work: [], online: [], card: [], hitch: 0 };
  let last = 0, own = 0, start = 0;
  for (const k of ['fly', 'show']) { const f = o[k]; o[k] = (...a) => { const t = performance.now(); f(...a); own += performance.now() - t; }; }
  const update = g.input.update; g.input.update = (...a) => { start = performance.now(); own = 0; return update.apply(g.input, a); };      // (the first thing a frame does)
  const render = g.renderer.render; g.renderer.render = function (...a) { const r = render.apply(this, a); if (m.on && a[0] === g.scene) { m.work.push(performance.now() - start); m.online.push(own); if (g.card.ms > 0) m.card.push(g.card.ms); } return r; };
  const f = (ts) => { if (m.on && last) m.gap.push(ts - last); last = ts; requestAnimationFrame(f); }; requestAnimationFrame(f);
});
const at = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(2) : null; };
const measure = (ms) => page.evaluate(async (t) => { const m = window.__m; Object.assign(m, { gap: [], work: [], online: [], card: [] }); m.on = true; await new Promise((x) => setTimeout(x, t)); m.on = false; const i = window.__game.renderer.info.render; return { gap: m.gap, work: m.work, online: m.online, card: m.card, calls: i.calls, triangles: i.triangles }; }, ms);
const all = { alone: null, joining: null, eight: null };
await page.waitForTimeout(8000);
for (let turn = 0; turn < turns; turn++) for (const kind of turn % 2 ? ['eight', 'alone'] : ['alone', 'eight']) {
  await page.evaluate(() => { const g = window.__game; g.input.emit?.('reset'); g.view.reset({ ...g.spawn, speed: g.def.spec.spawnSpeed }, g.world, {}); g.view.command('autopilot'); });      // (the same stretch each time)
  let bots = null;
  if (kind === 'eight') { bots = spawn('node', ['tools/online/bots.mjs', `${base.replace('http', 'ws')}/online`, room, '--follow', '0'], { stdio: 'ignore' }); if (!turn) all.joining = await measure(10000); await page.waitForFunction(() => window.__game.online.others.size === 7 && [...window.__game.online.crafts.kits.values()].filter((k) => k.ready).length >= 7, null, { timeout: 60000 }); }
  await page.waitForTimeout(5000);
  const r = await measure(secs * 1000);
  if (kind === 'eight' && !turn && value('shot')) await page.screenshot({ path: value('shot') });
  const sum = all[kind] ||= { gap: [], work: [], online: [], card: [] }; for (const k in sum) sum[k].push(...r[k]);
  console.log(kind, `calls ${r.calls}, triangles ${r.triangles}, frames ${r.gap.length}, work p95 ${at(r.work, 0.95)} ms`);
  if (bots) { bots.kill(); await page.waitForFunction(() => window.__game.online.others.size === 0, null, { timeout: 45000 }); }
}
for (const [kind, s] of Object.entries(all)) console.log(kind, JSON.stringify(Object.fromEntries(['gap', 'work', 'online', 'card'].map((k) => [k, s[k]]).map(([k, a]) => [k, { p50: at(a, 0.5), p95: at(a, 0.95), p99: at(a, 0.99), max: at(a, 1) }]))));
await browser.close();
