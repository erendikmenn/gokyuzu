// The texts in the middle of the screen while a mission runs, in a real browser with the real HUD, touch controls, mission strip, hints and landing
// card: on telephones a warning ("Kolektif çok düşük"), the landing score and the mission's own words ("Sedye geliyor: yerde kal") stand one below the
// other and all can be read. Free flight and the computer keep their places. Only local modules; no game server, no WebGL, no assets.
// Run: node tests/mission-messages-layout.test.mjs [out-dir for pictures]
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { newSilentPage } from '../tools/qa/silent-page.mjs';

let browser;
try { browser = await (await import('playwright')).chromium.launch({ args: ['--mute-audio'] }); } catch (e) {
  if (e.code !== 'ERR_MODULE_NOT_FOUND' && !/Executable doesn't exist/.test(e.message)) throw e;
  console.log('SKIP mission-messages-layout: Playwright Chromium not installed'); process.exit(0);
}
let bad = 0, ran = 0;
const check = (name, ok, detail = '') => { ran++; if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`); };
const ANDROID = 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';

async function open(width, height, touch, mission) {
  const page = await newSilentPage(browser, { viewport: { width, height }, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1, ...(touch ? { userAgent: ANDROID } : {}) });
  await page.route('**/*', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/') return route.fulfill({ contentType: 'text/html', body: `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;overflow:hidden;background:#5b86b8}#hud{position:fixed;inset:0}*{transition:none!important;animation:none!important}</style>
      <script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script><div id="hud"></div>` });
    if (!/^\/(src|node_modules\/three)\/[a-zA-Z0-9_.\/-]+\.js$/.test(path)) return route.abort();
    return route.fulfill({ path: fileURLToPath(new URL('..' + path, import.meta.url)), contentType: 'text/javascript' });
  });
  await page.addInitScript(() => localStorage.setItem('gokyuzu.settings', JSON.stringify({ tutorial: true, assist: false })));
  await page.goto('http://127.0.0.1/');
  await page.evaluate(async ({ touch, mission }) => {
    const [{ createHUD }, { createTouchControls }, { createMissionUI }, { createInput }, { createOnboarding }, { createLandingCard }, spec] = await Promise.all(['/src/ui/hud.js', '/src/ui/touch.js', '/src/ui/missions-hud.js', '/src/flight/input.js', '/src/ui/tutorial.js', '/src/ui/landing.js',
      '/src/aircraft/uh60/spec.js'].map((p) => import(p))).then((m) => [...m.slice(0, 6), m[6].default]);
    const hud = createHUD(document.querySelector('#hud')), input = createInput(window), on = {};
    const f = { spec, position: { x: 0, y: 200, z: 0 }, velocity: { x: 0, y: 0, z: -20 }, altitude: 200, agl: 60, ias: 22, tas: 22, gs: 20, mach: 0.06, roll: 0, pitch: 0, heading: 0, verticalSpeed: 0, warnings: {}, gear: 1, flapsLabel: '0', speedbrake: 0, throttle: 0.5, collective: 0.5, onGround: false,
      failures: { active: new Map() }, engines: [{ running: true }, { running: true }], autopilot: { on: false }, nav: { valid: false }, on: (n, cb) => { (on[n] ||= []).push(cb); return () => {}; } };
    const def = { id: 'uh60', name: 'UH-60M', spec }; hud.setAircraft(def, { quiet: true }); let view = 'chase';
    const controls = touch ? createTouchControls(hud.element, { input, hud, getState: () => ({ flying: true, paused: false, mapOpen: false }) }) : null;
    const onboarding = createOnboarding(document.body, { input, hud }), landing = createLandingCard({ hud }); landing.attach(f, def); landing.setMissionMode(mission);
    // (as src/app/main.js starts a mission: hints, but no lesson and no key card)
    const settings = (tutorial) => window.dispatchEvent(new CustomEvent('gokyuzu:settings', { detail: { tutorial, assist: false } }));
    settings(false); onboarding.begin({ flight: f, def, spawn: { id: 'x' } }); settings(true);
    const world = { terrain: { levelAt: () => 0, getHeight: () => 140 } }, s = { x: 0, y: 200, z: 0, hdg: 0, kt: 40, agl: 60 };
    let ui = null; const o = { label: 'Köyün yanına in', progress: 'Sedye geliyor', status: 'active', target: { x: 30, y: 140, z: -40 }, def: { type: 'pad' } };
    if (mission) { ui = createMissionUI(hud, { touch, input }); ui.setMission({ title: 'Yolu kapanan köy' }); ui.setObjective(o, 0, 2); }
    const step = (dt) => { controls?.update(dt, f, { view }); hud.update(f, { world, view }); landing.update(dt, f); onboarding.update(dt, f, { paused: false, view }); ui?.update({ s, t: 20, limit: 660, objective: o, phase: 'run' }); };
    const frames = async (n, dt = 1 / 60) => { for (let i = 0; i < n; i++) { step(dt); await new Promise((r) => requestAnimationFrame(r)); } };
    await frames(4); controls?.layout?.(); await frames(4);
    Object.assign(window, { __hud: hud, __input: input, __f: f, __frames: (n) => frames(n), __view: (v) => { view = v; } });
    const NAMES = { strip: '.gkq-strip', hint: '.gkt-hint.on', card: '.gkls-card.on', toast: '.gkh-toast.show', warn: '.gkh-w.on', pilot: '.gkh-fma.on', row: '.gkh-strip' };
    /** Shows what is asked for and → the boxes; every pair that touches; what runs off the screen. */
    window.__show = async ({ hint, card, warn, hover, text, v = 'chase' }) => {
      view = v; f.autopilot = hover ? { on: true, mode: 'HOVER', heading: 212, altitude: 12, radar: true } : { on: false }; f.collective = hint ? 0 : 0.5; f.verticalSpeed = hint ? -8 : 0; f.warnings = warn === 'stall' ? { stall: true } : warn ? { sink: true, lowRotor: true, pullUp: true } : {};
      if (card) { f.onGround = true; f.verticalSpeed = -0.3; for (const cb of on.touchdown || []) cb({ verticalSpeed: -0.3, onRunway: false }); await frames(4, 1); f.onGround = false; f.verticalSpeed = hint ? -8 : 0; }
      if (warn === 'stall') for (const t0 = performance.now(); performance.now() - t0 < 700;) await frames(1);   // (a rotor's is said after half a second: hud.js BLADES)
      await frames(6, 0.3); if (text) hud.showMessage(text, 9000);
      await frames(6);
      const box = {}, wrong = [];
      for (const [k, q] of Object.entries(NAMES)) for (const e of document.querySelectorAll(q)) { const b = e.getBoundingClientRect(); if (!b.width || getComputedStyle(e).visibility === 'hidden') continue; const n = box[k]; box[k] = n ? { left: Math.min(n.left, b.left), top: Math.min(n.top, b.top), right: Math.max(n.right, b.right), bottom: Math.max(n.bottom, b.bottom) } : { left: b.left, top: b.top, right: b.right, bottom: b.bottom }; }
      const K = Object.keys(box);
      for (let i = 0; i < K.length; i++) { const a = box[K[i]]; if (a.left < 0 || a.right > innerWidth || a.top < 0 || a.bottom > innerHeight) wrong.push(`${K[i]} off the screen`);
        for (let j = i + 1; j < K.length; j++) { const b = box[K[j]]; if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) wrong.push(`${K[i]} × ${K[j]}`); } }
      return { box: Object.fromEntries(K.map((k) => [k, ['left', 'top', 'right', 'bottom'].map((q) => Math.round(box[k][q]))])), wrong };
    };
    window.__craft = (category) => hud.setAircraft({ ...def, spec: { ...spec, category } }, { quiet: true });
    window.__clear = async () => { f.collective = 0.5; f.verticalSpeed = 0; f.warnings = {}; landing.reset(); onboarding.reset(); document.querySelector('.gkh-toast').classList.remove('show'); await frames(3, 7); await new Promise((r) => setTimeout(r, 340)); await frames(2); };
  }, { touch, mission });
  return page;
}

const out = process.argv[2]; if (out) mkdirSync(out, { recursive: true });
const TEXT = 'Sedye geliyor: yerde kal', CASES = { uyari: { hint: true }, puan: { card: true }, 'uyari-puan': { hint: true, card: true }, kirmizi: { warn: true }, asili: { hover: true, card: true, hint: true } };
const shoot = (page, name) => (out ? page.screenshot({ path: `${out}/${name.replace(/ /g, '-')}.png` }) : null);
for (const [name, w, h, touch] of [['telephone', 844, 390, true], ['small telephone', 667, 375, true], ['tablet', 1180, 820, true], ['tablet upright', 820, 1180, true], ['computer', 1280, 720, false]]) {
  for (const v of ['chase', 'cockpit']) {
    const page = await open(w, h, touch, true), wrong = [];
    for (const [k, c] of Object.entries(CASES)) {
      const { box, wrong: x } = await page.evaluate((a) => window.__show(a), { ...c, v, text: TEXT });
      for (const n of ['strip', 'toast', ...(c.hint ? ['hint'] : []), ...(c.card ? ['card'] : []), ...(c.warn ? ['warn'] : [])]) if (!box[n]) wrong.push(`${k}: no ${n}`);
      if ((v === 'cockpit') !== !!box.row) wrong.push(`${k}: the row of speed and altitude ${box.row ? 'outside' : 'not in'} the cockpit`);
      for (const t of x) wrong.push(`${k}: ${t} ${JSON.stringify(box)}`);
      if (touch && box.warn && box.toast && box.warn[3] > box.toast[1]) wrong.push(`${k}: the warning is not above the mission's words`);
      if (touch && box.toast?.[3] > h * 0.76) wrong.push(`${k}: the mission's words at ${box.toast[3]} of ${h}`);
      await shoot(page, `${name}-${v}-${k}`); await page.evaluate(() => window.__clear());
    }
    check(`${name} ${w}×${h}, ${v}: warning, score and the mission's words apart`, !wrong.length, wrong.join(' | '));
    await page.context().close().catch(() => {});
  }
  // free flight keeps its places: where src/ui/hud.js puts the toast, and the score right under the buttons
  const page = await open(w, h, touch, false), free = await page.evaluate(async (text) => {
    await window.__show({ card: true, hint: true, text }); const t = document.querySelector('.gkh-toast'), c = document.querySelector('.gkls-card'), g = getComputedStyle(document.documentElement).getPropertyValue('--gkx-top');
    return { toast: getComputedStyle(t).top === t.style.top, card: !g || getComputedStyle(c).top === g.trim(), room: document.querySelector('.gkh').style.getPropertyValue('--gk-land-h') };
  }, TEXT);
  check(`${name}: free flight as before`, free.toast && free.card && !free.room, JSON.stringify(free)); await shoot(page, `${name}-serbest`);
  await page.context().close().catch(() => {});
}
// the computer: the assist's line ("Kalkış: Shift ile gazı biraz artır …", İNİŞE GEÇ) comes up a moment after the mission's words and is not covered by them
{ const page = await open(1280, 720, false, true), got = await page.evaluate(async (text) => {
    const t = document.querySelector('.gkh-toast'), top = () => Math.round(t.getBoundingClientRect().top), wait = async () => { await window.__show({}); await new Promise((r) => setTimeout(r, 230)); await window.__show({}); };
    await window.__show({ text }); const first = top(), col = document.createElement('div'); col.className = 'gka-col'; col.innerHTML = '<div class="gka-row">DESTEK</div>';
    Object.assign(col.style, { position: 'absolute', left: '440px', width: '400px', top: `${first + 6}px`, height: '26px' }); col.firstChild.style.height = '26px'; document.querySelector('.gkh').append(col);
    await wait(); const under = top(), line = Math.round(col.firstChild.getBoundingClientRect().bottom); col.style.display = 'none'; await wait(); const still = top();
    await window.__show({ text: 'Halkalar tamam!' }); return { first, line, under, still, next: top() };
  }, TEXT);
  check('computer: the mission\'s words go below the assist\'s line that comes after them, stay there, and the next ones start at the top', got.under >= got.line && got.under > got.first && got.still === got.under && got.next === got.first, JSON.stringify(got));
  await page.context().close().catch(() => {}); }
// overloaded rotor blades are no stall: a helicopter's words say so ("Hız kaybı" would make one fly faster), an aeroplane keeps its own
for (const [name, w, h, touch] of [['small telephone', 667, 375, true], ['computer', 1280, 720, false]]) {
  const page = await open(w, h, touch, true), got = await page.evaluate(async () => { const R = []; for (const c of ['helicopter', 'fighter', 'helicopter']) { window.__craft(c); const { box, wrong } = await window.__show({ warn: 'stall', text: 'Sedye geliyor: yerde kal' }); R.push([[...document.querySelectorAll('.gkh-w.on')].map((e) => [...e.children].map((n) => n.textContent).join(' / ')).join(), box.warn, wrong.join()]); } return R; });
  check(`${name}: a helicopter's rotor is overloaded, an aeroplane stalls`, got[0][0] === 'ROTOR ZORLANIYOR / Kolektifi azalt, yavaşla' && got[1][0] === 'STALL / Hız kaybı' && got[2][0] === got[0][0] && got.every((g) => !g[2]), JSON.stringify(got)); await shoot(page, `${name}-rotor`);
  await page.context().close().catch(() => {});
}
// a red or amber warning is the text that must be read: the real column of the assist (İNİŞE GEÇ, its line, the landing panel) and a warning that comes
// before, with or after it stand apart in every size, camera and mode, and the button can still be clicked. The page's boxes are read a few times a second.
for (const [name, w, h, touch] of [['computer', 1280, 720, false], ['computer', 1920, 1080, false], ['computer', 2560, 1440, false], ['small window', 1024, 640, false], ['telephone', 844, 390, true], ['tablet', 1180, 820, true]]) {
  const page = await open(w, h, touch, false), wrong = [];
  await page.evaluate(async () => {
    const { createAssistHud } = await import('/src/ui/assist-hud.js'), a = createAssistHud({ hud: window.__hud, input: window.__input }), q = (c) => document.querySelector(c);
    const wait = async (s) => { const end = performance.now() + s * 1000; while (performance.now() < end) await window.__frames(1); };
    window.__assist = async ({ v, mode, order, parts, text }) => {
      const set = (on) => { for (const [k, c] of [['btn', '.gka-row .gka-btn'], ['prot', '.gka-prot'], ['app', '.gka-app']]) q(c).classList.toggle('on', on && parts.includes(k)); q('.gka-prot').textContent = 'Destek: alçalma yavaşlatılıyor'; q('.gka-t1').textContent = 'LTFM 35L'; q('.gka-t2').textContent = 'Sola dön'; q('.gka-t3').textContent = '4,2 km · 300 ft yüksek'; };
      const warn = (on) => { window.__f.warnings = on ? { pullUp: true, sinkRate: true } : {}; };
      window.__hud.setMode?.(mode, false); set(false); warn(false); window.__view(v); await wait(0.1);
      if (text) window.__hud.showMessage(text, 9000);
      let reads = 0; const root = q('.gkh'), own = root.getBoundingClientRect.bind(root); root.getBoundingClientRect = () => { reads++; return own(); };
      if (order === 'line first') { set(true); await wait(0.3); warn(true); } else { warn(true); await wait(0.3); set(true); }
      await wait(0.25); reads = 0; await wait(1); delete root.getBoundingClientRect;
      const B = {}, out = []; for (const [k, c] of Object.entries({ warn: '.gkh-warn', btn: '.gka-btn.on', prot: '.gka-prot.on', app: '.gka-app.on', toast: '.gkh-toast.show' })) { const b = q(c)?.getBoundingClientRect(); if (b?.height) B[k] = [b.left, b.top, b.right, b.bottom].map(Math.round); }
      for (const k of ['warn', ...parts]) if (!B[k]) out.push(`no ${k}`);
      if (B.warn) { for (const k in B) if (k !== 'warn' && B[k][0] < B.warn[2] && B.warn[0] < B[k][2] && B[k][1] < B.warn[3] && B.warn[1] < B[k][3]) out.push(`${k} × warn`); if (B.warn[3] > innerHeight * 0.62) out.push('the warning stands low'); }
      if (B.btn) { const e = document.elementFromPoint((B.btn[0] + B.btn[2]) / 2, (B.btn[1] + B.btn[3]) / 2); if (!e?.closest('.gka-btn')) out.push(`${e?.className || e?.tagName} lies on the button`); }
      if (reads > 7) out.push(`${reads} looks at the layout in a second`);
      window.__down = async () => { set(false); warn(false); q('.gkh-toast').classList.remove('show'); await wait(0.1); };
      return out.map((x) => `${x} ${JSON.stringify(B)}`);
    };
  });
  for (const v of ['chase', 'cockpit']) for (const mode of ['full', 'compact']) for (const order of ['line first', 'warning first']) for (const parts of [['btn', 'prot'], ['app', 'prot']]) {
    const text = parts[0] === 'app' ? TEXT : ''; for (const x of await page.evaluate((a) => window.__assist(a), { v, mode, order, parts, text })) wrong.push(`${v} ${mode}, ${order}, ${parts.join('+')}: ${x}`);
    if (mode === 'full' && order === 'warning first') await shoot(page, `${name}-${w}-${v}-${parts[0]}-uyari-destek`);
    await page.evaluate(() => window.__down());
  }
  // the mission's words go out above a warning that is still being read: it stays where it is
  for (const mode of ['full', 'compact']) { const at = await page.evaluate(async ({ mode, text }) => { const q = (c) => document.querySelector(c), top = () => Math.round(q('.gkh-warn').getBoundingClientRect().top), t = q('.gkh-toast');
      window.__hud.setMode?.(mode, false); window.__view('chase'); await window.__frames(10); window.__hud.showMessage(text, 60000); window.__f.warnings = { pullUp: true, sinkRate: true }; await window.__frames(30); const before = top();
      t.classList.remove('show'); t.dispatchEvent(new Event('transitionend')); const after = top(); await window.__frames(30); const later = top(); await new Promise((r) => setTimeout(r, 4300)); await window.__frames(30); const own = top(); window.__f.warnings = {}; await window.__frames(30); window.__f.warnings = { pullUp: true, sinkRate: true }; await window.__frames(30); const alone = top(); window.__f.warnings = {}; await window.__frames(30); return [before, after, later, own, alone]; }, { mode, text: TEXT });
    if (at[1] !== at[0] || at[2] !== at[0]) wrong.push(`${mode}: the warning hops when the words go: ${at.join(' → ')}`); if (at[3] !== at[4]) wrong.push(`${mode}: a warning that lasts does not go back to its place: ${at.join(' → ')}`); }
  check(`${name} ${w}×${h}: a warning and the assist's lines apart, the button free`, !wrong.length, wrong.slice(0, 6).join(' | ')); await page.context().close().catch(() => {});
}
await browser.close();
console.log(bad ? `${bad} of ${ran} FAILED` : `all ${ran} passed`);
process.exit(bad ? 1 : 0);
