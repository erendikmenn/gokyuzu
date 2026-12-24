#!/usr/bin/env node
// What the browser's graphics process does its processor time for. On an integrated card it needs as long for a picture as the page's own script does, and
// no profile names it. Here one thing after another is left out of the picture (the aircraft, the city, the shadow pass, uploads, the instruments) or one
// kind of command is sent twice, in turn with the picture as it is; the difference is what it costs, in the page, in the graphics process and (--uncapped) in the time between two pictures.
//   PERF_BASE=http://localhost:5310/ node tools/perf/gl-cost.mjs [--map ist] [--quality medium] [--rounds 3] [--ms 2500] [--only aircraft,shadow] [--extra '&once=0'] [--uncapped] [--parts] [--size 640x360]
import { launch, openGame, arg, save, sleep } from './lib.mjs';

const map = arg('--map', 'ist'), quality = arg('--quality', 'medium'), rounds = +arg('--rounds', 3), ms = +arg('--ms', 2500), only = arg('--only', ''), aircraft = arg('--aircraft', 'f16');
const [width, height] = arg('--size', '1920x1080').split('x').map(Number);
const { browser, page, log } = await launch({ width, height, dpr: 1, uncapped: process.argv.includes('--uncapped') });
await page.addInitScript(() => {
  const P = WebGL2RenderingContext.prototype, C = window.__cost = { twice: '', drop: '', n: {}, count: false };
  const kinds = { uniforms: /^uniform(\d|Matrix)\w*v?$/, buffers: /^bufferSubData$/, pictures: /^texSubImage/, draws: /^draw(Elements|Arrays)/, binds: /^(bindTexture|activeTexture|bindVertexArray|useProgram|bindBuffer)$/, states: /^(enable|disable|depthMask|depthFunc|frontFace|cullFace|blendFuncSeparate|colorMask|polygonOffset)$/ };
  for (const [kind, re] of Object.entries(kinds)) for (const k of Object.getOwnPropertyNames(P)) {
    if (!re.test(k) || typeof P[k] !== 'function') continue;
    const f = P[k];
    P[k] = function (...a) {
      if (C.count) C.n[kind] = (C.n[kind] || 0) + 1;
      if (C.drop === kind) return undefined;
      const r = f.apply(this, a);
      if (C.twice === kind) {
        if (kind !== 'draws') f.apply(this, a);
        else { const b = a.slice(); b[k.startsWith('drawArrays') ? 2 : 1] = 3; if (/Instanced$/.test(k)) b[b.length - 1] = 1; f.apply(this, b); }   // (one triangle: the command, not the card's work)
      }
      return r;
    };
  }
  // the drawn instruments keep the picture they have: nothing is painted on a canvas that is on the page
  const D = CanvasRenderingContext2D.prototype;
  for (const k of Object.getOwnPropertyNames(D)) { const d = Object.getOwnPropertyDescriptor(D, k), f = d.value; if (typeof f !== 'function' || /^(measure|create|get|is|constructor|save|restore)/.test(k)) continue; D[k] = function (...a) { if (C.still && this.canvas.isConnected) return undefined; return f.apply(this, a); }; }
});
await openGame(page, { spawn: map === 'ist' ? 'IST-AIR-BOGAZ' : 'AIR-CITY', aircraft, quality, pr: 1, extra: `${map === 'ist' ? '&map=ist' : ''}&telemetry=0&fps=0${arg('--extra', '')}` });
await page.evaluate(() => { window.__game.paused = false; });
await sleep(12000);

await page.evaluate((parts) => {
  const g = window.__game, C = window.__cost, named = (re) => g.scene.children.filter((o) => re.test(o.name)), sm = g.renderer.shadowMap;
  const hide = (re) => { let was = []; return [() => { was = named(re).map((o) => [o, o.visible]); for (const [o] of was) o.visible = false; }, () => { for (const [o, v] of was) o.visible = v; }]; };
  const twice = (k) => [() => { C.twice = k; }, () => { C.twice = ''; }], drop = (k) => [() => { C.drop = k; }, () => { C.drop = ''; }];
  let render = null;
  C.states = {
    aircraft: hide(/_rig$/), city: hide(/^city$/), landmarks: hide(/^landmarks$/), airports: hide(/^airports$/), ground: hide(/^sf-terrain$/),
    shadow: [() => { sm.autoUpdate = false; sm.needsUpdate = false; }, () => { sm.autoUpdate = true; }],
    hud: [() => { document.getElementById('hud').style.display = 'none'; }, () => { document.getElementById('hud').style.display = ''; }],
    'no panel blur': [() => document.documentElement.classList.add('gk-noblur'), () => document.documentElement.classList.remove('gk-noblur')],
    'still instruments': [() => { C.still = true; }, () => { C.still = false; }],
    'half the pixels': [() => { C.pr = g.renderer.getPixelRatio(); g.renderer.setPixelRatio(C.pr * Math.SQRT1_2); }, () => { g.renderer.setPixelRatio(C.pr); }],
    'no pictures': drop('pictures'), 'no buffers': drop('buffers'),
    'no scene': [() => { render = g.renderer.render; g.renderer.render = () => {}; }, () => { g.renderer.render = render; }],
    'lights each time': [() => { if (g.lightsOnce) g.lightsOnce.on = false; }, () => { if (g.lightsOnce) g.lightsOnce.on = true; }],
    'uniforms ×2': twice('uniforms'), 'buffers ×2': twice('buffers'), 'pictures ×2': twice('pictures'), 'draws ×2': twice('draws'), 'binds ×2': twice('binds'), 'states ×2': twice('states'),
  };
  // --parts: the aircraft, material by material (a material's meshes are hidden, their children stay)
  if (parts) {
    for (const k of Object.keys(C.states)) if (k !== 'aircraft' && k !== 'half the pixels') delete C.states[k];
    const of = new Map(); for (const r of named(/_rig$/)) r.traverseVisible((o) => { if ((o.isMesh || o.isSprite) && !o.userData.shadowProxy) for (const m of [].concat(o.material)) { const n = m.name || m.type; of.set(n, [...(of.get(n) || []), o]); } });
    for (const [n, l] of of) C.states[`${n} (${l.length})`] = [() => { for (const o of l) { o.__layers = o.layers.mask; o.layers.mask = 0; } }, () => { for (const o of l) o.layers.mask = o.__layers; }];
    const plain = new Map(), swap = (make) => [() => { for (const l of of.values()) for (const o of l) if (o.isMesh && !Array.isArray(o.material)) { plain.set(o, o.material); o.material = make(o.material); } }, () => { for (const [o, m] of plain) o.material = m; plain.clear(); }];
    let flat = null; C.states['all of one plain material'] = swap(() => (flat ||= new (Object.getPrototypeOf(g.scene.getObjectByName('shadow-proxy')?.material || {}).constructor || Object)()));
  }
  C.frames = 0; const tick = () => { C.frames++; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
}, process.argv.includes('--parts'));
const root = await browser.newBrowserCDPSession();
const cpu = async () => { const o = { page: 0, gpu: 0 }; for (const p of (await root.send('SystemInfo.getProcessInfo')).processInfo) { if (p.type === 'renderer') o.page += p.cpuTime; else if (/gpu/i.test(p.type)) o.gpu += p.cpuTime; } return o; };
async function stretch() {
  await sleep(350);
  const a = await cpu(), n = await page.evaluate(() => { const C = window.__cost; C.n = {}; C.count = true; return C.frames; }), t = Date.now();
  await sleep(ms);
  const m = await page.evaluate(() => { const C = window.__cost; C.count = false; return { f: C.frames, n: C.n }; }), b = await cpu(), f = Math.max(1, m.f - n);
  return { ms: (Date.now() - t) / f, page: 1000 * (b.page - a.page) / f, gpu: 1000 * (b.gpu - a.gpu) / f, n: Object.fromEntries(Object.entries(m.n).map(([k, v]) => [k, v / f])) };
}
const names = (await page.evaluate(() => Object.keys(window.__cost.states))).filter((n) => !only || only.split(',').includes(n)), out = {}, plain = [];
for (let r = 0; r < rounds; r++) {
  let before = await stretch(); plain.push(before);
  for (const n of r % 2 ? [...names].reverse() : names) {
    await page.evaluate((k) => window.__cost.states[k][0](), n);
    const x = await stretch();
    await page.evaluate((k) => window.__cost.states[k][1](), n);
    const after = await stretch(); plain.push(after);
    (out[n] ||= []).push({ page: x.page - (before.page + after.page) / 2, gpu: x.gpu - (before.gpu + after.gpu) / 2, ms: x.ms - (before.ms + after.ms) / 2, n: x.n });
    before = after;
  }
}
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length, sd = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };
const f2 = (x) => x.toFixed(2).padStart(6), col = (l, k) => `${f2(mean(l.map((x) => x[k])))} ± ${sd(l.map((x) => x[k])).toFixed(2)}`;
console.log(`${map} ${quality} ${width}×${height}: picture every ${mean(plain.map((x) => x.ms)).toFixed(1)} ms; processor ms a picture: page ${col(plain, 'page')}, graphics process ${col(plain, 'gpu')}`);
console.log('commands a picture:', Object.entries(plain[0].n).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', '));
for (const n of names) console.log(`${n.padEnd(18)} page ${col(out[n], 'page')}   graphics process ${col(out[n], 'gpu')}   picture every ${col(out[n], 'ms')} ms`);
if (log.errors.length) console.log('errors', log.errors.slice(0, 4));
save(`gl-cost-${map}-${quality}.json`, { map, quality, plain, out, errors: log.errors });
await browser.close();
