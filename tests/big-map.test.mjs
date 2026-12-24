// The big map (src/ui/map.js) under a player's hands: points added, moved, put into a leg and deleted, runways approached, heights and speeds changed,
// wheel, two fingers, keys. With the real route, flight models, autopilot and runways of both maps. First each thing on its own (what lies under the
// pointer is what is taken, what is added lies under the pointer), then random hands in random flights: every state of the route can be flown and
// read, nothing unreadable is written, nothing drawn that a browser refuses. Run: node tests/big-map.test.mjs
import { readFileSync } from 'node:fs';
import { setupPage, SmallNode, Ev } from './small-dom.mjs';
import { readMarkup } from './small-html.mjs';
import { seen, Canvas } from './strict-canvas.mjs';

let clock = 1e6; performance.now = () => clock;
const page = setupPage(); readMarkup();
globalThis.Image = class { set src(v) {} };
globalThis.fetch = async () => new Response('', { status: 404 });
SmallNode.prototype.getContext = function (k) {
  if (this.tagName !== 'CANVAS' || k !== '2d') return null;
  if (!this._cv) { const self = this, c = new Canvas(); Object.defineProperties(c, { width: { get: () => self.width || 300 }, height: { get: () => self.height || 150 } }); this._cv = c.getContext('2d'); }
  return this._cv;
};
globalThis.OffscreenCanvas = Canvas;
Object.defineProperty(SmallNode.prototype, 'content', { get() { return this; } });   // (a <template>)
document.createDocumentFragment = () => document.createElement('fragment');
const box = { W: 900, H: 640 };
for (const [k, v] of [['clientWidth', () => box.W], ['clientHeight', () => box.H]]) Object.defineProperty(SmallNode.prototype, k, { get: v, configurable: true });

const { createNavMap } = await import('../src/ui/map.js');
const { createRoute } = await import('../src/nav/route.js');
const { ROUTE_SPEED } = await import('../src/nav/speed.js');
const { shared } = await import('../src/ui/shared.js');
const { REGION: { bounds: B } } = await import('../src/geo.js');
const { createFixedWingModel } = await import('../src/flight/fixedwing.js');
const { createHelicopterModel } = await import('../src/flight/helicopter.js');
const { runwayEnds } = await import('../src/flight/fixedwing-autopilot.js');
const { rng, KT, FT } = await import('../src/missions/util.js');

const json = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const MAPS = ['sf', 'ist'].map((m) => { const runways = json(`../data/${m}/runways.json`); return { runways, ends: runwayEnds(runways), region: json(`../data/${m}/region.json`) }; });
const SPEC = {}; for (const id of ['a320neo', 'f16', 'uh60', 'b737', 'nf5']) SPEC[id] = (await import(`../src/aircraft/${id}/spec.js`)).default;
const hills = (x, z) => Math.max(0, 40 * Math.sin(x / 700) + 60 * Math.cos(z / 900) + 30);
const NONSENSE = /undefined|NaN|\bnull\b|Infinity|\[object|\bfunction\b/;
let failed = 0, count = 0;
const check = (name, ok, detail = '') => { count++; if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && (!ok || detail.length < 80) ? `  ${detail}` : ''}`); };

function open(ac, M, { start = null, W = 900, H = 640 } = {}) {
  for (const n of [...document.body.children]) n.remove(); page.window._l = []; document._l = []; Object.assign(box, { W, H });
  Object.assign(page.window, { innerWidth: W + 300, innerHeight: H + 80 }); Object.assign(shared, { mapOpen: false, runways: null });
  Object.assign(B, M.region.local);   // (as src/maps does for the map flown)
  const spec = SPEC[ac], heli = spec.category === 'helicopter', f = (heli ? createHelicopterModel : createFixedWingModel)(spec), route = createRoute(), said = [];
  const world = { runways: M.runways, region: M.region, getGroundHeight: hills, isWater: () => false, isOnRunway: () => true, getObstacleHeight: () => -Infinity, hitTest: () => null };
  f.setRoute(route); f.reset(start || { x: 2000, z: -9000, heading: 0.7, altitude: heli ? 400 : 2500, speed: spec.spawnSpeed }, world);
  const map = createNavMap({ hud: { showMessage: (t) => said.push(t) }, route }), root = map.element; map.setFlight(f, { id: ac, spec });
  const g = { map, f, route, world, spec, heli, said, root, hands: { pitch: 0, roll: 0, yaw: 0, throttle: 0.6, brake: 0 } };
  const cv = root.querySelector('canvas');
  g.fire = (type, x, y, o = {}) => cv.dispatchEvent(new Ev(type, { target: cv, pointerId: 1, isPrimary: true, pointerType: 'mouse', button: 0, clientX: x, clientY: y, preventDefault() {}, ...o }));
  g.tap = (x, y) => { g.fire('pointerdown', x, y); g.fire('pointerup', x, y); g.frame(); };
  g.drag = (x0, y0, x1, y1) => { g.fire('pointermove', x0, y0); g.fire('pointerdown', x0, y0); for (let k = 1; k <= 6; k++) { g.fire('pointermove', x0 + (x1 - x0) * k / 6, y0 + (y1 - y0) * k / 6); g.frame(); } g.fire('pointerup', x1, y1); g.frame(); };
  g.frame = (dt = 0.3, fly = false) => { clock += dt * 1000; if (fly) { f.step(Math.min(dt, 1 / 30), g.hands, world); } map.update(dt, f, world); };
  g.at = (x, z) => { const p = map.project(x, z); return [p.x, p.y]; };
  g.buttons = (text) => root.querySelectorAll('button').filter((b) => !b.disabled && (text === undefined || b.textContent.trim() === text || b.title === text));
  g.press = (text, i = 0) => { const b = g.buttons(text)[i]; if (!b) return false; b.click(); clock += 800; g.frame(); g.frame(); return true; };
  g.key = (code) => document.body.dispatchEvent(new Ev('keydown', { code, target: document.body, preventDefault() {} }));
  g.pop = () => root.querySelector('.gkn-pop.on');
  map.open(); g.frame();
  return g;
}
const near = (a, b, e) => Math.abs(a - b) <= e;

{
  const no = [], say = (what, ok) => { if (!ok) no.push(what); }, g = open('a320neo', MAPS[0]), { map, route } = g;
  map.lookAt(2000, -9000, 0.05); g.frame();
  const P = [[300, 200], [520, 180], [640, 420]];
  for (const p of P) g.tap(...p);
  say(`three touches: three points (${route.waypoints.length})`, route.waypoints.length === 3 && route.waypoints.every((w, i) => { const [x, y] = g.at(w.x, w.z); return near(x, P[i][0], 1e-6) && near(y, P[i][1], 1e-6); }));
  g.drag(300, 200, 350, 260); say('a point drawn away lies under the pointer', route.waypoints.length === 3 && near(g.at(route.waypoints[0].x, route.waypoints[0].z)[0], 350, 1e-6) && near(g.at(route.waypoints[0].x, route.waypoints[0].z)[1], 260, 1e-6));
  const [a, b] = [g.at(route.waypoints[1].x, route.waypoints[1].z), g.at(route.waypoints[2].x, route.waypoints[2].z)], mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], ids = route.waypoints.map((w) => w.id);
  g.drag(...mid, mid[0] + 90, mid[1] - 30); say('the middle of a leg drawn away: a point between its ends', route.waypoints.length === 4 && route.waypoints[1].id === ids[1] && route.waypoints[3].id === ids[2] && near(g.at(route.waypoints[2].x, route.waypoints[2].z)[0], mid[0] + 90, 1e-6));
  const before = [map.project(0, 0), map.project(1000, 1000)]; g.drag(100, 500, 190, 540); const after = [map.project(0, 0), map.project(1000, 1000)]; say('the empty map drawn away: it goes with the pointer, no point', route.waypoints.length === 4 && near(after[0].x - before[0].x, 90, 1e-6) && near(after[1].y - before[1].y, 40, 1e-6));
  // the wheel and two fingers keep the place under them
  const w = route.waypoints[1], [px, py] = g.at(w.x, w.z); g.fire('wheel', px, py, { deltaY: -240, deltaMode: 0 }); g.frame(); say('the wheel zooms at the pointer', near(g.at(w.x, w.z)[0], px, 1e-6) && near(g.at(w.x, w.z)[1], py, 1e-6));
  g.fire('pointerdown', 300, 300, { pointerType: 'touch' }); g.fire('pointerdown', 500, 300, { pointerType: 'touch', pointerId: 2, isPrimary: false }); const s0 = map.project(1000, 0).x - map.project(0, 0).x;
  g.fire('pointermove', 250, 300, { pointerType: 'touch' }); g.fire('pointermove', 550, 300, { pointerType: 'touch', pointerId: 2, isPrimary: false }); say('two fingers apart: that much larger', near((map.project(1000, 0).x - map.project(0, 0).x) / s0, 1.5, 1e-6)); g.fire('pointerup', 250, 300, { pointerType: 'touch' }); g.fire('pointerup', 550, 300, { pointerType: 'touch', pointerId: 2, isPrimary: false }); g.frame();
  say('and no point where they were', route.waypoints.length === 4 && !g.pop());
  // a point's card
  map.lookAt(2000, -9000, 0.05); g.frame(); const q = () => route.waypoints[1]; g.tap(...g.at(q().x, q().z)); say(`a touch on a point: its card (${g.pop()?.textContent})`, /^Nokta 2Önceki noktadan [\d.,]+ NM · \d{3}°İrtifa/.test(g.pop()?.textContent.trim() || ''));
  const step = (row, dir) => g.pop().querySelectorAll('.gkn-altrow')[row].querySelectorAll('button')[dir].click(), alt0 = route.altFor(q()); step(0, 1); say('irtifa +: 500 ft more, this point only', near(route.altFor(q()) - alt0, 500 * FT, 1) && route.waypoints[2].alt === null); step(0, 0); step(0, 0); say('−: down again', near(alt0 - route.altFor(q()), 500 * FT, 1));
  for (let k = 0; k < 200; k++) step(0, 1); say('up to 39.000 ft', near(q().alt / FT, 39000, 1)); for (let k = 0; k < 200; k++) step(0, 0); say('down to 1.000 ft', near(q().alt / FT, 1000, 1)); g.pop().querySelectorAll('.gkn-altrow')[0].querySelector('b').click(); say('a touch on it: the route\'s own height', q().alt === null);
  step(1, 1); const v1 = q().spd / KT; step(1, 0); say(`hız + and − (${v1} kt)`, near(v1 - q().spd / KT, 10, 0.01)); for (let k = 0; k < 90; k++) step(1, 1); const R = ROUTE_SPEED.airliner; say('to the fastest', near(q().spd, R.max * KT, 0.01)); for (let k = 0; k < 90; k++) step(1, 0); say('to the slowest', near(q().spd, R.min * KT, 0.01));
  g.frame(1); g.frame(1); g.key('Escape'); say('Esc: the card goes, the map stays', !g.pop() && map.isOpen); g.tap(100, 600); say('then a touch adds again', route.waypoints.length === 5); g.key('Delete'); say('Delete takes the last one', route.waypoints.length === 4);
  g.tap(...g.at(q().x, q().z)); g.tap(120, 560); say('a touch beside an open card only closes it', !g.pop() && route.waypoints.length === 4);
  g.tap(...g.at(q().x, q().z)); g.press('Sil'); say('"Sil"', route.waypoints.length === 3 && !g.pop());
  say('"Rotayı uç"', g.press('Rotayı uç') && g.f.autopilot.on && g.f.autopilot.lnav && g.said.at(-1) === 'Otopilot rotada: LNAV' && !g.buttons('Rotayı uç').length);
  const last = route.waypoints[2]; g.tap(...g.at(last.x, last.z)); g.press('Direkt git'); say('"Direkt git": the points before it go', route.waypoints.length === 1 && route.activeWaypoint.id === last.id && g.f.autopilot.lnav);
  say('"Rotayı temizle"', g.press('Rotayı temizle') && !route.waypoints.length && /Rota yok/.test(g.root.textContent)); g.key('Escape'); say('Esc closes', !map.isOpen && !shared.mapOpen);
  check('the map: points, legs, wheel, fingers, a point\'s card, the keys', !no.length, no.join(' · '));
}
{ // the altitude a route has before anybody sets one: over the ground, not over the sea (Erzurum's runway is at 1,756 m); chosen again for a new route, unless the player set it
  const no = [], say = (what, ok) => { if (!ok) no.push(what); };
  for (const [ac, sea, high, low] of [['a320neo', 3000, 9000, 6500], ['uh60', 1000, 7000, 4500]]) {
    const g = open(ac, MAPS[0]), { map, route } = g; map.lookAt(2000, -9000, 0.05); g.frame(); let k = 0;
    const from = (altitude, agl, onGround, id = ac) => { map.setFlight({ altitude, agl, onGround, spec: SPEC[id], position: g.f.position, velocity: g.f.velocity }, { id, spec: SPEC[id] }); const at = [200 + 90 * (k++ % 6), 200], n = route.waypoints.length; clock += 2000; g.fire('pointerdown', ...at); g.fire('pointerup', ...at); say(`${ac}: a point more`, route.waypoints.length === n + 1); return Math.round(route.defaultAlt / FT); };
    const is = (what, got, want) => say(`${ac} ${what}: ${got} ft, not ${want}`, got === want);
    is('on a runway by the sea', from(6, 2, true), sea); is('a second point keeps it', from(1758, 2, true), sea); route.clear();
    is('taken off, the route cleared low over the sea and begun again', from(206, 200, false), sea); route.clear();
    is("on Erzurum's, the route cleared", from(1758, 2, true), high); route.clear();
    is('low over high ground', from(1060, 60, false), low); route.clear(); is('high in the air: as high as now', from(3048, 2500, false), 10000); route.clear();
    if (ac !== 'uh60') { is('then a helicopter low over the sea: its own 500 ft', from(26, 20, false, 'uh60'), 500); route.clear(); }
    from(6, 2, true); route.sequence(); route.setApproach(MAPS[0].ends[0], SPEC[ac].category); say(`${ac}: on the approach`, route.onApproach); is("its points flown, an approach on, one more over Erzurum's", from(1758, 2, true), high); route.clear();
    // a runway's "Direkt git" with points of the old route still ahead: a new route
    const direct = (own) => { const e = MAPS[0].ends[0]; map.lookAt(e.x, e.z, 0.09); g.frame(); g.tap(...g.at(e.x + e.dx * 60, e.z + e.dz * 60)); if (own) route.setDefaultAlt(own * FT); map.setFlight({ altitude: 1758, agl: 2, onGround: true, spec: SPEC[ac], position: g.f.position, velocity: g.f.velocity }, { id: ac, spec: SPEC[ac] });
      const b = g.pop()?.querySelectorAll('button').find((x) => x.textContent.trim() === 'Direkt git'); b?.click(); say(`${ac}: "Direkt git" on a runway`, b && route.waypoints.length === 1); map.lookAt(2000, -9000, 0.05); g.frame(); return Math.round(route.defaultAlt / FT); };
    from(6, 2, true); from(6, 2, true); is('two points by the sea, then "Direkt git" on a runway from Erzurum\'s', direct(), high); route.clear();
    from(6, 2, true); is("the same with the player's own", direct(4000), 4000); route.clear(); route.setDefaultAlt(null);
    route.setDefaultAlt(2000 * FT); is("the player's own stays", from(1758, 2, true), 2000);
  }
  check('the altitude of a new route counts from the ground', !no.length, no.join(' · '));
}
{
  const no = [], say = (what, ok) => { if (!ok) no.push(what); }; let n = 0, closed = 0;
  for (const M of MAPS) for (const ac of ['a320neo', 'f16', 'uh60']) for (const e of M.ends) {
    const { minX, maxX, minZ, maxZ } = M.region.local, g = open(ac, M, { start: { x: Math.min(maxX, Math.max(minX, e.x - e.dx * 20000 + 4000)), z: Math.min(maxZ, Math.max(minZ, e.z - e.dz * 20000)), heading: Math.atan2(e.dx, -e.dz), altitude: ac === 'uh60' ? 400 : 1500, speed: SPEC[ac].spawnSpeed } }), at = `${ac}, ${e.name}`;
    g.map.lookAt(e.x, e.z, 0.09); g.frame(); g.tap(...g.at(e.x + e.dx * 60, e.z + e.dz * 60)); n++;
    const t = g.pop()?.textContent || ''; say(`${at}: its card (${t.slice(0, 60)})`, t.includes(`Pist ${e.ident}`) && t.includes(`${Math.round(e.length).toLocaleString('de-DE')} m`));
    if (e.landing === false) { closed++; say(`${at}: departures only`, !g.buttons('Bu piste yaklaş').length && /inişe kapalı/.test(t)); continue; }
    say(`${at}: "Bu piste yaklaş"`, g.press('Bu piste yaklaş') && g.route.approach?.name === e.name && g.route.hasActive && g.f.autopilot.on && g.f.autopilot.lnav && /yaklaşması/.test(g.said.at(-1)));
    const P = g.route.waypoints, all = P.concat(g.f.position); say(`${at}: all of it on the map`, all.every((w) => { const [x, y] = g.at(w.x, w.z); return x > -1 && x < 901 && y > -1 && y < 641; }));
    say(`${at}: ends at the runway`, Math.hypot(P.at(-1).x - e.x, P.at(-1).z - e.z) < 400 && P.every((w) => [w.x, w.z].every(Number.isFinite)) && !NONSENSE.test(g.root.textContent));
    say(`${at}: "Yaklaşmayı kaldır"`, g.press('Yaklaşmayı kaldır') && !g.route.approach && !g.route.waypoints.length);
  }
  check(`"Bu piste yaklaş" at all ${n} runway ends of both maps, three aircraft (${closed} for departures only)`, !no.length && n > 60, no.slice(0, 6).join(' · '));
}
{
  const wrong = new Map(), note = (k, w) => { if (!wrong.has(k)) wrong.set(k, w); }, did = {}; let steps = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const r = rng(seed * 7919), pick = (a) => a[Math.floor(r() * a.length)], ac = pick(Object.keys(SPEC)), M = pick(MAPS), ground = r() < 0.2, [W, H] = pick([[900, 640], [360, 260], [1700, 1000], [600, 300]]), log = [];
    const e0 = pick(M.ends), g = open(ac, M, { W, H, start: ground ? { x: e0.x + e0.dx * 100, z: e0.z + e0.dz * 100, heading: Math.atan2(e0.dx, -e0.dz) } : null }), { route, map, f } = g;
    for (let i = 0; i < 120; i++) {
      const act = pick(['tap', 'tap', 'tap', 'wpt', 'wpt', 'drag', 'drag', 'button', 'button', 'button', 'wheel', 'pinch', 'key', 'rw', 'fly', 'fly', 'size', 'lost']), x = r() * W, y = r() * H; did[act] = (did[act] || 0) + 1; log.push(act); steps++;
      try {
        if (!map.isOpen) { map.open(); g.frame(); }
        if (act === 'tap') g.tap(x, y); else if (act === 'wpt' && route.length) { const w = pick(route.waypoints), p = g.at(w.x, w.z); if (r() < 0.5) g.tap(...p); else g.drag(...p, x, y); }
        else if (act === 'drag') g.drag(x, y, r() * W, r() * H); else if (act === 'button') { const b = pick(g.buttons()); log.push(b.textContent.trim() || b.title); b.click(); clock += pick([50, 900]); g.frame(); }
        else if (act === 'wheel') { g.fire('wheel', x, y, { deltaY: (r() - 0.5) * 900, deltaMode: pick([0, 1]) }); g.frame(); } else if (act === 'pinch') { const T = { pointerType: 'touch' }, U = { ...T, pointerId: 2, isPrimary: false }; g.fire('pointerdown', x, y, T); g.fire('pointerdown', r() * W, r() * H, U); for (let k = 0; k < 4; k++) { g.fire('pointermove', r() * W, r() * H, pick([T, U])); g.frame(0.02); } g.fire(pick(['pointerup', 'pointercancel']), x, y, T); g.fire('pointerup', x, y, U); g.frame(); }
        else if (act === 'key') { const k = pick(['Escape', 'Delete', 'Backspace']); g.key(k); g.frame(); } else if (act === 'rw') { const e = pick(M.ends); map.lookAt(e.x, e.z, 0.1); g.frame(); g.tap(...g.at(e.x, e.z)); if (r() < 0.7) g.press('Bu piste yaklaş'); }
        else if (act === 'fly') { for (let k = 0; k < 150; k++) g.frame(1 / 30, true); if (f.crashed) { f.reset({ x: 2000, z: -9000, heading: r() * 6, altitude: g.heli ? 400 : 2500, speed: g.spec.spawnSpeed }, g.world); g.frame(); } }
        else if (act === 'size') { [box.W, box.H] = pick([[W, H], [H, W], [500, 340]]); page.window.dispatchEvent(new Ev('resize')); g.frame(); } else if (act === 'lost') { g.fire('pointerdown', x, y, { pointerType: 'touch' }); g.fire('pointermove', x + 40, y, { pointerType: 'touch' }); g.frame(); }   // (its end never comes)
        const where = `seed ${seed}, ${ac}, ${log.slice(-3).join(' > ')}`, text = g.root.textContent;
        if (NONSENSE.test(text)) note(`the page says ${text.match(new RegExp(`.{0,30}(?:${NONSENSE.source}).{0,20}`))[0]}`, where);
        if (route.active < 0 || route.active > route.length || route.length !== route.user.length + (route.approach ? route.approach.points.length : 0)) note('the route has lost count', where);
        const S = ROUTE_SPEED[g.spec.category], top = (g.heli ? 10000 : 39000) * FT + 1;
        for (const w of route.waypoints) { if (![w.x, w.z].every(Number.isFinite)) note('a point that is nowhere', where); if (w.kind === 'wpt' && w.alt !== null && !(w.alt > 0 && w.alt <= top)) note(`a point at ${w.alt} m`, where); if (w.spd != null && !w.fixedSpd && !(w.spd >= S.min * KT - 0.1 && w.spd <= S.max * KT + 0.1)) note(`a leg at ${w.spd / KT} kt`, where); if (w.mach != null && !w.fixedSpd && !(w.mach >= S.machMin - 1e-9 && w.mach <= S.machMax + 1e-9)) note(`a leg at M${w.mach}`, where); }
        if (new Set(route.waypoints.map((w) => w.id)).size !== route.length) note('a point twice in the route', where);
        if (route.hasActive && !Number.isFinite(route.remaining())) note('an endless route', where);
        const c = map.project(f.position.x, f.position.z); if (![c.x, c.y].every(Number.isFinite)) note('a view of nowhere', where);
        if (!Number.isFinite(f.position.x + f.position.y + f.position.z)) note('an aircraft nowhere', where);
        if (g.pop() && !map.isOpen) note('a card on a closed map', where);
      } catch (err) { note(`${err.message} ${(err.stack || '').split('\n').find((l) => /\/src\//.test(l))?.trim().replace(/.*\/src\//, 'src/') ?? (err.stack || '').split('\n')[1]}`, `seed ${seed}, ${ac}, ${log.slice(-4).join(' > ')}`); }
    }
  }
  check(`60 flights with 120 random hands each  ${seen.calls} canvas calls`, !wrong.size, [...wrong].slice(0, 8).map(([k, v]) => `\n      ${k}  (${v})`).join(''));
}
console.log(`\n${count - failed}/${count} passed`);
process.exit(failed ? 1 : 0);
