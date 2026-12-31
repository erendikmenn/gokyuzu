// The sound of the weather: thunder that comes after its light, rain on the glass and around the aircraft, snow that hisses past. The files
// are made elsewhere and may not be there yet: only what the sounds' list (assets/audio/manifest.json) names is ever asked for, so a missing
// one is silence, not an error. Those that src/audio/loops has come from there (the pack's own stand in if that fails). It all goes into the game's own mix, so its limiter, volumes, mute and pause hold for these too.
import { LOOPS } from '../audio/loops/index.js';

export const SOUNDS = {
  near: 'weather/thunder_near', mid: 'weather/thunder_mid', far: 'weather/thunder_far',   // one-shots; more takes of one: _2, _3
  glass: 'weather/rain_glass', outside: 'weather/rain_outside', snow: 'weather/snow_glass',   // loops
};
const BASE = new URL('../../assets/audio/', import.meta.url).href, CODE = new URL('../audio/loops/', import.meta.url).href, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/**
 * Which thunder a discharge `far` metres away makes, how loud and how dull it arrives. level: how loud the aircraft is just now (rms of the
 * mix, dB): over a rotor or an afterburner a clap is played up to LIFT dB louder than beside a quiet cockpit, or nobody would hear it.
 */
const LIFT = 10, TRIM = { near: 1.15, mid: 1.15, far: 0.62 };   // measured in the game's own sound, nine states of five aircraft (docs/visual/hava.md)
export function thunderOf(far, power = 1, level = -60) {
  const name = far < 2600 ? 'near' : far < 9000 ? 'mid' : 'far', lift = 10 ** (clamp((level + 30) * 0.75, 0, LIFT) / 20);
  return { name, gain: (0.55 + 0.45 * power) / (1 + far / (name === 'far' ? 16000 : 9000)) * TRIM[name] * lift, dull: clamp(15000 * Math.exp(-far / 4200), 260, 15000) };
}

/** The file for a clap: one of the takes the sounds' list has, by the discharge's own number `take` (0 .. 1), so the same storm sounds the same. */
export function takeOf(list, key, take = 0) {
  const all = list ? ['', '_2', '_3'].map((n) => SOUNDS[key] + n).filter((rel) => list[rel]) : [];
  return all.length ? all[Math.min(all.length - 1, Math.floor(take * all.length))] : null;
}

/** @param {{audio: object, fetcher?: typeof fetch}} o  audio: src/audio/index.js's system (context, input, volumes) */
export function createWeatherSound({ audio, fetcher = (...a) => fetch(...a) }) {
  let list = null, out = null, ctx = null, wave = null; const buffers = new Map(), loops = new Map();
  const listed = () => (list ||= fetcher(BASE + 'manifest.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({})));
  const load = (key, take) => listed().then((all) => {
    const rel = takeOf(all, key, take), m = rel && all[rel]; if (!m) return null;
    if (!buffers.has(rel)) {
      const url = (ext) => BASE + rel + '.' + ext + (m.h && m.h[ext] ? `?v=${m.h[ext]}` : ''), get = (ext, from = url(ext)) => fetcher(from).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); }).then((b) => ctx.decodeAudioData(b));
      // (each file with its own loop window)
      const own = LOOPS[rel], pack = () => (m.m4a ? get('m4a').catch(() => get('wav')) : get('wav')).then((buffer) => ({ buffer, start: m.loopStart, dur: m.loopDur }));
      buffers.set(rel, (own ? get('m4a', `${CODE}${rel}.m4a?v=${own.h}`).then((buffer) => ({ buffer, start: own.loopStart, dur: own.loopDur })).catch(pack) : pack()).catch(() => null));
    }
    return buffers.get(rel);
  });
  /** The way out, once the page is allowed to sound. */
  function ready() {
    const c = audio && audio.context, into = c && audio.input; if (!into || c.state !== 'running') return false;
    if (c !== ctx) { ctx = c; out = c.createGain(); out.gain.value = 0; out.connect(into); buffers.clear(); loops.clear(); }
    return true;
  }
  /** How loud the game is just now: rms of the last tenth of a second of the mix, dB. */
  function loudness() {
    const a = audio.analyser; if (!a || !a.getFloatTimeDomainData) return -60;
    wave ||= new Float32Array(a.fftSize); a.getFloatTimeDomainData(wave);
    let q = 0; for (const x of wave) q += x * x; return 10 * Math.log10(q / wave.length + 1e-9);
  }
  function loop(key, gain) {
    let l = loops.get(key);
    if (!l) { if (gain < 0.01) return; loops.set(key, l = { gain: null, value: 0 }); load(key).then((b) => {
      if (!b || !loops.has(key)) return;
      const s = ctx.createBufferSource(); s.buffer = b.buffer; s.loop = true; if (Number.isFinite(b.start) && Number.isFinite(b.dur)) { s.loopStart = b.start; s.loopEnd = b.start + b.dur; }
      l.gain = ctx.createGain(); l.gain.gain.value = 0; s.connect(l.gain); l.gain.connect(out); s.start(0, b.start || 0); l.source = s;
    }); }
    if (l.gain && Math.abs(gain - l.value) > 0.004) { l.value = gain; l.gain.gain.setTargetAtTime(gain, ctx.currentTime, 0.25); }
  }
  return {
    /** Every frame: rate, snow (rain-near.js), inside the cockpit or not, speed (m/s), paused. */
    update({ rate, snow, inside, speed, paused }) {
      if (!ready()) return;
      const v = audio.volumes ? audio.volumes.ambient ?? 1 : 1;   // (the master volume and the mute come after the mix)
      out.gain.setTargetAtTime(paused ? 0 : v * v, ctx.currentTime, 0.05);
      const rain = rate * (1 - snow), rush = clamp(0.45 + speed / 260, 0, 1);
      loop('glass', inside ? clamp(rain * 1.3, 0, 1) * rush : 0); loop('outside', inside ? 0 : clamp(rain * 1.2, 0, 1) * 0.6); loop('snow', clamp(rate * snow, 0, 1) * rush * (inside ? 0.7 : 0.35));
    },
    /** A discharge just seen: its thunder is fetched while the sound is still on its way. s: { far, take }. */
    expect(s) { if (ready()) load(thunderOf(s.far).name, s.take); },
    /** One clap of thunder that has arrived (lightning.js heard()). eye: { x, z, right: { x, z } }; inside: heard through the canopy. */
    thunder(s, eye, inside) {
      if (!ready()) return;
      const t = thunderOf(s.far, s.power, loudness());
      load(t.name, s.take).then((b) => {
        if (!b || !ctx) return;
        // thunder is all peak: pressed a little its body carries over the engines without driving the game's limiter
        const src = ctx.createBufferSource(), low = ctx.createBiquadFilter(), g = ctx.createGain(), body = ctx.createDynamicsCompressor(); src.buffer = b.buffer; src.playbackRate.value = 0.92 + 0.16 * s.power;
        body.threshold.value = -26; body.knee.value = 8; body.ratio.value = 4; body.attack.value = 0.006; body.release.value = 0.3;
        low.type = 'lowpass'; low.frequency.value = inside ? t.dull * 0.55 : t.dull; g.gain.value = t.gain * (inside ? 0.6 : 1); src.connect(body); body.connect(low); low.connect(g);
        if (ctx.createStereoPanner && eye && eye.right) { const dx = s.x - eye.x, dz = s.z - eye.z, d = Math.hypot(dx, dz) || 1, p = ctx.createStereoPanner(); p.pan.value = clamp((dx * eye.right.x + dz * eye.right.z) / d, -1, 1) * 0.6; g.connect(p); p.connect(out); } else g.connect(out);
        src.start();
      });
    },
    rest() { if (out) out.gain.setTargetAtTime(0, ctx.currentTime, 0.05); },
  };
}
