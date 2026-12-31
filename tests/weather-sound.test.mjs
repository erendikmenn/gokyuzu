// The weather's sounds (src/world-sf/weather-sound.js): files that are not there yet are never asked for and break nothing; those that are play
// once for a clap and in a loop for the rain; everything goes into the game's own mix, before its limiter; one of several takes per discharge.
import assert from 'node:assert/strict';
import { createWeatherSound, thunderOf, takeOf, SOUNDS } from '../src/world-sf/weather-sound.js';
import { LOOPS } from '../src/audio/loops/index.js';

const tick = () => new Promise((r) => setTimeout(r, 5));
function rig(manifest, broken = () => false) {
  const asked = [], started = [], gains = [];
  const into = [], node = (extra = {}) => ({ connect(to) { into.push([this, to]); }, ...extra }), param = () => ({ value: 0, setTargetAtTime(v) { this.value = v; } });
  const context = { state: 'running', currentTime: 1, destination: {}, createGain() { const g = node({ gain: param() }); gains.push(g); return g; }, createBufferSource() { const s = node({ playbackRate: { value: 1 }, start() { started.push(s); } }); return s; }, createDynamicsCompressor: () => node({ threshold: { value: 0 }, knee: { value: 0 }, ratio: { value: 1 }, attack: { value: 0 }, release: { value: 0 } }), createBiquadFilter: () => node({ frequency: { value: 0 } }), createStereoPanner: () => node({ pan: { value: 0 } }), decodeAudioData: async (b) => ({ b }) };
  const mix = { mix: true }, audio = { context, input: mix, volumes: { master: 0.5, ambient: 0.8 }, muted: false, loud: 0, analyser: { fftSize: 64, getFloatTimeDomainData(a) { a.fill(audio.loud); } } };
  const fetcher = async (url) => { asked.push(url); if (url.endsWith('manifest.json')) return { ok: !!manifest, json: async () => manifest }; return { ok: !broken(url), status: 404, arrayBuffer: async () => new ArrayBuffer(8) }; };
  return { asked, started, gains, into, audio, mix, sound: createWeatherSound({ audio, fetcher }) };
}
const rain = { rate: 0.6, snow: 0, inside: true, speed: 200, paused: false }, clap = { far: 1800, power: 1, x: 100, z: 0 };

for (const manifest of [{}, null, { 'common/click': {} }]) {   // nothing made yet
  const r = rig(manifest); for (let i = 0; i < 5; i++) { r.sound.update(rain); r.sound.thunder(clap, { x: 0, z: 0, right: { x: 1, z: 0 } }, true); await tick(); }
  assert.equal(r.asked.length, 1, 'only the list itself is asked for'); assert.equal(r.started.length, 0); r.sound.rest();
}
{
  const r = rig({ [SOUNDS.near]: { m4a: true, h: { m4a: 'abc' } }, [SOUNDS.glass]: { loopStart: 0.1, loopDur: 6 } });
  r.sound.update(rain); r.sound.thunder(clap, null, false); await tick(); r.sound.update(rain); await tick();
  assert.deepEqual(r.asked.filter((u) => !u.endsWith('manifest.json')).map((u) => u.split('/audio/')[1]).sort(), ['weather/rain_glass.wav', `loops/weather/thunder_near.m4a?v=${LOOPS[SOUNDS.near].h}`].sort());
  assert.equal(r.started.length, 2); const loop = r.started.find((s) => s.loop); assert.ok(loop.loopStart === 0.1 && Math.abs(loop.loopEnd - 6.1) < 1e-9);
  assert.ok(Math.abs(r.gains[0].gain.value - 0.64) < 1e-9, 'ambient volume squared; master and mute come after the mix');
  assert.ok(r.into.some(([a, b]) => a === r.gains[0] && b === r.mix) && !r.into.some(([, b]) => b === r.audio.context.destination), "into the game's mix, never past its limiter");
  r.sound.update({ ...rain, paused: true }); assert.equal(r.gains[0].gain.value, 0);
  for (let i = 0; i < 10; i++) r.sound.update(rain); await tick(); assert.equal(r.started.length, 2, 'one loop, however many frames');
}
{   // the file that comes with the code is missing: the pack's own is played
  const r = rig({ [SOUNDS.near]: { m4a: true, h: { m4a: 'abc' } } }, (url) => url.includes('/loops/')); r.sound.thunder(clap, null, false); await tick();
  assert.ok(r.asked.at(-1).endsWith('assets/audio/weather/thunder_near.m4a?v=abc')); assert.equal(r.started.length, 1);
}
{   // several takes of one thunder: each discharge has its own, the same again for the same storm; fetched at the flash, before the sound is due
  const three = Object.fromEntries(['', '_2', '_3'].map((n) => [SOUNDS.near + n, {}])), of = (u) => takeOf(three, 'near', u);
  assert.deepEqual([0, 0.34, 0.67, 0.999, 1].map(of), ['', '_2', '_3', '_3', '_3'].map((n) => SOUNDS.near + n)); assert.equal(takeOf({ [SOUNDS.near]: {} }, 'near', 0.9), SOUNDS.near); assert.equal(takeOf(three, 'mid', 0.5), null);
  const r = rig(three); r.sound.expect({ far: 900, take: 0.5 }); await tick(); assert.equal(r.started.length, 0); assert.ok(r.asked[1].includes('thunder_near_2.m4a'));
  r.sound.thunder({ ...clap, take: 0.5 }, null, false); await tick(); assert.equal(r.asked.length, 2, 'the fetched one is used'); assert.equal(r.started.length, 1);
}
{   // over a loud aircraft a clap is louder than beside a quiet one, within bounds
  const g = async (loud) => { const r = rig({ [SOUNDS.near]: {} }); r.audio.loud = loud; r.sound.thunder(clap, null, true); await tick(); return r.gains[1].gain.value; };
  const quiet = await g(0.01), loud = await g(0.18), most = await g(1); assert.ok(loud > quiet * 2 && most <= quiet * 3.2 && most >= loud, `${quiet} ${loud} ${most}`);
}
{ const r = rig({}); r.audio.context = null; r.sound.update(rain); r.sound.thunder(clap, null, false); await tick(); assert.equal(r.asked.length, 0, 'nothing before the page may sound'); createWeatherSound({ audio: undefined }).update(rain); }
assert.deepEqual([500, 5000, 15000].map((d) => thunderOf(d).name), ['near', 'mid', 'far']); assert.ok(thunderOf(800).gain > thunderOf(6000).gain && thunderOf(800).dull > thunderOf(6000).dull && thunderOf(20000).gain > 0.1);
console.log('PASS weather sound: silent without files, one loop for the rain, thunder by distance, take and loudness of the aircraft, through the game\'s mix');
