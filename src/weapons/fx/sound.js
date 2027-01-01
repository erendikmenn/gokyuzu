// The weapon effects' sounds in the air: SOUND ONLY, like index.js for the picture. The caller says where something sounds; here is
// how it arrives. No warning tones and no voices: those are src/audio and src/missions/systems/sound.
//
//   const s = createFxSound({ context, out, phone });   out: a node, e.g. audio.input (the game's limiter, volume, mute and pause)
//   await s.ready                                       the pieces are made in slices of a few ms; one not made yet stays silent
//   const m = s.motor()  s.cannon()                     null when all are in use; m.move(p, v, level) every frame, m.end()
//   s.explosion(p, size)   s.clunk(p, strength)         once; a clunk is felt through the aircraft it hangs on
//   s.update(camera, velocity, inside, dt)              once per frame, last; inside: in the cockpit; without dt: by the context's clock
//   s.clear()  s.dispose()
//
// Sound travels at 343 m/s and so may the ear: nothing is timed when it is made. A burst waits in a queue until its wave has come to
// where the ear is then; a loop leaves a track of where it was, and what is heard is the newest point of it whose sound has arrived.
// A voice is taken only then, and when all sound the quietest makes room. While the context stands still (mute) what arrives is over.
import { hear, fade, C_SOUND } from '../../missions/systems/sound/space.js';
import { slices, PIECES, LOOPS } from './synth.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), db = (d) => Math.pow(10, d / 20);
/** What a fighter's canopy leaves of the world outside (as in src/missions/systems/sound/player.js). */
export const CANOPY = { gain: db(-15), top: 1500 };
/** Loudness of each piece: level at `ref` metres (0..1), how it falls beyond, and from where nobody hears it (m). A blast wave falls as r^-1.1 where it is still a shock. */
export const LEVEL = { motor: { at: 0.5, ref: 45, fall: 0.85, range: 12000 }, cannon: { at: 0.55, ref: 40, fall: 0.9, range: 8000 }, near: { at: 1, ref: 90, fall: 1.1, range: 25000 }, far: { at: 0.8, ref: 260, fall: 0.85, range: 25000 }, clunk: { at: 0.6, ref: 6, fall: 1, range: 400 } };
const SILENT = 5e-4;
/** What the air leaves of the high notes: cut-off (Hz) of two low-passes in a row, fitted to ISO 9613-2 at 20 °C and 70 %: at 5 km 2 kHz lose 31 dB more than 500 Hz. */
export const air = (far) => clamp(2600 * Math.pow(1000 / Math.max(far, 1), 0.73), 60, 20000);

/** The level and the cut-offs at out.far. top: with the canopy, air: without. */
function weigh(piece, inside, out) {
  const L = LEVEL[piece], t = clamp((1 - out.far / L.range) / 0.35, 0, 1);
  out.gain = out.heard ? L.at * fade(out.far, L.ref, L.fall) * t * t * (3 - 2 * t) * (inside ? CANOPY.gain : 1) : 0;
  out.air = air(out.far); out.top = inside ? Math.min(out.air, CANOPY.top) : out.air;
  return out;
}
/**
 * How a source at `src` { x y z vx vy vz } in straight flight reaches `ear` (the same), for a piece of LEVEL. Pure arithmetic.
 * out: { heard, gain, top (Hz, low-pass), late (s on its way), rate (pitch), far (m, from where it was made), x y z (unit, ear → there) }
 */
export function arrive(src, ear, piece, inside, out) { hear(src, ear, out); return weigh(piece, inside, out); }
/** How much of an explosion is the near piece (the crack) and how much the far one (the roll), equal in power: 0 within 250 m .. 1 past 1,500 m. */
export function nearFar(far) { const t = clamp(Math.log(Math.max(far, 1) / 250) / Math.log(6), 0, 1); return t * t * (3 - 2 * t); }

// ---- a track: where a source was, a row each quarter of a second and one more whenever its level jumps
const ROW = 8, POINTS = 160, EACH = 0.23;          // t x y z vx vy vz level; 36 s, as long as the farthest motor is on its way
export function createTrack() {
  const d = new Float64Array(POINTS * ROW); let n = 0, seen = 0;
  const at = (i) => (i % POINTS) * ROW;
  /** How far from row j to row k (0 .. 1) that place lies whose sound is at the ear now: C (now − t) = |p − ear| on the straight between them, solved and not guessed: a guess bends the pitch. */
  function meet(j, k, now, ear) {
    const x = d[j + 1] - ear.x, y = d[j + 2] - ear.y, z = d[j + 3] - ear.z, u = d[k + 1] - d[j + 1], v = d[k + 2] - d[j + 2], w = d[k + 3] - d[j + 3], a = C_SOUND * (now - d[j]), b = C_SOUND * (d[k] - d[j]);
    const q = b * b - u * u - v * v - w * w, h = a * b + x * u + y * v + z * w, c = Math.max(0, a * a - x * x - y * y - z * z), e = h + Math.sqrt(Math.max(0, h * h - q * c)); return e > 0 ? clamp(c / e, 0, 1) : 0;
  }
  return {
    get empty() { return n === 0; }, get last() { return n ? d[at(n - 1)] : 0; },      // (last: when its newest row was written)
    reset() { n = seen = 0; },
    put(t, p, v, level) {
      const h = at(n - 1);
      if (n === 0 || (t > d[h] && (Math.abs(level - d[h + 7]) > 0.15 || (n > 1 ? d[h] - d[at(n - 2)] >= EACH : true)))) n++;
      const j = at(n - 1); d[j] = t; d[j + 1] = p.x; d[j + 2] = p.y; d[j + 3] = p.z; d[j + 4] = v ? v.x : 0; d[j + 5] = v ? v.y : 0; d[j + 6] = v ? v.z : 0; d[j + 7] = level;
    },
    /** What `ear` hears at `now` → out (as arrive(), with level). false: nothing yet, or nothing any more. ended: its last point is its end. out.over: that has arrived. */
    heard(now, ear, ended, out) {
      const ahead = (j) => C_SOUND * (now - d[j]) - Math.hypot(d[j + 1] - ear.x, d[j + 2] - ear.y, d[j + 3] - ear.z);      // m its sound is past the ear
      out.heard = false; out.over = false; let i = n - 1, f = 0; const low = Math.max(seen, n - POINTS);
      for (; i >= low; i--) { f = ahead(at(i)); if (f >= 0) break; }                  // the newest first: of a source faster than sound the later part is nearer
      if (i < low) return false;
      seen = Math.max(0, Math.min(i, n - 2)); /* the newest row still moves */ if (i === n - 1) { if (ended) { out.over = true; return false; } }
      const j = at(i), k = at(Math.min(i + 1, n - 1)), s = i === n - 1 ? 0 : meet(j, k, now, ear), m = (q) => d[j + q] + (d[k + q] - d[j + q]) * s;
      const x = m(1) - ear.x, y = m(2) - ear.y, z = m(3) - ear.z, far = Math.max(Math.hypot(x, y, z), 0.01), vx = m(4), vy = m(5), vz = m(6);
      out.x = x / far; out.y = y / far; out.z = z / far; out.far = far; out.late = far / C_SOUND; out.level = m(7);
      const near = ear.vx * out.x + ear.vy * out.y + ear.vz * out.z, come = -(vx * out.x + vy * out.y + vz * out.z);
      out.rate = clamp((C_SOUND + near) / Math.max(C_SOUND - come, 60), 0.35, 2.6); out.heard = C_SOUND + near > 40;      // (an ear that outruns it hears nothing)
      return out.heard;
    },
  };
}

export function createFxSound({ context: ctx, out, phone = false }) {
  const LIVE = phone ? 6 : 14, LOOP = phone ? 12 : 24, WAIT = 32, rate = Math.min(ctx.sampleRate, 48000), bank = {}, bus = ctx.createGain(); bus.connect(out);
  let gone = false;
  const ready = (async () => { for (const k of PIECES) { const x = await slices(k, rate, () => gone); if (gone) return; await new Promise((f) => setTimeout(f, 0)); const b = ctx.createBuffer(1, x.length, rate); b.getChannelData(0).set(x); bank[k] = b; } })();
  const ear = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }, side = { x: 1, y: 0, z: 0 }, src = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }, a = { heard: false, over: false, gain: 0, top: 0, air: 0, late: 0, rate: 1, far: 0, level: 1, x: 0, y: 0, z: 0 };
  const live = new Set(), dying = new Set(), loops = [], coming = Array.from({ length: WAIT }, () => ({ on: false, fresh: false, clunk: false, x: 0, y: 0, z: 0, k: 1, pitch: 1, t: 0 }));
  let inside = false, clock = 0, heardAt = ctx.currentTime, wall = performance.now();
  // (an OfflineAudioContext says "suspended" until it renders)
  const runs = () => ctx.state === undefined || ctx.state === 'running' || typeof ctx.startRendering === 'function';

  /** source → two low-passes → level → side. loud: how loud it begins; null when all sound and none is quieter. */
  function voice(piece, loud) {
    if (!bank[piece]) return null;
    if (live.size >= LIVE) { let q = null, least = loud / 1.4; for (const v of live) { const l = v.once ? v.loud * Math.exp(-Math.max(0, ctx.currentTime - v.from) / 0.9) : v.loud; if (l < least) { least = l; q = v; } } if (!q) return null; hush(q); }
    const v = { piece, s: ctx.createBufferSource(), lp: ctx.createBiquadFilter(), lp2: ctx.createBiquadFilter(), g: ctx.createGain(), pan: ctx.createStereoPanner ? ctx.createStereoPanner() : null, once: !LOOPS.has(piece), loud, from: 0, k: 1, p: { x: 0, y: 0, z: 0 } };
    v.s.buffer = bank[piece]; v.s.loop = !v.once; v.lp.type = v.lp2.type = 'lowpass'; v.lp.Q.value = v.lp2.Q.value = -3; v.g.gain.value = 0;      // (dB: no hump)
    v.s.connect(v.lp); v.lp.connect(v.lp2); v.lp2.connect(v.g); if (v.pan) { v.g.connect(v.pan); v.pan.connect(bus); } else v.g.connect(bus);
    v.s.onended = () => drop(v); live.add(v); return v;
  }
  function drop(v) { if (!live.delete(v) && !dying.delete(v)) return; dying.delete(v); v.s.onended = null; try { v.s.stop(); } catch { /* never begun */ } v.s.disconnect(); v.lp.disconnect(); v.lp2.disconnect(); v.g.disconnect(); v.pan?.disconnect(); if (gone && !live.size && !dying.size) bus.disconnect(); }
  /** Out of the count at once, off without a click. */
  function hush(v) { if (!live.delete(v)) return; dying.add(v); for (const L of loops) if (L.v === v) L.v = null; const t = ctx.currentTime; v.g.gain.setTargetAtTime(0, t, 0.02); try { v.s.stop(t + 0.15); } catch { drop(v); } }
  const aside = () => clamp(a.x * side.x + a.y * side.y + a.z * side.z, -1, 1) * (inside ? 0.45 : 0.8);

  function loop(piece) {
    let L = loops.find((l) => !l.used);
    if (!L) { if (loops.length >= LOOP) return null; L = { used: false, over: false, piece, v: null, track: createTrack(), fresh: false, p: { x: 0, y: 0, z: 0 }, w: { x: 0, y: 0, z: 0 }, level: 0 }; loops.push(L); }
    L.used = true; L.over = false; L.piece = piece; L.v = null; L.fresh = false; L.track.reset(); let mine = true; const own = (L.own = {});
    return {
      move(p, w, level = 1) { if (!mine || L.own !== own) return; L.fresh = true; L.level = level; L.p.x = p.x; L.p.y = p.y; L.p.z = p.z; L.w.x = w ? w.x : 0; L.w.y = w ? w.y : 0; L.w.z = w ? w.z : 0; },      // (written down by update(), with this frame's time)
      /** It stops where it is; here it is heard until the last of it has arrived. */
      end() { if (!mine || L.own !== own) return; mine = false; L.over = true; if (L.track.empty && !L.fresh) L.used = false; },
    };
  }
  /** Ended, and even its last sound has gone past where anybody hears it: an ear faster than sound is never reached. */
  const spent = (L) => L.over && C_SOUND * (clock - L.track.last) > LEVEL[L.piece].range;
  function run(L) {
    if (!L.used) return;
    const on = L.track.heard(clock, ear, L.over, a); let v = L.v;
    if (a.over || spent(L)) { if (v) hush(v); L.v = null; L.used = false; return; }
    const g = on ? weigh(L.piece, inside, a).gain * a.level : 0, t = ctx.currentTime;
    if (g < SILENT) { if (v) { v.loud = 0; v.g.gain.setTargetAtTime(0, t, 0.02); if ((v.still = (v.still || 0) + 1) > 30) { hush(v); L.v = null; } } return; }
    if (!v) {
      if (!(v = L.v = voice(L.piece, g))) return;
      v.lp.frequency.value = a.top; v.lp2.frequency.value = a.air; v.s.playbackRate.value = a.rate; if (v.pan) v.pan.pan.value = aside(); v.g.gain.setTargetAtTime(g, t, 0.006); v.s.start(t, Math.random() * v.s.buffer.duration); v.loud = g; return;
    }
    v.still = 0; v.loud = g; v.g.gain.setTargetAtTime(g, t, 0.02); v.lp.frequency.setTargetAtTime(a.top, t, 0.05); v.lp2.frequency.setTargetAtTime(a.air, t, 0.05); v.s.playbackRate.setTargetAtTime(a.rate, t, 0.03); if (v.pan) v.pan.pan.setTargetAtTime(aside(), t, 0.05);
  }

  function once(piece, k, pitch, t) {
    const g = a.gain * k; if (g < SILENT) return; const v = voice(piece, g); if (!v) return;
    v.k = k; v.from = t; v.p.x = src.x; v.p.y = src.y; v.p.z = src.z; v.g.gain.value = g; v.lp.frequency.value = a.top; v.lp2.frequency.value = a.air; v.s.playbackRate.value = pitch; if (v.pan) v.pan.pan.value = aside(); v.s.start(t);
  }
  const stand = (p) => { src.x = p.x; src.y = p.y; src.z = p.z; src.vx = src.vy = src.vz = 0; };
  /** What has come to the ear, t: when exactly. */
  function sound(c, t) {
    stand(c);
    if (c.clunk) { arrive(src, ear, 'clunk', false, a); if (inside) { a.gain = LEVEL.clunk.at * 0.8; a.top = a.air = 900; } once('clunk', c.k, c.pitch, t); return; }
    arrive(src, ear, 'near', inside, a); const far = nearFar(a.far) * Math.PI / 2; once('near', Math.cos(far) * c.k, c.pitch, t);
    arrive(src, ear, 'far', inside, a); once('far', Math.sin(far) * c.k, c.pitch, t);
  }
  /** Its wave has gone c.t · 343 m; it is played when it meets the ear within the next 20 ms, to the sample. */
  function wait(c, on) {
    const x = c.x - ear.x, y = c.y - ear.y, z = c.z - ear.z, d = Math.hypot(x, y, z), gone = C_SOUND * c.t, meet = C_SOUND + (ear.vx * x + ear.vy * y + ear.vz * z) / Math.max(d, 1e-3);
    if (gone > LEVEL[c.clunk ? 'clunk' : 'far'].range) { c.on = false; return; }
    const s = c.clunk && inside ? 0 : gone >= d ? 0 : meet > 1 ? (d - gone) / meet : 1e9;
    if (s < 0.02) { c.on = false; if (on) sound(c, ctx.currentTime + s); }
  }
  function add(p, clunk, k, pitch) {
    let c = coming[0]; for (const o of coming) { if (!o.on) { c = o; break; } if (o.t > c.t) c = o; }
    c.on = c.fresh = true; c.clunk = clunk; c.x = p.x; c.y = p.y; c.z = p.z; c.k = k; c.pitch = pitch; c.t = 0; wait(c, runs());
  }
  return {
    get active() { return !!live.size || loops.some(l => l.used) || coming.some(c => c.on); },
    bus, ready, get voices() { return live.size; }, get coming() { let n = 0; for (const c of coming) if (c.on) n++; return n; },
    motor: () => loop('motor'), cannon: () => loop('cannon'),
    /** (a bigger one is lower: its wave is longer, by the cube root) */
    explosion(p, size = 1) { add(p, false, Math.min(1.3, Math.cbrt(size)), Math.pow(Math.max(size, 0.1), -1 / 3) * (0.95 + 0.1 * Math.random())); },
    /** From inside it comes through the frame, not the air: hardly quieter, dull. */
    clunk(p, strength = 1) { add(p, true, strength, 0.97 + 0.06 * Math.random()); },
    update(camera, velocity, within = false, dt = undefined) {
      const e = camera.matrixWorld.elements, on = runs(), t = ctx.currentTime, w = performance.now(), step = dt ?? (on ? t - heardAt : (w - wall) / 1000); heardAt = t; wall = w; clock += step;
      ear.x = e[12]; ear.y = e[13]; ear.z = e[14]; side.x = e[0]; side.y = e[1]; side.z = e[2]; ear.vx = velocity ? velocity.x : 0; ear.vy = velocity ? velocity.y : 0; ear.vz = velocity ? velocity.z : 0;
      const moved = !!within !== inside; inside = !!within;
      if (!on && step > 0) { for (const v of live) drop(v); for (const v of dying) drop(v); for (const L of loops) L.v = null; }      // (muted: what began before is over when the sound comes back)
      for (let i = 0; i < WAIT; i++) if (coming[i].on) { if (coming[i].fresh) coming[i].fresh = false; else coming[i].t += step; wait(coming[i], on); }      // (made in this frame: its wave starts now)
      for (let i = 0; i < loops.length; i++) { const L = loops[i]; if (L.fresh) { L.fresh = false; L.track.put(clock, L.p, L.w, L.level); } }
      if (on) for (let i = 0; i < loops.length; i++) run(loops[i]); else for (const L of loops) if (L.used && L.over) { L.track.heard(clock, ear, true, a); if (a.over || spent(L)) { if (L.v) drop(L.v); L.v = null; L.used = false; } }
      if (moved) for (const v of live) if (v.once && v.piece !== 'clunk') { stand(v.p); arrive(src, ear, v.piece, inside, a); v.g.gain.setTargetAtTime(a.gain * v.k, t, 0.05); v.lp.frequency.setTargetAtTime(a.top, t, 0.05); }      // (into the cockpit while it still rolls)
    },
    /** (what sounds fades in a few hundredths of a second: cut off, it clicks) */
    clear() { if (runs()) for (const v of live) hush(v); else { for (const v of live) drop(v); for (const v of dying) drop(v); } for (const L of loops) { L.used = L.fresh = false; L.v = null; L.own = null; } for (const c of coming) c.on = false; },
    dispose() { gone = true; this.clear(); if (!dying.size) bus.disconnect(); },      // (else with the last voice: drop())
  };
}
export { C_SOUND };
