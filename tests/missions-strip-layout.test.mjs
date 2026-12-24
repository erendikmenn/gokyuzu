// The mission strip (src/ui/missions-hud.js) in a real browser: every step of every mission of the three maps with the longest status it can show, on a
// computer, telephones and a tablet. Nothing lies over anything, nothing is cut, and the step's text keeps the strip's width. Only local modules are
// served; no game server, no WebGL, no assets.   Run: node tests/missions-strip-layout.test.mjs [out-dir for pictures]
import { readFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { newSilentPage } from '../tools/qa/silent-page.mjs';
import { loadMissionCatalog } from '../src/missions/catalog.js';

let browser;
try { browser = await (await import('playwright')).chromium.launch({ args: ['--mute-audio'] }); } catch (e) {
  if (e.code !== 'ERR_MODULE_NOT_FOUND' && !/Executable doesn't exist/.test(e.message)) throw e;
  console.log('SKIP missions-strip-layout: Playwright Chromium not installed'); process.exit(0);
}
let bad = 0, ran = 0;
const check = (name, ok, detail = '') => { ran++; if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`); };

// ---- the longest status by kind of step (src/missions/objectives.js, src/missions/systems/*): the numbers at their widest
const dots = (v) => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'), ft = (m) => { const f = dots(m / 0.3048); return `${f} / ${f} ft`; };
const PLACE = ['Burada kal: 25/25', '3,4 km · yavaşla', 'Geride kal: 1.230 m', '120 m'], none = () => [''];
const LONGEST = {
  altitude: (o) => [ft(o.min)], goaround: (o) => [ft(o.min || 1000)], bridge: none, land: none, ditch: none, depart: none, pullup: none, find: none,
  gates: (o) => [`${o.gates.length}/${o.gates.length}`], hover: (o) => [`${o.t},5 / ${o.t} sn`], orbit: (o) => [`${o.deg || 360}° / ${o.deg || 360}°`], pad: none,
  'air-scramble': () => ['Motor çalışıyor', '0:12'], 'air-point': () => ['Düz uç, sonra dön', '10.600 ft tırman', 'Yavaşla, dar dön'], 'air-join': () => ['Kol yanında: 5/5', 'Kol geliyor'],
  'air-climb': () => ['10.050 / 12.000 ft'], 'air-find': () => ['Kapanma 190 kt', '10.050 / 12.000 ft', 'Uzaklaşıyor'], 'air-place': () => PLACE, 'air-rock': () => ['Cevap bekleniyor', 'Tipi: çift pervaneli', ...PLACE, 'Kanat salla: 3/3'],
  'air-lead': () => ['1000 m arkanda', '3,4 km önünde'], 'air-overfly': () => ['Takımları indir'], 'air-stay': () => ['Saha sonu 3,4 km · geride kal', 'Yanına dön: 2,4 km'], 'air-break': () => ['Dönüş 90°/90°', 'Yanına dön: 2,4 km'],
  'air-home': () => ['Meydan önünde', 'Meydan 12,3 km', 'Sağa 170°'], 'air-fuel': () => ['Yakıt akıyor: %100', 'Tanker çağrılıyor', 'Yeniden çağır: İKMAL', 'Tanker yükleniyor'], 'air-duty': none,
  repel: () => ['2/2 dışarıda', 'Saha boş, bekle', 'Sen 3 · Kırmızı 1'], home: (o) => [`ya da ${o.name || 'Çanakkale'} pistine in`], guard: () => ['Rota %100'], evade: () => ['5/5'], chase: () => ['Sen 3 · Kırmızı 1'],
  stop: () => ['3/3'], shadow: () => ['Yakınından geç, ne olduğuna bak', 'Yanından ayrılma', 'İniyor: %100'],
  drop: () => ['', '2.500 / 2.500 L'], fill: () => ['2.500 / 2.500 L'], hoist: () => ['Vinç toplanıyor', 'Çekiliyor · 30 m'], deliver: () => ['Yerde kal', 'İçeride'], board: (o) => [o.comeText || 'Yerde kal', ...(o.fetch ? ['Kurtarıcılar gidiyor', 'Sedyeye alıyorlar', 'Çok yakın: kalk', 'Biraz açığa in', 'Uzaktasın: kalk'] : [])],
  pass: () => ['halkadan hatta gir', '▲ 1.250 ft'], figure: () => ['%100'], place: () => ['yerine 2.000 m', 'yerine 995 m'], rock: () => ['2/2'],
};
const rows = [], unknown = new Set(), names = [];
for (const map of ['sf', 'ist', 'tr']) {
  const cat = await loadMissionCatalog(map, JSON.parse(readFileSync(new URL(`../data/${map}/runways.json`, import.meta.url), 'utf8')));
  for (const def of cat.MISSIONS) if (def.short) names.push({ id: def.id, title: def.title, short: def.short });
  for (const def of cat.MISSIONS) for (const day of [null, '20261225', '20261226', '20261227']) {
    const m = cat.buildMission(def.id, day), steps = [...m.objectives];
    if (m.air?.scene) for (let k = 0; k < 24; k++) steps.push(...m.air.scene(((n) => () => (n = (n * 16807) % 2147483647) / 2147483647)(k + 7), k).steps);   // (a watch: each of its scenes)
    for (const o of steps) { if (!LONGEST[o.type]) { unknown.add(`${def.id}: ${o.type}`); continue; } for (const s of LONGEST[o.type](o)) if (!rows.some((r) => r.label === o.label && r.status === s)) rows.push({ id: def.id, title: m.title, tribute: !!m.tribute, label: o.label, status: s }); }
  }
}
rows.push({ id: 'tr-alarm', title: 'Alarm kalkışı', label: 'Nöbettesin: alarmı bekle', status: 'Motor çalışıyor' });      // (this step's text changes on the way: src/missions/systems/air/steps.js)
check(`${rows.length} pairs of step and status; every kind of step is known here`, rows.length > 120 && !unknown.size, [...unknown].join(', '));

const ANDROID = 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
async function open(width, height, phone) {
  const page = await newSilentPage(browser, { viewport: { width, height }, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1, ...(phone ? { userAgent: ANDROID } : {}) });
  await page.route('**/*', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/') return route.fulfill({ contentType: 'text/html', body: `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;overflow:hidden;background:#5b86b8}#hud{position:fixed;inset:0}</style>
      <script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script><div id="hud"></div>` });
    if (!/^\/(src|node_modules\/three)\/[a-zA-Z0-9_.\/-]+\.js$/.test(path)) return route.abort();
    return route.fulfill({ path: fileURLToPath(new URL('..' + path, import.meta.url)), contentType: 'text/javascript' });
  });
  await page.goto('http://127.0.0.1/');
  await page.evaluate(async (phone) => {
    const [{ createHUD }, { createTouchControls }, { createMissionUI }, { createInput }] = await Promise.all(['/src/ui/hud.js', '/src/ui/touch.js', '/src/ui/missions-hud.js', '/src/flight/input.js'].map((p) => import(p)));
    const hud = createHUD(document.querySelector('#hud')), input = createInput(window), spec = { category: 'fighter', abDetent: 0.9 };
    const f = { spec, position: { x: 0, y: 1500, z: 0 }, velocity: { x: 0, y: 0, z: -150 }, altitude: 1500, agl: 1200, ias: 150, tas: 160, gs: 160, mach: 0.5, roll: 0, pitch: 0, heading: 0, warnings: {}, gear: 0, flapsLabel: '0', speedbrake: 0, throttle: 0.7, failures: { active: new Set() },
      autopilot: { on: false }, nav: { valid: true, dist: 18600, brg: 287, index: 0, count: 7, legSpeed: 128.6, kind: 'wpt', name: 'N1' } };
    hud.setAircraft({ id: 'f16', spec }, { quiet: true });
    const touch = phone ? createTouchControls(hud.element, { input, hud, getState: () => ({ flying: true, paused: false, mapOpen: false }) }) : null;
    const world = { terrain: { levelAt: () => 0, getHeight: () => 300 } }, ui = createMissionUI(hud, { touch: phone, input });
    const frame = () => { touch?.update(1 / 60, f, { view: 'chase' }); hud.update(f, { world, view: 'chase' }); };
    const wait = () => new Promise((r) => requestAnimationFrame(() => { frame(); requestAnimationFrame(r); }));
    for (let i = 0; i < 4; i++) await wait();
    touch?.layout?.();
    const s = { x: 0, y: 1500, z: 0, hdg: 0, kt: 290, agl: 1200 }, box = (q) => { const e = document.querySelector(q), c = e && getComputedStyle(e); return e && c.display !== 'none' && c.visibility !== 'hidden' && e.getBoundingClientRect().width ? e.getBoundingClientRect() : null; };
    const over = (a, b, e = 0.5) => !!a && !!b && a.left < b.right - e && b.left < a.right - e && a.top < b.bottom - e && b.top < a.bottom - e;
    const inkOf = (e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); };   // (the words, not their box)
    window.__hover = async () => {
      const def = { type: 'hover', x: 0, y: 1500, z: 0, r: 14, hmin: 8, hmax: 20, maxKt: 5 }, o = { label: 'Dağcının üstünde dur', progress: 'Çekiliyor · 12 m', status: 'active', target: { x: 0, y: 1504, z: 0 }, def }, wrong = [], texts = [], high = new Set();
      ui.setMission({ title: 'Akdeniz\'de arama kurtarma' }); ui.setObjective(o, 1, 3);
      for (const q of [{ x: 1200, y: 1590, gs: 9 }, { x: 40, y: 1534, gs: 0 }, { y: 1534 }, { y: 1503 }, { y: 1512, gs: 9 }, { y: 1512 }, { y: 1500, onGround: true }]) {
        ui.update({ s: { ...s, x: 0, gs: 0, onGround: false, ...q }, t: 206, limit: 660, objective: o, phase: 'run' });
        const D = document.querySelector('.gkq-dv'), d = inkOf(D), b = document.querySelector('.gkq-strip').getBoundingClientRect(); texts.push(D.textContent); high.add(Math.round(b.height));
        if (d.right > b.right - 4 || d.left < b.left + 4) wrong.push(`${D.textContent}: ${Math.round(d.left)}-${Math.round(d.right)} in ${Math.round(b.left)}-${Math.round(b.right)}`); if (d.height > 24) wrong.push(`${D.textContent}: two lines`);
      }
      return { wrong, texts, high: [...high] };
    };
    window.__show = async (r, statuses = [r.status]) => {
      ui.setMission({ title: r.title, tribute: r.tribute }); const o = { label: r.label, progress: '', status: 'active', target: { x: 9000, y: 2600, z: -20000 }, def: { type: 'gates' } };
      ui.setObjective(o, 2, 4);
      const tops = [];
      for (const st of statuses) { o.progress = st; ui.update({ s, t: 206, limit: 660, objective: o, phase: 'run' }); tops.push(Math.round(document.querySelector('.gkq-prog').getBoundingClientRect().top)); }
      const O = document.querySelector('.gkq-obj'), P = document.querySelector('.gkq-prog'), B = document.querySelector('.gkq-strip'), b = B.getBoundingClientRect(), o1 = inkOf(O), p1 = P.textContent ? inkOf(P) : null, wrong = [];
      const c = document.querySelector('.gkq-s2').getBoundingClientRect(), lines = Math.round(O.clientHeight / parseFloat(getComputedStyle(O).lineHeight));
      if (over(o1, p1)) wrong.push('the status lies over the step'); if (lines > 2) wrong.push(`the step takes ${lines} lines`);
      if (o1.right > c.right + 1 || p1 && (p1.right > c.right + 1 || p1.left < c.left - 1)) wrong.push('a text runs out of the strip');
      if (P.textContent.length > 5 && lines > 1 && O.clientWidth < c.width - 1) wrong.push('a long status takes the step\'s room');
      if (b.left < 0 || b.right > innerWidth || b.top < 0) wrong.push('off the screen');
      for (const q of ['.gkh-fma', '.gkh-map', ...[...document.querySelectorAll('.gkh-tape')].map((_, i) => `T${i}`)]) { const e = q[0] === 'T' ? document.querySelectorAll('.gkh-tape')[+q[1]].getBoundingClientRect() : box(q); if (e?.width && over(b, e, 2)) wrong.push(`over ${q}`); }
      return { wrong, tops, lines, h: Math.round(b.height), route: !!box('.gkh-fma') };
    };
    window.__name = (m) => { ui.setMission(m); ui.update({ s, t: 0, limit: 720, objective: null, phase: 'run' }); const T = document.querySelector('.gkq-title'); return { text: T.textContent, cut: T.scrollWidth > T.clientWidth }; };
    // the display with all the instruments instead of the plain one
    window.__full = async (r) => {
      hud.setMode('full'); ui.setMission({ title: r.title }); const o = { label: r.label, progress: r.status, status: 'active', target: { x: 9000, y: 2600, z: -20000 }, def: { type: 'gates' } };
      ui.setObjective(o, 2, 4); ui.update({ s, t: 206, limit: 660, objective: o, phase: 'run' }); for (let i = 0; i < 4; i++) await wait();
      const under = over(box('.gkq-strip'), box('.gkh-fma')); hud.setMode('compact'); await wait(); return under;
    };
    // the first status comes while the strip is hidden or narrow (loading, a telephone held upright); then the strip is as it should be
    window.__later = async (label, status, css) => {
      const o = { label, progress: status, status: 'active', target: null, def: { type: 'gates' } }, B = document.querySelector('.gkq-strip'), go = () => ui.update({ s, t: 206, limit: 660, objective: o, phase: 'run' });
      const top = async (css) => { B.style.cssText = css; await wait(); ui.setObjective(o, 2, 4); go(); await wait(); B.style.cssText = ''; await wait(); go(); return Math.round(document.querySelector('.gkq-prog').getBoundingClientRect().top); };
      return [await top(''), await top(css)];
    };
  }, phone);
  return page;
}
const out = process.argv[2]; if (out) mkdirSync(out, { recursive: true });
for (const [name, w, h, phone] of [['computer', 1280, 720], ['small computer', 1024, 640], ['large computer', 1920, 1080], ['telephone', 844, 390, true], ['small telephone', 667, 375, true], ['tablet', 1180, 820, true]]) {
  const page = await open(w, h, phone), wrong = []; let most = 0, route = false, high = null;
  for (const r of rows) { const x = await page.evaluate((r) => window.__show(r), r); for (const t of x.wrong) wrong.push(`${r.id} "${r.label}" + "${r.status}": ${t}`); if (x.h > most) { most = x.h; high = r; } route ||= x.route; }
  check(`${name} ${w}×${h}: ${rows.length} pairs fit`, !wrong.length, wrong.length ? `${wrong.length}: ${wrong.slice(0, 6).join(' | ')}` : `at most ${most} px high`);
  if (phone) check(`${name}: the route's row does not lie under the strip`, !route);
  else check(`${name}: the route's row stays`, route);
  if (!phone) { const cut = []; for (const m of names) { const x = await page.evaluate((m) => window.__name(m), m); if (x.cut || x.text !== m.short) cut.push(`${m.id}: ${x.text}`); } check(`${name}: the ${names.length} short names are written out`, names.length > 2 && !cut.length, cut.join(' | ')); }
  // a status that grows and shrinks does not make the row jump
  for (const [label, ...st] of [['Öne geç, Çorlu\'ya götür', '1000 m arkanda', '90 m arkanda', '1,2 km önünde', '9 m önünde', '1000 m arkanda'], ['Zirvenin çevresinde tur (sola)', '0° / 270°', '10° / 270°', '100° / 270°'],
    ['Soluna geç: 300 m açık dur', '2,9 km', 'Öne geç: 700 m', 'Burada kal: 1/15'], ['Galata Kulesi\'nin yanında 75–120 m\'de 5 sn asılı kal', '0 / 5 sn', '0,5 / 5 sn', '0 / 5 sn']]) {
    const { tops } = await page.evaluate(([label, st]) => window.__show({ title: 'X', label }, st), [label, st]);
    check(`${name}: "${label}": the status keeps its row while it changes`, new Set(tops).size === 1, tops.join());
  }
  if (phone) check(`${name}: nor with all the instruments shown`, !await page.evaluate((r) => window.__full(r), high));
  for (const [what, css] of [['hidden', 'display: none'], ['narrow', 'width: 150px']]) {
    const [a, b] = await page.evaluate((css) => window.__later('Zirvenin çevresinde tur (sola)', '10° / 270°', css), css);
    check(`${name}: a status that came while the strip was ${what} finds its place`, a === b, `${a} ${b}`);
  }
  if (out) { for (const [k, r] of [['en-uzun', high], ['telsiz', rows.find((r) => r.label.startsWith('Öne geç, Çorlu'))]]) { await page.evaluate((r) => window.__show(r), r); await page.screenshot({ path: `${out}/${name.replace(/ /g, '-')}-${k}.png` }); } }
  { // the hover's readout: every state of it on one line inside the strip, and nothing jumps
    const x = await page.evaluate(() => window.__hover()); check(`${name}: the hover's readout has room for its words`, !x.wrong.length && x.high.length === 1, x.wrong.join(' | ') || x.texts.join(' | '));
    if (out) await page.screenshot({ path: `${out}/${name.replace(/ /g, '-')}-aski.png` }); }
  await page.context().close().catch(() => {});
}
await browser.close();
console.log(bad ? `${bad} of ${ran} FAILED` : `all ${ran} passed`);
process.exit(bad ? 1 : 0);
