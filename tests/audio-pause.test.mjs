// Audio pause sources (src/audio/index.js setPaused(p, source)): the player's pause and a mission card holding the flight
// are separate switches, and the sound stays off while either holds. With one shared boolean, pausing and resuming over a
// mission briefing or result card (Esc, Esc) turned the engines on behind the card. Run: node tests/audio-pause.test.mjs
// (a minimal Web Audio stand-in: only the gain values the pause duck writes are read).

const listeners = {};
const param = (v) => ({ value: v, setTargetAtTime(x) { this.value = x; }, setValueAtTime(x) { this.value = x; }, cancelScheduledValues() {} });
const node = (extra = {}) => ({ gain: param(1), connect(n) { return n; }, disconnect() {}, ...extra });
class FakeAudioContext {
  constructor() { this.state = 'running'; this.currentTime = 0; this.sampleRate = 48000; this.destination = node(); }
  createGain() { return node(); }
  createDynamicsCompressor() { return node({ threshold: param(0), knee: param(0), ratio: param(1), attack: param(0), release: param(0), reduction: 0 }); }
  createAnalyser() { return node({ fftSize: 2048, getFloatTimeDomainData(a) { a.fill(0); } }); }
  createBiquadFilter() { return node({ type: '', frequency: param(0), Q: param(0) }); }
  createBuffer() { return {}; }
  createBufferSource() { return node({ buffer: null, start() {}, stop() {} }); }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }
  resume() { this.state = 'running'; return Promise.resolve(); }
}
globalThis.window = globalThis;
globalThis.AudioContext = FakeAudioContext;
globalThis.addEventListener = (t, f) => { (listeners[t] ||= []).push(f); };
globalThis.document = { hidden: false, addEventListener() {} };
if (!globalThis.navigator || !('userActivation' in globalThis.navigator)) {
  Object.defineProperty(globalThis, 'navigator', { value: { ...(globalThis.navigator || {}), userAgent: 'node', userActivation: { hasBeenActive: true } }, configurable: true, writable: true });
}

const { createAudioSystem } = await import('../src/audio/index.js');
const rows = [];
const check = (name, ok, detail = '') => rows.push({ name, ok: !!ok, detail });

const a = createAudioSystem({ settings: false });
check('no way in before the sound runs', a.input === null);
a.start();
check('sounds made elsewhere (the weather) have a way in, not the way out', !!a.input && a.input !== a.output && a.input !== a.context.destination);
const duck = () => a.debug().gains.duck;
check('the sound plays at the start (duck open)', duck() === 1, duck());
a.setPaused(true, 'mission');            // a mission briefing holds the flight
check('mission card: silent', duck() === 0);
a.setPaused(true);                       // the player pauses over it (Esc) …
a.setPaused(false);                      // … and resumes (Esc): the card still holds the flight
check('pause + resume over a mission card: still silent', duck() === 0, duck());
a.setPaused(false, 'mission');           // "Başla"
check('the card goes away: sound again', duck() === 1, duck());
a.setPaused(true);                       // paused in flight, then the mission restarts (R) and holds …
a.setPaused(true, 'mission');
a.setPaused(false, 'mission');           // … a mission start does not undo the player's pause
check('a mission hold ending does not unpause the player\'s pause', duck() === 0, duck());
a.setPaused(false);
check('everything released: sound', duck() === 1, duck());
a.setPaused(true); a.setPaused(true); a.setPaused(false);
check('the same source twice is one switch (no counting)', duck() === 1, duck());

// the context first created while held (muted until then, unmuted on the pause screen or a mission card): no blip
const b = createAudioSystem({ settings: false });
b.setMuted(true);
b.setPaused(true, 'mission');
b.start();
check('muted at the start: no context yet', b.debug().gains === null);
b.setMuted(false);                        // "Ses" on the pause screen / the briefing: the context is created now
check('a context created while a card holds the flight starts silent (duck 0)', b.debug().gains && b.debug().gains.duck === 0, b.debug().gains && b.debug().gains.duck);

// a pause long enough to suspend the context (IDLE_MS) goes on with the same flight: the F-4's parachute stays out. A restart
// behind the pause screen is a new flight.
{
  const quat = { x: 0, y: 0, z: 0, w: 1 }, up = { gearCompression: [0, 0, 0], canopy: 0, engines: [], lights: {} };
  const f = { resets: 0, onGround: false, gear: 1, gearHandleDown: true, flaps: 1, throttle: 0.1, airspeed: 80, ias: 80, aoa: 5, agl: 50, altitude: 50,
    position: { x: 0, y: 50, z: 0 }, quaternion: quat, velocity: { x: 0, y: 0, z: -80 }, engines: [{ n1: 0.65 }, { n1: 0.65 }], getVisualState: () => up, on() {}, off() {} };
  const asked = [];
  globalThis.fetch = async (u) => (asked.push(String(u)), { ok: false, json: async () => ({}), arrayBuffer: async () => new ArrayBuffer(0) });
  AudioContext.prototype.createDelay = () => node({ delayTime: param(0) });
  AudioContext.prototype.createStereoPanner = () => node({ pan: param(0) });
  AudioContext.prototype.createWaveShaper = () => node({ curve: null });
  AudioContext.prototype.createPanner = () => node({ positionX: param(0), positionY: param(0), positionZ: param(0) });
  console.warn = () => {};      // (no sound files here: every one is reported missing)
  let ctx;
  const make = AudioContext.prototype.createDynamicsCompressor;
  AudioContext.prototype.createDynamicsCompressor = function () { ctx = this; return make.call(this); };
  const c = createAudioSystem({ settings: false });
  c.start();
  await c.loadAircraft('f4');
  const run = (sec) => { for (let k = 0; k < sec * 20; k++) { ctx.currentTime += 0.05; f.position.z += f.velocity.z * 0.05; c.update(0.05, f, { view: 'exterior' }); } };
  const flutter = () => c.debug().layers.find((l) => l.id === 'chute_flutter')?.g ?? -1;
  const rest = async () => { c.setPaused(true); await new Promise((r) => setTimeout(r, 700)); const idle = c.debug().idle; c.setPaused(false); return idle; };
  run(5);
  f.onGround = true; up.gearCompression.fill(0.3); run(3);
  check('F-4: the parachute is out on the landing roll', flutter() > 0, flutter());
  check('the pause suspends the context', await rest());
  run(1);
  check('… and the parachute is still out after it', flutter() > 0, flutter());
  c.setPaused(true); f.resets++; await new Promise((r) => setTimeout(r, 700)); c.setPaused(false); run(1);
  check('a restart behind the pause screen folds it', flutter() === 0, flutter());
  // what a mission holds back (src/missions/systems/sound/): the warnings' level, one layer, and only for as long as it says so
  const alert = () => c.debug().gains.alert, layer = (id) => (c.debug().layers.find((l) => l.id === id) || {}).g;
  const before = [alert(), layer('breath')]; c.hush.alerts = 0.25; c.hush.layers.breath = 0; run(0.2); const held = [alert(), layer('breath')];
  c.hush.alerts = 1; delete c.hush.layers.breath; run(0.2);
  check('a mission turns the warnings down and the mask\'s layer off, and gives both back', before[1] > 0 && Math.abs(held[0] - before[0] / 4) < 2e-3 && held[1] === 0 && alert() === before[0] && layer('breath') === before[1], JSON.stringify([before, held]));
  const crash = async () => { asked.length = 0; f.crashed = true; run(0.2); f.crashed = false; run(1.5); await new Promise((r) => setTimeout(r, 5)); return asked.filter((u) => /crash/.test(u)).length; };
  c.hush.crash = false; const mute = await crash(); c.hush.crash = true;
  check('a commemorative flight\'s end in the ground is not heard, any other is', mute === 0 && await crash() === 1, `${mute} ${asked.length}`);
  check('a sound for players made elsewhere: null when it is not there, never an error', (await c.buffer('no/such')) === null);
}

let failed = 0;
console.log('\n=== audio pause sources ' + '='.repeat(40));
for (const x of rows) { if (!x.ok) failed++; console.log(`${x.ok ? 'PASS' : 'FAIL'}  ${x.name.padEnd(80)} ${x.detail}`); }
console.log(`\n${rows.length - failed}/${rows.length} passed${failed ? `, ${failed} FAILED` : ''}`);
process.exit(failed ? 1 : 0);
