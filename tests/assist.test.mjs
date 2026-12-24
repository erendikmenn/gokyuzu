// Assisted flight tests (src/flight/assist.js, "Destekli uçuş"). Run: node tests/assist.test.mjs (≈ 15 s)
// No framework: scripted "novice" pilots fly the real flight models through the real keyboard input module
// (src/flight/input.js: key ramps, lever rates, the AB detent, the lever sync) against flat worlds built from the San
// Francisco and İstanbul runway data, once with the assist and once without, with the same seeds. Prints a PASS/FAIL
// table and the success rates, exits 1 on failure.
//   - setting semantics: on by default, off stays off (other settings changes, new versions); only the player's two
//     switches write it (Ayarlar and the chip), nothing else
//   - assist off: the models fly exactly as without the layer (trajectory hashes)
//   - novice take-offs (random taps, keys held too long, a guessed rotation speed) and novice landings from 5–10 km at
//     SF and İstanbul airports: assisted ≥ 2× the successes without, and a high absolute rate
//   - hands-off "İnişe geç" from awkward starts; runway choice (no departure-only / backup runways)
//   - pulling back too long (idle and full power): no stall, no crash
//   - helicopter: assisted lift-off into the hover hold, a dumped collective, the vertical landing, never onto water
//   - the "DESTEKLİ UÇUŞ" chip (src/ui/assist-hud.js createAssistChipFlow): off in two steps with a timeout, on in one
//     tap, one write per player action through the settings module; the flight hands over without a jolt either way
//     (off: turn, final, short final, flare, take-off roll; on: ground, climb, cruise, final, hands-off or a stick held)
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { MISSIONS as SF_MISSIONS } from '../src/missions/catalog.js';
import { MISSIONS as IST_MISSIONS } from '../src/missions/ist/catalog.js';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { createHelicopterModel } from '../src/flight/helicopter.js';
import { createInput } from '../src/flight/input.js';
import { runwayEnds } from '../src/flight/fixedwing-autopilot.js';
import { assistWanted, pickRunway, landingEnds, runwayUnder, BACKUP_RUNWAYS, createAssist } from '../src/flight/assist.js';
import { createAssistChipFlow } from '../src/ui/assist-hud.js';
import { approachEta } from '../src/ui/util.js';

const KT = 0.514444, DEG = Math.PI / 180;
const FIXED = ['a320neo', 'b737', 'f16', 'f22', 'nf5', 'kaan', 'f35', 'f4'];
const SPECS = {};
for (const id of [...FIXED, 'uh60']) SPECS[id] = (await import(`../src/aircraft/${id}/spec.js`)).default;
const RUNWAYS = {
  sf: JSON.parse(readFileSync(new URL('../data/sf/runways.json', import.meta.url), 'utf8')),
  ist: JSON.parse(readFileSync(new URL('../data/ist/runways.json', import.meta.url), 'utf8')),
};

const results = [];
function check(name, ok, detail = '') { results.push({ name, ok: !!ok, detail: String(detail) }); }

// ---- worlds, input, helpers -------------------------------------------------------------------------------------
function rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const U = (r, a, b) => a + (b - a) * r();
/** Flat world at `elev` with the map's runways; `water(x, z)` optional. */
function makeWorld(map, elev, water = null) {
  const runways = RUNWAYS[map];
  const rects = [];
  for (const apt of runways.airports) for (const r of apt.runways) {
    const [a, b] = r.ends; const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
    rects.push({ ax: a.x, az: a.z, ux: dx / len, uz: dz / len, len, half: r.width / 2 });
  }
  const onRw = (x, z) => rects.some((r) => { const px = x - r.ax, pz = z - r.az, al = px * r.ux + pz * r.uz; return al >= 0 && al <= r.len && Math.abs(px * -r.uz + pz * r.ux) <= r.half; });
  return { runways, getGroundHeight: () => elev, isWater: water || (() => false), isOnRunway: onRw, getObstacleHeight: () => -Infinity, hitTest: () => null };
}
const endOf = (map, name) => runwayEnds(RUNWAYS[map]).find((e) => e.name === name);
function model(id) { return SPECS[id].category === 'helicopter' ? createHelicopterModel(SPECS[id], {}) : createFixedWingModel(SPECS[id], {}); }
/** The game's keyboard input module with a fake event target; the lever follows flight.pendingThrottle (globalThis.__game). */
function keyboard() {
  const h = {};
  const input = createInput({ addEventListener: (t, f) => { h[t] = f; } });
  const held = new Set();
  const ev = (code) => ({ code, key: '', repeat: false, metaKey: false, altKey: false, target: null, isTrusted: true, preventDefault() {} });
  return {
    input, held,
    down(code) { if (!held.has(code)) { held.add(code); h.keydown(ev(code)); } },
    up(code) { if (held.has(code)) { held.delete(code); h.keyup(ev(code)); } },
    tap(code) { h.keydown(ev(code)); h.keyup(ev(code)); },
    upAll() { for (const c of [...held]) this.up(c); },
  };
}
/** Key presses scheduled at t for dur seconds (several keys at once, like a person). */
function actions() {
  const list = [];
  return {
    add(t, code, dur) { list.push({ t, code, end: t + dur, on: false, done: false }); },
    run(t, kb) {
      for (const a of list) {
        if (!a.on && !a.done && t >= a.t && t < a.end) { a.on = true; kb.down(a.code); }
        if (a.on && t >= a.end) { a.on = false; a.done = true; kb.up(a.code); }
      }
      for (let i = list.length - 1; i >= 0; i--) if (list[i].done) list.splice(i, 1);
    },
  };
}
const DT = 1 / 30;   // a phone's frame rate

// ---- novice pilots ------------------------------------------------------------------------------------------------
/** Take-off: throttle pushed briefly or a preset, random taps every few seconds (a quarter held 2–5 s), a pull at a
 *  guessed speed (VR −25 … +20 kt) held 1–10 s, the gear maybe, another long pull later maybe. */
function noviceTakeoff(seed) {
  const r = rng(seed * 7919 + 17), q = actions();
  const style = r(), thrT = U(r, 0.5, 3);
  if (style < 0.45) q.add(thrT, 'KeyX', U(r, 0.3, 2.5)); else if (style < 0.75) q.add(thrT, 'Digit9', 0.05); else q.add(thrT, 'KeyX', 4);
  const rotateAt = U(r, -25, 20), pullFor = U(r, 1, 10), gearAfter = r() < 0.5 ? U(r, 3, 25) : Infinity;
  let nextTap = U(r, 1, 4), pulled = false, liftoff = null, geared = false, pulled2 = false;
  const KEYS = ['KeyA', 'KeyD', 'KeyA', 'KeyD', 'KeyQ', 'KeyE', 'KeyW', 'KeyS'];
  return (t, f, kb) => {
    if (!pulled && f.onGround && f.ias > f.vSpeeds.vr + rotateAt * KT && t > 3) { pulled = true; q.add(t, 'KeyS', pullFor); }
    if (liftoff == null && !f.onGround && f.agl > 3) liftoff = t;
    if (liftoff != null && !geared && t > liftoff + gearAfter) { geared = true; kb.tap('KeyG'); }
    if (liftoff != null && !pulled2 && t > liftoff + 15 && r() < 0.002) { pulled2 = true; q.add(t, 'KeyS', U(r, 3, 12)); }
    if (t > nextTap) { q.add(t, KEYS[Math.floor(r() * KEYS.length)], r() < 0.25 ? U(r, 2, 5) : U(r, 0.1, 0.8)); nextTap = t + U(r, 1.5, 5); }
    q.run(t, kb);
  };
}
/**
 * Landing: late bang-bang taps (reaction 0.3–0.9 s, taps 0.15–0.5 s) toward the runway by eye — or, with the assist,
 * after the "İnişe geç" tap, toward the HUD's cue (sola / sağa, burnu indir / kaldır); throttle fiddling, the gear
 * (70 %), flaps at random, a flare at a random height, random noise keys every 3–8 s, brakes on the ground.
 */
function noviceLanding(seed, { assist, world }) {
  const r = rng(seed * 104729 + 3), q = actions();
  const gearAt = r() < 0.7 ? U(r, 5, 60) : Infinity, flaps = Math.floor(U(r, 0, 5));
  const flareAgl = U(r, 4, 25), flareFor = U(r, 0.5, 3), pressApp = U(r, 1, 5);
  let react = 0, nextNoise = U(r, 3, 8), geared = false, flapN = 0, flared = false, appDone = false, cut = false;
  q.add(U(r, 0.5, 2), 'KeyZ', U(r, 0.3, 1.5));
  const KEYS = ['KeyA', 'KeyD', 'KeyW', 'KeyS', 'KeyX', 'KeyZ'];
  return (t, f, kb, rw) => {
    if (assist && !appDone && t > pressApp) { appDone = true; if (f.assist) f.assist.requestApproach(world); }
    if (!geared && t > gearAt) { geared = true; kb.tap('KeyG'); }
    if (flapN < flaps && t > 8 + flapN * 6) { flapN++; kb.tap('KeyF'); }
    if (!f.onGround && t > react) {
      react = t + U(r, 0.3, 0.9);
      const app = f.assist && f.assist.app;
      let dir = 0;
      if (app) dir = app.cueRoll;
      else {
        const brg = Math.atan2(rw.x - f.position.x, -(rw.z - f.position.z));
        let e = brg / DEG - f.heading; e = ((e + 540) % 360) - 180;
        dir = Math.abs(e) > 6 ? Math.sign(e) : 0;
      }
      if (dir && Math.abs(f.roll) < 30) q.add(t, dir > 0 ? 'KeyD' : 'KeyA', U(r, 0.15, 0.5));
      else if (Math.abs(f.roll) > 8 && !app) q.add(t, f.roll > 0 ? 'KeyA' : 'KeyD', U(r, 0.1, 0.4));
      const d = Math.hypot(rw.x - f.position.x, rw.z - f.position.z);
      const ang = Math.atan2(f.position.y - rw.elevation, d) / DEG;
      const glide = app ? app.cuePitch : ang > 4.5 ? 1 : ang < 2 ? -1 : 0;
      if (f.agl > flareAgl) {
        if (glide > 0 && f.pitch > -8) q.add(t, 'KeyW', U(r, 0.15, 0.5));
        else if (glide < 0 && f.pitch < 10) q.add(t, 'KeyS', U(r, 0.15, 0.5));
      }
      if (f.ias > (f.vSpeeds.vref || 70) * 1.45 && kb.input.state.throttle > 0.05) q.add(t, 'KeyZ', U(r, 0.2, 0.6));
      else if (f.ias < (f.vSpeeds.vref || 70) * 1.05) q.add(t, 'KeyX', U(r, 0.2, 0.6));
    }
    if (!flared && !f.onGround && f.agl < flareAgl) { flared = true; q.add(t, 'KeyS', flareFor); }
    if (!cut && !f.onGround && f.agl < 10) { cut = true; q.add(t, 'KeyZ', 1.5); }
    if (f.onGround && t > 5) kb.down('KeyB');
    if (t > nextNoise) { q.add(t, KEYS[Math.floor(r() * KEYS.length)], U(r, 0.1, 1.2)); nextNoise = t + U(r, 3, 8); }
    q.run(t, kb);
  };
}

// ---- runs ---------------------------------------------------------------------------------------------------------
/** Take-off from a runway end: success = the take-off event, 150 m above the ground, no crash in `secs`. */
function takeoffRun({ id, map, rwName, seed, assist, secs = 110 }) {
  const rw = endOf(map, rwName), world = makeWorld(map, rw.elevation);
  const f = model(id), kb = keyboard();
  globalThis.__game = { flight: f };
  f.reset({ x: rw.px + rw.dx * 60, z: rw.pz + rw.dz * 60, heading: rw.course }, world);
  if (assist) f.setAssist(true);
  kb.input.setAircraft(f.spec);
  const pilot = noviceTakeoff(seed);
  let t = 0, took = false, high = false;
  f.on('takeoff', () => { took = true; });
  for (let i = 0; i < secs / DT; i++) {
    pilot(t, f, kb);
    kb.input.update(DT); f.step(DT, kb.input.state, world); t += DT;
    if (f.agl > 150) high = true;
    if (f.crashed) break;
  }
  return { ok: took && high && !f.crashed, crashed: f.crashed, reason: f.crashReason };
}
/** Approach start `dist` m before the threshold, `lat` m right of the centreline, heading / altitude offsets; the gear up.
 *  Success = a touchdown on a runway and 25 s without a crash after it (or stopped). */
function landRun({ id, map, rwName, dist, lat = 0, hdgOff = 0, altOff = 0, assist, pilot = null, request = true, maxT = 300, weather = null }) {
  const rw = endOf(map, rwName), world = makeWorld(map, rw.elevation);
  const f = model(id), kb = keyboard();
  globalThis.__game = { flight: f };
  if (weather) f.setWeather(weather);
  const x = rw.x - rw.dx * dist - rw.dz * lat, z = rw.z - rw.dz * dist + rw.dx * lat;
  const alt = rw.elevation + (dist + 300) * Math.tan(3 * DEG) + altOff;
  f.reset({ x, z, heading: rw.course + hdgOff * DEG, altitude: alt, speed: (f.spec.category === 'fighter' ? 250 : 200) * KT }, world, { approach: false, gearDown: false, flapIndex: 0 });
  if (assist) f.setAssist(true);
  kb.input.setAircraft(f.spec);
  kb.input.setThrottle(f.pendingThrottle ?? 0.5); f.pendingThrottle = null;
  let t = 0, td = null;
  f.on('touchdown', (i) => { if (!td) td = { t, vs: i.verticalSpeed, rw: i.onRunway }; });
  for (let i = 0; i < maxT / DT; i++) {
    if (assist && request && i === 30) f.assist.requestApproach(world);
    if (pilot) pilot(t, f, kb, rw);
    kb.input.update(DT); f.step(DT, kb.input.state, world); t += DT;
    if (f.crashed) break;
    if (td && ((f.onGround && f.groundSpeed < 2) || t > td.t + 25)) break;
  }
  return { ok: !!td && td.rw && !f.crashed, td, crashed: f.crashed, reason: f.crashReason };
}

// =================================================================================================================
// 1. setting semantics: off by default, on only when the player chose it; nothing but the settings panel writes it
{
  const mem = {};
  const prevLS = globalThis.localStorage;
  globalThis.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
  try {
    const S = await import('../src/core/settings.js');
    const stored = S.storedSettings || (() => ({ ...S.DEFAULT_SETTINGS, ...JSON.parse(mem['gokyuzu.settings'] || '{}') }));
    check('Setting: a new player (nothing stored) flies without the assist', stored().assist === false && !assistWanted(stored(), null) && !assistWanted(null, null) && !assistWanted({}, null));
    mem['gokyuzu.settings'] = JSON.stringify({ volumes: { master: 0.5 }, quality: 'low' });   // an older version's object
    check('Setting: an existing player without the key (older version), too', stored().assist === false);
    mem['gokyuzu.settings'] = JSON.stringify({ assist: true, quality: 'low' });
    check('Setting: ... and one whose older version stored the default with all the rest', stored().assist === false);
    S.patchSettings({ assist: true });
    check('Setting: turned on by the player → on after a reload', stored().assist === true && assistWanted(stored(), null));
    mem['gokyuzu.settings'] = JSON.stringify({ assist: false, quality: 'low' });
    check('Setting: turned off → off after a reload', stored().assist === false && !assistWanted(stored(), null));
    if (S.patchSettings) S.patchSettings({ muted: true, volumes: { engine: 0.3 } });
    const after = JSON.parse(mem['gokyuzu.settings']);
    check('Setting: other settings changes keep it off (new versions add keys, the stored false stays)', stored().assist === false && after.assist === false, JSON.stringify(after));
    check('Setting: a manual mission suspends it without writing the setting', !assistWanted({ assist: true }, { manual: true }) && assistWanted({ assist: true }, { manual: false }) && JSON.parse(mem['gokyuzu.settings']).assist === false);
    check('Setting: a mission never turns it on when the player turned it off', !assistWanted({ assist: false }, { manual: false }));
  } finally { globalThis.localStorage = prevLS; }
  // only the player's switches write the key: Ayarlar (src/ui/panels.js, its "Destekli uçuş" row) and the chip
  // (src/ui/assist-hud.js, through its flow); the settings module owns the default. No other source file saves settings
  // with `assist` in them or writes `assist: true`, and the assisted-flight code, the tutorial, hints, the landing card,
  // missions and the progression never save settings at all
  const files = [];
  const walk = (d) => { for (const n of readdirSync(d)) { const p = `${d}/${n}`; if (statSync(p).isDirectory()) walk(p); else if (p.endsWith('.js')) files.push(p); } };
  walk(new URL('../src', import.meta.url).pathname);
  const writers = [], forbidden = [];
  // (code only: comments may name the calls)
  const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
  const OWN = ['src/core/settings.js', 'src/ui/panels.js', 'src/ui/assist-hud.js'];
  for (const p of files) {
    const src = code(readFileSync(p, 'utf8')), rel = p.slice(p.indexOf('/src/') + 1);
    if (OWN.includes(rel)) continue;
    if (/(save|patch)Settings\([^;)]*\bassist\b/.test(src) || /localStorage\.setItem\([^;]*gokyuzu\.settings[^;]*assist/.test(src) || /\bassist\s*:\s*true\b/.test(src)
      || /\bsettings\.assist\s*=[^=]/.test(src) || /createAssistChipFlow\s*\(/.test(src)) writers.push(rel);
    if (/^src\/(flight|missions|retention)\//.test(rel) || /^src\/ui\/(tutorial|hints|landing)/.test(rel)) {
      if (/\b(save|patch)Settings\s*\(/.test(src)) forbidden.push(rel);
    }
  }
  check('Setting: no module but Ayarlar and the chip writes `assist` (nothing else writes it, true or false)', !writers.length, writers.join(', '));
  check('Setting: the assisted flight, tutorial, hints, landing card, missions and progression never save settings', !forbidden.length, forbidden.join(', '));
  // the settings module: `assist: true` is nowhere in it, the default is off; Ayarlar: one assignment, in its "Destekli uçuş" row
  const setSrc = code(readFileSync(new URL('../src/core/settings.js', import.meta.url), 'utf8'));
  const panSrc = code(readFileSync(new URL('../src/ui/panels.js', import.meta.url), 'utf8'));
  const panAssign = [...panSrc.matchAll(/\bassist\s*:|\bs\.assist\s*=[^=]/g)].length;
  const inDefaults = (t) => { const d = t.indexOf('export const DEFAULT_SETTINGS'), i = t.search(/\bassist\s*:\s*false\b/); return d >= 0 && i > d && i < t.indexOf('\n};', d); };
  check('Setting: the settings module has `assist: false` as its default and never `true`; Ayarlar writes it in its "Destekli uçuş" row only',
    [...setSrc.matchAll(/\bassist\s*:\s*true\b/g)].length === 0 && inDefaults(setSrc)
      && panAssign === 1 && /choice\(c, 'Destekli uçuş'[^;]*\(id\) => commit\(\{ assist: id === 'on' \}\)/.test(panSrc), `panel assignments ${panAssign}`);
  // the chip: one patchSettings call, handed to its flow; the flow writes true in its off → on tap only and false in its
  // confirm only; the flow's tap is called from the chip's click listener only, which turns it on for a real tap only
  const hudSrc = code(readFileSync(new URL('../src/ui/assist-hud.js', import.meta.url), 'utf8'));
  const hudCalls = [...hudSrc.matchAll(/\b(save|patch)Settings\s*\(([^)]*)\)/g)].map((m) => m[0]);
  const flowAt = hudSrc.indexOf('export function createAssistChipFlow'), flowSrc = hudSrc.slice(flowAt, hudSrc.indexOf('\n}\n', flowAt));
  const trues = [...hudSrc.matchAll(/\bassist\s*:\s*true\b/g)].length, falses = [...hudSrc.matchAll(/\bassist\s*:\s*false\b/g)].length;
  const taps = [...hudSrc.matchAll(/\bflow\.tap\(/g)].length;
  check('Setting: the chip saves settings only through its flow (one patchSettings(p), p from the flow)',
    hudCalls.length === 1 && hudCalls[0] === 'patchSettings(p)' && /createAssistChipFlow\(\{ patch: \(p\) => patchSettings\(p\)/.test(hudSrc), hudCalls.join(' | '));
  check('Setting: the chip writes true only in its off → on tap and false only in its "Kapat"; the tap comes from the chip\'s click, a real one to turn it on',
    trues === 1 && falses === 1 && /if \(!on\) \{[^}]*track\(\{ st: 'on', via: 'chip' \}\);\s*patch\(\{ assist: true \}\);/.test(flowSrc)
      && /confirm\(\) \{(?:(?!\n {4}\},)[\s\S])*patch\(\{ assist: false \}\);/.test(flowSrc)
      && taps === 1 && /chipMain\.addEventListener\('click', \(e\) => \{[^}]*if \(!on && !e\.isTrusted\) return;[^}]*flow\.tap\(on\)/.test(hudSrc),
    `true ${trues}, false ${falses}, taps ${taps}`);
}

// telemetry: `as` on the outcome events, no data key that would overwrite an envelope key (t, s, n, m, v)
{
  const bad = [], outcome = {};
  for (const rel of ['src/ui/assist-hud.js', 'src/ui/tutorial.js']) {
    const src = readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
    for (const m of src.matchAll(/trackEvent\('(\w+)', \{([^}]*)\}/g)) {
      const keys = [...m[2].matchAll(/(?:^|,)\s*(\w+)\s*(?::|,|$)/g)].map((k) => k[1]);
      for (const k of keys) if (['t', 's', 'n', 'm', 'v'].includes(k)) bad.push(`${rel}: ${m[1]}.${k}`);
      if (['takeoff', 'land', 'crash'].includes(m[1])) outcome[m[1]] = /\bas:/.test(m[2]);
    }
    for (const m of src.matchAll(/setEventExtras\('(\w+)'/g)) outcome[`extras:${m[1]}`] = true;
  }
  check('Telemetry: takeoff / land / crash carry `as`, fly / end get it as event extras', outcome.takeoff && outcome.land && outcome.crash && outcome['extras:fly'] && outcome['extras:end'], JSON.stringify(outcome));
  check('Telemetry: no assisted-flight data key clashes with the envelope keys t / s / n / m / v', !bad.length, bad.join(', '));
}

// 2. assist off: identical flights (the layer never created, created and switched off)
{
  const world = makeWorld('sf', 4, (x) => x > 3000);
  const hashes = [];
  for (const id of [...FIXED, 'uh60']) for (const air of [false, true]) {
    const run = (mode) => {
      const f = model(id);
      f.reset(air ? { x: 0, z: 0, heading: 0.3, altitude: 600, speed: SPECS[id].spawnSpeed } : { x: 0, z: 0, heading: 0 }, world);
      if (mode === 'offAfterOn') { f.setAssist(true); f.setAssist(false); }
      if (mode === 'off') f.setAssist(false);
      const r = rng(id.length * 7 + (air ? 1 : 0));
      const inp = { pitch: 0, roll: 0, yaw: 0, throttle: air ? 0.6 : 0, brake: 0 };
      const h = createHash('sha256');
      for (let i = 0; i < 60 * 60; i++) {
        if (f.pendingThrottle != null) { inp.throttle = f.pendingThrottle; f.pendingThrottle = null; }
        if (i % 20 === 0) { inp.pitch = (r() - 0.45) * 0.6; inp.roll = (r() - 0.5) * 0.5; inp.yaw = (r() - 0.5) * 0.3; }
        if (i % 90 === 0) inp.throttle = Math.min(1, Math.max(0, inp.throttle + (r() - 0.3) * 0.4));
        if (i === 1200 && f.command) f.command('autopilot');
        f.step(1 / 60, inp, world);
        h.update(`${f.position.x},${f.position.y},${f.position.z},${f.quaternion.x},${f.quaternion.w},${f.throttle},${f.crashed}`);
        if (f.crashed) break;
      }
      return { hash: h.digest('hex'), assist: f.assist };
    };
    const a = run('never'), b = run('offAfterOn'), c = run('off');
    hashes.push(a.hash === b.hash && a.hash === c.hash && a.assist === null);
    check(`Assist off: ${id} ${air ? 'airborne' : 'on the ground'} flies exactly as without the layer`, a.hash === b.hash && a.hash === c.hash && a.assist === null, a.hash.slice(0, 12));
  }
}

// 3. novice take-offs: assisted vs not, same seeds
const summary = {};
{
  const N = 10;
  const runways = [['sf', 'KSFO 28R'], ['ist', 'LTFM 35R']];
  let on = 0, off = 0, n = 0, crashOn = 0;
  for (const id of FIXED) {
    let a = 0, b = 0, ca = 0;
    for (let s = 1; s <= N; s++) {
      const [map, rwName] = runways[s % 2];
      const ra = takeoffRun({ id, map, rwName, seed: s, assist: true }), rb = takeoffRun({ id, map, rwName, seed: s, assist: false });
      a += ra.ok; b += rb.ok; ca += ra.crashed;
    }
    check(`Novice take-off ${id}: assisted ${a}/${N} vs without ${b}/${N}`, a >= Math.max(Math.ceil(0.85 * N), 2 * b) && ca === 0, `crashes with the assist: ${ca}`);
    on += a; off += b; n += N; crashOn += ca;
  }
  summary.takeoff = { on, off, n, crashOn };
  check(`Novice take-offs overall: assisted ≥ 2× without (${on}/${n} vs ${off}/${n})`, on >= 2 * off && on >= 0.9 * n);
}

// 4. novice landings from 5–10 km at SF and İstanbul
{
  const AIRPORTS = [['sf', 'KSFO 28R'], ['sf', 'KOAK 30'], ['sf', 'KNGZ 24'], ['ist', 'LTFM 35R'], ['ist', 'LTBA 05'], ['ist', 'LTFJ 06R']];
  const N = 2;
  let on = 0, off = 0, n = 0, crashOn = 0;
  for (const id of FIXED) {
    let a = 0, b = 0, ca = 0, m = 0;
    for (let s = 1; s <= N; s++) for (const [ai, [map, rwName]] of AIRPORTS.entries()) {
      const r = rng(s * 31 + ai * 7 + id.length);
      const start = { dist: 5000 + r() * 5000, lat: (r() - 0.5) * 2000, hdgOff: (r() - 0.5) * 50, altOff: (r() - 0.5) * 300 };
      const rw = endOf(map, rwName), world = makeWorld(map, rw.elevation);
      const pa = noviceLanding(s * 13 + ai, { assist: true, world }), pb = noviceLanding(s * 13 + ai, { assist: false, world });
      const ra = landRun({ id, map, rwName, ...start, assist: true, request: false, pilot: pa, maxT: 420 });
      const rb = landRun({ id, map, rwName, ...start, assist: false, request: false, pilot: pb, maxT: 420 });
      a += ra.ok; b += rb.ok; ca += ra.crashed; m++;
    }
    check(`Novice landing ${id}: assisted ${a}/${m} vs without ${b}/${m}`, a >= Math.max(Math.ceil(0.7 * m), 2 * b) && ca <= 1, `crashes with the assist: ${ca}`);
    on += a; off += b; n += m; crashOn += ca;
  }
  summary.landing = { on, off, n, crashOn };
  check(`Novice landings overall: assisted ≥ 2× without (${on}/${n} vs ${off}/${n})`, on >= 2 * Math.max(off, 1) && on >= 0.8 * n);
}

// 5. hands-off "İnişe geç" from awkward starts (the player taps it and lets go)
{
  const cases = [['sf', 'KSFO 28R', 9000, 0, 0, 0], ['sf', 'KOAK 30', 10000, -2000, -40, -100], ['ist', 'LTFM 35R', 8000, 800, 20, 150],
    ['ist', 'LTBA 05', 6000, -600, 0, 0], ['sf', 'KNGZ 24', 5000, 0, 90, 0], ['ist', 'LTFJ 06R', 7000, 1500, 30, 200]];
  for (const id of FIXED) {
    const bad = [];
    for (const [map, rwName, dist, lat, hdgOff, altOff] of cases) {
      const r = landRun({ id, map, rwName, dist, lat, hdgOff, altOff, assist: true, maxT: 480 });
      if (!r.ok || Math.abs(r.td.vs) > 2) bad.push(`${rwName}: ${r.td ? `vs ${r.td.vs.toFixed(2)} rw ${r.td.rw}` : 'no touchdown'} ${r.reason}`);
    }
    check(`Hands-off assisted approach ${id}: every start lands on the runway, sink < 2 m/s`, !bad.length, bad.join('; '));
  }
}

// The parity recorder's unassisted crosswind run releases roll before landing.
// Check the actual player assist separately, including both directions of drift
// and the rollout after the first contact.
for (const [map, rwName] of [['ist', 'LTBA 05'], ['ist', 'LTFM 35R'], ['sf', 'KNGZ 24'], ['sf', 'KSFO 28R']]) {
  for (const offset of [-60, 60]) {
    const windFromDeg = (endOf(map, rwName).course / DEG + offset + 360) % 360;
    const weather = { windFromDeg, windKt: 15, turbulence: 'light', oatDevC: -10, seed: 7 };
    for (const id of ['kaan', 'f35']) {
      const r = landRun({ id, map, rwName, dist: 8000, weather, assist: true, maxT: 480 });
      check(`${id}: assisted landing and rollout in a crosswind at ${rwName} (${offset}°)`,
        r.ok && Math.abs(r.td.vs) < 2, r.reason || r.td?.vs || 'no touchdown');
    }
  }
}

// 6. runway choice: never a departure-only or backup runway, never too short
{
  const ends = landingEnds(RUNWAYS.ist, 1600);
  const names = ends.map((e) => e.name);
  check('Runway choice: İstanbul departure-only (LTFM 09/27) and backup ends (16L/34R, 17R/35L) are never candidates',
    !names.some((n) => /LTFM (09|27)$/.test(n) || BACKUP_RUNWAYS.has(n)) && names.includes('LTFM 35R') && names.includes('LTFJ 06R'), names.join(', '));
  const r = rng(99);
  let bad = 0;
  for (let i = 0; i < 300; i++) {
    const map = i % 2 ? 'ist' : 'sf';
    const x = map === 'sf' ? U(r, -20000, 25000) : U(r, -40000, 40000), z = map === 'sf' ? U(r, -30000, 15000) : U(r, -45000, 30000);
    const e = pickRunway(RUNWAYS[map], x, z, U(r, -Math.PI, Math.PI), { gate: 7000, minLength: 1600 });
    if (!e || !e.landing || BACKUP_RUNWAYS.has(e.name) || e.length - (e.displaced || 0) < 1600) bad++;
  }
  check('Runway choice: 300 random positions pick a landing end, long enough, never a backup runway', bad === 0, `${bad} bad`);
  const sf = landingEnds(RUNWAYS.sf, 1600).map((e) => e.name);
  check('Approach strip: time left in half minutes, then in tens of seconds', approachEta({ stage: 'final', dist: 8600 }, 80) === '≈2 dk'
    && approachEta({ stage: 'final', dist: 2000 }, 70) === '≈50 sn' && approachEta({ stage: 'gate', along: -2000, lateral: 0, gateDist: 7000 }, 90) === '≈4 dk'
    && approachEta({ stage: 'in', along: 5000, lateral: -2000 }, 90) === '≈2 dk' && approachEta({ stage: 'final', dist: 0 }, 0) === '≈20 sn',
  approachEta({ stage: 'gate', along: -2000, lateral: 0, gateDist: 7000 }, 90));
  // … and far beside the runway it is the time the way really takes, whichever way the aircraft points at first
  const secs = (t) => Number(t.replace(/[^\d,]/g, '').replace(',', '.')) * (t.endsWith('dk') ? 60 : 1), off = [];
  for (const [id, bearing, far, heading] of [['a320neo', 0.3, 42000, -0.4], ['b737', 0.3, 42000, -0.4], ['f16', 3, 42000, 5], ['f4', 0.3, 42000, -0.4]]) {
    const e = endOf('sf', 'KSFO 28R'), world = makeWorld('sf', 4), f = model(id), st = { pitch: 0, roll: 0, yaw: 0, throttle: 0.6, brake: 0 }, said = [];
    f.reset({ x: e.x + Math.sin(bearing) * far, z: e.z - Math.cos(bearing) * far, heading, altitude: 1500, speed: 150 }, world, {}); f.setAssist(true); f.step(1 / 30, st, world); f.assist.requestApproach(world);
    let t = 0; for (; t < 1500 && !f.onGround && !f.crashed; t += 1 / 30) { if (f.pendingThrottle != null) { st.throttle = f.pendingThrottle; f.pendingThrottle = null; } f.step(1 / 30, st, world); const a = f.assist.app; if (a && Math.round(t * 30) % 900 === 0 && Math.abs(a.lateral) > 12000) said.push([t, a.stage, approachEta(a, Math.hypot(f.velocity.x, f.velocity.z))]); }
    if (!f.onGround || f.crashed || !said.length) off.push(`${id}: not flown`); for (const [at, stage, text] of said) { const k = secs(text) / (t - at); if (!(k > 0.5 && k < 1.6)) off.push(`${id} ${stage} ${text}, ${((t - at) / 60).toFixed(1)} min flown`); }
  }
  check('Approach strip: far beside the runway too, the time left is the one flown', !off.length, off.slice(0, 5).join('; '));
  // … and from high up it is the height that takes the time: 5,600 m over the runway the panel said 1½ minutes of seven
  const lofty = [];
  for (const [id, far, h] of [['a320neo', 10000, 3000], ['b737', 25000, 7000], ['f16', 10000, 5600], ['nf5', 20000, 8000]]) {
    const e = endOf('sf', 'KSFO 28R'), world = makeWorld('sf', 4), f = model(id), st = { pitch: 0, roll: 0, yaw: 0, throttle: 0.6, brake: 0 }, said = [];
    f.reset({ x: e.x - e.dx * far, z: e.z - e.dz * far, heading: e.course, altitude: h, speed: 130 }, world, {}); f.setAssist(true); f.step(1 / 30, st, world); f.assist.requestApproach(world);
    let t = 0; for (; t < 1500 && !f.onGround && !f.crashed; t += 1 / 30) { if (f.pendingThrottle != null) { st.throttle = f.pendingThrottle; f.pendingThrottle = null; } f.step(1 / 30, st, world); const a = f.assist.app, up = f.position.y - 4; if (a && Math.round(t * 30) % 600 === 0 && up > 1500) said.push([t, a.stage, up, approachEta(a, Math.hypot(f.velocity.x, f.velocity.z), up, SPECS[id].category === 'fighter')]); }
    if (!f.onGround || f.crashed || said.length < 3) lofty.push(`${id}: not flown`); for (const [at, stage, up, text] of said) { const k = secs(text) / (t - at); if (!(k > 0.6 && k < 1.5)) lofty.push(`${id} ${stage} ${up.toFixed(0)} m ${text}, ${((t - at) / 60).toFixed(1)} min flown`); }
  }
  check('Approach strip: from high up too', !lofty.length, lofty.slice(0, 5).join('; '));
  check('Runway choice: short runways (OAK 15/33, 1029 m) are left out for airliners', !sf.some((n) => /KOAK (15|33)$/.test(n)), sf.join(', '));
  // a hill in the end's own way down (as the one before KSFO 01L / 01R): not picked, unless there is no ground to look at
  const hill = endOf('sf', 'KSFO 01L'), high = { getGroundHeight: (x, z) => (Math.hypot(x - hill.x + hill.dx * 5500, z - hill.z + hill.dz * 5500) < 900 ? 350 : 4) };
  const from = [hill.x - hill.dx * 9000, hill.z - hill.dz * 9000, hill.course, { gate: 7000, minLength: 1600 }], onto = (world) => pickRunway(RUNWAYS.sf, ...from.slice(0, 3), { ...from[3], world }).name;
  check('Runway choice: an end with a hill in its way down is not picked, the engine-out glide keeps it', onto() === 'KSFO 01L' && !/KSFO 01/.test(onto(high)) && sf.includes('KSFO 01L'), `${onto()} → ${onto(high)}`);
}

// 7. pulling back too long: no stall, no crash (idle and full power)
{
  for (const id of FIXED) for (const idle of [true, false]) {
    const world = makeWorld('sf', 4);
    const f = model(id), kb = keyboard();
    globalThis.__game = { flight: f };
    f.reset({ x: 0, z: 0, heading: 0, altitude: 900, speed: SPECS[id].spawnSpeed }, world);
    f.setAssist(true);
    kb.input.setAircraft(f.spec); kb.input.setThrottle(idle ? 0 : 1); f.pendingThrottle = null;
    let stalled = 0, minAgl = Infinity, maxAoa = 0;
    kb.down('KeyS');
    for (let t = 0; t < 90; t += DT) {
      kb.input.update(DT); f.step(DT, kb.input.state, world);
      if (f.stalled) stalled++; minAgl = Math.min(minAgl, f.agl); maxAoa = Math.max(maxAoa, f.aoa);
      if (f.crashed) break;
    }
    check(`Pull back held 90 s, ${idle ? 'idle' : 'full power'}, ${id}: no stall, no crash, no height lost`,
      !f.crashed && stalled === 0 && minAgl > 850 && maxAoa < f.lp.alphaStall / DEG, `max AoA ${maxAoa.toFixed(1)}° (stall ${(f.lp.alphaStall / DEG).toFixed(1)}°), min ${minAgl.toFixed(0)} m`);
  }
}

// 8. helicopter: assisted lift-off, a novice's collective, the vertical landing, water
{
  const N = 16;
  let on = 0, off = 0, hover = 0;
  for (let s = 1; s <= N; s++) {
    for (const assist of [true, false]) {
      const world = makeWorld('sf', 4);
      const f = model('uh60'), kb = keyboard();
      globalThis.__game = { flight: f };
      f.reset({ x: 0, z: 0, heading: 0 }, world);
      if (assist) f.setAssist(true);
      kb.input.setAircraft(f.spec);
      const r = rng(s);
      const holdUp = 0.5 + r() * 4, dumpAt = 30 + r() * 20, dumpFor = 1 + r() * 3;
      let nextTap = 5, rel = null, took = false, hovered = false;
      f.on('takeoff', () => { took = true; });
      for (let t = 0; t < 90; t += DT) {
        if (t > 1 && t < 1 + holdUp) kb.down('KeyX'); else kb.up('KeyX');
        if (t > dumpAt && t < dumpAt + dumpFor) kb.down('KeyZ'); else kb.up('KeyZ');
        if (t > nextTap) { const k = ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE'][Math.floor(r() * 6)]; kb.down(k); rel = [k, t + 0.2 + r() * 1.5]; nextTap = t + 1 + r() * 4; }
        if (rel && t > rel[1]) { kb.up(rel[0]); rel = null; }
        kb.input.update(DT); f.step(DT, kb.input.state, world);
        if (f.autopilot.on && f.autopilot.mode === 'hover' && f.agl > 4) hovered = true;
        if (f.crashed) break;
      }
      if (assist) { on += took && !f.crashed; hover += hovered; } else off += took && !f.crashed;
    }
  }
  summary.heli = { on, off, n: N };
  check(`Helicopter novice lift-off: assisted ${on}/${N} vs without ${off}/${N} (take-off, no crash in 90 s)`, on >= Math.max(Math.ceil(0.9 * N), 2 * off));
  check('Helicopter: the assisted lift-off engages the hover hold', hover >= Math.ceil(0.9 * N), `${hover}/${N}`);
  // the lift-off called off with the collective key (Z) at any frame rate (it took 2 % in one frame, which the key only gives under 18 Hz); a thumb
  // that trembles on the slider calls nothing off
  {
    const bad = [];
    for (const hz of [20, 30, 60, 144]) for (const thumb of [false, true]) {
      const world = makeWorld('sf', 4), f = model('uh60'), kb = keyboard(), dt = 1 / hz; globalThis.__game = { flight: f };
      f.reset({ x: 0, z: 0, heading: 0 }, world); f.setAssist(true); kb.input.setAircraft(f.spec);
      let up = 0, off = false, told = 0; f.on('assist', (e) => { if (e.type === 'takeoffPower') told++; });
      for (let i = 0; i < 25 * hz; i++) {
        const t = i * dt;
        if (t > 1 && t < 1.4) kb.down('KeyX'); else kb.up('KeyX');
        if (!thumb && t > 1.6 && t < 2.1) kb.down('KeyZ'); else kb.up('KeyZ');
        kb.input.update(dt);
        if (thumb && t > 1.5 && t < 4) kb.input.state.throttle += (i % 2 ? 1 : -1) * 0.005;
        f.step(dt, kb.input.state, world);
        up = Math.max(up, f.agl); off = off || (t > 2.2 && t < 2.3 && f.assist.phase === 'ground');
      }
      if (thumb ? !(up > 5 && told === 1) : !(up < 1 && off)) bad.push(`${hz} Hz ${thumb ? 'thumb' : 'Z'}: up to ${up.toFixed(1)} m, told ${told} times`);
    }
    check('Helicopter: Z calls the assisted lift-off off at 20, 30, 60 and 144 Hz, a trembling thumb does not', !bad.length, bad.join('; '));
  }
  for (const [alt, kt, water] of [[150, 60, false], [300, 120, false], [100, 40, true]]) {
    const world = makeWorld('sf', 4, water ? () => true : null);
    world.isWater = water ? () => true : () => false;
    const f = model('uh60'), kb = keyboard();
    globalThis.__game = { flight: f };
    f.reset({ x: 0, z: 0, heading: 0, altitude: 4 + alt, speed: kt * KT }, world);
    f.setAssist(true); kb.input.setAircraft(f.spec);
    let td = null;
    f.on('touchdown', (i) => { td = td || i; });
    for (let t = 0; t < 200; t += DT) {
      if (Math.abs(t - 1) < DT / 2) f.assist.requestApproach(world);
      kb.input.update(DT); f.step(DT, kb.input.state, world);
      if (f.crashed || (td && f.onGround && t > 5)) break;
    }
    if (water) check('Helicopter "İnişe geç" over water: hovers, never descends onto it', !f.crashed && !td && f.agl > 5, `agl ${f.agl.toFixed(1)}`);
    else check(`Helicopter "İnişe geç" from ${alt} m at ${kt} kt: slows down and lands vertically`, !f.crashed && td && Math.abs(td.verticalSpeed) < 1.5 && Math.hypot(f.velocity.x, f.velocity.z) < 1, td ? `vs ${td.verticalSpeed.toFixed(2)}` : 'no touchdown');
  }
}

// helicopter over a city block: no vertical descent between buildings
{
  const world = makeWorld('sf', 4);
  world.getObstacleHeight = (x, z) => (Math.abs(x - 20) < 15 && Math.abs(z) < 15 ? 60 : -Infinity);   // a 56 m building 20 m east
  const f = model('uh60'), kb = keyboard();
  globalThis.__game = { flight: f };
  f.reset({ x: 0, z: 0, heading: 0, altitude: 120, speed: 0 }, world);
  f.setAssist(true); kb.input.setAircraft(f.spec);
  let td = null, stage = '';
  f.on('touchdown', (i) => { td = td || i; });
  for (let t = 0; t < 90; t += DT) {
    if (Math.abs(t - 1) < DT / 2) f.assist.requestApproach(world);
    kb.input.update(DT); f.step(DT, kb.input.state, world);
    if (f.assist.app) stage = f.assist.app.stage;
    if (f.crashed || td) break;
  }
  check('Helicopter "İnişe geç" next to a building: holds the hover, no descent between the buildings', !f.crashed && !td && stage === 'blocked' && f.agl > 7, `stage ${stage}, agl ${f.agl.toFixed(1)}`);
}

// helicopter over a hillside: with the button it does not go down where it would roll over, and lands once it is moved onto the flat
{
  const hill = (slope, edge = Infinity) => ({ ...makeWorld('sf', 4), runways: null, getGroundHeight: (x) => 60 + slope * Math.min(x, edge) });
  const land = (world, { how = 'button', move = false, yaw = 0 } = {}) => {
    const f = model('uh60'), st = { pitch: 0, roll: 0, yaw: 0, throttle: 0.5, brake: 0 }, said = []; let stage = '', low = 1e9;
    f.on('assist', (e) => said.push(e.type)); f.reset({ x: 0, z: 0, heading: yaw, altitude: 60 + 25, speed: 0 }, world, {}); f.setAssist(true); if (!f.autopilot.on) f.command('autopilot');
    for (let i = 0; i < 80 * 30 && !f.crashed && !f.onGround; i++) {
      if (f.pendingThrottle != null) { st.throttle = f.pendingThrottle; f.pendingThrottle = null; }
      if (i === 30 && how === 'button') f.assist.requestApproach(world);
      if (i > 30 && how === 'lever') st.throttle = Math.max(0, st.throttle - 0.004);
      st.roll = move && i > 600 && f.position.x < 75 ? 0.5 : 0;   // (heading north: a roll to the right goes east, up the hill onto its flat top)
      f.step(1 / 30, st, world); if (f.assist.app) stage = f.assist.app.stage; low = Math.min(low, f.agl);
    }
    for (let i = 0; i < 120 && f.onGround && !f.crashed; i++) f.step(1 / 30, st, world);
    return { f, said, stage, low, say: `${f.crashed ? f.crashReason : f.onGround ? 'down' : stage} (low ${low.toFixed(1)} m)` };
  };
  const steep = [0, 1, 2, 3].flatMap((k) => [0.3, 0.45].map((s) => land(hill(s), { yaw: k * Math.PI / 2 })));
  check('Helicopter "İnişe geç" over a steep hillside: holds the hover and says so', steep.every((r) => !r.f.crashed && !r.f.onGround && r.stage === 'blocked' && r.low > 6 && r.said.includes('obstacle')), steep.map((r) => r.say).join('; '));
  const gentle = [0, 1, 2, 3].map((k) => land(hill(0.15), { yaw: k * Math.PI / 2 })), top = land(hill(0.3, 40), { move: true });
  check('… lands on a gentle one, and on the flat top it is moved to', [...gentle, top].every((r) => r.f.onGround && !r.f.crashed) && top.said.includes('obstacle'), [...gentle, top].map((r) => r.say).join('; '));
  // down there it stands: the wheel brakes are held (30 of 90 rolled away and over within 40 s); the lever up lets them go
  const stays = [0, 1, 2, 3].map((k) => { const world = hill(0.15), { f } = land(world, { yaw: k * Math.PI / 2 }), st = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0 }, x = f.position.x, z = f.position.z;
    const run = (secs, lever) => { for (let i = 0; i < secs * 30 && !f.crashed; i++) { if (f.pendingThrottle != null) { st.throttle = f.pendingThrottle; f.pendingThrottle = null; } if (lever) st.throttle = Math.min(1, st.throttle + 0.35 / 30); f.step(1 / 30, st, world); if (lever && !f.onGround && f.agl > 3) break; } };
    run(40); const slid = Math.hypot(f.position.x - x, f.position.z - z), held = f.brakes; run(20, true); return { ok: !f.crashed && slid < 12 && held === 1 && f.agl > 3 && !f.brakes, say: `${slid.toFixed(1)} m, brakes ${held}, then ${f.crashed ? f.crashReason : `${f.agl.toFixed(1)} m up`}` }; });
  check('… and stands there, the wheel brakes held, until the lever comes up', stays.every((r) => r.ok), stays.map((r) => r.say).join('; '));
  // the lever up and down again before it lifts off: held as before (it rolled 900 m down the hill in 30 s)
  const again = [0, 1, 2, 3].map((k) => { const world = hill(0.15), { f } = land(world, { yaw: k * Math.PI / 2 }), st = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0 }; let lifted = false;
    const run = (secs, to) => { for (let i = 0; i < secs * 30 && !f.crashed; i++) { if (f.pendingThrottle != null) { st.throttle = f.pendingThrottle; f.pendingThrottle = null; } st.throttle += Math.max(-0.02, Math.min(0.012, to - st.throttle)); f.step(1 / 30, st, world); lifted ||= f.assist.phase === 'lift'; if (!f.onGround) return; } };
    run(5, 0); run(0.7, 0.25); const x = f.position.x, z = f.position.z; run(30, 0); const slid = Math.hypot(f.position.x - x, f.position.z - z); return { ok: lifted && f.onGround && !f.crashed && slid < 12, say: `${lifted ? '' : 'no lift, '}${f.crashed ? f.crashReason : f.onGround ? '' : 'in the air, '}${slid.toFixed(1)} m` }; });
  check('… the lever up and down again without lifting off: it still stands there', again.every((r) => r.ok), again.map((r) => r.say).join('; '));
  const lever = land(hill(0.26), { how: 'lever' });
  check('… who lets the lever down on it is not held up', lever.low < 2 && !lever.said.includes('obstacle'), lever.say);
}

// 10. regressions (bug hunt 2026-09-27): an airborne reset, a touch-and-go after an assisted landing, the ✕ on a final
// with the gear down, a helicopter with a route, the assist switched off during a helicopter's coupled descent
{
  const { createRoute } = await import('../src/nav/route.js');
  // an airborne reset (R, a crash reset, "Son yaklaşmaya git") goes on from the present flight, not a lift-off
  for (const id of ['a320neo', 'f16']) {
    const rw = endOf('sf', 'KSFO 28L'), world = makeWorld('sf', rw.elevation), dist = 6000;
    const start = { x: rw.x - rw.dx * dist, z: rw.z - rw.dz * dist, heading: rw.course, altitude: rw.elevation + (dist + 300) * Math.tan(3 * DEG) };
    const f = model(id); globalThis.__game = { flight: f };
    f.reset({ ...start, speed: f.spec.spawnSpeed }, world);
    f.setAssist(true);
    f.reset({ ...start, speed: f.spec.spawnSpeed }, world);
    check(`Airborne reset ${id}: flight phase, no take-off climb-out`, f.assist.phase !== 'ground' && !f.assist.climbout, `${f.assist.phase} climbout ${f.assist.climbout}`);
  }
  // touch-and-go after an assisted landing: the landed approach ends, wings level, a climb-out, no speedbrake
  {
    const rw = endOf('sf', 'KSFO 28R'), world = makeWorld('sf', rw.elevation), dist = 9000;
    const f = model('a320neo'), kb = keyboard(); globalThis.__game = { flight: f };
    f.reset({ x: rw.x - rw.dx * dist, z: rw.z - rw.dz * dist, heading: rw.course, altitude: rw.elevation + (dist + 300) * Math.tan(3 * DEG), speed: 200 * KT }, world, { approach: false, gearDown: false, flapIndex: 0 });
    f.setAssist(true); kb.input.setAircraft(f.spec);
    kb.input.setThrottle(f.pendingThrottle ?? 0.5); f.pendingThrottle = null;
    let td = null, goT = null, lift = null, maxBank = 0, sb = false;
    for (let t = 0; t < 260; t += DT) {
      if (Math.abs(t - 1) < DT / 2) f.assist.requestApproach(world);
      if (f.onGround && td == null && t > 5) td = t;
      if (td != null && goT == null && t > td + 1.5) { goT = t; kb.input.setThrottle(1); }
      if (goT != null && lift == null && !f.onGround && f.agl > 5) lift = t;
      if (lift != null) { maxBank = Math.max(maxBank, Math.abs(f.ad.phi / DEG)); sb = sb || f.sys.speedbrakeCmd; }
      kb.input.update(DT); f.step(DT, kb.input.state, world);
      if (f.crashed || (lift != null && t > lift + 40)) break;
    }
    check('Touch-and-go after an assisted landing: the approach ends, wings level, climbs, no speedbrake', lift != null && !f.crashed && !f.assist.app && maxBank < 5 && !sb && f.agl > 150,
      `lift-off ${lift != null}, app ${f.assist.app ? f.assist.app.stage : 'none'}, max bank ${maxBank.toFixed(0)}°, speedbrake ${sb}, agl ${f.agl.toFixed(0)} m`);
  }
  // pressed 110 km away and more, abeam of the runway: straight there. The way in and the way out took turns every 10 km (60° left, 60° right, on
  // the way from İstanbul to Ankara 18 times); from before and behind there is one bend, onto the final
  {
    const rw = endOf('sf', 'KSFO 28R'), world = makeWorld('sf', rw.elevation), bad = [];
    for (const [id, own] of [['a320neo', true], ['a320neo', false], ['f16', false]]) for (const deg of [0, 60, 90, 120, 180, 270]) {
      const f = model(id), at = rw.course + deg * DEG, D = 110000, dt = 1 / 30, st = { pitch: 0, roll: 0, yaw: 0, throttle: 0.6, brake: 0 };
      f.reset({ x: rw.x + Math.sin(at) * D, z: rw.z - Math.cos(at) * D, heading: at + Math.PI, altitude: 5500, speed: 170 }, world, { approach: false, gearDown: false, flapIndex: 0 });
      f.setAssist(true); const step = () => { f.step(dt, st, world); if (f.pendingThrottle != null) { st.throttle = f.pendingThrottle; f.pendingThrottle = null; } };
      for (let i = 0; i < 15; i++) step();
      f.assist.requestApproach(own ? world : { ...world, runways: { airports: [world.runways.airports.find((a) => a.icao === 'KSFO')] } }, own ? ['KSFO 28R', 'KSFO 10L'] : null); step();
      let swings = 0, dir = 0, ref = null, way = 0, t = 0;
      for (; t < 1500 && !f.crashed && f.assist.app && f.assist.app.dist > 25000; t += dt) {
        step(); way += f.groundSpeed * dt; const h = Math.atan2(f.velocity.x, -f.velocity.z); ref ??= h;
        const d = Math.atan2(Math.sin(h - ref), Math.cos(h - ref)); if (Math.abs(d) > 20 * DEG) { swings += dir && Math.sign(d) !== dir ? 1 : 0; dir = Math.sign(d); ref = h; } else if (Math.sign(d) === dir) ref = h;
      }
      const out = f.sys.gearHandleDown || f.sys.flapIndex > 0;   // (an airliner was slow with its flaps out from 63 km on)
      if (f.crashed || !f.assist.app || f.assist.app.dist > 25000 || way < 50000 || swings > 1 || way > 1.35 * 85000 || out) bad.push(`${id}${own ? ', a mission\'s field,' : ''} from ${deg}°: ${out ? 'gear or flaps out, ' : ''}${swings} swings, ${(way / 1000).toFixed(0)} km in ${t.toFixed(0)} s${f.crashed ? ', ' + f.crashReason : ''}`);
    }
    check('"İnişe geç" pressed 110 km away, from six sides (A320, to a mission\'s own field too, F-16): the course does not swing on the way there, the gear and the flaps stay in', !bad.length, bad.join('; '));
  }
  // … and from there, from 14 to 80 km beside the runway, before and behind it, onto the final before the gate: once in, no turn away and round again
  // (turned in too early it met the final 3 km out or behind the runway; on a line that moved in with the speed it turned to and fro)
  {
    const rw = endOf('sf', 'KOAK 30'), world = makeWorld('sf', rw.elevation), bad = [];
    for (const [id, D, al, q, kt] of [['b737', 80000, -4000, 1, 270], ['f16', 80000, -4000, 1, 270], ['a320neo', 20000, -4000, 1, 170], ['a320neo', 25000, -15000, 3, 250], ['a320neo', 33000, 4000, 3, 250], ['f16', 28000, -4000, 1, 300], ['f16', 20000, 4000, 0, 300], ['nf5', 14000, 4000, 2, 250]]) {
      const f = model(id), dt = 1 / 30, st = { pitch: 0, roll: 0, yaw: 0, throttle: 0.6, brake: 0 };
      f.reset({ x: rw.x - rw.dz * D - rw.dx * al, z: rw.z + rw.dx * D - rw.dz * al, heading: rw.course + q * Math.PI / 2, altitude: 1500, speed: kt * KT }, world, { approach: false, gearDown: false, flapIndex: 0 });
      f.setAssist(true); f.step(dt, st, world); f.assist.requestApproach(world, ['KOAK 30']);
      let t = 0, away = 0, was = '', join = 0;
      for (; t < 1500 && !f.crashed && !f.onGround; t += dt) {
        if (f.pendingThrottle != null) { st.throttle = f.pendingThrottle; f.pendingThrottle = null; }
        f.step(dt, st, world); const a = f.assist.app; if (a && a.stage !== was) { if (a.stage === 'out' && (was === 'in' || was === 'final')) away++; if (a.stage === 'final') join ||= a.along; was = a.stage; }
      }
      if (f.crashed || !f.onGround || away || join < 3000) bad.push(`${id} ${D / 1000} km beside, ${al / 1000} km before: ${away} turns away, final at ${(join / 1000).toFixed(1)} km, ${(t / 60).toFixed(1)} min${f.crashed ? ', ' + f.crashReason : ''}`);
    }
    check('"İnişe geç" pressed 14 to 80 km beside the runway, before and behind it: in once, onto the final before the gate and down', !bad.length, bad.join('; '));
  }
  // take-off power and the nose pulled up on the final ("tam güç, burun yukarı"), or the gear raised: a go-around. The approach ends (it went on down
  // the glide path at full power, onto the runway, and lowered the gear again), it climbs, the gear stays up. The lever alone lands on: beginners
  // who find the approach slow tap it up to its end (the novices of part 4 do)
  {
    const bad = [];
    for (const id of FIXED) for (const h of [120, 30, 12]) for (const how of SPECS[id].category === 'fighter' ? ['pull', 'gear'] : ['pull', 'gear', 'lever']) {
      const rw = endOf('sf', 'KSFO 28R'), world = makeWorld('sf', rw.elevation), dist = 4000, f = model(id), kb = keyboard(); globalThis.__game = { flight: f };
      f.reset({ x: rw.x - rw.dx * dist, z: rw.z - rw.dz * dist, heading: rw.course, altitude: rw.elevation + (dist + 300) * Math.tan(3 * DEG) }, world, { approach: true });
      f.setAssist(true); kb.input.setAircraft(f.spec); kb.input.setThrottle(f.pendingThrottle ?? 0.5); f.pendingThrottle = null;
      let go = null, touch = null, again = false, up = false;
      for (let t = 0; t < 130 && !(go != null && t > go + 40) && !f.crashed && touch == null; t += DT) {
        if (Math.abs(t - 1) < DT / 2) f.assist.requestApproach(world);
        if (go == null && f.assist.app?.stage === 'final' && f.agl < h) { go = t; kb.input.setThrottle(how === 'pull' ? f.spec.abDetent ?? 1 : 1); if (how === 'gear' && f.sys.gearHandleDown) f.command('gear'); }
        if (how === 'pull' && go != null && t < go + 3) kb.down('KeyS'); else kb.up('KeyS');
        if (how === 'pull' && go != null && !up && f.agl > h + 20) { up = true; if (f.sys.gearHandleDown) f.command('gear'); }
        kb.input.update(DT); f.step(DT, kb.input.state, world);
        if (go != null && f.onGround) touch = t; if (go != null && t > go + 6) again = again || !!f.assist.app || ((up || how === 'gear') && f.sys.gearHandleDown);
      }
      if (go == null || f.crashed || (how === 'lever' ? !(touch && f.assist.app) : touch != null || again || f.agl < 200)) bad.push(`${id} from ${h} m, ${how}: ${go == null ? 'no final' : f.crashed ? f.crashReason : touch ? 'touched' : again ? 'approach or gear again' : `${f.agl.toFixed(0)} m`}`);
    }
    check(`Go-around on the final (${FIXED.length} types, from 120, 30 and 12 m; power and the nose up, or the gear raised): no touch, no approach and no gear again; the lever alone lands on`, !bad.length, bad.join('; '));
  }
  // an airliner touching down with the lever still up, where the automatic thrust left it: the autobrake and the ground spoilers were switched off within
  // that frame in most landings (400 m more for the B737, 700 m for the A320), at 30 and at 60 frames a second
  {
    const roll = (id, lever, hz, shift, { hyd = null, press = null, after = 0 } = {}) => {
      const rw = endOf('sf', 'KSFO 28R'), world = makeWorld('sf', rw.elevation), dist = 4000 + shift, f = model(id), st = { pitch: 0, roll: 0, yaw: 0, throttle: lever, brake: 0 };
      f.reset({ x: rw.x - rw.dx * dist, z: rw.z - rw.dz * dist, heading: rw.course, altitude: rw.elevation + (dist + 300) * Math.tan(3 * DEG) }, world, { approach: true }); f.pendingThrottle = null;
      f.setAssist(true); st.throttle += 0.02; f.step(1 / hz, st, world); st.throttle = lever; f.step(1 / hz, st, world); f.assist.requestApproach(world);   // (the lever moved: the reset's own counts until then)
      if (hyd) f.failures.inject('hydraulic', { systems: hyd });
      let down = 0, s = 0, brake = false, spoil = 0;
      for (let t = 0; t < 200 && !f.crashed && !(down && f.groundSpeed < 1); t += 1 / hz) {
        if (f.pendingThrottle != null) { st.throttle = f.pendingThrottle; f.pendingThrottle = null; }
        if (press) st.brake = down && t >= down + press[0] && t < down + press[1] ? 1 : 0;
        f.step(1 / hz, st, world); if (f.onGround) { down ||= t; s += f.groundSpeed / hz; if (t > down + 2 && f.groundSpeed > 30) { brake ||= !!f.autobrake; spoil = Math.max(spoil, f.spoilers ?? 1); } }
      }
      const stop = !f.crashed && down && f.groundSpeed < 1; let moved = 0; st.brake = press && press[1] > 200 ? 1 : 0;
      for (let t = 0; t < after; t += 1 / hz) { if (f.pendingThrottle != null) { st.throttle = f.pendingThrottle; f.pendingThrottle = null; } if (t > 1) st.brake = 0; f.step(1 / hz, st, world); if (t > 2) moved += f.groundSpeed / hz; }
      return { s, stop, brake, spoil, moved, ok: !f.crashed && down && f.groundSpeed < 1 && brake && spoil > 0.5 };
    };
    const bad = [], say = [];
    for (const id of ['a320neo', 'b737']) {
      const ref = roll(id, 0.1, 60, 0), best = ref.s; if (!ref.ok) bad.push(`${id} lever down: no autobrake or spoilers`);
      for (const lever of [0.26, 0.9]) for (const hz of [30, 60]) for (const shift of [0, 7, 13]) { const r = roll(id, lever, hz, shift); if (!r.ok || r.s > best * 1.08) bad.push(`${id} lever ${lever}, ${hz} Hz, ${shift} m: ${r.s.toFixed(0)} m, not ${best.toFixed(0)}`); }
      say.push(`${id} ${best.toFixed(0)} m`);
    }
    check('An airliner landed by "İnişe geç" with the lever still up keeps its autobrake and ground spoilers: it stops where it does with the lever down', !bad.length, bad.join('; ') || say.join(', '));
    // a short press of the brakes within the first second: the autobrake is the player's to switch off, wherever the lever was; the wheel brakes stop it
    const short = ['a320neo', 'b737'].flatMap((id) => [0.1, 0.9].flatMap((lever) => [30, 60].map((hz) => { const r = roll(id, lever, hz, 0, { press: [0.2, 0.6] }); return { ok: r.stop && !r.brake && r.s < 2200, say: `${id} lever ${lever}, ${hz} Hz: ${r.brake ? 'autobrake on' : 'off'}, ${r.s.toFixed(0)} m` }; })));
    check('… a short press of the brakes just after the touchdown switches the autobrake off, and it still stops', short.every((r) => r.ok), short.map((r) => r.say).join('; '));
    // the brakes already held when the wheels touch: the spoilers come up all the same
    const held = ['a320neo', 'b737'].flatMap((id) => [0.4, 0.9].map((lever) => { const r = roll(id, lever, 60, 0, { press: [-3, 2] }); return { ok: r.stop && r.spoil > 0.5, say: `${id} lever ${lever}: spoilers ${r.spoil.toFixed(1)}, ${r.s.toFixed(0)} m` }; }));
    check('… and brakes held through the touchdown leave it its ground spoilers', held.every((r) => r.ok), held.map((r) => r.say).join('; '));
    // stopped, it stays: the model releases the parking brake when a brake pedal is let go, the assist's own as well (a fighter was at 17 m/s a minute later)
    const rest = Object.keys(SPECS).filter((id) => id !== 'uh60').flatMap((id) => [null, [0.2, 0.6], [2, 400]].map((press) => ({ id, press, r: roll(id, 0.1, 60, 0, { press, after: 20 }) })));
    const off = rest.filter((x) => !x.r.stop || x.r.moved > 0.5);
    check('Stopped after "İnişe geç" every aircraft stays where it is for 20 s: brakes untouched, pressed for a moment, held to the end and let go', rest.length >= 24 && !off.length, off.map((x) => `${x.id} ${x.press || 'no brakes'}: ${x.r.moved.toFixed(0)} m on`).join('; '));
    // the hydraulic system of the autobrake lost: the switch stays armed and brakes nothing; the assist does (4.9 to 8 km before)
    const dry = [['a320neo', 'G'], ['b737', 'B']].flatMap(([id, hyd]) => [0.1, 0.9].map((lever) => { const r = roll(id, lever, 60, 0, { hyd }); return { ok: r.stop && r.s < 2200, say: `${id} without ${hyd}, lever ${lever}: ${r.s.toFixed(0)} m` }; }));
    check('… and without the hydraulic system of the autobrake the wheel brakes stop it', dry.every((r) => r.ok), dry.map((r) => r.say).join('; '));
  }
  // the lever still where the assisted take-off put it, the automatic thrust flying the approach: a pull at the beginning of the final is no
  // go-around (one landing in eight was left); pushed on to its end and pulled, it is one
  {
    const bad = [];
    for (const id of FIXED) for (const push of [false, true]) {
      const rw = endOf('sf', 'KSFO 28R'), world = makeWorld('sf', rw.elevation), dist = 6000, f = model(id), kb = keyboard(); globalThis.__game = { flight: f };
      f.reset({ x: rw.x - rw.dx * dist, z: rw.z - rw.dz * dist, heading: rw.course, altitude: rw.elevation + (dist + 300) * Math.tan(3 * DEG) }, world, { approach: true });
      f.setAssist(true); kb.input.setAircraft(f.spec); f.pendingThrottle = null; const to = f.assist.toPower;
      if (push && to > 0.94) { f.dispose?.(); continue; }
      kb.input.setThrottle(to); let final = null, left = null, td = null;
      f.on('touchdown', (i) => { td ??= i.onRunway; });
      for (let t = 0; t < 150 && !f.crashed && !(td && f.groundSpeed < 20) && !(left != null && t > left + 20); t += DT) {
        if (Math.abs(t - 1) < DT / 2) f.assist.requestApproach(world);
        if (f.assist.app?.stage === 'final') final ??= t; if (final != null && left == null && td == null && !f.assist.app) left = t;
        if (push && final != null && t > final + 3 && t < final + 3.1) kb.input.setThrottle(1);
        const from = final + (push ? 3 : 0.7); if (final != null && t > from && t < from + (push ? 4 : 1.3)) kb.down('KeyS'); else kb.up('KeyS');
        kb.input.update(DT); f.step(DT, kb.input.state, world);
      }
      if (f.crashed || final == null || (push ? left == null || td != null : left != null || !td)) bad.push(`${id}, ${push ? 'pushed on' : 'lever left alone'}: final ${final?.toFixed(0)}, approach left ${left?.toFixed(0)}, down ${td} ${f.crashReason || ''}`);
    }
    check('The lever left at take-off power, a pull at the beginning of the final: the approach goes on and lands (8 types); pushed on to its end and pulled it is a go-around', !bad.length, bad.join('; '));
  }
  // the autopilot switched on during an approach, high up: at its own height and speed, so the speedbrake comes in, and no gear and no flaps go down
  {
    const bad = [];
    for (const id of ['a320neo', 'b737', 'f16']) {
      const rw = endOf('sf', 'KSFO 28R'), world = makeWorld('sf', rw.elevation), dist = 14000, f = model(id), kb = keyboard(); globalThis.__game = { flight: f };
      f.reset({ x: rw.x - rw.dx * dist, z: rw.z - rw.dz * dist, heading: rw.course, altitude: 2600, speed: 300 * KT }, world, { approach: false, gearDown: false, flapIndex: 0 });
      f.setAssist(true); kb.input.setAircraft(f.spec); kb.input.setThrottle(f.pendingThrottle ?? 0.5); f.pendingThrottle = null;
      let braked = false, on = null, brake = 0, conf = false, was = null;
      for (let t = 0; t < 120 && !f.crashed; t += DT) {
        if (Math.abs(t - 1) < DT / 2) f.assist.requestApproach(world);
        if (on == null && f.sys.speedbrakeCmd) { braked = true; f.command('autopilot'); if (f.autopilot.on) { on = t; was = [f.sys.gearHandleDown, f.sys.flapIndex]; } }
        kb.input.update(DT); f.step(DT, kb.input.state, world);
        if (on != null && t > on + 0.5) { brake += f.sys.speedbrakeCmd ? DT : 0; conf = conf || f.sys.gearHandleDown !== was[0] || f.sys.flapIndex !== was[1]; }
      }
      if (!braked || on == null || f.crashed || brake > 0 || conf) bad.push(`${id}: speedbrake first ${braked}, autopilot ${on != null}, brake out ${brake.toFixed(0)} s, gear or flaps moved ${conf}`);
    }
    check('The autopilot switched on high up during an approach: the speedbrake comes in, the gear and the flaps stay as they are', !bad.length, bad.join('; '));
  }
  // the gear let down by hand after a failure cannot come up again: too fast with it the nose is held up, the gear is not called up over and over
  {
    const bad = [];
    for (const id of ['a320neo', 'b737', 'f16', 'f22']) {
      const world = makeWorld('sf', 4), f = model(id), inp = { pitch: 0, roll: 0, yaw: 0, throttle: 1, brake: 0 }; globalThis.__game = { flight: f };
      let up = 0, top = 0;
      f.reset({ x: 0, z: 0, heading: 0, altitude: 3000, speed: 200 * KT }, world, { approach: false, gearDown: false, flapIndex: 0 });
      f.setAssist(true); f.on('assist', (e) => { if (e.type === 'gear' && !e.down) up++; });
      f.failures.inject('gear', {}); f.command('gearAlternate');
      for (let t = 0; t < 150 && !f.crashed; t += DT) {
        inp.pitch = t > 40 ? -0.25 : 0; f.pendingThrottle = null; inp.throttle = 1;
        f.step(DT, inp, world); if (t > 45) top = Math.max(top, f.ias / KT);
      }
      const vle = f.spec.limits.vle / KT;
      if (f.crashed || !f.gearHandleDown || up > 0 || top > vle + 15) bad.push(`${id}: ${f.crashed ? f.crashReason : ''} gear down ${f.gearHandleDown}, called up ${up} times, ${top.toFixed(0)} kt (limit ${vle.toFixed(0)})`);
    }
    check('The gear let down by hand after a failure: held under its speed limit, not called up', !bad.length, bad.join('; '));
  }
  // the ✕ ("İnişi bırak") on a final with the gear down stays cancelled
  {
    const rw = endOf('sf', 'KSFO 28R'), world = makeWorld('sf', rw.elevation), dist = 9000;
    const f = model('a320neo'), kb = keyboard(); globalThis.__game = { flight: f };
    f.reset({ x: rw.x - rw.dx * dist, z: rw.z - rw.dz * dist, heading: rw.course, altitude: rw.elevation + (dist + 300) * Math.tan(3 * DEG), speed: 200 * KT }, world, { approach: false, gearDown: false, flapIndex: 0 });
    f.setAssist(true); kb.input.setAircraft(f.spec);
    kb.input.setThrottle(f.pendingThrottle ?? 0.5); f.pendingThrottle = null;
    let cancelled = -1, again = false;
    for (let t = 0; t < 20; t += DT) {
      if (Math.abs(t - 1) < DT / 2) f.assist.requestApproach(world);
      if (cancelled < 0 && f.assist.app && f.sys.gearHandleDown && t > 5) { cancelled = t; f.assist.cancelApproach(); }
      kb.input.update(DT); f.step(DT, kb.input.state, world);
      if (cancelled >= 0 && f.assist.app) again = true;
    }
    check('"İnişi bırak" (✕) with the gear down: the gear rule does not start the approach again', cancelled > 0 && !again, `cancelled at ${cancelled.toFixed(1)} s, again ${again}`);
  }
  // helicopter with a route on the map: "İnişe geç" slows down and lands (the route's speed held it at cruise)
  {
    const world = makeWorld('sf', 4);
    const f = model('uh60'), kb = keyboard(); globalThis.__game = { flight: f };
    f.reset({ x: 0, z: 0, heading: 0, altitude: 204, speed: 80 * KT }, world);
    const route = createRoute(); route.add(0, -8000); route.add(6000, -16000); route.add(12000, -8000);
    f.setRoute(route);
    f.setAssist(true); kb.input.setAircraft(f.spec);
    let td = false; f.on('touchdown', () => { td = true; });
    for (let t = 0; t < 150; t += DT) {
      if (Math.abs(t - 1) < DT / 2) f.assist.requestApproach(world);
      kb.input.update(DT); f.step(DT, kb.input.state, world);
      if (f.crashed || td) break;
    }
    check('Helicopter "İnişe geç" with a route on the map: slows down and lands', td && !f.crashed, `touchdown ${td}, ${(Math.hypot(f.velocity.x, f.velocity.z) / KT).toFixed(0)} kt, agl ${f.agl.toFixed(0)} m`);
  }
  // helicopter: the assist switched off during the coupled descent: the hold keeps the height, no landing by itself
  {
    const world = makeWorld('sf', 4);
    const f = model('uh60'), kb = keyboard(); globalThis.__game = { flight: f };
    f.reset({ x: 0, z: 0, heading: 0, altitude: 154, speed: 60 * KT }, world);
    f.setAssist(true); kb.input.setAircraft(f.spec);
    let td = false, off = -1; f.on('touchdown', () => { td = true; });
    for (let t = 0; t < 120; t += DT) {
      if (Math.abs(t - 1) < DT / 2) f.assist.requestApproach(world);
      if (off < 0 && f.assist.app && f.assist.app.stage === 'descend' && f.agl < 60) { off = t; f.setAssist(false); }
      kb.input.update(DT); f.step(DT, kb.input.state, world);
      if (f.crashed || td) break;
    }
    check('Helicopter: assist off during the coupled descent → the hold keeps the height (no landing on its own)', off > 0 && !td && !f.crashed && f.agl > 20, `off at ${off.toFixed(1)} s, touchdown ${td}, agl ${f.agl.toFixed(0)} m`);
  }
}

// 11. the "DESTEKLİ UÇUŞ" chip: off in two steps with a timeout, on in one tap; one write per player action
{
  let clock = 0;
  const writes = [], events = [];
  const mk = () => createAssistChipFlow({ patch: (p) => writes.push(JSON.stringify(p)), track: (d) => events.push(`${d.st}${d.via ? ':' + d.via : ''}`), now: () => clock });
  // a brush: one tap asks, nothing is written; the question runs out after 4 s
  let fl = mk();
  fl.tap(true); clock += 3.9; fl.tick();
  const stillAsking = fl.state === 'ask';
  clock += 0.2; fl.tick();
  check('Chip (on): a tap only asks ("Destekli uçuşu kapat?"); after 4 s the question closes by itself, nothing written',
    stillAsking && fl.state === 'idle' && !writes.length && events.join() === 'chip,keep:timeout', events.join());
  // a double tap is not a yes: the second tap closes the question; Kapat within 0.3 s of the question is ignored
  events.length = 0; fl = mk();
  fl.tap(true); fl.tap(true);
  const dbl = fl.state === 'idle';
  fl.tap(true); clock += 0.1; const early = fl.confirm();
  check('Chip (on): a double tap or a Kapat within 0.3 s of the question does not turn it off', dbl && !early && !writes.length && fl.state === 'ask', events.join());
  // Vazgeç keeps it
  events.length = 0; fl.cancel('cancel');
  check('Chip (on): Vazgeç keeps it (st=keep via=cancel)', fl.state === 'idle' && !writes.length && events.join() === 'keep:cancel', events.join());
  // Kapat: exactly one write, assist false; a second click right after (the off chip under the pointer) changes nothing
  events.length = 0;
  fl.tap(true); clock += 1; const yes = fl.confirm();
  fl.confirm(); clock += 0.2; const quick = fl.tap(false);
  check('Chip (on): Kapat writes { assist: false } once (st=chip, st=off via=chip); a click within 0.8 s after it does not undo it',
    yes && !quick && writes.length === 1 && writes[0] === '{"assist":false}' && fl.state === 'idle' && events.join() === 'chip,off:chip', `${writes.join()} ${events.join()}`);
  // off → on: one tap, one write of true (st=on via=chip); a quick second tap does not open the question at once
  events.length = 0; writes.length = 0;
  clock += 5; const on1 = fl.tap(false); clock += 0.3; const again = fl.tap(true);
  clock += 1; const ask2 = fl.tap(true);
  check('Chip (off): one tap turns it on, { assist: true } written once (st=on via=chip); a double tap does not ask to turn it off again',
    on1 === 'on' && again === '' && ask2 === 'ask' && writes.length === 1 && writes[0] === '{"assist":true}' && events.join() === 'on:chip,chip', `${writes.join()} ${events.join()}`);
  // nothing but a tap writes: time passing, the question's timeout, a cancel never write
  writes.length = 0;
  for (let i = 0; i < 100; i++) { clock += 0.5; fl.tick(); fl.cancel('hide'); }
  check('Chip: time, timeouts and cancels never write the setting (on or off)', !writes.length, writes.join());

  // with the real settings module: the chip's writes are Ayarlar's switch; they survive a reload and other changes, and
  // assist: true is written only by the off → on tap
  const mem = {}, all = [];
  const prevLS = globalThis.localStorage;
  globalThis.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); all.push(String(v)); }, removeItem: (k) => { delete mem[k]; } };
  try {
    const S = await import('../src/core/settings.js');
    mem['gokyuzu.settings'] = JSON.stringify({ quality: 'low', volumes: { master: 0.6 }, assist: true, assistChosen: true });   // a player who switched it on
    const before = S.storedSettings().assist;
    clock = 100;
    let onTaps = 0;
    const real = createAssistChipFlow({ patch: (p) => S.patchSettings(p), now: () => clock });
    const tapReal = () => { const on = S.storedSettings().assist === true; if (!on) onTaps++; return real.tap(on); };
    tapReal(); clock += 1; real.confirm();
    const afterOff = S.storedSettings().assist, kept = JSON.parse(mem['gokyuzu.settings']);
    S.patchSettings({ muted: true });
    const offAfterOther = S.storedSettings().assist;
    clock += 3; tapReal();
    const afterOn = S.storedSettings().assist;
    clock += 3; tapReal(); clock += 1; real.confirm();
    const trues = all.filter((v) => /"assist":true/.test(v)).length;
    check('Chip + settings module: on → off → on → off through patchSettings, other keys kept, off survives other changes, true written once per off → on tap',
      before === true && afterOff === false && kept.quality === 'low' && kept.volumes.master === 0.6 && offAfterOther === false && afterOn === true
        && S.storedSettings().assist === false && onTaps === 1 && trues === 1,
      `writes ${all.length}: ${all.map((v) => JSON.parse(v).assist).join(',')}`);
  } finally { globalThis.localStorage = prevLS; }

  // the flight hands over cleanly when it goes off (the settings event → flight.setAssist(false)): a turn onto the
  // final, on the glide path, short final, the flare, the take-off roll — no crash, no jolt, no thrust jump
  const rw = endOf('sf', 'KSFO 28R'), world = makeWorld('sf', rw.elevation);
  const bad = [];
  for (const id of FIXED) for (const moment of ['turn', 'final', 'short', 'flare', 'roll']) {
    const f = model(id), kb = keyboard();
    globalThis.__game = { flight: f };
    const ground = moment === 'roll';
    if (ground) f.reset({ x: rw.px + rw.dx * 60, z: rw.pz + rw.dz * 60, heading: rw.course }, world);
    else {
      const d = 9000, lat = moment === 'turn' ? 2500 : 0;
      f.reset({ x: rw.x - rw.dx * d - rw.dz * lat, z: rw.z - rw.dz * d + rw.dx * lat, heading: rw.course + (moment === 'turn' ? 70 * DEG : 0),
        altitude: rw.elevation + (d + 300) * Math.tan(3 * DEG), speed: 200 * KT }, world, { approach: false, gearDown: false, flapIndex: 0 });
    }
    f.setAssist(true); kb.input.setAircraft(f.spec); kb.input.setThrottle(f.pendingThrottle ?? 0); f.pendingThrottle = null;
    let t = 0, offAt = null, n = 0, q = 0, dThr = 0, thr0 = 0;
    for (let i = 0; i < 360 / DT; i++) {
      if (i === 30) { if (ground) kb.input.setThrottle(0.3); else f.assist.requestApproach(world); }
      const a = f.assist.app;
      const at = { turn: a && Math.abs(f.roll) > 15, final: a && a.stage === 'final' && f.agl < 250 && f.agl > 150, short: a && a.stage === 'final' && f.agl < 60 && f.agl > 30,
        flare: !f.onGround && f.gearHandleDown && f.agl < 8 && f.agl > 3 && t > 20, roll: f.onGround && f.ias > 60 * KT && f.ias < 90 * KT }[moment];
      if (offAt == null && at) { offAt = t; thr0 = f.throttle; f.setAssist(false); }
      kb.input.update(DT); f.step(DT, kb.input.state, world); t += DT;
      if (offAt != null && t - offAt <= 6) { n = Math.max(n, Math.abs(f.gForce - 1)); q = Math.max(q, Math.abs(f.ad.q / DEG)); }
      if (offAt != null && t - offAt <= 2) dThr = Math.max(dThr, Math.abs(f.throttle - thr0));
      if (f.crashed || (offAt != null && t - offAt > 12)) break;
    }
    const jolt = moment !== 'flare' && (n > 0.4 || q > 7);   // (in the flare the touchdown itself follows within the 6 s)
    if (offAt == null || f.crashed || jolt || dThr > 0.05 || f.assist.on) bad.push(`${id} ${moment}: ${offAt == null ? 'never reached' : ''}${f.crashed ? ' crash ' + f.crashReason : ''} n±${n.toFixed(2)} q ${q.toFixed(1)}°/s Δthrust ${dThr.toFixed(2)}`);
  }
  check('Chip off mid-flight (turn, final, short final, flare, take-off roll; all fixed-wing types): no crash, no jolt (≤ 0.4 g, ≤ 7°/s), no thrust jump', !bad.length, bad.join('; '));

  // the flight goes on from where it is when the chip turns it on (the settings event → flight.setAssist(true)): parked
  // on the runway, a climb, cruise, a hand-flown final (gear down: the assisted approach takes it over, its auto thrust
  // sets the approach speed), every fixed-wing type and the UH-60. Trimmed starts, the switch at 4 s, 6 s measured.
  // Hands off (the hand is on the chip): no crash, no jolt, no lever / thrust jump outside the approach's auto thrust,
  // no take-off climb-out in the air, still flying the same way (heading, no climb, on the ground: still parked).
  // A stick held through the switch: never rougher than the same flight without it (the assist's law replaces the raw
  // stick: a held push is a steady descent, a held roll stops at the bank limit)
  const onRun = (id, moment, sw, stick = null) => {
    const heli = SPECS[id].category === 'helicopter';
    const f = model(id), inp = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0 };
    globalThis.__game = { flight: f };
    const sp = SPECS[id].spawnSpeed;
    if (moment === 'ground') f.reset({ x: rw.px + rw.dx * 60, z: rw.pz + rw.dz * 60, heading: rw.course }, world);
    else if (heli) f.reset({ x: 0, z: 0, heading: 0.5, altitude: rw.elevation + { climb: 120, cruise: 400, final: 200 }[moment], speed: { climb: 60, cruise: 110, final: 50 }[moment] * KT }, world);
    else if (moment === 'final') { const d = 7000; f.reset({ x: rw.x - rw.dx * d, z: rw.z - rw.dz * d, heading: rw.course, altitude: rw.elevation + (d + 300) * Math.tan(3 * DEG) }, world); }
    else f.reset({ x: 0, z: 30000, heading: 0.5, altitude: moment === 'climb' ? 600 : 2500, speed: sp }, world,
      { approach: false, gearDown: false, flapIndex: 0, verticalSpeed: moment === 'climb' ? (SPECS[id].category === 'fighter' ? 25 : 9) : 0 });
    if (f.pendingThrottle != null) { inp.throttle = f.pendingThrottle; f.pendingThrottle = null; }
    // (helicopter: the collective picked up at the trim, then raised for the climb / lowered for the descent)
    const trim = inp.throttle, dCol = heli ? ({ climb: 0.08, final: -0.06 }[moment] || 0) : 0;
    const m = { n: 0, q: 0, p: 0, rate: 0, dThr: 0, dGs: 0, dHdg: 0, dAlt: 0, vs0: 0, vs: 0, app: false, at: false, climbout: false };
    let thr0 = 0, gs0 = 0, hdg0 = 0, alt0 = 0;
    for (let i = 0; i < 10 / DT; i++) {
      const t = i * DT;
      if (heli && moment !== 'ground') inp.throttle = t < 0.5 ? trim : trim + dCol * Math.min(1, (t - 0.5) / 1);
      if (stick && t >= 3) { inp.pitch = stick[0]; inp.roll = stick[1]; }
      if (Math.abs(t - 4) < DT / 2) {
        thr0 = f.throttle; gs0 = Math.hypot(f.velocity.x, f.velocity.z); hdg0 = f.heading; alt0 = f.position.y; m.vs0 = f.verticalSpeed;
        if (sw) f.setAssist(true);
      }
      if (f.pendingThrottle != null) { inp.throttle = f.pendingThrottle; f.pendingThrottle = null; }
      f.step(DT, inp, world);
      if (t >= 4 && t < 10) {
        m.n = Math.max(m.n, Math.abs(f.gForce - 1));
        const w = f.angularVelocity;
        if (!heli) { m.q = Math.max(m.q, Math.abs(f.ad.q / DEG)); m.p = Math.max(m.p, Math.abs(f.ad.p / DEG)); }
        m.rate = Math.max(m.rate, Math.hypot(w.x, w.y, w.z) / DEG);
        m.dGs = Math.max(m.dGs, Math.abs(Math.hypot(f.velocity.x, f.velocity.z) - gs0));
        m.dHdg = Math.max(m.dHdg, Math.abs(((f.heading - hdg0 + 540) % 360) - 180));
        m.dAlt = Math.max(m.dAlt, f.position.y - alt0);
        if (t < 6) m.dThr = Math.max(m.dThr, Math.abs(f.throttle - thr0));
        if (f.assist) { m.app = m.app || !!f.assist.app; m.at = m.at || !!(f.assist.at && f.assist.at.on); m.climbout = m.climbout || !!f.assist.climbout; }
      }
      if (f.crashed) break;
    }
    m.vs = f.verticalSpeed; m.crashed = f.crashed; m.reason = f.crashReason; m.on = !!(f.assist && f.assist.on);
    return m;
  };
  const badOn = [], rough = [], notes = [];
  for (const id of [...FIXED, 'uh60']) for (const moment of ['ground', 'climb', 'cruise', 'final']) {
    const heli = id === 'uh60';
    const r = onRun(id, moment, true);
    const fx = (v) => v.toFixed(2);
    const why = [];
    if (r.crashed) why.push(`crash ${r.reason}`);
    if (!r.on) why.push('not on');
    if (r.n > 0.35) why.push(`n±${fx(r.n)}`);
    if ((heli ? r.rate : r.q) > 3) why.push(`${heli ? 'rate' : 'q'} ${r[heli ? 'rate' : 'q'].toFixed(1)}°/s`);
    if (r.dHdg > 2) why.push(`heading ${r.dHdg.toFixed(1)}°`);
    if (moment === 'ground' && (r.dGs > 0.3 || r.dThr > 0)) why.push(`moved ${fx(r.dGs)} m/s, thrust ${fx(r.dThr)}`);
    if (moment !== 'ground' && r.climbout) why.push('take-off climb-out');
    if (moment === 'cruise' && r.dAlt > 30) why.push(`climbed ${r.dAlt.toFixed(0)} m`);
    // (a hand-flown final with the gear down: the assisted approach takes over with its auto thrust; elsewhere no change)
    if (moment === 'final' && !heli) { if (!r.app || !r.at || r.vs >= 0) why.push(`approach ${r.app} at ${r.at} vs ${r.vs.toFixed(1)}`); else notes.push(`${id} Δthrust ${fx(r.dThr)}`); }
    else if (r.dThr > 0.02) why.push(`thrust ${fx(r.dThr)}`);
    if (why.length) badOn.push(`${id} ${moment}: ${why.join(', ')}`);
    if (moment === 'ground') continue;
    for (const stick of [[0.3, 0.3], [-0.2, 0]]) {
      const a = onRun(id, moment, false, stick), b = onRun(id, moment, true, stick);
      if (b.crashed || b.n > a.n + 0.25 || b.q > a.q + 4 || b.p > a.p + 5 || b.rate > a.rate + 5)
        rough.push(`${id} ${moment} stick ${stick}: n±${fx(b.n)} vs ${fx(a.n)}, q ${b.q.toFixed(1)} vs ${a.q.toFixed(1)}, p ${b.p.toFixed(1)} vs ${a.p.toFixed(1)}, rate ${b.rate.toFixed(1)} vs ${a.rate.toFixed(1)}${b.crashed ? ' crash' : ''}`);
    }
  }
  check('Chip on mid-flight, hands off (parked, climb, cruise, hand-flown final; all fixed-wing types and the UH-60): no crash, no jolt (≤ 0.35 g, ≤ 3°/s), same heading, no climb-out, no thrust jump but the approach\'s auto thrust',
    !badOn.length, badOn.length ? badOn.join('; ') : `final: auto thrust ${notes.join(', ')}`);
  check('Chip on mid-flight with a stick held through the switch (pull + roll, push): never rougher than the same flight without it (+0.25 g, +4°/s pitch, +5°/s roll)', !rough.length, rough.join('; '));
}

// 8c. power off, low: the relaxed limit is for the nose-up flare only; a nose-down attitude is still pulled back at the
//     powered limit (a full forward stick at −12° / −16° below 15 m gives no nose-down command), the flare passes
{
  const stub = (agl, pitch, powered) => ({
    spec: { category: 'helicopter' }, crashed: false, onGround: false, _wow: 0, afcs: { ap: { on: false }, hoverTrim: { collective: 0.5 } },
    agl, verticalSpeed: -1, velocity: { x: 10, y: 0, z: 0 }, _pos: { x: 0, z: 0 }, fuel: 100, engines: [{ running: powered }, { running: powered }],
    torque: 0.5, rotorRPM: 1, collective: 0.3, pitch, roll: 0, command() {}, _emit() {},
  });
  const out = []; let ok = true;
  for (const agl of [3, 6, 10]) for (const th of [-12, -16]) for (const powered of [false, true]) {
    const a = createAssist(stub(agl, th, powered)); a.setEnabled(true);
    const o = a.input(1 / 60, { pitch: -1, roll: 0, yaw: 0, throttle: 0.3 }, null);
    if (!(o.pitch >= 0)) ok = false;
    out.push(`${agl} m ${th}° ${powered ? 'on' : 'off'} → ${o.pitch.toFixed(2)}`);
  }
  const flare = createAssist(stub(10, 12, false)); flare.setEnabled(true);
  const of = flare.input(1 / 60, { pitch: 1, roll: 0, yaw: 0, throttle: 0.3 }, null).pitch;
  check('8c. power off below 15 m: nose down still limited at 10° (full forward stick → no nose-down command), the nose-up flare to 20° passes',
    ok && of > 0.9, `${out.join(' | ')} | flare +12° at 10 m → ${of.toFixed(2)}`);
}

// 8f. the lever the sink protection raised is the player's again as soon as he moves it: what a held key (X) raises it to stays (at 60 frames a
//     second and more it was led back down to the hover), a trembling thumb does not keep it up
{
  const bad = [];
  for (const hz of [30, 60, 144]) for (const thumb of [false, true]) {
    const world = makeWorld('sf', 4), f = model('uh60'), kb = keyboard(), dt = 1 / hz; globalThis.__game = { flight: f };
    f.reset({ x: 0, z: 0, heading: 0, altitude: 45, speed: 45 }, world); f.setAssist(true); kb.input.setAircraft(f.spec);
    kb.input.setThrottle(0.05);
    let from = null, at = 0;
    for (let i = 0; i < 40 * hz && !(from != null && i * dt > from + 6) && !f.crashed; i++) {
      const t = i * dt;
      if (from == null && f.assist.colRaised && f.assist.prot === '' && f.verticalSpeed > 0.5) { from = t; at = kb.input.state.throttle; }
      if (from != null && !thumb && t < from + 1.2) kb.down('KeyX'); else kb.up('KeyX');
      if (from == null && t < 4) kb.down('KeyW'); else kb.up('KeyW');
      kb.input.update(dt);
      if (from == null) kb.input.state.pitch *= 0.4;
      if (from != null && thumb) kb.input.state.throttle += (i % 2 ? 1 : -1) * 0.005;
      f.step(dt, kb.input.state, world);
    }
    const hover = f.afcs.hoverTrim.collective, end = kb.input.state.throttle;
    if (from == null || f.crashed || (thumb ? end > hover + 0.03 : end < 0.95)) bad.push(`${hz} Hz ${thumb ? 'thumb' : 'X'}: raised ${from != null}, lever ${at.toFixed(2)}, 6 s later ${end.toFixed(2)} (hover ${hover.toFixed(2)})`);
  }
  check('8f. after the sink protection the collective raised with X stays up at 30, 60 and 144 Hz; a trembling thumb leaves it coming down to the hover', !bad.length, bad.join('; '));
}

// 8g. set down by the hover hold the UH-60 stays down: in the second before the hold lets go, the lever the hold moved was taken for a lift-off
//     and pushed up against it (one landing in four took off again), and a few taps of X and Z there broke the model's link to the lever for the
//     rest of the flight (the hold no longer came down with the lever at its bottom). Pulled up by hand it goes up again to the hover
{
  const rnd = (s) => () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, HZ = [30, 60, 75, 144];
  const start = (seed) => {
    const r = rnd(seed * 7919 + 13); for (let i = 0; i < 5; i++) r();
    const hz = HZ[seed & 3], slope = 0.06 * r(), world = { runways: { airports: [] }, getGroundHeight: (x) => slope * x, isWater: () => false, isOnRunway: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null };
    const f = model('uh60'), kb = keyboard(), said = []; globalThis.__game = { flight: f }; kb.input.setAircraft(f.spec); f.on('assist', (e) => said.push(e.type));
    if (r() < 0.6) f.setWeather({ windKt: 20 * r(), windFromDeg: 360 * r(), gustKt: 26, turbulence: 'moderate', seed });
    f.reset({ x: 0, z: 0, heading: 6.28 * r(), altitude: 6, speed: 0 }, world); f.setAssist(true);
    const run = (s) => { let hi = 0, up = false; for (let k = Math.round(s * hz); k > 0; k--) { kb.input.update(1 / hz); f.step(1 / hz, kb.input.state, world); hi = Math.max(hi, f.agl); up ||= !f.onGround; } return { hi, up }; };
    const press = (code, s) => { kb.down(code); run(s); kb.up(code); }, down = () => { press('KeyZ', 3); for (let k = 0; k < 60 && !f.onGround; k++) run(0.5); };
    run(0.5); f.command('autopilot'); run(1); down();
    return { f, r, run, press, down, said };
  };
  const again = [], pull = [], dead = [];
  for (let seed = 0; seed < 32; seed++) {
    const a = start(seed); a.said.length = 0; const { up } = a.run(8);
    if (up || !a.f.onGround || a.f.autopilot.on || a.said.includes('hover') || a.said.includes('takeoffPower')) again.push(`${seed}: ${a.said.join(' ')}`);
    a.press('KeyX', 0.6); if (!(a.run(12).hi > 6)) pull.push(`${seed}, on the ground`);
    const b = start(seed); b.press('KeyX', 0.6); if (!(b.run(12).hi > 6)) pull.push(`${seed}, just down`);
  }
  for (let seed = 0; seed < 40; seed++) {
    const a = start(seed), { r } = a;
    for (let n = 0; n < 3; n++) { for (let k = 1 + Math.floor(3 * r()); k > 0; k--) { a.press(r() < 0.7 ? 'KeyX' : 'KeyZ', 0.05 + 0.5 * r()); a.run(0.4 * r()); } a.run(3 * r()); if (!a.f.onGround) { if (!a.f.autopilot.on) a.f.command('autopilot'); a.down(); } }
    if (a.f._leverWritable === false) dead.push(seed);
  }
  check('8g. set down by the hover hold with the hands off the UH-60 stays down (32 landings, slopes, gusts), pulled up it goes to the hover, and taps there never break the lever link',
    !again.length && !pull.length && !dead.length, `up again ${again.length}: ${again.slice(0, 3).join('; ')} | not up when pulled ${pull.length}: ${pull.slice(0, 3).join('; ')} | dead lever ${dead.length}`);
}

// 8d. both engines fail while the sink protection holds the lever up (colRaised): the lever is the player's again at
//     once — with the lever still on the raised value (no move that would end it) and sinking, the flag clears and the
//     lever stays where it is (the `colRaised && !powered` branch; powered, the same frame keeps the flag)
{
  const stub = (powered) => ({
    spec: { category: 'helicopter' }, crashed: false, onGround: false, _wow: 0, afcs: { ap: { on: false }, hoverTrim: { collective: 0.618 } },
    agl: 29, verticalSpeed: -0.5, velocity: { x: 10, y: 0, z: 0 }, _pos: { x: 0, z: 0 }, fuel: 100, engines: [{ running: powered }, { running: powered }],
    torque: 0.5, rotorRPM: 1, collective: 0.7, pitch: 0, roll: 0, command() {}, _emit() {},
  });
  const run = (powered) => {
    const a = createAssist(stub(powered)); a.setEnabled(true);
    a.colRaised = true; a.lastLever = 0.702;
    const o = a.input(1 / 60, { pitch: 0, roll: 0, yaw: 0, throttle: 0.702 }, null);
    return { flag: a.colRaised, lever: o.throttle };
  };
  const off = run(false), on = run(true);
  check('8d. power lost after a sink save (lever on the raised 0.702, sinking): the flag clears and the lever stays (powered: the flag stays)',
    off.flag === false && off.lever === 0.702 && on.flag === true, JSON.stringify({ off, on }));
}

// 8e. the lever dropped in a fast descent: the sink protection brakes without a jerk (its limit fell from 11 to 3.7 m/s at once at 40 m: the
//     collective went up by 0.6 in 0.8 s, 1.8 g, the rotor stalling), and nobody comes down hard
{
  const drops = [[45, 14, 0.15], [60, 14, 0.15], [90, 14, 0.1], [90, 30, 0.1], [150, 25, 0.05], [150, 0, 0.1], [70, 45, 0.05]].flatMap(([h, v, lever]) => [false, true].map((sea) => {
    const f = model('uh60'), world = { runways: null, getGroundHeight: () => 0, isWater: () => sea, isOnRunway: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null }, st = { pitch: 0, roll: 0, yaw: 0, throttle: 0.5, brake: 0 };
    f.reset({ x: 0, z: 0, heading: 0, altitude: h, speed: v }, world, {}); f.setAssist(true); if (f.autopilot.on) f.command('autopilot');
    let g = 0, stall = 0, helped = 0, at40 = 0;
    for (let i = 0; i < 30 * 60 && !f.crashed && !f.onGround; i++) {
      if (f.pendingThrottle != null) { st.throttle = f.pendingThrottle; f.pendingThrottle = null; }
      if (i > 60) st.throttle += Math.max(-0.02, Math.min(0.02, lever - st.throttle));
      f.step(1 / 60, st, world); g = Math.max(g, f.gForce); if (f.warnings.stall) stall++; if (f.assist.prot === 'sink') helped++;
      if (!at40 && f.agl < 40) at40 = -f.verticalSpeed;
    }
    return { ok: !f.crashed && g < 1.5 && !stall && helped && (at40 < 6 || (h < 60 || !v)), say: `${h} m ${v} m/s${sea ? ' over the sea' : ''}: ${f.crashed ? f.crashReason : `${g.toFixed(2)} g`}, ${at40.toFixed(1)} m/s at 40 m, stall ${stall} frames` };
  }));
  check('8e. UH-60, the lever dropped in a descent: braked at no more than 1.5 g, no stall warning, never down hard', drops.every((r) => r.ok), drops.filter((r) => !r.ok).map((r) => r.say).join('; ') || drops.map((r) => r.say).join('; '));
}

// 8k. the hold on: its limits are the assist's too. The lever moves the height it keeps, and took it down into the sea in 19 s; in forward flight the stick turned
//     the attitude it keeps without any limit; and set down by "İnişe geç" while the player pushed it over, it rolled on its side
{
  const DT = 1 / 60, field = (o) => ({ runways: null, getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null, ...o });
  const flown = (world, start, secs, hand) => {
    const f = model('uh60'), st = { pitch: 0, roll: 0, yaw: 0, throttle: 0.5, brake: 0 }; f.reset({ x: 0, z: 0, heading: 0.3, ...start }, world, {}); f.setAssist(true); if (!f.autopilot.on) f.command('autopilot');
    let low = 1e9, t = 0; for (; t < secs && !f.crashed && !f.onGround; t += DT) { if (f.pendingThrottle != null) { st.throttle = f.pendingThrottle; f.pendingThrottle = null; } hand(st, t, f, world); f.step(DT, st, world); low = Math.min(low, f.agl); }
    return { f, t, low, say: f.crashed ? f.crashReason : f.onGround ? `down after ${t.toFixed(0)} s` : `${low.toFixed(1)} m at the lowest` };
  };
  const lower = (st, t, tap) => { if (t > 2 && (!tap || t % 1 < 0.7)) st.throttle = Math.max(0, st.throttle - 0.35 * DT); };
  const at = (o) => [false, true].map((tap) => flown(field(o), { altitude: 40, speed: 0 }, 60, (st, t) => lower(st, t, tap)));
  const sea = at({ isWater: () => true }), land = at({}), deck = at({ isWater: () => true, getObstacleHeight: () => 8 });
  check('8k. UH-60, the hold on and its lever held down: over the sea it stays above the water, on land and on a ship it sets down', sea.every((r) => !r.f.crashed && !r.f.onGround && r.low > 3 && r.f.autopilot.on) && [...land, ...deck].every((r) => r.f.onGround && !r.f.crashed), [...sea, ...land, ...deck].map((r) => r.say).join('; '));
  // the stick pushed over for five seconds at a time in every direction, gently and all the way, the lever let down meanwhile
  const pushed = [0.35, 1].flatMap((k) => [35, 80, 180].flatMap((h) => [15, 35, 60].flatMap((v) => [0, 1, 2, 3].map((from) => ({ k, h, v, from, r: flown(field({ isWater: () => true }), { altitude: h, speed: v }, 60, (st, t) => {
    const q = (Math.floor(t / 5) + from) % 6; st.pitch = q === 1 || q === 4 ? -k : q === 3 ? k : 0; st.roll = q === 2 ? k : q === 4 ? -k : 0; if (q % 2) lower(st, t, true);
  }) }))))), fell = pushed.filter((p) => p.r.f.crashed);
  check('8k. … flown over the sea with the hold on, the stick pushed over and the lever let down: never into the water', !fell.length, `${fell.length} of ${pushed.length}${fell.length ? `: ${fell.slice(0, 4).map((p) => `${p.h} m ${p.v} m/s stick ${p.k}: ${p.r.say}`).join('; ')}` : ''}`);
  const side = [[2, -1, 1], [4, 1, 0], [4, -1, 1], [8, -1, 1]].map(([secs, pitch, roll]) => { let from = 0; return flown(field({}), { altitude: 25, speed: 0 }, 60, (st, t, f, world) => {
    if (t > 1 && t < 1 + DT) f.assist.requestApproach(world); if (!from && f.agl < 15) from = t; const on = from && t < from + secs; st.pitch = on ? pitch : 0; st.roll = on ? roll : 0;
  }); });
  check('8k. … "İnişe geç" while the stick is pushed over on the way down: it touches down once it stands', side.every((r) => r.f.onGround && !r.f.crashed), side.map((r) => r.say).join('; '));
}

// 8h. the lever dropped on the way to a rising slope: the limit counts how fast the ground comes nearer, not only the sink (level over a slope of 12 %
//     it flew into it at 3 to 7 m/s, at 25 % most ended on the nose)
{
  const DT = 1 / 60, runs = [0.12, 0.18, 0.25].flatMap((slope) => [60, 90, 150].flatMap((h) => [20, 32, 45].flatMap((v) => [0.05, 0.2].map((lever) => {
    const world = { runways: null, getGroundHeight: (x, z) => Math.max(0, -z - 400) * slope, isWater: () => false, isOnRunway: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null };
    const f = model('uh60'), st = { pitch: 0, roll: 0, yaw: 0, throttle: 0.5, brake: 0 };
    f.reset({ x: 0, z: 0, heading: 0, altitude: h, speed: v }, world, {}); f.setAssist(true); if (f.autopilot.on) f.command('autopilot');
    let hit = 0;
    for (let t = 0; t < 60 && !f.crashed && !f.onGround; t += DT) {
      if (f.pendingThrottle != null) { st.throttle = f.pendingThrottle; f.pendingThrottle = null; }
      if (t > 1) st.throttle += Math.max(-0.02, Math.min(0.02, lever - st.throttle));
      hit = (f.position.z < -400 ? -f.velocity.z * slope : 0) - f.velocity.y; f.step(DT, st, world);
    }
    return { slope, crash: f.crashed, hit: f.onGround || f.crashed ? hit : 0 };
  }))));
  const say = [0.12, 0.18, 0.25].map((q) => { const l = runs.filter((r) => r.slope === q); return `${q * 100} %: ${l.filter((r) => r.crash).length} of ${l.length} crashed, ${l.filter((r) => r.hit > 3).length} faster than 3 m/s onto it, at most ${Math.max(...l.map((r) => r.hit)).toFixed(1)}`; });
  check('8h. UH-60, the lever dropped towards a rising slope of 12, 18 and 25 %: not flown into it', !runs.some((r) => r.crash || r.hit > 3), say.join('; '));
}

// 8b. power off (both engines out): an autorotation flown the textbook way (lever down, 60 kt, flare at 25 m, cushion)
//     ends the same with the layer on as without it — the sink floor never raises the lever power-off (it bled the rotor
//     speed in the flare: every assisted autorotation crashed), the nose-up flare is not cut at 15 m
{
  const world = makeWorld('sf', 4);
  const run = (assist) => {
    const f = model('uh60');
    f.reset({ x: 0, z: -3000, heading: 0, altitude: 4 + 450, speed: 80 * KT }, world);
    if (assist) f.setAssist(true);
    const inp = { pitch: 0, roll: 0, yaw: 0, throttle: f.pendingThrottle ?? f.collective, brake: 0 };
    let t = 0, td = null, sink = 0, cush = 0.3;
    f.on('touchdown', (i) => { if (!td) td = { vs: i.verticalSpeed ?? f.verticalSpeed }; });
    const stick = (pT) => { inp.pitch = Math.max(-1, Math.min(1, (pT - f.pitch) * 0.12 - (f.angularVelocity ? f.angularVelocity.x * 0.8 : 0))); inp.roll = Math.max(-1, Math.min(1, -f.roll * 0.05)); };
    for (; t < 120 && !td && !f.crashed; t += 1 / 60) {
      if (t > 2 && !f.failures.has('engineAll')) f.failures.inject('engineAll', {});
      const kt = f.ias / KT, agl = f.agl;
      if (t <= 2) stick(2);
      else if (agl > 25) { inp.throttle = 0.1; stick(Math.max(-6, Math.min(12, 2 + (kt - 60) * 0.4))); }
      else if (agl > 8 && kt > 12) { inp.throttle = 0.1; stick(18); }
      else { cush = Math.max(0.1, Math.min(1, cush + (-0.8 - f.verticalSpeed) * 0.02)); inp.throttle = cush; stick(5); }
      f.step(1 / 60, inp, world);
      if (f.assist && f.assist.prot === 'sink' && t > 2) sink++;
    }
    return { crashed: f.crashed, why: f.crashReason, fpm: td ? Math.round(-td.vs * 196.85) : null, sink };
  };
  const off = run(false), on = run(true);
  check('UH-60 autorotation with the layer on: no sink protection power-off, a survivable touchdown like without the layer (±150 ft/min)',
    !on.crashed && !off.crashed && on.sink === 0 && on.fpm != null && Math.abs(on.fpm - off.fpm) <= 150,
    `on: ${on.crashed ? `crash ${on.why}` : `${on.fpm} ft/min`}, sink frames ${on.sink} | off: ${off.crashed ? `crash ${off.why}` : `${off.fpm} ft/min`}`);
}

// 9. cost per frame (phones): the layer's own work is a small fraction of the model step
{
  const world = makeWorld('sf', 4);
  const time = (assist) => {
    const f = model('a320neo');
    f.reset({ x: 0, z: 0, heading: 0, altitude: 900, speed: SPECS.a320neo.spawnSpeed }, world);
    if (assist) f.setAssist(true);
    const inp = { pitch: 0.1, roll: 0.2, yaw: 0, throttle: 0.6, brake: 0 };
    const t0 = performance.now();
    for (let i = 0; i < 1500; i++) f.step(DT, inp, world);
    return performance.now() - t0;
  };
  time(true); time(false);
  let a = Infinity, b = Infinity;   // (in turns, the quietest of six: what else runs on the machine hits both; of up to sixty where it hit one of them harder)
  for (let k = 0; k < 6 || (k < 60 && a >= b * 2); k++) { a = Math.min(a, time(true)); b = Math.min(b, time(false)); }
  check('Cost: 1500 assisted frames take < 2× the plain model (no per-frame allocation, a few trig calls per sub-step)', a < b * 2, `${a.toFixed(0)} ms vs ${b.toFixed(0)} ms`);
}

// ---- hills and roofs on the way to the final -----------------------------------------------------------------------------
{
  // from 9 km beside the final across a ridge (300 m over the runway) or a row of towers that high, hands off
  const over = (id, kind, side) => {
    const e = endOf('ist', 'LTFJ 06R'), flat = makeWorld('ist', e.elevation), f = model(id), st = { pitch: 0, roll: 0, yaw: 0, throttle: 0.5, brake: 0 };
    const top = (x, z) => { const lat = Math.abs((x - e.x) * -e.dz + (z - e.z) * e.dx), al = (x - e.x) * -e.dx + (z - e.z) * -e.dz; return lat > 2500 && lat < (kind === 'ridge' ? 5000 : 2900) && al > -6000 && al < 12000 ? e.elevation + 300 : -Infinity; };
    const world = kind === 'ridge' ? { ...flat, getGroundHeight: (x, z) => Math.max(e.elevation, top(x, z)) } : { ...flat, getObstacleHeight: top };
    f.reset({ x: e.x - e.dx * 3000 - e.dz * side, z: e.z - e.dz * 3000 + e.dx * side, heading: e.course - Math.sign(side) * Math.PI / 2, altitude: e.elevation + 250 }, world, {});
    f.setAssist(true);
    let gap = Infinity;
    for (let i = 0; i < 900 * 60 && !f.crashed && !(f.onGround && f.groundSpeed < 1); i++) {
      if (f.pendingThrottle != null) { st.throttle = f.pendingThrottle; f.pendingThrottle = null; }
      if (i === 30) f.assist.requestApproach(world);
      f.step(1 / 60, st, world);
      gap = Math.min(gap, f.position.y - top(f.position.x, f.position.z));
    }
    return { ok: !f.crashed && f.onGround && gap > 40, say: `${id} ${kind} ${side}: ${f.crashed ? f.crashReason : f.onGround ? 'landed' : 'still flying'}, ${gap.toFixed(0)} m over it` };
  };
  const rs = ['a320neo', 'b737', 'f16', 'nf5'].flatMap((id) => [over(id, 'ridge', 9000), over(id, 'towers', -9000)]);
  check('"İnişe geç" across a ridge or a row of towers: over it with room, and down on the runway', rs.every((r) => r.ok), rs.map((r) => r.say).join('; '));
  // one tower or a block of them, `half` m from its middle to its sides, `h` m over the runway, standing in the way the aircraft really flies: `off` m
  // beside the path of a flight without it, `ahead` m from its start or `join` m before it is on the final. (At a fixed place the next change of
  // the path led past it, and the tests looked at nothing.)
  const leg = (id, side, tower) => {
    const e = endOf('ist', 'LTFJ 06R'), flat = makeWorld('ist', e.elevation), f = model(id), st = { pitch: 0, roll: 0, yaw: 0, throttle: 0.5, brake: 0 }, path = [];
    const at = tower && ((x, z, r) => Math.max(Math.abs((x - tower.x) * e.dx + (z - tower.z) * e.dz), Math.abs((x - tower.x) * -e.dz + (z - tower.z) * e.dx)) <= tower.half + r), top = tower && e.elevation + tower.h;
    const world = tower ? { ...flat, getObstacleHeight: (x, z) => (at(x, z, 0) ? top : -Infinity), hitTest: (x, y, z, r) => (y - r < top && at(x, z, r) ? 'kule' : null) } : flat;
    f.reset({ x: e.x - e.dx * 4500 - e.dz * side * 9000, z: e.z - e.dz * 4500 + e.dx * side * 9000, heading: e.course - side * Math.PI / 2, altitude: e.elevation + 400 }, world, {});
    f.setAssist(true);
    let gap = Infinity, s = 0, join = 0;   // (over the tower, a wing's breadth beside it included: passing below its top there was no crash and no landing worth the name)
    for (let i = 0; i < 900 * 30 && !f.crashed && !(f.onGround && f.groundSpeed < 1) && !(join && !tower); i++) {
      if (f.pendingThrottle != null) { st.throttle = f.pendingThrottle; f.pendingThrottle = null; }
      if (i === 30) { f.assist.requestApproach(world); f.assist.app.rw = e; f.assist.app.name = e.name; }
      f.step(1 / 30, st, world); s += f.groundSpeed / 30;
      const p = f.position; if (!tower) path.push([s, p.x, p.z, f.velocity.x / f.groundSpeed, f.velocity.z / f.groundSpeed]); else if (at(p.x, p.z, 45)) gap = Math.min(gap, p.y - top);
      if (f.assist.app?.stage === 'final') join ||= s;
    }
    return { f, gap, path, join };
  };
  const ways = {}, past = (id, { h, half, off = 0, ahead = 0, join = 0, side = 1 }) => {
    const w = ways[id + side] ??= leg(id, side), want = ahead || w.join - join, [, x, z, dx, dz] = w.path.find((q) => q[0] >= want), { f, gap } = leg(id, side, { x: x - dz * off, z: z + dx * off, h, half });
    return { ok: !f.crashed && f.onGround && gap > 40 && gap < Infinity, say: `${id} ${h} m, ${half * 2} m wide, ${ahead ? `${ahead} m ahead` : `${join} m before the final`}${off ? `, ${off} m beside the path` : ''}: ${f.crashed ? f.crashReason : f.onGround ? 'landed' : 'still flying'}, ${gap < Infinity ? `${gap.toFixed(0)} m over it` : 'never over it'}` };
  };
  const ts = ['a320neo', 'b737', 'f16', 'nf5'].flatMap((id) => [past(id, { h: 300, half: 30, off: 65, join: 2500 }), past(id, { h: 300, half: 30, off: -65, ahead: 6000, side: -1 }), past(id, { h: 300, half: 15, join: 2500 })]);
  check('"İnişe geç" past a single tower in the way to the final, under it or beside the wing: seen before it is too late, and not forgotten between two looks', ts.every((r) => r.ok), ts.map((r) => r.say).join('; '));
  const bs = ['a320neo', 'b737', 'f16', 'nf5'].flatMap((id) => [past(id, { h: 450, half: 1000, ahead: 6500 }), past(id, { h: 450, half: 100, join: 2500, side: -1 })]);   // (the airliners get over the block with 10 m/s, not with 6)
  check('"İnişe geç" turning towards a high block or tower: the look goes round the turn, and the climb over it is as fast as in a go-around', bs.every((r) => r.ok), bs.map((r) => r.say).join('; '));
}

{
  // a final flown by hand onto an end with a hill in its glide path (KSFO 01L), the gear down, `from` m before the threshold: no help while the
  // hill is still ahead, the approach straight in once it is behind (an airliner too high and fast to stop there: none); blown off the
  // centreline low down, round to another end
  const e = endOf('sf', 'KSFO 01L'), flat = makeWorld('sf', e.elevation);
  const world = { ...flat, getGroundHeight: (x, z) => { const al = (x - e.x) * -e.dx + (z - e.z) * -e.dz, lat = Math.abs((x - e.x) * -e.dz + (z - e.z) * e.dx); return al > 5200 && al < 6100 && lat < 3000 ? e.elevation + 330 : e.elevation; } };
  const fly = (id, from, { over = 0, fast = 0, push = false, secs = 700 } = {}) => {
    const f = model(id), st = { pitch: 0, roll: 0, yaw: 0, throttle: 0.5, brake: 0 }, seen = []; let start = 0, round = false;
    const at = (speed) => { f.reset({ x: e.x - e.dx * from, z: e.z - e.dz * from, heading: e.course, altitude: e.elevation + (from + 300) * e.gsTan + over, speed }, world, { approach: false, gearDown: true, flapIndex: 0 }); };
    at(80); f.step(1 / 60, st, world); at(f.vSpeeds.vls + (5 + fast) * KT);
    f.setAssist(true); f.on('assist', (ev) => { if (ev.type === 'goAround') round = true; });
    for (let i = 0; i < secs * 60 && !f.crashed && !(f.onGround && f.groundSpeed < 1); i++) {
      if (f.pendingThrottle != null) { st.throttle = f.pendingThrottle; f.pendingThrottle = null; }
      const al = (f.position.x - e.x) * -e.dx + (f.position.z - e.z) * -e.dz, app = f.assist.app;
      if (app && !start) start = al;
      if (app && seen.at(-1) !== app.name + ' ' + app.stage) seen.push(app.name + ' ' + app.stage);
      st.roll = push && !round && al < 1500 ? 0.6 : 0;
      f.step(1 / 60, st, world);
    }
    const on = runwayUnder(world.runways, f.position.x, f.position.z, f.ad.psi)?.name;
    return { start, round, seen, on, ok: !f.crashed && f.onGround, say: `${id} from ${from} m${over ? `, ${over} m high` : ''}: ${start ? `help at ${start.toFixed(0)} m, ${seen.join(' → ')}` : 'no help'}, ${f.crashed ? f.crashReason : on ? 'on ' + on : 'in the air'}` };
  };
  const ids = ['a320neo', 'b737', 'f16', 'nf5'], by = ids.map((id) => fly(id, 4900));
  check('Gear down on a final flown by hand, the hill before the runway behind: the help starts and goes straight in', by.every((r) => r.ok && r.start > 4700 && r.seen[0] === `${e.name} final` && !r.round && r.seen.every((k) => k.startsWith(e.name))), by.map((r) => r.say).join('; '));
  const no = [...ids.map((id) => fly(id, 7000, { over: 100, secs: 8 })), fly('a320neo', 4900, { over: 120, secs: 8 }), fly('b737', 4900, { fast: 45, secs: 8 })];
  check('… not while the hill is still ahead, nor for an airliner that would not stop on the runway', no.every((r) => !r.start), no.map((r) => r.say).join('; '));
  const off = ['a320neo', 'f16'].map((id) => fly(id, 4900, { push: true }));
  check('… and a go-around from there leads to another runway, not back through the hill', off.every((r) => r.ok && r.round && r.on && !/KSFO 01/.test(r.on)), off.map((r) => r.say).join('; '));
}

{
  // flying straight across the final where the approach needs a turn of more than 100°: the side is picked once (its rule changes there with
  // every degree: the wings rocked from bank to bank until the centreline, 30 s on)
  const cross = (id, lat, along, from) => {
    const e = endOf('sf', 'KSFO 28R'), world = makeWorld('sf', e.elevation), f = model(id), st = { pitch: 0, roll: 0, yaw: 0, throttle: 0.5, brake: 0 };
    f.reset({ x: e.x - e.dx * along - e.dz * lat, z: e.z - e.dz * along + e.dx * lat, heading: e.course - from * Math.sign(lat) * DEG, altitude: 700, speed: 200 * KT }, world, { approach: false, gearDown: false, flapIndex: 0 });
    f.setAssist(true);
    let flips = 0, last = 0, t = 0;
    for (; t < 500 && !f.crashed && f.assist.app?.stage !== 'final'; t += 1 / 60) {
      if (f.pendingThrottle != null) { st.throttle = f.pendingThrottle; f.pendingThrottle = null; }
      if (t > 0.5 && !f.assist.app) { f.assist.requestApproach(world); f.assist.app.rw = e; f.assist.app.name = e.name; }
      f.step(1 / 60, st, world);
      const k = f.assist.app && Math.abs(f.assist.app.phiT) > 24 * DEG ? Math.sign(f.assist.app.phiT) : 0;
      if (k) { if (last && k !== last) flips++; last = k; }
    }
    return { flips, ok: f.assist.app?.stage === 'final', say: `${id} ${lat} m beside, ${from}°: ${flips} changes, final after ${t.toFixed(0)} s` };
  };
  const rs = ['a320neo', 'f16'].flatMap((id) => [cross(id, 3500, 3000, 90), cross(id, -3500, 3000, 86), cross(id, 2500, 2000, 94)]);
  check('A turn of more than 100° onto the final keeps its side: at most the turns of the way itself', rs.every((r) => r.ok && r.flips <= 2), rs.map((r) => r.say).join('; '));
}

// ---- a runway that rises or falls -------------------------------------------------------------------------------------
{
  // the flare counted the height from the threshold and the sink from sea level: along a runway that falls by 0.8 % (İstanbul's 34, 35 and 36) 0.7 m/s was
  // the runway's own, and an A320 floated 1.4 km; at 1.4 % it stalled onto it. With "İnişe geç" and by hand, the stick let go at 15 m
  const land = (id, name, percent, own) => {
    const flat = endOf('ist', name), slope = percent / 100, along = (x, z) => (x - flat.x) * flat.dx + (z - flat.z) * flat.dz;
    const world = { ...makeWorld('ist', flat.elevation), getGroundHeight: (x, z) => flat.elevation + slope * Math.max(-flat.displaced, Math.min(flat.length - flat.displaced, along(x, z))) };
    const f = model(id), st = { pitch: 0, roll: 0, yaw: 0, throttle: 0.4, brake: 0 }, d = 5500; let td = null, t = 0;
    f.reset({ x: flat.x - flat.dx * d, z: flat.z - flat.dz * d, heading: flat.course, altitude: flat.elevation + (d + 300) * flat.gsTan, speed: SPECS[id].category === 'fighter' ? 85 : 75 }, world, { approach: true });
    f.setAssist(true); f.on('touchdown', (i) => { td ??= { at: along(f.position.x, f.position.z), sink: f.groundSpeed * slope - i.verticalSpeed }; }); f.step(1 / 30, st, world); if (!own) f.assist.requestApproach(world, [name]);
    for (; t < 250 && !f.crashed && !td; t += 1 / 30) {
      if (f.pendingThrottle != null) { st.throttle = f.pendingThrottle; f.pendingThrottle = null; }
      if (own) {
        const high = f.agl > 15, a = along(f.position.x, f.position.z), lat = (f.position.x - flat.x) * -flat.dz + (f.position.z - flat.z) * flat.dx;
        st.pitch = high ? clamp((flat.elevation + (300 - a) * flat.gsTan - f.position.y + f.gearHeight) * 0.03 - (f.groundSpeed * flat.gsTan + f.velocity.y) * 0.15, -1, 1) : 0;
        st.roll = clamp(-lat * 0.004, -0.5, 0.5); st.throttle = high ? clamp(0.35 + ((f.vSpeeds.vapp || 75) - f.ias) * 0.05, 0, 1) : 0;
      }
      f.step(1 / 30, st, world);
    }
    return { ok: !f.crashed && td && td.at > 200 && td.at < 914 + (percent < -1 ? 60 : 0) && td.sink < (percent > 1 ? 3 : 2), say: `${id} ${percent} %${own ? ' by hand' : ''}: ${f.crashed ? f.crashReason : td ? `${td.at.toFixed(0)} m, ${td.sink.toFixed(1)} m/s` : 'in the air'}` };
  };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), slopes = FIXED.flatMap((id) => [-1.4, -0.8, 0, 0.8, 1.4].flatMap((p) => [land(id, 'LTFM 35R', p, false), land(id, 'LTFM 35R', p, true)]));
  check('A runway that falls or rises by up to 1.4 %: touchdown in the first 914 m, no float and no hard one, with "İnişe geç" and by hand', slopes.every((r) => r.ok), slopes.filter((r) => !r.ok).map((r) => r.say).join('; ') || `${slopes.length} landings`);
  // … and it stays on the wheels: over the first 300 m the height still counted from the threshold, and on Kahramanmaraş's 07 (1.4 % up) an NF-5 bounced, 7 m beside the runway
  {
    const tr = JSON.parse(readFileSync(new URL('../data/tr/runways.json', import.meta.url), 'utf8')), said = [];
    for (const [id, name] of [['nf5', 'LTCN 07'], ['nf5', 'LTCN 25'], ['f16', 'LTCN 07'], ['f4', 'LTCN 07']]) {
      const e = runwayEnds(tr).find((r) => r.name === name), o = runwayEnds(tr).find((r) => r.name === (name === 'LTCN 07' ? 'LTCN 25' : 'LTCN 07')), along = (x, z) => (x - e.x) * e.dx + (z - e.z) * e.dz, L = along(o.x, o.z);
      const world = { ...makeWorld('ist', e.elevation), runways: tr, isOnRunway: (x, z) => along(x, z) > -e.displaced && along(x, z) < L && Math.abs((x - e.x) * -e.dz + (z - e.z) * e.dx) < e.width / 2, getGroundHeight: (x, z) => e.elevation + (o.elevation - e.elevation) * Math.max(0, Math.min(1, along(x, z) / L)) };
      const f = model(id), st = { pitch: 0, roll: 0, yaw: 0, throttle: 0.4, brake: 0 }, d = 5500; let hops = 0, side = 0, t = 0, was = false;
      f.reset({ x: e.x - e.dx * d, z: e.z - e.dz * d, heading: e.course, altitude: e.elevation + (d + 300) * e.gsTan, speed: 85 }, world, { approach: true });
      f.setAssist(true); f.step(1 / 60, st, world); f.assist.requestApproach(world, [name]);
      for (; t < 200 && !f.crashed && !(f.onGround && f.groundSpeed < 30); t += 1 / 60) {
        if (f.pendingThrottle != null) { st.throttle = f.pendingThrottle; f.pendingThrottle = null; } f.step(1 / 60, st, world);
        if (f.onGround && !was) hops++; was = f.onGround; if (hops) side = Math.max(side, Math.abs((f.position.x - e.x) * -e.dz + (f.position.z - e.z) * e.dx));
      }
      said.push({ ok: !f.crashed && hops === 1 && side < e.width / 2 - 5, say: `${id} ${name}: ${f.crashed ? f.crashReason : `${hops} touchdowns, ${side.toFixed(1)} m beside`}` });
    }
    check('… and down once, on the runway: Kahramanmaraş 07 and 25', said.every((r) => r.ok), said.map((r) => r.say).join('; '));
  }
  // the wheel brakes at 0.6 stopped a fighter in 1,200 m whatever was left of the runway; all of them do it in 770 m
  const stop = (id, name) => {
    const e = endOf('sf', name), world = makeWorld('sf', e.elevation), f = model(id), st = { pitch: 0, roll: 0, yaw: 0, throttle: 0.4, brake: 0 }, d = 5500, L = e.length - e.displaced, along = () => (f.position.x - e.x) * e.dx + (f.position.z - e.z) * e.dz; let most = 0, t = 0;
    f.reset({ x: e.x - e.dx * d, z: e.z - e.dz * d, heading: e.course, altitude: e.elevation + (d + 300) * e.gsTan, speed: SPECS[id].category === 'fighter' ? 85 : 75 }, world, { approach: true });
    f.setAssist(true); f.step(1 / 30, st, world); f.assist.requestApproach(world, [name]);
    for (; t < 250 && !f.crashed && !(f.onGround && f.groundSpeed < 1); t += 1 / 30) { if (f.pendingThrottle != null) { st.throttle = f.pendingThrottle; f.pendingThrottle = null; } f.step(1 / 30, st, world); if (f.onGround) most = Math.max(most, f.assist.out.brake); }
    return { ok: !f.crashed && along() < L && (L < 3000 || most < 0.65), say: `${id} ${name} (${L.toFixed(0)} m): ${f.crashed ? f.crashReason : `${along().toFixed(0)} m, brake ${most.toFixed(2)}`}` };
  };
  const short = [['b737', 'KOAK 28L'], ['f16', 'KOAK 28L'], ['f22', 'KOAK 28L'], ['kaan', 'KOAK 28L'], ['nf5', 'KSFO 01L'], ['f35', 'KOAK 28L'], ['f4', 'KOAK 28L'], ['f16', 'KSFO 28R'], ['nf5', 'KSFO 28R']].map((a) => stop(...a));
  check('A short runway: the brakes as hard as it takes to stop on it; on a long one as before', short.every((r) => r.ok), short.map((r) => r.say).join('; '));
}

// ---- mountains ahead of the autopilot ---------------------------------------------------------------------------------
{
  // rising ground with ridges on it, flown at with nobody at the stick: the autopilot kept the height set and flew into it with the assist on, and the
  // assist alone climbed at 6° (10° a fighter) whatever stood there, level again as soon as the warning went out
  const mountain = (k, a, l, top) => ({ ...makeWorld('sf', 4), runways: null, getGroundHeight: (x, z) => { const d = -z - 5000; return d < 0 ? 4 : 4 + Math.min(top, d * k) + a * (1 - Math.cos(d / l)); } });
  const go = (id, world, { ap = true, h = 300, secs = 130 } = {}) => {
    const f = model(id), st = { pitch: 0, roll: 0, yaw: 0, throttle: 0.6, brake: 0 }, said = [];
    f.reset({ x: 0, z: 0, heading: 0, altitude: h, speed: SPECS[id].category === 'fighter' ? 180 : 130 }, world, { approach: false, gearDown: false, flapIndex: 0 });
    f.setAssist(true); f.step(0, st, world); if (ap) f.command('autopilot');
    f.on('autopilot', (e) => said.push(e.reason)); let top = 0;
    for (let i = 0; i < secs * 30 && !f.crashed; i++) { if (f.pendingThrottle != null) { st.throttle = f.pendingThrottle; f.pendingThrottle = null; } f.step(1 / 30, st, world); top = Math.max(top, f.position.y); }
    return { f, said, top, say: `${id} ${f.crashed ? f.crashReason : `over it (${top.toFixed(0)} m)`}` };
  };
  const steep = [[0.1, 60, 400, 900], [0.08, 90, 600, 1200], [0.15, 0, 1, 1500]].map((m) => mountain(...m));
  const over = FIXED.flatMap((id) => steep.map((w) => go(id, w)));
  check('Autopilot on, a mountain ahead: after a second of the warning the assist takes over and climbs over it', over.every((r) => !r.f.crashed && !r.f.autopilot.on && r.said[0] === 'assist'), over.filter((r) => r.f.crashed || r.said[0] !== 'assist').map((r) => r.say).join('; ') || `${over.length} flights`);
  const alone = FIXED.flatMap((id) => steep.map((w) => go(id, w, { ap: false })));
  check('… and so it does with the autopilot off and nobody at the stick', alone.every((r) => !r.f.crashed), alone.filter((r) => r.f.crashed).map((r) => r.say).join('; ') || `${alone.length} flights`);
  // the crest of a ridge, at its height narrower than the way between two points the warning looks at: it goes on and off
  const ridge = (top, at) => ({ ...steep[0], getGroundHeight: (x, z) => Math.max(4, top - Math.abs(-z - at)) });
  const thin = FIXED.flatMap((id) => [355, 370].flatMap((top) => [9000, 9060, 9120].map((at) => go(id, ridge(top, at), { secs: 90 }))));
  check('… over the crest of a ridge too, where the warning goes on and off', thin.every((r) => !r.f.crashed), thin.filter((r) => r.f.crashed).map((r) => r.say).join('; ') || `${thin.length} flights`);
  // who holds the stick has the limit there has always been (6°, 10° a fighter)
  const held = FIXED.map((id) => {
    const f = model(id), st = { pitch: 0, roll: 0, yaw: 0, throttle: 0.6, brake: 0 }; let most = -1, warned = 0;
    f.reset({ x: 0, z: 0, heading: 0, altitude: 300, speed: SPECS[id].category === 'fighter' ? 180 : 130 }, steep[2], { approach: false, gearDown: false, flapIndex: 0 }); f.setAssist(true);
    for (let i = 0; i < 100 * 30 && !f.crashed; i++) { st.roll = i % 45 < 6 ? (i % 90 < 45 ? 0.2 : -0.2) : 0; if (f.pendingThrottle != null) { st.throttle = f.pendingThrottle; f.pendingThrottle = null; } f.step(1 / 30, st, steep[2]); if (f.warnings.pullUp) { warned++; most = Math.max(most, f.assist.gFloor); } }
    return { id, warned, most: most * 180 / Math.PI, limit: SPECS[id].category === 'fighter' ? 10 : 6 };
  });
  check('… but not steeper than ever for one who keeps moving the stick', held.every((r) => r.warned > 30 && r.most < r.limit + 0.01), held.map((r) => `${r.id} ${r.most.toFixed(1)}°`).join('; '));
  const clear = FIXED.flatMap((id) => [go(id, steep[0], { h: 1300 }), go(id, makeWorld('sf', 4), { h: 60, secs: 60 })]);
  check('… the autopilot stays on well above the mountain, and low over flat ground', clear.every((r) => r.f.autopilot.on && !r.f.crashed), clear.filter((r) => !r.f.autopilot.on).map((r) => r.say).join('; '));
  // on its way down to a low height set it levels off by itself: the warning sounds on the way (fighters come down at 40 m/s), and it stays on; a ridge
  // above the height set is another thing
  const lower = FIXED.flatMap((id) => [[1500, 100, null], [800, 60, null], [1500, 100, ridge(400, 16000)]].map(([h, to, hill]) => {
    const f = model(id), world = hill || makeWorld('sf', 4), st = { pitch: 0, roll: 0, yaw: 0, throttle: 0.6, brake: 0 }, said = []; let warned = 0;
    f.reset({ x: 0, z: 0, heading: 0, altitude: 4 + h, speed: SPECS[id].category === 'fighter' ? 200 : 130 }, world, { approach: false, gearDown: false, flapIndex: 0 });
    f.setAssist(true); f.step(0, st, world); f.command('autopilot'); f.on('autopilot', (e) => said.push(e.reason));
    for (let i = 0; i < 220 * 30 && !f.crashed; i++) { if (f.pendingThrottle != null) { st.throttle = f.pendingThrottle; f.pendingThrottle = null; } st.pitch = f.autopilot.on && f.autopilot.altitude > 4 + to ? -1 : 0; f.step(1 / 30, st, world); warned += f.warnings.pullUp; }
    return { ok: !f.crashed && (hill ? said[0] === 'assist' : f.autopilot.on && Math.abs(f.position.y - 4 - to) < 30), warned, hill, say: `${id} ${h} → ${to}${hill ? ', a ridge' : ''}: ${f.crashed ? f.crashReason : `${f.position.y.toFixed(0)} m`} [${said}]` };
  }));
  check('… and on its way down to a low height over flat ground, the warning sounding or not; not with a ridge above that height', lower.every((r) => r.ok) && lower.some((r) => !r.hill && r.warned > 60), lower.filter((r) => !r.ok).map((r) => r.say).join('; '));
  // down the glide path of a runway it is the autopilot's own business
  const down = ['a320neo', 'b737'].map((id) => {
    const f = model(id), world = makeWorld('sf', 4), e = endOf('sf', 'KSFO 28R'), st = { pitch: 0, roll: 0, yaw: 0, throttle: 0.4, brake: 0 }, said = [];
    f.reset({ x: e.x - e.dx * 9000, z: e.z - e.dz * 9000, heading: e.course, altitude: 480, speed: 75 }, world, { approach: true });
    f.setAssist(true); f.step(0, st, world); f.command('autopilot'); f.on('autopilot', (q) => said.push(q.reason));
    for (let i = 0; i < 200 * 30 && !f.crashed && !f.onGround; i++) { if (f.pendingThrottle != null) { st.throttle = f.pendingThrottle; f.pendingThrottle = null; } f.step(1 / 30, st, world); }
    return { f, said, say: `${id} ${f.crashed ? f.crashReason : f.onGround ? 'landed' : 'in the air'} [${said}]` };
  });
  check('… and lands an airliner on its own as before', down.every((r) => !r.f.crashed && r.f.onGround && !r.said.includes('assist')), down.map((r) => r.say).join('; '));
}

// ---- every engine out ------------------------------------------------------------------------------------------------
{
  let F = null;   // (the aircraft of the flight running)
  /** Hands off from `s` metres before the end `rw` (`side` to its right, heading off by `turn`), every engine out at 4 s, "İnişe geç" at 8 s. */
  const glide = (id, map, rw, { s = 12000, side = 0, turn = 0, alt = 7000 * 0.3048, press = 8, out = 4, stick = null, water = null, elev = 20, until = 700, gear = false, brake = 0, speed = 250 * KT } = {}) => {
    const e = endOf(map, rw), world = makeWorld(map, elev, water), f = model(id), st = { pitch: 0, roll: 0, yaw: 0, throttle: 0.5, brake: 0 };
    f.reset({ x: e.x - e.dx * s - e.dz * side, z: e.z - e.dz * s + e.dx * side, heading: e.course + turn, altitude: alt, speed: speed || undefined }, world, { approach: false, gearDown: gear, flapIndex: 0 });
    f.setAssist(true);
    F = f;
    const r = { f, td: null, said: [], slow: 0, gearUp: true, ahead: false, swung: false };
    f.on('assist', (i) => r.said.push(i.type)); f.on('touchdown', (i) => { r.td ||= { on: i.onRunway, kt: f.ias / KT, along: f.assist.app ? f.assist.app.along : NaN }; });
    for (let i = 0; i < until * 60; i++) {
      const t = r.t = i / 60;
      if (f.pendingThrottle != null) { st.throttle = f.pendingThrottle; f.pendingThrottle = null; }
      if (i === out * 60) f.failures.inject((SPECS[id].engines || 1) > 1 ? 'engineAll' : 'engine', { index: 0, restartable: false });
      if (i === press * 60) f.assist.requestApproach(world);
      if (stick) stick(st, t);
      if (r.td) st.brake = brake;
      f.step(1 / 60, st, world);
      if (f.assist.app && f.assist.app.ahead) r.ahead = true;
      if (f.assist.app && f.assist.app.swung) r.swung = true;
      if (t > out + 5 && f.agl > 80 && f.ias < f.vSpeeds.vs1g * 1.12) r.slow++;
      if (f.gearHandleDown) r.gearUp = false;
      if (f.crashed || f.ditched || (f.onGround && f.groundSpeed < 0.5)) break;
    }
    r.ok = !!(r.td && r.td.on && !f.crashed && f.groundSpeed < 0.5 && world.isOnRunway(f.position.x, f.position.z));   // (and not off its side)
    r.say = `${id} ${rw} ${r.ok ? 'landed' : f.ditched ? 'ditched' : f.crashReason || (r.td ? 'off the runway' : 'still flying')}${r.td ? ` touched at ${r.td.kt.toFixed(0)} kt, ${r.td.along.toFixed(0)} m before the threshold` : f.assist.app ? ` ${f.assist.app.along.toFixed(0)} m before the threshold` : ''}`;
    return r;
  };
  const say = (rs) => rs.filter((r) => !r.ok).map((r) => r.say).join('; ') || `${rs.length}/${rs.length}`;
  // the engine-out missions of both maps (6000 – 8000 ft on the extended centreline)
  const F16 = [['sf', 'KSFO 28L', 12000], ['sf', 'KSFO 28R', 14000], ['ist', 'LTFJ 06L', 12000], ['ist', 'LTBA 05', 12000], ['ist', 'LTFJ 06R', 12500], ['ist', 'LTFM 35R', 12000]];
  const ms = F16.flatMap(([map, rw, s]) => [6000, 8000].map((ft) => glide('f16', map, rw, { s, alt: ft * 0.3048, elev: map === 'sf' ? 4 : endOf(map, rw).elevation })));
  check('Engine out, F-16 missions, "İnişe geç" and hands off: glides down onto a runway and stops, every time', ms.every((r) => r.ok), say(ms));
  check('Engine out: the glide never gets near the stall, and nothing asks for power', ms.every((r) => !r.slow && !r.said.includes('power') && !r.said.includes('pullUp')), ms.map((r) => r.slow).join());
  // beside the runway, flying the other way (every fighter), and across it
  const fs = ['f16', 'f22', 'f35', 'kaan', 'nf5', 'f4'].map((id) => glide(id, 'ist', 'LTFJ 06R', { s: -3000, side: 5000, turn: 2.8, alt: 3200, elev: 90 }))
    .concat(['f16', 'f22', 'f35', 'kaan'].map((id) => glide(id, 'ist', 'LTFJ 06R', { s: 5000, side: 6000, turn: -1.6, alt: 3200, elev: 90 })));
  check('Engine out: every fighter from beside the runway, and four from across it: on a runway', fs.every((r) => r.ok), say(fs));
  // the engine dies on an approach already running; the player pushes and banks for a moment on the way down
  const run = glide('f16', 'ist', 'LTFJ 06R', { s: 14000, side: 1500, alt: 2600, press: 2, out: 12, elev: 90 });
  const push = glide('f16', 'ist', 'LTFJ 06R', { alt: 2600, elev: 90, stick: (st, t) => { st.pitch = t > 25 && t < 26.5 ? -0.6 : 0; st.roll = t > 35 && t < 36 ? 0.7 : 0; } });
  check('Engine out on a running approach, and with a short stick input on the way down: on a runway', run.ok && push.ok, say([run, push]));
  // the ways a player gets there: gear down before the press, a late press, full brakes, straight on before the turn, a turn missed by a little
  const at = (id, s, side, turn, alt, more) => glide(id, 'ist', 'LTFJ 06R', { s, side, turn, alt, elev: 90, ...more });
  const down = ['f16', 'f22', 'f35', 'kaan'].flatMap((id) => [at(id, -3000, 5000, 2.8, 3200, { gear: true }), at(id, 5000, 6000, -1.6, 3200, { gear: true })]);
  check('Engine out, the gear already down: planned with its drag, on a runway', down.every((r) => r.ok), say(down));
  const late = ['f16', 'f22', 'nf5', 'f4'].flatMap((id) => [44, 64].map((press) => at(id, -3000, 5000, 2.8, 4200, { press })));
  check('Engine out, "İnişe geç" 40 and 60 s later: on a runway', late.every((r) => r.ok), say(late));
  const full = ['f16', 'f22', 'nf5', 'f4'].map((id) => at(id, 12000, 0, 0, 2130, { brake: 1 }));
  check('Engine out, full brakes after the touchdown: straight, and stops on the runway', full.every((r) => r.ok), say(full));
  // straight in with a runway ahead at once: the gear waits for the height its own drag needs (these two's own numbers, not their category's, before anything is measured)
  const own = [['f4', 12000, 8], ['f4', 12000, 9], ['f4', 15000, 8], ['f4', 15000, 10], ['nf5', 12000, 8.5], ['nf5', 12000, 9], ['nf5', 15000, 8.5], ['nf5', 15000, 9]]
    .map(([id, s, deg]) => at(id, s, 0, 0, 90 + s * Math.tan(deg * DEG), { out: 0.5, press: 2.5, speed: 0 }));
  check('F-4 and NF-5 without engines, straight in: the gear not so early that they come down short of the runway', own.every((r) => r.ok), say(own));
  // stopped on the runway: not a word of a take-off with dead engines, the lever left alone, pushed, or pushed while it still rolls
  const quiet = [['f16', 0], ['f16', 1], ['a320neo', 0], ['a320neo', 1], ['f16', 2]].map(([id, how]) => {
    const r = at(id, 12000, 0, 0, 2130, how === 2 ? { stick: (st) => { if (F.onGround && F.groundSpeed < 60) st.throttle = Math.min(1, st.throttle + 0.02); } } : undefined), f = r.f, world = makeWorld('ist', 90), heard = new Set(), n = r.said.length;
    for (let i = 0; i < 15 * 60; i++) { f.step(1 / 60, { pitch: 0, roll: 0, yaw: 0, throttle: how ? Math.min(0.5, i / 300) : 0, brake: 0 }, world); if (f.assist.cue) heard.add(f.assist.cue); }
    for (const k of r.said) if (k === 'takeoffPower') heard.add(k);
    return { ok: r.ok && !heard.size && f.groundSpeed < 0.5, say: `${r.say}: ${[...heard].join(', ') || '-'}` };
  });
  check('Engine out, stopped on the runway: not a word of a take-off, whatever the lever does', quiet.every((r) => r.ok), quiet.map((r) => r.say).join('; '));
  const heli = [false, true].map((dead) => {
    const f = model('uh60'), world = makeWorld('ist', 90), heard = new Set(); f.reset({ x: 0, z: 0, heading: 0 }, world, {}); f.setAssist(true); f.on('assist', (i) => heard.add(i.type));
    if (dead) f.failures.inject('engineAll', { restartable: false });
    for (let i = 0; i < 8 * 60; i++) { f.step(1 / 60, { pitch: 0, roll: 0, yaw: 0, throttle: i < 240 ? 0 : 0.2, brake: 0 }, world); if (f.assist.cue) heard.add(f.assist.cue); }
    return heard;
  });
  check('… nor for the helicopter; with its engines both the word and the lift-off are there', !heli[1].has('lift') && !heli[1].has('takeoffPower') && heli[0].has('lift') && heli[0].has('takeoffPower'), heli.map((h) => [...h].join(', ') || '-').join(' / '));
  // no nose-wheel steering without hydraulics: the rudder alone has to keep it on the runway
  const roll = [at('nf5', 6000, 2500, -1.2, 2900), at('nf5', 6000, -2500, 1.2, 2900), at('nf5', 0, 4000, -2.2, 2900), at('nf5', 0, -4000, 2.2, 2900), at('f4', -3000, 4000, 2.4, 3700), at('f4', -3000, -4000, -2.4, 3700)];
  check('Engine out, the roll-out after a turn onto the final: stays on the runway', roll.every((r) => r.ok), say(roll));
  const on = [at('f16', 9000, 1500, 0.3, 4500), at('f16', 15000, 4000, 0.5, 6000), at('kaan', 15000, 4000, 0.5, 6000)];
  check('Engine out, too high for the turn: straight on first, then around and onto a runway', on.every((r) => r.ok && r.ahead), say(on));
  const miss = [at('f16', 7000, 3000, -0.8, 3400), at('f16', 7000, -3000, 0.8, 3400)];
  check('Engine out, the last turn missed by a little: onto the final, not once more around', miss.every((r) => r.ok), say(miss));
  // the player goes on tapping keys: a push of 1.6 s and a bank of 1 s in every 11 s
  const taps = (st, t) => {
    const k = t > 10 ? (t - 10) % 11 : 99, p = k < 1.6 ? -1 : 0, q = k > 5 && k < 6 ? (Math.floor((t - 10) / 11) % 2 ? 1 : -1) : 0;
    st.pitch += Math.max(-0.05, Math.min(0.05, p - st.pitch)); st.roll += Math.max(-0.05, Math.min(0.05, q - st.roll));
  };
  const keys = [at('f16', 12000, 0, 0, 2400, { stick: taps }), at('kaan', -3000, 5000, 2.8, 3400, { stick: taps })];
  check('Engine out, the player goes on tapping keys: the path stays near the planned one, on a runway', keys.every((r) => r.ok), say(keys));
  // no button, the stick full forward: caught above the ground, on the glide's speed and not steeper than its angle
  const caught = ['f16', 'nf5', 'f4', 'f22'].map((id) => { let vs = 0; const r = at(id, 60000, 0, 0, 1500, { press: 9999, until: 300, stick: (st, t) => { st.pitch = t > 8 ? -1 : 0; if (F.agl > 3 && F.agl < 15) vs = Math.min(vs, F.verticalSpeed); } }); return { ...r, vs, id }; });
  check('Engine out, no button and the stick full forward: the pull-up ends in the glide, never near the stall', caught.every((r) => !r.slow && r.vs > -12), caught.map((r) => `${r.id} ${r.vs.toFixed(1)} m/s`).join('; '));
  // every engine out just after the lift-off, the button a second later: the runway still below, straight ahead
  const lift = (id, rw, height) => {
    const e = endOf('ist', rw), world = makeWorld('ist', 90), f = model(id), st = { pitch: 0, roll: 0, yaw: 0, throttle: 1, brake: 0 };
    f.reset({ x: e.px + e.dx * 40, z: e.pz + e.dz * 40, heading: e.course }, world, {});
    f.setAssist(true);
    let out = -1, name = '', on = false;
    f.on('touchdown', (i) => { if (out >= 0 && i.onRunway) on = true; });
    for (let i = 0; i < 300 * 60; i++) {
      const t = i / 60;
      if (f.pendingThrottle != null) { st.throttle = f.pendingThrottle; f.pendingThrottle = null; }
      if (out < 0) {
        st.throttle = 1; st.pitch = f.ias > f.vSpeeds.vr && f.agl < 4 ? 0.7 : 0;
        if (!f.onGround && f.agl >= height) { out = t; f.failures.inject((SPECS[id].engines || 1) > 1 ? 'engineAll' : 'engine', { index: 0, restartable: false }); }
      } else if (!name && t >= out + 1) { f.assist.requestApproach(world); name = f.assist.app ? f.assist.app.name : 'none'; }
      f.step(1 / 60, st, world);
      if (f.crashed || (out >= 0 && f.onGround && f.groundSpeed < 0.5)) break;
    }
    return { ok: on && !f.crashed && name === rw && f.groundSpeed < 0.5, say: `${id} ${rw} from ${height} m: ${name}${f.crashed ? `, ${f.crashReason}` : ''}` };
  };
  const lo = ['f16', 'f22', 'f35', 'kaan', 'f4'].flatMap((id) => ['LTFM 35R', 'LTFM 17L'].flatMap((rw) => [10, 45].map((h) => lift(id, rw, h))));
  check('Engine out just after the lift-off: back onto the runway below, no turn', lo.every((r) => r.ok), say(lo));
  // ---- one engine lost on the take-off roll at take-off power: the rudder keeps an airliner on the runway; too slow for it, the power comes off
  const runUp = (id, v, { key = 0, close = false, wind = 0 } = {}) => {
    const e = endOf('ist', 'LTFM 35R'), world = makeWorld('ist', 90), f = model(id), st = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0 };
    if (wind) f.setWeather({ windFromDeg: (e.course / DEG + 90 + 360) % 360, windKt: wind, turbulence: 'light', seed: 7 });
    f.reset({ x: e.px + e.dx * 40, z: e.pz + e.dz * 40, heading: e.course }, world, {}); f.setAssist(true);
    let out = -1, off = 0, cut = false;
    for (let i = 0; i < 100 * 60; i++) {
      const t = i / 60;
      if (f.pendingThrottle != null) { if (out >= 0 && f.pendingThrottle === 0) cut = true; f.pendingThrottle = null; }
      if (v && out < 0 && f.groundSpeed >= v * KT) { out = t; f.failures.inject('engine', { index: 0, restartable: false }); }
      const stop = cut || (close && out >= 0 && t > out + 1.5);
      st.throttle = stop ? 0 : Math.min(1, t / 2); st.brake = stop ? 0.6 : 0; st.yaw = out >= 0 && t > out + 0.7 && f.onGround ? key : 0;
      f.step(1 / 60, st, world);
      if (f.onGround) off = Math.max(off, Math.abs(-(f.position.x - e.px) * e.dz + (f.position.z - e.pz) * e.dx));
      if (f.crashed || (f.onGround ? out >= 0 && t > out + 3 && f.groundSpeed < 1 : f.agl > 60)) break;
    }
    return { ok: !f.crashed && off < 15 && (f.onGround ? f.groundSpeed < 1 : f.agl > 60) && cut === (id === 'a320neo' && (v === 30 || v === 60)), say: `${id} ${v} kt${key ? ' key' : ''}${close ? ' closed' : ''}${wind ? ` wind ${wind}` : ''}: ${off.toFixed(0)} m${cut ? ', power off' : ''}${f.crashed ? `, ${f.crashReason}` : ''}` };
  };
  const one = ['a320neo', 'b737'].flatMap((id) => [runUp(id, 30), runUp(id, 60), runUp(id, 80), runUp(id, 80, { key: 1 }), runUp(id, 120), runUp(id, 120, { close: true })]);
  check('One engine lost on the take-off roll, take-off power held: an airliner stays on the runway', one.every((r) => r.ok), say(one));
  // stopped, then take-off power once more with the dead engine: the rudder helps from standstill (from 12 m/s on it came 30° too late: 580 m beside the
  // runway), and where it is not enough the power comes off again, not once in a flight
  const secondTry = (id) => {
    const e = endOf('ist', 'LTFM 35R'), world = makeWorld('ist', 90), f = model(id), st = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0 }, cuts = [0, 0];
    f.reset({ x: e.px + e.dx * 40, z: e.pz + e.dz * 40, heading: e.course }, world, {}); f.setAssist(true);
    let roll = 0, from = 0, hold = false, off = 0, fail = 0, end = '';
    for (let i = 0; i < 120 * 60 && !end; i++) {
      const t = i / 60;
      if (f.pendingThrottle != null) { if (fail && f.pendingThrottle === 0) { cuts[roll]++; hold = true; } f.pendingThrottle = null; }
      if (!fail && f.groundSpeed >= 30 * KT) { fail = t; f.failures.inject('engine', { index: 0, restartable: false }); }
      if (!roll && fail && t > fail + 1) hold = true;   // (the pilot stops the first one)
      if (hold && f.groundSpeed < 0.5) { if (roll) end = 'stopped'; hold = false; roll = 1; from = t + 2; }
      st.throttle = hold || t < from ? 0 : Math.min(1, (t - from) / 2); st.brake = hold ? 0.6 : 0;
      f.step(1 / 60, st, world); if (f.onGround) off = Math.max(off, Math.abs(-(f.position.x - e.px) * e.dz + (f.position.z - e.pz) * e.dx));
      if (f.crashed) end = 'crashed'; else if (f.agl > 60) end = 'flying';
    }
    return { ok: (end === 'stopped' || end === 'flying') && roll === 1 && off < 15, say: `${id}: ${off.toFixed(0)} m, power off ${cuts.join(' and ')}, ${end || 'still rolling'}` };
  };
  const twice = ['a320neo', 'b737'].map(secondTry);
  check('… and take-off power once more from standstill, with the dead engine: straight on, or stopped again', twice.every((r) => r.ok), twice.map((r) => r.say).join('; '));
  // (the 737 pointed straight needs no cut: on its model's wheels it holds the centreline, and takes off)
  // the key held down (or for a while): the lever climbs again each time the assist shuts it (nose wheel and brakes hold it now; it was 1.4 km beside the runway)
  const pushed = (id, nose, secs) => {
    const e = endOf('ist', 'LTFM 35R'), world = makeWorld('ist', 90), f = model(id), st = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0 }, told = { takeoffPower: 0, powerCut: 0 };
    f.reset({ x: e.px + e.dx * 600, z: e.pz + e.dz * 600, heading: e.course + nose * DEG }, world, {}); f.setAssist(true); f.failures.inject('engine', { index: 0, restartable: false }); f.on('assist', (i) => { if (i.type in told) told[i.type]++; });
    let off = 0, ran = 0; const away = id === 'b737' && !nose; for (let i = 0; i < (away ? 120 : 40) * 60 && !f.crashed && f.agl < 60; i++) { if (f.pendingThrottle != null) { st.throttle = f.pendingThrottle; f.pendingThrottle = null; } if (i > 60 && i < 60 + secs * 60) st.throttle = Math.min(1, st.throttle + 0.45 / 60); f.step(1 / 60, st, world); if (f.onGround) { off = Math.max(off, Math.abs(-(f.position.x - e.px) * e.dz + (f.position.z - e.pz) * e.dx)); ran = (f.position.x - e.px) * e.dx + (f.position.z - e.pz) * e.dz; } }
    return { ok: !f.crashed && off < 15 && told.takeoffPower === 1 && (told.powerCut === 1 ? f.groundSpeed < 0.5 : !told.powerCut && away && f.agl >= 60 && ran < e.length), say: `${id} ${nose}° ${secs} s: ${off.toFixed(0)} m, ${f.groundSpeed.toFixed(1)} m/s, ${f.onGround ? 'on the ground' : `off at ${ran.toFixed(0)} m`}, told ${told.takeoffPower} + ${told.powerCut}` };
  };
  const lever = ['a320neo', 'b737'].flatMap((id) => [0, 6, -6].flatMap((nose) => [2, 9, 40].map((secs) => pushed(id, nose, secs))));
  check('… with the throttle key held down too: it stops once, is told why once, and stands (or stays straight on, and is off before the runway ends)', lever.every((r) => r.ok), lever.filter((r) => !r.ok).map((r) => r.say).join('; ') || `${lever[0].say}; ${lever[9].say}`);
  const gusty = ['a320neo', 'b737'].flatMap((id) => [15, 25].map((kt) => runUp(id, 0, { wind: kt })));
  check('Take-off in a cross wind of 15 and 25 kt, hands off: an airliner stays near the centreline', gusty.every((r) => r.ok), say(gusty));
  // ---- a fighter on one engine, hands off after the button: it leans a little to fly straight (11 – 28 m beside the centreline without the
  // trim); from too high it comes down beside the final first; pushed off the final low down it goes around on the live engine, which needs its
  // afterburner with the gear and flaps down (F-4)
  const oneLand = (id, x, z, alt, kt, hdg, { index = 0, wind = 0, fail = 0, push = 0, within = 5 } = {}) => {
    const f = model(id), e = endOf('ist', 'LTFM 35R'), world = makeWorld('ist', 90), st = { pitch: 0, roll: 0, yaw: 0, throttle: 0.6, brake: 0 };
    if (wind) f.setWeather({ windFromDeg: e.course / DEG + 90, windKt: wind });
    f.reset({ x: e.px - e.dx * z - e.dz * x, z: e.pz - e.dz * z + e.dx * x, heading: e.course + hdg * DEG, altitude: 90 + alt, speed: kt * KT }, world); f.setAssist(true);
    let off = NaN, around = 0, q = e;
    f.on('touchdown', (i) => { if (!(off >= 0)) off = i.onRunway ? Math.abs(-(f.position.x - q.px) * q.dz + (f.position.z - q.pz) * q.dx) : Infinity; });
    f.on('assist', (i) => { if (i.type === 'goAround') around++; });
    for (let i = 0; i < 600 * 60 && !(off >= 0) && !f.crashed; i++) {
      if (f.pendingThrottle != null) { st.throttle = f.pendingThrottle; f.pendingThrottle = null; }
      if (i === fail * 60) f.failures.inject('engine', { index, restartable: false });
      if (i === 120) f.assist.requestApproach(world);
      if (f.assist.app) q = f.assist.app.rw;
      if (push && f.assist.app && f.assist.app.stage === 'final' && f.agl < 80) { f._pos.x -= q.dz * push; f._pos.z += q.dx * push; push = 0; }
      f.step(1 / 60, st, world);
    }
    return { ok: off < (around ? 15 : within) && !f.crashed, around, say: `${id}${wind ? ` wind ${wind}` : ''} ${f.crashed ? f.crashReason : off >= 0 ? `${off.toFixed(1)} m` : 'still flying'}${around ? `, around ${around}` : ''}` };
  };
  const oneEng = ['nf5', 'f4', 'f22', 'kaan'].flatMap((id) => [oneLand(id, 1500, 14000, 750, 210, 20), oneLand(id, -1500, 14000, 750, 210, -20, { index: 1, wind: 15 }), oneLand(id, 0, 12000, 600, 220, 0, { fail: 50 })]);
  check('A fighter on one engine lands on the centreline with "İnişe geç"', oneEng.every((r) => r.ok), say(oneEng));
  const high = [oneLand('f4', -1201, 10164, 1137, 206, 13, { index: 1, within: 15 }), oneLand('nf5', 0, 9000, 1300, 260, 0, { within: 15 })].map((r) => ({ ...r, ok: r.ok && !r.around }));
  check('… and from too high: down beside the final first, no go-around', high.every((r) => r.ok), say(high));
  const again = [oneLand('f4', 0, 12000, 600, 206, 0, { index: 1, push: 110 }), oneLand('nf5', 0, 12000, 600, 220, 0, { push: -110 })].map((r) => ({ ...r, ok: r.ok && r.around > 0 }));
  check('… pushed off the final low down: around on the live engine alone, then the same', again.every((r) => r.ok), say(again));
  // ---- airliners: a flatter glide and a longer stop
  const liners = (f) => ['a320neo', 'b737'].flatMap(f);
  const from = liners((id) => [at(id, -3000, 5000, 2.8, 3200), at(id, 12000, 0, 0, 2000), at(id, 10000, 1500, 0.3, 2600), at(id, -6000, -4000, 0, 3600)]);
  check('Airliner without engines, from beside, across and before the runway: glides down onto a runway and stops', from.every((r) => r.ok && !r.slow), say(from));
  const hand = liners((id) => [at(id, -3000, 5000, 2.8, 4200, { press: 54 }), at(id, 12000, 0, 0, 2130, { stick: (st, t) => { st.pitch = t > 25 && t < 26.5 ? -0.6 : 0; st.roll = t > 35 && t < 36 ? 0.7 : 0; } })]);
  check('Airliner without engines, 50 s before the press, and with a short stick input: on a runway', hand.every((r) => r.ok), say(hand));
  // straight in at 5 – 6°, steeper than it glides with the gear: one wide S, then the final
  const wide = liners((id) => [[13000, 5], [13000, 6], [15000, 5.5], [15000, 6.5]].map(([s, deg]) => at(id, s, 0, 0, 90 + (s - 1000) * Math.tan(deg * DEG), { press: 5 })));
  check('Airliner without engines, straight in and too high: a wide S loses it, on the runway', wide.every((r) => r.ok && r.swung), say(wide));
  // out over the sea, no runway in reach: with and without the button it comes down on the water with the gear up
  const sea = liners((id) => [8, 9999].map((press) => at(id, 60000, 3000, 0.4, 1500, { water: () => true, elev: 0, press })));
  check('Airliner without engines, over the sea and no runway in reach: ditches, the gear up', sea.every((r) => r.f.ditched && !r.f.crashed && r.gearUp), sea.map((r) => r.say).join('; '));
  // the look for free water, in the one frame of the press: how much it asks the world (not how long that takes). A wall far out closes every way; one mast is
  // seen wherever it stands on the way
  const look = (blocked) => {
    const f = createFixedWingModel(SPECS.a320neo, {}), st = { pitch: 0, roll: 0, yaw: 0, throttle: 0.5, brake: 0 }, n = { asked: 0 }, q = (v) => { n.asked++; return v; };
    const world = { runways: RUNWAYS.sf, getGroundHeight: () => q(0), isWater: () => q(true), isOnRunway: () => false, getObstacleHeight: (x, z) => q(blocked(x, z, 0) ? 300 : -Infinity), hitTest: (x, y, z, r) => q(y - r < 300 && blocked(x, z, r) ? {} : null) };
    f.reset({ x: 60000, z: 60000, heading: 0, altitude: 700, speed: 110 }, world, { approach: false, gearDown: false, flapIndex: 0 }); f.setAssist(true);
    for (let i = 0; i < 12; i++) { if (i === 5) f.failures.inject('engineAll', { restartable: false }); f.step(1 / 60, st, world); }
    n.asked = 0; f.assist.requestApproach(world); const press = n.asked, psi = f.assist.seaPsi; f.assist.app = null;
    return { f, world, press, psi };
  };
  const shut = look((x, z, r) => { const d = Math.hypot(x - 60000, z - 60000); return d > 9000 - r && d < 9400 + r; }), open = look(() => false);
  check('Airliner without engines, no way free: the look at every one of them asks the world little', Number.isNaN(shut.psi) && Number.isFinite(open.psi) && shut.press < 2000 && open.press < 1400, `${shut.press} questions with every way closed, ${open.press} with the first one free`);
  let mast = null; const post = look((x, z, r) => !!mast && Math.hypot(x - mast.x, z - mast.z) < 4 + r), missed = [];
  for (let d = 2000; d <= 13000; d += 7) for (const side of [-70, -30, 0, 45, 70]) {
    mast = null; const s = 700 / Math.tan(post.f.assist.gClean); if (!post.f.assist._seaAhead(post.world, 60000, 60000, 0, 700)) { missed.push('no way without a mast'); break; }
    mast = { x: 60000 + side, z: 60000 - d }; if (d > Math.max(s - 4000, 0) && d < s + 2000 && post.f.assist._seaAhead(post.world, 60000, 60000, 0, 700)) missed.push(`${d.toFixed(0)} m, ${side}`);
  }
  check('… and a single mast is in the way wherever it stands', !missed.length, missed.slice(0, 6).join('; '));
  // a strip of land 26 m wide across the water it would float on to: seen between the coarse points too
  const reach = 700 / Math.tan(post.f.assist.gClean), unseen = []; let strip = 0, strips = 0; mast = null;
  const isle = { ...post.world, isWater: (x, z) => !(60000 - z > strip && 60000 - z < strip + 26) };
  for (strip = reach + 650; strip < reach + 1950; strip += 7, strips++) if (post.f.assist._seaAhead(isle, 60000, 60000, 0, 700)) unseen.push(`${strip.toFixed(0)} m`);
  check('… and so is a strip of land 26 m wide', !unseen.length && strips > 100, unseen.slice(0, 6).join('; ') || `${strips} places`);
  // the ditching missions with the button pressed (their daily headings and heights; a runway is in reach of some of them, just): down on
  // the runway or on the water, never short of the runway with the gear out, never low over the water in a turn that does not end
  const ditch = (map, name, id, press, hdg, ft, shore = Infinity) => {   // shore: land from so many metres east of the start
    const M = (map === 'sf' ? SF_MISSIONS : IST_MISSIONS).find((m) => m.id === name), s = M.build({ ...M.params, hdg, altFt: ft }).start;
    const ends = runwayEnds(RUNWAYS[map]), off = (x, z) => ends.every((e) => { const px = x - e.px, pz = z - e.pz, al = Math.max(0, Math.min(e.length, px * e.dx + pz * e.dz)); return Math.hypot(px - al * e.dx, pz - al * e.dz) > 300; });
    const world = makeWorld(map, 0, (x, z) => x < s.x + shore && off(x, z)), f = model(id), st = { pitch: 0, roll: 0, yaw: 0, throttle: 0.5, brake: 0 };
    let on = false, rw = 'none', turned = 0;
    f.reset({ x: s.x, z: s.z, heading: s.hdg * DEG, altitude: s.alt, speed: s.kt * KT }, world, { approach: false, gearDown: false, flapIndex: 0 }); f.setAssist(true);
    f.on('touchdown', (i) => { on ||= i.onRunway; });
    for (let i = 0; i < 300 * 30; i++) {
      if (f.pendingThrottle != null) { st.throttle = f.pendingThrottle; f.pendingThrottle = null; }
      if (i === 91) f.failures.inject('engineAll', { restartable: false });
      if (i === press * 30 + 1) { f.assist.requestApproach(world); if (f.assist.app) rw = f.assist.app.name; }
      f.step(1 / 30, st, world);
      if (!f.assist.app && i > press * 30 + 1) turned = Math.max(turned, Math.abs(((f.heading - s.hdg + 540) % 360) - 180));
      if (f.crashed || f.ditched || (on && f.groundSpeed < 0.5)) break;
    }
    return { ok: !f.crashed && (f.ditched || on), on, turned, up: !f.gearHandleDown, say: `${id} ${press} s ${hdg}° ${ft} ft → ${rw} ${f.crashed ? f.crashReason : f.ditched ? 'ditched' : on ? 'landed' : 'still flying'}` };
  };
  const bay = liners((id) => [
    ...[[5, 80, 2000], [5, 90, 2000], [5, 100, 2000], [12, 70, 2500], [12, 90, 2000], [12, 110, 2000], [25, 90, 2500], [25, 110, 2000]].map((c) => ditch('sf', 'ditch', id, ...c)),
    ...[[5, 220, 2200], [5, 230, 2200], [25, 220, 2200]].map((c) => ditch('ist', 'ist-marmara', id, ...c)),
  ]);
  check('Airliner without engines, the ditching missions with "İnişe geç": on the runway or on the water, alive', bay.every((r) => r.ok) && bay.some((r) => r.on), say(bay));
  // pressed late: the runway just out of reach, and the shore straight ahead: turned to the free water at once, the gear up
  const shore = liners((id) => [[30, 76, 3000, 11000], [30, 70, 2500, 9000], [25, 110, 2000, 7500], [40, 94, 3000, 11000], [50, 76, 3000, 11000]].map((c) => ditch('sf', 'ditch', id, ...c)));
  check('… pressed late, land straight ahead: turned to where the water is free, the gear up', shore.every((r) => r.ok && (r.on || r.up)) && shore.filter((r) => r.turned > 25).length > 5, shore.map((r) => `${r.say} ${r.turned.toFixed(0)}°`).join('; '));
}

// ---- report --------------------------------------------------------------------------------------------------------
const pad = Math.max(...results.map((r) => r.name.length));
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(pad)}  ${r.detail}`);
console.log(`\nNovice success, assisted vs without (same seeds):`);
if (summary.takeoff) console.log(`  take-off: ${summary.takeoff.on}/${summary.takeoff.n} vs ${summary.takeoff.off}/${summary.takeoff.n}`);
if (summary.landing) console.log(`  landing:  ${summary.landing.on}/${summary.landing.n} vs ${summary.landing.off}/${summary.landing.n}`);
if (summary.heli) console.log(`  UH-60 lift-off: ${summary.heli.on}/${summary.heli.n} vs ${summary.heli.off}/${summary.heli.n}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
