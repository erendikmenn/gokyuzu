// One instanced strip mesh shared by all nearby display pilots. Only use
// the published SoloTürk and Türk Yıldızları emitter placements and colours.
// Start on the first visible effect. No shader work in an ordinary flight.
import { Vector3 } from 'three';
import { createSmoke, SMOKE_COLORS } from '../app/smoke.js';
import { aerialParams } from '../world-sf/environment-atmosphere.js';
import { MAX_PLAYERS, FLAGS } from './protocol.js';

export function createTrails(scene, phone) {
  let system = null, lastOn = -Infinity;
  const pairs = new Array(MAX_PLAYERS).fill(null);
  const max = phone ? 1800 : 4000;
  const suppress = FLAGS.ground | FLAGS.paused | FLAGS.crashed;

  function clear(i) {
    const pair = pairs[i];
    if (!pair) return;
    pair.left.clear();
    pair.right.clear();
    pair.active = false;
  }

  function updateSeat(s, now) {
    let pair = pairs[s.id];
    const p = s.track.latest;
    const solo = s.key === 'f16-display';
    const on = s.sampled && s.distance < max && (solo || s.plane === 'nf5') &&
      (p.flags & FLAGS.smoke) && !(p.flags & suppress) && now - s.track.received < 400;
    if (!on) {
      if (pair?.active) {
        pair.left.emit(pair.a, false);
        pair.right.emit(pair.b, false);
        pair.active = false;
      }
      return;
    }
    if (!system) {
      system = createSmoke(scene, { preset: 'phone', maxEmitters: MAX_PLAYERS * 2 });
      system.mesh.name = 'online-trails';
      system.setLighting(aerialParams);
      system.update(now / 1000);
    }
    if (!pair) pairs[s.id] = pair = { left: system.emitter(), right: system.emitter(), a: new Vector3(), b: new Vector3(), active: false };
    const colour = !solo && p.red ? SMOKE_COLORS.red : SMOKE_COLORS.white;
    const x = solo ? 4.815 : .3, y = solo ? -.02 : -.045, z = solo ? 2.39 : 6.86;
    const group = s.group;
    pair.left.emit(pair.a.set(-x, y, z).applyQuaternion(group.quaternion).add(group.position), true, colour);
    pair.right.emit(pair.b.set(x, y, z).applyQuaternion(group.quaternion).add(group.position), true, colour);
    pair.active = true;
    lastOn = now;
  }

  return {
    clear, updateSeat,
    update(now) {
      if (!system || lastOn === -Infinity) return;
      system.update(now / 1000);
      if (now - lastOn > (system.preset.life + 1) * 1000) { system.clear(); lastOn = -Infinity; }
    },
    dispose() { system?.dispose(); },
  };
}
