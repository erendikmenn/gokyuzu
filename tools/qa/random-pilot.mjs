// A pilot that presses anything: keys, buttons, menus, the mouse, fingers, the window's size, other tabs. Every choice comes from one seed, so
// a run that found something can be flown again (the log has every step as well: --replay <log> repeats the steps themselves).
//
//   node tools/qa/random-pilot.mjs --base http://127.0.0.1:5316/ --seed 7 --minutes 20 [--device desktop|tablet|phone] [--engine chromium|webkit]
//        [--map ist|sf|tr] [--quality auto|low|medium|high|ultra] [--cpu 4] [--loss] [--net] [--out <dir>] [--replay <log>]
//
//   --loss   now and then the graphics context is taken away · --net   now and then the line is cut for some seconds
//
// What it calls a find: an error of the page or in the console, a number that is none in the flight or the camera, a file that is missing, a picture that
// stands still for 8 s while the page is in front, a loading screen that lasts longer than 90 s, a page that does not answer. Each find is written
// with the seed, the step and the last steps before it, and a picture. At the end: the memory at every return to the menu.
// Only the server under test is reachable: every other address is cut.
import fs from 'node:fs';
import path from 'node:path';
import { launch, arg, flag, OUT, sleep } from '../perf/lib.mjs';

const base = arg('--base', 'http://localhost:5195/'), seed = Number(arg('--seed', '1')), minutes = Number(arg('--minutes', '10'));
const device = arg('--device', 'desktop'), engine = arg('--engine', 'chromium'), map = arg('--map', ''), quality = arg('--quality', 'auto'), cpu = Number(arg('--cpu', '1'));
const dir = arg('--out', path.join(OUT, `pilot-${engine}-${device}-${seed}`)), replay = arg('--replay', ''), extra = arg('--extra', '');
fs.mkdirSync(dir, { recursive: true });

/** Numbers from a seed (mulberry32). */
export function random(s) {
  let a = s >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const rnd = random(seed), int = (n) => Math.floor(rnd() * n), pick = (a) => a[int(a.length)], chance = (p) => rnd() < p;

const FLY = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE', 'ShiftLeft', 'ControlLeft', 'Space', 'Equal', 'Minus', 'Comma', 'Period'];
const ALL = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((c) => 'Key' + c).concat([...'0123456789'].map((c) => 'Digit' + c), FLY.slice(0, 4), ['ShiftLeft', 'ShiftRight', 'ControlLeft', 'Space', 'Enter', 'Tab', 'Backspace', 'Delete',
  'Slash', 'Minus', 'Equal', 'Comma', 'Period', 'Semicolon', 'Quote', 'Backquote', 'Backslash', 'BracketLeft', 'BracketRight', 'PageUp', 'PageDown', 'Home', 'End', 'F1', 'F2', 'F3', 'F4', 'NumpadAdd', 'NumpadSubtract', 'NumpadEnter']);
const SIZES = device === 'phone' ? [[844, 390], [390, 844], [667, 375], [932, 430]] : device === 'tablet' ? [[1180, 820], [820, 1180], [1024, 768], [590, 820]] : [[1920, 1080], [1600, 900], [1280, 720], [1024, 700], [2560, 1300], [800, 600]];

/** What to do next: { do, … }, plain data. `n`: how many buttons the page shows just now. */
function next(n) {
  const r = rnd();
  if (r < 0.34) return { do: 'hold', keys: Array.from({ length: 1 + int(3) }, () => pick(FLY)), ms: 200 + int(4000) };
  if (r < 0.56) return { do: 'tap', key: pick(ALL) };
  if (r < 0.60) return { do: 'chord', keys: Array.from({ length: 2 + int(5) }, () => pick(ALL)), ms: 30 + int(400) };
  if (r < 0.63) return { do: 'tap', key: 'Escape' };
  if (r < 0.80 && n) return { do: 'click', n: int(n) };
  if (r < 0.86) return { do: 'drag', from: [rnd(), rnd()], to: [rnd(), rnd()], button: chance(0.2) ? 'right' : 'left' };
  if (r < 0.89) return { do: 'wheel', by: (rnd() - 0.5) * 1600 };
  if (r < 0.91) return { do: 'size', to: pick(SIZES) };
  if (r < 0.93) return { do: 'away', ms: 300 + int(6000) };
  if (r < 0.935) return { do: 'reload' };
  if (r < 0.94) return { do: 'back' };
  if (r < 0.945 && flag('--loss')) return { do: 'loss' };
  if (r < 0.95 && flag('--net')) return { do: 'offline', ms: 1000 + int(15000) };
  if (r < 0.955) return { do: 'both', keys: [pick(FLY), pick(FLY)], key: pick(ALL) };
  return { do: 'wait', ms: 200 + int(3000) };
}

const inPage = () => {
  const W = window.__pilot = { frames: 0, last: performance.now(), bad: new Set() };
  const tick = () => { W.frames++; W.last = performance.now(); requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  const none = (v) => typeof v === 'number' && Number.isNaN(v), SAYS_NONE = new Set(['nav', 'route', 'fms']);   // (in these NaN is a value: no limit set)
  const SAYS_NONE_AT = /\.(navAlt|_ctl\.collective)$/;   // (the helicopter: no height from the route; the hold does not move the collective)
  /** Names of the values that are no number, two levels deep. */
  const scan = (o, name, depth) => {
    if (!o || typeof o !== 'object') return;
    if (ArrayBuffer.isView(o) || Array.isArray(o)) { for (let i = 0; i < Math.min(o.length, 64); i++) if (none(o[i])) { W.bad.add(`${name}[]`); break; } return; }
    for (const k of Object.keys(o)) { let v; try { v = o[k]; } catch { continue; } if (SAYS_NONE.has(k)) continue; if (none(v)) { if (!SAYS_NONE_AT.test(`${name}.${k}`)) W.bad.add(`${name}.${k}`); } else if (depth && v && typeof v === 'object' && !v.isObject3D && !(v instanceof Node)) scan(v, `${name}.${k}`, depth - 1); }
  };
  /** The things one may press just now, in the order of the page. */
  const buttons = () => [...document.querySelectorAll('button, a[href], [role="button"], [role="tab"], [role="radio"], [role="menuitem"], input, select, summary, canvas[tabindex]')].filter((e) => {
    if (e.disabled || e.closest('[inert]')) return false;
    const b = e.getBoundingClientRect();
    if (b.width < 4 || b.height < 4 || b.right < 0 || b.bottom < 0 || b.left > innerWidth || b.top > innerHeight) return false;
    const s = getComputedStyle(e);
    return s.visibility !== 'hidden' && s.pointerEvents !== 'none' && Number(s.opacity) > 0.05;
  });
  W.count = () => buttons().length;
  W.at = (n) => { const e = buttons()[n]; if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, what: `${e.tagName.toLowerCase()} ${(e.getAttribute('aria-label') || e.textContent || e.id || e.className || '').toString().trim().replace(/\s+/g, ' ').slice(0, 50)}` }; };
  W.look = () => {
    const g = window.__game;
    if (g) { if (g.flight) scan(g.flight, 'flight', 1); if (g.view && g.view !== g.flight) scan(g.view, 'view', 1); const c = g.camera || (g.cameraRig && g.cameraRig.camera); if (c) { scan(c.position, 'camera.position', 0); scan(c.matrixWorld && c.matrixWorld.elements, 'camera.matrix', 0); } }
    const m = g && g.gpu && g.gpu.meter ? g.gpu.meter.snapshot() : {}, p = g && g.flight && g.flight.position;
    return { hidden: document.hidden, still: performance.now() - W.last, frames: W.frames, bad: [...W.bad], ready: !!(g && g.readyAt), started: !!(g && g.flight), where: location.search.slice(0, 160), gpu: m.gpu, tex: m.tex, buf: m.buf,
      heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : undefined, at: p ? [p.x, p.y, p.z].map(Math.round) : undefined, q: g && g.quality && g.quality.id, text: [...document.querySelectorAll('[role="alertdialog"]')].map((e) => (e.offsetParent || e.style.display === 'flex' ? e.textContent : '')).find((t) => /görüntü|grafik|ekran kart/i.test(t)) };
  };
};

const [w, h] = SIZES[0], dpr = device === 'desktop' ? 1 : device === 'phone' ? 3 : 2;
const { browser, context, page, cdp, log } = await launch({ engine, width: w, height: h, dpr, gl: 'off', hasTouch: device !== 'desktop', cpuThrottle: cpu, extraArgs: ['--enable-precise-memory-info', '--js-flags=--expose-gc'] });
const home = new URL(base).origin;
await context.route((u) => u.origin !== home && !['data:', 'blob:'].includes(u.protocol), (r) => r.abort());
await page.addInitScript(inPage);
let own = false;   // (the other tab is ours)
page.on('dialog', (d) => (d.type() === 'beforeunload' ? d.accept() : d.dismiss()).catch(() => {}));
context.on('page', (p) => { if (p !== page && !own) p.close().catch(() => {}); });

const out = fs.createWriteStream(path.join(dir, 'log.jsonl')), t0 = Date.now(), finds = [], recent = [], memory = [];
const known = new Set();
let step = 0, loadingSince = 0, seenErrors = 0, seenHttp = 0, wasFlying = false, cutLine = 0, lossAt = -1e9;
const write = (o) => out.write(JSON.stringify(o) + '\n');
async function find(kind, text, once = `${kind} ${text}`.replace(/\d+/g, '#').slice(0, 160)) {
  if (known.has(once)) return;
  known.add(once);
  const n = finds.length + 1, f = { find: n, kind, text: String(text).slice(0, 600), seed, step, s: Math.round((Date.now() - t0) / 1000), before: recent.slice(-12) };
  finds.push(f); write(f);
  console.log(`BULGU ${n} [${kind}] adım ${step} (${f.s} s): ${f.text.slice(0, 260)}`);
  await page.screenshot({ path: path.join(dir, `bulgu-${n}.jpg`), type: 'jpeg', quality: 60, timeout: 8000 }).catch(() => {});
}
const within = (p, ms) => Promise.race([p, sleep(ms).then(() => { throw new Error('no answer'); })]);

const start = `${base}?telemetry=0${map ? `&map=${map}` : ''}${quality === 'auto' ? '' : `&quality=${quality}`}${device === 'desktop' ? '' : `&device=${device}&touch=1`}${extra}`;
async function act(a) {
  if (a.do === 'hold' || a.do === 'chord') { for (const k of a.keys) await page.keyboard.down(k); await sleep(a.ms); for (const k of a.keys) await page.keyboard.up(k); }
  else if (a.do === 'both') { for (const k of a.keys) await page.keyboard.down(k); await page.keyboard.press(a.key); await sleep(200); for (const k of a.keys) await page.keyboard.up(k); }
  else if (a.do === 'tap') await page.keyboard.press(a.key);
  else if (a.do === 'click') { const e = await page.evaluate((n) => window.__pilot && window.__pilot.at(n), a.n); if (e) { a.what = e.what; if (device === 'desktop') await page.mouse.click(e.x, e.y); else await page.touchscreen.tap(e.x, e.y); } }
  else if (a.do === 'drag') { const s = page.viewportSize(); await page.mouse.move(a.from[0] * s.width, a.from[1] * s.height); await page.mouse.down({ button: a.button }); await page.mouse.move(a.to[0] * s.width, a.to[1] * s.height, { steps: 12 }); await page.mouse.up({ button: a.button }); }
  else if (a.do === 'wheel') await page.mouse.wheel(0, a.by);
  else if (a.do === 'size') await page.setViewportSize({ width: a.to[0], height: a.to[1] });
  else if (a.do === 'away') { own = true; const p = await context.newPage().catch(() => null); own = false; if (p) { await p.bringToFront(); await sleep(a.ms); await p.close(); await page.bringToFront(); } }
  else if (a.do === 'reload') await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
  else if (a.do === 'back') await page.goBack({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {});
  else if (a.do === 'loss') { lossAt = Date.now(); await page.evaluate(() => { const c = window.__game && window.__game.renderer && window.__game.renderer.getContext(), e = c && c.getExtension('WEBGL_lose_context'); if (e) { e.loseContext(); setTimeout(() => { try { e.restoreContext(); } catch { /* gone */ } }, 800); } }); }
  else if (a.do === 'offline') { cutLine = Date.now() + a.ms + 20000; await context.setOffline(true); await sleep(a.ms); await context.setOffline(false); }
  else await sleep(a.ms || 100);
}

await page.goto(start, { waitUntil: 'load', timeout: 120000 });
const script = replay ? fs.readFileSync(replay, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((o) => o.do) : null;
let lastState = {};
while (script ? step < script.length : Date.now() - t0 < minutes * 60000) {
  const n = await within(page.evaluate(() => (window.__pilot && window.__pilot.count ? window.__pilot.count() : 0)), 20000).catch(() => 0);
  const a = script ? { ...script[step] } : next(n);
  step++;
  recent.push(`${step} ${a.do} ${a.key || (a.keys || []).join('+') || a.n || a.to || ''}`); if (recent.length > 40) recent.shift();
  try { await within(act(a), 90000); } catch (e) { if (!/navigat|Execution context|detached|Target page/i.test(e.message)) await find('eylem', `${a.do}: ${e.message.split('\n')[0]}`); }
  if (a.what) recent[recent.length - 1] += ` "${a.what}"`;
  if (!page.url().startsWith(home)) { write({ note: 'left the page', url: page.url().slice(0, 80) }); await page.goto(start, { waitUntil: 'load', timeout: 120000 }).catch(() => {}); }
  let s = null;
  try { s = await within(page.evaluate(() => window.__pilot && window.__pilot.look && window.__pilot.look()), 25000); } catch (e) { if (!/navigat|Execution context/i.test(e.message)) await find('cevap yok', e.message.split('\n')[0]); }
  write({ step, ...a, s: Math.round((Date.now() - t0) / 100) / 10, state: s && { at: s.at, gpu: s.gpu, heap: s.heap, q: s.q } });
  for (; seenErrors < log.errors.length; seenErrors++) {
    const t = log.errors[seenErrors];
    if (/net::ERR_(FAILED|ABORTED|INTERNET_DISCONNECTED|NETWORK_CHANGED)|Failed to load resource/.test(t) || (Date.now() < cutLine && /fetch|network|load/i.test(t)) || (Date.now() - lossAt < 15000 && /context/i.test(t))) continue;
    await find('hata', t);
  }
  for (; seenHttp < log.http.length; seenHttp++) if (!(map === 'world' && /\/src\/missions\/world\/catalog\.js/.test(log.http[seenHttp]))) await find('dosya', log.http[seenHttp]);   // (the World has no missions: asked for from source only)
  if (!s) continue;
  for (const b of s.bad) await find('sayı değil', b, `nan ${b}`);
  if (!s.hidden && s.still > 8000) await find('görüntü durdu', `${Math.round(s.still / 1000)} s, ${s.where}`);
  if (s.text && !flag('--loss')) await find('uyarı kartı', s.text);
  const loading = /[?&]spawn=|[?&]mission=/.test(s.where) && !s.ready;
  if (!loading) loadingSince = 0; else if (!loadingSince) loadingSince = Date.now(); else if (Date.now() - loadingSince > 90000 && Date.now() > cutLine) { await find('yükleme bitmiyor', s.where); loadingSince = Date.now(); }
  const flying = !!s.ready;
  if (wasFlying && !flying && !loading) {   // back in the menu: what is left behind?
    await sleep(2500);
    if (cdp) await cdp.send('HeapProfiler.collectGarbage').catch(() => {});
    const m = await page.evaluate(() => (window.__pilot && window.__pilot.look ? window.__pilot.look() : {})).catch(() => ({}));
    memory.push({ step, gpu: m.gpu, heap: m.heap });
  }
  wasFlying = flying; lastState = s;
}
const flights = memory.length;
write({ end: true, step, finds: finds.length, memory });
console.log(`tohum ${seed} · ${engine} ${device} · ${step} adım · ${Math.round((Date.now() - t0) / 60000)} dk · menüye dönüş ${flights} · bulgu ${finds.length} · menüde bellek ${memory.slice(0, 3).map((m) => m.heap).join(' ')} … ${memory.slice(-3).map((m) => m.heap).join(' ')} MB · son ${JSON.stringify(lastState.at || '')}`);
await browser.close().catch(() => {});
out.end();
process.exitCode = finds.length ? 1 : 0;
