#!/usr/bin/env node
// The rescue missions in the browser, flown by the pilot of tests/tr-heli-pilot.mjs: straight into the mission (--by direct), or
// through real key events, a standard pad, or the touch stick and slider. Pictures of what matters from the player's seat and
// from beside it.
//
//   node tools/qa/rescue-missions.mjs http://127.0.0.1:5203/ <out dir> [mission …] [--by direct|kb|pad|touch] [--near] [--last] [--part 1]
//        [--secs 420] [--quality medium] [--view cockpit] [--sun -12] [--at 4] [--size 1280x720] [--hands beginner] [--query "a=1&b=2"]
//   --near  start a few hundred metres before the first task     --last  only the last task (the pad with the ambulance)
//   --part  only the task of this number, from 0 (1 in the forest fire: the water)
//   --plain no pictures on the way (each costs a long frame): for the frame times
//   --sun   another height of the sun, degrees (night: -12, a night page then and the landing light on)      --at    how many missions at a time
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { newSilentPage } from './silent-page.mjs';
import { MISSIONS } from '../../src/missions/tr/rescue.js';

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args.splice(i, 2)[1]; }, flag = (k) => { const i = args.indexOf(`--${k}`); return i >= 0 && !!args.splice(i, 1); };
const by = opt('by', 'direct'), secs = Number(opt('secs', 420)), quality = opt('quality', 'medium'), view = opt('view', ''), sun = opt('sun', ''), many = Number(opt('at', 1)), hands = opt('hands', ''), query = opt('query', ''), [W, Hh] = opt('size', '1280x720').split('x').map(Number), part = opt('part', ''), near = flag('near') || part !== '', last = flag('last');
const plain = flag('plain'), [base, out, ...only] = args, touch = by === 'touch';
mkdirSync(out, { recursive: true });

/** Appended to the mission file on its way to the page: another start, another sun. */
const change = `
;for (const m of MISSIONS) { if (${sun !== '' && Number(sun) < 0}) m.night = true; const b = m.build; m.build = (p) => { const x = b(p), near = ${near}, last = ${last};
  if (${JSON.stringify(sun)} !== '') x.sun = { ...x.sun, el: Number(${JSON.stringify(sun)}) };
  if (last) x.objectives = x.objectives.slice(-1);
  if (${JSON.stringify(part)} !== '') x.objectives = x.objectives.slice(${Number(part)}, ${Number(part) + 1}), x.rescue.full = false;
  if (near || last) { const t = x.objectives[0], T = t.man || (t.x != null ? t : x.rescue.fire), h = x.start.hdg * Math.PI / 180, d = t.type === 'drop' ? 900 : 420, y = t.y ?? 260;
    x.start = { ...x.start, x: T.x - Math.sin(h) * d, z: T.z + Math.cos(h) * d, alt: y + (t.type === 'drop' ? 110 : 60), kt: 45 }; }
  return x; }; }
`;

/** In the page: the pilot at the stick, and what is worth a picture. */
async function sit({ by, hands, view }) {
  const { heliPilot } = await import('/tests/tr-heli-pilot.mjs');
  const HANDS = { '': {}, beginner: { lag: 0.35, keys: true, late: 1.7, wander: 5, think: 1.6, kt: 75, noise: 0.25 } };
  const g = window.__game, rt = g.mission, S = rt.systems.rescue, orig = rt.control.bind(rt), pilot = heliPilot(g.world, HANDS[hands]), qa = window.__rescue = { slow: [], when: [], seen: new Set(), count: 0, frames: [], tag: '', t: 0, says: [], had: new Set(g.renderer.info.programs.map((p) => p.cacheKey)), late: () => g.renderer.info.programs.filter((p) => !qa.had.has(p.cacheKey)).map((p) => p.name || p.cacheKey.slice(0, 40)) };
  const key = (code, on) => window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, key: code, bubbles: true, cancelable: true })), down = new Set();
  const press = (code, on) => { if (on !== down.has(code)) { on ? down.add(code) : down.delete(code); key(code, on); } };
  const wish = { pitch: 0, roll: 0, yaw: 0, throttle: g.input.state.throttle, brake: 0 }, flight = () => g.view || g.flight;
  if (view) (g.cameraRig.setView || g.cameraRig.setMode)?.call(g.cameraRig, view);
  if (by === 'direct') {
    let acc = 0;
    rt.control = (inp, dt) => { wish.throttle = inp.throttle; for (acc += dt; acc >= 1 / 60 - 1e-6; acc -= 1 / 60) pilot(flight(), wish, rt); return orig(wish, dt); };
  }
  // a camera beside it: [what, from it] in metres; the player's own when null
  let cam = null; const up = g.cameraRig.update.bind(g.cameraRig);
  g.cameraRig.update = (...a) => { const r = up(...a); if (cam) { const c = window.__cam || (window.__cam = g.camera || g.cameraRig.camera), [p, e] = cam(); c.position.set(p[0] + e[0], p[1] + e[1], p[2] + e[2]); c.up.set(0, 1, 0); c.lookAt(p[0], p[1], p[2]); c.updateMatrixWorld(true); } return r; };
  qa.look = (n) => { const p = flight().position, w = S.current && S.current.def || {}, near = w.x != null ? [w.x, w.y, w.z] : null, hel = () => [p.x, p.y, p.z], him = () => { const o = g.scene.getObjectByName('rescue_site'); return o ? o.position.toArray() : near || hel(); };      // (him: who waits there, not the place beside him where one lands)
    cam = !n ? null : { side: () => [hel(), [16, 3, -13]], men: () => { const B = []; g.scene.traverse((o) => { if (o.name === 'rescue_bearer' && o.visible) B.push(o); }); if (B.length > 1) { const a = B[0].getWorldPosition(p.clone()), b = B[1].getWorldPosition(p.clone()), m = [(a.x + b.x) / 2, (a.y + b.y) / 2 + 1, (a.z + b.z) / 2], dx = m[0] - p.x, dz = m[2] - p.z, L = Math.hypot(dx, dz) || 1; return [m, [dx / L * 4 + dz / L * 5.5, 2, dz / L * 4 - dx / L * 5.5]]; } const q = him(); return [[q[0], q[1] + 1.2, q[2]], [6, 2.4, 7]]; }, wide: () => [near ? [(near[0] + p.x) / 2, (near[1] + p.y) / 2, (near[2] + p.z) / 2] : hel(), [30, 9, 34]], far: () => { const f = S.fire ? S.run.mid : near ? { x: near[0], y: near[1], z: near[2] } : p; return [[f.x, f.y + 70, f.z], [-300, 150, 520]]; }, face: () => { const q = him(); return [[q[0], q[1] + 1.2, q[2]], [-3.2, 0.8, -3.6]]; }, pad: () => { const a = g.scene.getObjectByName('ambulance'), v = a && a.getWorldPosition(p.clone()); return v ? [[v.x, v.y + 1.2, v.z], [-7, 2.6, -9]] : [hel(), [16, 3, -13]]; } }[n]; };
  const pad = { id: 'Standard pad', index: 0, connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
  if (by === 'pad') { navigator.getGamepads = () => [pad]; window.dispatchEvent(new Event('gamepadconnected')); }
  const zone = document.querySelector('.gkx-zone'), at = (el, type, id, x, y) => el.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 11, clientX: x, clientY: y, bubbles: true, cancelable: true, buttons: type === 'pointerup' ? 0 : 1 }));
  let live = false, zx = 0, zy = 0, lastT = performance.now(), acc = 0; const button = (i, v) => { pad.buttons[i].value = v; pad.buttons[i].pressed = v > 0.5; }, raw = { pitch: 0, roll: 0, yaw: 0, throttle: 0.5, brake: 0 };
  const step = (t) => {
    const dt = Math.min(0.1, (t - lastT) / 1000); lastT = t;
    if (rt.phase === 'result') { for (const c of [...down]) press(c, false); if (live) at(zone, 'pointerup', 11, zx, zy); qa.over = true; qa.tag = 'son'; return; }
    requestAnimationFrame(step);
    if (rt.phase !== 'run') return;
    qa.t += dt; qa.frames.push(dt * 1000); if (dt > 0.05) qa.slow.push(`${qa.t.toFixed(0)} s ${Math.round(dt * 1000)} ms${cam ? ' (picture)' : ''}`);
    const P = g.renderer.info.programs; if (P.length !== qa.count) { qa.count = P.length; for (const p of P) if (!qa.had.has(p.cacheKey) && !qa.seen.has(p.cacheKey)) { qa.seen.add(p.cacheKey); qa.when.push(`${p.name || p.cacheKey.slice(0, 24)} @${qa.t.toFixed(0)} s ${qa.tag}${cam ? ' (picture)' : ''}`); } }
    const c = S.current, w = c && c.winch, b = c && c.come, k = c ? c.def.type : '';
    const kind = rt.objective ? rt.objective.def : null;
    qa.tag = w ? `vinc-${w.state}${w.state === 'up' && w.len < w.need * 0.45 ? '2' : ''}` : b ? `biniş-${b.state}` : S.dropped ? (S.tank.dropping ? 'atis' : 'dustu') : S.pumping ? (S.tank.litres > 1400 ? 'su2' : 'su') : k === 'pad' ? (Math.hypot(kind.x - flight().position.x, kind.z - flight().position.z) < 120 ? 'pist' : 'donus') : k;
    if (b && b.state === 'wait') { const q = flight().position, h = q.y - g.world.getGroundHeight(q.x, q.z); if (h > 2.6 && h < 8) qa.tag = 'konma'; }      // (just before the wheels touch: what the rotor blows up)
    qa.obj = k;
    if (by === 'direct') return;
    for (acc += dt; acc >= 1 / 60; acc -= 1 / 60) { raw.throttle = g.input.state.throttle; pilot(flight(), raw, rt); }
    const s = g.input.state, p = Math.max(-1, Math.min(1, raw.pitch)), r = Math.max(-1, Math.min(1, raw.roll)), y = Math.max(-1, Math.min(1, raw.yaw)), lever = raw.throttle - s.throttle;
    // (a hand that lowers the lever slowly, out of the hold: less than a frame's worth of a key, held all the same)
    const down_ = flight().autopilot.on && lever < -0.0004, least = HANDS[hands]?.keys ? 0.002 : 0.012;
    if (by === 'kb') {
      press('KeyS', p > 0.08 && s.pitch < p); press('KeyW', p < -0.08 && s.pitch > p); press('KeyD', r > 0.06 && s.roll < r); press('KeyA', r < -0.06 && s.roll > r); press('KeyE', y > 0.1); press('KeyQ', y < -0.1);
      press('ShiftLeft', lever > least); press('KeyZ', lever < -least || down_);
    } else if (by === 'pad') {
      const curve = (v) => Math.sign(v) * (0.12 + 0.88 * Math.sqrt(Math.abs(v))) * (Math.abs(v) > 0.02 ? 1 : 0);
      pad.axes[0] = curve(r); pad.axes[1] = curve(p); pad.axes[2] = curve(y); button(7, lever > 0.012 ? Math.min(1, lever * 12) : 0); button(6, lever < -0.012 ? Math.min(1, -lever * 12) : down_ ? 0.35 : 0); pad.timestamp = t;
    } else {
      const q = zone.getBoundingClientRect(), R = document.querySelector('.gkx-stick').offsetWidth / 2 || 60, c = (v) => Math.sign(v) * Math.sqrt(Math.abs(v)) * R;
      if (!live) { live = true; zx = q.left + q.width * 0.5; zy = q.top + q.height * 0.55; at(zone, 'pointerdown', 11, zx, zy); }
      at(zone, 'pointermove', 11, zx + c(r), zy + c(p)); if (Math.abs(lever) > 0.01) g.input.setTouchLever(raw.throttle); else if (down_ || Math.abs(lever) > least) g.input.setTouchLever(Math.max(0, s.throttle + Math.sign(lever) * dt * 0.25));
    }
  };
  requestAnimationFrame(step);
}

/** tag → the cameras to take there ('' = the player's own picture). */
const SHOTS = { drop: ['', 'far'], atis: ['', 'side', 'far'], dustu: ['', 'far'], fill: [''], su: ['', 'side'], su2: ['side'], find: [''], 'vinc-idle': ['', 'face'], 'vinc-down': ['', 'wide'], 'vinc-work': ['men', 'side'], 'vinc-up': ['wide'], 'vinc-up2': ['side'], 'biniş-wait': ['', 'men'], konma: ['', 'side', 'wide'], 'biniş-go': ['', 'men', 'side'], 'biniş-pick': ['men', 'face'], 'biniş-come': ['', 'men', 'side'], 'biniş-load': ['side'], donus: ['', 'side'], pist: ['', 'pad'], son: [''] };

const browser = await chromium.launch({ args: ['--mute-audio', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
let bad = 0;
async function one(id) {
  const page = await newSilentPage(browser, touch ? { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } : { viewport: { width: W, height: Hh } }), errors = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GL Driver Message|GPU stall|ReadPixels/.test(m.text())) errors.push(`${m.type()}: ${m.text().slice(0, 700)}`); });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message} ${(e.stack || '').split('\n').slice(1, 4).join(' ')}`));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`http ${r.status()} ${new URL(r.url()).pathname}`); });
  if (near || last || sun !== '') await page.route(/\/src\/missions\/tr\/rescue\.js/, async (r) => { const a = await r.fetch(); await r.fulfill({ response: a, body: `${await a.text()}${change}` }); });
  const name = `${id.replace('tr-', '')}-${by}${view ? `-${view}` : ''}${sun !== '' ? '-gece' : ''}${last ? '-son' : ''}`; let n = 0; const shot = (k) => page.screenshot({ path: `${out}/${name}-${String(n++).padStart(2, '0')}-${k}.jpg`, type: 'jpeg', quality: 86 });
  const u = new URL(`index.html?map=tr&mission=${id}&telemetry=0&look=cinema&quality=${quality}${touch ? '&touch=1' : ''}${query ? `&${query}` : ''}`, base), t0 = Date.now(); let r = null;
  try {
    await page.goto(u.href, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__game?.mission && window.__game.flight && window.__game.readyAt, null, { timeout: 150000, polling: 250 });
    const load = (Date.now() - t0) / 1000;
    await page.waitForTimeout(1000); await shot('kart');
    const start = page.getByRole('button', { name: /^(Başla|Başlat)/ }).first();
    if (await start.isVisible().catch(() => false)) touch ? await start.tap() : await start.click();
    await page.evaluate(sit, { by, hands, view }); if (sun !== '' && Number(sun) < 0) await page.evaluate(() => { window.__game.flight.lights.landing = true; });      // (the lamp under the nose, as any crew has it on)
    const done = {};
    for (;;) {
      await page.waitForTimeout(150);
      const q = await page.evaluate(() => { const s = window.__rescue; return { t: s.t, over: s.over, tag: s.tag }; });
      if (q.tag && !done[q.tag] && q.t > 1.5) { done[q.tag] = 1; for (const c of plain ? [] : SHOTS[q.tag] || []) { if (!touch || !c) { await page.evaluate((k) => window.__rescue.look(k), c); await page.waitForTimeout(c ? 120 : 260); await shot(`${q.tag}${c ? `-${c}` : ''}`); } } await page.evaluate(() => window.__rescue.look('')); }
      if (q.over || q.t > secs || Date.now() - t0 > (secs + 200) * 1000) break;
    }
    await page.waitForTimeout(1500); await shot('kart2');
    r = await page.evaluate(() => { const m = window.__game.mission, f = window.__rescue.frames.slice(30).sort((a, b) => a - b), x = m.result; return { ok: !!x?.ok, stars: x?.stars, score: x?.score, reason: x?.reason || (x ? '' : 'bitmedi'), time: Math.round(x?.time || window.__rescue.t), p50: f[f.length >> 1], p95: f[Math.floor(f.length * 0.95)], max: f[f.length - 1], long: f.filter((q) => q > 50).length }; });
    r.load = load; r.late = await page.evaluate(() => window.__rescue.late()); [r.when, r.slow] = await page.evaluate(() => [window.__rescue.when, window.__rescue.slow]);
  } catch (e) { r = { ok: false, reason: `araç: ${e.message.split('\n')[0]}` }; await shot('hata').catch(() => {}); }
  if (!r.ok || errors.length) bad++;
  console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${name}  ${r.ok ? `${r.stars}★ ${r.score}` : r.reason} · ${r.time ?? '-'} sn · yükleme ${r.load?.toFixed(1)} sn · kare ${r.p50?.toFixed(1)}/${r.p95?.toFixed(1)} ms, en uzun ${r.max?.toFixed(0)}, 50 ms üstü ${r.long}${r.late?.length ? `, uçuşta derlenen: ${r.late.join(', ')}` : ''}${errors.length ? `\n   ${[...new Set(errors)].slice(0, 6).join('\n   ')}` : ''}`);
  writeFileSync(`${out}/${name}.json`, JSON.stringify({ ...r, errors }, null, 1));
  await page.context().close();
}
const list = MISSIONS.map((m) => m.id).filter((x) => !only.length || only.some((q) => x.includes(q)));
await Promise.all(Array.from({ length: many }, async () => { while (list.length) await one(list.shift()); }));
await browser.close();
process.exit(bad ? 1 : 0);
