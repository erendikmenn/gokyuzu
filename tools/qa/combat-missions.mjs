#!/usr/bin/env node
// The air combat missions flown in the browser, the way a person's hands reach the game: real key events, a standard pad, or
// the touch stick and slider. The pilot is the one of tests/savas-pilots.mjs. Pictures of what matters: the target box with
// time on it, the warning, the cockpit, the end.
//
//   node tools/qa/combat-missions.mjs http://127.0.0.1:5202/ <out dir> [mission …] [--by kb|pad|touch] [--hands orta] [--day YYYYMMDD]
//        [--secs 420] [--quality medium] [--view cockpit]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { newSilentPage } from './silent-page.mjs';
import { MISSIONS } from '../../src/missions/tr/combat.js';

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args.splice(i, 2)[1]; };
const by = opt('by', 'kb'), hands = opt('hands', 'orta'), day = opt('day', ''), secs = Number(opt('secs', 420)), quality = opt('quality', 'medium'), view = opt('view', '');
const [base, out, ...only] = args, touch = by === 'touch';
mkdirSync(out, { recursive: true });

/** In the page: the pilot's wishes, turned into what the device sends. */
async function sit({ id, by, hands }) {
  const { pilotOf, HANDS } = await import('/tests/savas-pilots.mjs');
  const g = window.__game, rt = g.mission, fly = pilotOf(id, HANDS[hands]), want = { pitch: 0, roll: 0, yaw: 0, brake: 0, throttle: g.input.state.throttle };
  const qa = window.__savas = { best: 0, held: 0, frames: [], says: [], lost: 0, box: null };
  const key = (code, on) => window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, key: code, bubbles: true, cancelable: true })), down = new Set();
  const press = (code, on) => { if (on !== down.has(code)) { on ? down.add(code) : down.delete(code); key(code, on); } };
  const pad = { id: 'Standard pad', index: 0, connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
  if (by === 'pad') { navigator.getGamepads = () => [pad]; window.dispatchEvent(new Event('gamepadconnected')); }
  const zone = document.querySelector('.gkx-zone'), thr = document.querySelector('.gkx-thr');
  const at = (el, type, id, x, y) => el.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 11, clientX: x, clientY: y, bubbles: true, cancelable: true, buttons: type === 'pointerup' ? 0 : 1 }));
  let live = false, zx = 0, zy = 0, last = performance.now(), acc = 0;
  const button = (i, v) => { pad.buttons[i].value = v; pad.buttons[i].pressed = v > 0.5; };
  const step = (t) => {
    const dt = Math.min(0.1, (t - last) / 1000); last = t;
    if (rt.phase === 'result') { for (const c of [...down]) press(c, false); if (live) at(zone, 'pointerup', 11, zx, zy); qa.over = true; return; }
    requestAnimationFrame(step);
    if (rt.phase !== 'run') return;
    qa.frames.push(dt * 1000);
    const f = g.flight, s = g.input.state, y = rt.systems.combat, me = y.enc.units[0];
    qa.best = me.holds; qa.held = me.held; qa.beaten = y.beaten; qa.t = (qa.t || 0) + dt; qa.dist = y.focus ? y.focus.distanceTo(f.position) : -1; qa.alt = f.position.y; qa.kt = f.airspeed * 1.944;
    for (acc += dt; acc >= 1 / 60; acc -= 1 / 60) fly(f, want, rt);
    const p = Math.max(-1, Math.min(1, want.pitch)), r = Math.max(-1, Math.min(1, want.roll)), lever = want.throttle - s.throttle;
    if (by === 'kb') {
      press('KeyS', p > 0.08 && s.pitch < p); press('KeyW', p < -0.08 && s.pitch > p);
      press('KeyD', r > 0.06 && s.roll < r); press('KeyA', r < -0.06 && s.roll > r);
      press('ShiftLeft', lever > 0.04 && !(down.has('ShiftLeft') && Math.floor(t / 400) % 3 === 0)); press('KeyZ', lever < -0.04); press('KeyB', want.brake > 0.5 && f.onGround);
    } else if (by === 'pad') {
      const curve = (v) => Math.sign(v) * (0.12 + 0.88 * Math.sqrt(Math.abs(v))) * (Math.abs(v) > 0.02 ? 1 : 0);      // (the dead zone and the curve taken back)
      pad.axes[0] = curve(r); pad.axes[1] = curve(p); button(7, lever > 0.04 ? 1 : 0); button(6, lever < -0.04 ? 1 : 0); pad.timestamp = t;
      if (lever > 0.04 && Math.floor(t / 400) % 3 === 0) button(7, 0);
    } else {
      const b = zone.getBoundingClientRect(), R = document.querySelector('.gkx-stick').offsetWidth / 2 || 60;
      if (!live) { live = true; zx = b.left + b.width * 0.5; zy = b.top + b.height * 0.55; at(zone, 'pointerdown', 11, zx, zy); }
      const c = (v) => Math.sign(v) * Math.sqrt(Math.abs(v)) * R;
      at(zone, 'pointermove', 11, zx + c(r), zy + c(p));
      if (Math.abs(lever) > 0.03) g.input.setTouchLever(want.throttle);
    }
  };
  requestAnimationFrame(step);
}

const browser = await chromium.launch({ args: ['--mute-audio', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
let bad = 0;
for (const id of MISSIONS.map((m) => m.id).filter((x) => !only.length || only.includes(x))) {
  const page = await newSilentPage(browser, touch ? { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 720 } }), errors = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GL Driver Message|GPU stall|ReadPixels/.test(m.text())) errors.push(`${m.type()}: ${m.text().slice(0, 220)}`); });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`http ${r.status()} ${new URL(r.url()).pathname}`); });
  const name = `${id}-${by}${view ? `-${view}` : ''}`, shot = (k) => page.screenshot({ path: `${out}/${name}-${k}.jpg`, type: 'jpeg', quality: 88 });
  const u = new URL(`index.html?map=tr&mission=${id}&telemetry=0&quality=${quality}${day ? `&daily=${day}` : ''}${touch ? '&touch=1' : ''}`, base);
  const t0 = Date.now(); let r = null;
  try {
    await page.goto(u.href, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__game?.mission && window.__game.flight && window.__game.readyAt, null, { timeout: 120000, polling: 250 });
    const load = (Date.now() - t0) / 1000;
    await page.waitForTimeout(1200); await shot('0-kart');
    const start = page.getByRole('button', { name: /^(Başla|Başlat)/ }).first();
    if (await start.isVisible().catch(() => false)) touch ? await start.tap() : await start.click();
    await page.evaluate(sit, { id, by, hands });
    if (view) await page.evaluate((v) => window.__game.cameraRig.setMode?.(v), view);
    const done = {}, once = async (k, on) => { if (on && !done[k]) { done[k] = 1; await shot(k); } };
    for (;;) {
      await page.waitForTimeout(200);
      const q = await page.evaluate(() => { const s = window.__savas; return { best: s.best, held: s.held, t: s.t || 0, dist: s.dist, over: s.over, beaten: s.beaten, alt: s.alt, kt: s.kt }; });
      await once('1-basta', q.t > 4); await once('2-yakin', q.dist > 0 && q.dist < 900); await once('3-kilit', q.best > 2.4); await once('4-arkada', q.held > 1.4); await once('5-orta', q.t > 75);
      if (q.over || q.t > secs || Date.now() - t0 > (secs + 90) * 1000) break;
    }
    await page.waitForTimeout(1800); await shot('9-son');
    r = await page.evaluate(() => { const m = window.__game.mission, f = window.__savas.frames.slice(30).sort((a, b) => a - b), x = m.result; return { ok: !!x?.ok, stars: x?.stars, score: x?.score, reason: x?.reason, time: Math.round(x?.time || 0), p50: f[f.length >> 1], p95: f[Math.floor(f.length * 0.95)], max: f[f.length - 1], over50: f.filter((v) => v > 50).length, kind: window.__game.input.kind }; });
    r.load = load;
  } catch (e) { r = { ok: false, reason: `araç: ${e.message.split('\n')[0]}` }; await shot('9-hata').catch(() => {}); }
  if (!r.ok || errors.length) bad++;
  console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${name}  ${r.ok ? `${r.stars}★ ${r.score}` : r.reason} · ${r.time ?? '-'} sn · yükleme ${r.load?.toFixed(1)} sn · kare ${r.p50?.toFixed(1)}/${r.p95?.toFixed(1)} ms, en uzun ${r.max?.toFixed(0)}, 50 ms üstü ${r.over50} · ${r.kind}${errors.length ? `\n      ${[...new Set(errors)].slice(0, 6).join('\n      ')}` : ''}`);
  writeFileSync(`${out}/${name}.json`, JSON.stringify({ ...r, errors }, null, 1));
  await page.context().close();
}
await browser.close();
process.exit(bad ? 1 : 0);
