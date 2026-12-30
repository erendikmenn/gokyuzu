// Run the same inputs as the offline speech-band measurement against the actual alert dispatcher.
import assert from 'node:assert/strict';
import { listen, tick } from './small-audio.mjs';
import { SCENARIOS } from './audio-fleet-calls.mjs';

const camera = { position: { set() {} }, updateMatrixWorld() {} };
const alerts = {
  a320neo: 'fwc:co#500', b737: 'gpws:co#500', uh60: 'vws:lowrotor',
  f16: 'vms:pullup', f4: 'vms:pullup', f35: 'vms:pullup', nf5: 'vms:pullup',
  kaan: 'icaw:pullup', f22: 'icaw:pullup',
};
for (const [id, expected] of Object.entries(alerts)) {
  const { default: spec } = await import(`../src/aircraft/${id}/spec.js`);
  for (const name of ['calls', 'quiet']) {
    const sys = await listen(id);
    const scene = SCENARIOS[name](spec);
    for (let i = 0; i < scene.dur * 20; ++i) {
      scene.at(i / 20, 0.05, camera, sys);
      tick(sys, scene.flight);
    }
    const voices = sys.trace.filter(event => event.kind === 'voice').map(event => event.id);
    assert.deepEqual([...new Set(voices)], name === 'quiet' ? [] : [expected], id + ' ' + name);
    if (name === 'calls' && spec.category === 'airliner') assert.equal(voices.length, 1);
  }
}
