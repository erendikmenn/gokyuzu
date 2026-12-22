// The sound of the weather: thunder that comes after its light, rain on the glass and around the aircraft, snow that hisses past. The files
// are made elsewhere and may not be there yet: only what the sounds' list (assets/audio/manifest.json) names is ever asked for, so a missing
// one is silence, not an error. The game's own volumes, its mute and its pause hold for these too.
export const SOUNDS = {
  near: 'weather/thunder_near', mid: 'weather/thunder_mid', far: 'weather/thunder_far',   // one-shots
  glass: 'weather/rain_glass', outside: 'weather/rain_outside', snow: 'weather/snow_glass',   // loops
};
const BASE = new URL('../../assets/audio/', import.meta.url).href, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** Which thunder a discharge `far` metres away makes, how loud and how dull it arrives. */
export function thunderOf(far, power = 1) {
  const name = far < 2600 ? 'near' : far < 9000 ? 'mid' : 'far';
  return { name, gain: clamp((0.55 + 0.45 * power) * 1.15 / (1 + far / (name === 'far' ? 16000 : 6500)), 0, 1), dull: clamp(15000 * Math.exp(-far / 4200), 260, 15000) };
}

/** @param {{audio: object, fetcher?: typeof fetch}} o  audio: src/audio/index.js's system (context, volumes, muted) */
export function createWeatherSound({ audio, fetcher = (...a) => fetch(...a) }) {
  let list = null, out = null, ctx = null; const buffers = new Map(), loops = new Map();
  const listed = () => (list ||= fetcher(BASE + 'manifest.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({})));
  const load = (key) => {
    if (!buffers.has(key)) buffers.set(key, listed().then((all) => {
      const rel = SOUNDS[key], m = all && all[rel]; if (!m) return null;
      const url = (ext) => BASE + rel + '.' + ext + (m.h && m.h[ext] ? `?v=${m.h[ext]}` : ''), get = (ext) => fetcher(url(ext)).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); }).then((b) => ctx.decodeAudioData(b));
      return (m.m4a ? get('m4a').catch(() => get('wav')) : get('wav')).then((buffer) => ({ buffer, start: m.loopStart, dur: m.loopDur }));
    }).catch(() => null));
    return buffers.get(key);
  };
  /** The way out, once the page is allowed to sound. */
  function ready() {
    const c = audio && audio.context; if (!c || c.state !== 'running') return false;
    if (c !== ctx) { ctx = c; out = c.createGain(); out.gain.value = 0; out.connect(c.destination); buffers.clear(); loops.clear(); }
    return true;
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
      const v = audio.volumes || { master: 1, ambient: 1 }, level = paused || audio.muted ? 0 : v.master * v.master * (v.ambient ?? 1);
      out.gain.setTargetAtTime(level, ctx.currentTime, 0.05);
      const rain = rate * (1 - snow), rush = clamp(0.45 + speed / 260, 0, 1);
      loop('glass', inside ? clamp(rain * 1.3, 0, 1) * rush : 0); loop('outside', inside ? 0 : clamp(rain * 1.2, 0, 1) * 0.6); loop('snow', clamp(rate * snow, 0, 1) * rush * (inside ? 0.7 : 0.35));
    },
    /** One clap of thunder that has arrived (lightning.js heard()). eye: { x, z, right: { x, z } }; inside: heard through the canopy. */
    thunder(s, eye, inside) {
      if (!ready()) return;
      const t = thunderOf(s.far, s.power);
      load(t.name).then((b) => {
        if (!b || !ctx) return;
        const src = ctx.createBufferSource(), low = ctx.createBiquadFilter(), g = ctx.createGain(); src.buffer = b.buffer; src.playbackRate.value = 0.92 + 0.16 * s.power;
        low.type = 'lowpass'; low.frequency.value = inside ? t.dull * 0.55 : t.dull; g.gain.value = t.gain * (inside ? 0.6 : 1); src.connect(low); low.connect(g);
        if (ctx.createStereoPanner && eye && eye.right) { const dx = s.x - eye.x, dz = s.z - eye.z, d = Math.hypot(dx, dz) || 1, p = ctx.createStereoPanner(); p.pan.value = clamp((dx * eye.right.x + dz * eye.right.z) / d, -1, 1) * 0.6; g.connect(p); p.connect(out); } else g.connect(out);
        src.start();
      });
    },
    rest() { if (out) out.gain.setTargetAtTime(0, ctx.currentTime, 0.05); },
  };
}
