// The main menu (src/ui/menu.js, route-picker.js): what is marked on it is what "Uç" starts, and what it shows at the next visit. Random players on
// desktops and phones choose aircraft, map, start, city, destination, paint, day / night, fuel and flares with buttons, lists and keys, on the real
// start points of the three maps. The page and the paints' index are stand-ins. Run: node tests/menu-choice.test.mjs
import { readFileSync } from 'node:fs';
import { setupPage, SmallNode, Ev } from './small-dom.mjs';

const page = setupPage({ store: { 'gokyuzu.onboarded': '1' } }), P = SmallNode.prototype, later = globalThis.setTimeout, sleep = (ms) => new Promise((r) => later(r, ms));
P.replaceChildren = function (...a) { this.textContent = ''; this.append(...a); };
P.replaceWith = function (n) { this.parentNode.insertBefore(n, this); this.remove(); };
P.toggleAttribute = function (k, on) { if (on) this.setAttribute(k, ''); else this.removeAttribute(k); };
let stays = false;   // (the random players leave the page of the stores at once: behind an open one the menu cannot be used)
P.showModal = function () { this.open = true; if (!stays) queueMicrotask(() => this.close()); }; P.close = function () { this.open = false; this.dispatchEvent?.(new Event('close')); };
P.scrollTo = () => {}; P.getContext = () => new Proxy({}, { get: () => () => ({ width: 1, data: [], addColorStop() {} }), set: () => true });
Object.defineProperty(P, 'content', { get() { return this; }, configurable: true });
// <select>: its value is that of the marked option, and only one that is there
const options = (n) => n.querySelectorAll('option');
P.add = function (o) { this.append(o); }; globalThis.Option = class { constructor(t, v) { const o = document.createElement('option'); o.textContent = t; o._v = String(v); return o; } };
Object.defineProperty(P, 'value', { configurable: true, get() { if (this.tagName === 'OPTION') return this._v; if (this.tagName !== 'SELECT') return this._value ?? ''; const o = options(this); return (o.find((x) => x._v === this._v) || o[0])?._v ?? ''; }, set(v) { if (this.tagName === 'SELECT' || this.tagName === 'OPTION') this._v = String(v); else this._value = v; } });
globalThis.IntersectionObserver = globalThis.ResizeObserver = class { observe() {} disconnect() {} unobserve() {} };
Object.defineProperty(document, 'fonts', { value: { ready: Promise.resolve() }, configurable: true });
globalThis.Image = class { set src(v) {} decode() { return Promise.reject(new Error('none')); } addEventListener() {} };
const PAINTS = { f16: { soloturk: { name: 'SoloTürk', swatch: ['#111111', '#eeaa00'], default: true }, gri: { name: 'Gri', swatch: ['#777777', '#999999'] } }, nf5: { yildiz: { name: 'Türk Yıldızları', swatch: ['#ff0000', '#ffffff'] } }, uh60: { jandarma: { name: 'Jandarma', swatch: ['#003355', '#ffffff'] } } };
globalThis.fetch = async (u) => { const id = /aircraft\/(\w+)\/liveries\.json/.exec(String(u?.url ?? u))?.[1]; return id && PAINTS[id] ? new Response(JSON.stringify(PAINTS[id]), { status: 200 }) : new Response('', { status: 404 }); };
console.warn = () => {};

const { createMenu } = await import('../src/ui/menu.js');
const { AIRCRAFT } = await import('../src/aircraft/registry.js');
const { MAPS, loadMap, mapHooks } = await import('../src/maps/index.js');
const { AIRPORTS, AIRPORT_ORDER, TIPS, TOUCH_TIPS } = await import('../src/ui/data.js');
Object.assign(mapHooks, { BRIDGES: [], AIRPORTS, AIRPORT_ORDER, TIPS, TOUCH_TIPS, TOWERS: {}, setNavData() {} });   // (as src/app/main.js)
const { shared } = await import('../src/ui/shared.js');
const { hasFlares } = await import('../src/aircraft/display-options.js');
const { rng } = await import('../src/missions/util.js');

const files = { loadJSON: async (p) => { try { return JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')); } catch { throw Object.assign(new Error(p), { status: 404 }); } } };
const load = (id) => loadMap(id, files), DATA = {}; for (const id of Object.keys(MAPS)) DATA[id] = await load(id);
const NONSENSE = /undefined|NaN|\bnull\b|Infinity|\[object|\bfunction\b/;
let failed = 0, count = 0;
const check = (name, ok, detail = '') => { count++; if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && (!ok || detail.length < 90) ? `  ${detail}` : ''}`); };

async function open(mapId) {
  document.body.textContent = ''; page.window._l = []; document._l = []; Object.assign(shared, { choice: null, modalOpen: 0, missionsMenu: null });
  const box = document.createElement('div'), g = { choice: null, box }; document.body.append(box);
  createMenu(box, { aircraft: AIRCRAFT, spawns: DATA[mapId].spawns, maps: { id: mapId, list: Object.values(MAPS), load } }).then((r) => { g.choice = r; });
  await sleep(12);
  g.on = (s) => box.querySelectorAll(s).filter((b) => b.getAttribute('aria-checked') === 'true');
  g.shown = () => { const one = (s) => { const b = g.on(s); return b.length === 1 ? b[0] : null; }, set = (id) => box.querySelectorAll('.gkm-set').find((n) => n.dataset.set === id);
    const map = Object.values(MAPS).find((m) => m.name === one('.gkm-maps button')?.textContent)?.id, dep = box.querySelectorAll('.gkm-route select'), regional = dep.length === 2 && !box.querySelector('.gkm-route').hidden;
    return { map, aircraft: one('.gkm-card')?.dataset.id, spawn: one('.gkm-spawn')?.title, paint: one('.gkm-paint button')?.getAttribute('aria-label') ?? null, night: !box.querySelector('.gkm-tod').hidden && one('.gkm-tod button')?.dataset.tod === 'night',
      fuel: set('fuel').querySelectorAll('button').find((b) => b.getAttribute('aria-checked') === 'true')?.dataset.v, flares: set('flares').querySelectorAll('button').find((b) => b.getAttribute('aria-checked') === 'true')?.dataset.v, flaresShown: !set('flares').hidden,
      from: regional ? dep[0].value : null, to: regional ? dep[1].value : null, label: box.querySelector('.gkm-fly').getAttribute('aria-label'), title: box.querySelector('.gkm-hero h2')?.textContent, start: box.querySelector('.gkm-sel').textContent }; };
  g.key = (code, target = document.body) => target.dispatchEvent(new Ev('keydown', { code, key: code, target, preventDefault() {} }));
  return g;
}

const wrong = new Map(), note = (k, w) => { if (!wrong.has(k)) wrong.set(k, w); }, did = {}, flown = { sf: 0, ist: 0, tr: 0 };
let steps = 0, again = 0;
for (let seed = 1; seed <= 90; seed++) {
  const r = rng(seed * 6151), pick = (a) => a[Math.floor(r() * a.length)], log = [], touch = seed % 3 === 0;
  if (seed % 4 === 1) { while (localStorage.length) localStorage.removeItem(localStorage.key(0)); localStorage.setItem('gokyuzu.onboarded', '1'); }
  page.window.matchMedia = globalThis.matchMedia = (q) => ({ matches: touch && /coarse|hover: none/.test(q), addEventListener() {}, addListener() {} });
  let mapId = pick(['sf', 'ist', 'tr']), g = await open(mapId), B = g.box;
  const where = () => `seed ${seed}${touch ? ' (phone)' : ''}, ${log.slice(-4).join(' > ')}`;
  const all = (sel) => B.querySelectorAll(sel).filter((b) => !b.disabled && !b.hidden && !(b.closest('.gkm-set')?.hidden) && !(b.closest('.gkm-tod')?.hidden));
  const look = () => {
    const s = g.shown(), spawns = DATA[s.map]?.spawns, a = AIRCRAFT.find((x) => x.id === s.aircraft);
    if (!s.map || !a) { note('not one map and one aircraft are marked', where()); return null; }
    if (!s.spawn) { note('not one start is marked', where()); return null; }
    if (s.title !== a.name) note('the big name is not the marked aircraft', `${s.title} / ${a.name}, ${where()}`);
    if (!s.label.startsWith('Uç: ')) note('"Uç" does not say what it starts', where());
    if (s.night !== / · gece/.test(s.label)) note('"Uç" and day / night', `${s.label}, ${where()}`);
    if ((s.fuel === 'unlimited') !== /sınırsız yakıt/.test(s.label)) note('"Uç" and the fuel', where());
    if (s.flaresShown !== hasFlares(a)) note('flares are offered to the wrong aircraft', `${a.id}, ${where()}`);
    if (s.to && s.to === s.from) note('from a city to itself', where());
    const t = B.textContent; if (NONSENSE.test(t)) note(`the page says ${t.match(new RegExp(`.{0,30}(?:${NONSENSE.source}).{0,20}`))[0]}`, where());
    return s;
  };
  look();
  const n = 5 + Math.floor(r() * 25);
  for (let i = 0; i < n; i++) {
    const act = pick(['card', 'card', 'spawn', 'spawn', 'map', 'tod', 'set', 'set', 'paint', 'paint', 'key', 'key', 'key', 'city', 'to', 'to', 'swap', 'dot']); did[act] = (did[act] || 0) + 1; log.push(act); steps++;
    const click = (sel) => { const b = pick(all(sel)); if (b) { log.push(b.dataset.id || b.getAttribute('aria-label') || b.textContent.slice(0, 20)); if (b.onclick) b.onclick(); else b.click(); } };
    try {
      if (act === 'card') click('.gkm-card'); else if (act === 'spawn') click('.gkm-spawn'); else if (act === 'map') { click('.gkm-maps button'); await sleep(6); } else if (act === 'tod') click('.gkm-tod button'); else if (act === 'set') click('.gkm-set button'); else if (act === 'paint') click('.gkm-paint button');
      else if (act === 'key') { const k = pick(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Digit1', 'Digit5', 'Digit9', 'Numpad3', 'F1', 'Escape']); log.push(k); g.key(k); }
      else if (act === 'city' || act === 'to') { const sel = B.querySelectorAll('.gkm-route select')[act === 'city' ? 0 : 1]; if (sel && !B.querySelector('.gkm-route').hidden) { const o = pick(options(sel)); if (o) { sel.value = o._v; log.push(o._v); sel.dispatchEvent(new Ev('change', { target: sel })); } } }
      else if (act === 'swap') { const s0 = g.shown(), b = B.querySelector('.gkm-route-swap'); if (b && !B.querySelector('.gkm-route').hidden && !b.disabled) { b.click(); const s1 = g.shown(); if (s1.from !== s0.to || s1.to !== s0.from) note('⇄ does not change departure and arrival', `${s0.from} → ${s0.to} became ${s1.from} → ${s1.to}, ${where()}`); } }
      else if (act === 'dot') { const d = pick(all('.gkm-region-point')); if (d) d.click(); }
      if (r() < 0.2) await sleep(2);
    } catch (e) { note(`${e.message} ${(e.stack || '').split('\n').find((l) => /\/src\//.test(l))?.trim().replace(/.*\/src\//, 'src/') ?? e.stack.split('\n')[1]}`, where()); }
    look();
  }
  await sleep(8);
  const s = look(); if (!s) continue;
  if (r() < 0.5) g.key(pick(['Enter', 'NumpadEnter'])); else B.querySelector('.gkm-fly').click();
  await sleep(3);
  const c = g.choice; if (!c) { note('"Uç" starts nothing', where()); continue; }
  flown[c.map]++;
  const sp = DATA[c.map].spawns.find((x) => x.id === c.spawnId), paint = c.livery ? PAINTS[c.aircraftId]?.[c.livery]?.name : 'Standart';
  if (c.aircraftId !== s.aircraft || c.map !== s.map) note('another aircraft or map than the marked one', `${JSON.stringify(c)} / ${JSON.stringify(s)}, ${where()}`);
  if (!sp) note('a start that this map does not have', `${c.spawnId} on ${c.map}, ${where()}`);
  if (c.night !== s.night || c.fuel !== s.fuel || c.flares !== s.flares) note('day / night, fuel or flares are not the marked ones', where());
  if ((s.paint ?? 'Standart') !== paint) note('another paint than the marked one', `${c.livery} / ${s.paint}, ${where()}`);
  if ((c.destination || '') !== (s.to || '')) note('another destination', `${c.destination} / ${s.to}, ${where()}`);
  if (sp?.city && sp.city !== s.from) note('a start in another city', `${sp.city} / ${s.from}, ${where()}`);
  if (shared.choice?.aircraftId !== c.aircraftId || shared.choice?.spawnName !== sp?.name) note('the loading screen gets something else', where());
  // the next visit
  const keep = JSON.stringify([s.aircraft, s.map, s.spawn, s.night, s.fuel, s.flares, s.paint, s.from, s.to]);
  g = await open(c.map); B = g.box; again++; log.push('next visit'); const z = look();
  if (z && JSON.stringify([z.aircraft, z.map, z.spawn, z.night, z.fuel, z.flares, z.paint, z.from, z.to]) !== keep) note('the next visit shows something else', `${keep} → ${JSON.stringify([z.aircraft, z.map, z.spawn, z.night, z.fuel, z.flares, z.paint, z.from, z.to])}, ${where()}`);
}
check(`90 players, ${steps} choices, ${again} next visits: what is marked is what flies`, !wrong.size && again === 90, [...wrong].slice(0, 9).map(([k, v]) => `\n      ${k}  (${v})`).join(''));
check('on all three maps, with every way to choose', Object.values(flown).every((n) => n > 8) && ['card', 'spawn', 'map', 'tod', 'set', 'paint', 'key', 'city', 'to', 'swap'].every((k) => did[k] > 20), JSON.stringify(flown));
// What hangs under the wings: the row, the page it opens (src/ui/loadout.js) and what "Uç" takes along. While that page is open the menu's keys rest.
{
  while (localStorage.length) localStorage.removeItem(localStorage.key(0)); localStorage.setItem('gokyuzu.onboarded', '1');
  page.window.matchMedia = globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
  let g = await open('sf'); stays = true;
  const card = async (id) => { g.box.querySelectorAll('.gkm-card').find((c) => c.dataset.id === id).click(); await sleep(6); };
  const row = () => g.box.querySelectorAll('.gkm-set').find((n) => n.dataset.set === 'stores'), button = () => row().querySelector('button');
  const boxes = () => document.body.querySelectorAll('dialog'), press = (name) => boxes()[0].querySelectorAll('button').find((b) => b.textContent === name).click();
  const until = async (f) => { for (let i = 0; i < 300 && !f(); i++) await sleep(5); };
  const at = () => { const s = g.shown(); return `${s.aircraft} ${s.spawn}`; };
  await card('f16');
  check('a display team’s paint carries nothing, and the row says so', !row().hidden && button().disabled && button().textContent === 'Bu boyada takılmaz', button().textContent);
  g.box.querySelectorAll('.gkm-paint button').find((b) => b.getAttribute('aria-label') === 'Standart').click();
  check('the standard paint does', !button().disabled && button().textContent === 'Temiz ›', button().textContent);
  const rows = []; for (const a of AIRCRAFT) { await card(a.id); if (!row().hidden) rows.push(a.id); }
  check('the five jets with stores have the row', rows.sort().join() === 'f16,f22,f35,f4,kaan', rows.join());
  await card('f4');
  button().click(); button().click(); await until(() => boxes().length); await sleep(20);
  check('two quick presses open one page', boxes().length === 1, String(boxes().length));
  const before = at(), pick = boxes()[0].querySelectorAll('select')[1];
  for (const k of ['ArrowDown', 'ArrowUp', 'ArrowRight', 'Digit3', 'Numpad5']) { g.key(k, pick); if (at() !== before) break; }
  g.key('ArrowRight'); g.key('Enter'); await sleep(5);
  check('keys on the open page change nothing behind it and do not start the flight', at() === before && !g.choice, `${before} → ${at()} ${g.choice ? 'flying' : ''}`);
  press('SOM'); press('Tak'); await sleep(5);
  check('what was taken is on the row, and the menu’s keys work again', !boxes().length && button().textContent === 'SOM ›' && button().getAttribute('aria-label') === 'Mühimmat: SOM' && !shared.modalOpen, button().textContent);
  await card('kaan'); check('each aircraft keeps its own load', button().textContent === 'Temiz ›', button().textContent);
  await card('f4'); g.key('Enter'); await sleep(5);
  check('"Uç" takes the load along', g.choice?.stores === 'som', JSON.stringify(g.choice));
  g = await open('sf'); await card('f4'); await until(() => button().textContent === 'SOM ›');
  check('the next visit has it still', button().textContent === 'SOM ›', button().textContent);
  const edit = async () => {
    button().click();
    await until(() => boxes().length);
    return boxes()[0].querySelector('.gkld-ammo').querySelector('input');
  };
  const ammo = await edit();
  check('ammunition is limited by default', !ammo.checked && !ammo.disabled);
  ammo.checked = true; press('Vazgeç'); await sleep(5);
  const again = await edit();
  check('cancel keeps the old supply', !again.checked);
  again.checked = true; press('Tak'); await sleep(5);
  check('unlimited is marked on the chosen load', button().textContent.includes('∞') && button().getAttribute('aria-label').includes('Sınırsız mühimmat'));
  await card('kaan');
  const empty = await edit();
  check('a clean aircraft has no ammunition, and each aircraft keeps its own mode', empty.disabled && !empty.checked);
  press('Vazgeç'); await sleep(5);
  await card('f4'); g.key('Enter'); await sleep(5);
  check('practice follows the selected load into flight', g.choice?.ammo === 'unlimited' && g.choice?.stores === 'som');
  g = await open('sf'); await card('f4');
  const remembered = await edit();
  check('the next visit remembers practice', remembered.checked);
  remembered.checked = false; press('Tak'); await sleep(5);
  check('the pilot can return to limited ammunition', button().textContent === 'SOM ›');
  g.key('Enter'); await sleep(5);
  localStorage.setItem('gokyuzu-sf.menu.stores.f4', JSON.stringify('1:tank370,9:tank370'));
  localStorage.setItem('gokyuzu-sf.menu.ammo.f4', JSON.stringify('unlimited'));
  g = await open('sf'); await card('f4'); g.key('Enter'); await sleep(30);
  check('tank-only loads stay outside practice', g.choice?.stores === '1:tank370,9:tank370' && !g.choice.ammo, JSON.stringify(g.choice));
  stays = false;
}
// Opening an old world choice and switching to a helicopter and back
// must use the same filtered list as clicking "Uç".
{
  const {worldAnchor}=await import('../src/maps/world/game-map.js');
  const {startOptions,linkedStart}=await import('../src/maps/world/plan-gate.js');
  const {routeWarning}=await import('../src/maps/world/game-route.js');
  const {default:assert}=await import('node:assert/strict');
  const airliner={id:'a350',name:'Airbus A350-900',category:'airliner',role:'Yolcu uçağı'};
  const record={id:'LFPG',icao:'LFPG',name:'Paris',lat:49.01,lon:2.55,elevationM:120,
    runways:[
      ['08H','26H',440,30,'GRASS',2.558572,2.564603],['08L','26R',4215,45,'ASP',2.52,2.578],
      ['09R','27L',3100,39,'CON',2.52,2.562],
    ].map(([aIdent,bIdent,lengthM,widthM,surface,x0,x1])=>({aIdent,bIdent,lengthM,widthM,surface,
      a:{lat:49.015,lon:x0},b:{lat:49.016,lon:x1},geometry:'precise',lengthSource:'reported'}))};
  const data=worldAnchor(record);
  const apt=data.runways.airports[0];
  const choices=a=>startOptions(data.spawns,apt,a);
  assert.deepEqual(choices(airliner).filter(s=>s.airport&&!s.gate).map(s=>s.runwayEnd),['08L','26R']);
  assert.equal(choices({id:'a320neo',category:'airliner'}).filter(s=>s.airport&&!s.gate).length,4);
  // A stand is for airliners. A helicopter keeps every other start, and the
  // source list keeps the stand for a flight saved there.
  const stand=data.spawns.find(s=>s.gate);
  assert.ok(stand && choices(airliner).includes(stand));
  assert.deepEqual(choices({category:'helicopter'}),data.spawns.filter(s=>!s.gate));
  assert.deepEqual(choices({category:'fighter'}).filter(s=>s.gate),[]);
  for(const a of AIRCRAFT)assert.ok(a.category==='airliner' || !data.spawns.find(s=>s.id===data.defaultSpawns[a.id]).gate,a.id);
  // Paris has a surveyed stand. Elsewhere the world draws a pad, except at a
  // field with its own ground mesh, where the start is only kept for saves.
  const kind=more=>worldAnchor({...record,...more}).spawns.find(s=>s.gate).stand;
  assert.equal(stand.stand,'surveyed');
  assert.equal(kind({id:'ZZZZ',icao:'ZZZZ'}),'pad');
  assert.equal(kind({id:'ZZZZ',icao:'ZZZZ',regional:'tr'}),'bare');
  const link=(a,id)=>linkedStart(data.spawns,apt,a,id);
  assert.equal(link(airliner,stand.id),stand.id);
  assert.equal(link({category:'fighter'},stand.id),null,'a link does not put a fighter at a stand');
  assert.equal(link({category:'helicopter'},stand.id),null);
  assert.equal(link({category:'fighter'},'WORLD-LFPG-08H'),'WORLD-LFPG-08H','other starts stay explicit');
  assert.equal(link(airliner,'nowhere'),null);
  const grass=worldAnchor({...record,runways:record.runways.slice(0,1)});
  const short=grass.runways.airports[0];
  assert.match(routeWarning({airports:[apt,short]},airliner),/uygun iniş pisti/);
  assert.ok(startOptions(grass.spawns,short,airliner).every(s=>s.airborne&&!s.final));
  assert.equal(grass.defaultSpawns.a350,'WORLD-AIR-LFPG');
  const map={...data,id:'world',name:'Dünya',title:'Dünya',module:{startOptions,routeWarning}};
  const box=document.createElement('div');
  document.body.replaceChildren(box);
  Object.assign(shared,{choice:null,modalOpen:0,missionsMenu:null});
  localStorage.setItem('gokyuzu-sf.menu.world', JSON.stringify({
    aircraftId:'a350',spawnManual:true,spawnId:'WORLD-LFPG-08H',
  }));
  const result=createMenu(box,{aircraft:[airliner,AIRCRAFT.find(a=>a.id==='uh60')],spawns:data.spawns,
    maps:{id:'world',list:[map],load:async()=>data}});
  const buttons=()=>box.querySelectorAll('.gkm-spawn');
  const grassButton=()=>buttons().find(s=>s.title.includes('08H'));
  const [jet,heli]=box.querySelectorAll('.gkm-card');
  assert.ok(!grassButton());
  heli.click();
  assert.ok(grassButton());
  grassButton().click();
  assert.equal(grassButton().getAttribute('aria-checked'),'true');
  jet.click();
  assert.ok(!grassButton());
  assert.ok(buttons().some(s=>s.title.includes('08L') && s.getAttribute('aria-checked')==='true'));
  const standButton=()=>buttons().find(s=>/Parkta/.test(s.title));
  assert.ok(standButton());
  standButton().click();
  assert.equal(standButton().getAttribute('aria-checked'),'true');
  heli.click();
  assert.ok(!standButton() && buttons().filter(s=>s.getAttribute('aria-checked')==='true').length===1);
  assert.doesNotMatch(buttons().find(s=>s.getAttribute('aria-checked')==='true').title,/Parkta/);
  jet.click();
  buttons().find(s=>/Pist 08L/.test(s.title)).click();
  box.querySelector('.gkm-fly').click();
  assert.equal((await result).spawnId,'WORLD-LFPG-08L');
  check('aircraft changes filter stale world starts, retain helicopter options and fall back to flight over short fields',true);

  // The warning is computed from the selected aircraft and actual start.
  // It never prevents the pilot from departing with the chosen options.
  const west={...record,id:'KSFO',icao:'KSFO',name:'San Francisco',lat:37.62,lon:-122.38,
    runways:record.runways.slice(1,2).map(r=>({...r,a:{lat:37.62,lon:-122.4},b:{lat:37.62,lon:-122.36}}))};
  const leg={...map,...worldAnchor(record,west)};
  localStorage.setItem('gokyuzu-sf.menu.world',JSON.stringify({aircraftId:'a320neo'}));
  localStorage.setItem('gokyuzu-sf.menu.fuel','real');
  const container=document.createElement('div');
  document.body.replaceChildren(container);
  Object.assign(shared,{choice:null,modalOpen:0,missionsMenu:null});
  const select=createMenu(container,{aircraft:[airliner,AIRCRAFT.find(a=>a.id==='a320neo')],
    spawns:leg.spawns,maps:{id:'world',list:[leg],load:async()=>leg}});
  const warning=()=>container.querySelector('.gkm-world-dest').querySelector('small').textContent;
  const [wide,narrow]=container.querySelectorAll('.gkm-card');
  const [real,unlimited]=container.querySelectorAll('.gkm-set')
    .find(x=>x.dataset.set==='fuel').querySelectorAll('button');
  assert.match(warning(),/Yakıt yetmeyebilir.*A320neo.*yükle.*yedek.*19.000 kg/);
  unlimited.click();
  assert.equal(warning(),'');
  real.click();
  assert.match(warning(),/Yakıt yetmeyebilir/);
  wide.click();
  assert.equal(warning(),'');
  narrow.click();
  assert.match(warning(),/Yakıt yetmeyebilir/);
  const go=container.querySelector('.gkm-fly');
  assert.ok(!go.disabled);
  go.click();
  const choice=await select;
  assert.equal(choice.aircraftId,'a320neo');
  assert.equal(choice.destination,'KSFO');
  check('world range warning follows aircraft, payload and fuel choice before launch',true);
}
console.log(`\n${count - failed}/${count} passed`);
process.exit(failed ? 1 : 0);
