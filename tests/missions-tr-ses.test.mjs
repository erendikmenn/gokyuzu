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
import { createPlayer } from '../src/missions/systems/sound/player.js';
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
  const mine = Object.keys(man).filter((f) => f.startsWith('missions/') && !f.startsWith('missions/radio/')), kb = mine.reduce((n, f) => n + man[f].m4a, 0);
  const LEFT = ['missions/reel', 'missions/snorkel_pump'];      // (the hose of the old belly tank: they go with the next package of assets)
  check('no mission file is there for nothing', mine.every((f) => all.includes(f) || LEFT.includes(f)), mine.filter((f) => !all.includes(f)).join(' '));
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
/** The strongest frequency (Hz) between 100 and 8000. */
function pitch(x, from, sec) {
  const n = Math.round(sec * SR), o = Math.round(from * SR); let best = 0, at = 0;
  for (let f = 100; f < 8000; f += f < 1000 ? 5 : 20) { let c = 0, s = 0; for (let i = 0; i < n; i++) { const w = 2 * Math.PI * f * i / SR; c += x[o + i] * Math.cos(w); s += x[o + i] * Math.sin(w); } const p = c * c + s * s; if (p > best) { best = p; at = f; } }
  return at;
}
for (const [name, lines] of [['rwr-new-fighter', 1340], ['rwr-new-sam-track', 938]]) {
  const x = samples(name), p = RWR.sec * SR / 3, f = pitch(x, 0.01, 0.2), rms = (a, b) => { let e = 0; for (let i = Math.round(a); i < b; i++) e += x[i] * x[i]; return Math.sqrt(e / (b - a)); };
  check(`${name}: three bursts in 1.6 s, silence between, on the lines of its radar`, near(x.length / SR, 1.578, 1e-3) && [0, 1, 2].every((k) => rms(k * p + 200, k * p + 0.26 * SR) > 0.07 && rms(k * p + 0.27 * SR, (k + 1) * p - 10) < 1e-4) && near(f / lines, Math.round(f / lines), 0.03), `${f} Hz`);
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
  r.track(1); run(p, 1.5, r.step); const early = p.k('rwr-buzz'); run(p, 1.5, r.step);
  check('a lock out of nothing announces itself, then the same sound without a break', p.of('rwr-new').length === 1 && early === 0 && p.k('rwr-buzz') === 1);
  run(p, 8, r.step); check('a radar that stays is known: 4 dB down', near(p.k('rwr-buzz'), 0.63, 0.001));
  r.track(0); check('no radar: silence', p.k('rwr-buzz') === 0); }
{ const p = keeper(), r = createRwr(p); check('two radars in the same moment: the bursts once', r.announced() && !r.announced()); run(p, 2, r.step); check('a later one has its own', r.announced()); }
{ const p = keeper(), r = createRwr(p); let on = 0; r.announced(); r.scan(1); const at = []; run(p, 9.3, (dt) => { r.step(dt); const k = p.k('rwr-buzz') > 0; if (k && !on) at.push(1); on = k; });
  check('a radar that only searches: a slice each time it passes', at.length === 3); r.scan(0); check('and none when it has gone', p.k('rwr-buzz') === 0); }
{ const p = keeper(), r = createRwr(p); r.announced(); run(p, 0.5, r.step); r.track(1); check('a lock right after the new radar\'s bursts does not repeat them', p.of('rwr-new').length === 0); }
{ const p = keeper(), t = createTicks(p, 'beep'); const rate = (k) => { p.shots.length = 0; t.set(k); run(p, 4, (dt) => t.step(dt)); return p.shots.length / 4; };
  const slow = rate(0.05), mid = rate(0.5), fast = rate(1); t.set(0); p.shots.length = 0; run(p, 1, (dt) => t.step(dt));
  check('the lock\'s beeps close up as it fills, and stop with it', slow < 3 && mid > slow && fast > 10 && p.shots.length === 0, `${slow.toFixed(1)} / ${mid.toFixed(1)} / ${fast.toFixed(1)} a second`); }
for (const hdg of [2, 49, 88, 356]) {   // (a start's heading is in radians: taken for degrees the mast stood north of the runway, whichever way he looked)
  let at = null; const S = create({ mission: { id: 'x', systems: ['air', 'sound'], air: {}, objectives: [], radio: false }, env: { cat: 'fighter', sys: {}, groundAt: (x, z) => { at = { x, z }; return 0; } }, state: {}, audio: {}, touch: false, flight: () => null });
  S.reset({ x: 500, z: -300, heading: hdg * Math.PI / 180 }); S.play('scramble');
  const rel = ((Math.atan2(at.x - 500, -(at.z + 300)) * 180 / Math.PI - hdg) % 360 + 540) % 360 - 180; check(`the siren's mast stands behind the shelters, heading ${hdg}°`, near(rel, 114.6, 1), `${rel.toFixed(0)}° from the nose`);
}
check('a siren is up in four seconds and takes half a minute to run down', sirenSpeed(4, 20) > 0.94 && sirenSpeed(1, 20) < 0.6 && sirenSpeed(30, 20) > 0.3 && sirenSpeed(50, 20) < 0.2);
{ const p = keeper(), s = createSirens(p); s.base({ x: 0, y: 9, z: 0 }, 20); run(p, 5, s.step); const rang = p.k('bell'); run(p, 7, s.step);
  check('scramble: siren and bell, the bell for ten seconds', rang === 1 && p.k('siren') > 0.9 && p.k('bell') === 0);
  run(p, 60, s.step); check('… and it ends by itself', p.k('siren') === 0 && !s.on); }
{ const p = keeper(), s = createSirens(p); s.city({ x: 0, y: 9, z: 0 }, 60); run(p, 30, s.step);
  const city = Object.values(p.loops).filter((l) => l.id === 'siren-far'), pitches = new Set(city.map((l) => l.rate));
  let low = 1, high = 0; run(p, 20, (dt) => { s.step(dt); low = Math.min(low, p.k('siren-far-0')); high = Math.max(high, p.k('siren-far-0')); });
  check('09.05: four sirens far off, held on one note each, horns under them', city.length === 4 && pitches.size === 4 && high - low < 0.01 && p.k('horns-far') === 1);
  run(p, 90, s.step); check('… a minute, then they run down', !s.on && p.k('horns-far') === 0 && p.k('siren-far-0') === 0); }
{ const p = keeper(), s = createSirens(p); s.alarm(1, { x: 0, y: 9, z: 0 }); run(p, 8, s.step); let low = 1, high = 0; run(p, 14, (dt) => { s.step(dt); low = Math.min(low, p.k('siren')); high = Math.max(high, p.k('siren')); });
  s.alarm(0.5, null); run(p, 0.1, s.step); const vol = p.loops.siren.vol; s.alarm(0); run(p, 60, s.step);
  check('the alarm rises and falls while it is wanted, then runs down', high - low > 0.25 && low > 0.5 && vol === 0.5 && p.k('siren') === 0 && !s.on, `${low.toFixed(2)} … ${high.toFixed(2)}`);
  s.alarm(1, { x: 0, y: 9, z: 0 }); run(p, 8, s.step); s.alarm(0); run(p, 5, s.step); const down = p.k('siren'); s.alarm(1); run(p, 0.1, s.step); const again = p.k('siren'); let top = 0; run(p, 8, (dt) => { s.step(dt); top = Math.max(top, p.k('siren')); });
  check('wanted again while it runs down: up again from where it is', down < 0.6 && Math.abs(again - down) < 0.12 && top > 0.9 && s.on, `${down.toFixed(2)} → ${again.toFixed(2)} → ${top.toFixed(2)}`); }

// ---- the breath --------------------------------------------------------------------------------------------------------------------------
{ const breathe = (g, stress, work, sec, warm = 40) => { const b = createBreath(rnd(7)); const got = []; let t = 0; for (let i = 0; i < (warm + sec) * 60; i++) { t += 1 / 60; const e = b.step(1 / 60, typeof g === 'function' ? g(t) : g, stress, work); if (e && t > warm) got.push({ t, kind: e.kind, gain: e.gain, take: e.take }); } return { got, per: got.filter((e) => e.kind.endsWith('_in')).length * 60 / sec, b }; };
  const calm = breathe(1, 0, 0, 60), locked = breathe(1.5, 0.5, 0.2, 60), hunted = breathe(3, 1, 0.6, 60), high = breathe(7, 1, 0.3, 60);
  check('level flight: 12 to 14 quiet breaths a minute', calm.per >= 11 && calm.per <= 14 && calm.got.every((e) => e.kind.startsWith('calm') && e.gain < 0.3), `${calm.per}`);
  check('locked: quicker and louder', locked.per > calm.per + 2 && locked.got[0].gain > 2 * calm.got[0].gain, `${locked.per}`);
  check('hunted at 3 g: hard at work, 22 to 34 a minute', hunted.per >= 22 && hunted.per <= 34 && hunted.got.every((e) => e.kind.startsWith('work')), `${hunted.per}`);
  const holds = high.got.filter((e) => e.kind === 'hard_in').map((e) => { const o = high.got.find((x) => x.t > e.t); return o ? o.t - e.t : 3; });
  check('7 g: a full breath held for three seconds, out and in again within one', high.got.every((e) => e.kind.startsWith('hard')) && holds.every((h) => h > 2.8 && h < 4) && high.per > 12 && high.per < 19, `${high.per}, held ${holds[0]?.toFixed(1)} s`);
  const spans = []; { const b = createBreath(rnd(5)); let out = -1; for (let i = 0; i < 60 * 60; i++) { const t = i / 60, e = b.step(1 / 60, Math.floor(t / 10) % 2 ? 7 : 1.2, 0, 0); if (e && e.kind === 'work_out' && b.strain === false && out < 0) out = t; else if (e && e.kind.endsWith('_in') && out >= 0) { spans.push(t - out); out = -1; } } }
  check('the long breath out after a pull is over before the next one in', spans.length > 3 && Math.min(...spans) > 0.75, spans.map((x) => x.toFixed(2)).join(' '));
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
let sends = 0, nodes = 0, playing = 0;                     // (playing: loops started and not stopped; wired: what is plugged into something)
const wired = new Set();
const param = (v) => ({ value: v, setTargetAtTime(x) { this.value = x; sends++; }, setValueAtTime(x) { this.value = x; }, linearRampToValueAtTime() {}, cancelScheduledValues() {} });
const node = (extra = {}) => { nodes++; const n = { gain: param(1), connect(to) { wired.add(n); return to; }, disconnect() { wired.delete(n); }, ...extra }; return n; };
const later = () => new Promise((r) => setTimeout(r));     // (files on their way arrive)
const spoken = new Float32Array(SR).fill(0.1); spoken.fill(0, 0, 4800); spoken.fill(0, SR - 2400);      // (a take with a decoder's silence round it: 0.1 s before, 0.05 s after)
function stage({ mission = {}, voiced = false, systems = ['air', 'combat', 'sound'], sounds, missing = () => false, touch = false, cat = 'fighter', fleet = [{ type: 'f16' }], chimes = true } = {}) {
  const started = [], delays = [], sources = [], ctx = { state: 'running', currentTime: 0, sampleRate: SR, createGain: () => node(), createBiquadFilter: () => node({ frequency: param(0), Q: param(0) }), createStereoPanner: () => node({ pan: param(0) }), createDelay: () => { const n = node({ delayTime: param(0) }); delays.push(n); return n; },
    createBuffer: (n, len) => ({ length: len, numberOfChannels: n, duration: len / SR, copyToChannel() {}, tone: true }),
    createBufferSource: () => { const n = node({ buffer: null, playbackRate: param(1), start(at, from) { if (this.loop) playing++; started.push({ t: ctx.currentTime, file: this.buffer.file || 'tone', loop: !!this.loop, src: this, from }); }, stop() { if (this.loop && !this.over) { this.over = true; playing--; } } }); sources.push(n); return n; } };
  const audio = { context: ctx, input: node(), volumes: { engine: 1, ambient: 1, voice: 1 }, alertPrefs: { voice: 'all', chimes }, hush: { alerts: 1, info: true, clicks: 1, bed: 1, layers: {} },
    asked: [], buffer(f) { audio.asked.push(f); const m = missing(f); return m === 'hangs' ? new Promise(() => {}) : Promise.resolve(m ? null : { length: SR, sampleRate: SR, numberOfChannels: 1, duration: 1, file: f, __loop: { start: 0.1, dur: 0.8 }, getChannelData: () => spoken }); }, forgot: [], forget(f) { audio.forgot.push(f); } };
  const f = { position: { x: 0, y: 1000, z: 0 }, velocity: { x: 0, y: 0, z: 0 }, gForce: 1, canopy: 0, heading: 0 }, state = { cameraRig: { view: 'cockpit' } };
  const camera = { position: { x: 0, y: 1000, z: 0 }, matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] } };
  const env = { sys: {}, cat, groundAt: () => 0 }, s = { roll: 0 };
  const shown = [], sys = create({ mission: { systems, sounds, fleet, ...mission }, env, state, camera, audio, touch, flight: () => f, voiced, say: (text) => shown.push({ t: ctx.currentTime, text }) });
  const go = (sec, each, dt = 1 / 60) => { for (let i = 0; i < Math.round(sec / dt); i++) { ctx.currentTime += dt; if (each) each(ctx.currentTime); sys.update(dt, s, 'run'); } };
  return { shown, sys, audio, ctx, f, state, camera, env, s, go, started, delays, sources, files: () => started.map((x) => x.file) };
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
  check('near a monument: warnings 6 dB down, no callouts, clicks and hiss low, in two seconds', half < 0.95 && half > 0.55 && near(S.audio.hush.alerts, 0.501, 0.01) && S.sys.debug().head === 0 && !S.audio.hush.info && S.audio.hush.clicks < 0.2 && S.audio.hush.layers.ecs < 0.3);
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
  c.alive = false; S.go(1); check('a hit aircraft\'s engine is out', !S.sys.debug().aircraft.length); }
{ const S = stage({ sounds: ['fire-roar', 'hoist'] }); await S.sys.prepare(); S.sys.reset(); S.sys.loop('fire-roar', 1, { x: 200, z: 0, y: 1000 }); S.sys.loop('hoist', 1); S.go(1); const on = S.sys.debug().loops.length; S.sys.loop('hoist', 0); S.go(3);
  check('a loop nobody hears is taken down', on === 2 && S.sys.debug().loops.length === 1); S.sys.loop('hoist', 0.6); S.go(0.5); check('… and is there again when it is wanted', S.sys.debug().loops.length === 2);
  S.sys.reset(); S.go(0.1); check('a new start: nothing left over', S.sys.debug().loops.length === 0 && S.sys.debug().coming === 0); }
{ const S = stage({ chimes: false }); await S.sys.prepare(); S.sys.reset(); S.sys.loop('rwr-track', 1); S.go(1); const off = S.sys.debug().head; S.audio.alertPrefs = { chimes: true }; S.go(1); check('alert tones switched off in the settings: the headset is mute', off === 0 && S.sys.debug().head === 1, `${off} / ${S.sys.debug().head}`); }
{ const S = stage(); S.audio.context.state = 'suspended'; await S.sys.prepare(); S.sys.reset(); S.sys.loop('rwr-track', 1); S.sys.play('scramble'); S.go(3); check('a page that may not sound yet: nothing is started', S.started.length === 0);
  S.audio.context.state = 'running'; S.go(1); check('… what still goes on is there when it may', S.started.some((x) => x.loop)); }

// ---- what the judge broke, or found broken ---------------------------------------------------------------------------------------------------
const jet = (x, z, v, o = {}) => ({ type: 'f16', pos: { x, y: 1000, z }, vel: { x: 0, y: 0, z: v }, throttle: 0.8, burner: 0, alive: true, visible: true, ...o });
const booms = (S) => S.files().filter((x) => x === 'common/boom' || /boom/.test(x)).length;
{ const S = stage({ sounds: ['step-done', 'door-in', 'ship-horn'] }); await S.sys.prepare(); S.sys.reset(); S.audio.context.state = 'suspended'; S.sys.play('door-in'); S.go(0.3); S.audio.context.state = 'running'; S.go(0.1);
  check('asked for in the moment of "Başla", before the page is awake: heard', S.files().includes('missions/cabin_in'), S.files().join(' '));
  S.audio.context.state = 'suspended'; const n = S.started.length; S.sys.play('step-done'); S.go(3); S.audio.context.state = 'running'; S.go(1); check('… but not seconds later', !S.files().slice(n).some((x) => x === 'tone')); }
{ let out = true; const S = stage({ systems: ['rescue', 'sound'], cat: 'helicopter', sounds: ['hoist', 'door-in'], missing: () => out }); await S.sys.prepare(); S.sys.reset(); S.sys.loop('hoist', 1); S.sys.play('door-in'); S.go(2); await later(); out = false; const asked = S.audio.asked.length; S.go(1); const calm = S.audio.asked.length === asked;
  S.go(6); await later(); S.go(7); await later(); S.go(0.5); S.sys.play('door-in'); S.go(0.2);
  check('no connection for a while: asked for again every few seconds, then it sounds', calm && S.files().includes('missions/hoist') && S.audio.asked.length < asked + 6, `${asked} → ${S.audio.asked.length} requests, ${S.files().join(' ')}`); }
{ const S = stage({ missing: (f) => f === 'f16/whine_mid' }); await S.sys.prepare(); S.sys.reset(); S.env.sys.air = { crafts: [jet(80, 0, 0)] }; S.go(1); check('one layer of an aircraft cannot be had: the others sound', S.files().filter((x) => /^f16\//.test(x)).length >= 2 && !S.files().includes('f16/whine_mid')); }
{ const S = stage({ sounds: ['fire-flare'] }); await S.sys.prepare(); S.sys.reset(); S.go(0.1); S.sys.play('fire-flare', { x: 0, y: 1000, z: -150 }); for (let i = 0; i < 40; i++) { S.ctx.currentTime += 1 / 60; S.sys.update(0, S.s, 'ending'); } check('what is on its way when the mission ends still arrives behind the result', S.files().includes('missions/tree_ignite')); }
{ const S = stage({ sounds: ['fire-flare'] }); await S.sys.prepare(); S.sys.reset(); S.go(0.1); S.sys.play('fire-flare', { x: 0, y: 1000, z: -1000 }); S.ctx.state = 'suspended'; S.go(20); S.ctx.state = 'running'; S.go(5); check('what passed while the game was mute is not made up for', !S.files().includes('missions/tree_ignite')); }
{ const S = stage({ touch: true, systems: ['rescue', 'sound'], cat: 'helicopter', sounds: ['hoist', 'door-in', 'sea'], missing: (f) => f === 'missions/hoist' && 'hangs' }); const t = Date.now(); await S.sys.prepare(); check('phone: a file that hangs does not hold up the others', S.audio.asked.length === new Set(filesOf(['hoist', 'door-in', 'sea'])).size && Date.now() - t < 4000, `${S.audio.asked.length} asked, ${Date.now() - t} ms`); }
{ const S = stage({ systems: ['rescue', 'sound'], cat: 'helicopter', sounds: ['snow-steps', 'sea', 'fire-roar'] }); await S.sys.prepare(); S.sys.reset(); S.state.cameraRig.view = 'exterior'; S.sys.loop('snow-steps', 1, { x: 6000, y: 0, z: 0 }); S.go(20); check('a loop far out of earshot is never built', S.started.length === 0, S.started.length);
  S.sys.loop('fire-roar', 1, { x: 100, y: 1000, z: 0 }); S.go(1); const level = () => (S.sys.debug().loops.find((l) => l[0] === 'fire-roar') || [0, 0])[1], close = level(); S.sys.loop('fire-roar', 1, { x: 2000, y: 1000, z: 0 }); S.go(1); const far = level(); S.sys.loop('fire-roar', 0.99); S.go(1); const same = level();
  check('a fire gets quieter with distance, and stays where it was when only its size changes', close > 4 * far && far > 0 && near(same, far, far * 0.1), `${close} / ${far} / ${same}`);
  S.state.cameraRig.view = 'cockpit'; S.go(1); const before = level(); S.f.position.x = 1900; S.go(1); check('in the cockpit the ear flies along', level() > 3 * before, `${before} → ${level()}`); }
{ const S = stage(); await S.sys.prepare(); S.sys.reset(); S.state.cameraRig.view = 'exterior'; const c = jet(30, -900, 170); S.env.sys.air = { crafts: [c] }; const pass = () => { c.pos.z += 170 / 60; }; S.go(2, pass); const coming = S.sys.debug().aircraft[0][2]; S.go(7, pass); const going = S.sys.debug().aircraft[0][2];
  check('an aircraft going by drops in pitch', coming / going > 2, `${coming} → ${going}`); }
{ const S = stage(); await S.sys.prepare(); S.sys.reset(); S.state.cameraRig.view = 'exterior'; const c = jet(200, -1500, 600); S.env.sys.air = { crafts: [c] }; const pass = () => { c.pos.z += 10; }; S.go(1, pass); const early = booms(S); S.go(5, pass); check('faster than sound: one shock wave, after it has passed', early === 0 && booms(S) === 1, booms(S));
  c.pos.z = -300; c.vel.z = 380; let k = 0; S.go(20, () => { k++; c.pos.z = 60 + 220 * Math.sin(k / 25); }); check('… and never a drum roll of them', booms(S) <= 6, booms(S)); }
{ playing = 0; const S = stage({ touch: true }); await S.sys.prepare(); S.sys.reset(); const a = jet(100, 0, 0), b = jet(150, 0, 0), c = jet(300, 0, 0); S.env.sys.air = { crafts: [a, b, c] }; S.go(1); a.alive = b.alive = false; S.go(1.5); check('two that were hit leave their voices to the one still flying', S.sys.debug().aircraft.length === 1 && S.sys.debug().aircraft[0][1] > 0);
  c.pos.x = 40000; S.go(2); check('… and forty kilometres away it needs none', S.sys.debug().aircraft.length === 0 && playing === 0, playing); }
{ const S = stage({ sounds: ['ship-horn'] }); await S.sys.prepare(); S.sys.reset(); S.state.cameraRig.view = 'exterior'; S.go(0.1); S.sys.play('ship-horn', { x: 10, y: 1000, z: 0 }); S.go(0.3); const out = S.sys.debug().shots[0]; S.state.cameraRig.view = 'cockpit'; S.go(0.3); const inn = S.sys.debug().shots[0]; S.f.position.x = 3000; S.go(0.3); const far = S.sys.debug().shots[0]; check('a long whistle follows the view and the distance', out > inn && inn > 1.5 * far, `${out} / ${inn} / ${far}`); }
{ const S = stage({ sounds: ['too-close', 'scan', 'rwr-track'] }); await S.sys.prepare(); S.sys.reset(); S.sys.loop('rwr-track', 1); S.sys.loop('scan', 0.5); S.go(2); const buzz = () => S.sys.debug().loops.some((l) => l[0] === 'rwr-buzz' && l[1] > 0), on = buzz(); S.sys.loop('too-close', 1); S.go(0.1); const n = S.started.length; S.go(3); const low = S.started.length - n, off = !buzz(); S.sys.loop('too-close', 0); S.go(0.5);
  check('too close: that warning alone, the others come back after it', on && off && buzz() && low > 3 && low < 8, `${low} tones in 3 s`); }
{ const S = stage({ fleet: [{ type: 'cruise' }] }); await S.sys.prepare(); S.sys.reset(); S.go(20); const calm = S.sys.debug().drive; S.sys.loop('rwr-track', 1); S.go(20); check('a radar\'s lock is heard in the breath', S.sys.debug().drive > calm + 0.2, `${calm} → ${S.sys.debug().drive}`); }
{ const S = stage({ sounds: ['scramble'] }); await S.sys.prepare(); S.sys.reset(); S.state.cameraRig.view = 'exterior'; S.sys.play('scramble', { x: 100, y: 1000, z: 0 }); S.go(4); check('the siren comes back from the shelters', S.delays.length === 3 && S.files().includes('missions/siren') && S.files().includes('missions/bell')); }
{ const two = Object.entries(SOUNDS).filter(([, d]) => !d.loop && new Set(d.parts.map((p) => p.file).filter(Boolean)).size > 1); let wrong = []; const S = stage({ sounds: two.map(([id]) => id) }); await S.sys.prepare(); S.sys.reset(); S.go(0.1);
  for (const [id, d] of two) { const n = S.started.length; S.sys.play(id); S.go(1.5); const got = new Set(S.files().slice(n)); if (!d.parts.every((p) => !p.file || got.has(p.file))) wrong.push(id); S.go(12); } check('a sound of several files plays each of them', two.length > 0 && !wrong.length, `${two.length}; ${wrong.join(' ')}`); }
{ wired.clear(); playing = 0; const r = rnd(5), S = stage({ sounds: NAMES }); await S.sys.prepare(); S.sys.reset(); const fleet = [jet(80, 0, 0), jet(200, 40, 100), jet(900, 0, -100)]; S.env.sys.air = { crafts: fleet }; const warn = console.warn; console.warn = () => {};      // (the names include the parts of cues)
  for (let i = 0; i < 300; i++) { const id = NAMES[Math.floor(r() * NAMES.length)], o = r() < 0.5 ? undefined : { x: r() * 400 - 200, y: 1000, z: r() * 400 - 200 }; if (r() < 0.5) S.sys.play(id, o); else S.sys.loop(id, r() < 0.5 ? 0 : r(), o); if (r() < 0.05) S.state.cameraRig.view = r() < 0.5 ? 'cockpit' : 'exterior'; S.go(0.2); }
  console.warn = warn; const during = playing; S.sys.reset(); fleet.length = 0; S.go(1); S.state.cameraRig.view = 'exterior'; S.go(15); const left = S.sources.filter((n) => wired.has(n)).length;
  check('a minute of everything at once, then a new start: every source stopped and unplugged', during > 5 && playing === 0 && left === 0, `${during} loops during, ${playing} left, ${left} of ${S.sources.length} sources still wired`); }

// ---- the radio in the game's mix (what is said and when: missions-tr-telsiz.test.mjs) --------------------------------------------------------
{ const press = { combat: { press: true, units: [{ id: 'lider', side: 'tr', lead: true }] } }, S = stage({ mission: press, voiced: true }); await S.sys.prepare(); await null; S.sys.reset(); S.go(0.2);
  const took = S.sys.radio('contact', { brg: 18, km: 55, ft: 18000, n: 2 }); await new Promise((r) => setTimeout(r)); S.go(1);
  const said = S.started.filter((x) => /radio\//.test(x.file)); check('a report of five takes is one sentence: scheduled at once, one after the other', took && said.length === 5 && /temas-iki/.test(said[0].file) && /yon-020$/.test(said[1].file) && /mil-30$/.test(said[2].file) && /irtifa-18$/.test(said[3].file), said.map((x) => x.file).join(' '));
  check('… each from where the voice begins, the decoder\'s silence cut off', said.every((x) => near(x.from, 0.1, 1e-3)));
  check('… the engine and the wind make room', S.audio.hush.bed < 0.5); S.go(8); check('… and come back', S.audio.hush.bed === 1 && !S.sys.debug().radio.speaking);
  check('what has been said is not kept in memory', S.audio.forgot.some((f) => /yon-020/.test(f)) && S.audio.forgot.length >= 4, S.audio.forgot.length);
  S.audio.volumes.voice = 0; S.go(0.5); const n = S.started.filter((x) => /radio\//.test(x.file)).length; S.sys.radio('back'); S.go(3); check('the voices\' volume at nothing: written, not said', S.started.filter((x) => /radio\//.test(x.file)).length === n && /^Lider: /.test(S.shown.at(-1).text)); }
{ const S = stage({ mission: { combat: { press: true, units: [{ id: 'lider', side: 'tr', lead: true }] } }, voiced: true }); await S.sys.prepare(); await null; S.sys.reset(); S.go(0.2); let heard = 0;
  for (let i = 0; i < 14; i++) { const n = S.started.filter((x) => /kir-|alti-/.test(x.file)).length; S.sys.radio('check-six', { dir: 'sag' }); await new Promise((r) => setTimeout(r)); S.go(0.3); await new Promise((r) => setTimeout(r)); S.go(9); await new Promise((r) => setTimeout(r)); if (S.started.filter((x) => /kir-|alti-/.test(x.file)).length > n) heard++; }
  check('the same warning fourteen times: heard fourteen times', heard === 14, heard); }
{ const S = stage({ mission: { combat: { press: true, units: [{ id: 'lider', side: 'tr', lead: true }] } }, voiced: true, missing: (f) => /radio/.test(f) }); await S.sys.prepare(); S.sys.reset(); S.go(0.1); S.sys.radio('back'); await new Promise((r) => setTimeout(r)); S.go(2); check('no voice to be had: the words are written all the same', S.shown.length === 1 && S.audio.hush.bed === 1); }
{ const S = stage({ mission: { combat: { press: true, units: [{ id: 'lider', side: 'tr', lead: true }] } }, voiced: true }); await S.sys.prepare(); await null; S.sys.reset(); S.go(15); const mask = () => S.files().filter((x) => /missions\/(calm|work|hard)/.test(x)).length;
  S.sys.radio('back'); S.go(0.5); S.sys.play('rwr-new'); S.go(0.1); const live = S.sys.debug().radio; check('a warning tone comes up while somebody speaks: he goes on, below it', live.speaking === 'lider' && live.under === 0.8, JSON.stringify(live)); S.go(3); check('… and is back at his level', S.sys.debug().radio.under === 1 && mask() > 0);
  S.sys.radio('back'); S.go(0.1); S.sys.finish(true); S.sys.reset(); S.go(0.1); check('a new start in the middle of a word: off the air', !S.sys.debug().radio.speaking && S.audio.hush.bed === 1); }
{ const lead = { combat: { press: true, units: [{ id: 'lider', side: 'tr', lead: true }] } }, begin = async () => { const S = stage({ mission: lead, voiced: true }); await S.sys.prepare(); await null; S.sys.reset(); S.go(0.2); S.sys.radio('back'); await new Promise((r) => setTimeout(r)); S.go(0.4); return S; };
  const S = await begin(), last = S.sources.filter((x) => /radio\//.test(x.buffer?.file || '')).at(-1); let stopped = false; last.stop = () => { stopped = true; }; S.ctx.state = 'suspended'; for (let i = 0; i < 20; i++) S.sys.update(1 / 60, S.s, 'run'); const on = S.sys.debug().radio.speaking; S.ctx.state = 'running'; S.go(0.1);
  check('the first frames after a pause: he is not cut short', !stopped && on === 'lider' && S.sys.debug().radio.heard);
  const Q = await begin(); Q.audio.muted = true; Q.ctx.state = 'suspended'; Q.go(0.1); check('… muted he is', !Q.sys.debug().radio.heard);
  const P = await begin(); P.sys.finish(true); for (let i = 0; i < 240; i++) { P.ctx.currentTime += 1 / 60; P.sys.update(0, P.s, 'result'); } check('the result card comes over his last word: the engine is back when he is done', P.audio.hush.bed === 1); }
{ const S = stage({ voiced: true, mission: { combat: { shots: true, first: 2, units: [{ side: 'red' }] } } }); await S.sys.prepare(); S.sys.reset(); await later(); S.go(1); S.sys.radio('over', { who: 'kirmizi', blue: 0, red: 2 }); S.sys.finish(false); await later(); S.go(0.6); const n = S.shown.length, spoke = S.sys.busy(); S.f.crashed = true; S.go(0.1); const still = !S.sys.busy(); S.go(6);
  check('he crashes while the referee closes the exercise: nobody speaks on', n === 1 && spoke && still && S.shown.length === 1, S.shown.map((x) => x.text).join(' | ')); S.f.crashed = false; S.sys.reset(); check('… after a new start they do', S.sys.radio('fight-on', { who: 'hakem', n: 1 }) === true); }
{ const open = [], forgot = [], P = createPlayer({ audio: { buffer: (f) => new Promise((r) => open.push(() => r({ file: f, duration: 1 }))), forget: (f) => forgot.push(f) } });
  P.radio.load('a'); P.radio.load('b'); P.radio.drop('a'); P.radio.drop('b'); P.radio.load('b'); await later(); for (const r of open.splice(0)) r(); await later();
  check('dropped while it was on its way: it does not come into memory after all', !P.radio.ready('a') && forgot.filter((f) => f === 'a').length === 2); check('… unless it is wanted again', P.radio.ready('b')); }
{ const S = stage(); await S.sys.prepare(); S.sys.reset(); S.go(20); const n = S.files().filter((x) => /missions\/(calm|work|hard)/.test(x)).length; S.f.crashed = true; S.go(20); check('after a crash nobody breathes', n > 2 && S.files().filter((x) => /missions\/(calm|work|hard)/.test(x)).length === n); }
for (const [name, m] of [['a commemorative flight', { tribute: true }], ['a mission that wants none', { radio: false }], ['a rescue', { systems: ['rescue', 'sound'] }]]) { const S = stage({ mission: { combat: { press: true, units: [{ id: 'lider', side: 'tr', lead: true }] }, ...m, ...(m.systems ? { combat: undefined } : {}) }, voiced: true }); await S.sys.prepare(); S.sys.reset(); const r = S.sys.radio('back'); S.go(3); check(`${name}: nobody on the radio, nothing fetched for it`, r === false && !S.shown.length && !S.audio.asked.some((f) => /radio/.test(f))); }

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
