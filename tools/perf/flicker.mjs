#!/usr/bin/env node
// Does the picture flicker while the camera moves? Two surfaces that share a depth swap places from one frame to the next, and no still picture shows it.
//   node tools/perf/flicker.mjs --base http://127.0.0.1:5310 [--ways "log=&depth=log,rz=&depth=rz"] [--shots <dir>] [--only <regexp>] [--frames 40] [--engine webkit | --channel chrome] [--one-depth] [--extra '&device=tablet&touch=1']
// The aircraft goes along a straight line, frames are driven by hand at 1/60 s and read back whole. A pixel flickers in a frame when it differs from
// the frame before and from the frame after by more than 24 of 255, both times in the same direction, while those two agree within 8.
// Printed: such pixels per frame and million pixels (mean, and the worst block of 32 x 32 px: how many of its pixels, in percent). Compare ways of drawing with each other:
// thin things far away flicker a little in all of them. --one-depth: every sample of a pixel gets the depth of its middle, as log depth has it (a test, slow).
// --shots: where it happened, over the middle frame, in red.
import fs from 'node:fs';
import path from 'node:path';
import { chromium, webkit } from 'playwright';
import { newSilentPage } from '../qa/silent-page.mjs';
import { free } from './win/free.mjs';

const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const base = arg('--base', process.env.PERF_BASE || 'http://127.0.0.1:5310').replace(/\/$/, ''), frames = +arg('--frames', 40), shots = arg('--shots'), extra = arg('--extra', '');
const ways = arg('--ways', 'log=&depth=log,rz=&depth=rz').split(',').map((s) => { const i = s.indexOf('='); return [s.slice(0, i), s.slice(i + 1)]; });
const only = arg('--only') ? new RegExp(arg('--only')) : null, engine = arg('--engine') === 'webkit' ? webkit : chromium;
const report = arg('--out', process.env.PERF_OUT && path.join(process.env.PERF_OUT, 'flicker.txt'));
if (shots) fs.mkdirSync(shots, { recursive: true });
if (report) fs.mkdirSync(path.dirname(report), { recursive: true });
const say = (...a) => { console.log(...a); if (report) fs.appendFileSync(report, a.join(' ') + '\n'); };

// places where surfaces lie close together: airport ground in layers (near, on the approach, from far), the shore, a city far away, the cockpit
const LTFM = { map: 'ist', spawn: 'IST-AIR-BOGAZ', x: -21448.8, z: -25839.4, hdg: 358.02 }, SEA = { map: 'ist', spawn: 'IST-AIR-BOGAZ', x: 3842, z: -582, hdg: 20 }, KSFO = { map: 'sf', spawn: 'AIR-CITY', x: 1531.7, z: 573.4, hdg: 297.43 };
const AT = [
  { ...LTFM, id: 'ltfm-ground', back: 60, agl: 4, v: 70 }, { ...LTFM, id: 'ltfm-final', back: 2500, agl: 130, v: 80 }, { ...LTFM, id: 'ltfm-far', back: 12000, agl: 900, v: 150 },
  { ...SEA, id: 'bosphorus', agl: 400, v: 150 }, { ...SEA, id: 'bosphorus-high', agl: 4000, v: 220 }, { ...SEA, id: 'bosphorus-cockpit', agl: 400, v: 150, cam: 'cockpit' },
  { ...KSFO, id: 'ksfo-ground', back: 60, agl: 4, v: 70 }, { ...KSFO, id: 'ksfo-far', back: 9000, agl: 700, v: 150 },
];

function inPage() {
  const g = window.__game, r = g.renderer, gl = r.getContext(), real = window.requestAnimationFrame;
  window.__fl = async (p, n, draw) => {
    const w = g.world, f = g.flight, gh = (x, z) => Math.max(0, w.getGroundHeight(x, z) || 0);
    const rad = p.hdg * Math.PI / 180, back = p.back || 0, x0 = p.x - Math.sin(rad) * back, z0 = p.z + Math.cos(rad) * back;
    f.__step ||= f.step; f.step = f.__step; g.paused = false;
    const alt = p.agl + gh(p.x, p.z);
    f.reset({ x: x0, z: z0, heading: rad, altitude: alt, speed: g.def.spec.spawnSpeed }, w);
    const q = f.quaternion.clone(); let s = 0, v = 0;
    f.step = (dt) => { s += v * dt; f.position.set(x0 + Math.sin(rad) * s, alt, z0 - Math.cos(rad) * s); f.quaternion.copy(q); f.velocity?.set(Math.sin(rad) * v, 0, -Math.cos(rad) * v); };
    g.cameraRig.setMode(p.cam || 'chase'); g.cameraRig.reset?.();
    if (p.cam === 'cockpit' && g.loadCockpit) { const l = g.loadCockpit; g.loadCockpit = null; l(); }
    // the world comes in
    const sig = () => { const t = w.terrain.stats || {}, c = ((w.layers || []).find((l) => l.object?.name === 'city') || {}).stats || {}, m = r.info.memory; return [(t.inflight || 0) + (t.pending || 0) + (c.queued || 0) + (c.active || 0), m.textures, m.geometries].join(); };
    let last = '', still = 0; for (let i = 0; i < 120 && still < 10; i++) { await new Promise((k) => setTimeout(k, 500)); const now = sig(); still = now === last && now.startsWith('0,') ? still + 1 : 0; last = now; }
    // frames by hand
    let cbs = [], at = 0; await new Promise((k) => real((t) => { at = t; k(); })); window.requestAnimationFrame = (c) => { cbs.push(c); return 1; }; await new Promise((k) => setTimeout(k, 100));
    v = p.v; const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, grey = [], px = new Uint8Array(W * H * 4); let mid = null;
    for (let i = 0; i < n + 6; i++) {
      at += 1000 / 60; const c = cbs; cbs = []; for (const k of c) k(at); if (i < 6) { gl.finish(); continue; }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const y = new Uint8Array(W * H); for (let j = 0, k = 0; j < y.length; j++, k += 4) y[j] = (px[k] * 54 + px[k + 1] * 183 + px[k + 2] * 19) >> 8; grey.push(y); if (i === 6 + (n >> 1)) mid = px.slice();
    }
    const at2 = performance.now(); if (at > at2) await new Promise((k) => setTimeout(k, at - at2 + 40)); window.requestAnimationFrame = real; for (const k of cbs) real(k);
    const hit = new Uint16Array(W * H); let all = 0;
    for (let t = 1; t + 1 < grey.length; t++) { const a = grey[t - 1], b = grey[t], c = grey[t + 1]; for (let j = 0; j < b.length; j++) { const u = b[j] - a[j], w2 = b[j] - c[j]; if (((u > 24 && w2 > 24) || (u < -24 && w2 < -24)) && Math.abs(a[j] - c[j]) <= 8) { hit[j]++; all++; } } }
    let worst = 0, wx = 0, wy = 0; for (let y = 0; y + 32 <= H; y += 32) for (let x = 0; x + 32 <= W; x += 32) { let k = 0; for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++) k += hit[(y + j) * W + x + i]; if (k > worst) { worst = k; wx = x; wy = H - y - 32; } }
    const T = grey.length - 2, out = { perM: all / T / (W * H) * 1e6, worst: worst / T / 1024 * 100, at: [wx, wy], size: [W, H], reversed: !!r.capabilities.reversedDepthBuffer, city: ((w.layers || []).find((l) => l.object?.name === 'city') || {}).stats?.loaded, still };
    if (draw) { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), d = x.createImageData(W, H); for (let y = 0; y < H; y++) for (let i = 0; i < W; i++) { const s2 = ((H - 1 - y) * W + i), o = (y * W + i) * 4, h = Math.min(1, hit[s2] / 6); for (let k = 0; k < 3; k++) d.data[o + k] = mid[s2 * 4 + k] * (1 - h) + (k === 0 ? 255 * h : 0); d.data[o + 3] = 255; } x.putImageData(d, 0, 0); out.shot = c.toDataURL('image/jpeg', .9).split(',')[1]; }
    return out;
  };
}

await free();   // (Windows: not while somebody uses the computer)
const b = await engine.launch(engine === chromium ? { channel: arg('--channel'), headless: process.platform !== 'win32', args: ['--mute-audio', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : []), ...(process.env.PERF_CARD === 'high' ? ['--force_high_performance_gpu'] : process.env.PERF_CARD === 'low' ? ['--force_low_power_gpu'] : [])] } : {});
let bad = 0;
for (const [name, query] of ways) {
  await free();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 }), page = await newSilentPage(ctx);
  page.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 200)));
  if (process.argv.includes('--one-depth')) await page.route('**/*.js', async (r) => {
    const a = await r.fetch(), t = await a.text(), chunk = /(gl_FragDepth = vIsPerspective == 0\.0 \? gl_FragCoord\.z : log2\( vFragDepth \) \* logDepthBufFC \* 0\.5;)(\s|\\n|\\t)*#endif/;
    await r.fulfill({ response: a, body: chunk.test(t) ? t.replace(chunk, (m, x) => m.replace(/#endif$/, '#else' + (m.includes('\n') ? '\n' : '\\n') + 'gl_FragDepth = gl_FragCoord.z;' + (m.includes('\n') ? '\n' : '\\n') + '#endif')) : t });
  });
  await page.addInitScript(() => { try { localStorage.setItem('gokyuzu.settings', JSON.stringify({ tutorial: false, muted: true, radio: 'off' })); } catch { /* storage off */ } });
  let open = '';
  for (const p of AT.filter((a) => !only || only.test(a.id))) {
    if (open !== p.map) { open = p.map; await page.goto(`${base}/?aircraft=f16&map=${p.map}&spawn=${p.spawn}&quality=${arg('--quality', 'high')}&pr=1&fps=0&telemetry=0${query}${extra}`); await page.waitForFunction(() => window.__game?.readyAt && window.__game.flight, null, { timeout: 120000 }); await page.evaluate(inPage); await page.waitForTimeout(3000); }
    const o = await page.evaluate(([a, n, d]) => window.__fl(a, n, d), [p, frames, !!shots]).catch((e) => ({ error: e.message.slice(0, 200) }));
    if (o.error) { bad++; say(name.padEnd(8), p.id.padEnd(20), o.error); continue; }
    if (o.shot) fs.writeFileSync(path.join(shots, `${p.id}-${name}.jpg`), Buffer.from(o.shot, 'base64'));
    say(name.padEnd(8), p.id.padEnd(20), `${o.perM.toFixed(0)} px per frame and million`.padStart(34), `  worst block ${o.worst.toFixed(1)} % at ${o.at}`, `  city tiles ${o.city}${o.still < 10 ? ', still loading' : ''}`, o.reversed ? ' (reversed depth)' : '');
  }
  await ctx.close();
}
await b.close(); process.exit(bad ? 1 : 0);
