// Gökyüzü SF audio system (AU). Web Audio mixer for the offline-synthesised sound set in assets/audio/.
//
// Graph (per aircraft instance):
//   loop source → [lowpass] → layer gain ─┬─ ext send → emitter: DELAY(retarded time ⇒ doppler) → airLP → distance
//                                         │                      → teleport-dip → mach-cone gate → panner → extBus ┐
//                                         └─ int send → (engine: stereo pan → intEngine → cockpit LP²) | intDirect → intBus ├→ mix → pause duck → mute
//   voices / chimes → alertBus ─────────────────────────────────────────────────────────────────────────────────────┤   → glue comp → limiter → out
//   ui clicks → uiBus ─────────────────────────────────────────────────────────────────────────────────────────────────┘
// Exterior: per-emitter directivity (fan tones forward, jet roar aft), 1/r attenuation, air absorption, a delay line
// driven by the *retarded* distance (so doppler, propagation delay and flyby timing are physical), panning from the
// retarded position, Mach-cone gating + sonic boom. Interior: per-layer cockpit sends, muffled engine path.
//
// Player preferences (src/core/settings.js; createAudioSystem({ settings: false }) opts out, e.g. the dev/audio.html lab):
//   volumes          setVolumes() (main.js passes settings.volumes); applied squared (perceptual taper)
//   muted            follows settings.muted: silent AND the AudioContext suspended (no render thread work); while muted
//                    before the first sound no AudioContext is created at all. setMuted() / toggleMute() (the M key)
//                    persist the choice through patchSettings(), so "Sesi kapat" in Ayarlar and M are the same switch.
//   alerts           settings.alerts.voice ('all' | 'critical' | 'off') filters spoken alerts, alerts.chimes the alert
//                    tones / loops / A/P-disconnect alert (src/audio/alert-prefs.js)
// iOS: the audio session is 'ambient' (the ring / silent switch silences the game, other apps' music keeps playing), the
// context is created and resumed inside a user gesture and unlocked with a silent buffer.
import * as THREE from 'three';
import { band, clamp, db, sstep } from './util.js';
import { approachGeometry, keepApproach, glideslopeDots, runwayEnds } from '../flight/fixedwing-autopilot.js';
import { detectDevice } from '../core/gpu-device.js';   // mobile hook: staged decoding on phones / tablets
import { clearMechanics, newFlight, updateContact, updateMotion, wheelState } from './mechanics.js';
import { activeMap } from '../maps/index.js';
import { storedSettings, patchSettings } from '../core/settings.js';
import { isNetworkError, retryIn, withRetry } from '../core/assets.js';
import { loadCode } from '../core/load-code.js';
import { createApronMix } from './apron.js';
import { DEFAULT_ALERT_PREFS, alertPrefsFrom, voiceAllowed, voiceClass } from './alert-prefs.js';
import { VOICES } from './voices/index.js';
import { LOOPS } from './loops/index.js';

const isMobile = () => { try { const d = detectDevice(); return d.kind === 'phone' || d.kind === 'tablet'; } catch { return false; } };

const ASSET_BASE = new URL('../../assets/audio/', import.meta.url).href;
const VOICE_BASE = new URL('./voices/', import.meta.url).href;      // the spoken warnings that come with the code (voices/index.js)
const LOOP_BASE = new URL('./loops/', import.meta.url).href;        // … and the engine and wind loops (loops/index.js)
const C_SOUND = 343;
const STANDS = 20;             // m/s: a camera slower than this over the ground stands (spotter, fly-by)
const MAX_DELAY = 12;          // s of propagation delay (≈4 km); farther sources are inaudible anyway
const FT = 3.28084;
const HIST = 2048;          // aircraft position history (ring buffer) for retarded-time lookups
const TARGET_LUFS = -20;    // loops are mastered to this; the manifest corrects files that were peak-limited
const TRACE_MAX = 600;

const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'boolean' ? +v : d);

export function createAudioSystem({ camera: defaultCamera, settings: followSettings = true } = {}) {
  let ctx = null;
  let G = null;
  let inst = null;
  let started = false;
  let userPaused = false;
  let loadSeq = 0;
  const bufCache = new Map();
  let bank = null;                // active profile's files, including shared ones
  let manifest = null;
  let manifestP = null;
  const warned = new Set();
  const lost = new Map();        // files that could not be had: name -> when they are asked for again (core/assets.js retryIn)
  // alert trace (test hook): every voice / tone / alert loop start and stop, newest last
  const trace = [];
  const traceAdd = (kind, id, extra) => {
    const e = { t: ctx ? +ctx.currentTime.toFixed(3) : 0, kind, id, ...(extra || {}) };
    trace.push(e);
    if (trace.length > TRACE_MAX) trace.splice(0, trace.length - TRACE_MAX);
  };
  let runways = null, runwaysP = null;
  const lostRunways = {};
  const loadRunways = () => {
    if (activeMap().runways) {
      runways = activeMap().runways;
      return Promise.resolve();
    }
    // ILS geometry for EGPWS mode 5: the active map's runways (src/maps/index.js)
    if (!runwaysP) {
      runwaysP = fetch(new URL(`../../${activeMap().data}runways.json`, import.meta.url).href).then((r) => (r.ok ? r.json() : null)).then((j) => { runways = j; }, (e) => {
        runwaysP = null;
        const wait = retryIn(lostRunways, e);
        if (wait !== null) setTimeout(loadRunways, wait);
      });
    }
    return runwaysP;
  };
  // scratch objects (no per-frame allocation)
  const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3(), vCam = new THREE.Vector3();
  const vFwd = new THREE.Vector3(), vVel = new THREE.Vector3(), vCamVel = new THREE.Vector3();
  const qA = new THREE.Quaternion();
  const mCamInv = new THREE.Matrix4();
  const prevCam = new THREE.Vector3();
  let prevCamValid = false;

  // user volume categories (0..1): master, engine (engines/rotors), voice (callouts + alert tones), ambient
  const vol = { master: 1, engine: 1, voice: 1, ambient: 1 };
  // what a mission holds back (quiet near a monument) or plays itself (the mask's breath): factors, 1 = as always; info false: no
  // callouts, advisories and chimes; crash false: a crash is not heard (commemorative flights); bed: every layer, while somebody
  // speaks on a mission's radio
  const hush = { alerts: 1, info: true, clicks: 1, crash: true, bed: 1, layers: {} };
  let alertPrefs = { ...DEFAULT_ALERT_PREFS };                // settings.alerts (voice filter, alert tones on / off)
  const ENGINE_LAYER = /^(whine|roar|ab|rumble|fan|buzzsaw|jet|ip$|hp$|cabin|reverse|apu|rotor|slap|tail|turbine|gearbox)/;
  const ENGINE_SHOT = /^(abLightoff|abOut|reverser|engineOut|engineLight)$/;
  // At most one pending or audible cue per mechanism. Related parts (main
  // wheels, nose wheel) still have separate sounds when they make contact.
  const EFFECT = {
    gearUnlock: 'gear', gearLockDown: 'gear', gearLockUp: 'gear', gearDoor: 'gearDoor', gearDoorShut: 'gearDoor', gearLever: 'gearLever', flapLever: 'flap',
    spoiler: 'spoiler', speedbrake: 'spoiler', reverser: 'reverser', bump: 'bump',
    touchdownLight: 'main', touchdownHeavy: 'main', noseTouch: 'nose',
    canopyUnlock: 'canopy', canopyLock: 'canopy', canopySeal: 'seal', click: 'lamp', crash: 'crash',
    canopyStop: 'canopy', strut: 'strut', brakeLever: 'brakeLever', engineOut: 'flame', engineLight: 'flame', throttleGate: 'gate', thrustNotch: 'gate', slats: 'slats', chute: 'chute', chuteDrop: 'chute', refuelLatch: 'boom', refuelRelease: 'boom',
  };
  const warnOnce = (k, ...a) => { if (!warned.has(k)) { warned.add(k); console.warn('[audio]', ...a); } };

  // ------------------------------------------------------------------------------------------------ context
  // The real AudioContext is only created once the page has seen a user gesture (autoplay policy: no console
  // warning, no suspended context). Decoding happens earlier on an OfflineAudioContext, so loading never waits.
  let gestureHooked = false;
  let pending = null;          // { id, profile } loaded before the context existed
  const hasGesture = () => { const ua = typeof navigator !== 'undefined' && navigator.userActivation; return !ua || ua.hasBeenActive; };
  function hookGesture() {
    if (gestureHooked) return;
    gestureHooked = true;
    const go = () => { if (!ctx) activate(); };
    for (const ev of ['pointerdown', 'keydown', 'touchend', 'mousedown']) window.addEventListener(ev, go, { passive: true, capture: true });
  }
  /** Create the context (inside a user gesture) and attach what was loaded before it existed. */
  function activate() {
    if (!ctx && !ensureContext()) return false;
    if (pending && !inst) { inst = buildInstance(pending.id, pending.profile); pending = null; }
    if (started) start();
    return true;
  }
  let decodeCtx = null;
  function decoder() {
    if (ctx) return ctx;
    if (!decodeCtx) {
      const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      decodeCtx = OAC ? new OAC(1, 1, 48000) : null;
    }
    return decodeCtx;
  }

  function ensureContext() {
    if (ctx) return ctx;
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AC) { warnOnce('noac', 'Web Audio unavailable'); return null; }
    if (api.muted) { hookGesture(); return null; }                 // muted: no context until the player wants sound
    if (!hasGesture()) { hookGesture(); return null; }
    // iOS / iPadOS (Safari 17+): an explicit 'ambient' session respects the ring / silent switch and mixes with the
    // player's music instead of stopping it (the settings panel tells iPhone players about the switch)
    try { const as = navigator.audioSession; if (as && as.type === 'auto') as.type = 'ambient'; } catch { /* older WebKit */ }
    try { ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { warnOnce('acfail', 'AudioContext failed', e); return null; }
    // iOS unlock: a context started from a gesture plays once a first buffer has started inside that gesture
    try { const b = ctx.createBufferSource(); b.buffer = ctx.createBuffer(1, 1, ctx.sampleRate); b.connect(ctx.destination); b.start(0); } catch { /* */ }
    G = {};
    const g = (v = 1) => { const n = ctx.createGain(); n.gain.value = v; return n; };
    G.out = g(0);
    G.limiter = ctx.createDynamicsCompressor();
    Object.assign(G.limiter, {});
    // NB: DynamicsCompressorNode applies an automatic, static make-up gain (≈ +3.5 dB for these settings);
    // the mix gain below is calibrated with it (tools/audio/probe.mjs level matrix).
    G.limiter.threshold.value = -2; G.limiter.knee.value = 0; G.limiter.ratio.value = 20;
    G.limiter.attack.value = 0.002; G.limiter.release.value = 0.12;
    G.glue = ctx.createDynamicsCompressor();
    G.glue.threshold.value = -14; G.glue.knee.value = 14; G.glue.ratio.value = 2;
    G.glue.attack.value = 0.015; G.glue.release.value = 0.35;
    G.mute = g(api.muted ? 0 : 1);
    G.duck = g(userPaused ? 0 : 1);   // (a context first created on the pause screen / a mission card: silent from its first sample)
    G.mix = g(db(0));
    // always two channels: when a sleeping bus took the last stereo input away, the mix fell to mono, and the browser then
    // clears the state of the high-pass behind it (a click 0.6 s after every change into a cockpit with a mono interior)
    G.mix.channelCount = 2; G.mix.channelCountMode = 'explicit';
    G.analyser = ctx.createAnalyser();
    G.analyser.fftSize = 4096;
    G.hp = ctx.createBiquadFilter(); G.hp.type = 'highpass'; G.hp.frequency.value = 22; G.hp.Q.value = 0.7;
    G.vol = g(vol.master * vol.master);                       // user master volume (squared = perceptual taper)
    G.mix.connect(G.hp).connect(G.duck).connect(G.mute).connect(G.glue).connect(G.limiter).connect(G.out).connect(G.vol).connect(ctx.destination);
    // phones / tablets: their speakers give almost nothing below ~250 Hz, where the engines' power is (afterburner
    // rumble, jet roar, rotor thump). The low band is passed through a soft nonlinearity whose 2nd / 3rd harmonics fall
    // where the speaker works, and the ear restores the missing fundamental (psychoacoustic bass). 4 nodes; ?bass=0
    // turns it off (A/B), ?bass=1 turns it on elsewhere.
    const bassQ = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('bass') : null;
    if (bassQ === '1' || (bassQ !== '0' && isMobile())) {
      G.bassLP = ctx.createBiquadFilter(); G.bassLP.type = 'lowpass'; G.bassLP.frequency.value = 130; G.bassLP.Q.value = 0.7;
      G.bassSh = ctx.createWaveShaper();
      const c = new Float32Array(1024);
      for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; c[i] = 0.55 * Math.tanh(2.5 * x) + 0.6 * x * x; }   // odd + even harmonics
      G.bassSh.curve = c;
      G.bassBP = ctx.createBiquadFilter(); G.bassBP.type = 'bandpass'; G.bassBP.frequency.value = 260; G.bassBP.Q.value = 0.8;
      G.bassG = g(0.5);
      G.mix.connect(G.bassLP).connect(G.bassSh).connect(G.bassBP).connect(G.bassG).connect(G.duck);
    }
    G.out.connect(G.analyser);
    G.ext = g(0); G.ext.connect(G.mix);
    G.int = g(1); G.int.connect(G.mix);
    G.intEng = g(1);
    G.intLP = ctx.createBiquadFilter(); G.intLP.type = 'lowpass'; G.intLP.frequency.value = 1200; G.intLP.Q.value = 0.5;
    G.intLP2 = ctx.createBiquadFilter(); G.intLP2.type = 'lowpass'; G.intLP2.frequency.value = 2400; G.intLP2.Q.value = 0.5;
    G.intEng.connect(G.intLP).connect(G.intLP2).connect(G.int);
    G.intDirect = g(1); G.intDirect.connect(G.int);
    G.alert = g(1); G.alert.connect(G.mix);
    G.ui = g(0.8); G.ui.connect(G.mix);
    const resume = () => { if (ctx && started && !document.hidden && !wantIdle() && ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().catch(() => {}); };
    for (const ev of ['pointerdown', 'keydown', 'touchend', 'mousedown']) window.addEventListener(ev, resume, { passive: true, capture: true });
    document.addEventListener('visibilitychange', () => {
      if (!ctx) return;
      syncAlerts();
      if (document.hidden) { holdEffects(inst); ctx.suspend().catch(() => {}); } else resume();
    });
    // start() may have run before the page had a gesture (a direct link) and the context be created later by another
    // path (loadAircraft): the output fade-in of start() belongs to the context, not to that first call
    if (started) fadeIn();
    return ctx;
  }

  function start() {
    started = true;
    syncHost();
    if (!ensureContext()) return;
    if (ctx.state !== 'running' && !wantIdle()) ctx.resume().catch(() => {});
    syncIdle();
    fadeIn();
  }
  function fadeIn() {
    const t = ctx.currentTime;
    G.out.gain.cancelScheduledValues(t);
    G.out.gain.setValueAtTime(G.out.gain.value, t);
    G.out.gain.setTargetAtTime(0.89, t + 0.05, 0.35);
  }

  /** Mute / unmute everything (the levels are kept). In the game (settings mode) the choice is persisted as settings.muted
   *  unless save is false. Unmuting inside a user gesture creates / resumes the context there (iOS). Returns the state. */
  function setMuted(m, { save = followSettings } = {}) {
    const want = !!m;
    const changed = want !== api.muted;
    api.muted = want;
    if (G) G.mute.gain.setTargetAtTime(want ? 0 : 1, ctx.currentTime, 0.05);
    if (!want && !ctx) activate();
    syncIdle();
    if (changed && save) patchSettings({ muted: want });           // → 'gokyuzu:settings': Ayarlar, telemetry
    syncHost();
    return want;
  }
  const toggleMute = () => setMuted(!api.muted);
  // src/app/main.js's M handler flips its own flag (window.__game.userMuted) and hands it to setMuted(): keep that flag equal
  // to the real (persisted) state, so the next press always flips what the player hears. Harmless once the host calls
  // toggleMute() instead.
  function syncHost() {
    try { const g = globalThis.__game; if (followSettings && g && g.audio === api && typeof g.userMuted === 'boolean') g.userMuted = api.muted; } catch { /* */ }
  }

  /** settings.alerts → which spoken alerts / alert tones may sound (src/audio/alert-prefs.js); applies at once. */
  function setAlertPrefs(p) {
    const n = alertPrefsFrom(p);
    if (n.voice === alertPrefs.voice && n.chimes === alertPrefs.chimes) return;
    alertPrefs = n;
    const I = inst;
    if (!I || !ctx) return;
    I.queue = I.queue.filter((q) => voiceAllowed(q.tag, n.voice));
    if (I.voice && !voiceAllowed(I.voice.tag, n.voice)) {
      cutVoice(I);
    }
    if (!n.chimes) {
      I.alertSeq++;
      stopApDisc(I);
      for (const id in I.sysLoops) { const L = I.sysLoops[id]; if (L.on) { L.on = false; traceAdd('loop-', id); } loopGain(L, 0, 0.03); }
      for (const id in I.alertLoops) loopGain(I.alertLoops[id], 0, 0.03);
    }
  }

  // Pause sources: the player's pause (P / Esc, source 'user') and a mission card holding the flight ('mission',
  // src/missions/runtime.js) are separate switches; the sound stays off while any of them holds. (One shared boolean
  // let the pause toggle undo the mission's hold: pausing and resuming over a briefing or a result card played the
  // engines behind the card.)
  const pausedBy = new Set();
  function setPaused(p, source = 'user') {
    if (p) pausedBy.add(source); else pausedBy.delete(source);
    userPaused = pausedBy.size > 0;
    if (G) G.duck.gain.setTargetAtTime(userPaused ? 0 : 1, ctx.currentTime, userPaused ? 0.08 : 0.2);
    syncIdle();
  }

  // Idle graph: a paused / held flight, muted sound or a zero master volume still cost the audio thread its full render
  // load (every loop, filter, delay line and panner runs at 48 kHz behind a zero gain). The context is suspended once the
  // fade-out is over (IDLE_MS) and resumed the moment sound is wanted again; update() does nothing while it is not
  // running (no parameter automation piles up), and the first update after it restarts transitions and the doppler
  // history like after a reset (no stale one-shots, voices or pitch sweeps).
  const IDLE_MS = 600;
  let idleTimer = 0, idleSuspended = false;
  function wantIdle() { return userPaused || api.muted || vol.master <= 0; }
  function alertsHeld() { return wantIdle() || !vol.voice || (ctx && document.hidden); }
  function syncAlerts() {
    if (alertsHeld()) {
      stopVoice();
      if (inst?.apd && !inst.apd.srcs.length) stopApDisc(inst);
    } else {
      // Resume the download, never the call that asked for it.
      for (const job of bufCache.values()) if (job.wake) { job.wake(); job.wake = null; }
      downloads.pump();
      decodes.pump();
    }
  }
  function syncIdle() {
    syncAlerts();
    if (!ctx) return;
    clearTimeout(idleTimer);
    if (wantIdle()) {
      holdEffects(inst);
      idleTimer = setTimeout(() => {
        if (!ctx || !wantIdle() || ctx.state !== 'running') return;
        idleSuspended = true;
        ctx.suspend().catch(() => {});
      }, IDLE_MS);
    } else {
      if (idleSuspended && inst) { inst.teleport = inst.resumed = true; inst.histN = 0; }      // (the same flight goes on)
      idleSuspended = false;
      if (started && !document.hidden && ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().catch(() => {});
    }
  }

  // ------------------------------------------------------------------------------------------------ loading
  const refusal = (r) => Object.assign(new Error(`HTTP ${r.status}`), { response: r });
  /** The list's answer when it is not the list: a server that is busy is asked again, one that has none is not (WAV masters then). */
  const answer = (r) => { const e = refusal(r); if (isNetworkError(e)) throw e; return {}; };
  function loadManifest() {
    if (!manifestP) {
      // Keep retries on the shared file list. A transient gateway response
      // should not start an independent retry for every waiting audio layer.
      const url = ASSET_BASE + 'manifest.json';
      manifestP = withRetry(async () => {
        const r = await fetch(url, { cache: 'no-cache' });
        if (r.ok) return r.json();
        r.body?.cancel?.().catch(() => {});
        return answer(r);
      }, url)
        .then((m) => { manifest = m || {}; return manifest; }, (e) => { manifestP = null; throw e; });
    }
    return manifestP;
  }

  function decode(ab) {
    const dc = decoder();
    if (!dc) return Promise.reject(new Error('no decoder'));
    return new Promise((res, rej) => {
      const p = dc.decodeAudioData(ab, res, rej);
      if (p && p.then) p.then(res, rej);
    });
  }

  // Delivery format: AAC/M4A (≈8× smaller; decodeAudioData in Safari/Chrome/Firefox trims the encoder priming) when
  // the browser can play it and the manifest lists it, else the WAV master (or, for a loop of the code that the pack lacks, an MP3). Loops are encoded with 0.1 s of
  // wrap-around guard material and played through loopStart/loopEnd, which keeps them gapless.
  const packOnly = new Set(); // a loop or a word of the code that the server does not have: the asset pack's file of the same name plays
  const wavOnly = new Set(); // a refused AAC stays on WAV even if that download needs another attempt
  let m4aOK = null;
  function canM4A() {
    if (m4aOK === null) {
      try { m4aOK = !!(typeof Audio !== 'undefined' && new Audio().canPlayType('audio/mp4; codecs="mp4a.40.2"')); } catch { m4aOK = false; }
    }
    return m4aOK;
  }
  // Keep the aircraft's preload order without tying up a download slot while
  // decoding. Leave one extra slot for a sound needed now, even during backoff.
  function preloadQueue(limit) {
    const waiting = new Map();
    let busy = 0;
    function pump() {
      while (waiting.size && busy <= limit) {
        let next;
        for (const job of waiting.keys()) {
          if (job.alert && alertsHeld()) continue; // other effects can still preload
          if (!job.later) { next = job; break; }
          next ??= job;
        }
        if (!next || (next.later && busy === limit)) return;
        const start = waiting.get(next);
        waiting.delete(next);
        busy++;
        start();
      }
    }
    async function run(job, work) {
      const { signal } = job.controller;
      signal.throwIfAborted();
      let abort;
      try {
        return await new Promise((resolve, reject) => {
          abort = () => reject(signal.reason);
          signal.addEventListener('abort', abort, { once: true });
          waiting.set(job, async () => {
            if (signal.aborted) return;
            try { resolve(await work()); } catch (e) { reject(e); }
          });
          if (!job.later || busy < limit) pump();
        });
      } finally {
        signal.removeEventListener('abort', abort);
        if (!waiting.delete(job)) busy--; // already started
        pump();
      }
    }
    return { run, pump };
  }
  const downloads = preloadQueue(3), decodes = preloadQueue(2);

  async function fetchDecode(url, job) {
    const { signal } = job.controller;
    const read = async () => {
      signal.throwIfAborted(); // withRetry may be waking from an old aircraft's backoff
      while (job.alert && alertsHeld()) {
        await new Promise(resolve => { job.wake = resolve; });
        signal.throwIfAborted();
      }
      const r = await fetch(url, { signal });
      if (r.ok) {
        signal.throwIfAborted();
        return r.arrayBuffer();
      }
      r.body?.cancel?.().catch(() => {});
      signal.throwIfAborted();
      throw refusal(r);
    };
    // Promotion changes priority, never the promise shared by preload, retries
    // and playback. Loops still decode immediately so they can attach together.
    const download = () => job.retry ? withRetry(read, url) : read();
    const queued = job.later || job.loop || job.retry;
    const ab = queued ? await downloads.run(job, download) : await read();
    signal.throwIfAborted();
    return queued && !job.loop ? decodes.run(job, () => decode(ab)) : decode(ab);
  }

  async function loadBuffer(rel, job) {
    const word = VOICES[rel], own = word || LOOPS[rel];
    const ours = async (base, ext, h) => {
      const buf = await fetchDecode(`${base}${rel}.${ext}?v=${h}`, job);
      if (own.loopDur) buf.__loop = { start: own.loopStart, dur: own.loopDur };
      return buf;
    };
    if (own?.mp3 && !canM4A()) return ours(LOOP_BASE, 'mp3', own.mp3);
    if (own && (word || canM4A()) && !packOnly.has(rel)) {
      try {
        return await (word ? ours(VOICE_BASE, 'mp3', own.h) : ours(LOOP_BASE, 'm4a', own.h));
      } catch (e) {
        if (job.controller.signal.aborted || e?.name === 'AbortError' || isNetworkError(e)) throw e;
        if (own.mp3) return ours(LOOP_BASE, 'mp3', own.mp3);
        if (!(await loadManifest())[rel]) throw e;      // (the pack has no such file: ask for ours again later)
        if (e?.response?.status) packOnly.add(rel);
      }
    }
    const m = (await loadManifest())[rel];
    // The publish build writes a separate content hash for each format.
    const url = ext => ASSET_BASE + rel + '.' + ext + (m?.h?.[ext] ? `?v=${m.h[ext]}` : '');
    if (m?.m4a && !wavOnly.has(rel) && canM4A()) {
      try {
        const buf = await fetchDecode(url('m4a'), job);
        if (typeof m.loopStart === 'number' && typeof m.loopDur === 'number') buf.__loop = { start: m.loopStart, dur: m.loopDur };
        return buf;
      } catch (e) {
        // A broken or missing AAC can have a WAV master. A lost connection cannot be fixed by changing formats.
        if (job.controller.signal.aborted || e?.name === 'AbortError' || isNetworkError(e)) throw e;
        if (job.retry && e?.response?.status) wavOnly.add(rel); // transient statuses were rethrown above
      }
    }
    return fetchDecode(url('wav'), job);
  }

  function forget(rel) {
    const job = bufCache.get(rel);
    job?.controller.abort();
    job?.wake?.();
    bufCache.delete(rel);
  }

  // Repeaters run every frame. A warning that cannot play must not take
  // the voice channel from another one or start a new request during backoff.
  function unavailable(rel) {
    const retryAt = lost.get(rel)?.retryAt;
    return retryAt != null && retryAt > performance.now();
  }

  function promote(job) {
    if (!job?.later) return;
    job.later = false;
    downloads.pump();
    decodes.pump();
  }

  function getBuffer(rel, { later = false } = {}) {
    if (!rel) return Promise.resolve(null);
    const cached = bufCache.get(rel);
    if (cached) {
      if (!later) promote(cached);
      return cached.promise;
    }
    if (unavailable(rel)) return Promise.resolve(null);
    const warningLoop = bank?.warningLoops.has(rel);
    const job = {
      later, alert: bank?.alerts.has(rel), loop: warningLoop || bank?.layers.has(rel),
      retry: bank?.files.has(rel) && !warningLoop, controller: new AbortController(),
    };
    job.promise = loadBuffer(rel, job).then((buf) => {
      if (bufCache.get(rel) !== job) return null;
      lost.delete(rel);
      job.ready = !!buf;
      return buf;
    }, (e) => {
      if (bufCache.get(rel) !== job) return null;
      if (e?.name === 'AbortError') { forget(rel); return null; }
      warnOnce('f:' + rel, `sound ${rel} unavailable (${e?.message || e})`);
      const r = lost.get(rel) || {}; lost.set(rel, r);
      r.wait = retryIn(r, e);
      // Throttle failed downloads across events and aircraft changes. A missing
      // manifest still has its own shared retry path, before any file is read.
      const fileFailure = job.retry && manifest && (r.wait === null || isNetworkError(e));
      if (job.alert || fileFailure) {
        r.retryAt = r.wait === null ? Infinity : performance.now() + r.wait;
      } else delete r.retryAt;
      if (r.wait !== null) bufCache.delete(rel);
      return null;
    });
    bufCache.set(rel, job);
    return job.promise;
  }

  function normFor(rel, loop) {
    const m = ((LOOPS[rel]?.mp3 || (canM4A() && !packOnly.has(rel))) && LOOPS[rel]) || (manifest && manifest[rel]);
    if (!m || !loop || typeof m.lufs !== 'number') return 1;
    return db(clamp(TARGET_LUFS - m.lufs, -6, 6));
  }

  function collectFiles(p) {
    const alerts = new Set(), loops = new Set();
    const a = p.alerts || {};
    for (const r of a.rules || []) { if (r.voice) alerts.add(r.voice); if (r.loop) loops.add(r.loop); }
    for (const c of a.callouts || []) alerts.add(c.voice);
    for (const k of ['chime', 'apDisconnect', 'apDisconnectLoop', 'apButton', 'altAlert', 'retard', 'lock']) if (a[k]) alerts.add(a[k]);
    for (const mk of a.systems || []) {
      const sys = mk();
      for (const f of sys.files || []) alerts.add(f);
      for (const L of Object.values(sys.loops || {})) loops.add(L.file);
    }
    const layers = new Set((p.layers || []).map(l => l.file));
    // Preserve preload order without consuming the live slot just to attach a loop.
    const files = new Set([...layers, ...loops, ...alerts, ...Object.values(p.shots || {})]);
    files.delete(undefined); files.delete(null);
    return { files, alerts, warningLoops: loops, layers };
  }

  async function loadAircraft(id, { slow = false } = {}) {
    const seq = ++loadSeq;
    if (typeof window === 'undefined' || !(window.AudioContext || window.webkitAudioContext)) return;
    ensureContext();
    let profile;
    try {
      profile = (await loadCode(() => import(`./profiles/${id}.js`))).default;
    } catch (e) {
      warnOnce('p:' + id, `no sound profile for "${id}"`, e);
      if (seq === loadSeq) {
        teardown();
        for (const rel of bank?.files || []) forget(rel);
        bank = null;
      }
      return;
    }
    if (seq !== loadSeq) return;
    teardown();
    const mf = loadManifest();
    if (profile.alerts?.systems?.length) loadRunways();
    bank = collectFiles(profile);
    const { files, layers: layerFiles } = bank;
    // the previous aircraft's own sounds (15 ... 20 MB decoded) go; the shared ones stay
    for (const rel of bufCache.keys()) if (!files.has(rel)) forget(rel);
    // mobile hook (docs/errors/audit.md #1): phones / tablets decode the aircraft's own engine / rotor loops first, the
    // shared layers (wind, gear, brakes…) 5 s later and alerts / callouts / one-shots from 10 s on, one at a time
    // (they are also fetched on demand when played), so the decoded PCM does not land in the post-ready memory peak
    const rest = [...files].filter(f => !layerFiles.has(f));   // (warnings and callouts first)
    const preload = f => getBuffer(f, { later: true });
    let loads;
    if (!isMobile()) {
      // first what is heard all the time; alerts, callouts and one-shots in turn (a slow line, main.js: 3 s later, or when played)
      loads = [...layerFiles].map(preload);
      const others = () => { if (seq === loadSeq) for (const f of rest) preload(f); };
      if (slow) setTimeout(others, 3000); else others();
    } else {
      const own = [...layerFiles].filter((f) => !/^common\//.test(f)), shared = [...layerFiles].filter((f) => /^common\//.test(f));
      loads = own.map(preload);
      const later = (list, ms) => setTimeout(async () => { for (const f of list) { if (seq !== loadSeq) return; await preload(f); } }, ms);
      later(shared, 5000);
      later(rest, 10000);
    }
    await mf.catch(() => {});
    if (seq !== loadSeq) return;
    if (ctx) inst = buildInstance(id, profile);
    else { pending = { id, profile }; hookGesture(); }
    // resolve when everything is decoded, but never hold the loading screen for more than 1.5 s: sources attach
    // themselves as soon as their buffer arrives
    await Promise.race([Promise.allSettled(loads), new Promise((r) => setTimeout(r, 1500))]);
  }

  // ------------------------------------------------------------------------------------------------ graph
  function gainNode(v = 0) { const n = ctx.createGain(); n.gain.value = v; return n; }

  function makeEmitter(name, d) {
    const em = {
      name, def: d, ref: d.ref ?? 30, offset: new THREE.Vector3().fromArray(d.offset || [0, 0, 0]), resolvedFor: null,
      in: gainNode(1), inJet: gainNode(1), lp: ctx.createBiquadFilter(), aft: ctx.createBiquadFilter(), dist: gainNode(0), delay: ctx.createDelay(MAX_DELAY), post: gainNode(1),
      cone: gainNode(1), pan: ctx.createPanner(), intIn: gainNode(1), intPan: null,
      tau: 0, delayCur: 0, prevTau: 0, freezeUntil: 0, d: 0, cos: 1, world: new THREE.Vector3(), retarded: new THREE.Vector3(),
      last: {},
    };
    em.lp.type = 'lowpass'; em.lp.Q.value = 0.55; em.lp.frequency.value = 20000;
    em.aft.type = 'highshelf'; em.aft.frequency.value = 1500; em.aft.gain.value = 0;
    const p = em.pan;
    p.panningModel = 'equalpower'; p.distanceModel = 'linear'; p.refDistance = 1; p.maxDistance = 1e5; p.rolloffFactor = 0;
    em.inJet.connect(em.aft).connect(em.delay);        // jet-mixing layers: darker near the jet axis
    // distance and air absorption come after the delay: they belong to the path of the sound that arrives now. (In front of
    // it, a cut to a far camera went on playing seconds of what the near camera had put into the line, at the near level.)
    em.in.connect(em.delay).connect(em.lp).connect(em.dist).connect(em.post).connect(em.cone).connect(em.pan).connect(G.ext);
    em.ei = +(/^eng(\d)$/.exec(name)?.[1] ?? 0) - 1;
    // ground reflection (image source): a second, slightly later arrival → the sweeping comb 'flanger' of a flyby
    em.refl = ctx.createDelay(0.25); em.refl.delayTime.value = 0.01;
    em.reflLP = ctx.createBiquadFilter(); em.reflLP.type = 'lowpass'; em.reflLP.frequency.value = 800; em.reflLP.Q.value = 0.5;
    em.reflG = gainNode(0);
    em.post.connect(em.refl).connect(em.reflLP).connect(em.reflG).connect(em.cone);
    em.turb = 0; em.turbTarget = 0; em.turbNext = 0; em.gust = 0; em.slow = 0; em.gustTarget = 0; em.gustNext = 0; em.puff = 0; em.puffTarget = 0; em.puffNext = 0;
    if (ctx.createStereoPanner && d.intPan) {
      em.intPan = ctx.createStereoPanner(); em.intPan.pan.value = d.intPan;
      em.intIn.connect(em.intPan).connect(G.intEng);
    } else em.intIn.connect(G.intEng);
    return em;
  }

  function buildInstance(id, profile) {
    const I = {
      id, profile, dir: id, emitters: {}, layers: [], alertLoops: {}, nodes: [], ruleState: {}, co: {},
      voice: null, room: 1, queue: [], alertSeq: 0, effectSeq: 0, shots: new Map(), s: makeState(profile), P: null, idleN1: null, fuel0: 0, hist: new Float64Array(HIST * 4),
      histN: 0, histHead: 0, lastT: 0, crashT: -99, boomT: -99, touchT: -99, noseDone: true, bumpDist: 0, vsAir: 0,
      gearMoveT: -9, flapT: -9, canopyT: -9,
      retardNext: 0, firstUpdate: true, apOn: null, lights: null, last: {},
      systems: [], sysLoops: {}, ended: {}, heard: {}, holdUntil: 0, holdPrio: 0, graceUntil: 0, fcuValid: false,
    };
    for (const [name, d] of Object.entries(profile.emitters || { air: { offset: [0, 0, 0] } })) I.emitters[name] = makeEmitter(name, d);
    if (!I.emitters.air) I.emitters.air = makeEmitter('air', { offset: [0, 0, 0], ref: 25 });
    I.emList = Object.values(I.emitters);
    const nE = Math.max(1, profile.engines || 1);
    for (const def of profile.layers || []) {
      if (def.perEngine) for (let i = 0; i < nE; i++) addLayer(I, def, i);
      else addLayer(I, def, -1);
    }
    for (const mk of profile.alerts?.systems || []) {
      const sys = mk();
      I.systems.push(sys);
      for (const [lid, def] of Object.entries(sys.loops || {})) {
        const id = `${sys.name}:${lid}`;
        const L = { id: 'alert:' + id, def: { file: def.file }, g: gainNode(0), src: null, last: {}, norm: 1, db: def.db ?? 0, on: false };
        L.g.connect(G.alert);
        L.input = L.g; L.exits = [[L.g, G.alert]];
        attachLoop(I, L);
        I.sysLoops[id] = L;
      }
    }
    for (const r of profile.alerts?.rules || []) {
      if (!r.loop) continue;
      const L = { id: 'alert:' + r.id, def: { file: r.loop }, g: gainNode(0), src: null, last: {}, norm: 1 };
      L.g.connect(G.alert);
      L.input = L.g; L.exits = [[L.g, G.alert]];
      attachLoop(I, L);
      I.alertLoops[r.id] = L;
    }
    return I;
  }

  function emitterFor(I, def, ei) {
    const name = def.emitter;
    if (!name) return null;
    return (ei >= 0 && I.emitters[`${name}${ei + 1}`]) || I.emitters[name] || I.emitters[`${name}1`] || I.emitters.air;
  }

  function addLayer(I, def, ei) {
    const em = emitterFor(I, def, ei);
    const L = { id: def.id + (ei >= 0 ? `#${ei + 1}` : ''), def, ei, em, src: null, f: null, g: gainNode(0), ext: null, int: null, last: {}, norm: 1,
      cat: def.cat || (ENGINE_LAYER.test(def.id) ? 'engine' : 'ambient') };
    if (def.lp) {
      L.f = ctx.createBiquadFilter(); L.f.type = 'lowpass'; L.f.Q.value = def.lpQ ?? 0.6; L.f.frequency.value = 8000;
      L.f.connect(L.g);
    }
    L.input = L.f || L.g;
    L.exits = [];                                      // [node, destination]: the chain's links into the mix (sleep)
    if (def.ext && em) { L.ext = gainNode(0); const to = def.dir === 'rear' ? em.inJet : em.in; L.g.connect(L.ext).connect(to); L.exits.push([L.ext, to]); }
    if (def.int) {
      L.int = gainNode(0);
      const to = def.intPath === 'direct' || !em ? G.intDirect : em.intIn;
      L.g.connect(L.int).connect(to);
      L.exits.push([L.int, to]);
    }
    attachLoop(I, L);
    I.layers.push(L);
  }

  function attachLoop(I, L) {
    // mobile hook (see loadAircraft): shared layers join after 5 s, alert / warning loops after 10 s
    const wait = !isMobile() ? 0 : String(L.id || '').startsWith('alert:') ? 10000 : /^common\//.test(L.def.file || '') ? 5000 : 0;
    if (wait) { setTimeout(() => { if (inst === I && !I.dead) attachLoopNow(I, L); }, wait); return; }
    attachLoopNow(I, L);
  }
  function attachLoopNow(I, L, live = false) {
    // On mobile an early action and the delayed preload can request the same
    // loop. Claim it before awaiting the buffer so only one source can start.
    if (L.requested || I.dead) return;
    L.requested = true;
    getBuffer(L.def.file, { later: !live }).then((buf) => {
      if (inst !== I || I.dead) return;
      if (!buf) {
        const failure = lost.get(L.def.file);
        // After three failed downloads, wait for actual use. Keep the original
        // timer for warning loops, decoder failures and a missing shared manifest.
        if (failure?.wait == null) return;
        if (failure.retryAt != null) L.retryAt = failure.retryAt;
        else setTimeout(() => { L.requested = false; attachLoopNow(I, L); }, failure.wait);
        return;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf; src.loop = true;
      let start = Math.random() * buf.duration * 0.999;
      if (buf.__loop) {            // compressed loop: play the periodic window between the guards
        src.loopStart = buf.__loop.start; src.loopEnd = buf.__loop.start + buf.__loop.dur;
        start = buf.__loop.start + Math.random() * buf.__loop.dur * 0.999;
      }
      // buffers may arrive seconds after the layer is running (the game no longer waits for audio): the layer gain
      // restarts from 0 and the next update ramps it up with the layer's time constant (a fade-in without an extra node)
      src.connect(L.input);
      const t = ctx.currentTime + 0.02;
      L.g.gain.cancelScheduledValues(ctx.currentTime); L.g.gain.setValueAtTime(0, ctx.currentTime);
      L.last.g = undefined;
      if (L.asleep) wakeLoop(L);
      L.quietSince = -1;
      src.start(t, start);
      L.src = src;
      L.norm = normFor(L.def.file, true);
      L.last.rate = undefined;
    });
  }

  function teardown() {
    const I = inst;
    inst = null;
    pending = null;
    if (!I || !ctx) return;
    I.apron?.reset();
    I.dead = true;
    cancelEffects(I);
    if (I.readImpact) I.flightRef.off?.('touchdown', I.readImpact);
    const t = ctx.currentTime;
    const all = [...I.layers, ...Object.values(I.alertLoops), ...Object.values(I.sysLoops)];
    for (const L of all) {
      try { L.g.gain.setTargetAtTime(0, t, 0.05); } catch { /* */ }
      if (L.src) try { L.src.stop(t + 0.3); } catch { /* */ }
    }
    stopVoice(I);
    stopApDisc(I);
    setTimeout(() => {
      for (const L of all) { try { L.g.disconnect(); L.src && L.src.disconnect(); L.f && L.f.disconnect(); L.ext && L.ext.disconnect(); L.int && L.int.disconnect(); } catch { /* */ } }
      for (const em of Object.values(I.emitters)) { try { em.pan.disconnect(); em.intIn.disconnect(); em.intPan && em.intPan.disconnect(); } catch { /* */ } }
    }, 500);
  }

  // ------------------------------------------------------------------------------------------------ state
  function makeState(profile) {
    const nE = Math.max(1, profile.engines || 1);
    return {
      cockpit: false, view: 'exterior', t: 0, dt: 0,
      eng: Array.from({ length: nE }, (_, i) => ({ i, n1: 0, n1s: 0, pow: 0, ab: 0, rev: 0, on: 0, lit: 1 })),
      n1: 0, n1s: 0, pow: 0, ab: 0, rev: 0, thr: 0, tas: 0, ias: 0, mach: 0, qn: 0, gs: 0, vs: 0, agl: 1e4, g: 1,
      onGround: 0, gear: 1, flaps: 0, slats: 0, flapsIndex: 0, flapsCount: 0, spoilers: 0, speedbrake: 0, brakes: 0, canopy: 0,
      gearMoving: 0, flapMoving: 0, canopyMoving: 0, rotor: 0, collective: 0, torque: 0, stalled: false, dead: false,
      w: { stall: false, overspeed: false, gear: false, bank: false, sinkRate: false, pullUp: false },
      wHas: {},
      fuelFrac: 1, homeNm: 0, flares: null, lockT: -99, rotorLow: false, vrs: false, overtorque: false, pitch: 0, buffet: 0, ptu: 0, refuel: 0, stabMoving: 0,
    };
  }

  function deriveState(I, dt, f, opts, vis) {
    const s = I.s;
    const p = I.profile;
    s.dt = dt; s.t = ctx.currentTime;
    s.view = opts.view === 'cockpit' ? 'cockpit' : 'exterior';
    s.cockpit = s.view === 'cockpit';
    s.dead = !!f.crashed || !!f.crashCause;        // crashCause ('stall' | 'lowspeed' | 'collective') comes with the crash
    s.thr = clamp(num(f.throttle));
    const engs = Array.isArray(f.engines) ? f.engines : null;
    const visE = vis && Array.isArray(vis.engines) ? vis.engines : null;
    if (I.idleN1 == null) I.idleN1 = num(f.spec?.engine?.n1Idle, num(f.spec?.idleN1, p.idleN1 ?? 0.22));
    const k = 1 - Math.exp(-dt / 0.1);
    let n1Sum = 0, n1sSum = 0, powSum = 0, abMax = 0, revMax = 0;
    const revAll = clamp(num(f.reverser));
    for (const e of s.eng) {
      const src = engs ? (engs[e.i] ?? engs[0]) : null;
      let raw = src ? num(src.n1, NaN) : NaN;
      if (!Number.isFinite(raw)) raw = visE ? num((visE[e.i] ?? visE[0])?.n1, NaN) : NaN;
      if (!Number.isFinite(raw)) raw = 0.2 + 0.8 * s.thr;
      if (raw > 1.5) raw /= 100;                                   // percent → fraction
      if (s.dead) raw = 0;
      const prev = e.n1;
      // a shaft cannot stop at once: without fuel (the flight model then reports 0 within a tenth of a second) it runs down
      e.n1 += (raw - e.n1) * (raw < 0.6 * I.idleN1 && raw < e.n1 && !s.dead ? 1 - Math.exp(-dt / 2.5) : k);
      // adapt the idle estimate to whatever the flight model reports at idle throttle
      if (e.i === 0 && p.category !== 'helicopter' && s.thr < 0.02 && raw > 0.08 && Math.abs(e.n1 - prev) < 0.02 * dt && !s.dead) {
        I.idleN1 += (e.n1 - I.idleN1) * Math.min(1, dt / 2);
      }
      const idle = clamp(I.idleN1, 0.05, 0.9);
      const ref0 = p.idleRef ?? 0.25;
      if (e.n1 >= idle) {
        e.pow = Math.min(1.15, (e.n1 - idle) / (1 - idle));
        e.n1s = ref0 + (1 - ref0) * e.pow;
      } else {
        e.pow = 0;
        e.n1s = ref0 * e.n1 / idle;
      }
      e.on = s.dead ? 0 : sstep(0.03, 0.7, e.n1 / idle);
      // burning: the jet and its rumble stop with the flame, the compressor goes on turning. A relight catches half-way up
      const out = !!src && (!!src.out || !!src.failed || src.running === false) || (Number.isFinite(f.fuel) && f.fuel <= 0);
      e.burning = !s.dead && (!out || (!!f.failInfo?.relighting && raw > 0.5 * idle));
      e.lit += ((e.burning ? 1 : 0) - e.lit) * (1 - Math.exp(-dt / (e.burning ? 0.6 : 0.08)));
      let ab = src ? num(src.afterburner, 0) : 0;
      if (!ab && visE) ab = num((visE[e.i] ?? visE[0])?.afterburner, 0);
      e.ab = s.dead ? 0 : clamp(ab);
      let rev = visE ? num((visE[e.i] ?? visE[0])?.reverser, revAll) : revAll;
      e.rev = clamp(Math.max(rev, revAll));
      n1Sum += e.n1; n1sSum += e.n1s; powSum += e.pow; abMax = Math.max(abMax, e.ab); revMax = Math.max(revMax, e.rev);
    }
    const nE = s.eng.length;
    s.n1 = n1Sum / nE; s.n1s = n1sSum / nE; s.pow = powSum / nE; s.ab = abMax; s.rev = revMax;
    s.tas = Math.max(0, num(f.airspeed));
    s.ias = Math.max(0, num(f.ias, s.tas));
    s.mach = Math.max(0, num(f.mach, s.tas / 340));
    s.qn = Math.pow(s.ias / 150, 2);
    const vel = f.velocity;
    if (vel && typeof vel.x === 'number') { s.gs = Math.hypot(vel.x, vel.z); s.vs = num(f.verticalSpeed, vel.y); }
    else { s.gs = s.tas; s.vs = num(f.verticalSpeed); }
    s.agl = num(f.agl, num(f.altitude, 1e4));
    s.g = num(f.gForce, 1);
    s.onGround = f.onGround ? 1 : 0;
    s.gear = clamp(num(f.gear, 1));
    wheelState(s, vis?.gearCompression, f.ditched);
    s.flaps = clamp(num(f.flaps, vis ? num(vis.flaps) : 0));
    s.slats = clamp(num(f.slats, vis ? num(vis.slats) : 0));
    s.flapsIndex = num(f.flapsIndex);
    s.flapsCount = Array.isArray(f.spec?.flapDetents) ? f.spec.flapDetents.length : 0;
    s.spoilers = clamp(num(f.spoilers, vis ? num(vis.spoilers) : 0));
    s.speedbrake = clamp(num(f.speedbrake, vis ? num(vis.speedbrake) : 0));
    // Alert logic needs the lever. Sound follows actual panel deployment.
    s.brakePanel = p.mech?.spoilers && (f.spoilers != null || vis?.spoilers != null) ? s.spoilers : s.speedbrake;
    s.brakes = clamp(num(f.brakes));
    const canopy = clamp(vis ? num(vis.canopy, num(f.canopy)) : num(f.canopy)), slide = p.mech?.doors;
    // (the helicopter's doors are a switch in the flight model; its model slides them at this rate)
    s.canopy = slide && I.P && !I.teleport ? s.canopy + clamp(canopy - s.canopy, -slide * dt, slide * dt) : canopy;
    s.buffet = clamp(num(vis?.buffet));
    if (I.visT !== I.stabT) {          // (the visual state is read some 30 times a second, not with every frame)
      const stab = num(vis?.stabilator), passed = I.visT - I.stabT;
      I.stabRuns = passed < 0.5 && Math.abs(stab - I.stab) > 0.02 * passed ? 1 : 0;      // rad/s: in rough air its schedule trembles, the actuator does not follow that
      I.stab = stab;
      I.stabT = I.visT;
    }
    s.stabMoving += ((I.stabRuns || 0) - s.stabMoving) * (1 - Math.exp(-dt / 0.15));
    s.trim = num(f.trim);
    s.refuel += ((I.fuelFlow ? 1 : 0) - s.refuel) * (1 - Math.exp(-dt / 0.4));
    let rot = f.rotorRPM;
    if (rot == null && vis && vis.rotor) rot = vis.rotor.rpm;
    rot = num(rot, p.category === 'helicopter' ? (s.n1 > 0.15 ? 1 : 0) : 0);
    if (rot > 150) rot /= 258; else if (rot > 2) rot /= 100;
    s.rotor = s.dead ? 0 : clamp(rot, 0, 1.2);
    s.collective = clamp(num(f.collective, p.category === 'helicopter' ? s.thr : 0));
    s.torque = clamp(num(f.torque, s.collective), 0, 1.5);
    s.stalled = !!f.stalled;
    s.apOn = !!(f.autopilot && f.autopilot.on);
    // quantities in the units the real alert logic is written in (ft, kt, fpm) + system inputs
    s.ft = Math.max(0, s.agl * FT);
    s.kt = s.ias / 0.514444;
    s.fpm = s.vs * 196.85;
    s.alt = num(f.altitude, num(f.position?.y));
    s.altFt = s.alt * FT;
    s.roll = num(f.roll);
    s.aoa = num(f.aoa);
    s.gearHandle = typeof f.gearHandleDown === 'boolean' ? f.gearHandleDown : s.gear > 0.5;
    s.landIdx = num(f.spec?.landingFlapIndex, 99);
    s.gpwsLandIdx = p.gpwsLandIdx ?? s.landIdx;
    s.parkBrake = !!f.parkingBrake;
    const ap = f.autopilot || {};
    s.apMode = typeof ap.mode === 'string' ? ap.mode : '';
    s.athr = !!ap.athr;
    s.assistThr = !!f.assist?.at?.on;              // the assisted approach moves the thrust
    s.athrMode = typeof f.athrMode === 'string' ? f.athrMode : '';   // A320: '' | 'A.FLOOR' | 'TOGA LK'
    if (s.apOn) I.fcuValid = true;                 // FCU / MCP altitude = the autopilot target once it was engaged
    s.apAlt = num(ap.altitude, NaN);
    s.fcuValid = I.fcuValid && Number.isFinite(s.apAlt);
    s.fuelKg = num(f.fuel, 0);
    s.vlsKt = num(f.vSpeeds?.vls) / 0.514444;
    s.vmoKt = num(f.spec?.limits?.vmo, 1e4) / 0.514444;
    s.mmo = num(f.spec?.limits?.mmo, 9);
    let n1min = Infinity, n1max = -Infinity;           // (no per-frame arrays)
    for (const e of s.eng) { if (e.n1 < n1min) n1min = e.n1; if (e.n1 > n1max) n1max = e.n1; }
    s.n1min = n1min; s.n1max = n1max;
    computeIls(I, s, f);
    // every boolean flag the flight model publishes in `warnings` is passed through (new flags such as lowEnergy or
    // alphaFloor become s.w.<name> without changes here); s.wHas tells whether the model provides a flag at all
    const w = f.warnings || {};
    for (const key in s.w) s.w[key] = false;
    for (const key in w) if (typeof w[key] === 'boolean') { s.w[key] = w[key] && !s.dead; s.wHas[key] = true; }
    const fuel = num(f.fuel, NaN);
    s.fuelFree = !!f._fuelUnlimited;
    if (runways && f.position && !(s.t - (I.homeT ?? -9) < 5)) { I.homeT = s.t; s.homeNm = homeward(runways, f.position); }
    if (Number.isFinite(fuel)) { I.fuel0 = Math.max(I.fuel0, fuel, num(f.spec?.mass?.fuelTypical)); s.fuelFrac = I.fuel0 > 0 ? fuel / I.fuel0 : 1; } else s.fuelFrac = 1;
    s.rotorLow = p.category === 'helicopter' && !s.dead && (typeof w.lowRotor === 'boolean' ? w.lowRotor
      : !s.onGround && s.rotor > 0.3 && s.rotor < 0.93);
    s.vrs = !!w.vrs && !s.dead;
    s.overtorque = !!w.overtorque && !s.dead;
    s.gearMoving = s.flapMoving = s.canopyMoving = 0;
    return s;
  }

  /** nautical miles to the nearest runway of the map */
  function homeward(R, at) {
    let d = Infinity;
    for (const e of runwayEnds(R)) d = Math.min(d, Math.hypot(e.x - at.x, e.z - at.z));      // (the world map's list grows with the fields it streams)
    return Number.isFinite(d) ? d / 1852 : 0;
  }

  /** Glide-slope / localizer deviation (dots) of the runway end ahead (its own glide path, 3° by default; the autopilot's ILS model). */
  const gTmp = {};
  function computeIls(I, s, f) {
    s.gsDots = null; s.locDots = 99;
    if (!runways || !f.position || s.onGround || s.ft > 2500) { I.ilsRw = null; return; }
    if (!I.ilsRw || s.t - (I.ilsT ?? -9) > 1) {
      I.ilsT = s.t;
      I.ilsRw = keepApproach(I.ilsRw, runways, f.position.x, f.position.z, num(f.heading) * Math.PI / 180, 20000);   // (kept on the short final)
    }
    const rw = I.ilsRw;
    if (!rw) return;
    const g = approachGeometry(rw, f.position.x, f.position.z, gTmp);
    if (g.along < 150 || g.along > 18500) return;
    s.gsDots = glideslopeDots(rw, s.alt - rw.elevation, g.along);    // the end's own GP; 1 dot = 0.35° × gp / 3
    s.locDots = (Math.atan2(g.lateral, g.along + ((rw.length || 3000) - (rw.displaced || 0))) * 57.2958) / 1.25;
  }

  // ------------------------------------------------------------------------------------------------ helpers
  function setP(obj, key, param, v, tau) {
    const last = obj.last[key];
    if (last !== undefined && Math.abs(v - last) <= 1e-4 + Math.abs(last) * (key === 'rate' ? 0.0004 : 0.004)) return;
    obj.last[key] = v;
    param.setTargetAtTime(v, ctx.currentTime, tau);
  }

  // Silent loops sleep: a loop whose gain target has been ~0 (below -80 dB) for LOOP_SLEEP_S has its chain (source,
  // filter, gains) unlinked from the mix, so the audio thread no longer renders any of it; it is linked again the moment
  // its level rises, before the gain ramps up from ~0 (no click; the loop continues from where it stopped, inaudible
  // for these noise / tone loops). In cruise about half of an aircraft's loops (afterburner, gear, brakes, rolling,
  // motors, buffet, every alert loop) are silent.
  const LOOP_SILENT = 1e-4, LOOP_SLEEP_S = 1.5;
  function loopGain(L, v, tau) {
    if (!L.src && v > LOOP_SILENT && (L.def.onDemand || L.id.startsWith('alert:'))) promote(bufCache.get(L.def.file));
    if (v > LOOP_SILENT) { L.quietSince = -1; if (L.asleep) wakeLoop(L); }
    setP(L, 'g', L.g.gain, v, tau);
    if (v <= LOOP_SILENT && L.src && !L.asleep && L.exits) {
      const now = ctx.currentTime;
      if (!(L.quietSince >= 0)) L.quietSince = now;
      // A slow fade (e.g. the airliner APU) still has 37% amplitude after
      // one time constant. Unlink only once the tail is inaudible.
      else if (now - L.quietSince >= Math.max(LOOP_SLEEP_S, 10 * tau)) {
        L.asleep = true;                                 // the chain (source, filter, gains) is no longer pulled
        for (const [n, to] of L.exits) { try { n.disconnect(to); } catch { /* */ } }
      }
    }
  }
  // A bus whose gain has been at 0 for BUS_SLEEP_S is unlinked from the mix (with everything that only feeds it: not
  // rendered at all) and linked again before its gain ramps up.
  const BUS_SLEEP_S = 0.6;
  const busParked = (node) => !!(node.__park && node.__park.asleep);
  function parkBus(node, silent, now) {
    const b = node.__park || (node.__park = { asleep: false, since: -1 });
    if (!silent) { b.since = -1; if (b.asleep) { b.asleep = false; try { node.connect(G.mix); } catch { /* */ } } return; }
    if (b.asleep) return;
    if (b.since < 0) b.since = now;
    else if (now - b.since >= BUS_SLEEP_S) { b.asleep = true; try { node.disconnect(G.mix); } catch { /* */ } }
  }
  function wakeLoop(L) {
    L.asleep = false;
    for (const [n, to] of L.exits) { try { n.connect(to); } catch { /* */ } }
    L.last.rate = undefined; L.last.lp = undefined; L.last.ext = undefined; L.last.int = undefined;   // re-sent next update
  }

  const REAR_PTS = [[0, 0.5], [60, 0.58], [90, 0.7], [120, 0.88], [145, 1], [165, 0.95], [180, 0.85]];
  function directivity(dir, em) {
    if (!dir || dir === 'omni' || !em) return 1;
    const c = em.cos;
    if (dir === 'rear') {
      const deg = Math.acos(clamp(c, -1, 1)) * 57.2958;
      for (let i = 1; i < REAR_PTS.length; i++) {
        const [a1, g1] = REAR_PTS[i];
        if (deg <= a1) { const [a0, g0] = REAR_PTS[i - 1]; return g0 + (g1 - g0) * (deg - a0) / (a1 - a0); }
      }
      return 0.85;
    }
    const d = dir === 'front' ? FRONT : dir;
    return c >= 0 ? d.side + (d.front - d.side) * c : d.side + (d.rear - d.side) * -c;
  }
  const FRONT = { front: 1, side: 0.55, rear: 0.3 };

  const val = (x, s, e) => (typeof x === 'function' ? x(s, e) : x);

  // history of the aircraft position for retarded-time (emission position) lookups
  function histPush(I, t, p) {
    const h = I.hist;
    const j = I.histHead * 4;
    h[j] = t; h[j + 1] = p.x; h[j + 2] = p.y; h[j + 3] = p.z;
    I.histHead = (I.histHead + 1) % HIST;
    I.histN = Math.min(HIST, I.histN + 1);
  }
  function histAt(I, t, out) {
    const h = I.hist, n = I.histN;
    if (!n) return out;
    const newest = (I.histHead - 1 + HIST) % HIST;
    if (t >= h[newest * 4]) return out.set(h[newest * 4 + 1], h[newest * 4 + 2], h[newest * 4 + 3]);
    let lo = 0, hi = n - 1;                  // index 0 = oldest
    const idx = (i) => ((I.histHead - n + i + HIST) % HIST) * 4;
    if (t <= h[idx(0)]) { const j = idx(0); return out.set(h[j + 1], h[j + 2], h[j + 3]); }
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (h[idx(m)] <= t) lo = m; else hi = m; }
    const a = idx(lo), b = idx(hi);
    const u = (t - h[a]) / Math.max(1e-6, h[b] - h[a]);
    return out.set(h[a + 1] + (h[b + 1] - h[a + 1]) * u, h[a + 2] + (h[b + 2] - h[a + 2]) * u, h[a + 3] + (h[b + 3] - h[a + 3]) * u);
  }

  // f(tau) = |P(now - tau) + offset - L| - c·tau ; the first root is the emission currently being heard
  const vT = new THREE.Vector3();
  function retardF(I, now, tau, off) { histAt(I, now - tau, vT); vT.add(off).sub(vCam); return vT.length() - C_SOUND * tau; }
  function solveTau(I, prev, now, off, mach) {
    const lim = MAX_DELAY - 0.5;
    if (mach < 0.85) {                                   // subsonic: fixed-point iteration converges (|slope| = M < 1)
      let tau = Math.min(prev, lim);
      for (let it = 0; it < 4; it++) tau = Math.min(lim, (retardF(I, now, tau, off) + C_SOUND * tau) / C_SOUND);
      return tau;
    }
    // transonic/supersonic: scan for the first sign change, then bisect
    let a = 0, b = 0.04;
    while (b < lim && retardF(I, now, b, off) > 0) { a = b; b += 0.04; }
    if (b >= lim) return lim;
    for (let k = 0; k < 14; k++) { const m = (a + b) / 2; if (retardF(I, now, m, off) > 0) a = m; else b = m; }
    return b;
  }

  function resolveEmitterNodes(I, obj) {
    for (const em of I.emList) {
      if (em.resolvedFor === obj) continue;
      em.resolvedFor = obj;
      em.offset.fromArray(em.def.offset || [0, 0, 0]);
      for (const n of em.def.nodes || []) {
        const node = obj.getObjectByName(n);
        if (node) {
          obj.updateWorldMatrix(true, true);
          node.getWorldPosition(vA);
          obj.worldToLocal(vA);
          if (vA.lengthSq() < 4e4) { em.offset.copy(vA); break; }
        }
      }
    }
  }

  // ------------------------------------------------------------------------------------------------ one-shots
  function cancelEffect(I, key) {
    const cue = I.shots.get(key);
    if (!cue) return;
    I.shots.delete(key);     // also invalidates a fetch or decode that is still pending
    if (!cue.src) return;
    const now = ctx.currentTime;
    try {
      cue.gain.setTargetAtTime(0, now, .005);
      cue.src.stop(document.hidden ? now : now + .03);
    } catch { /* already ended */ }
  }
  function cancelEffects(I, keepCrash = false) {
    I.effectSeq++; // retire pending sounds without a mechanism key too (e.g. a sonic boom)
    for (const key of I.shots.keys()) if (!keepCrash || key !== 'crash') cancelEffect(I, key);
  }
  function holdEffects(I) {
    I?.apron?.silence();
    if (!I || I.held) return;
    I.held = true;
    I.histN = 0;
    I.visT = undefined;
    cancelEffects(I);
    clearMechanics(I);
    for (const L of I.layers) if (L.def.onDemand) loopGain(L, 0, .02);
  }
  function requestShot(I, rel, play, { effect, tone, maxLate = .5 } = {}) {
    const seq = tone ? I.alertSeq : I.effectSeq;
    const cue = effect ? {} : null;
    if (cue) {
      cancelEffect(I, effect);
      I.shots.set(effect, cue);
    }
    const asked = ctx.currentTime, wall = performance.now();
    getBuffer(rel).then((buf) => {
      if (cue && I.shots.get(effect) !== cue) return;
      if (tone && (I.alertSeq !== seq || alertsHeld())) return;
      if (!tone && !cue && I.effectSeq !== seq) return;
      // The audio clock can stand still while the transport is backing off.
      if (!buf || inst !== I || ctx.currentTime - asked > maxLate || (!tone && performance.now() - wall > 1000 * maxLate)) {
        if (cue) I.shots.delete(effect);
        return;
      }
      play(buf, cue);
    });
  }
  function playFile(I, rel, { em = null, ext = 1, int = 1, gain = 1, rate = 1, bus = null, delay = 0, maxLate, effect = null } = {}) {
    if (!ctx || !rel || idleSuspended) return;         // (inaudible now: paused / muted; it must not sound late)
    if (effect && (!gain || wantIdle() || document.hidden || I.held)) return;
    const tone = bus === G.alert;
    if (tone && alertsHeld()) return;
    requestShot(I, rel, (buf, cue) => {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = rate;
      const gn = gainNode(gain);
      src.connect(gn);
      if (bus) gn.connect(bus);
      else {
        if (em && ext > 0) { const e = gainNode(ext); gn.connect(e).connect(em.in); }
        if (int > 0) { const i2 = gainNode(int); gn.connect(i2).connect(G.intDirect); }
      }
      if (cue) { cue.src = src; cue.gain = gn.gain; }
      src.onended = () => {
        if (cue && I.shots.get(effect) === cue) I.shots.delete(effect);
        try { gn.disconnect(); src.disconnect(); } catch { /* */ }
      };
      src.start(ctx.currentTime + delay);
    }, { effect, tone, maxLate });
  }

  function shot(I, key, opts = {}) {
    if (key === 'canopyUnlock') cancelEffect(I, 'seal');
    const rel = I.profile.shots?.[key] || key;
    const v = opts.bus ? 1 : ENGINE_SHOT.test(key) ? vol.engine * vol.engine : vol.ambient * vol.ambient;
    if (opts.ext === 0 && !opts.bus && !I.s.cockpit) return;
    playFile(I, rel, { em: opts.em || I.emitters.air, ...opts, gain: (opts.gain ?? 1) * v * (key === 'click' ? hush.clicks : 1), effect: opts.engine ? EFFECT[key] + opts.engine : EFFECT[key] });
  }

  // ------------------------------------------------------------------------------------------------ voices
  function stopVoice(I = inst) {
    if (!I) return;
    if (I.voice) { try { I.voice.src?.stop(); } catch { /* */ } traceAdd('voice-', I.voice.tag, { cut: true }); }
    I.voice = null;
    I.queue.length = 0;
    I.alertSeq++; // pending tones also belong to the flight that requested them
  }

  // tags 'group#key' (e.g. 'fwc:co#50'): a newer item of the same group replaces older queued ones (callouts)
  const groupOf = (tag) => { const i = tag.indexOf('#'); return i < 0 ? null : tag.slice(0, i); };
  /**
   * Asks for a voice. Every message waits in the queue and startNext() decides who speaks, so a file that is still being decoded holds
   * nobody up. Asking again for one that waits keeps it young: once()/repeater() in alertlogic.js ask for as long as the cause lasts.
   *   wait  never cuts another message short (advisories: BINGO, CAUTION, LOW …)
   *   hold  s: a repeated warning keeps the channel through the short pause before it is said again
   */
  function enqueueVoice(I, rel, prio, tag, maxAge = 3, gainDb = 0, system = '', { wait = false, hold = 0 } = {}) {
    if (!rel || alertsHeld() || unavailable(rel)) return;
    if (!voiceAllowed(tag, alertPrefs.voice) || (!hush.info && voiceClass(tag) === 'info')) return;
    const now = ctx.currentTime;
    if (tag !== 'co') {
      if (I.voice && I.voice.tag === tag) return;
      const q = I.queue.find((x) => x.tag === tag);
      if (q) { if (q.rel === rel) { q.t = now; q.maxAge = maxAge; } return; }
    } else I.queue = I.queue.filter((q) => q.tag !== 'co');   // only the latest callout matters
    const grp = groupOf(tag);
    if (grp) I.queue = I.queue.filter((q) => groupOf(q.tag) !== grp);
    I.queue.push({ rel, prio, tag, t: now, maxAge, gainDb, system, wait, hold });
    if (!ready(rel)) getBuffer(rel).then((buf) => { if (buf && inst === I) startNext(I); });
    startNext(I);
  }
  const ready = (rel) => !!bufCache.get(rel)?.ready;
  /** Said to the end, or so nearly that the pilot has the word. */
  const ENOUGH = 0.6;
  function heard(I, v, now) {
    if (v.src && now >= v.from + ENOUGH * (v.end - v.from) - 1e-3) { I.heard[v.tag] = now; }
  }
  function cutVoice(I, now = ctx.currentTime) {
    const v = I.voice;
    if (!v) return;
    try { if (v.src) { v.gain.setTargetAtTime(0, now, 0.004); v.src.stop(now + 0.03); } } catch { /* */ }      // (not in the middle of a wave: a click)
    I.voice = null;
    I.ended[v.tag] = now; heard(I, v, now);
    traceAdd('voice-', v.tag, { cut: true });
  }

  function startNext(I) {
    const now = ctx.currentTime;
    if (I.queue.length > 1) I.queue.sort((a, b) => b.prio - a.prio || a.t - b.t);
    for (let i = 0; i < I.queue.length; i++) {
      const it = I.queue[i];
      if (now - it.t > it.maxAge) { I.queue.splice(i--, 1); continue; }
      if (!ready(it.rel)) continue;                                     // (its file is on the way: the next one may speak)
      if (I.voice ? it.wait || it.prio <= I.voice.prio : now < I.holdUntil && it.prio < I.holdPrio) return;
      I.queue.splice(i, 1);
      if (I.voice) cutVoice(I, now);
      startVoice(I, it);
      return;
    }
  }

  function startVoice(I, item) {
    I.voice = { ...item, src: null, from: 0, end: ctx.currentTime + 2 };
    const v = I.voice;
    traceAdd('voice', item.tag, { rel: item.rel });
    getBuffer(item.rel).then((buf) => {
      if (I.voice !== v) return;
      if (!buf || alertsHeld()) { I.voice = null; return; }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const gn = gainNode(db(item.gainDb || 0));
      src.connect(gn).connect(G.alert);
      src.start();
      src.onended = () => { try { gn.disconnect(); } catch { /* */ } };
      v.src = src; v.gain = gn.gain;
      v.from = ctx.currentTime;
      v.end = v.from + buf.duration;
    });
  }

  function serviceVoices(I) {
    const now = ctx.currentTime, v = I.voice;
    if (v && now >= v.end) {
      const st = I.ruleState[v.tag];
      if (st) st.next = now + (st.repeat ?? 1);
      I.ended[v.tag] = now;
      heard(I, v, now);
      if (v.hold) { I.holdUntil = now + v.hold; I.holdPrio = v.prio; }
      I.voice = null;
    }
    if (I.queue.length) startNext(I);
  }

  function dequeueTag(I, tag) {
    I.queue = I.queue.filter((q) => q.tag !== tag);
  }

  function runAlerts(I, s) {
    const A = I.profile.alerts;
    if (!A) return;
    const now = s.t;
    const active = !userPaused && !s.dead;
    for (const r of A.rules || []) {
      const st = I.ruleState[r.id] || (I.ruleState[r.id] = { on: false, next: 0, fired: false, repeat: r.repeat });
      let on = false;
      if (active) { try { on = !!r.when(s); } catch { on = false; } }
      if (r.loop) {
        const L = I.alertLoops[r.id];
        if (L) loopGain(L, on && alertPrefs.chimes ? db(r.loopDb ?? 0) * L.norm : 0, on ? 0.02 : 0.08);
      }
      if (r.voice) {
        const busy = (I.voice && I.voice.tag === r.id) || I.queue.some((q) => q.tag === r.id);
        if (on && !busy && st.next === Infinity) st.next = now + (r.repeat ?? 1);
        if (on) {
          if (!st.on) {
            if (!(r.once && st.fired)) { enqueueVoice(I, r.voice, r.prio ?? 5, r.id, 1.5); st.fired = true; st.next = Infinity; }
          } else if (r.repeat != null && !r.once && now >= st.next && !(I.voice && I.voice.tag === r.id)) {
            enqueueVoice(I, r.voice, r.prio ?? 5, r.id, 1.5); st.next = Infinity;
          }
        } else if (st.on) dequeueTag(I, r.id);
      }
      st.on = on;
    }
    // radio-altimeter callouts (descending, airborne)
    if (A.callouts && active) {
      const ft = s.agl * FT;
      let hit = null;
      for (const c of A.callouts) {
        const st = I.co[c.ft] || (I.co[c.ft] = { armed: false });
        if (s.onGround) { st.armed = false; continue; }
        if (ft > c.ft + Math.max(12, c.ft * 0.08)) st.armed = true;
        else if (st.armed && ft <= c.ft && s.vs < -0.3) { st.armed = false; if (!hit || c.ft < hit.ft) hit = c; }
      }
      if (hit) {
        // Airbus: 'RETARD' replaces the 20 ft callout (10 ft in autoland) and repeats while the levers are above idle
        const retardFt = s.apOn ? 10 : 20;
        if (A.retard && hit.ft === retardFt) { enqueueVoice(I, A.retard, 4, 'retard', 1.2); I.retardNext = now + 2.2; }
        else enqueueVoice(I, hit.voice, 3, 'co', 0.8);
      }
    }
    if (A.retard && active && I.retardNext && now >= I.retardNext) {
      const low = s.agl * FT < 25 || (s.onGround && now - I.touchT < 6);
      if (low && s.thr > 0.08 && s.rev < 0.1) { enqueueVoice(I, A.retard, 4, 'retard', 1.5); I.retardNext = now + 2.2; }
      else I.retardNext = 0;
    }
    // real-system alert logic (src/audio/alertlogic.js)
    if (I.systems.length) {
      const io = I.io || (I.io = makeIo(I));
      io.now = now;
      const run = active && now >= I.graceUntil;
      I.loopReq = I.loopReq || {};
      I.loopWhy = I.loopWhy || {};
      for (const k in I.loopReq) { I.loopReq[k] = false; I.loopWhy[k] = ''; }
      if (run) {
        for (const sys of I.systems) {
          io.sys = sys.name;
          try { sys.update(s, io, I.flightRef); } catch (e) { warnOnce('sys:' + sys.name, `alert system ${sys.name}`, e); }
        }
      }
      for (const id in I.sysLoops) {
        const L = I.sysLoops[id];
        const on = run && !!I.loopReq[id] && alertPrefs.chimes;      // (alert tones off: the loop stays silent)
        if (on !== L.on) { L.on = on; traceAdd(on ? 'loop+' : 'loop-', id, on && I.loopWhy[id] ? { why: I.loopWhy[id] } : undefined); }
        loopGain(L, on ? db(L.db) * L.norm : 0, on ? 0.015 : 0.06);
      }
    }
  }

  function makeIo(I) {
    const io = {
      now: 0, sys: '',
      say(tag, rel, prio, o = {}) { enqueueVoice(I, rel, prio, tag, o.maxAge ?? 1.5, o.gainDb ?? 0, o.system ?? io.sys, o); },
      speaking(tag) {
        if (tag == null) return !!I.voice;
        return !!(I.voice && I.voice.tag === tag) || I.queue.some((q) => q.tag === tag && ready(q.rel));
      },
      speakingSystem(name) { return !!(I.voice && I.voice.system === name) || I.queue.some((q) => q.system === name && ready(q.rel)); },
      endedAt(tag) { return I.ended[tag] ?? -99; },
      /** when a message of this tag was last heard (nearly) to its end: a dropped or cut one was not */
      heardAt(tag) { return I.heard[tag] ?? -99; },
      // why: short cause label recorded in the trace (e.g. CRC 'overspeed' vs 'gearNotDown')
      loop(id, on, why) { if (on) { const k = `${io.sys}:${id}`; I.loopReq[k] = true; if (why && !I.loopWhy[k]) I.loopWhy[k] = why; } },
      /** cut a playing / queued voice of this tag at once (its condition cleared) */
      stop(tag) {
        I.queue = I.queue.filter((q) => q.tag !== tag);
        if (I.voice && I.voice.tag === tag) cutVoice(I);
      },
      // word: the spoken alert this tone stands in for (F-35): with the alert tones off it follows the setting of the voices
      tone(rel, o = {}) {
        if (!(alertPrefs.chimes || (o.word && voiceAllowed(o.word, alertPrefs.voice))) || !hush.info || alertsHeld() || unavailable(rel)) return false;
        if (o.again && (!ready(rel) || ctx.currentTime < (I.toneUntil || 0))) { getBuffer(rel); return false; }      // (one after the other)
        playFile(I, rel, { bus: G.alert, gain: db(o.gainDb ?? 0), maxLate: 3 }); traceAdd('tone', o.tag || rel, { rel });
        I.toneUntil = Math.max(I.toneUntil || 0, ctx.currentTime + (VOICES[rel]?.dur ?? manifest?.[rel]?.dur ?? 1.5));
        return true;
      },
    };
    return io;
  }

  function looping(I) {
    for (const id in I.sysLoops) if (I.sysLoops[id].on) return true;
    return false;
  }

  function resetSystems(I, now) {
    for (const sys of I.systems) { try { sys.reset(); } catch { /* */ } }
    I.graceUntil = now + 1.5;                      // smoothed readouts settle after a (re)spawn
    I.fcuValid = false;
    I.ended = {}; I.heard = {}; I.holdUntil = 0;
    I.s.flares = null; I.s.lockT = -99; I.homeT = -9;
  }

  // ------------------------------------------------------------------------------------------------ events
  function runEvents(I, s, f) {
    const P = I.P;
    const mech = I.profile.mech || {};
    const air = I.emitters.air;
    const now = s.t;
    if (!P || I.teleport || I.held) {
      I.teleport = I.held = I.resumed = false;
      I.apOn = s.apOn;
      return;
    }
    // crash
    if (s.dead && !P.dead && now - I.crashT > 1) { I.crashT = now; if (hush.crash) shot(I, 'crash', { ext: 1.4, int: 1.2 }); }
    if (s.dead && !P.dead) { stopApDisc(I); stopVoice(I); }               // a crash silences every alert
    if (s.dead) return;
    // reverser
    if (mech.reverser && s.rev > 0.1 && P.rev <= 0.1) {
      // The shared unlock sample feeds the cabin once. Reverse thrust itself
      // remains spatialised per engine in the loops.
      shot(I, 'reverser', { em: air, ext: .9, int: .7 });
    } else if (mech.reverser && s.rev <= 0.05 && P.rev > 0.05) shot(I, 'reverser', { em: air, ext: .5, int: .45, rate: .9 });   // stowed and locked
    // afterburner light-off / blow-out
    for (const e of s.eng) {
      const pe = P.eng[e.i];
      const em = I.emitters[`eng${e.i + 1}`] || air;
      // (two engines never catch in the same instant)
      if (e.ab > 0.04 && pe.ab <= 0.04) shot(I, 'abLightoff', { em, ext: 1.3, int: 0.9, rate: 0.96 + Math.random() * 0.08, delay: 0.11 * e.i });
      else if (e.ab <= 0.02 && pe.ab > 0.02) shot(I, 'abOut', { em, ext: 0.8, int: 0.5 });
      if (e.burning !== pe.burning && pe.burning !== undefined && e.n1 > 0.2 * I.idleN1) {
        // as loud as the flame that goes out; an airliner's engines are far from its cockpit
        const near = I.profile.category === 'airliner' ? 0.35 : 1, k = 0.12 + 0.88 * clamp(pe.pow || 0);
        if (e.burning) shot(I, 'engineLight', { em, ext: 0.5, int: 0.35 * near, engine: e.i + 1, delay: 0.11 * e.i });
        else shot(I, 'engineOut', { em, ext: 0.8 * k, int: 0.6 * k * near, engine: e.i + 1, delay: 0.11 * e.i });
      }
    }
    updateContact(I, s, P, shot);
    // light switches (cockpit clicks)
    const lt = I.vis && I.vis.lights;
    if (lt) {
      // Fixed-wing taxi, landing and strobe lamps also change automatically
      // with speed and gear. Only the player's switch has a cockpit click.
      const key = mech.helicopter ? !!lt.landing : !!lt.nav;
      if (I.lightsKey != null && key !== I.lightsKey && s.cockpit) shot(I, 'click', { ext: 0, int: 0.5 });
      I.lightsKey = key;
    }
    // autopilot engage / disconnect
    const ap = !!(f.autopilot && f.autopilot.on);
    if (I.apOn !== null && ap !== I.apOn) {
      if (ap) { shot(I, 'clickSoft', { bus: G.ui, gain: 0.7 }); stopApDisc(I); }
      else if (!I.apEvents) apDisconnect(I, false);          // flight model without events: treat as intentional
    }
    I.apOn = ap;
    // a boom when the aircraft passes Mach 1, for a camera that rides along (nobody would hear it there; a camera that stands hears the cone
    // pass, below). Once: again only after it was slower than Mach 0.95, not with every gust at Mach 1
    if (s.mach < 0.95) I.slow = true;
    if (s.mach >= 1) {
      if (I.slow && !s.cockpit && !I.stands && air.d < 3000) { I.boomT = now; playBoom(I, air); }
      I.slow = false;
    }
  }

  // ---- autopilot disconnect aural alert -------------------------------------------------------------------
  // A320 'cavalry charge': once on an intentional disconnect, repeating until acknowledged when involuntary.
  // 737 'wailer': sounds ~3 s (intentional) or until acknowledged (involuntary, max 8 s).
  // Acknowledge = a second autopilot-disconnect press (KeyO / api.acknowledge()) or the autopilot re-engaging.
  function apDisconnect(I, involuntary) {
    const A = I.profile.alerts || {};
    if (!A.apDisconnect || !ctx || alertsHeld()) return;
    if (I.flightRef?.crashed || I.s?.dead) { stopApDisc(I); return; }   // a crash disengages the A/P silently
    stopApDisc(I);
    const boeing = A.style === 'boeing';
    const now = ctx.currentTime;
    if (!involuntary && A.apButton) shot(I, A.apButton, { ext: 0, int: 0.8 });     // the disconnect pushbutton
    if (!alertPrefs.chimes) return;                                 // alert tones off (settings.alerts.chimes): the click only
    const loop = boeing || involuntary;
    const file = loop ? (A.apDisconnectLoop || A.apDisconnect) : A.apDisconnect;
    if (unavailable(file)) return;
    // 737: >= 2 s after a disconnect-switch press, until reset after an automatic disengage (safety cap 30 s);
    // A320: 1.5 s (take-over pb), permanent after an automatic disconnect until MASTER WARN / pb (cap 30 s)
    I.apd = { t0: now, until: now + (boeing ? (involuntary ? 30 : 2.2) : 30), srcs: [], loop, file };
    traceAdd('apd', involuntary ? 'apDisconnect:involuntary' : 'apDisconnect', { rel: I.apd.file });
    playApd(I);
  }
  function playApd(I) {
    const apd = I.apd;
    getBuffer(apd.file).then((buf) => {
      if (I.apd !== apd || inst !== I) return;
      if (!buf || alertsHeld() || ctx.currentTime >= apd.until) { stopApDisc(I); return; }
      const src = ctx.createBufferSource(); src.buffer = buf;
      if (apd.loop) {
        src.loop = true;
        if (buf.__loop) { src.loopStart = buf.__loop.start; src.loopEnd = buf.__loop.start + buf.__loop.dur; }
      }
      const gn = gainNode(1);
      src.connect(gn).connect(G.alert);
      src.start(ctx.currentTime, apd.loop && buf.__loop ? buf.__loop.start : 0);
      apd.srcs.push({ src, gn });
      src.onended = () => { try { gn.disconnect(); } catch { /* */ } if (I.apd === apd && !apd.loop) I.apd = null; };
    });
  }
  function stopApDisc(I) {
    if (!I || !I.apd) return;
    const now = ctx.currentTime;
    traceAdd('apd-', 'apDisconnect');
    for (const { src, gn } of I.apd.srcs) {
      try { gn.gain.cancelScheduledValues(now); gn.gain.setTargetAtTime(0, now, 0.03); src.stop(now + 0.25); } catch { /* */ }
    }
    I.apd = null;
  }
  function serviceApDisc(I, now) {
    if (I.apd && now >= I.apd.until) stopApDisc(I);         // 737: ~3 s (intentional) / safety limits
  }
  function acknowledge() {
    if (inst && inst.apd && ctx && ctx.currentTime > inst.apd.t0 + 0.15) stopApDisc(inst);
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', (e) => { if (e.code === 'KeyO' && !e.repeat) acknowledge(); }, { capture: true });
  }

  function playBoom(I, em) {
    const v = vol.ambient * vol.ambient;      // (not through a layer: the group's volume by hand)
    if (!v) return;
    const d = Math.max(30, em.d);
    const g = clamp(Math.pow(300 / d, 0.75), 0.15, 1.6);
    // the boom arrives with the shock: inject after the delay line so it is not delayed/dopplered again
    requestShot(I, I.profile.shots?.boom || 'common/sonic_boom', buf => {
      const src = ctx.createBufferSource(); src.buffer = buf;
      const gn = gainNode(g * 1.4 * v);
      src.connect(gn).connect(em.pan);
      src.start();
      src.onended = () => { try { gn.disconnect(); } catch { /* */ } };
    });
  }

  // display flares (src/app/flares.js): a dull cartridge thump and the hiss of the ignition, made here (no file), at
  // the aircraft's emitter like the engines (outside: positioned and dopplered; in the cockpit: the interior bus, muffled)
  let flareNoise = null;
  function playFlare(I) {
    const v = vol.ambient * vol.ambient;      // (not through a layer: the group's volume by hand)
    if (!v) return;
    const em = I.emitters && I.emitters.air;
    if (!flareNoise) {
      const n = Math.round(ctx.sampleRate * 0.6);
      flareNoise = ctx.createBuffer(1, n, ctx.sampleRate);
      const d = flareNoise.getChannelData(0);
      let seed = 12345;
      for (let i = 0; i < n; i++) { seed = (seed * 16807) % 2147483647; d[i] = seed / 1073741823.5 - 1; }
    }
    const t = ctx.currentTime;
    const out = gainNode(v);
    out.connect(em ? em.in : G.int);
    if (em && G.intDirect) { const gi = gainNode(0.5); out.connect(gi).connect(G.intDirect); }
    // thump: a falling sine
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    const og = gainNode(0); og.gain.setValueAtTime(0, t); og.gain.linearRampToValueAtTime(0.9, t + 0.004); og.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    o.connect(og).connect(out); o.start(t); o.stop(t + 0.18);
    // hiss: band-passed noise, a fast attack, half a second of burn fading
    const src = ctx.createBufferSource(); src.buffer = flareNoise;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 0.7;
    const ng = gainNode(0); ng.gain.setValueAtTime(0, t); ng.gain.linearRampToValueAtTime(0.35, t + 0.01); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
    src.connect(bp).connect(ng).connect(out); src.start(t); src.stop(t + 0.6);
    src.onended = () => { try { out.disconnect(); } catch { /* */ } };
  }

  // What the dispenser tells the voice message system (f16Vms): src/app/main.js reports every salvo and every press with nothing left.
  // LOW comes at `bingo` left, as set in the real one.
  function flares({ left = 0, limited = false, empty = false } = {}) {
    if (ctx && inst && !idleSuspended) inst.s.flares = { left, limited, empty, bingo: 2 };
  }
  /** The radar has locked on by itself in a dogfight mode: "LOCK" in the F-16 → true; false: this aircraft has no word for it. */
  function radarLock() {
    const file = inst?.profile.alerts?.lock;
    if (!ctx || !file || idleSuspended || alertPrefs.voice !== 'all' || !ready(file)) return false;
    inst.s.lockT = ctx.currentTime;
    return true;
  }

  /** Air refuelling (src/refuel/runtime.js, every step): boom in the receptacle, and whether fuel flows through it. */
  function refuel(contact, flow = contact) {
    const I = inst;
    if (!I || !I.profile.shots?.refuelLatch) return;
    if (ctx && !!contact !== !!I.boomIn) shot(I, contact ? 'refuelLatch' : 'refuelRelease', { ext: contact ? .5 : .4, int: contact ? .9 : .7 });
    I.boomIn = !!contact; I.fuelFlow = !!(contact && flow);
  }

  // ------------------------------------------------------------------------------------------------ update
  function update(dt, flight, opts = {}) {
    const I = inst;
    if (!ctx || !I || !flight) return;
    if (ctx.state !== 'running' || wantIdle() || document.hidden) {
      // (muted: the flight goes on unheard. A pause holds it, and so do the first frames after one, until the sound card runs again: 3 s at most)
      if (!userPaused && (wantIdle() || document.hidden || !I.resumed || (I.late = (I.late || 0) + num(dt, 0)) > 3)) I.missed = true;
      return;
    }
    // A worker reset increments the counter before its new snapshot arrives.
    // Never compare the previous flight's last frame with the new first one.
    if (opts.resetting) { I.apron?.reset(); holdEffects(I); stopVoice(I); stopApDisc(I); return; }
    if (I.flightRef !== flight || I.resetCount !== flight.resets) {
      I.apron?.reset();
      I.resetCount = flight.resets;
      I.teleport = !!I.P;
      I.resumed = false;
      I.histN = 0;
      I.visT = undefined;
      I.vis = null;
    }
    dt = clamp(num(dt, 0.016), 0.001, 0.1);
    const now = ctx.currentTime;
    const cam = opts.camera || defaultCamera;
    const obj = opts.aircraftObject || null;
    let vis = null;
    if (typeof flight.getVisualState === 'function' && (I.visT === undefined || now - I.visT > 0.03)) {
      try { vis = flight.getVisualState(); I.vis = vis; I.visT = now; } catch { vis = null; }
    } else vis = I.vis || null;
    const s = deriveState(I, dt, flight, opts, vis);
    if (I.flightRef !== flight) {
      if (I.readImpact) I.flightRef.off?.('touchdown', I.readImpact);
      I.readImpact = null;
      I.flightRef = flight;
      I.apEvents = false;
      if (typeof flight.on === 'function') {
        try {
          flight.on('autopilot', (e) => {
            if (inst !== I || I.flightRef !== flight || !e || e.refused) return;
            if (e.on) stopApDisc(I);
            // pilot push / autoland rollout hand-over (the crew presses the take-over pb) = intentional
            else apDisconnect(I, !(e.reason === 'pilot' || e.reason === 'rollout'));
          });
          I.apEvents = true;
        } catch { I.apEvents = false; }
        // A render frame can sample the aircraft after the suspension has
        // already softened the descent. Keep the speed reported on contact.
        I.readImpact = (e) => {
          if (inst !== I || I.flightRef !== flight || I.held || !Number.isFinite(e?.verticalSpeed)) return;
          if (e.belly || e.water || e.ditched) return;
          I.impactSpeed = e.verticalSpeed;
          I.impactAt = ctx.currentTime;
        };
        try { flight.on('touchdown', I.readImpact); } catch { I.readImpact = null; }
      }
    }

    // --- geometry
    if (obj) { obj.updateWorldMatrix(true, false); obj.getWorldPosition(vB); obj.getWorldQuaternion(qA); resolveEmitterNodes(I, obj); }
    else {
      const p = flight.position; const q = flight.quaternion;
      vB.set(num(p?.x), num(p?.y), num(p?.z));
      if (q && typeof q.w === 'number') qA.set(q.x, q.y, q.z, q.w); else qA.identity();
    }
    vFwd.set(0, 0, -1).applyQuaternion(qA);
    s.pitch = Math.asin(clamp(vFwd.y, -1, 1)) * 57.2958;
    if (cam) { cam.updateWorldMatrix(true, false); cam.getWorldPosition(vCam); mCamInv.copy(cam.matrixWorld).invert(); }
    else { vCam.copy(vB); mCamInv.identity(); }
    // aircraft teleport (reset) → forget the history
    if (I.histN) {
      const j = ((I.histHead - 1 + HIST) % HIST) * 4;
      const dx = vB.x - I.hist[j + 1], dy = vB.y - I.hist[j + 2], dz = vB.z - I.hist[j + 3];
      if (dx * dx + dy * dy + dz * dz > (1500 * clamp(now - I.hist[j], dt, 3) + 50) ** 2)      // (a long frame is no teleport)
        { I.histN = 0; I.teleport = true; }
    }
    histPush(I, now, vB);
    // camera velocity (for the Mach cone test and teleport detection)
    if (prevCamValid) vCamVel.copy(vCam).sub(prevCam).divideScalar(dt); else vCamVel.set(0, 0, 0);
    prevCam.copy(vCam); prevCamValid = true;
    const v = flight.velocity;
    if (v && typeof v.x === 'number') vVel.set(v.x, v.y, v.z); else vVel.copy(vFwd).multiplyScalar(s.tas);

    // --- buses
    const cockpit = s.cockpit;
    if (opts.ground && !I.apron) I.apron = createApronMix(ctx, G.mix, traceAdd);
    I.apron?.update(opts.ground || null, cockpit, opts.watchingService, vol,
      alertPrefs.voice === 'all', api.alertActive, flight);
    const ip = I.profile.interior || {};
    const tauView = 0.06;
    if (cockpit !== I.wasIn) { I.wasIn = cockpit; I.viewAt = now; for (const em of I.emList) em.ahead = false; }
    I.stands = !cockpit && !I.teleport && vCamVel.lengthSq() < STANDS * STANDS;
    setP(I, 'ext', G.ext.gain, cockpit ? 0 : 1, tauView);
    setP(I, 'int', G.int.gain, cockpit ? 1 : 0, tauView);
    parkBus(G.int, !cockpit, now);                   // the whole interior path sleeps in the exterior views
    // and the exterior path (emitters: delay lines, filters, panners) in the cockpit; after it wakes, every emitter
    // re-sends its parameters and re-seats its delay line like after a camera cut (dip + jump, no pitch sweep)
    const extWas = busParked(G.ext);
    parkBus(G.ext, cockpit, now);
    const extParked = busParked(G.ext);
    if (extWas && !extParked) {
      for (const em of I.emList) { em.last = {}; em.rejump = true; }
      for (const L of I.layers) L.last.ext = undefined;
    }
    setP(I, 'alert', G.alert.gain, (cockpit ? 1.0 : 0.5) * vol.voice * vol.voice * hush.alerts, 0.1);
    const canopy = s.canopy;
    const supersonicQuiet = I.profile.category === 'fighter' ? 1 - 0.55 * sstep(1.0, 1.25, s.mach) : 1;
    setP(I, 'intEng', G.intEng.gain, db((ip.engineDb ?? 0) + (ip.canopyOpenDb ?? 0) * canopy) * supersonicQuiet, 0.1);
    setP(I, 'intLP', G.intLP.frequency, clamp((ip.lp ?? 1200) * (1 + 4 * canopy), 100, 18000), 0.1);
    setP(I, 'intLP2', G.intLP2.frequency, clamp((ip.lp ?? 1200) * 2.2 * (1 + 4 * canopy), 100, 20000), 0.1);

    // --- emitters: directivity angle, distance, air absorption, retarded delay, panning, Mach cone
    const extDb = db(I.profile.exteriorDb ?? 0);
    const mach = s.mach;
    for (const em of I.emList) {
      if (extParked) break;                            // (cockpit: the exterior path is not rendered)
      vA.copy(em.offset).applyQuaternion(qA);           // world offset
      em.world.copy(vA).add(vB);
      vC.copy(vCam).sub(em.world);
      const d = Math.max(0.5, vC.length());
      em.d = d;
      // the angle under which the sound leaves now: the gains that follow it (aft, dir, ahead, abeam) sit before the delay line, which
      // brings them to the listener together with that sound. The retarded angle here would delay them twice
      em.cos = vC.dot(vFwd) / d;
      // atmospheric turbulence: at a distance the high frequencies 'swish' (random scintillation of the absorption);
      // only a little: at eight times this depth every aircraft that flew away went wah-wah
      if (now >= em.turbNext) { em.turbTarget = Math.random() * 2 - 1; em.turbNext = now + 0.15 + Math.random() * 0.45; }
      em.turb += (em.turbTarget - em.turb) * Math.min(1, dt * 4);
      // gusts of the jet (slow ones and quick ones, 0.5-7 Hz), made here because a loop that carries them is recognised when it comes round again
      if (now >= em.gustNext) { em.gustTarget = Math.random() * 2 - 1; em.gustNext = now + 0.12 + Math.random() * 0.4; }
      if (now >= em.puffNext) { em.puffTarget = Math.random() * 2 - 1; em.puffNext = now + 0.05 + Math.random() * 0.15; }
      em.slow += (em.gustTarget - em.slow) * Math.min(1, dt * 9);
      em.puff += (em.puffTarget - em.puff) * Math.min(1, dt * 28);
      em.gust = 0.7 * em.slow + 0.5 * em.puff;
      // retarded time: tau = |P(t - tau) - L(t)| / c on the position history
      const tau = solveTau(I, em.tau, now, vA, mach);
      histAt(I, now - tau, vC);
      em.retarded.copy(vC).add(vA);
      // jet mixing noise is darkest near the jet axis (large-scale structures), brighter to the side/front; the shock fronts
      // of a fighter's full power and burner keep their edge there (crackle)
      if (em.def.aftDb) {
        const aftT = sstep(-0.2, -0.97, em.cos);                  // 0 up to ~100°, 1 at 165°+
        const e = em.ei >= 0 && I.profile.category === 'fighter' ? s.eng[em.ei] : null;
        setP(em, 'aft', em.aft.gain, -em.def.aftDb * aftT * (e ? 1 - Math.max(0.75 * e.ab, 0.4 * sstep(0.7, 1, e.pow)) : 1), 0.08);
      }
      // the path of the sound that arrives now. A little gentler than 1 / r: loudspeakers cannot give the 100 dB between a
      // burner next to the listener and an aircraft on the horizon
      const heard = Math.max(0.5, em.retarded.distanceTo(vCam)), far = sstep(150, 1500, heard);
      const gd = Math.pow(Math.min(1, em.ref / heard), 0.84) * extDb * (1 + 0.05 * sstep(300, 3000, heard) * em.turb);
      setP(em, 'dist', em.dist.gain, heard > 15000 ? 0 : gd, 0.05);
      setP(em, 'lp', em.lp.frequency, clamp(24000 * Math.pow(80 / Math.max(heard, 80), 0.95) * (1 + 0.08 * far * em.turb), 400, 22000), 0.08);
      const jump = em.rejump || Math.abs(tau - em.tau) > Math.max(0.15, 4 * dt);
      em.rejump = false;
      em.tau = tau;
      // Mach cone: outside it (ahead of a supersonic aircraft) nothing has arrived yet
      let inside = true;
      if (mach > 1.0 && vVel.lengthSq() > 1) {
        vC.copy(vCam).sub(em.world);
        const cosBack = -vC.dot(vVel) / (vC.length() * vVel.length() + 1e-9);
        inside = cosBack > Math.cos(Math.asin(1 / mach));
      }
      if (cockpit || !inside || em.inside === false) {
        // cockpit view or ahead of the Mach cone: the chain is muted, park the delay on the target (no doppler sweep);
        // after a switch to the cockpit only once the outside has faded, or the step is heard as a click
        if (!(cockpit && now - I.viewAt < 0.4) && Math.abs(em.delayCur - tau) > 0.02) { em.delayCur = tau; em.delay.delayTime.cancelScheduledValues(now); em.delay.delayTime.setValueAtTime(tau, now); }
      } else if (jump || Math.abs(tau - em.delayCur) > 1.5) {
        // camera cut / aircraft reset: dip, jump the delay, restore (no pitch sweep)
        em.delayCur = tau;
        em.freezeUntil = now + 0.05;
        const pg = em.post.gain;
        pg.cancelScheduledValues(now); pg.setValueAtTime(pg.value, now); pg.linearRampToValueAtTime(0, now + 0.02);
        em.delay.delayTime.cancelScheduledValues(now); em.delay.delayTime.setValueAtTime(tau, now + 0.022);
        pg.setValueAtTime(0, now + 0.025); pg.linearRampToValueAtTime(1, now + 0.09);
      } else if (now >= em.freezeUntil) {
        // pitch ratio = 1 - d(tau)/dt, limited to [0.5, 2]
        em.delayCur += clamp(tau - em.delayCur, -1.0 * dt, 0.5 * dt);
        em.delay.delayTime.setTargetAtTime(em.delayCur, now, 0.03);
      }
      // ground reflection: flat ground at the terrain height under the aircraft (y - agl)
      if (!cockpit && s.agl < 5000) {
        const gy = vB.y - s.agl;
        const hs = Math.max(0.3, em.retarded.y - gy), hl = Math.max(0.3, vCam.y - gy);
        const dx = em.retarded.x - vCam.x, dz = em.retarded.z - vCam.z;
        const R2 = dx * dx + dz * dz;
        const r1 = Math.sqrt(R2 + (hs - hl) * (hs - hl)), r2 = Math.sqrt(R2 + (hs + hl) * (hs + hl));
        const dly = (r2 - r1) / C_SOUND;
        const rg = dly < 0.2 ? 0.2 * (r1 / r2) * (1 - sstep(0.08, 0.2, dly)) : 0;
        const dNow = clamp(dly, 0.00005, 0.2);
        if (em.last.reflD !== undefined && Math.abs(dNow - em.last.reflD) > Math.max(0.004, 0.25 * dt)) {
          // geometry jump (camera cut / reset): hide the delay step instead of sweeping through it
          const rgp = em.reflG.gain;
          rgp.cancelScheduledValues(now); rgp.setValueAtTime(rgp.value, now); rgp.linearRampToValueAtTime(0, now + 0.02);
          em.refl.delayTime.cancelScheduledValues(now); em.refl.delayTime.setValueAtTime(dNow, now + 0.022);
          rgp.setValueAtTime(0, now + 0.024); rgp.linearRampToValueAtTime(rg, now + 0.08);
          em.last.reflD = dNow; em.last.reflG = rg;
        } else {
          setP(em, 'reflG', em.reflG.gain, rg, 0.05);
          if (rg > 0.01) setP(em, 'reflD', em.refl.delayTime, dNow, 0.03);
        }
      } else setP(em, 'reflG', em.reflG.gain, 0, 0.05);
      // panning from the emission (retarded) position, in camera space
      vC.copy(em.retarded).applyMatrix4(mCamInv);
      const pn = em.pan;
      if (pn.positionX) {
        setP(em, 'px', pn.positionX, vC.x, 0.02); setP(em, 'py', pn.positionY, vC.y, 0.02); setP(em, 'pz', pn.positionZ, vC.z, 0.02);
      } else pn.setPosition(vC.x, vC.y, vC.z);
      // the cone has swept over the listener: a boom. Only for a camera that stands, in this frame and in the one before: one that
      // rides along, is turned round the aircraft or put elsewhere goes through the cone by itself. One that slows below
      // Mach 1 on the way is silent (its last wave front would still come, up to a second or so before the jet: left out)
      if (em.name === 'air' && mach > 1 && inside && em.ahead && I.stands && now - I.boomT > 4) { I.boomT = now; playBoom(I, em); }
      em.inside = inside; em.ahead = I.stands && !inside;
      setP(em, 'cone', em.cone.gain, inside ? 1 : 0, inside ? 0.01 : 0.05);
    }

    // --- layers
    if ((I.teleport && !I.resumed) || !I.P) {
      I.boomIn = I.fuelFlow = false;
      newFlight(I);
      I.slow = s.mach < 1;
      for (const e of s.eng) e.lit = e.burning ? 1 : 0;      // (after a crash: the engines run, they do not catch)
    }
    if (I.teleport || I.held || !I.P || s.dead) {
      if (s.mach >= 1) I.slow = false;                       // (broken while nothing was heard)
      if (I.teleport || I.held || !I.P || (s.dead && !I.P.dead)) {
        clearMechanics(I);
        // The host may already have started the crash sound for this frame.
        cancelEffects(I, s.dead && !I.teleport);
      }
    } else updateMotion(I, s, I.P, shot);
    const volE = vol.engine * vol.engine, volA = vol.ambient * vol.ambient;
    // engine and wind make room in the cockpit, 4 dB, quickly there and slowly back: in a fighter (the pilot wears a headset) for a voice,
    // in an airliner for a voice and for a horn, clacker, shaker, chime or autopilot warning that goes on
    const jet = I.profile.category === 'fighter', talk = I.voice || ctx.currentTime < I.holdUntil;
    const room = s.cockpit && vol.voice > 0 && (jet ? talk : I.profile.category === 'airliner' && (talk || looping(I) || I.apd)) ? 0.63 : 1;
    I.room += (room - I.room) * (1 - Math.exp(-dt / (room < I.room ? 0.06 : 0.35)));
    for (const L of I.layers) {
      const def = L.def;
      const e = L.ei >= 0 ? s.eng[L.ei] : s.eng[0];
      let g = 0;
      try { g = Math.max(0, num(def.gain(s, e))); } catch { g = 0; }
      const gain = g * L.norm * (L.cat === 'engine' ? volE : volA) * hush.bed * I.room * (hush.layers[def.id] ?? 1);
      // An active mechanism can pass background downloads, including on a phone.
      if (!L.src && gain > 0) {
        if (L.retryAt && performance.now() >= L.retryAt) {
          L.retryAt = 0;
          L.requested = false;
          attachLoopNow(I, L, true);
        } else if (def.onDemand && !L.requested) attachLoopNow(I, L, true);
      }
      const tau = def.tau ?? 0.07;
      loopGain(L, gain, tau);
      if (L.asleep || (g <= 0 && L.last.g === 0)) continue;
      if (L.src && (def.rate || L.ei > 0)) {
        let r = 1;
        if (def.rate) { try { r = clamp(num(def.rate(s, e), 1), 0.05, 4); } catch { r = 1; } }
        // twin engines never run at exactly the same speed: a slowly wandering detune makes the fan tones beat
        if (L.ei > 0) r *= 1 + 0.0016 * L.ei + 0.0009 * Math.sin(now * 0.045 + 1.7 * L.ei) + 0.0005 * Math.sin(now * 0.13);
        setP(L, 'rate', L.src.playbackRate, r, 0.08);
      }
      if (L.f && def.lp) {
        let hz = 8000;
        try { hz = clamp(num(def.lp(s, e), 8000), 60, 20000); } catch { /* */ }
        setP(L, 'lp', L.f.frequency, hz, 0.08);
      }
      if (L.ext && !extParked) setP(L, 'ext', L.ext.gain, num(val(def.ext, s, e)) * directivity(typeof def.dir === 'function' ? def.dir(s, e) : def.dir, L.em)
        * (def.abeam && L.em ? 1 + (def.abeam(s, e) - 1) * (1 - L.em.cos * L.em.cos) ** 2 : 1)
        // convective amplification (Lighthill): a jet that comes closer is heard louder ahead of it, up to 6 dB
        * (def.ahead && L.em?.cos > 0 ? Math.min(2, (1 - Math.min(0.9, mach) * L.em.cos) ** -2) : 1)
        * (def.gust && L.em ? db(L.em.gust * (def.gust[0] + (def.gust[1] - def.gust[0]) * sstep(60, 300, L.em.d))) : 1), def.gust ? 0.025 : 0.05);
      if (L.int) setP(L, 'int', L.int.gain, num(val(def.int, s, e)), 0.05);
    }

    // --- transitions and alerts
    // back from a pause of the same flight: the altitude calls and the BINGO go on where they were
    const same = I.resumed && !I.missed;
    I.missed = false; I.late = 0;
    if ((I.teleport && !same) || I.firstUpdate || I.sysFlight !== flight) { I.sysFlight = flight; resetSystems(I, now); stopVoice(I); stopApDisc(I); }
    if (s.dead && I.apd) stopApDisc(I);            // nothing may keep sounding over the crash card
    runEvents(I, s, flight);
    runAlerts(I, s);
    serviceApDisc(I, now);
    serviceVoices(I);
    // remember the previous state
    const P = I.P || (I.P = { eng: s.eng.map(() => ({ ab: 0, pow: 0, burning: undefined })) });
    P.gearHandle = s.gearHandle; P.thr = s.thr;
    P.gear = s.gear; P.flaps = s.flaps; P.slats = s.slats; P.flapsIndex = s.flapsIndex; P.canopy = s.canopy; P.brakePanel = s.brakePanel;
    P.rev = s.rev; P.onGround = s.onGround; P.mainContact = s.mainContact; P.dead = s.dead; P.mach = s.mach;
    for (const e of s.eng) { P.eng[e.i].ab = e.ab; P.eng[e.i].burning = e.burning; P.eng[e.i].pow = e.pow; }
    if (I.firstUpdate) { I.firstUpdate = false; I.apOn = !!(flight.autopilot && flight.autopilot.on); }
  }

  // ------------------------------------------------------------------------------------------------ play(name)
  function resolveName(I, name) {
    const p = I.profile;
    const A = p.alerts || {};
    if (name === 'chime') return { rel: A.chime || 'common/click_soft', bus: G.alert };
    if (name === 'click') return { rel: p.shots?.click || 'common/click', bus: G.ui };
    if (p.shots && p.shots[name]) return { rel: p.shots[name] };
    const rule = (A.rules || []).find((r) => r.id === name && r.voice);
    if (rule) return { rel: rule.voice, bus: G.alert, voice: true };
    const co = (A.callouts || []).find((c) => String(c.ft) === String(name));
    if (co) return { rel: co.voice, bus: G.alert, voice: true };
    if (name === 'retard' && A.retard) return { rel: A.retard, bus: G.alert, voice: true };
    if (name === 'apDisconnect' && A.apDisconnect) return { apd: true };
    if (name === 'touchdown') return { rel: p.shots?.touchdownLight || 'common/touchdown_light' };
    if (name === 'boom' || name === 'sonicBoom') return { rel: 'boom' };
    if (name.includes('/')) return { rel: name, bus: name.includes('/v_') ? G.alert : null };
    const low = name.toLowerCase();
    if (/^v_/.test(low)) return { rel: `${I.dir}/${low}`, bus: G.alert, voice: true };
    return { rel: `${I.dir}/${name}`, fallback: `common/${name}`, alt: `${I.dir}/v_${low}` };
  }

  function play(name) {
    if (!ctx || !inst || !name) return;
    const I = inst;
    if (name === 'crash') { if (ctx.currentTime - I.crashT > 1) { I.crashT = ctx.currentTime; shot(I, 'crash', { ext: 1.4, int: 1.2 }); } return; }
    if (name === 'switch') return shot(I, 'click', { ext: 0, int: 0.5 });      // a cockpit switch: heard inside only
    if (Object.hasOwn(EFFECT, name) && name !== 'click') return shot(I, name);
    if (name === 'touchdown') return shot(I, 'touchdownLight');
    const r = resolveName(I, String(name));
    if (name === 'chime' && !alertPrefs.chimes) return;
    if (r.apd) { apDisconnect(I, false); return; }
    if (r.rel === 'boom') { playBoom(I, I.emitters.air); return; }
    if (name === 'flare') { playFlare(I); return; }
    if (r.voice) { enqueueVoice(I, r.rel, 6, 'play:' + name, 2); return; }
    if (r.fallback) {
      // A cancelled request also resolves to null. Do not treat it as a missing
      // name and start the next lookup in a different flight.
      const seq = I.alertSeq;
      const current = () => inst === I && seq === I.alertSeq && !wantIdle() && !document.hidden;
      if (!current()) return;
      getBuffer(r.rel).then(async (buf) => {
        if (!current()) return;
        if (!buf) {
          const voice = await getBuffer(r.alt);
          if (!current()) return;
          if (voice) return enqueueVoice(I, r.alt, 6, 'play:' + name, 2);
        }
        playFile(I, buf ? r.rel : r.fallback, { em: I.emitters.air, ext: 1, int: 1 });
      });
      return;
    }
    playFile(I, r.rel, r.bus ? { bus: r.bus } : { em: I.emitters.air, ext: 1, int: 1 });
  }

  // ------------------------------------------------------------------------------------------------ debug
  const dbgBuf = new Float32Array(4096);
  function debug() {
    const I = inst;
    let rms = -120, peak = -120;
    if (G) {
      G.analyser.getFloatTimeDomainData(dbgBuf);
      let sq = 0, pk = 0;
      for (let i = 0; i < dbgBuf.length; i++) { const x = dbgBuf[i]; sq += x * x; pk = Math.max(pk, Math.abs(x)); }
      rms = 10 * Math.log10(sq / dbgBuf.length + 1e-12); peak = 20 * Math.log10(pk + 1e-12);
    }
    return {
      state: ctx ? ctx.state : 'none', sampleRate: ctx?.sampleRate, masterGain: G ? +G.vol.gain.value.toFixed(3) : null, aircraft: I?.id ?? null, rmsDb: +rms.toFixed(1), peakDb: +peak.toFixed(1),
      muted: api.muted, idle: idleSuspended, volumes: { ...vol }, alertPrefs: { ...alertPrefs },
      // current gain of the user-controlled nodes (master = master², alert = view × voice², mute 0 / 1)
      gains: G ? { master: +G.vol.gain.value.toFixed(3), mute: +G.mute.gain.value.toFixed(3), alert: +G.alert.gain.value.toFixed(3), duck: +G.duck.gain.value.toFixed(3) } : null,
      reduction: G ? +(G.glue.reduction ?? 0).toFixed?.(1) : 0,
      layers: I ? I.layers.map((L) => ({ id: L.id, loaded: !!L.src, asleep: !!L.asleep, g: +(L.last.g ?? 0).toFixed(3), rate: +(L.last.rate ?? 1).toFixed(3), ext: +(L.last.ext ?? 0).toFixed(3), int: +(L.last.int ?? 0).toFixed(3) })) : [],
      emitters: I ? Object.values(I.emitters).map((e) => ({ name: e.name, d: +e.d.toFixed(1), delay: +e.delayCur.toFixed(3), tau: +e.tau.toFixed(3), cos: +e.cos.toFixed(2), inside: e.inside !== false })) : [],
      apd: I && I.apd ? { file: I.apd.file, srcs: I.apd.srcs.length, left: +(I.apd.until - ctx.currentTime).toFixed(2) } : null,
      voice: I?.voice?.rel ?? null, queue: I ? I.queue.map((q) => q.rel) : [], idleN1: I?.idleN1, s: I ? { n1: I.s.n1, n1s: I.s.n1s, pow: I.s.pow, ab: I.s.ab } : null,
      alerts: I ? { voice: I.voice ? { tag: I.voice.tag, rel: I.voice.rel } : null, loops: Object.keys(I.sysLoops).filter((k) => I.sysLoops[k].on),
        systems: I.systems.map((x) => ({ name: x.name, ...(x.debug ? x.debug() : {}) })), ils: I.s.gsDots != null ? { gs: +I.s.gsDots.toFixed(2), loc: +I.s.locDots.toFixed(2) } : null } : null,
    };
  }

  function setVolumes(v = {}) {
    if (!v || typeof v !== 'object') return;
    for (const k of Object.keys(vol)) if (typeof v[k] === 'number' && Number.isFinite(v[k])) vol[k] = clamp(v[k], 0, 1);
    if (!G) { syncAlerts(); return; }
    const t = ctx.currentTime;
    G.vol.gain.setTargetAtTime(vol.master * vol.master, t, 0.05);
    if (inst && (!vol.ambient || !vol.engine)) {
      for (const key of inst.shots.keys()) {
        if (key === 'reverser' ? !vol.engine : !vol.ambient) cancelEffect(inst, key);
      }
    }
    if (inst) { inst.last.alert = undefined; for (const L of inst.layers) L.last.g = undefined; }   // re-apply next frame
    syncIdle();
  }

  const api = {
    muted: false,
    start, setMuted, toggleMute, setPaused, loadAircraft, update, play, debug, setVolumes, setAlertPrefs, acknowledge, flares, radarLock, refuel,
    get volumes() { return { ...vol }; },
    get alertPrefs() { return { ...alertPrefs }; },
    // The ground radio checks an active transmission every simulation
    // frame. Keep the defensive copies above for the settings screen.
    get radioVoiceGain() { return alertPrefs.voice === 'all' ? (vol.master * vol.voice) ** 2 : 0; },
    get context() { return ctx; },
    get analyser() { return G ? G.analyser : null; },
    trace,                                              // alert trace: { t, kind: voice|voice-|tone|loop+|loop-|apd|apd-, id, rel, why }
    /** a warning is being spoken, the short pause before it is said again included */
    get speaking() { return !!(ctx && inst && !userPaused && (inst.voice || ctx.currentTime < inst.holdUntil)); },
    /** true while any aural alert sounds (voice playing / queued, alert loop, A/P-disconnect alert, alert tone) */
    get alertActive() {
      const I = inst;
      if (!I || !ctx || userPaused) return false;
      if (I.voice || I.queue.some((q) => ready(q.rel)) || I.apd || ctx.currentTime < (I.toneUntil || 0)) return true;
      for (const k in I.sysLoops) if (I.sysLoops[k].on) return true;
      return false;
    },
    /** The way in for sounds made elsewhere (the weather's): the mix before mute, pause, limiter and the user's volume, which hold for them too. */
    get input() { return G ? G.mix : null; },
    radioEvent(role, detail) { traceAdd('cut' in detail ? 'atc-' : 'atc', role, detail); },
    /** For players made elsewhere: one sound of assets/audio, decoded (loop points in `__loop`), or null; it may be asked for before the first tap. */
    buffer: getBuffer,
    forget,                                             // (one of them is not needed again soon)
    hush,                                               // (the missions' sounds: src/missions/systems/sound/index.js)
    get output() { return G ? G.out : null; },          // post-limiter master (dev tools tap this for recording)
    /** true while an autopilot-disconnect alert sounds (cheap: the onboarding hints poll it; debug() builds a report) */
    get apdActive() { return !!(inst && inst.apd); },
  };
  if (typeof window !== 'undefined') window.__audioSys = api;   // test hook (headless checks)
  // the player's stored choices (volumes come from main.js through setVolumes) and their live changes
  if (followSettings && typeof window !== 'undefined') {
    const applyPrefs = (st) => {
      if (!st || typeof st !== 'object') return;
      if (typeof st.muted === 'boolean' && st.muted !== api.muted) setMuted(st.muted, { save: false });
      if (st.alerts) setAlertPrefs(st.alerts);
      syncHost();
    };
    try { applyPrefs(storedSettings()); } catch (e) { warnOnce('prefs', 'settings unavailable', e); }
    window.addEventListener('gokyuzu:settings', (e) => applyPrefs(e.detail));
  }
  return api;
}
