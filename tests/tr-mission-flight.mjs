// Flies a mission of the Türkiye map in Node as the game runs it: the real mission runtime (src/missions/runtime.js), the real
// flight models at 60 steps a second, the shipped ground with the airfields', the towns' and the landmarks' obstacles, the
// landing card's rating. Only the screen is replaced (loader hooks). Used by tests/missions-tr-rota.test.mjs.
//
//   const W = trWorld({ fields: ['LTCT'], landmarks: ['canakkale1915'] })
//   const r = await flyMission('tr-agri', { world: W, params, day, pilot: (f, inp, rt, t) => {}, secs })
//     → { result: { ok, stars, score, time, reason }, t, low: { free, x, z, y }, warned, f, rt, card, says }
//   pathPilot(points, opts), landPilot(end, opts), hold(f, inp, pitch, bank), liftOff(f, inp, state, …): a simple pilot's hands
import * as nodeModule from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const at = (p) => new URL('../' + p, import.meta.url), bytes = (p) => readFileSync(at(p)), data = (p) => JSON.parse(bytes(p));
/** Why these flights cannot run here (no assets, an old Node), or ''. */
export const missing = !existsSync(at('assets/tr/terrain/index.bin')) ? 'no terrain' : !nodeModule.registerHooks ? 'module.registerHooks needs Node ≥ 22.15' : '';

// ---- the screen, replaced -------------------------------------------------------------------------------------------
const ANY = 'const any = new Proxy(function () {}, { get: (t, k) => (k === "then" || typeof k === "symbol" ? undefined : any), apply: () => any });';
const STUBS = {
  '/src/ui/missions-hud.js': `${ANY} export function createMissionUI() { return new Proxy({}, { get: (t, k) => (k === 'flash' ? (text) => globalThis.__says?.push(text) : any) }); }`,
  '/src/retention/mission-hooks.js': `${ANY} export function createMissionRetention() { return any; }`,
  '/src/ui/share.js': 'export async function prepareMission() { return null; } export async function prepareLanding() { return null; }',
};
if (!missing) {
  nodeModule.registerHooks({ load(url, context, next) {
    for (const [end, source] of Object.entries(STUBS)) if (url.endsWith(end)) return { format: 'module', source, shortCircuit: true };
    return next(url, context);
  } });
  const mem = { 'gokyuzu.settings': '{"assist":true,"assistChosen":true}' };   // (a player who switched the assisted flight on: the flights below have it unless they say otherwise)
  globalThis.localStorage ||= { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
  globalThis.location ||= { search: '?mbrief=0&telemetry=0', pathname: '/', hostname: 'localhost', origin: 'http://localhost', href: 'http://localhost/' };
  globalThis.addEventListener ||= () => {};
}
const { createFixedWingModel, createHelicopterModel } = await import('./fdm.mjs');
const { runwayEnds } = await import('../src/flight/fixedwing-autopilot.js');
const { createRoute } = await import('../src/nav/route.js');
const { MAP, buildSpawns, startRoute } = await import('../src/maps/tr.js');
const { createObstacleRaster } = await import('../src/world-sf/obstacle-raster.js');
const { Colliders } = await import('../src/world-sf/colliders.js');
const { createCollision } = await import('../src/world-sf/landmark-collision.js');
const { composeQueries } = await import('../src/sim/world-query.js');
const { assistWanted } = await import('../src/flight/assist.js');
const { sampleTouchdown, scoreLanding } = await import('../src/missions/landing-score.js');
const { bearing, clamp, DEG, KT, wrap180 } = await import('../src/missions/util.js');
const { planMission, createMissionRuntime } = missing ? {} : await import('../src/missions/runtime.js');
const { missionById } = await import('../src/missions/tr/catalog.js');
const { loadRegionalTerrain } = await import('./tr-data.mjs');

export const RUNWAYS = data('data/tr/runways.json');
buildSpawns(RUNWAYS);                                    // (closes the runway ends with a hill before them, as the game does)
export const ENDS = runwayEnds(RUNWAYS);
const SPECS = {};

let ground = null;
/** The map around a mission: whole terrain, the airfields and the landmarks named, every town's buildings. */
export function trWorld({ fields = [], landmarks = [] } = {}) {
  ground ||= loadRegionalTerrain();
  const { mirror, fly, tree } = ground;
  const terrain = { tree, getHeight: fly, isWater(x, z) { fly(x, z); return mirror.isWater(x, z); } };
  const airports = new Colliders();
  for (const icao of fields) {
    const file = (MAP.airportBases[icao.toLowerCase()] || 'assets/tr/airports/') + icao.toLowerCase() + '.json';
    if (existsSync(at(file))) airports.addAirport(data(file), { terrain });
  }
  const city = data('assets/tr/city/index.json').obstacles, known = new Set(city.tiles), active = new Map();
  const urban = createObstacleRaster(active, { size: city.size, cell: city.cell, getH: fly, miss(i, j, key) {
    if (!known.has(key)) return;
    const root = MAP.assetsAt(i * city.size, j * city.size) || 'assets/tr/';
    const raw = Uint8Array.from(gunzipSync(bytes(root + 'city/' + city.dir + '/' + key + '.bin.gz'))).buffer;
    const dv = new DataView(raw), n = dv.getUint32(12, true), w = dv.getUint16(20, true);
    active.set(key, { solids: new Float32Array(raw, 24, n * 3), raster: new Uint16Array(raw, 24 + 12 * n), n, w, x0: i * city.size, z0: j * city.size, ground: new Float32Array(n).fill(NaN) });
  } });
  const sights = createCollision(fly);
  for (const id of landmarks) {
    const m = data(`assets/tr/landmarks/${id}.json`), y0 = m.origin.y || 0;
    const yaw = -m.heading, cy = Math.cos(yaw), sy = Math.sin(yaw), put = ([x, y, z]) => [m.origin.x + x * cy + z * sy, y0 + y, m.origin.z - x * sy + z * cy];
    for (const p of m.collision) {
      if (p.t === 'box') { const q = put(p.c); sights.addBox(q[0], q[1], q[2], p.h[0], p.h[1], p.h[2], yaw + (p.yaw || 0), p.n || m.name, p.grade); }
      else { const a = put(p.a), b = put(p.b); sights.addCapsule(...a, ...b, p.r, p.n || m.name, !!p.g); }
    }
  }
  return { region: data('data/tr/region.json'), runways: RUNWAYS, terrain, ...composeQueries(terrain, [airports, urban, sights], RUNWAYS) };
}

/** Height over the ground, a roof or a deck (m); the span below a bridge counts from the water. */
function freeOver(world, p) {
  const s = world.getObstacleSpan(p.x, p.z), g = world.getGroundHeight(p.x, p.z);
  if (Number.isFinite(s.bottom) && p.y < s.bottom) return Math.min(p.y - g, s.bottom - p.y);
  return p.y - Math.max(g, s.top);
}

/** One attempt from "Başla" to the result card. `params`: instead of the definition's own (daily variations by hand).
 *  `assist`: the assisted flight; as in the game it is on unless the mission is `manual` (true / false: by hand). */
export async function flyMission(id, { world, day = null, params = null, pilot, secs = 900, watch = null, assist = null, touch = false } = {}) {
  const def = missionById(id), save = def.params;
  if (params) def.params = { ...save, ...params };
  let plan;
  try { plan = await planMission({ id, daily: day }, RUNWAYS, 'tr'); } finally { def.params = save; }
  const ac = plan.aircraft, spec = SPECS[ac] ||= (await import(`../src/aircraft/${ac}/spec.js`)).default, heli = spec.category === 'helicopter';
  const f = heli ? createHelicopterModel(spec) : createFixedWingModel(spec, {}), route = createRoute();
  f.setRoute(route);
  const says = globalThis.__says = [];
  // the landing card (src/ui/landing.js): bounces are counted for 2.5 s on the ground, then the landing is final
  let done = null, pend = null, last = null, profile = null;
  f.on('touchdown', (i) => {
    if (pend) { const td = sampleTouchdown(f, i); pend.n++; pend.td.vs = Math.min(pend.td.vs, td.vs); pend.t = 0; return; }
    pend = { td: sampleTouchdown(f, i, {}), n: 0, t: 0 };
  });
  const landing = { onResult(cb) { done = cb; }, reset() { pend = null; }, setMissionMode() {}, setProfile(p) { profile = p; } };
  const state = { world, flight: f, def: { spec } };
  const rt = createMissionRuntime(plan, { state, scene: { add() {}, remove() {}, getObjectByName: (n) => world.things?.[n] || null }, camera: { position: f.position }, hud: null, landing, navRoute: route, touch, map: { id: 'tr', module: { startRoute } },
    resetFlight() { rt.resetFlight(); }, goToMenu() {}, leave() {}, snapshot() {} });
  rt.update(0);   // (the game draws frames behind its loading screen before the first reset: no system may need one)
  rt.resetFlight();
  if (f.setAssist && (assist ?? assistWanted({ assist: true }, plan.mission))) f.setAssist(true);
  rt.begin();
  const inp = { pitch: 0, roll: 0, yaw: 0, brake: 0, throttle: f.throttle, viewX: 0, viewY: 0 }, DT = 1 / 60;
  f.step(0, inp, world);
  const from = { x: f.position.x, z: f.position.z }, low = { free: Infinity };
  let t = 0, warned = 0, ended = 0;
  for (; t < secs && rt.phase !== 'result'; t += DT) {
    if (rt.phase === 'run') { const w = pilot(f, inp, rt, t); if (w && w.then) await w; }      // (a promise: something is being loaded)
    const own = rt.phase === 'run' ? rt.control(inp, DT) : inp;   // (a mission system's hand on the stick, as in src/app/main.js)
    f.step(DT, own, world);
    if (own !== inp) inp.throttle = own.throttle;
    if (pend) { if (f.onGround) pend.t += DT; if (pend.t >= 2.5) { const p = pend; pend = null; last = scoreLanding(p.td, { category: spec.category, ends: ENDS, bounces: p.n, profile }); done?.(last, p.td); } }
    rt.update(DT);
    if (rt.phase === 'run') {
      ended = t;
      if (f.warnings?.terrain || f.warnings?.pullUp) warned += DT;
      // (not the runway it leaves or comes to, nor the last of the glide path)
      if (!f.onGround && !(f.gear > 0.9 && f.agl < 150) && !(world.runwayAt(f.position.x, f.position.z)) && Math.hypot(f.position.x - from.x, f.position.z - from.z) > (f.agl < 60 ? 3000 : 0)) {
        const free = freeOver(world, f.position);
        if (free < low.free) { low.free = Math.round(free); low.x = Math.round(f.position.x); low.z = Math.round(f.position.z); low.y = Math.round(f.position.y); low.t = Math.round(t); }
      }
      watch?.(f, rt, t);
    }
  }
  const r = rt.result || { ok: false, reason: 'no end', stars: 0, score: 0, time: t };
  const out = { plan, result: { ok: r.ok, stars: r.stars, score: r.score, time: +r.time.toFixed(1), reason: r.reason }, rows: r.rows || [], t: ended, low, warned: +warned.toFixed(1), card: last, f, rt, plan, says: says.slice() };
  f.dispose?.();
  return out;
}

export const brief = (r) => `${r.result.ok ? `${r.result.stars}★ ${r.result.score}` : `FAILED (${r.result.reason})`} in ${Math.round(r.result.time)} s, never lower than ${r.low.free} m (${r.low.x}, ${r.low.z} at ${r.low.t} s), ${r.warned} s of terrain warning${r.card ? `, landing ${r.card.points} (${r.card.fpm} ft/min, ${r.card.runway})` : ''}`;

// ---- a simple pilot --------------------------------------------------------------------------------------------------
/** Where it goes over the ground (deg): the heading less the wind's drift. */
const trackOf = (f) => (f.groundSpeed > 5 ? Math.atan2(f.velocity.x, -f.velocity.z) / DEG : f.heading);
/** Stick toward a pitch and a bank. */
export function hold(f, inp, pitch, bank) {
  inp.pitch = clamp((pitch - f.pitch) * 0.12 - (f.angularVelocity ? f.angularVelocity.x * 0.8 : 0), -1, 1);
  inp.roll = clamp((bank - f.roll) * 0.03, -0.6, 0.6);
}

/**
 * Along a line of points [{ x, z, y }] at `kt`: aims `look` m ahead on it, banks up to `maxBank`, climbs and descends to the
 * line's height (with the assisted flight, 33°: it allows 35). A point may have a `kt` of its own, flown toward it. `lag` s: the hands follow late (a beginner), `weave` m: he sways about the line,
 * `drift` kt: he lets the speed wander. → steer(f, inp), .left m
 */
export function pathPilot(P, { kt = 330, ab = false, look = 900, maxBank = null, up = 25, down = 15, lag = 0, weave = 0, drift = 0, hold = 0 } = {}) {
  let k = 0, pitch = 0, roll = 0, time = 0;
  const steer = (f, inp) => {
    const { x, z } = f.position, most = maxBank ?? (f.assist?.on ? 33 : 60); let t = 0;
    time += 1 / 60;
    for (;; k++) {
      const a = P[k], b = P[k + 1], lx = b.x - a.x, lz = b.z - a.z;
      t = ((x - a.x) * lx + (z - a.z) * lz) / (lx * lx + lz * lz);
      if (t < 1 || k >= P.length - 2) break;
    }
    const a = P[k], b = P[k + 1], s = clamp(t, 0, 1);
    let rem = look, px = a.x + (b.x - a.x) * s, pz = a.z + (b.z - a.z) * s, py = a.y + (b.y - a.y) * s;
    const ox = (px - x) * hold, oy = (py - f.altitude) * hold, oz = (pz - z) * hold;   // (`hold`: also back onto the line, by so much of what it is beside it)
    for (let j = k; rem > 0 && j < P.length - 1; j++) {
      const q = P[j + 1], d = Math.hypot(q.x - px, q.z - pz), m = Math.min(1, rem / (d || 1));
      px += (q.x - px) * m; pz += (q.z - pz) * m; py += (q.y - py) * m; rem -= d;
    }
    px += ox; py += oy; pz += oz;
    if (weave) { const w = weave * Math.sin(time / 4), L = Math.hypot(b.x - a.x, b.z - a.z); px += -(b.z - a.z) / L * w; pz += (b.x - a.x) / L * w; py += weave * 0.3 * Math.sin(time / 3); }
    const ahead = Math.max(look, 300), v = Math.max(60, f.groundSpeed || f.ias);
    const vs = clamp((py - f.altitude) * v / ahead, -down, up), bank = clamp(wrap180(bearing(x, z, px, pz) - trackOf(f)) * 2.4, -most, most);
    const wantP = clamp((vs - f.verticalSpeed) * 0.07 + (Math.abs(f.roll) > 20 ? 0.12 * (1 / Math.max(0.35, Math.cos(f.roll * DEG)) - 1) : 0), -0.6, 0.9), wantR = clamp((bank - f.roll) * 0.02, -0.5, 0.5), g = lag > 0 ? 1 - Math.exp(-1 / 60 / lag) : 1;
    pitch += (wantP - pitch) * g; roll += (wantR - roll) * g;
    inp.pitch = pitch; inp.roll = roll; inp.throttle = clamp(0.5 + ((b.kt ?? kt) + drift * Math.sin(time / 9) - f.ias / KT) * 0.02, 0, ab ? 1 : 0.89);
    steer.k = k;
  };
  steer.k = 0;
  return steer;
}

/** A smooth way through the points (Catmull-Rom, a point every ~100 m): what a good pilot sees in a valley. */
export function smoothWay(P) {
  const out = [P[0]], at = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i - 1] || P[i], b = P[i], c = P[i + 1], d = P[i + 2] || c, n = Math.max(1, Math.round(Math.hypot(c.x - b.x, c.z - b.z) / 100));
    for (let k = 1; k <= n; k++) out.push({ x: at(a.x, b.x, c.x, d.x, k / n), y: at(a.y, b.y, c.y, d.y, k / n), z: at(a.z, b.z, c.z, d.z, k / n) });
  }
  return out;
}

/** From the brakes to 60 m: → true once airborne with the gear on its way up. `st`: an object kept between the calls. */
export function liftOff(f, inp, st, { power = 1, climb = 12 } = {}) {
  if (st.up) return true;
  st.t = (st.t || 0) + 1 / 60;
  inp.brake = st.t < 2 ? 1 : 0; inp.throttle = power;
  if (f.ias >= f.vSpeeds.vr) st.rot = true;
  if (st.rot) {
    const want = f.onGround ? Math.min(climb, f.tailStrikeDeg - 2.5) : climb, stick = 0.12 * (want - f.pitch) - 0.12 * f.ad.q * 180 / Math.PI;
    inp.pitch = f.onGround && f.pitch < want - 1 ? Math.min(1, inp.pitch + 1.8 / 60) : clamp(stick, -1, 1);
  }
  if (!f.onGround && f.agl > 60) { f.command('gear'); inp.pitch = 0; st.up = true; }
  return !!st.up;
}

/** Which way this aircraft's nose goes in the air on a right pedal (+1 right, −1 left): a pilot sees it and presses the other one. */
const PEDAL = {};
function pedal(spec) {
  if (PEDAL[spec.id]) return PEDAL[spec.id];
  const flat = { getHeight: () => 0, getGroundHeight: () => 0, getObstacleHeight: () => 0, isWater: () => false }, f = createFixedWingModel(spec, {}), inp = { pitch: 0, roll: 0, yaw: 0, brake: 0, throttle: 0.5 };
  f.reset({ x: 0, z: 0, heading: 1, altitude: 900, speed: 90 }, flat, { gearDown: true });
  for (let i = 0; i < 90; i++) { if (i === 30) inp.yaw = 0.5; f.step(1 / 60, inp, flat); }
  return PEDAL[spec.id] = wrap180(f.heading - 180 / Math.PI) < 0 ? -1 : 1;
}

/**
 * By hand onto a runway end: gear and flaps on the way in, the glide path and the centreline by track (so the nose stands into
 * the wind), VAPP, a flare, the nose turned straight over the runway, the brakes. `lag` s: late hands (a beginner), `off` m:
 * how high above the wanted height he starts the flare too late (negative) or too early, `weave` m: he sways about the centreline,
 * `feet` false: he leaves the pedals alone (as on a phone).
 */
export function landPilot(e, { lag = 0, off = 0, kt = 260, weave = 0, feet = true } = {}) {
  let time = 0, pitch = 0, roll = 0, cfg = 0, down = false, att = null;
  const crs = e.course / DEG;
  return (f, inp) => {
    const dx = f.position.x - e.x, dz = f.position.z - e.z, along = dx * e.dx + dz * e.dz, lat = dz * e.dx - dx * e.dz + (weave && !down ? weave * Math.sin((time += 1 / 60) / 3) : 0), fighter = f.spec.category === 'fighter';
    const v = Math.max(50, f.groundSpeed), h = f.agl, S = f.vSpeeds, land = f.spec.landingFlapIndex ?? 9;
    if (f.onGround) down = true;
    if (down) {   // rolling out (or a bounce: the same attitude is held)
      inp.throttle = 0; inp.brake = f.onGround ? 1 : 0;
      inp.pitch = f.onGround ? clamp((0 - f.pitch) * 0.03, -0.25, 0.25) : clamp((5 - f.pitch) * 0.08, -0.4, 0.4);
      inp.roll = clamp(-f.roll * 0.03, -0.4, 0.4); inp.yaw = clamp(wrap180(crs - lat * 0.15 - f.heading) * 0.06, -0.5, 0.5);
      return;
    }
    if ((cfg -= 1 / 60) <= 0 && f.agl > 60) {
      cfg = 2;
      if (!f.gearHandleDown && -along < 9000 && (!S.vle || f.ias < S.vle - 5 * KT)) f.command('gear');
      else if (-along < 11000 && f.flapsIndex < land && (!S.vfeNext || f.ias < S.vfeNext - 4 * KT)) { f.command('flapsDown'); cfg = 4; }
    }
    const set = f.gearHandleDown && f.gear > 0.9, path = e.elevation + Math.max(0, 300 - along) * e.gsTan, FL = (fighter ? 9 : 14) + off;
    const want = set || -along < 6000 ? Math.max(S.vapp, 60) : Math.min(kt * KT, (170 + Math.max(0, -along - 9000) * 0.02) * KT);
    let vs = -v * e.gsTan + clamp((path - f.altitude + 3) * 0.15, -4, 5), trk = crs - clamp(lat * (Math.abs(lat) < 60 ? 0.12 : 0.05), -35, 35), bankMax = 25;
    if (h < FL) vs = -Math.max(fighter ? 0.9 : 0.6, h * (fighter ? 0.32 : 0.24));
    inp.yaw = 0;
    if (h < FL * 0.6) { inp.yaw = (feet ? 1 : 0) * pedal(f.spec) * clamp(wrap180(crs - f.heading) * (f.spec.fcs?.law === 'conventional' ? 0.05 : 0.16), -1, 1); bankMax = 5; }
    const bank = clamp(wrap180(trk - trackOf(f)) * 2, -bankMax, bankMax), g = lag > 0 ? 1 - Math.exp(-1 / 60 / lag) : 1;
    if (h >= FL) att = f.pitch;
    const flare = att + (fighter ? 3 : 3.6) * Math.min(1, (1 - h / FL) * 1.5) + clamp((vs - f.verticalSpeed) * 1.1, -1.2, 2.5);   // (a flare is an attitude: a few degrees up, a little more or less by the sink)
    const stick = h < FL ? (flare - f.pitch) * 0.12 - f.angularVelocity.x * 0.8 : (vs - f.verticalSpeed) * 0.08;
    pitch += (clamp(stick, -0.5, 0.9) - pitch) * g; roll += (clamp((bank - f.roll) * 0.025, -0.5, 0.5) - roll) * g;
    inp.pitch = pitch; inp.roll = roll;
    inp.throttle = h < FL * 0.4 ? 0 : clamp(inp.throttle + ((want - f.ias) * 0.004 - (f.ias - (inp._v ?? f.ias)) * 1.2) / 6, 0, 0.89);
    inp._v = f.ias;
  };
}
