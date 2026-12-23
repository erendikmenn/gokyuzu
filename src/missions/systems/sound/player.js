// The mission sounds' way into the game's mix (Web Audio): loops that sleep while nobody can hear them, one-shots that arrive when their sound
// does, other aircraft with distance, Doppler and the wall of a canopy. All of it goes into audio.input, so the game's limiter, volume,
// mute and pause hold for it too. What it plays is said in catalogue.js; who plays it: cues.js and index.js.
import { SOUNDS, CRAFT } from './catalogue.js';
import { samples, TONES } from './tones.js';
import { hear, fade, dull, jetBeam, fanBeam } from './space.js';

const lin = (d) => Math.pow(10, d / 20), clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const SILENT = 4e-4, SLEEP = 1.5;
/** What a canopy or a cabin leaves of the world outside: dB and cut-off; open: with the canopy or the door open. */
const WALL = { fighter: { db: -15, lp: 1500, open: -3 }, helicopter: { db: -9, lp: 2600, open: -2 }, airliner: { db: -21, lp: 900, open: -21 } };
const REF = 42, FALL = 0.72;      // (as the player's own aircraft from outside: src/audio/index.js)

/** @param {{ audio: object, category?: string, phone?: boolean }} o  audio: src/audio/index.js createAudioSystem() */
export function createPlayer({ audio, category = 'fighter', phone = false }) {
  const bank = new Map();                    // file or 'tone:x' → { buf, start, dur } | null (cannot be had)
  const waits = new Map();                   // … → the promise of it
  const made = new Map();                    // tone → its samples, until there is a context to put them in
  const loops = new Map(), order = [], live = [], coming = [];      // (order: the loops as a list, for the frame)
  const LIVE = phone ? 7 : 14, FLEET = phone ? 2 : 5, wall = WALL[category] || WALL.fighter;
  const ear = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 1, ry: 0, rz: 0, seen: false };
  const h = { heard: false, far: 0, rate: 1, x: 0, y: 0, z: 0, late: 0 }, src = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };
  const vol = { head: 1, world: 1, jets: 1 };
  const seats = [];                          // other aircraft with a voice: { c, type, v, d (m), was: heard a moment ago … }
  let ctx = null, bus = null, echo = null, inside = false, open = 0, hush = 0, own = 0, now = 0, volT = 0, pickT = 0;

  // ------------------------------------------------------------------------------------------------ sounds in memory
  async function fetchFile(file) {
    if (!waits.has(file)) waits.set(file, Promise.resolve(audio.buffer ? audio.buffer(file) : null).then((buf) => {
      const l = buf && buf.__loop; bank.set(file, buf ? { buf, start: l ? l.start : 0, dur: l ? l.dur : buf.duration } : null);
    }, () => { bank.set(file, null); }));
    return waits.get(file);
  }
  function fetchTone(name) { if (!made.has(name) && TONES[name]) made.set(name, samples(name)); }
  /** A part's sound: there, null (not to be had) or undefined (on its way: asked for now). */
  function get(part) {
    const key = part.tone ? part.toneKey ||= 'tone:' + part.tone : part.file;
    const b = bank.get(key);
    if (b !== undefined) return b;
    if (!part.tone) { fetchFile(part.file); return undefined; }
    fetchTone(part.tone);
    const x = made.get(part.tone);
    if (!x) { bank.set(key, null); return null; }
    const buf = ctx.createBuffer(1, x.length, 48000); buf.copyToChannel ? buf.copyToChannel(x, 0) : buf.getChannelData(0).set(x);
    made.delete(part.tone);
    const e = { buf, start: 0, dur: x.length / 48000 }; bank.set(key, e); return e;
  }

  // ------------------------------------------------------------------------------------------------ nodes
  const gain = (v = 0) => { const g = ctx.createGain(); g.gain.value = v; return g; };
  /** A parameter follows a value; nothing is sent while it stays where it is. */
  function to(o, key, param, v, tau, tol = 0.01) {
    const was = o[key]; if (was !== undefined && Math.abs(v - was) <= tol * Math.abs(was) + 1e-5) return;
    o[key] = v; param.setTargetAtTime(v, now, tau);
  }
  /** The way in, once the page may sound (a new context: everything again). */
  function ready() {
    const c = audio.context, into = c && audio.input;
    if (!into || c.state !== 'running') return false;
    now = c.currentTime;
    if (c !== ctx) {
      ctx = c; bus = {}; echo = null; volT = 0;
      for (const k of ['head', 'cabin', 'world', 'jets', 'mask']) { bus[k] = gain(0); bus[k].connect(into); }
      for (const k of [...bank.keys()]) if (k.startsWith('tone:')) bank.delete(k);
      for (const L of order) L.v = null;
      for (const s of seats) s.v = null;
      live.length = 0;
    }
    return true;
  }
  function volumes(dt) {
    if ((volT -= dt) > 0) return;
    volT = 0.25;
    const v = audio.volumes || {}, p = audio.alertPrefs || {};
    vol.head = p.chimes === false ? 0 : (v.voice ?? 1) ** 2; vol.world = (v.ambient ?? 1) ** 2; vol.jets = (v.engine ?? 1) ** 2;
  }
  /** Off the sound's own sources; o.src: AudioBufferSourceNode[] */
  function end(v, at = 0) { for (const s of v.src) { try { s.stop(at); } catch { /* */ } } }
  function free(v) { try { v.out.disconnect(); for (const s of v.src) s.disconnect(); } catch { /* */ } }

  /** A voice: its parts → low-pass → level → (left, right) → its bus. */
  function voice(def, parts, to0, placed) {
    const v = { src: [], amp: [], lp: null, g: gain(0), pan: null, out: null, G: undefined, F: undefined, P: undefined, quiet: 0 };
    let last = v.g;
    if (placed || def.bus === 'cabin') { v.lp = ctx.createBiquadFilter(); v.lp.type = 'lowpass'; v.lp.Q.value = 0.4; v.lp.connect(v.g); }
    if (placed && ctx.createStereoPanner) { v.pan = ctx.createStereoPanner(); v.g.connect(v.pan); last = v.pan; }
    v.out = last; last.connect(to0);
    const first = v.lp || v.g;
    for (let i = 0; i < parts.length; i++) {
      const s = ctx.createBufferSource(), a = gain(1); s.buffer = parts[i].buf; s.connect(a); a.connect(first); v.src.push(s); v.amp.push(a);
    }
    return v;
  }
  /** Level, tone and side of something at a place for the ear there is. */
  function placed(v, def, x, y, z, g, tau) {
    let dx = x - ear.x, dy = y - ear.y, dz = z - ear.z, far = Math.hypot(dx, dy, dz) || 1;
    const lp = Math.min(dull(far), def.top || 24000, inside ? outside(def) : 24000);
    const level = g * fade(far, def.ref || 40, def.fall ?? 0.85) * (inside ? through(def) : 1);
    to(v, 'G', v.g.gain, level, tau); to(v, 'F', v.lp.frequency, clamp(lp, 60, 20000), tau, 0.03);
    if (v.pan) to(v, 'P', v.pan.pan, clamp((dx * ear.rx + dy * ear.ry + dz * ear.rz) / Math.max(far, def.wide || 1), -1, 1) * (inside ? 0.45 : 0.8), 0.06, 0.02);
    return level;
  }
  /** Through the canopy: some sounds that matter are let through better than the wall would (def.inside, dB). */
  const through = (def) => lin(wall.db + (wall.open - wall.db) * open + (def.inside || 0) * (1 - open));
  const outside = () => wall.lp * (1 + 6 * open);
  /** Aboard: as it is in the cabin; from the camera outside def.ext dB (0 … : the airframe between). */
  const aboard = (def) => (inside ? 1 : lin(def.ext ?? -8) * fade(own, 28, 0.8));
  const levelOf = (def, k) => lin(def.db || 0) * (def.g ? def.g(k) : k);

  // ------------------------------------------------------------------------------------------------ loops
  function wake(L) {
    const parts = [];
    for (const p of L.def.parts) { const b = get(p); if (b === undefined) return false; if (b) parts.push(b); else if (L.def.parts.length === 1) { L.lost = true; return false; } }
    L.v = voice(L.def, parts, bus[L.def.bus], !!L.placed);
    L.def.parts.forEach((p, i) => { if (L.v.amp[i]) L.v.amp[i].gain.value = lin(p.db || 0); });
    parts.forEach((b, i) => {
      const s = L.v.src[i]; s.loop = true; s.loopStart = b.start; s.loopEnd = b.start + b.dur;
      s.playbackRate.value = L.rate0 = rateOf(L); s.start(0, b.start + (L.def.bus === 'head' ? 0 : ((L.seed * 7.31 + i * 0.37) % 1) * b.dur));
    });
    return true;
  }
  const rateOf = (L) => (L.def.rate ? L.def.rate(L.k) : 1) * L.rate;
  function runLoop(L, dt) {
    if (L.lost) return;
    if (!L.v && (L.k <= 0 || !wake(L))) return;
    const v = L.v, def = L.def, tau = def.tau ?? 0.15, g = L.k > 0 ? levelOf(def, L.k) * L.vol : 0;
    const level = L.placed ? placed(v, def, L.x, L.y, L.z, g, tau) : g * (def.bus === 'cabin' ? aboard(def) : 1);
    if (!L.placed) { to(v, 'G', v.g.gain, level, tau); if (v.lp) to(v, 'F', v.lp.frequency, inside ? def.top || 20000 : 5000, 0.1); }
    const r = rateOf(L); if (Math.abs(r - L.rate0) > 0.002) { L.rate0 = r; for (const s of v.src) s.playbackRate.setTargetAtTime(r, now, 0.12); }
    if (L.placed && def === SOUNDS.siren) yard(v, level);
    v.quiet = level < SILENT ? v.quiet + dt : 0;
    if (v.quiet > Math.max(SLEEP, 6 * tau)) { end(v); free(v); L.v = null; if (echo && def === SOUNDS.siren) yard(null, 0); }
  }

  /** The shelters around an alert pad: the siren once more from three walls, duller each time, never from where it stands. */
  function yard(v, level) {
    if (!v) { if (echo) { try { echo.in.disconnect(); echo.from.disconnect(echo.in); } catch { /* */ } for (const n of echo.out) n.disconnect(); echo = null; } return; }
    if (!echo) {
      if (!ctx.createDelay || phone) return;
      echo = { in: gain(0.0), from: v.g, out: [] };
      v.g.connect(echo.in);
      for (const [sec, db, hz, side] of [[0.18, -7, 2200, -0.7], [0.41, -11, 1400, 0.75], [0.73, -15, 900, -0.25]]) {
        const d = ctx.createDelay(1), f = ctx.createBiquadFilter(), g = gain(lin(db)), p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        d.delayTime.value = sec; f.type = 'lowpass'; f.frequency.value = hz; echo.in.connect(d); d.connect(f); f.connect(g);
        if (p) { p.pan.value = side; g.connect(p); p.connect(bus.world); } else g.connect(bus.world);
        echo.out.push(p || g);
      }
    }
    if (echo.from !== v.g) { v.g.connect(echo.in); echo.from = v.g; }
    to(echo, 'k', echo.in.gain, level > 0 ? 1 : 0, 0.3);
  }

  // ------------------------------------------------------------------------------------------------ one-shots
  function fire(def, at, g, rate) {
    if (live.length >= LIVE && def.bus !== 'head' && def.bus !== 'mask') return;
    const parts = [];
    for (const p of def.parts) { const b = get(p); if (b) parts.push({ ...p, ...b }); else if (b === undefined) return; }      // (not loaded yet: it would come too late)
    if (!parts.length) return;
    const v = voice(def, parts, bus[def.bus], !!at), level = lin(def.db || 0) * g;
    if (at) { placed(v, def, at.x, at.y, at.z, level, 0.001); v.g.gain.cancelScheduledValues?.(0); v.g.gain.value = v.G; v.lp.frequency.cancelScheduledValues?.(0); v.lp.frequency.value = v.F; if (v.pan) { v.pan.pan.cancelScheduledValues?.(0); v.pan.pan.value = v.P; } }
    else { v.g.gain.value = level * (def.bus === 'cabin' ? aboard(def) : 1); if (v.lp) v.lp.frequency.value = inside ? def.top || 20000 : 5000; }
    let stop = 0;
    parts.forEach((p, i) => {
      const s = v.src[i], r = rate * (p.rate || 1), t = now + (p.at || 0), long = p.sec || p.dur / r;
      s.playbackRate.value = r; v.amp[i].gain.value = lin(p.db || 0);
      if (p.sec) { const a = v.amp[i].gain; a.setValueAtTime?.(0, t); a.linearRampToValueAtTime?.(lin(p.db || 0), t + 0.08); a.setValueAtTime?.(lin(p.db || 0), t + p.sec * 0.4); a.linearRampToValueAtTime?.(0, t + p.sec); }
      s.start(t, p.start, p.sec ? p.sec * r + 0.1 : p.dur); stop = Math.max(stop, t + long);
    });
    v.until = stop + 0.1; live.push(v);
  }

  // ------------------------------------------------------------------------------------------------ other aircraft
    function near(c) { return Math.hypot(c.pos.x - ear.x, c.pos.y - ear.y, c.pos.z - ear.z); }
  /** Who is worth a voice: the nearest ones within 6 km. */
  function pick(crafts, missiles) {
    for (let i = seats.length - 1; i >= 0; i--) if (!(crafts && crafts.includes(seats[i].c)) && !(missiles && missiles.includes(seats[i].c))) { if (seats[i].v) fadeOut(seats[i].v); seats.splice(i, 1); }
    if (crafts) for (const c of crafts) seat(c, c.sound || c.type);
    if (missiles) for (const c of missiles) if (c.pos && c.vel) seat(c, 'missile');
  }
  function seat(c, type) {
    if (!CRAFT[type]) return;
    const d = near(c), had = seats.find((s) => s.c === c);
    if (had) { had.d = d * 0.8; return; }                              // (a voice once given is not passed on for a few metres)
    if (d > 6000) return;
    if (seats.length < FLEET) { seats.push({ c, type, v: null, d, lost: false, was: false, seen: false }); return; }
    let far = seats[0]; for (const s of seats) if (s.d > far.d) far = s;
    if (far.d > d) { if (far.v) fadeOut(far.v); far.c = c; far.type = type; far.v = null; far.d = d; far.lost = far.was = far.seen = false; }
  }
  /** One of those with a voice has been taken off its list. */
  const gone = (a, b) => { for (let i = 0; i < seats.length; i++) if (!(a && a.includes(seats[i].c)) && !(b && b.includes(seats[i].c))) return true; return false; };
  function fadeOut(v) { v.g.gain.setTargetAtTime(0, now, 0.08); v.until = now + 0.6; end(v, v.until); live.push(v); }
  function fly(s) {
    const c = s.c, layers = CRAFT[s.type];
    if (s.lost) return;
    if (!s.v) {
      const parts = []; let ok = true;
      for (const l of layers) { const b = get(l); if (b === undefined) ok = false; parts.push(b); }
      if (!ok) return;
      if (parts.some((b) => !b)) { s.lost = true; return; }
      s.v = voice({ bus: 'jets' }, parts, bus.jets, true); s.v.rates = layers.map(() => 0); s.v.amps = layers.map(() => undefined);
      parts.forEach((b, i) => { const n = s.v.src[i]; n.loop = true; n.loopStart = b.start; n.loopEnd = b.start + b.dur; s.v.amp[i].gain.value = 0; n.start(0, b.start + Math.random() * b.dur); });
    }
    src.x = c.pos.x; src.y = c.pos.y; src.z = c.pos.z; src.vx = c.vel.x; src.vy = c.vel.y; src.vz = c.vel.z;
    hear(src, ear, h);
    const v = s.v, on = h.heard && c.alive !== false && c.visible !== false, speed = Math.hypot(src.vx, src.vy, src.vz) || 1;
    // (a shock wave: the first moment something faster than sound can be heard)
    if (on && !s.was && s.seen && speed > 345 && h.far < 2500) { const b = SOUNDS[s.type === 'missile' ? 'msl-pass' : 'jet-boom']; if (b) fire(b, src, 1, 1); }
    s.was = on; s.seen = true;
    const cos = -(src.vx * h.x + src.vy * h.y + src.vz * h.z) / speed;
    let g = on ? fade(h.far, REF, FALL) : 0, lp = dull(h.far);
    // (one's own cockpit is loud: what comes close is let through more than the wall would, or a pass at 80 m would be a picture without sound)
    // (in formation it is only there, going by it is heard)
    if (inside) { const by = clamp((420 - h.far) / 340, 0, 1), rush = clamp(Math.hypot(src.vx - ear.vx, src.vy - ear.vy, src.vz - ear.vz) / 150, 0, 1); g *= lin(wall.db + (wall.open - wall.db) * open + (2 + by * (8 + 13 * rush)) * (1 - open)); lp = Math.min(lp, outside() * (1 + by)); }
    to(v, 'G', v.g.gain, g, on ? 0.05 : 0.02); to(v, 'F', v.lp.frequency, clamp(lp, 60, 20000), 0.06, 0.03);
    if (v.pan) to(v, 'P', v.pan.pan, clamp(h.x * ear.rx + h.y * ear.ry + h.z * ear.rz, -1, 1) * (inside ? 0.45 : 0.85), 0.05, 0.02);
    for (let i = 0; i < layers.length; i++) {
      const l = layers[i], a = lin(l.db) * l.g(c) * (l.beam === 'jet' ? jetBeam(cos) : l.beam === 'fan' ? fanBeam(cos) : 1), r = clamp(l.rate(c) * h.rate, 0.2, 4);
      if (v.amps[i] === undefined || Math.abs(a - v.amps[i]) > 0.01 * v.amps[i] + 1e-4) { v.amps[i] = a; v.amp[i].gain.setTargetAtTime(a, now, 0.08); }
      if (Math.abs(r - v.rates[i]) > 0.003) { if (v.rates[i]) v.src[i].playbackRate.setTargetAtTime(r, now, 0.05); else v.src[i].playbackRate.value = r; v.rates[i] = r; }
    }
  }

  // ------------------------------------------------------------------------------------------------ what the others call
  const api = {
    /** Files and tones into memory → a promise; one after the other on a phone. Never fails: what cannot be had stays silent. */
    async load(files, tones = []) {
      for (const t of tones) fetchTone(t);
      if (!phone) { await Promise.all(files.map(fetchFile)); return; }
      for (const f of files) await fetchFile(f);
    },
    /** Once. at: { x, y, z } or null (aboard, in the headset). */
    shot(id, at = null, g = 1, rate = 1) {
      const def = SOUNDS[id]; if (!def || !(g > 0) || !ready()) return;
      if (!at) { fire(def, null, g, rate); return; }
      const d = Math.hypot(at.x - ear.x, at.y - ear.y, at.z - ear.z);
      if (d < 25) fire(def, at, g, rate); else if (coming.length < 24) coming.push({ def, x: at.x, y: at.y, z: at.z, g, rate, t: 0 });
    },
    /** For as long as k > 0. key: one of several of the same kind. */
    loop(id, k, at = null, key = id, rate = 1, v = 1) {
      let L = loops.get(key);
      if (!L) { if (!(k > 0) || !SOUNDS[id]) return; loops.set(key, L = { def: SOUNDS[id], k: 0, x: 0, y: 0, z: 0, placed: false, rate: 1, vol: 1, v: null, lost: false, rate0: 1, seed: loops.size + 1 }); order.push(L); }
      L.k = k; L.rate = rate; L.vol = v;
      if (at) { if (!L.placed && L.v) { end(L.v); free(L.v); L.v = null; } L.placed = true; L.x = at.x; L.y = at.y; L.z = at.z; }
    },
    /** 0 .. 1: near a monument. The headset and the mask fall silent; aircraft, wind and what the place itself sounds like stay. */
    quiet(k) { hush = k; },
    /** Every frame. cam: the camera; f: the player's flight; view 'cockpit' or not; crafts, missiles: lists of { pos, vel, type, alive … } or nothing */
    frame(dt, cam, f, cockpit, crafts, missiles) {
      if (!ready()) return;
      volumes(dt); inside = cockpit; open = clamp(Number(f && f.canopy) || 0, 0, 1);
      const p = cam.position, m = cam.matrixWorld && cam.matrixWorld.elements, q = f && f.position;
      const ex = cockpit && q ? q.x : p.x, ey = cockpit && q ? q.y : p.y, ez = cockpit && q ? q.z : p.z;
      if (dt > 0) {
        const vx = (ex - ear.x) / dt, vy = (ey - ear.y) / dt, vz = (ez - ear.z) / dt, k = 1 - Math.exp(-dt / 0.12);
        if (cockpit && f.velocity) { ear.vx = f.velocity.x; ear.vy = f.velocity.y; ear.vz = f.velocity.z; }
        else if (ear.seen && vx * vx + vy * vy + vz * vz < 9e5) { ear.vx += (vx - ear.vx) * k; ear.vy += (vy - ear.vy) * k; ear.vz += (vz - ear.vz) * k; }      // (more: a cut)
      }
      ear.x = ex; ear.y = ey; ear.z = ez; ear.seen = true;
      if (m) { ear.rx = m[0]; ear.ry = m[1]; ear.rz = m[2]; }
      own = q ? Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) : 0;
      to(bus, 'h', bus.head.gain, vol.head * (1 - hush) * (inside ? 1 : 0.85), 0.1); to(bus, 'm', bus.mask.gain, inside ? vol.world * (1 - hush) : 0, 0.1);
      to(bus, 'c', bus.cabin.gain, vol.world, 0.1); to(bus, 'w', bus.world.gain, vol.world, 0.1); to(bus, 'j', bus.jets.gain, vol.jets, 0.1);
      for (let i = 0; i < order.length; i++) runLoop(order[i], dt);
      for (let i = coming.length - 1; i >= 0; i--) {                    // a sound on its way: the ear may fly to meet it, or outrun it
        const s = coming[i]; s.t += dt;
        if (s.t * 343 >= Math.hypot(s.x - ear.x, s.y - ear.y, s.z - ear.z)) { coming.splice(i, 1); fire(s.def, s, s.g, s.rate); } else if (s.t > 40) coming.splice(i, 1);
      }
      if ((crafts || missiles) && ((pickT -= dt) <= 0 || gone(crafts, missiles))) { pickT = 0.25; pick(crafts, missiles); }
      for (let i = 0; i < seats.length; i++) fly(seats[i]);
      for (let i = live.length - 1; i >= 0; i--) if (now > live[i].until) { free(live[i]); live.splice(i, 1); }
    },
    /** Everything off (a new start). */
    reset() {
      coming.length = 0; hush = 0; ear.seen = false; ear.vx = ear.vy = ear.vz = 0;
      for (const L of order) if (L.v) { end(L.v); free(L.v); }
      loops.clear(); order.length = 0; yard(null, 0);
      for (const s of seats) if (s.v) { end(s.v); free(s.v); } seats.length = 0;
      for (const v of live) { end(v); free(v); } live.length = 0;
    },
    has: (file) => !!bank.get(file),
    debug: () => ({ head: bus ? bus.h : null, loops: [...loops].filter(([, L]) => L.v).map(([k, L]) => [k, +(L.v.G || 0).toFixed(4)]), aircraft: seats.map((s) => [s.type, s.v ? +(s.v.G || 0).toFixed(4) : null, +(s.v?.rates[0] || 0).toFixed(3)]), live: live.length, coming: coming.length,
      bytes: [...bank.values()].reduce((n, b) => n + (b ? b.buf.length * b.buf.numberOfChannels * 4 : 0), 0) }),
  };
  return api;
}
