// The displays over the picture in flight (src/ui/hud.js, minimap.js): speed, height, heading, systems, map, warnings, messages, help and the crash
// card, from random flights in all nine aircraft, in every mode (full, compact, off), camera and window, on desktops and between the controls of a
// phone. What stands there is what the aircraft does, and nothing is drawn that a browser would refuse. The displays, the flight models and the key
// lists are the shipped code; page and canvas are stand-ins. Run: node tests/flight-display.test.mjs [aircraft]
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { setupPage, SmallNode, Ev } from './small-dom.mjs';
import { seen, Canvas } from './strict-canvas.mjs';

let clock = 1e6; performance.now = () => clock;
const page = setupPage();
globalThis.Image = class { set src(v) {} };   // (the map's picture stays on its way: the ground is asked instead)
globalThis.fetch = async () => new Response('', { status: 404 });
let timers = [], order = 0;
globalThis.setTimeout = (f, ms = 0, ...a) => { timers.push({ id: ++order, at: clock + (+ms || 0), run: () => f(...a) }); return order; }; globalThis.clearTimeout = (id) => { timers = timers.filter((t) => t.id !== id); };
const tick = (ms) => { clock += ms; for (const t of timers.filter((x) => x.at <= clock)) { timers = timers.filter((x) => x !== t); t.run(); } };
// a node's canvas: the strict one, which also keeps the words that stand on it (written since it was last cleared)
const drawn = new Map();
SmallNode.prototype.getContext = function (k) {
  if (this.tagName !== 'CANVAS' || k !== '2d') return null;
  if (!this._cv) { const self = this, c = new Canvas(); Object.defineProperties(c, { width: { get: () => self.width || 300 }, height: { get: () => self.height || 150 } }); this._cv = c.getContext('2d'); const { fillText, clearRect } = this._cv, words = []; drawn.set(this, words); Object.assign(this._cv, { fillText(t, ...a) { words.push(String(t)); return fillText.call(this, t, ...a); }, clearRect(...a) { words.length = 0; return clearRect.apply(this, a); } }); }
  return this._cv;
};
globalThis.OffscreenCanvas = Canvas;
Object.defineProperty(SmallNode.prototype, 'content', { get() { return this; } });   // (a <template>)
document.createDocumentFragment = () => document.createElement('fragment');

const { createHUD } = await import('../src/ui/hud.js');
const { shared } = await import('../src/ui/shared.js');
const { createInput } = await import('../src/flight/input.js');
const { createFixedWingModel } = await import('../src/flight/fixedwing.js');
const { createHelicopterModel } = await import('../src/flight/helicopter.js');
const { runwayEnds } = await import('../src/flight/fixedwing-autopilot.js');
const { FAILURE_KINDS } = await import('../src/flight/failures.js');
const { createRoute } = await import('../src/nav/route.js');
const { FW_ACTIONS, HE_ACTIONS } = await import('../rust/gokyuzu-wasm/js/fdm-wasm.mjs');
const { AIRCRAFT } = await import('../src/aircraft/registry.js');
const { CAMERA_NAMES } = await import('../src/ui/camera-modes.js');
const { rng, KT, FT } = await import('../src/missions/util.js');

const json = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const MAPS = ['sf', 'ist'].map((m) => { const runways = json(`../data/${m}/runways.json`); return { runways, ends: runwayEnds(runways), region: json(`../data/${m}/region.json`) }; });
const hills = (x, z) => Math.max(0, 40 * Math.sin(x / 700) + 60 * Math.cos(z / 900) + 30);
const NONSENSE = /undefined|NaN|\bnull\b|Infinity|\[object|\bfunction\b/;
let failed = 0, count = 0;
const check = (name, ok, detail = '') => { count++; if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && (!ok || detail.length < 80) ? `  ${detail}` : ''}`); };
const only = process.argv[2];

// Services publish at simulation time. Check the text actually left on both
// instruments between draws, including the last sample after motion stops.
if (!only || only === 'a350' || only === 'ground') {
  const { createGroundPanel } = await import('../src/ground/panel.js');
  const { KT: knots } = await import('../src/ui/util.js');
  const { straightTow } = await import('../src/ground/tow-path.js');
  const { createFlightState, readFlight } = await import('../src/avionics/core.js');
  const { default: spec } = await import('../src/aircraft/a350/spec.js');
  const world = { ...MAPS[0], getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => false };
  const f = createFixedWingModel(spec), stop = { x: 0, z: 0, h: 0, ref: 'A7' };
  f.reset({ x: 0, z: 0, heading: 0 }, world, { parkingBrake: true });
  const hud = createHUD(document.body);
  hud.setAircraft({ id: spec.id, spec });
  const panel = createGroundPanel(hud, () => {}, world);
  panel.begin({ meta: { icao: 'KSFO', origin: [0, 0], stands: [] }, ground: { children: [] } }, stop);
  const data = document.querySelector('.gk-ground-data');
  const info = () => document.querySelector('.gkh-info').textContent;
  const t = { phase: 'refuel', guide: { p: stop }, stop, progress: .4, fuelTarget: 35000, tanker: 1 };
  const paint = (view = 'exterior', ms = 17) => { tick(ms); hud.update(f, { world, view, ground: true }); };
  const systems = () => drawn.get(document.querySelector('.gkh-sys').querySelector('canvas'));
  const fuel = () => systems()[systems().indexOf('YAKIT') + 1];
  f.fuel = 24362;
  let matched = true;
  for (let i = 0; i < 50; i++) {
    if (i % 6 === 0) panel.update(t, f);
    f.fuel += 13; f.mass += 13;
    paint();
    matched &&= data.textContent.includes(fuel());
  }
  paint('exterior', 150);
  check('service and HUD show the same fuel throughout refuelling', matched && data.textContent.includes(fuel()) && fuel() === '25.012 kg', data.textContent + ' / ' + fuel());
  check('the stand replaces the city during service', /KSFO.*A7/.test(info()) && !/üzeri|yakını/.test(info()), info());
  const tipKey = 'gokyuzu.qualityHintSeen', toast = document.querySelector('.gkh-toast');
  tick(7100);
  check('a delayed graphics tip waits through ground service', !page.store.has(tipKey) && !toast.classList.contains('show'));
  t.phase = 'starting'; panel.update(t, f);
  f.engines[0].n1 = .137; f.engines[1].n1 = .151; paint('exterior', 120);
  f.engines[1].n1 = .187; paint('exterior', 120);
  check('both N1 values advance independently', /13,7.*18,7/.test(data.textContent) && systems().includes('18.7'), data.textContent);
  t.phase = 'towing'; t.path = straightTow(stop, 28, 52); t.moved = 12; t.towSpeed = 1.5;
  f.parkingBrake = false; f.velocity.set(0, 0, 0); f.groundSpeed = f.ias = 0;
  // Inspect the moving scale and the value INSIDE the speed box. A correct
  // GS footer alone used to pass even when the large figure said zero.
  const tape = new Map();
  for (const [canvas] of drawn) if (canvas.classList.contains('gkh-cv')) {
    const ctx = canvas.getContext('2d'), { fillText, clearRect } = ctx;
    const values = [];
    tape.set(canvas, values);
    ctx.clearRect = function (...a) { values.length = 0; return clearRect.apply(this, a); };
    ctx.fillText = function (text, x, y, ...a) {
      if (x < -300) values.push({ text, y });
      return fillText.call(this, text, x, y, ...a);
    };
  }
  const speedTape = () => [...tape].find(([c, words]) => c.style.display !== 'none' && words.some(w => w.text === 'KT'))?.[1] || [];
  function checkSpeed(name, label, value, kt, secondary, other) {
    const words = speedTape(), index = words.findIndex(w => w.text === secondary);
    const tick = words.find(w => w.text === '40' && w.y < -19);
    check(name, words.some(w => w.text === label && w.y < -150) && words.some(w => w.text === 'KT' && w.y < -150) &&
      words.some(w => Math.abs(w.y) < 2 && w.text === value) &&
      index >= 0 && words[index + 1]?.text === other && Math.abs(tick?.y + (40 - kt) * 2.6) < .001,
      words.map(w => w.text).join(' '));
  }
  panel.update(t, f);
  for (const mode of ['full', 'compact']) {
    t.towSpeed = 1.5;
    hud.setMode(mode); paint('exterior', 120);
    const speed = [...drawn].find(([c,w]) => c.classList.contains('gkh-cv') && c.style.display !== 'none' && w.includes('GS'))?.[1];
    check(mode + ' GS follows the tow, not the idle engines', speed?.[speed.indexOf('GS')+1] === '2,9' && /2,9 kt/.test(data.textContent));
    checkSpeed(mode + ' LTFJ turn', 'YER HIZI', '2,9', 1.5 * knots, 'IAS', '0');
    t.towSpeed = 2.35; paint('exterior', 120);
    checkSpeed(mode + ' LFPG tow changes without a flight velocity change', 'YER HIZI', '4,6', 2.35 * knots, 'IAS', '0');
    check(mode + ' panel and main tape agree', /4,6 kt/.test(data.textContent));
  }
  t.towSpeed = 1.5;
  check('tow exit direction is the nose direction', info().includes('Çıkış') && info().includes('000°'), info());
  paint('cockpit', 120);
  check('cockpit labels ground speed during towing', /GS KT2,9/.test(document.querySelector('.gkh-strip').textContent));
  t.towSpeed = 0; paint('cockpit', 120);
  check('last tow sample reaches both displays', /GS KT0,0/.test(document.querySelector('.gkh-strip').textContent) && /0,0 kt/.test(data.textContent));
  t.phase = 'taxiOut'; t.driver = {}; t.departure = { ident: '06L' }; t.remaining = 2879;
  f.groundSpeed = 7.5 / knots; f.ias = 13 / knots;
  panel.update(t, f);
  const avionics = createFlightState();
  for (const mode of ['full', 'compact']) {
    hud.setMode(mode); paint('exterior', 120);
    checkSpeed(mode + ' taxi uses actual GS, separate IAS', 'YER HIZI', '7,5', 7.5, 'IAS', '13');
    check(mode + ' no partial zero tick under the taxi value box',
      !speedTape().some(w => w.text === '0' && Math.abs(w.y) < 26));
    readFlight(avionics, f, world, .03);
    check(mode + ' panel GS and unmodified PFD airspeed', /7,5 kt/.test(document.querySelector('article').textContent) && Math.abs(avionics.ias - 13) < .001);
    f.onGround = false; paint('exterior', 1);
    checkSpeed(mode + ' airborne even before service teardown', 'HIZ', '13', 13, 'GS', '0');
    f.onGround = true;
  }
  t.phase = 'load'; t.path = null; f.fuel = 1; panel.update(t, f); paint('exterior', 120);
  check('last kg of fuel and gross weight have distinct labels', fuel() === '1 kg' && /Yakıt 1 kg.*Toplam/.test(data.textContent), data.textContent);
  panel.reset(false);
  tick(120); hud.update(f, { world, view: 'cockpit' });
  check('handover restores the regular airspeed strip', /HIZ KT/.test(document.querySelector('.gkh-strip').textContent));

  // Standalone runway views have no service trip and no assigned departure.
  // LTFJ has two parallel strips. Use the nearby end only as a landmark.
  const field = MAPS[1].runways.airports.find(a => a.icao === 'LTFJ');
  const end = field.runways[1].ends.find(e => e.ident === '24L');
  const local = { ...world, runways: { airports: [field], headingOffset: () => 1.5 } };
  f.position.set(end.x, end.elevation, end.z - 110);
  f.groundSpeed = 0; f.parkingBrake = true;
  f.nav = { valid: true, index: 0, count: 2, dist: 7408, brg: 282 };
  Object.assign(f.autopilot, { on: true, mode: 'LAND', lnav: true });
  const fmaOn = () => document.querySelector('.gkh-fma').classList.contains('on');
  tick(260); hud.update(f, { world: local });
  check('parked off 24L sees its true heading, no city or clearance claim',
    /LTFJ.*24L.*yakını.*244°/.test(info()) && /[İi]zin.*dur/.test(info()) && !/üzeri|06L|iznin var/.test(info()), info());
  check('a waiting aircraft has no approach or route prompt', !fmaOn());

  // A10 and A11 on the original LTFJ grid (© OpenStreetMap contributors,
  // ODbL, as in ground-ltfj-east). Use the game's actual runway rectangles.
  const { composeQueries } = await import('../src/sim/world-query.js');
  const queries = composeQueries({}, [], local.runways);
  local.runwayAt = queries.runwayAt;
  for (const [name, x, z] of [['A10', 30987.39, 13249.02], ['A11', 31074.11, 13204.14]]) {
    f.position.set(x, end.elevation, z);
    tick(260); hud.update(f, { world: local });
    check(name + ' identifies nearby 24L without granting entry',
      !queries.isOnRunway(x, z) && /24L yakını.*İzin yoksa çizgide dur/.test(info()) && !fmaOn(), info());
  }
  f.parkingBrake = false;
  tick(1); hud.update(f, { world: local });
  check('release ends unplanned holding guidance immediately', !hud.groundGuidance && !/çizgide dur/.test(info()) && fmaOn(), info());
  f.parkingBrake = true;
  tick(260); hud.update(f, { world: local });

  // A real assignment overrides the nearest end, including with F8 closed.
  // A crossing can require a different stop before the departure runway.
  const assigned = MAPS[1].ends.find(e => e.airport === 'LTFJ' && e.ident === '06L');
  const limit = MAPS[1].ends.find(e => e.airport === 'LTFJ' && e.ident === '24L');
  const lane = { end: assigned, hold: 950, length: 1000, points: [{ x: 0, z: 0, s: 0 }, { x: 1000, z: 0, s: 1000 }] };
  const run = { ...t, lane, phase: 'taxiOut', departure: assigned, driver: { travelled: 50 },
    leg: { phase: 'route', short: limit, goal: 170 }, remaining: 120 };
  const fieldPanel = createGroundPanel(hud, () => {}, local);
  fieldPanel.begin({ meta: { icao: 'LTFJ', origin: [0, 0], stands: [] }, ground: { children: [] } }, stop);
  const fieldData = [...document.querySelectorAll('.gk-ground-data')].at(-1);
  const refresh = () => { fieldPanel.update(run, f); tick(1); hud.update(f, { world: local, ground: true }); };
  refresh();
  check('taxi distance refers to the next stop before the assigned runway',
    /06L.*064°.*24L.*120 m/.test(info()) && /24L.*120 m/.test(fieldData.textContent), info());
  run.leg = null; run.phase = 'holdShort';
  run.atc = { stage: 'idle', action: 'Piste giriş izni iste', role: 'Tower', request: 'Request entry' };
  refresh();
  check('a pending call asks for the request before telling the player to wait',
    /DUR.*Piste giriş izni iste/.test(info()) && !/bekle/.test(info()), info());
  run.atc.stage = 'calling'; refresh();
  check('wait only after transmitting', /DUR.*giriş iznini bekle/.test(info()), info());
  run.atc.stage = 'reply'; run.atc.instruction = 'Line up and wait'; refresh();
  check('repeat the instruction before moving', /DUR.*İzni tekrar et/.test(info()), info());
  run.atc.stage = 'idle';
  fieldPanel.toggle(); refresh();
  check('hidden panel still names the assigned hold and entry restriction',
    /06L.*064°.*DUR.*giriş/i.test(info()) && !/24L|yakını|hizalanır/.test(info()) && !fmaOn(), info());
  check('a folded panel points to the panel key, never a hidden transmission', /Panel F8/.test(info()) && !/F9/.test(info()), info());
  run.atc.cleared = true; run.atc.stage = 'clear'; run.atc.readback = 'Line up and wait'; refresh();
  check('line-up permission does not imply takeoff',
    /Hizalan.*[Kk]alkış izni iste/.test(info()) && !/Kalkış iznin var|Kontrolü al/.test(info()) && !fmaOn(), info());
  run.phase = 'ready'; run.atc.cleared = false; run.atc.stage = 'idle'; run.atc.action = 'Kalkış izni iste'; refresh();
  check('an aligned aircraft waits for separate clearance', /DUR.*Kalkış izni/.test(info()), info());
  fieldPanel.toggle(); refresh();
  check('request takeoff before waiting for an answer', /DUR.*Kalkış izni iste/.test(info()), info());
  run.atc.cleared = true; run.atc.stage = 'clear'; refresh();
  check('clearance changes are visible while stationary', /Kalkış iznin var/.test(info()), info());
  fieldPanel.reset(false);
  hud.showMessage('Park frenini çek.', 2500);
  tick(20); hud.update(f, { world: local });
  check('requested messages remain visible during a hold', toast.classList.contains('show') && toast.textContent === 'Park frenini çek.');
  local.isOnRunway = () => true;
  local.runwayAt = () => ({ id: '06R/24L', airport: 'LTFJ' });
  f.position.set(end.x, end.elevation, end.z);
  f.autopilot.mode = 'HDG ALT';
  tick(260); hud.update(f, { world: local });
  check('normal runway start keeps flight cues and no guessed hold', /Pist 06R\/24L/.test(info()) && !/çizgide dur/.test(info()) && fmaOn(), info());
  f.parkingBrake = false;

  // The approach can arm, capture and disengage between two otherwise
  // identical samples. Neither a route nor APP alone means autoland.
  f.onGround = false;
  f.nav = { valid: true, index: 0, count: 2, dist: 7408, brg: 282, rw: { ident: '28R' } };
  const readMode = (mode, view = 'exterior', lnav = true) => {
    Object.assign(f.autopilot, { on: !!mode, mode, lnav, athr: !!mode, speed: 70, altitude: 762 });
    tick(120); hud.update(f, { world, view });
    const line = document.querySelector(view === 'cockpit' ? '.gkh-strip' : '.gkh-fma');
    return line.classList.contains('on') || view === 'cockpit' ? line.textContent : '';
  };
  for (const view of ['exterior', 'cockpit']) {
    const route = readMode('NAV CLB', view);
    const armed = readMode('LOC ALT APP', view);
    const land = ['LOC G/S', 'LAND', 'FLARE'].map(m => readMode(m, view));
    const rollout = readMode('ROLLOUT', view);
    const hdg = readMode('HDG ALT', view, false);
    const manual = readMode('', view, false);
    check(view + ' names the pilot responsible for the route', /Otopilot rotayı izliyor/.test(route) &&
      /Otopilot yönü tutuyor/.test(hdg) && !/Otopilot|Otomatik iniş/.test(manual), route + ' / ' + hdg + ' / ' + manual);
    check(view + ' separates armed approach from captured autoland', /süzülüşü bekliyor/.test(armed) &&
      !/Otomatik iniş/.test(armed) && land.every(s => s.includes('Otomatik iniş etkin')), armed + ' / ' + land.join(' / '));
    check(view + ' ends the approach target on the runway', /Otopilot yönü tutuyor/.test(rollout) &&
      !/SPD|NM|Otomatik iniş/.test(rollout), rollout);
  }
  f.nav = null;
  check('cockpit also names autoland without a route', /Otomatik iniş etkin/.test(readMode('LOC G/S', 'cockpit', false)));

  const holder = document.createElement('div'), next = createHUD(holder);
  next.setAircraft({ id: spec.id, spec });
  next.update(f, { world, view: 'cockpit' });
  tick(7100);
  const tip = holder.querySelector('.gkh-toast');
  check('first-flight tip names the shortcut without implying low FPS', /Grafik kalitesi · .+.*P → Ayarlar/.test(tip.textContent) && !/yavaş|düşür/i.test(tip.textContent), tip.textContent);
  check('the deferred graphics tip can still appear in flight', tip.classList.contains('show') && tip.classList.contains('gkh-quality-tip'));
  f.onGround = true;
  next.update(f, { world, view: 'cockpit', ground: true });
  check('service removes even an already visible graphics suggestion', !tip.classList.contains('show'));
}

for (const A of AIRCRAFT.filter((a) => !only || a.id === only)) {
  const spec = (await import(`../src/aircraft/${A.id}/spec.js`)).default, heli = spec.category === 'helicopter', keys = heli ? HE_ACTIONS : FW_ACTIONS, wrong = new Map(), did = {};
  const note = (k, where) => { if (!wrong.has(k)) wrong.set(k, where); };
  for (let seed = 1; seed <= 8; seed++) {
    const r = rng(seed * 773 + A.id.length * 5), pick = (a) => a[Math.floor(r() * a.length)], M = pick(MAPS), touch = seed % 4 === 0, log = [];
    for (const n of [...document.body.children]) n.remove(); page.window._l = []; document._l = []; timers = []; drawn.clear(); document.documentElement.className = '';
    localStorage.setItem('gokyuzu-sf.hudMode', pick(['full', 'compact'])); localStorage.removeItem('gokyuzu.settings');
    Object.assign(shared, { mapOpen: false, cameraMode: 'chase', lookingBack: false, camera: new THREE.PerspectiveCamera(60, 16 / 9, 1, 6e4) });
    const size = (W, H) => { Object.assign(page.window, { innerWidth: W, innerHeight: H, devicePixelRatio: pick([1, 1.5, 2]) }); Object.assign(globalThis, { innerWidth: W, innerHeight: H }); };
    size(...(touch ? pick([[844, 390], [667, 375], [1180, 820]]) : pick([[1280, 720], [2560, 1440], [1024, 600]])));
    const world = { runways: M.runways, region: M.region, getGroundHeight: hills, isWater: (x, z) => hills(x, z) <= 0, isOnRunway: () => true, getObstacleHeight: () => -Infinity, hitTest: () => null };
    const f = (heli ? createHelicopterModel : createFixedWingModel)(spec, { failureSeed: seed }), root = document.createElement('div'); document.body.append(root);
    const hud = createHUD(root), input = createInput({ addEventListener() {} }); if (input.setAircraft) input.setAircraft(f); if (touch) { input.setTouchMode(true); document.documentElement.classList.add('gk-touch'); hud.setTouchLayout({ left: 20, right: 90, top: 60, bottom: 120, tape: 120 }); }
    hud.setAircraft({ id: A.id, name: A.name, spec });
    const place = () => { const e = pick(M.ends), far = r() < 0.4 ? 0 : 3000 + r() * 30000, s = { x: e.x - e.dx * far + (far ? (r() - 0.5) * 9000 : 0), z: e.z - e.dz * far, heading: Math.atan2(e.dx, -e.dz) }; if (far) { s.altitude = 200 + r() * (heli ? 2000 : 9000); s.speed = (heli ? 60 : spec.spawnSpeed) * (0.5 + r()); } return s; };
    f.reset(place(), world);
    const hands = { pitch: 0, roll: 0, yaw: 0, throttle: f.pendingThrottle ?? 0.6, brake: 0 }; f.pendingThrottle = null;
    let view = 'exterior';
    for (let i = 0; i < 900; i++) {
      if (r() < 0.02) { hands.pitch = r() < 0.5 ? 0 : r() * 2 - 1; hands.roll = r() < 0.5 ? 0 : r() * 2 - 1; hands.brake = r() < 0.7 ? 0 : r(); }
      if (r() < 0.01) hands.throttle = pick([0, 1, r(), 0.9]);
      const e = r(), act = e < 0.03 ? 'key' : e < 0.034 ? 'failure' : e < 0.036 ? 'reset' : e < 0.042 ? 'route' : e < 0.052 ? 'mode' : e < 0.065 ? 'camera' : e < 0.07 ? 'cockpit' : e < 0.076 ? 'size' : e < 0.08 ? 'help' : e < 0.083 ? 'pause' : e < 0.087 ? 'chart' : e < 0.092 ? 'message' : e < 0.095 ? 'flares' : null;
      if (act) { did[act] = (did[act] || 0) + 1; log.push(act); }
      try {
        if (act === 'key') { const k = pick(keys); if (k !== 'unlimitedFuel') { f.command(k, pick([1, 0.5])); log.push(k); } } else if (act === 'failure') f.failures.inject(pick(FAILURE_KINDS), pick([{}, { index: 1 }]));
        else if (act === 'reset') f.reset(place(), world);
        else if (act === 'route') { const q = createRoute(); q.add(f.position.x + (r() - 0.5) * 20000, f.position.z + (r() - 0.5) * 20000); if (r() < 0.5) q.setApproach(pick(M.ends), spec.category, null); f.setRoute(q); f.engageNav(); } else if (act === 'mode') hud.cycleMode();
        else if (act === 'camera') { shared.cameraMode = pick(Object.keys(CAMERA_NAMES)); shared.lookingBack = r() < 0.3; } else if (act === 'cockpit') view = view === 'cockpit' ? 'exterior' : 'cockpit';
        else if (act === 'size') { size(...pick(touch ? [[844, 390], [390, 844], [740, 320]] : [[800, 600], [1920, 1080], [3440, 1440]])); page.window.dispatchEvent(new Ev('resize')); } else if (act === 'help') { hud.showHelp(input.bindings, true); const t = hud.element.textContent; if (NONSENSE.test(t)) note(`help: ${t.match(NONSENSE)}`, ''); hud.showHelp(input.bindings, false); } else if (act === 'pause') { hud.setPaused(true); hud.update(f, { world, view }); hud.setPaused(false); } else if (act === 'chart') shared.mapOpen = !shared.mapOpen;
        else if (act === 'message') { const text = pick(['Otopilot: açık', 'Yeniden başlatıldı', 'Uzun bir ileti: bu satır ekranın üst ortasında durur', null]), ms = pick([900, 1000, 2500]); if (text) hud.showMessage(text, ms); else hud.showCrash('Yere çarptı'); } else if (act === 'flares') hud.setFlares(pick([null, 'FLR 7', 'FLR 0 1:32']), 1);
        f.step(1 / 30, hands, world); f.getVisualState(); tick(1000 / 30);
        if (i % 3) { hud.update(f, { world, view }); continue; }
        shared.camera.position.copy(f.position); shared.camera.quaternion.copy(f.quaternion); shared.camera.fov = 40 + r() * 40;
        tick(1100); hud.update(f, { world, view });   // (every display is due)
        const said = [...drawn].filter(([c]) => c.isConnected).flatMap(([, w]) => w);
        const line = hud.element.textContent; if (NONSENSE.test(line)) note(`the page says ${line.match(new RegExp(`.{0,30}(?:${NONSENSE.source}).{0,20}`))[0]}`, log.slice(-3).join());
        // what stands there is what the aircraft does
        if (hud.mode !== 'off' && view === 'exterior' && !shared.mapOpen && !['flyby', 'tower'].includes(shared.cameraMode)) {
          did.read = (did.read || 0) + 1;
          const kt = Math.max(0, f.ias / KT), ft = f.altitude / FT, words = said.join(' ');
          if (!(heli && kt < 20 && !f.onGround && said.includes('<20')) && !said.some((w) => /^\d+$/.test(w) && Math.abs(+w - kt) <= 1)) note('the speed is not among the numbers', `${kt.toFixed(1)} kt: ${words.slice(0, 160)}; ${log.slice(-3)}`);
          if (!said.some((w) => /^-?[\d.]+$/.test(w) && Math.abs(+w.replace('.', '') - ft) <= 25)) note('the height is not among the numbers', `${ft.toFixed(0)} ft: ${words.slice(0, 300)}; ${log.slice(-3)}`);
          if (!touch && !heli && !said.includes(`${Math.round(f.throttle * 100)}%`)) note('the lever is not on the systems panel', `${(f.throttle * 100).toFixed(1)}: ${words.slice(-200)}`);
        }
      } catch (err) { note(`${err.message} ${(err.stack || '').split('\n').find((l) => /\/src\//.test(l))?.trim().replace(/.*\/src\//, 'src/') ?? ''}`, `${view}, ${hud.mode}, ${shared.cameraMode}, last: ${log.slice(-4)}`); }
    }
  }
  check(`${A.id}: eight flights, ${did.read} readings of speed, height and lever`, !wrong.size && did.read > 200, wrong.size ? [...wrong].slice(0, 6).map(([k, v]) => `\n      ${k}  (${v})`).join('') : '');
}
console.log(`\n${count - failed}/${count} passed`);
process.exit(failed ? 1 : 0);
