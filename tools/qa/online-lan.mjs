#!/usr/bin/env node
// Two real computers in one online room (docs/arch/online.md), over the home network. One side opens the room, the other comes by the invitation's link.
//   host:   node tools/qa/online-lan.mjs host --port 5391 --address <this computer's home address> --out <dir> [--minutes 12]
//           serves this folder with its rooms, opens one from the menu, writes <dir>/davet.txt and answers the guest; ends when the guest has gone
//   guest:  node tools/qa/online-lan.mjs guest --url <invitation> --out <dir> [--quality medium] [--low | --high]
// They speak through the game alone: the guest becomes a ghost → the host looks, becomes one too → the guest looks, becomes unarmed → the host too. When the
// guest turns "armed", the host stops its server for ten seconds and starts it again. Armed for the second time: six test pilots come (eight in all) and stay until the guest is unarmed.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { newSilentPage } from './silent-page.mjs';
import { GPU_ARGS, arg, sleep } from '../perf/lib.mjs';
import { free } from '../perf/win/free.mjs';

const role = process.argv[2], WIN = process.platform === 'win32', out = arg('--out'), quality = arg('--quality', role === 'host' ? 'low' : 'medium'); fs.mkdirSync(out, { recursive: true });
const t00 = Date.now(), note = (step, ok, text) => { const r = { step, ok, text, at: Math.round((Date.now() - t00) / 1000) }; fs.appendFileSync(path.join(out, `${role}.jsonl`), JSON.stringify(r) + '\n'); console.log(ok === false ? 'FAIL' : ok ? 'ok  ' : '    ', step, '·', typeof text === 'string' ? text : JSON.stringify(text)); };
const card = process.argv.includes('--low') ? ['--force_low_power_gpu'] : process.argv.includes('--high') ? ['--force_high_performance_gpu'] : [], name = role === 'host' ? 'Mini' : 'Windows';
if (role === 'guest') await free();

async function open() {
  const b = await chromium.launch({ ...(WIN ? { channel: 'chrome', headless: false } : {}), args: [...GPU_ARGS, ...card] }), ctx = await b.newContext({ viewport: { width: 1920, height: 1080 }, locale: 'tr-TR' }), p = await newSilentPage(ctx), errors = [];
  p.on('pageerror', (e) => errors.push(`[page] ${e.message}`)); p.on('console', (m) => { if (m.type() === 'error' && !/net::ERR_|WebSocket connection|status of 404/.test(m.text())) errors.push(m.text().slice(0, 240)); }); p.on('response', (r) => { if (r.status() >= 400 && !/^\/(renders|cdn-cgi)\//.test(new URL(r.url()).pathname)) errors.push(`${r.status()} ${new URL(r.url()).pathname}`); });
  await p.addInitScript(() => {
    try { localStorage.setItem('gokyuzu.seen', '9999'); const k = 'gokyuzu.settings'; localStorage.setItem(k, JSON.stringify({ tutorial: false, muted: true, radio: 'off', ...JSON.parse(localStorage.getItem(k) || '{}') })); } catch { /* blocked */ }
    const W = window.WebSocket; window.__lines = []; window.WebSocket = class extends W { constructor(...a) { super(...a); window.__lines.push(this); } };   // (to cut it as a lost network does)
  });
  const G = { b, p, errors };
  G.ready = () => p.waitForFunction(() => window.__game?.readyAt && window.__game.flight && window.__game.online, null, { timeout: 300000, polling: 200 });
  /** The panel as it is read, and what the others look like here. */
  G.see = () => p.evaluate(() => { const g = window.__game, o = g.online, q = (s) => document.querySelector(s), f = g.view?.position || g.flight.position; if (q('.gko-panel')?.hidden) q('.gko-pill').click();
    return { pill: q('.gko-pill')?.textContent, link: q('.gko[data-link]')?.dataset.link, rows: [...document.querySelectorAll('.gko-row')].map((r) => ({ text: r.querySelector('span').textContent, what: r.querySelector('small').textContent, go: r.querySelector('button').style.display !== 'none' })),
      others: [...o.others.values()].map((x) => ({ name: x.player.name, mode: x.player.mode, here: x.player.here, seen: x.seen, m: Math.round(x.pose.pos.distanceTo(f)), y: Math.round(x.pose.pos.y), tag: x.tag.style.display !== 'none' ? x.tag.textContent : '' })), me: { y: Math.round(f.y), crashed: !!g.flight.crashed } }; });
  G.until = async (f, ms, what) => { const e = Date.now() + ms; let s; while (Date.now() < e) { s = await G.see(); if (f(s)) return s; await sleep(300); } throw new Error(`${what}: not within ${ms / 1000} s; ${JSON.stringify(s)}`); };
  G.mode = async (m) => { await sleep(3600); await G.see(); await p.click(`.gko-panel button[data-mode="${m}"]`); await sleep(400); const s = await p.locator('.gko-modes button[aria-pressed=true]').getAttribute('data-mode').catch(() => null); if (s && s !== m) note(`kip ${m} olmadı`, false, s); };   // (the server takes one change in 3 s, and coming back into the room counts)
  G.shot = (n) => p.screenshot({ path: path.join(out, `${role}-${n}.jpg`), type: 'jpeg', quality: 85, timeout: 30000 }).catch(() => {});
  G.frames = (ms) => p.evaluate((ms) => new Promise((r) => { const d = []; let a = 0; const t0 = performance.now(), R = window.__game.renderer.info.render; let n = R.frame; const f = (t) => { if (R.frame !== n) { n = R.frame; if (a) d.push(t - a); a = t; } if (performance.now() - t0 < ms) requestAnimationFrame(f); else { const s = [...d].sort((x, y) => x - y), q = (k) => +s[Math.min(s.length - 1, Math.floor(s.length * k))].toFixed(1), i = window.__game.renderer.info.render; r({ fps: +(1000 * d.length / d.reduce((x, y) => x + y, 0)).toFixed(1), p50: q(.5), p95: q(.95), p99: q(.99), max: q(1), over33: d.filter((x) => x > 33.4).length, over50: d.filter((x) => x > 50).length, draws: i.calls }); } }; requestAnimationFrame(f); }), ms);
  G.step = async (n, f) => { try { note(n, true, await f()); return true; } catch (e) { note(n, false, String(e.message || e).slice(0, 700)); await G.shot('HATA-' + n.replace(/[^\p{L}\d]+/gu, '-')); return false; } };
  G.air = () => p.evaluate(() => { const g = window.__game; if (!g.flight.autopilot?.on) g.view.command('autopilot'); });   // (nobody holds the stick)
  return G;
}
const other = (s, n) => s.others.find((o) => o.name.startsWith(n));

if (role === 'host') {
  const port = arg('--port', '5391'), home = arg('--address'), end = Date.now() + Number(arg('--minutes', '12')) * 60000; let server = null, bots = null;
  const serve = async () => { server = spawn(process.execPath, ['tools/serve.mjs', port, '--online'], { stdio: ['ignore', fs.openSync(path.join(out, 'sunucu.txt'), 'a'), 'inherit'] }); for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://${home}:${port}/online`)).ok) return; } catch { /* not yet */ } await sleep(100); } throw new Error('no server'); };
  const stop = () => { bots?.kill(); server?.kill(); }; process.on('exit', stop); process.on('SIGTERM', () => process.exit(1));
  await serve(); const G = await open(), { p } = G; let room = '';
  await G.step('oda aç', async () => { await p.goto(`http://${home}:${port}/?map=ist&quality=${quality}`); await p.waitForSelector('.gkm-online', { timeout: 60000 }); await p.click('.gkm-card[data-id="f16"]'); await p.getByText('Boğaz, 15 Temmuz').first().click(); await p.click('.gkm-online'); await p.fill('.gkol input', name); await p.click('.gkol-go'); await G.ready(); room = new URL(p.url()).searchParams.get('oda'); await G.air(); const url = p.url(); fs.writeFileSync(path.join(out, 'davet.txt'), url); return url; });
  if (room) {
    await G.step('konuk geldi', async () => { const s = await G.until((s) => other(s, 'Windows')?.seen, 420000, 'no guest'); await G.shot('konuk'); return s; });
    const slot = () => p.evaluate(() => [...window.__game.online.others.values()].find((o) => o.player.name.startsWith('Windows'))?.player.slot);
    let was = 'unarmed', armed = 0, gone = 0;
    while (Date.now() < end) {
      const s = await G.see().catch(() => null); if (!s) break; const w = other(s, 'Windows'); await G.air();
      if (!w) { if (server && ++gone > 40) break; await sleep(500); continue; } gone = 0;
      if (w.mode !== was) { was = w.mode; await sleep(1500);
        if (was === 'ghost') { const v = await G.see(), r = v.rows.find((x) => x.text.startsWith('Windows')); note('konuk hayalet', !r.go && !/\d+ ?(m|km)\b/.test(r.what), v); await G.shot('konuk-hayalet'); await G.mode('ghost'); }
        else if (was === 'unarmed') { await G.mode('unarmed'); bots?.kill(); bots = null; }
        else if (++armed === 1) { note('sunucu durduruluyor', null, ''); server.kill(); server = null; await sleep(10000); await serve(); await G.step('sunucudan sonra yeniden odada', async () => G.until((s) => s.link === 'on' && other(s, 'Windows')?.here, 60000, 'the room did not come back')); }
        else { bots = spawn(process.execPath, ['tools/online/bots.mjs', `ws://${home}:${port}/online`, room, '--count', '6', '--follow', String(await slot())], { stdio: ['ignore', 'inherit', 'inherit'] }); }
      }
      await sleep(400);
    }
    note('konuk gitti', null, await G.see().catch(() => 'page closed'));
  }
  note('sayfa hataları', !G.errors.length, G.errors.slice(0, 8)); await G.b.close(); stop(); process.exit(0);
}

const G = await open(), { p } = G, url = arg('--url');
const joined = await G.step('linkle katıl', async () => { const t = Date.now(); await p.goto(`${url}&quality=${quality}`, { waitUntil: 'load' }); await p.waitForSelector('.gkol-go', { timeout: 60000 }); const intro = await p.locator('.gkol header p').textContent(), warn = await p.locator('.gkol-bad').textContent(); await G.shot('davet'); if (warn) throw new Error(warn); await p.fill('.gkol input', name); await p.locator('.gkol-jets button', { hasText: 'F-16' }).first().click(); await p.click('.gkol-go'); await G.ready(); await G.air(); return `${intro}; ${((Date.now() - t) / 1000).toFixed(1)} s`; });
if (joined) {
  await G.step('birbirini görme', async () => { const s = await G.until((s) => other(s, 'Mini')?.seen && other(s, 'Mini').m > 0, 60000, 'the host is not seen'); await G.shot('goruyor'); return s; });
  await G.step('yanına git', async () => { await G.see(); await p.locator('.gko-row button').first().click(); await sleep(3000); const s = await G.until((s) => other(s, 'Mini')?.m < 1500, 15000, 'not beside the host'); await sleep(2000); await G.shot('yaninda'); await G.air(); return s.others; });
  await sleep(8000); note('kare hızı, iki kişi', null, await G.frames(20000));
  await G.step('hayalet, iki yönlü', async () => { await G.mode('ghost'); const s = await G.until((s) => other(s, 'Mini')?.mode === 'ghost', 30000, 'the host did not answer'); await sleep(1200); const v = await G.see(), r = v.rows.find((x) => x.text.startsWith('Mini')); await G.shot('hayalet'); if (r.go || /\d+ ?(m|km)\b/.test(r.what)) throw new Error(`a ghost is found: ${JSON.stringify(r)}`); await G.mode('unarmed'); await G.until((s) => other(s, 'Mini')?.mode === 'unarmed', 30000, 'the host stayed a ghost'); void s; return v; });
  await G.step('bağlantı kesilince geri dönüş', async () => { const y = (await G.see()).me; await p.evaluate(() => { for (const l of window.__lines) l.close(); }); const t = Date.now(); await G.until((s) => s.link === 'off', 5000, 'the cut was not noticed').catch(() => {}); const s = await G.until((s) => s.link === 'on' && other(s, 'Mini')?.seen, 30000, 'not back'); return `${((Date.now() - t) / 1000).toFixed(1)} s, ${s.pill}, before ${JSON.stringify(y)}, after ${JSON.stringify(s.me)}`; });
  await G.step('sunucu 10 sn yokken uçuş ve geri dönüş', async () => { await G.mode('armed'); await G.until((s) => s.link === 'off', 30000, 'the server did not stop'); const t = Date.now(), f = await G.frames(5000); await G.shot('koptu'); const s = await G.until((s) => s.link === 'on' && other(s, 'Mini')?.seen, 60000, 'not back'); return `${((Date.now() - t) / 1000).toFixed(1)} s after the cut back: ${s.pill}; meanwhile ${JSON.stringify(f)}`; });
  await G.step('sayfa yenilenince yerini bulma', async () => { const before = await G.see(); p.once('dialog', (d) => d.accept()); await p.reload({ waitUntil: 'load' }); await Promise.race([G.ready(), p.waitForSelector('.gkol-go', { timeout: 120000 })]); if (await p.locator('.gkol-go').count()) { note('yenileyince pencere', null, await p.locator('.gkol h2').textContent()); await p.click('.gkol-go'); } await G.ready(); const s = await G.until((s) => s.link === 'on' && other(s, 'Mini')?.seen, 60000, 'not back'); if (s.others.length !== before.others.length) throw new Error(`others ${before.others.length} → ${s.others.length}: ${JSON.stringify(s.rows)}`); await G.air(); return s.pill; });
  await sleep(6000); await G.see(); await p.locator('.gko-row button').first().click().catch(() => {}); await sleep(6000); await G.air(); note('kare hızı, iki kişi (yeniden)', null, await G.frames(20000));
  await G.step('sekiz kişi', async () => { await G.mode('unarmed'); await sleep(2500); await G.mode('armed'); const joining = G.frames(12000); const s = await G.until((s) => s.others.length === 7 && s.others.every((o) => o.seen), 60000, 'not eight'); note('kare hızı, altı pilot katılırken', null, await joining); await sleep(6000); await G.air(); note('kare hızı, sekiz kişi', null, await G.frames(30000)); await G.shot('sekiz'); await p.keyboard.press('KeyM'); await sleep(2000); await G.shot('sekiz-harita'); await p.keyboard.press('KeyM'); return s.pill; });
  await G.step('gerçek tepki süresi', async () => (await G.see()).pill);
  await G.mode('unarmed').catch(() => {}); await sleep(3000);
}
note('sayfa hataları', !G.errors.length, G.errors.slice(0, 8)); await G.b.close(); process.exit(0);
