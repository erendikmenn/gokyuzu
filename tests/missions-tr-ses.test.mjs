// The missions' own sounds (src/missions/systems/sound/): the warning receiver's tones and rhythm, the pilot's breath against the load,
// how sound travels (late, Doppler, faster than sound), sirens, the quiet near a monument, what happens when a sound is missing, and what a
// frame costs the audio thread. Run: node tests/missions-tr-ses.test.mjs  (a small Web Audio stand-in; nothing sounds.)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SOUNDS, CUES, CRAFT, NAMES, filesOf, tonesOf, soundsOf } from '../src/missions/systems/sound/catalogue.js';
import { TONES, RWR, samples } from '../src/missions/systems/sound/tones.js';
import { hear, fade, dull, C_SOUND } from '../src/missions/systems/sound/space.js';
import { createBreath } from '../src/missions/systems/sound/breath.js';
import { createRwr, createTicks, createSirens, sirenSpeed } from '../src/missions/systems/sound/cues.js';
import { create } from '../src/missions/systems/sound/index.js';
import { MISSIONS, buildMission, useRunways } from '../src/missions/tr/catalog.js';
import * as airSystem from '../src/missions/systems/air/index.js';

const TYPES = airSystem.TYPES || {};      // (the other aircraft: another part of the missions, perhaps not here yet)
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const rows = [];
const check = (name, ok, detail = '') => rows.push({ name, ok: !!ok, detail });
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const rnd = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

// ---- files: everything named is there, small, and closes on itself -------------------------------------------------------------------
const manifestPath = path.join(ROOT, 'assets/audio/manifest.json');
const all = filesOf(NAMES, Object.keys(CRAFT));
if (fs.existsSync(manifestPath)) {
  const man = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const gone = all.filter((f) => !man[f] || !man[f].m4a);
  check('every file a sound names is in the sounds\' list, compressed', gone.length === 0, gone.join(' '));
  const mine = Object.keys(man).filter((f) => f.startsWith('missions/')), kb = mine.reduce((n, f) => n + man[f].m4a, 0);
  check('no mission file is there for nothing', mine.every((f) => all.includes(f)), mine.filter((f) => !all.includes(f)).join(' '));
  check('all of them together stay under 2 MB', kb < 2048, `${Math.round(kb)} KB in ${mine.length} files`);
  const loops = new Set([...Object.values(SOUNDS).filter((s) => s.loop).flatMap((s) => s.parts), ...Object.values(CRAFT).flat()].map((p) => p.file).filter(Boolean));
  check('every loop has its loop points', [...loops].every((f) => man[f] && man[f].loopDur > 0), [...loops].filter((f) => man[f] && !(man[f].loopDur > 0)).join(' '));
  check('loops are mastered alike (−20 LUFS)', [...loops].filter((f) => f.startsWith('missions/')).every((f) => near(man[f].lufs, -20, 0.6)));
}
check('cues are made of sounds there are', Object.values(CUES).flat().every((id) => SOUNDS[id]));
check('tones named are tones made', tonesOf(NAMES).every((t) => TONES[t]) && Object.keys(TONES).every((t) => tonesOf(NAMES).includes(t)), Object.keys(TONES).filter((t) => !tonesOf(NAMES).includes(t)).join(' '));
check('the missions have no missiles: no sound of one, no warning of one', ![...NAMES, ...Object.keys(CRAFT), ...Object.keys(TONES), ...all].some((n) => /missile|msl|launch|^aim-|growl|blast/.test(n)));
check('every kind of aircraft the air system flies has a voice', Object.keys(TYPES).every((t) => CRAFT[t]), Object.keys(TYPES).filter((t) => !CRAFT[t]).join(' '));

// ---- tones ---------------------------------------------------------------------------------------------------------------------------
const SR = 48000;
/** Bursts in a tone: [[start, length], …] in seconds. */
function bursts(x) {
  const k = 240, on = []; let a = -1;
  for (let i = 0; i * k < x.length; i++) { let e = 0; for (let j = i * k; j < Math.min(x.length, (i + 1) * k); j++) e += x[j] * x[j]; const loud = Math.sqrt(e / k) > 0.03; if (loud && a < 0) a = i; if (!loud && a >= 0) { on.push([a * k / SR, (i - a) * k / SR]); a = -1; } }
  if (a >= 0) on.push([a * k / SR, x.length / SR - a * k / SR]);
  return on;
}
/** The strongest frequency (Hz) between 100 and 8000. */
function pitch(x, from, sec) {
  const n = Math.round(sec * SR), o = Math.round(from * SR); let best = 0, at = 0;
  for (let f = 100; f < 8000; f += f < 1000 ? 5 : 20) { let c = 0, s = 0; for (let i = 0; i < n; i++) { const w = 2 * Math.PI * f * i / SR; c += x[o + i] * Math.cos(w); s += x[o + i] * Math.sin(w); } const p = c * c + s * s; if (p > best) { best = p; at = f; } }
  return at;
}
for (const [name, n, hz] of [['rwr-air', 3, 3000], ['rwr-ground', 3, 500]]) {
  const x = samples(name), b = bursts(x), f = pitch(x, b[0][0] + 0.01, 0.06);
  check(`${name}: ${n} bursts in 1.5 s at ${hz} Hz`, b.length === n && near(x.length / SR, 1.5, 1e-3) && near(f, hz, 20), `${b.length} × ${f} Hz`);
}
for (const [name, T] of Object.entries(TONES)) {
  const x = samples(name); let top = 0, e = 0; for (const v of x) { top = Math.max(top, Math.abs(v)); e += v * v; }
  let step = 0; for (let i = 1; i < x.length; i++) step = Math.max(step, Math.abs(x[i] - x[i - 1]));
  const seam = T.loop ? Math.abs(x[0] - x[x.length - 1]) : Math.max(Math.abs(x[0]), Math.abs(x[x.length - 1]));
  check(`${name}: no clipping, no click ${T.loop ? 'at the seam' : 'at its ends'}`, top < 0.95 && e > 0 && seam <= step * 1.05 + 1e-6 && x.every(Number.isFinite), `peak ${top.toFixed(2)}, seam ${seam.toFixed(4)}, step ${step.toFixed(4)}`);
}

// ---- cues: what is played when ----------------------------------------------------------------------------------------------------------
function keeper() {
  const p = { t: 0, shots: [], loops: {}, shot(id, at, g, r) { p.shots.push([+p.t.toFixed(2), id, g, r, at]); }, loop(id, k, at, key = id, rate = 1, vol = 1) { p.loops[key] = { id, k, at, rate, vol }; } };
  p.of = (id) => p.shots.filter((s) => s[1] === id); p.k = (key) => (p.loops[key] ? p.loops[key].k : 0);
  return p;
}
const run = (p, sec, fn, dt = 1 / 60) => { for (let i = 0; i < Math.round(sec / dt); i++) { p.t += dt; fn(dt); } };
{ const p = keeper(), r = createRwr(p);
  r.track(1); run(p, 3, r.step);
  check('a lock out of nothing announces itself, then the thin buzz', p.of('rwr-new').length === 1 && p.k('rwr-buzz') === 1);
  r.track(0); check('no radar: silence', p.k('rwr-buzz') === 0); }
{ const p = keeper(), r = createRwr(p); r.announced(); run(p, 0.5, r.step); r.track(1); check('a lock right after the new radar\'s bursts does not repeat them', p.of('rwr-new').length === 0); }
{ const p = keeper(), t = createTicks(p, 'beep'); const rate = (k) => { p.shots.length = 0; t.set(k); run(p, 4, (dt) => t.step(dt)); return p.shots.length / 4; };
  const slow = rate(0.05), mid = rate(0.5), fast = rate(1); t.set(0); p.shots.length = 0; run(p, 1, (dt) => t.step(dt));
  check('the lock\'s beeps close up as it fills, and stop with it', slow < 3 && mid > slow && fast > 10 && p.shots.length === 0, `${slow.toFixed(1)} / ${mid.toFixed(1)} / ${fast.toFixed(1)} a second`); }
check('a siren is up in four seconds and takes half a minute to run down', sirenSpeed(4, 20) > 0.94 && sirenSpeed(1, 20) < 0.6 && sirenSpeed(30, 20) > 0.3 && sirenSpeed(50, 20) < 0.2);
{ const p = keeper(), s = createSirens(p); s.base({ x: 0, y: 9, z: 0 }, 20); run(p, 12, s.step);
  check('scramble: siren and bell, the bell for ten seconds', p.k('siren') > 0.9 && p.k('bell') === 0 && p.t > 10);
  run(p, 60, s.step); check('… and it ends by itself', p.k('siren') === 0 && !s.on); }
{ const p = keeper(), s = createSirens(p); s.city({ x: 0, y: 9, z: 0 }, 60); run(p, 30, s.step);
  const city = Object.values(p.loops).filter((l) => l.id === 'siren-far'), pitches = new Set(city.map((l) => l.rate));
  let low = 1, high = 0; run(p, 20, (dt) => { s.step(dt); low = Math.min(low, p.k('siren-far-0')); high = Math.max(high, p.k('siren-far-0')); });
  check('09.05: four sirens far off, held on one note each, horns under them', city.length === 4 && pitches.size === 4 && high - low < 0.01 && p.k('horns-far') === 1);
  run(p, 90, s.step); check('… a minute, then they run down', !s.on && p.k('horns-far') === 0 && p.k('siren-far-0') === 0); }
{ const p = keeper(), s = createSirens(p); s.alarm(1, { x: 0, y: 9, z: 0 }); run(p, 8, s.step); let low = 1, high = 0; run(p, 14, (dt) => { s.step(dt); low = Math.min(low, p.k('siren')); high = Math.max(high, p.k('siren')); });
  s.alarm(0.5, null); run(p, 0.1, s.step); const vol = p.loops.siren.vol; s.alarm(0); run(p, 60, s.step);
  check('the alarm rises and falls while it is wanted, then runs down', high - low > 0.25 && low > 0.5 && vol === 0.5 && p.k('siren') === 0 && !s.on, `${low.toFixed(2)} … ${high.toFixed(2)}`); }

// ---- the breath --------------------------------------------------------------------------------------------------------------------------
{ const breathe = (g, stress, work, sec, warm = 40) => { const b = createBreath(rnd(7)); const got = []; let t = 0; for (let i = 0; i < (warm + sec) * 60; i++) { t += 1 / 60; const e = b.step(1 / 60, typeof g === 'function' ? g(t) : g, stress, work); if (e && t > warm) got.push({ t, kind: e.kind, gain: e.gain, take: e.take }); } return { got, per: got.filter((e) => e.kind.endsWith('_in')).length * 60 / sec, b }; };
  const calm = breathe(1, 0, 0, 60), locked = breathe(1.5, 0.5, 0.2, 60), hunted = breathe(3, 1, 0.6, 60), high = breathe(7, 1, 0.3, 60);
  check('level flight: 12 to 14 quiet breaths a minute', calm.per >= 11 && calm.per <= 14 && calm.got.every((e) => e.kind.startsWith('calm') && e.gain < 0.3), `${calm.per}`);
  check('locked: quicker and louder', locked.per > calm.per + 2 && locked.got[0].gain > 2 * calm.got[0].gain, `${locked.per}`);
  check('hunted at 3 g: hard at work, 22 to 34 a minute', hunted.per >= 22 && hunted.per <= 34 && hunted.got.every((e) => e.kind.startsWith('work')), `${hunted.per}`);
  const holds = high.got.filter((e) => e.kind === 'hard_in').map((e) => { const o = high.got.find((x) => x.t > e.t); return o ? o.t - e.t : 3; });
  check('7 g: a full breath held for three seconds, out and in again within one', high.got.every((e) => e.kind.startsWith('hard')) && holds.every((h) => h > 2.8 && h < 4) && high.per > 12 && high.per < 19, `${high.per}, held ${holds[0]?.toFixed(1)} s`);
  const over = breathe((t) => (t < 30 ? 7 : 1.2), 0, 0, 14, 30);
  check('the load off: he lets go and pants', over.got[0].kind === 'work_out' && over.per > 20 && !over.b.strain, `${over.per.toFixed(0)}`);
  check('never the same take twice running', calm.got.every((e, i) => !i || e.take !== calm.got[i - 1].take));
  const phone = createBreath(rnd(3), 2); let bad = 0; for (let i = 0; i < 6000; i++) { const e = phone.step(1 / 60, 1); if (e && e.take > 2) bad++; } check('a phone gets by with two takes', !bad); }

// ---- how sound travels -------------------------------------------------------------------------------------------------------------------
{ const o = {}, still = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };
  hear({ x: 0, y: 0, z: -686 }, still, o); check('686 m off: two seconds late, at its own pitch', o.heard && near(o.late, 2, 1e-6) && near(o.rate, 1, 1e-9) && near(o.far, 686, 1e-6));
  const jet = { x: 0, y: 0, z: -2000, vx: 0, vy: 0, vz: 170 }; hear(jet, still, o); const coming = o.rate; hear({ ...jet, z: 2000 }, still, o); const going = o.rate;
  check('coming at half the speed of sound: near twice the pitch; going: two thirds', near(coming, C_SOUND / (C_SOUND - 170), 0.01) && near(going, C_SOUND / (C_SOUND + 170), 0.01), `${coming.toFixed(2)} / ${going.toFixed(2)}`);
  hear({ x: 60, y: 0, z: 0, vx: 0, vy: 0, vz: -200 }, { ...still, vz: -200 }, o); check('a wingman keeping his place: no shift', near(o.rate, 1, 0.02), o.rate.toFixed(3));
  // brute force: the place it was heard from is |ear − there| = C · t back along its way
  let worst = 0; const r = rnd(11); for (let i = 0; i < 500; i++) { const s = { x: r() * 4000 - 2000, y: r() * 1000, z: r() * 4000 - 2000, vx: r() * 900 - 450, vy: r() * 200 - 100, vz: r() * 900 - 450 }; hear(s, still, o); if (o.heard) worst = Math.max(worst, Math.abs(Math.hypot(s.x - s.vx * o.late, s.y - s.vy * o.late, s.z - s.vz * o.late) - C_SOUND * o.late)); }
  check('what is heard left where it was made as long ago as sound takes', worst < 1e-3, worst.toExponential(1));
  const fast = { x: 80, y: 0, z: 0, vx: 0, vy: 0, vz: 700 }; let first = null; for (let z = -3000; z < 3000; z += 5) { hear({ ...fast, z }, still, o); if (o.heard && first === null) first = z; }
  check('twice as fast as sound: silent until it is past, then all at once', first !== null && near(first, 80 * Math.sqrt((700 / C_SOUND) ** 2 - 1), 8), `${first} m past`);
  check('farther is quieter and duller', fade(100) > fade(300) && fade(20) === 1 && dull(100) > dull(1000) && dull(1e6) >= 180); }

// ---- the whole system on a stand-in for Web Audio -------------------------------------------------------------------------------------------
let sends = 0, nodes = 0, playing = 0;
const param = (v) => ({ value: v, setTargetAtTime(x) { this.value = x; sends++; }, setValueAtTime(x) { this.value = x; }, linearRampToValueAtTime() {}, cancelScheduledValues() {} });
const node = (extra = {}) => { nodes++; return { gain: param(1), connect(n) { return n; }, disconnect() {}, ...extra }; };
function stage({ systems = ['air', 'combat', 'sound'], sounds, missing = () => false, touch = false, cat = 'fighter', fleet = [{ type: 'f16' }], chimes = true } = {}) {
  const started = [], ctx = { state: 'running', currentTime: 0, sampleRate: SR, createGain: () => node(), createBiquadFilter: () => node({ frequency: param(0), Q: param(0) }), createStereoPanner: () => node({ pan: param(0) }), createDelay: () => node({ delayTime: param(0) }),
    createBuffer: (n, len) => ({ length: len, numberOfChannels: n, duration: len / SR, copyToChannel() {}, tone: true }),
    createBufferSource: () => node({ buffer: null, playbackRate: param(1), start(at, from) { playing++; started.push({ t: ctx.currentTime, file: this.buffer.file || 'tone', loop: !!this.loop, src: this, from }); }, stop() { if (!this.over) { this.over = true; playing--; } } }) };
  const audio = { context: ctx, input: node(), volumes: { engine: 1, ambient: 1, voice: 1 }, alertPrefs: { voice: 'all', chimes }, hush: { alerts: 1, info: true, clicks: 1, layers: {} },
    asked: [], buffer(f) { audio.asked.push(f); return Promise.resolve(missing(f) ? null : { length: SR, numberOfChannels: 1, duration: 1, file: f, __loop: { start: 0.1, dur: 0.8 } }); } };
  const f = { position: { x: 0, y: 1000, z: 0 }, velocity: { x: 0, y: 0, z: 0 }, gForce: 1, canopy: 0, heading: 0 }, state = { cameraRig: { view: 'cockpit' } };
  const camera = { position: { x: 0, y: 1000, z: 0 }, matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] } };
  const env = { sys: {}, cat, groundAt: () => 0 }, s = { roll: 0 };
  const sys = create({ mission: { systems, sounds, fleet }, env, state, camera, audio, touch, flight: () => f });
  const go = (sec, each, dt = 1 / 60) => { for (let i = 0; i < Math.round(sec / dt); i++) { ctx.currentTime += dt; if (each) each(ctx.currentTime); sys.update(dt, s, 'run'); } };
  return { sys, audio, ctx, f, state, camera, env, s, go, started, files: () => started.map((x) => x.file) };
}
{ const S = stage(); await S.sys.prepare(); S.sys.reset({ x: 0, z: 0, heading: 0 });
  check('what the mission needs is fetched before the flight, and nothing of the others', S.audio.asked.includes('missions/chaff') && S.audio.asked.includes('f16/ab') && !S.audio.asked.some((f) => /forest_fire|siren|uav|a320/.test(f)), S.audio.asked.length + ' files');
  const warn = console.warn; let said = 0; console.warn = () => { said++; };
  for (const id of [...NAMES, 'wing-takeoff', 'duty-wait']) { S.sys.play(id, { x: 10, z: 10 }); S.sys.loop(id, 0.5, { x: 10, z: 10 }); S.sys.play(id); S.sys.loop(id, 0); }
  S.sys.reset(); said = 0; S.sys.play('no-such-thing'); S.sys.play('no-such-thing'); S.sys.loop('no-such-loop', 1); S.go(0.2);
  check('a name nobody knows: one line in the console, no error', said === 2, said); console.warn = warn;
  S.go(1); const calm = S.files().filter((x) => /calm_/.test(x)).length; S.go(20);
  check('the mask breathes by itself in the cockpit, the aircraft\'s even breathing makes room', S.files().filter((x) => /calm_/.test(x)).length > calm + 5 && S.audio.hush.layers.breath === 0);
  S.state.cameraRig.view = 'exterior'; S.go(5); const n = S.files().filter((x) => /missions\/(calm|work|hard)/.test(x)).length; S.go(10); check('… and not from outside', S.files().filter((x) => /missions\/(calm|work|hard)/.test(x)).length === n); }
{ const S = stage({ fleet: [{ type: 'cruise' }] }); await S.sys.prepare(); S.sys.reset(); S.sys.loop('lock-held', 0.8); S.go(20); const hunted = S.sys.debug().drive; S.sys.loop('lock-held', 0); S.go(60); check('somebody behind us: the pilot breathes harder, and calms down when he is gone', hunted > 0.4 && S.sys.debug().drive < 0.05, `${hunted} → ${S.sys.debug().drive}`); }
{ const S = stage({ missing: () => true }); await S.sys.prepare(); S.sys.reset(); S.env.sys.air = { crafts: [{ type: 'f16', pos: { x: 50, y: 1000, z: 0 }, vel: { x: 0, y: 0, z: 0 }, throttle: 1, burner: 0, alive: true, visible: true }] };
  const warn = console.warn; console.warn = () => {};
  for (const id of NAMES) { S.sys.play(id, { x: 5, y: 1000, z: 5 }); S.sys.loop(id, 1, { x: 5, y: 1000, z: 5 }); } S.go(3); console.warn = warn;
  check('no file to be had: no error, the tones still sound, the aircraft keeps its own breathing', S.files().every((x) => x === 'tone') && S.files().length > 5 && S.audio.hush.layers.breath === undefined); }
{ const S = stage({ systems: ['show', 'sound'], sounds: ['siren-0905'] }); await S.sys.prepare(); S.sys.reset(); S.sys.quiet(1); S.go(0.9); const half = S.audio.hush.alerts; S.go(1.2);
  check('near a monument: warnings 12 dB down, no callouts, clicks and hiss low, in two seconds', half < 0.9 && half > 0.3 && near(S.audio.hush.alerts, 0.251, 0.01) && !S.audio.hush.info && S.audio.hush.clicks < 0.2 && S.audio.hush.layers.ecs < 0.3);
  const n = S.files().length; S.go(10); check('… and the mask falls silent', S.files().slice(n).every((x) => !/calm|work|hard/.test(x)));
  S.sys.quiet(0); S.go(2); check('… and back', S.audio.hush.alerts === 1 && S.audio.hush.info); S.sys.quiet(1); S.go(2); S.sys.reset(); check('a new start is never quiet', S.audio.hush.alerts === 1 && S.audio.hush.info); }
{ const S = stage({ sounds: ['fire-flare', 'tank-drop'] }); await S.sys.prepare(); S.sys.reset(); S.go(0.1); S.sys.play('fire-flare', { x: 0, y: 1000, z: -1715 }); S.go(4.8); const early = S.files().includes('missions/tree_ignite'); S.go(0.4);
  check('a tree that goes up 1,715 m off is heard five seconds later', !early && S.files().includes('missions/tree_ignite'));
  S.f.velocity.z = 400; S.sys.play('fire-flare', { x: 0, y: 1000, z: -1000 }); const booms = () => S.files().filter((x) => x === 'missions/tree_ignite').length, n = booms(); S.go(30, () => { S.f.position.z += 400 / 60; }); check('faster than sound away from it: never', booms() === n); }
{ const mk = (x, v = 0) => ({ type: 'f16', pos: { x, y: 1000, z: 0 }, vel: { x: 0, y: 0, z: v }, throttle: 0.8, burner: 0, alive: true, visible: true });
  for (const [touch, max] of [[false, 5], [true, 2]]) { const S = stage({ touch }); await S.sys.prepare(); S.sys.reset(); S.env.sys.air = { crafts: Array.from({ length: 9 }, (_, i) => mk(300 + 100 * i)) }; S.state.cameraRig.view = 'exterior'; S.go(1);
    const d = S.sys.debug().aircraft; check(`${touch ? 'phone' : 'desktop'}: the nearest ${max} of nine aircraft have a voice`, d.length === max && d.every((a) => a[1] > 0), d.length);
    S.env.sys.air.crafts.length = 0; S.go(3); check('… gone with their aircraft', S.sys.debug().aircraft.length === 0 && S.sys.debug().live === 0); }
  const S = stage(); await S.sys.prepare(); S.sys.reset(); const c = mk(80); S.env.sys.air = { crafts: [c] }; S.go(1); const inside = S.sys.debug().aircraft[0][1]; S.state.cameraRig.view = 'exterior'; S.go(1); const outside = S.sys.debug().aircraft[0][1];
  c.pos.x = 600; S.go(6); const far = S.sys.debug().aircraft[0][1]; S.state.cameraRig.view = 'cockpit'; S.go(1);
  check('through the canopy other aircraft are quieter, those far off much more', inside < outside && inside > 0 && S.sys.debug().aircraft[0][1] < far * 0.25, `${(20 * Math.log10(inside / outside)).toFixed(1)} dB`);
  S.state.cameraRig.view = 'exterior'; S.go(3); sends = 0; nodes = 0; S.go(1); check('nothing changes: nothing is sent to the audio thread, nothing is built', sends <= 6 && nodes === 0, `${sends} parameters, ${nodes} nodes in 60 frames`);
  c.alive = false; S.go(1); check('a hit aircraft\'s engine is out', S.sys.debug().aircraft[0][1] < 1e-3); }
{ const S = stage({ sounds: ['fire-roar', 'hoist'] }); await S.sys.prepare(); S.sys.reset(); S.sys.loop('fire-roar', 1, { x: 200, z: 0, y: 1000 }); S.sys.loop('hoist', 1); S.go(1); const on = S.sys.debug().loops.length; S.sys.loop('hoist', 0); S.go(3);
  check('a loop nobody hears is taken down', on === 2 && S.sys.debug().loops.length === 1); S.sys.loop('hoist', 0.6); S.go(0.5); check('… and is there again when it is wanted', S.sys.debug().loops.length === 2);
  S.sys.reset(); S.go(0.1); check('a new start: nothing left over', S.sys.debug().loops.length === 0 && S.sys.debug().coming === 0); }
{ const S = stage({ chimes: false }); await S.sys.prepare(); S.sys.reset(); S.sys.loop('rwr-track', 1); S.go(1); const off = S.sys.debug().head; S.audio.alertPrefs = { chimes: true }; S.go(1); check('alert tones switched off in the settings: the headset is mute', off === 0 && S.sys.debug().head === 1, `${off} / ${S.sys.debug().head}`); }
{ const S = stage(); S.audio.context.state = 'suspended'; await S.sys.prepare(); S.sys.reset(); S.sys.loop('rwr-track', 1); S.sys.play('scramble'); S.go(3); check('a page that may not sound yet: nothing is started', S.started.length === 0);
  S.audio.context.state = 'running'; S.go(1); check('… what still goes on is there when it may', S.started.some((x) => x.loop)); }

// ---- what a definition shows by itself is there before the flight --------------------------------------------------------------------------
{ const of = (m) => soundsOf(m), all4 = (m, l) => l.every((n) => of(m).includes(n));
  check('a scramble has its siren and bell, also with a list of its own', all4({ systems: ['air', 'sound'], objectives: [{ type: 'air-scramble' }] }, ['alarm-siren', 'alarm-bell', 'step-done']) && all4({ systems: ['air', 'sound'], sounds: ['wake'], objectives: [{ type: 'air-duty' }] }, ['alarm-siren', 'alarm-bell', 'wake']));
  check('09.05 and the ship', all4({ systems: ['show'], sounds: [], show: { siren: {}, horn: {} } }, ['siren-0905', 'ship-horn']) && !of({ systems: ['show'], sounds: [], show: { quiet: {} } }).length);
  const fire = of({ systems: ['rescue'], rescue: { fire: {}, scene: { kind: 'forest' } }, objectives: [{ type: 'drop' }, { type: 'fill' }] }), sea = of({ systems: ['rescue'], rescue: { scene: { kind: 'sea' } }, objectives: [{ type: 'hoist' }, { type: 'deliver' }] });
  check('a fire brings no hoist, a hoist at sea no fire', fire.includes('fire-roar') && fire.includes('tank-drop') && !fire.includes('hoist') && sea.includes('hoist') && sea.includes('sea') && sea.includes('whistle') && !sea.includes('fire-roar')); }

// ---- every mission names sounds there are ----------------------------------------------------------------------------------------------------
{ useRunways(JSON.parse(fs.readFileSync(path.join(ROOT, 'data/tr/runways.json'), 'utf8')));
  const bad = []; let most = 0, which = '';
  const man = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : {};
  for (const m of MISSIONS) { const b = buildMission(m.id); if (!(b.systems || []).includes('sound')) continue; for (const id of b.sounds || []) if (!NAMES.includes(id)) bad.push(`${m.id}: ${id}`);
    const kb = filesOf(soundsOf(b), (b.fleet || []).map((c) => c.type)).reduce((n, f) => n + (man[f] ? man[f].m4a : 0), 0); if (kb > most) { most = kb; which = m.id; } }
  check('missions name only sounds there are', !bad.length, bad.join(', ')); check('no mission fetches more than 1.6 MB of sound', most < 1640, `${which} ${Math.round(most)} KB`); }

const bad = rows.filter((r) => !r.ok);
for (const r of rows) if (!r.ok || process.argv.includes('--all')) console.log(`${r.ok ? '✓' : '✗'} ${r.name}${r.detail !== '' ? ` (${r.detail})` : ''}`);
console.log(`missions-tr-ses: ${rows.length - bad.length}/${rows.length}`);
process.exit(bad.length ? 1 : 0);
