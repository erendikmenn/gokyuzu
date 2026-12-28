// The maps, the tapes and the menu in moments between two states (src/ui): the baked map's picture arriving late, a helicopter's hold
// over high ground, the big map left open in flight, a map tile that failed once, a map chosen in the menu that takes its time, a third
// finger on the map. The real modules on a small stand-in page (tests/small-dom.mjs).
//   node tests/map-and-menu.test.mjs [part]     (without a part: every one, each in its own process, at the same time)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { setupPage, SmallNode, Ev } from './small-dom.mjs';

const PARTS = ['picture', 'none', 'jump', 'hold', 'glide', 'panel', 'tile', 'menu', 'finger'], part = process.argv[2];
if (!part) {
  const codes = await Promise.all(PARTS.map((l) => new Promise((done) => {
    let out = ''; const p = spawn(process.execPath, [process.argv[1], l]);
    for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { out += d; });
    p.on('close', (code) => { process.stdout.write(out); done(code); });
  })));
  process.exit(codes.some((c) => c !== 0) ? 1 : 0);
}
const SRC = new URL('../src/', import.meta.url), use = (p) => import(new URL(p, SRC).href), later = globalThis.setTimeout, sleep = (ms) => new Promise((r) => later(r, ms));
const done = (what) => { console.log(`PASS ${part}: ${what}`); process.exit(0); };
/** A page with canvases that keep what was written on them (`said`: { s, x, y }), 1200 × 700. */
const said = [];
function page(opt) {
  setupPage(opt); const P = SmallNode.prototype;
  const canvas = () => { const o = {}, F = { measureText: (s) => ({ width: String(s).length * 7 }), fillText: (s, x, y) => said.push({ s: String(s), x, y }), createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) };
    return new Proxy(o, { get: (_, k) => (k in o ? o[k] : k in F ? F[k] : /^create.*Gradient$/.test(String(k)) ? () => ({ addColorStop() {} }) : () => {}), set: (_, k, v) => (o[k] = v, true) }); };
  P.getContext = function () { return (this.g ??= canvas()); };
  P.toggleAttribute = function (k, on) { if (on) this.setAttribute(k, ''); else this.removeAttribute(k); };
  P.replaceChildren = function (...a) { this.textContent = ''; this.append(...a); };
  P.replaceWith = function (n) { this.parentNode.insertBefore(n, this); this.remove(); };
  P.scrollTo = () => {};
  for (const [k, v] of [['clientWidth', 1200], ['clientHeight', 700]]) Object.defineProperty(P, k, { get: () => v, configurable: true });
  Object.defineProperty(P, 'content', { get() { return this; }, configurable: true });
  globalThis.fetch = async () => new Response('', { status: 404 });
}
const sea = { getGroundHeight: () => 0, isWater: () => true, runways: { airports: [] } };
const airliner = (over = {}) => ({ position: { x: 0, y: 1500, z: 0 }, velocity: { x: 0, y: 0, z: -120 }, altitude: 1500, agl: 1500, ias: 120, heading: 0, onGround: false, crashed: false, autopilot: { on: false }, warnings: {}, spec: { id: 'a320neo', category: 'airliner' }, on() {}, ...over });
async function bigMap(f) {
  const { createNavMap } = await use('ui/map.js'), { createRoute } = await use('nav/route.js');
  const route = createRoute(), nav = createNavMap({ hud: null, route });
  nav.setFlight(f, { id: 'a320neo' }); return { route, nav };
}

if (part === 'picture' || part === 'none') {   // ---- the ready picture is there before the sampling starts: the ground is not sampled for nothing; without one it is
  page(); globalThis.setTimeout = (f, ms = 0, ...a) => later(f, ms / 10, ...a);
  globalThis.fetch = async (u) => { const p = decodeURIComponent(new URL(String(u)).pathname); return p.endsWith('bay-map.json') ? new Response(fs.readFileSync(p)) : new Response('', { status: 404 }); };
  const comes = part === 'picture'; let asked = 0;
  globalThis.Image = class { set src(v) { later(() => (comes ? this.onload : this.onerror)?.(), 20); } };
  const { createMinimap } = await use('ui/minimap.js'), m = createMinimap(), g = document.createElement('canvas').getContext('2d'), f = airliner();
  const world = { getGroundHeight: () => { asked++; return 5; }, isWater: () => { asked++; return false; } };
  for (let k = 0; k < 80 && (comes || asked <= 1000); k++) { m.draw(g, 200, f, world, 0, 0); await sleep(15); }
  assert.ok(comes ? asked < 5000 : asked > 1000, `${asked} questions to the ground`);
  done(`${asked} questions to the ground`);
}
if (part === 'jump') {
  globalThis.irtifaStageGame = true;
  page({ store: { 'gokyuzu-sf.hudMode': 'compact' } });
  let now = 1000, maps = 0, reads = 0;
  performance.now = () => now;
  const { useMap } = await use('maps/index.js'), { createHUD } = await use('ui/hud.js');
  const hud = createHUD(document.body), f = airliner();
  const field = (icao, name, x, z) => ({ icao, name, center: { x, z }, runways: [] });
  const stats = { region: null }, world = {
    ...sea, runways: { airports: [field('A001', 'West', 0, 0), field('A002', 'East', 12000, 0)] },
    terrain: {
      stats,
      chartAt() { maps++; return null; },
      surveyAt(p) {
        reads++;
        return stats.region && p.z < 20000 ? { ...p, airportNames: { A002: { name: 'East bay', code: 'EAS' } } } : null;
      }
    }
  };
  const draw = (x, z) => {
    now += 8; said.length = 0;
    Object.assign(f.position, { x, z });
    hud.update(f, { world, view: 'exterior' });
    return hud.element.querySelector('.gkh-i-loc').textContent;
  };
  assert.equal(useMap('sf').id, 'sf');
  assert.equal(draw(0, 0), 'West');
  assert.equal(draw(12000, 0), 'East');
  assert.ok(said.some(w => w.s === 'A002'), 'the new airport appears in the moving map on the first frame');
  assert.deepEqual([maps, reads], [2, 2]);
  for (let i = 1; i <= 4; i++) draw(12000, 150 * i);
  assert.deepEqual([maps, reads], [2, 2], 'ordinary motion holds the same refresh budget');
  assert.equal(useMap('world').id, 'world');
  hud.setPaused(true);
  assert.equal(draw(0, 0), 'West');
  assert.equal(draw(12000, 0), 'East');
  stats.region = 'sf';
  assert.equal(draw(12000, 0), 'East bay', 'the local chart arrived while paused');
  assert.ok(hud.element.querySelector('.gkh-i-apt').textContent.includes('EAS'));
  assert.deepEqual([maps, reads], [5, 5]);
  draw(12000, 0);
  assert.deepEqual([maps, reads], [5, 5], 'stationary survey is not redrawn');
  hud.setPaused(false);
  assert.equal(draw(12000, 2500000), 'Dünya', 'no stale airport name after a long jump north or south');
  done('local and world jumps update the info panel, airport and moving map without a normal-flight redraw');
}
if (part === 'hold') {   // ---- a helicopter holds its height above the ground: the tape's target stands in the tape's own measure
  page({ store: { 'gokyuzu-sf.hudMode': 'compact' } });
  const { createHUD } = await use('ui/hud.js'), { createHelicopterModel } = await use('flight/helicopter.js'), spec = (await use('aircraft/uh60/spec.js')).default, FT = 3.28084;
  for (const G of [4, 99, 1757]) {
    const world = { getGroundHeight: () => G, isWater: () => false, isOnRunway: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null }, f = createHelicopterModel(spec, {}), hands = { pitch: 0, roll: 0, yaw: 0, throttle: 0.6, brake: 0 };
    f.reset({ x: 0, z: 0, heading: 0, altitude: G + 40, speed: 0 }, world); f.step(1 / 60, hands, world); f.command('autopilot');
    for (let i = 0; i < 600; i++) f.step(1 / 60, hands, world);
    assert.ok(f.autopilot.on && f.autopilot.radar, 'the hold is one above the ground');
    const hud = createHUD(document.body); hud.setAircraft({ id: 'uh60', name: 'UH-60', spec }); hud.update(f, { world, view: 'exterior' }); await sleep(120);
    said.length = 0; f.step(1 / 60, hands, world); hud.update(f, { world, view: 'exterior' });
    const target = said.filter((e) => e.y < -100 && /^\d+0$/.test(e.s)).map((e) => +e.s), at = f.altitude * FT;
    assert.ok(target.some((v) => Math.abs(v - at) < 25), `ground at ${G} m: aircraft at ${at.toFixed(0)} ft, on top of the tape ${target.join(', ')}`);
    document.body.textContent = '';
  }
  done('the target of the hold stands beside the aircraft at 4, 99 and 1757 m');
}
if (part === 'glide') {   // ---- down the glide slope: the selected altitude stays on the tape, the mode line names no height it is not flying to
  page({ store: { 'gokyuzu-sf.hudMode': 'compact' } }); let now = 1000; performance.now = () => now;
  const { createHUD } = await use('ui/hud.js'), { createFixedWingModel } = await use('flight/fixedwing.js'), { runwayEnds } = await use('flight/fixedwing-autopilot.js'), { makeWorld } = await import('./sim-worker-world.mjs');
  const spec = (await use('aircraft/a320neo/spec.js')).default, world = makeWorld('sf', 4), rw = runwayEnds(world.runways).find((e) => e.name === 'KSFO 28R'), f = createFixedWingModel(spec, {}), hands = { pitch: 0, roll: 0, yaw: 0, throttle: 0.5, brake: 0 };
  const fly = (s) => { for (let i = 0; i < s * 60; i++) f.step(1 / 60, hands, world); };
  f.reset({ x: rw.x - 14000 * rw.dx, z: rw.z - 14000 * rw.dz, altitude: 762, speed: 85, heading: rw.course }, world);
  fly(1); f.command('autopilot'); f.command('flapsDown'); f.command('flapsDown'); fly(4); if (!f.gearHandleDown) f.command('gear');
  const hud = createHUD(document.body); hud.setAircraft({ id: 'a320neo', name: 'A320', spec });
  const row = () => { said.length = 0; now += 1000; f.step(1 / 60, hands, world); hud.update(f, { world, view: 'exterior' }); return hud.element.querySelector('.gkh-fma').childNodes.map((n) => n.textContent); }, seen = {};
  for (let t = 0; t < 420 && !(f.onGround && f.groundSpeed < 5) && !f.crashed; t++) {
    fly(1); const mode = f.autopilot.mode, said_ = row(), top = said.filter((e) => e.y < -100 && /^\d+0?$/.test(e.s)).map((e) => +e.s);
    if (t % 5 === 0 && /G\/S/.test(mode)) { if (f.flapIndexTarget < 4) f.command('flapsDown'); assert.ok(top.some((v) => Math.abs(v - 2500) < 60), `${mode}: on top of the tape ${top.join(', ')}`); }
    if (/G\/S|LAND|FLARE|ROLLOUT/.test(mode)) { seen[mode] = said_.join(' | '); assert.ok(!said_.some((s) => /^(ALT|G\/S|LAND|FLARE) ?-?\d/.test(s)), seen[mode]); } else if (/ALT/.test(mode)) assert.ok(said_.some((s) => /^ALT 2[45]\d0$/.test(s)), said_.join(' | '));
  }
  assert.ok(Object.keys(seen).length >= 3, JSON.stringify(seen));
  done(Object.values(seen).join('  →  '));
}
if (part === 'panel') {   // ---- the big map open in flight: distance and time to go in its side panel move on, the panel is not rebuilt
  page(); let now = 1000; performance.now = () => now;
  const f = airliner({ autopilot: { on: true, lnav: true, athr: true, mode: 'NAV ALT', altitude: 1500, speed: 120 } }), { route, nav } = await bigMap(f);
  route.px = route.pz = 0; route.add(0, -45000); route.add(4000, -60000); nav.update(1 / 60, f, sea); nav.open('key'); nav.update(1 / 60, f, sea);
  const head = nav.element.querySelector('.gkn-sh'), text = () => nav.element.querySelector('.gkn-sh h3 span').textContent, before = text();
  for (let k = 0; k < 180 * 60; k++) { now += 1000 / 60; f.position.z -= 2; route.px = f.position.x; route.pz = f.position.z; nav.update(1 / 60, f, sea); }
  const nm = route.remaining() / 1852, shown = parseFloat(text().split('·')[1].replace(',', '.'));
  assert.notEqual(text(), before); assert.ok(Math.abs(shown - nm) < 0.6, `${text()}, really ${nm.toFixed(1)} NM`);
  assert.ok(nav.element.querySelector('.gkn-sh') === head, 'the panel is the same one');
  route.clear(); for (let k = 0; k < 120; k++) { now += 1000 / 60; nav.update(1 / 60, f, sea); } assert.ok(!nav.element.querySelector('.gkn-sh h3 span'), 'no route: no distance');
  done(`"${before}" became "${shown} NM" after three minutes`);
}
if (part === 'tile') {   // ---- a tile of the big map that failed comes without a movement of the map; one that is not there is asked for once
  const { seconds, noMemory } = await import('./small-world.mjs'); page();   // (with a clock of its own)
  let answer = null;
  globalThis.fetch = async (u) => { const a = answer(String(u).split('?')[0]); if (a instanceof Error) throw a; return a; };
  const { createDetailTiles } = await use('ui/map-tiles.js'), { terrainKey: KEY } = await use('world-sf/terrain-address.js'), R = 131072, nodes = new Map(), s = 0.12, W = 1200, H = 700;
  for (let L = 0; L <= 7; L++) for (let i = 0; i < 1 << L; i++) for (let j = 0; j < 1 << L; j++) nodes.set(KEY(L, i, j), { L, i, j, x0: -R / 2 + i * R / (1 << L), z0: -R / 2 + j * R / (1 << L), size: R / (1 << L), img: true });
  const run = async (first, secs) => {
    let dirty = true, drawn = 0; const seen = new Map(), t = createDetailTiles({ changed: () => { dirty = true; } });
    answer = (u) => { const n = (seen.get(u) || 0) + 1; seen.set(u, n); return first(n) || new Response(new Blob(['x'])); };
    t.setWorld({ terrain: { nodes } });
    for (let k = 0; k < secs * 2; k++) {   // (as the big map does: drawn only when something changed)
      if (dirty) { dirty = false; drawn = 0; t.draw({ drawImage() { drawn++; } }, -W / 2 / s, -H / 2 / s, W / 2 / s, H / 2 / s, (x) => W / 2 + x * s, (z) => H / 2 + z * s, s, 1 / s); }
      await seconds(0.5);
    }
    return { drawn, most: Math.max(...seen.values()) };
  };
  const good = await run(() => null, 20), once = await run((n) => n < 2 && noMemory(), 60), gone = await run(() => new Response('', { status: 404 }), 120), never = await run(() => noMemory(), 120);
  assert.ok(good.drawn >= 8 && good.most === 1, JSON.stringify(good));
  assert.deepEqual(once, { drawn: good.drawn, most: 2 }, 'without memory once');
  assert.deepEqual(gone, { drawn: 0, most: 1 }, 'not there'); assert.deepEqual(never, { drawn: 0, most: 3 }, 'never works');
  done(`${good.drawn} tiles, all there again after one failure each`);
}
if (part === 'menu') {   // ---- a map chosen in the menu: marked at once, "Uç" waits for it, one can change one's mind, a failure is said
  page({ store: { 'gokyuzu.onboarded': '1' } });
  globalThis.IntersectionObserver = globalThis.ResizeObserver = class { observe() {} disconnect() {} unobserve() {} };
  Object.defineProperty(document, 'fonts', { value: { ready: Promise.resolve() } });
  globalThis.Image = class { set src(v) {} decode() { return Promise.reject(new Error('none')); } addEventListener() {} };
  console.warn = () => {};
  const { createMenu } = await use('ui/menu.js'), { AIRCRAFT } = await use('aircraft/registry.js'), { MAPS } = await use('maps/index.js'), { buildSpawns } = await use('app/spawns.js');
  const rw = JSON.parse(fs.readFileSync(new URL('../data/sf/runways.json', SRC))), data = () => ({ spawns: buildSpawns(rw), runways: rw });
  const run = async (load, ...steps) => {
    document.body.textContent = ''; const box = document.createElement('div'); document.body.appendChild(box); let choice = null;
    createMenu(box, { aircraft: AIRCRAFT, spawns: buildSpawns(rw), maps: { id: 'sf', list: Object.values(MAPS), load: (id) => (id === 'sf' ? Promise.resolve(data()) : load()) } }).then((r) => { choice = r; });
    await sleep(100);
    const seg = box.querySelector('.gkm-maps'), out = [];
    for (const a of steps) {
      if (typeof a === 'number') await sleep(a);
      else if (a === 'Uç') box.querySelector('.gkm-fly').click();
      else seg.children.find((b) => b.textContent === a).onclick();
      await sleep(5);
      out.push(choice ? `flies ${choice.map}` : seg.children.filter((b) => b.getAttribute('aria-checked') === 'true').map((b) => b.textContent).join());
    }
    return { out, sub: box.querySelector('.gkm-sub').textContent, fly: box.querySelector('.gkm-fly-t').textContent };
  };
  const slow = () => new Promise((r) => later(r, 250, data())), lost = () => new Promise((_, r) => later(r, 250, new TypeError('Failed to fetch dynamically imported module')));
  assert.deepEqual((await run(slow, 'İstanbul', 400, 'Uç')).out, ['İstanbul', 'İstanbul', 'flies ist'], 'marked at once');
  assert.deepEqual((await run(slow, 'İstanbul', 'Uç', 400)).out, ['İstanbul', 'İstanbul', 'flies ist'], '"Uç" waits for the map');
  assert.deepEqual((await run(slow, 'İstanbul', 'San Francisco', 400, 'Uç')).out, ['İstanbul', 'San Francisco', 'San Francisco', 'flies sf'], 'back to the first map while the other is on its way');
  assert.deepEqual((await run(slow, 'İstanbul', 'Uç', 'San Francisco', 400)).out, ['İstanbul', 'İstanbul', 'San Francisco', 'San Francisco'], 'and "Uç" is off again');
  assert.equal((await run(slow, 'İstanbul', 'Uç')).fly, 'Harita geliyor', 'the button says what it waits for'); assert.equal((await run(slow, 'İstanbul', 'Uç', 'San Francisco')).fly, 'Uç');
  const f = await run(lost, 'İstanbul', 'Uç', 400); assert.equal(f.fly, 'Harita gelmedi', 'said on a narrow phone too, where the line under the name is not there');
  assert.deepEqual(f.out, ['İstanbul', 'İstanbul', 'San Francisco'], 'a map that cannot be had'); assert.match(f.sub, /yüklenemedi/);
  assert.deepEqual((await run(lost, 'İstanbul', 400, 'Uç')).out.at(-1), 'flies sf');
  done('chosen, waited for, taken back, not to be had');
}
if (part === 'finger') {   // ---- a third finger or the palm while two of them zoom: no waypoint, no jump
  page({ coarse: true });
  const f = airliner(), make = async () => {
    const { route, nav } = await bigMap(f); nav.update(1 / 60, f, sea); nav.open('key');
    const cv = nav.element.querySelector('.gkn-map canvas'), p = (type, id, x, y, isPrimary = false) => cv.dispatchEvent(new Ev(`pointer${type}`, { pointerId: id, pointerType: 'touch', button: 0, clientX: x, clientY: y, isPrimary }));
    return { p, n: () => route.waypoints.length, scale: () => (nav.project(1000, 0).x - nav.project(0, 0).x) / 1000 };
  };
  { const { p, n, scale } = await make();
    p('down', 1, 400, 300); p('down', 2, 600, 300); p('move', 2, 640, 300); p('down', 3, 900, 600); p('up', 3, 900, 600); assert.equal(n(), 0, 'no waypoint');
    const a = scale(); p('move', 2, 720, 300); assert.ok(scale() > a * 1.1, 'the zoom goes on'); }
  { const { p, n, scale } = await make();
    p('down', 1, 400, 300); p('down', 2, 600, 300); p('move', 2, 604, 300); const a = scale();
    p('down', 3, 1100, 650); p('up', 1, 400, 300); p('move', 2, 604, 301); assert.ok(Math.abs(scale() / a - 1) < 0.05, `the scale jumped ${(scale() / a).toFixed(2)} times`);
    p('up', 2, 604, 301); p('up', 3, 1100, 650); p('down', 4, 500, 400); p('up', 4, 500, 400); assert.equal(n(), 1, 'the next tap is one again'); }
  { const { p, n } = await make(); p('down', 1, 400, 300); p('down', 2, 600, 300);   // (neither said that it was gone)
    p('down', 5, 500, 400, true); p('up', 5, 500, 400, true); assert.equal(n(), 1, 'after two touches whose end was never told a tap is a tap again'); }
  done('no waypoint and no jump from a third finger');
}
