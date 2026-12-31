// The weapon effects' sounds in the air: SOUND ONLY, like index.js for the picture. The caller says where something sounds; here is
// how it arrives. No warning tones and no voices: those are src/audio and src/missions/systems/sound.
//
//   const s = createFxSound({ context, out, phone });   out: a node, e.g. audio.input (the game's limiter, volume, mute and pause)
//   const m = s.motor()  s.cannon()                     null when all voices sound; m.move(p, v, level) every frame, m.end()
//   s.explosion(p, size)   s.clunk(p, strength)         once; a clunk is felt through the aircraft it hangs on
//   s.update(camera, velocity, inside)                  once per frame; inside: in the cockpit      s.clear()  s.dispose()
import { hear, fade, dull, C_SOUND } from '../../missions/systems/sound/space.js';
import { samples, PIECES, LOOPS } from './synth.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), db = (d) => Math.pow(10, d / 20);
/** What a fighter's canopy leaves of the world outside (as in src/missions/systems/sound/player.js). */
export const CANOPY = { gain: db(-15), top: 1500 };
/** Loudness of each piece: level at `ref` metres (0..1), and how it falls beyond. A blast wave falls as r^-1.1 where it is still a shock. */
export const LEVEL = { motor: { at: 0.5, ref: 45, fall: 0.85 }, cannon: { at: 0.55, ref: 40, fall: 0.9 }, near: { at: 1, ref: 90, fall: 1.1 }, far: { at: 0.8, ref: 260, fall: 0.85 }, clunk: { at: 0.6, ref: 6, fall: 1 } };
const SILENT = 5e-4;

/**
 * How a source at `src` { x y z vx vy vz } reaches `ear` (the same), for a piece of LEVEL. Pure arithmetic.
 * out: { heard, gain, top (Hz, low-pass), late (s on its way), rate (pitch), far (m, from where it was made), x y z (unit, ear → there) }
 */
export function arrive(src, ear, piece, inside, out) {
  hear(src, ear, out);
  const L = LEVEL[piece];
  out.gain = out.heard ? L.at * fade(out.far, L.ref, L.fall) * (inside ? CANOPY.gain : 1) : 0;
  out.top = clamp(Math.min(dull(out.far), inside ? CANOPY.top : 20000), 60, 20000);
  return out;
}
/** How much of an explosion is the near piece (the crack) and how much the far one (the roll), equal in power: 0 within 250 m .. 1 past 1,500 m. */
export function nearFar(far) { const t = clamp(Math.log(Math.max(far, 1) / 250) / Math.log(6), 0, 1); return t * t * (3 - 2 * t); }

export function createFxSound({ context: ctx, out, phone = false }) {
  const LIVE = phone ? 6 : 14, rate = Math.min(ctx.sampleRate, 48000), bank = {}, bus = ctx.createGain(); bus.connect(out);
  for (const k of PIECES) { const x = samples(k, rate), b = ctx.createBuffer(1, x.length, rate); b.getChannelData(0).set(x); bank[k] = b; }
  const ear = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }, side = { x: 1, y: 0, z: 0 }, src = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }, a = { heard: false, gain: 0, top: 0, late: 0, rate: 1, far: 0, x: 0, y: 0, z: 0 };
  let inside = false; const live = new Set();

  /** source (→ how strong it was when it was made) → low-pass → level → side */
  function voice(piece) {
    if (live.size >= LIVE) return null;
    const v = { piece, s: ctx.createBufferSource(), lp: ctx.createBiquadFilter(), g: ctx.createGain(), pan: ctx.createStereoPanner ? ctx.createStereoPanner() : null, on: false, p: { x: 0, y: 0, z: 0 }, once: !LOOPS.has(piece), l: null, level: -1 };
    v.s.buffer = bank[piece]; v.s.loop = !v.once; v.lp.type = 'lowpass'; v.lp.Q.value = 0.4; v.g.gain.value = 0;
    if (v.once) v.s.connect(v.lp); else { v.l = ctx.createGain(); v.l.gain.value = 0; v.s.connect(v.l); v.l.connect(v.lp); } v.lp.connect(v.g); if (v.pan) { v.g.connect(v.pan); v.pan.connect(bus); } else v.g.connect(bus);
    v.s.onended = () => drop(v); live.add(v); return v;
  }
  function drop(v) { if (!live.delete(v)) return; v.s.onended = null; try { v.s.stop(); } catch { /* never begun */ } v.s.disconnect(); v.l?.disconnect(); v.lp.disconnect(); v.g.disconnect(); v.pan?.disconnect(); }
  const place = (p, w) => { src.x = p.x; src.y = p.y; src.z = p.z; src.vx = w ? w.x : 0; src.vy = w ? w.y : 0; src.vz = w ? w.z : 0; };
  const pan = (v, t) => { if (v.pan) v.pan.pan.setTargetAtTime(clamp(a.x * side.x + a.y * side.y + a.z * side.z, -1, 1) * (inside ? 0.45 : 0.8), t, 0.05); };

  function loop(piece) {
    const v = voice(piece); if (!v) return null; let over = false;
    return {
      move(p, w, level = 1) {
        if (over || !live.has(v)) return;
        place(p, w); arrive(src, ear, piece, inside, a); const t = ctx.currentTime;
        // what it does now is heard once it has come here; pitch, side and distance are those of what arrives now
        if (!v.on) { if (!a.heard || a.gain * level < SILENT) return; v.on = true; v.s.playbackRate.value = a.rate; v.lp.frequency.value = a.top; v.g.gain.value = a.gain; v.s.start(t + a.late, Math.random() * v.s.buffer.duration); }
        if (a.heard && Math.abs(level - v.level) > 0.01) { v.level = level; v.l.gain.setTargetAtTime(level, t + a.late, 0.02); }
        v.g.gain.setTargetAtTime(a.gain, t, 0.04); v.lp.frequency.setTargetAtTime(a.top, t, 0.06); v.s.playbackRate.setTargetAtTime(a.rate, t, 0.05); pan(v, t);
        if (a.heard) v.late = a.late;
      },
      /** It stops where it is; here it is heard until the last of it has arrived. */
      end() {
        if (over) return; over = true; if (!v.on) { drop(v); return; }
        const t = ctx.currentTime + (v.late || 0); v.l.gain.setTargetAtTime(0, t, 0.05); try { v.s.stop(t + 0.4); } catch { /* */ }
      },
    };
  }
  function once(piece, k, pitch) {
    if (a.gain * k < SILENT) return; const v = voice(piece); if (!v) return;
    const t = ctx.currentTime + a.late; v.on = true; v.k = k; v.p.x = src.x; v.p.y = src.y; v.p.z = src.z;
    v.g.gain.value = a.gain * k; v.lp.frequency.value = a.top; v.s.playbackRate.value = pitch; if (v.pan) v.pan.pan.value = clamp(a.x * side.x + a.y * side.y + a.z * side.z, -1, 1) * (inside ? 0.45 : 0.8); v.s.start(t);
  }
  return {
    bus, get voices() { return live.size; },
    motor: () => loop('motor'), cannon: () => loop('cannon'),
    explosion(p, size = 1) {
      place(p, null); const pitch = Math.pow(Math.max(size, 0.1), -1 / 3) * (0.95 + 0.1 * Math.random());      // (a bigger one is lower: its wave is longer, by the cube root)
      arrive(src, ear, 'near', inside, a); const far = nearFar(a.far); once('near', Math.cos(far * Math.PI / 2) * Math.min(1.3, Math.cbrt(size)), pitch);
      arrive(src, ear, 'far', inside, a); once('far', Math.sin(far * Math.PI / 2) * Math.min(1.3, Math.cbrt(size)), pitch);
    },
    /** From inside it comes through the frame, not the air: hardly quieter, dull. */
    clunk(p, strength = 1) { place(p, null); arrive(src, ear, 'clunk', false, a); if (inside) { a.gain = LEVEL.clunk.at * 0.8; a.top = 900; a.late = Math.min(a.late, 0.01); } once('clunk', strength, 0.97 + 0.06 * Math.random()); },
    update(camera, velocity, within = false) {
      const e = camera.matrixWorld.elements; ear.x = e[12]; ear.y = e[13]; ear.z = e[14]; side.x = e[0]; side.y = e[1]; side.z = e[2];
      ear.vx = velocity ? velocity.x : 0; ear.vy = velocity ? velocity.y : 0; ear.vz = velocity ? velocity.z : 0;
      if (within === inside) return; inside = !!within;
      for (const v of live) if (v.once && v.piece !== 'clunk') { place(v.p, null); arrive(src, ear, v.piece, inside, a); v.g.gain.setTargetAtTime(a.gain * v.k, ctx.currentTime, 0.05); v.lp.frequency.setTargetAtTime(a.top, ctx.currentTime, 0.05); }      // (into the cockpit while it still rolls)
    },
    clear() { for (const v of [...live]) drop(v); },
    dispose() { this.clear(); bus.disconnect(); },
  };
}
export { C_SOUND };
