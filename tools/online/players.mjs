// The game itself, in a real browser, against the room server on the internet: what a player does, and what it costs on this computer.
//
//   node tools/online/players.mjs <site> <rooms> <members.json> [--root <checkout or build>] [--ip <address>] [--out <folder>] [--quality high] [--card high|low]
//        [--combat [--jet f16]] [--secs 20] [--turns 2] [--signup <address>] [--join <invitation> --secs 120] [--host <file> --players 6 --secs 120]
//
// site: the page's https address, rooms: the room server's. --root serves that folder to this browser under the site's address (the
// room server lets only its own sites in); without it the site itself is opened. members.json: test-members.mjs 10 <file> --pages.
// The page's line to the rooms goes through a relay here, so that it can be cut. --host opens a room for --join on another computer.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import tls from 'node:tls';
import { chromium } from 'playwright';
import { WebSocket } from 'ws';
import { createClient } from '../../src/online/client.js';
import { gunnery } from './gunnery.mjs';
import { createBot } from './bots.mjs';

const args = process.argv.slice(2), value = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; };
const [site, rooms, file] = args, WIN = process.platform === 'win32', out = path.resolve(value('out', '.')), quality = value('quality', 'high'), secs = Number(value('secs', 20)), turns = Number(value('turns', 2));
const kept = JSON.parse(fs.readFileSync(file, 'utf8')), siteHost = new URL(site).hostname, roomHost = new URL(rooms).hostname, ip = value('ip', roomHost), wait = (ms) => new Promise((f) => setTimeout(f, ms));
fs.mkdirSync(out, { recursive: true });
const hide = (v) => (value('signup') && v !== undefined ? JSON.parse(JSON.stringify(v).replaceAll(value('signup'), 'the address')) : v);      // (--signup may be a real one)
const facts = {}, say = (k, x) => { const v = facts[k] = hide(x); console.log(k, JSON.stringify(v)); fs.writeFileSync(path.join(out, 'facts.json'), JSON.stringify(facts, null, 1)); };
const at = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(1) : null; };
const listen = (s) => new Promise((f) => s.listen(0, '127.0.0.1', () => f(s.address().port)));

// ---- the page's address and the line, both through this computer
const lines = new Set();
const relay = net.createServer((near) => { const far = net.connect(443, ip); far.setNoDelay(true); near.setNoDelay(true); lines.add(near); const end = () => { near.destroy(); far.destroy(); lines.delete(near); }; for (const s of [near, far]) s.on('error', end).on('close', end); near.pipe(far).pipe(near); });
const rules = [`MAP ${roomHost}:443 127.0.0.1:${await listen(relay)}`]; let server = null;
if (value('root')) {
  const probe = http.createServer(), port = await listen(probe); await new Promise((f) => probe.close(f));
  server = spawn(process.execPath, [path.join(value('root'), 'tools', 'serve.mjs'), String(port), '--loopback', '--assets-from'], { cwd: value('root'), stdio: 'ignore', windowsHide: true });
  const agent = new http.Agent({ keepAlive: true, maxSockets: 64 });
  const front = https.createServer({ key: fs.readFileSync(value('key')), cert: fs.readFileSync(value('cert')) }, (q, r) => { q.pipe(http.request({ agent, port, host: '127.0.0.1', path: q.url, method: q.method, headers: { ...q.headers, host: `127.0.0.1:${port}` } }, (a) => { r.writeHead(a.statusCode, a.headers); a.pipe(r); }).on('error', () => r.destroy())); });
  rules.push(`MAP ${siteHost}:443 127.0.0.1:${await listen(front)}`); await wait(1500);
}
const flags = [`--host-resolver-rules=${rules.join(',')}`, '--disable-quic', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--hide-crash-restore-bubble',
  ...(WIN ? [] : ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist']), ...(value('card') === 'high' ? ['--force_high_performance_gpu'] : value('card') === 'low' ? ['--force_low_power_gpu'] : [])];
if (WIN && value('free')) { const { free } = await import(`file:///${value('free').replaceAll('\\', '/')}`); await free(); }
const browser = await chromium.launch({ headless: !WIN, ...(WIN && { channel: 'chrome' }), args: flags });

const errors = [];
async function open(url, member) {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, locale: 'tr-TR', ignoreHTTPSErrors: !!value('root') }), page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 200))); page.on('console', (m) => { if (m.type() === 'error') errors.push(`${m.text().slice(0, 120)} ${m.location().url.slice(0, 120)}`); });
  await ctx.addInitScript(([at, k, here]) => {
    if (location.origin !== here) return; if (!globalThis.__GK_ROOMS__) globalThis.__GK_ROOMS__ = at;
    try { if (k && !localStorage.getItem('gokyuzu.online.member')) localStorage.setItem('gokyuzu.online.member', JSON.stringify(k)); localStorage.setItem('gokyuzu.settings', JSON.stringify({ tutorial: false, muted: true, radio: 'off' })); } catch { /* */ }
    const W = window.WebSocket, got = window.__reports = []; window.WebSocket = class extends W { constructor(...a) { super(...a); window.__ws = this; } send(d) { if (typeof d === 'string' && d.includes('"report"')) got.push(JSON.parse(d)); super.send(d); } };
  }, [rooms, member || null, new URL(site).origin]);
  await page.goto(url, { waitUntil: 'load' }); return page;
}
const text = (page, s, ms = 20000) => page.waitForSelector(s, { timeout: ms }).then((e) => e.textContent()), title = (page, s) => page.waitForFunction((t) => document.querySelector('dialog h2')?.textContent === t, s, { timeout: 40000 }).then(() => s, async () => `not "${s}" but "${await page.evaluate(() => document.querySelector('dialog')?.textContent?.slice(0, 200) ?? 'no window')}"`);
const bad = (page) => page.waitForFunction(() => document.querySelector('dialog .gkol-bad')?.textContent, null, { timeout: 20000 }).then((h) => h.jsonValue());
const flying = (page) => page.waitForFunction(() => window.__game?.readyAt && window.__game.online, null, { timeout: 240000 });
const names = (page) => page.evaluate(() => [...document.querySelectorAll('.gko-row span')].map((x) => x.textContent));
const panel = async (page, on = true) => { if (await page.evaluate(() => document.querySelector('.gko-panel').hidden) === on) await page.evaluate(() => document.querySelector('.gko-pill').click()); };
const press = (page, label, name) => page.evaluate(([l, n]) => { const b = [...document.querySelectorAll('.gko-panel button')].find((x) => x.textContent === l && (!n || x.getAttribute('aria-label')?.endsWith(n))); if (!b) throw new Error(`no ${l}`); b.click(); }, [label, name]);
async function start(page, pass, armed = false) {
  await page.waitForSelector('.gkm-online', { timeout: 60000 }); await page.getByText('Boğaz, 15 Temmuz').first().click();
  if (armed) await page.locator(`.gkm-card[data-id=${value('jet', 'f16')}]`).first().evaluate((b) => b.click());
  await page.click('.gkm-online');
  if (armed) await page.click('.gkol-modes button[data-mode=armed]');
  say('a member is asked nothing but the room', await title(page, 'Oda aç')); if (pass) await page.fill('input[name=room-pass]', pass); const t = performance.now(); await page.click('.gkol-go'); await flying(page); return Math.round(performance.now() - t);
}
async function meter(page) {
  say('graphics', await page.evaluate(() => { const gl = window.__game.renderer.getContext(), d = gl.getExtension('WEBGL_debug_renderer_info'); return gl.getParameter(d ? d.UNMASKED_RENDERER_WEBGL : gl.RENDERER); }));
  await page.evaluate(() => { const g = window.__game, m = window.__m = { on: false, gap: [], work: [] }; let last = 0, began = 0; const u = g.input.update; g.input.update = (...a) => { began = performance.now(); return u.apply(g.input, a); };
    const render = g.renderer.render; g.renderer.render = function (...a) { const r = render.apply(this, a); if (m.on && a[0] === g.scene) m.work.push(performance.now() - began); return r; };
    const f = (ts) => { if (m.on && last) m.gap.push(ts - last); last = ts; requestAnimationFrame(f); }; requestAnimationFrame(f); });
}
const again = (page) => page.evaluate(() => { const g = window.__game; g.input.emit?.('reset'); g.view.reset({ ...g.spawn, speed: g.def.spec.spawnSpeed }, g.world, {}); g.online?.restarted(); g.view.command('autopilot'); });
async function measure(page, ms) {
  const r = await page.evaluate(async (t) => { const m = window.__m; m.gap = []; m.work = []; m.on = true; const n = window.__reports.length; await new Promise((f) => setTimeout(f, t)); m.on = false; return { gap: m.gap, work: m.work, reports: window.__reports.slice(n + 1) }; }, ms);
  const mean = r.gap.reduce((a, b) => a + b, 0) / r.gap.length, k = (n) => at(r.reports.map((x) => x[n]).filter(Number.isFinite), 0.5);
  return { fps: +(1000 / mean).toFixed(1), low1: +(1000 / at(r.gap, 0.99)).toFixed(1), longest: at(r.gap, 1), work95: at(r.work, 0.95), ping50: k('rtt50'), ping95: k('rtt95'), behind50: k('behind50'), behind95: k('behind95'), off50: k('off50'), off95: k('off95'), missing: k('missing'), others: k('others'), reports: r.reports.length };
}
class Socket extends WebSocket { constructor(u) { super(u, { origin: new URL(site).origin, createConnection: () => tls.connect({ host: '127.0.0.1', port: relay.address().port, servername: roomHost, ALPNProtocols: ['http/1.1'] }) }); this.on('error', () => {}); } }
const url = `${rooms.replace('http', 'ws')}/online`, as = (i) => async () => kept[i].id, why = async (p) => { try { await p; return 'in'; } catch (e) { return e.why; } };
const crowd = (room, from, n, follow) => Promise.all(Array.from({ length: n }, (_, k) => createBot({ url, room, k, follow, session: as(from + k), WebSocket: Socket })));

const menu = `${site}/?map=ist&quality=${quality}`; let code = 0;
try {
  say('computer', { platform: process.platform, cpu: os.cpus()[0].model, card: value('card', 'default'), quality });
  if (args.includes('--combat')) {
    const page = await open(menu, kept[0]), pass = 'deneme 1';
    await start(page, pass, true);
    const room = new URL(page.url()).searchParams.get('oda');
    say('combat', await gunnery(page, out, { url, room, pass, session: as(1), WebSocket: Socket }));
    await page.context().close();
  } else if (value('join')) {
    const p = await open(value('join') + `&quality=${quality}`, kept[9]); say('invitation', await title(p, 'Odaya katıl')); const t = performance.now(); await p.click('.gkol-go'); await flying(p); say('from the button to flying, ms', Math.round(performance.now() - t));
    await meter(p); await p.waitForTimeout(8000); await panel(p); say('who is here', await names(p)); await press(p, 'Yanına git').catch((e) => say('join somebody', e.message)); await p.waitForTimeout(6000); await p.screenshot({ path: path.join(out, 'guest.png') }); say('together', await measure(p, secs * 1000)); await p.close();
  } else if (value('host')) {
    const p = await open(menu, kept[0]); say('opened, ms', await start(p)); await again(p); const room = new URL(p.url()).searchParams.get('oda'), own = await p.evaluate(() => window.__reports.length); void own;
    const bots = await crowd(room, 1, Number(value('players', 6)), 0); fs.writeFileSync(value('host'), `${site}/?map=ist&oda=${room}`); say('room', 'open'); await meter(p);
    const till = Date.now() + 400000; while (Date.now() < till && (await p.evaluate(() => window.__game.online.others.size)) < bots.length + 1) await wait(1000); await p.waitForTimeout(12000); await panel(p); say('who is here', await names(p)); await p.screenshot({ path: path.join(out, 'host.png') });
    say('together', await measure(p, secs * 1000)); for (const b of bots) b.stop(); await p.close();
  } else {
    // ---- no member
    let p = await open(menu); await p.waitForSelector('.gkm-online', { timeout: 60000 }); await p.getByText('Boğaz, 15 Temmuz').first().click(); await p.click('.gkm-online'); say('no member', await title(p, 'Üye ol')); await p.screenshot({ path: path.join(out, 'signup.png') });
    if (value('signup')) { await p.fill('input[name=email]', value('signup')); await p.fill('input[name=nickname]', 'Deneme'); const t = performance.now(); await p.click('.gkol-go'); say('signing up', await title(p, 'Kodu yaz')); say('until the code is asked for, ms', Math.round(performance.now() - t)); await p.fill('input[name=code]', '123456'); await p.click('.gkol-go'); say('a wrong code', await bad(p)); }
    await p.context().close();
    // ---- a locked room, a friend with the invitation
    const a = await open(menu, kept[0]); say('from the button to flying, ms', await start(a, 'deneme 1')); await again(a); const room = new URL(a.url()).searchParams.get('oda'), link = `${site}/?map=ist&oda=${room}&quality=${quality}`;
    p = await open(link); say('invitation without a member', await title(p, 'Üye ol')); await p.context().close();
    let b = await open(link, kept[1]); say('invitation', await title(b, 'Odaya katıl')); await b.fill('input[name=room-pass]', 'yanlis 1'); await b.click('.gkol-go'); say('wrong password', await bad(b)); await b.fill('input[name=room-pass]', 'deneme 1'); let t = performance.now(); await b.click('.gkol-go'); await flying(b); say('friend, from the button to flying, ms', Math.round(performance.now() - t));
    await wait(4000); await panel(a); await panel(b); say('they see each other', [await names(a), await names(b)]);
    await press(a, 'Kilitlen', 'Deneme 2'); say('a mark is told', await b.waitForFunction(() => document.querySelector('.gko-pill u').textContent, null, { timeout: 10000 }).then((h) => h.jsonValue(), () => 'no')); await press(a, 'Kilitlen', 'Deneme 2').catch(() => {});
    for (let i = 0; i < 2; i++) { await press(a, 'Bot ekle'); await wait(1200); } await wait(1500); say('with two bots the friend sees', await names(b));
    const linkOf = (x) => x.evaluate(() => document.querySelector('.gko[data-link]')?.dataset.link || 'on'); for (const s of lines) s.destroy(); t = performance.now(); let off = false; while (performance.now() - t < 30000) { const l = [await linkOf(a), await linkOf(b)]; if (l.some((x) => x !== 'on')) off = true; else if (off) break; await wait(20); } say('line cut, back in ms', [off, Math.round(performance.now() - t)]); await wait(1500); say('the friend still sees', await names(b));
    const before = await b.evaluate(() => window.__game.online.others.size); await b.reload(); say('page loaded again', await title(b, 'Odaya dön')); await b.click('.gkol-go'); await flying(b); await wait(3000); say('back in the same room with', [before, await b.evaluate(() => window.__game.online.others.size)]);
    await press(a, 'Çıkar', 'Deneme 2'); await wait(300); await press(a, 'Çıkar', 'Deneme 2'); await wait(2500); say('sent away', await b.evaluate(() => document.querySelector('.gko').textContent.includes('çıkardı') || document.body.textContent.includes('seni odadan çıkardı'))); await b.context().close();
    b = await open(link, kept[1]); await title(b, 'Odaya katıl'); await b.fill('input[name=room-pass]', 'deneme 1'); await b.click('.gkol-go'); say('and not let in again', await bad(b)); await b.context().close();
    // ---- teams, and the corner closed and opened again
    await press(a, 'Takımları kur: mavi ve kırmızı'); await wait(1500); for (const t of ['Maviye', 'Kırmızıya', 'Kırmızıya', 'Maviye', 'Kırmızıya']) { await press(a, `${t} bot ekle`); await wait(700); }
    say('teams', await a.evaluate(() => window.__game.online.client.players.map((p) => `${p.name}: ${p.team}`))); await a.screenshot({ path: path.join(out, 'teams.png') });
    await a.click('.gko-hide'); await wait(500); const shut = await a.evaluate(() => [document.querySelector('.gko-panel').hidden, document.querySelector('.gko-show').hidden]); await a.screenshot({ path: path.join(out, 'closed.png') }); await a.click('.gko-show'); await wait(500); say('corner closed, then open', [shut, await a.evaluate(() => document.querySelector('.gko-panel').hidden)]);
    // ---- seven of the server's bots, as they are once they know the ground: how this page carries them, and how low they come
    await panel(a, false); await meter(a); await again(a); await wait(40000);
    const low = a.evaluate(async (ms) => { const g = window.__game, low = {}, marks = new Set(), end = performance.now() + ms; while (performance.now() < end) { for (const [slot, o] of g.online.others) if (o.track.newest) { const p = o.pose.pos; low[slot] = Math.round(Math.min(low[slot] ?? 1e9, p.y - Math.max(0, g.world.getGroundHeight(p.x, p.z)))); marks.add(`${slot}>${o.player.mark ?? '-'}`); } await new Promise((f) => setTimeout(f, 100)); } return { low, marks: [...marks] }; }, secs * 1000);
    say('with the server\'s bots', await measure(a, secs * 1000)); say('lowest over the ground, m, and who is after whom', await low); await a.screenshot({ path: path.join(out, 'bots.png') });
    await panel(a); await press(a, 'Takımları dağıt'); await wait(300); await press(a, 'Takımları dağıt'); await wait(1500); say('teams ended', await a.evaluate(() => window.__game.online.client.teams));
    for (const n of await a.evaluate(() => window.__game.online.client.players.filter((p) => p.bot).map((p) => p.name))) await press(a, 'Çıkar', n); await panel(a, false); await wait(1500);
    // ---- alone and with seven others close by, in turns
    const runs = { alone: [], eight: [] }, slot = 0;
    for (let turn = 0; turn < turns; turn++) for (const kind of turn % 2 ? ['eight', 'alone'] : ['alone', 'eight']) {
      await again(a); let bots = null;
      if (kind === 'eight') {
        const join = (k) => createClient({ url, WebSocket: Socket }).enter({ room, pass: 'deneme 1', name: 'x', aircraft: 'f16', mode: 'unarmed', token: null, key: null, session: as(k) });
        bots = await Promise.all(Array.from({ length: 7 }, (_, k) => createBot({ url, room, k, follow: slot, pass: 'deneme 1', session: as(2 + k), WebSocket: Socket })));
        if (!turn) say('a ninth', await why(join(9)));
        await a.waitForFunction(() => window.__game.online.others.size === 7 && [...window.__game.online.crafts.kits.values()].filter((k) => k.ready).length >= 6, null, { timeout: 90000 }).catch(() => say('models', 'not all ready'));
      }
      await a.waitForTimeout(6000); const r = await measure(a, secs * 1000); runs[kind].push(r); console.log(kind, JSON.stringify(r)); if (bots && !turn) await a.screenshot({ path: path.join(out, 'eight.png') });
      if (bots) { for (const x of bots) x.stop(); await a.waitForFunction(() => window.__game.online.others.size === 0, null, { timeout: 45000 }); }
    }
    say('alone', runs.alone); say('eight', runs.eight); await a.context().close();
  }
} catch (e) { code = 1; say('stopped', hide(e.stack || String(e)).slice(0, 600)); for (const [i, c] of browser.contexts().entries()) for (const p of c.pages()) await p.screenshot({ path: path.join(out, `stopped-${i}.png`), timeout: 10000, mask: [p.locator('input[name=email]'), p.locator('dialog header p')] }).catch(() => {}); }
say('errors on the page', [...new Set(errors)].slice(0, 20));
await browser.close(); server?.kill(); process.exit(code);
