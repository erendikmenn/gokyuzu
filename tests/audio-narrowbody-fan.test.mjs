// At any one N1 both audible recordings must produce the same fan blade passage rate.
import assert from 'node:assert/strict';
import { FAN_REFS } from '../src/audio/profiles/a320neo.js';

for (const id of ['a320neo', 'b737']) {
  const { default: profile } = await import(`../src/audio/profiles/${id}.js`);
  const fan = ['lo', 'mid', 'hi'].map(key => profile.layers.find(l => l.id === 'fan_' + key));
  for (let k = 220; k <= 1050; k++) {
    const n1s = k / 1000;
    const engine = { on: 1, n1s, pow: (n1s - profile.idleRef) / (1 - profile.idleRef) };
    let heard = 0;
    fan.forEach((layer, i) => {
      if (layer.gain({}, engine) < 1e-5) return;
      heard++;
      assert.ok(Math.abs(layer.rate({}, engine) * FAN_REFS[i] - n1s) < 1e-6, `${id} ${layer.id} at ${n1s}`);
    });
    assert.ok(heard >= 1, `${id} fan missing at ${n1s}`);
  }
}
