// The game's sound (src/audio/index.js) without a sound card: a Web Audio stand-in that records every source and connection, a clock
// that the test moves, timers TWENTY times as fast, and a server that can be cut off or say no (net.down, net.gone).
const later = globalThis.setTimeout;
globalThis.setTimeout = (f, ms = 0, ...a) => later(f, ms / 20, ...a);
export const wait = (ms) => new Promise((ok) => later(ok, ms));

export const sources = [];
const param = (v) => ({ value: v, setTargetAtTime(x) { if (!Number.isFinite(x)) throw new TypeError('non-finite'); this.value = x; }, setValueAtTime(x) { this.value = x; },
  linearRampToValueAtTime(x) { this.value = x; this.peak = Math.max(this.peak || 0, x); }, exponentialRampToValueAtTime(x) { this.value = x; }, cancelScheduledValues() {} });
const node = (kind, extra = {}) => ({ kind, outs: [], gain: param(1), connect(n) { this.outs.push(n); return n; }, disconnect() { this.outs = []; }, addEventListener() {}, ...extra });
export let ctx = null;
/** s a file lasts, by its name (all alike unless a test says otherwise) */
export const lasts = { of: () => 0.8 };
globalThis.AudioContext = class {
  constructor() { this.state = 'running'; this.currentTime = 0; this.sampleRate = 48000; this.destination = node('out'); ctx = this; }
  createGain() { return node('gain'); }
  createAnalyser() { return node('analyser', { fftSize: 2048, getFloatTimeDomainData(a) { a.fill(0); } }); }
  createDynamicsCompressor() { return node('compressor', { threshold: param(0), knee: param(0), ratio: param(1), attack: param(0), release: param(0), reduction: 0 }); }
  createBiquadFilter() { return node('filter', { type: '', frequency: param(0), Q: param(0) }); }
  createBuffer(c, n, rate) { return { duration: n / rate, getChannelData: () => new Float32Array(n) }; }
  createBufferSource() { const s = node('source', { buffer: null, playbackRate: param(1), detune: param(0), start(t) { this.started = t ?? 0; }, stop(t) { this.stopped = t ?? 0; } }); sources.push(s); return s; }
  createOscillator() { return node('oscillator', { frequency: param(0), start() {}, stop() {} }); }
  createDelay() { return node('delay', { delayTime: param(0) }); }
  createStereoPanner() { return node('pan', { pan: param(0) }); }
  createWaveShaper() { return node('shaper', { curve: null }); }
  createPanner() { return node('panner', { positionX: param(0), positionY: param(0), positionZ: param(0) }); }
  decodeAudioData(data) { return Promise.resolve({ duration: lasts.of(data.file || ''), length: 38400, numberOfChannels: 1, sampleRate: 48000, file: data.file, getChannelData: () => new Float32Array(8) }); }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }
  resume() { return new Promise((ok) => later(() => { this.state = 'running'; ok(); }, 3)); }      // (a real one takes a few frames)
};
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.document = { hidden: false, addEventListener() {} };
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'node', userActivation: { hasBeenActive: true } }, configurable: true, writable: true });

export const net = { down: false, gone: null, asked: [], runways: { airports: [] } };
globalThis.fetch = async (url) => {
  url = String(url); net.asked.push(url);
  if (net.down) throw new TypeError('Failed to fetch');
  if (net.gone?.test(url)) return { ok: false, status: 403 };
  if (/runways\.json/.test(url)) return { ok: true, json: async () => net.runways };
  if (/\.json/.test(url)) return { ok: true, json: async () => ({}) };
  return { ok: true, arrayBuffer: async () => Object.assign(new ArrayBuffer(8), { file: url }) };
};
console.warn = () => {};      // (sounds that cannot be had are reported)

const { createAudioSystem } = await import('../src/audio/index.js');
export async function listen(aircraft, volumes) {
  const a = createAudioSystem({ settings: false });
  a.start(); if (volumes) a.setVolumes(volumes);
  await a.loadAircraft(aircraft); await wait(10);
  return a;
}
/** 0.05 s of sound: the clock goes on, what has played out ends. */
export function tick(a, flight, view = 'cockpit') {
  if (ctx.state === 'running') ctx.currentTime += 0.05;
  for (const s of sources) if (!s.done && s.started !== undefined && !s.loop && ctx.currentTime > s.started + (s.buffer?.duration ?? 0.8)) { s.done = true; s.onended?.(); }
  a.update(0.05, flight, { view, world: { getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => false, runways: { airports: [] } } });
}
/** A stand-in flight, 3000 ft up and level, changed by `over`; emit(name, event) calls its listeners. */
export function flight(spec, over = {}) {
  const heard = {};
  return {
    spec, resets: 0, onGround: false, crashed: false, gear: 0, gearHandleDown: false, flaps: 0, slats: 0, flapsIndex: 0, throttle: 0.5, airspeed: 130, ias: 130, mach: 0.4, aoa: 3, roll: 0, pitch: 2, gForce: 1,
    fuel: 6000, agl: 914, altitude: 914, verticalSpeed: 0, vSpeeds: { vls: 66, vapp: 70 }, autopilot: { on: false }, warnings: {}, position: { x: 0, y: 914, z: 0 }, quaternion: { x: 0, y: 0, z: 0, w: 1 },
    velocity: { x: 0, y: 0, z: -130 }, engines: [{ n1: 0.5 }, { n1: 0.5 }], getVisualState: () => ({ gearCompression: [0, 0, 0], canopy: 0, engines: [], lights: {} }),
    on(name, f) { (heard[name] ||= []).push(f); }, off() {}, emit(name, e) { for (const f of heard[name] || []) f(e); }, ...over,
  };
}
