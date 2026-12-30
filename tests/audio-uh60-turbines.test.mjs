import assert from 'node:assert/strict';
import profile from '../src/audio/profiles/uh60.js';

const turbine = profile.layers.find(layer => layer.id === 'turbine');
const running = { on: 1, n1s: 0.9, n1: 0.9, pow: 1 };
const stopped = { on: 0, n1s: 0, n1: 0, pow: 0 };
const sample = (left, right) => {
  const state = { eng: [left, right], rotor: 1, ft: 900, w: {}, wHas: {} };
  const warnings = [];
  const vws = profile.alerts.systems[0]();
  vws.update(state, { now: 1, speakingSystem: () => false, say: tag => warnings.push(tag) });
  return { gain: turbine.gain(state, left), rate: turbine.rate(state, left), warnings };
};

const both = sample(running, running);
assert.deepEqual(both, { gain: 1, rate: 1, warnings: [] });
for (const side of [1, 2]) {
  const one = side === 1 ? sample(stopped, running) : sample(running, stopped);
  assert.deepEqual(one.warnings, ['vws:eng' + side]);
  assert.ok(Math.abs(one.gain ** 2 - both.gain ** 2 / 2) < 1e-8, 'one turbine still running');
  assert.equal(one.rate, both.rate);
}
assert.equal(sample(stopped, stopped).gain, 0);
