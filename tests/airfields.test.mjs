// "81 meydan" (src/retention/airfields.js): every airfield of the Türkiye map can be collected, once, in free flight there and nowhere
// else; the landing card says it, the big map marks and counts it; nothing breaks without storage or with an unreadable one.
import { readFileSync } from 'node:fs';
import { setupPage, SmallNode } from './small-dom.mjs';
import { readMarkup } from './small-html.mjs';
import { Canvas } from './strict-canvas.mjs';

setupPage(); readMarkup();
globalThis.Image = class { set src(v) {} };
globalThis.fetch = async () => new Response('', { status: 404 });
const texts = [];
SmallNode.prototype.getContext = function (k) {
  if (this.tagName !== 'CANVAS' || k !== '2d') return null;
  if (!this._cv) { const self = this, c = new Canvas(); Object.defineProperties(c, { width: { get: () => self.width || 300 }, height: { get: () => self.height || 150 } }); this._cv = c.getContext('2d'); const fill = this._cv.fillText; this._cv.fillText = function (t, ...o) { texts.push(t); return fill.call(this, t, ...o); }; }
  return this._cv;
};
globalThis.OffscreenCanvas = Canvas;
Object.defineProperty(SmallNode.prototype, 'content', { get() { return this; } });
document.createDocumentFragment = () => document.createElement('fragment');
const box = { W: 900, H: 640 };
for (const [k, v] of [['clientWidth', () => box.W], ['clientHeight', () => box.H]]) Object.defineProperty(SmallNode.prototype, k, { get: v, configurable: true });

const A = await import('../src/retention/airfields.js');
const { loadMap, useMap, mapHooks } = await import('../src/maps/index.js'), { AIRPORTS, AIRPORT_ORDER, TIPS, TOUCH_TIPS } = await import('../src/ui/data.js');
Object.assign(mapHooks, { BRIDGES: [], AIRPORTS, AIRPORT_ORDER, TIPS, TOUCH_TIPS, TOWERS: {}, setNavData() {} });   // (as src/app/main.js)
const { createLandingCard } = await import('../src/ui/landing.js');
const { createNavMap } = await import('../src/ui/map.js');
const { createRoute } = await import('../src/nav/route.js');
const { runwayEnds } = await import('../src/flight/fixedwing-autopilot.js');
const { scoreLanding } = await import('../src/missions/landing-score.js');
const { REGION: { bounds } } = await import('../src/geo.js');

const json = (p) => JSON.parse(readFileSync(new URL('../' + p, import.meta.url), 'utf8')), loader = { loadJSON: async (p) => json(p) };
let failed = 0; const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`); };
const { runways } = await loadMap('tr', loader), world = { runways, getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => true, getObstacleHeight: () => -Infinity, hitTest: () => null };
await loadMap('ist', loader); await loadMap('sf', loader);
const ends = runwayEnds(runways), touch = (e, o = {}) => ({ x: e.x + e.dx * 400, y: e.elevation, z: e.z + e.dz * 400, heading: e.course * 180 / Math.PI, track: e.course * 180 / Math.PI, gs: 65, vs: -1, roll: 0, pitch: 3, ias: 65, onRunway: true, ...o });

// a flight that touches down where it is told to
function flight(category, handlers = {}) {
  const f = { spec: { category }, position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 }, heading: 0, pitch: 3, roll: 0, altitude: 0, ias: 65, onGround: true, crashed: false, assist: null, on: (k, cb) => { handlers[k] = cb; }, autopilot: {}, warnings: {} };
  f.land = (card, e, o = {}) => { const t = touch(e, o); Object.assign(f.position, { x: t.x, y: t.y, z: t.z }); f.heading = t.heading; const c = Math.cos(e.course), s = Math.sin(e.course), v = category === 'helicopter' ? 0 : 65; Object.assign(f.velocity, { x: s * v, z: -c * v }); handlers.touchdown({ verticalSpeed: o.vs ?? -1, onRunway: t.onRunway, roll: 0, pitch: 3 }); for (let i = 0; i < 40; i++) card.update(0.1, f); };
  return f;
}
const tag = () => document.querySelector('.gkls-tag').textContent;

{ // every airfield, by its best runway end, once
  A.reload(); localStorage.removeItem(A.STORE); useMap('tr');
  const card = createLandingCard({ getWorld: () => world, airports: AIRPORTS }), f = flight('fighter'); card.attach(f, { spec: f.spec });
  const said = [], under = [], fields = runways.airports.map((a) => a.icao);
  check('the map has 81 airfields, each with a runway end open for landing', fields.length === 81 && new Set(fields).size === 81 && fields.every((i) => ends.some((e) => e.airport === i && e.landing !== false)));
  for (const icao of fields) { f.land(card, ends.find((e) => e.airport === icao)); said.push(tag()); under.push(document.querySelector('.gkls-sub').textContent); }
  { const raw = fields.filter((icao, i) => !under[i].includes(` · ${AIRPORTS[icao].code} `)); check('and named by its short code (Ercan: ECN, not LCEN)', !raw.length && AIRPORTS.LCEN.code === 'ECN', raw.join(' ')); }
  check('a first landing on each of them is counted and said', said.every((t, i) => t === `Yeni meydan · ${i + 1}/81`), said.at(-1));
  f.land(card, ends.find((e) => e.airport === 'LTAC')); check('the second one there is an ordinary landing', tag() === 'İniş puanı');
  A.reload(); check('kept in the browser', A.countFields(runways) === 81);
  document.querySelector('.gkls').remove();
}
{ // what does not count
  A.reload(); localStorage.removeItem(A.STORE);
  const card = createLandingCard({ getWorld: () => world }), f = flight('fighter'), e = ends.find((x) => x.name === 'LTAZ 29'); card.attach(f, { spec: f.spec });
  f.land(card, e, { x: e.x + e.dx * 400 - e.dz * 200, z: e.z + e.dz * 400 + e.dx * 200, onRunway: false }); check('beside the runway: no', A.countFields(runways) === 0);
  card.setMissionMode(true); f.land(card, e); check('in a mission: no', A.countFields(runways) === 0 && tag() === 'İniş puanı'); card.setMissionMode(false);
  useMap('ist'); f.land(card, e); check('on another map: no', A.countFields(runways) === 0); useMap('tr');
  f.assist = { on: true }; f.land(card, e); check('an assisted landing counts and says that it was one', A.countFields(runways) === 1 && tag() === 'Yeni meydan · 1/81 · destekli', tag());
  document.querySelector('.gkls').remove();
}
{ // a helicopter lands beside a runway too, but not in the next village
  const e = ends.find((x) => x.name === 'LTAR 01') || ends.find((x) => x.airport === 'LTAR'), at = (side) => { const t = touch(e, { x: e.x + e.dx * 400 - e.dz * side, z: e.z + e.dz * 400 + e.dx * side, gs: 0, onRunway: false }); return A.fieldOf(scoreLanding(t, { category: 'helicopter', ends }), t, runways); };
  check('a helicopter on the apron: that airfield; 2 km away: none', at(300) === 'LTAR' && at(2000) === null, `${at(300)} ${at(2000)}`);
}
{ // the big map
  A.reload(); localStorage.removeItem(A.STORE); useMap('tr'); Object.assign(bounds, json('data/tr/region.json').local);
  const e = ends.find((x) => x.airport === 'LTAZ'), f = flight('fighter'); Object.assign(f.position, { x: e.x, y: 1500, z: e.z });
  const map = createNavMap({ hud: { showMessage() {} }, route: createRoute() }), note = () => map.element.querySelector('.gkn-title').querySelector('small').textContent; map.setFlight(f, { id: 'f16', spec: f.spec });
  const draw = () => { texts.length = 0; map.lookAt(e.x, e.z, 0.02); for (let i = 0; i < 3; i++) map.update(0.3, f, world); return texts.filter((t) => /^LTAZ|^NAV/.test(t)); };
  map.open(); const before = draw(), n0 = note(); A.recordField('LTAZ'); const after = draw();
  check('the map: no mark and its old title before', before.length > 0 && !before.join().includes('✓') && n0 === 'rota planlama', before[0]);
  check('the map: ✓ and the count after', after.some((t) => t.endsWith(' ✓')) && note() === '1/81 meydan', `${after[0]} · ${note()}`);
  const { readFileSync } = await import('node:fs'), small = map.element.querySelector('.gkn-title').querySelector('small'), kept = () => small.classList.contains('gkn-been');
  const phone = readFileSync(new URL('../src/ui/touch.js', import.meta.url), 'utf8'), counted = kept();   // (a phone's header hides the small print, but not the count)
  useMap('ist'); draw(); check('the map: another map keeps its title', note() === 'rota planlama');
  check('the map on a phone: the count stays, the old small print does not', counted && !kept() && phone.includes('.gkx-phone .gkn-title small:not(.gkn-been)')); useMap('tr');
}
{ // storage
  for (const junk of ['', '{', 'null', '[]', '{"on":[1]}', '{"on":{"LTAC":5,"__proto__":"20261224","ltac":"20261224","LTBA":"20261224"}}']) { A.reload(); localStorage.setItem(A.STORE, junk); const n = A.countFields(runways); if (n !== (junk.includes('LTBA') ? 1 : 0)) check(`unreadable storage: ${junk}`, false, String(n)); }
  A.reload(); const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  check('storage blocked: this page still counts', A.recordField('LTAC', blocked) && !A.recordField('LTAC', blocked) && A.countFields(runways) === 1);
  const mem = {}, two = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } }; A.reload(); A.recordField('LTAC', two); mem[A.STORE] = JSON.stringify({ v: 1, on: { LTAC: '20261224', LTBJ: '20261224' } }); A.recordField('LTFM', two);
  check('two tabs: nothing is lost', Object.keys(JSON.parse(mem[A.STORE]).on).sort().join() === 'LTAC,LTBJ,LTFM');
  mem[A.STORE] = JSON.stringify({ v: 1, on: { ...JSON.parse(mem[A.STORE]).on, LTAI: '20261220' } });
  check('two tabs: an airfield the other one has is not new, its first day stays', !A.recordField('LTAI', two, '20261224') && JSON.parse(mem[A.STORE]).on.LTAI === '20261220');
}
console.log(failed ? `${failed} FAILED` : 'all passed'); process.exit(failed ? 1 : 0);
