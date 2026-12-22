// The weather's sounds (src/world-sf/weather-sound.js): files that are not there yet are never asked for and break nothing; those that are play
// once for a clap and in a loop for the rain; volume, mute and pause hold.
import assert from 'node:assert/strict';
import { createWeatherSound, thunderOf, SOUNDS } from '../src/world-sf/weather-sound.js';

const tick = () => new Promise((r) => setTimeout(r, 5));
function rig(manifest) {
  const asked = [], started = [], gains = [];
  const node = (extra = {}) => ({ connect() {}, ...extra }), param = () => ({ value: 0, setTargetAtTime(v) { this.value = v; } });
  const context = { state: 'running', currentTime: 1, destination: {}, createGain() { const g = node({ gain: param() }); gains.push(g); return g; }, createBufferSource() { const s = node({ playbackRate: { value: 1 }, start() { started.push(s); } }); return s; }, createBiquadFilter: () => node({ frequency: { value: 0 } }), createStereoPanner: () => node({ pan: { value: 0 } }), decodeAudioData: async (b) => ({ b }) };
  const audio = { context, volumes: { master: 0.5, ambient: 0.8 }, muted: false };
  const fetcher = async (url) => { asked.push(url); if (url.endsWith('manifest.json')) return { ok: !!manifest, json: async () => manifest }; return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) }; };
  return { asked, started, gains, audio, sound: createWeatherSound({ audio, fetcher }) };
}
const rain = { rate: 0.6, snow: 0, inside: true, speed: 200, paused: false }, clap = { far: 1800, power: 1, x: 100, z: 0 };

for (const manifest of [{}, null, { 'common/click': {} }]) {   // nothing made yet
  const r = rig(manifest); for (let i = 0; i < 5; i++) { r.sound.update(rain); r.sound.thunder(clap, { x: 0, z: 0, right: { x: 1, z: 0 } }, true); await tick(); }
  assert.equal(r.asked.length, 1, 'only the list itself is asked for'); assert.equal(r.started.length, 0); r.sound.rest();
}
{
  const r = rig({ [SOUNDS.near]: { m4a: true, h: { m4a: 'abc' } }, [SOUNDS.glass]: { loopStart: 0.1, loopDur: 6 } });
  r.sound.update(rain); r.sound.thunder(clap, null, false); await tick(); r.sound.update(rain); await tick();
  assert.deepEqual(r.asked.filter((u) => !u.endsWith('manifest.json')).map((u) => u.split('/audio/')[1]).sort(), ['weather/rain_glass.wav', 'weather/thunder_near.m4a?v=abc']);
  assert.equal(r.started.length, 2); const loop = r.started.find((s) => s.loop); assert.ok(loop.loopStart === 0.1 && Math.abs(loop.loopEnd - 6.1) < 1e-9);
  assert.ok(Math.abs(r.gains[0].gain.value - 0.2) < 1e-9, 'master squared x ambient');
  r.audio.muted = true; r.sound.update(rain); assert.equal(r.gains[0].gain.value, 0); r.audio.muted = false; r.sound.update({ ...rain, paused: true }); assert.equal(r.gains[0].gain.value, 0);
  for (let i = 0; i < 10; i++) r.sound.update(rain); await tick(); assert.equal(r.started.length, 2, 'one loop, however many frames');
}
{ const r = rig({}); r.audio.context = null; r.sound.update(rain); r.sound.thunder(clap, null, false); await tick(); assert.equal(r.asked.length, 0, 'nothing before the page may sound'); createWeatherSound({ audio: undefined }).update(rain); }
assert.deepEqual([500, 5000, 15000].map((d) => thunderOf(d).name), ['near', 'mid', 'far']); assert.ok(thunderOf(800).gain > thunderOf(6000).gain && thunderOf(800).dull > thunderOf(6000).dull && thunderOf(20000).gain > 0.2);
console.log('PASS weather sound: silent without files, one loop for the rain, thunder by distance, volumes and mute');
