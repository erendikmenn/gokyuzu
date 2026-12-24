// The rescue hoist and the way of a person into the cabin, without a picture (people-view.js draws what these say).
// Hoist: 250 ft/min down with one man, 150 ft/min up with two (rescue hoist 42305 of the UH-60: 275 / 150 ft/min at 300 /
// 600 lb, the same figures in the HH-60 handbooks: 250 / 125). The cable stops while the helicopter is off its place; who
// hangs on it already is brought up wherever it stands, like the real crews do, but not while it flies off with him (10 kt).
import { clamp } from '../../util.js';

export const HOIST = { down: 1.27, up: 0.76, near: 0.4, x: 1.75, y: 1.05, z: -0.1 };   // m/s; the arm over the right cabin door, from the centre of gravity
export const WALK = 1.25;   // m/s: four people with a stretcher in snow walk slower than this suggests on asphalt

/** def: { y (where he stands), work (s on the ground) } */
export function createWinch(def) {
  const w = {
    state: 'idle', len: 0, t: 0, need: 0, moving: 0,
    reset() { w.state = 'idle'; w.len = 0; w.t = 0; w.moving = 0; },
    /** ok: the helicopter stands where it should. hook: height of the arm over the sea, m. gone: it has left the place (the
     *  winchman is taken in without the other one, and it all begins again). fast: the cable swings, the operator stops it. */
    update(dt, ok, hook, gone, fast = false) {
      w.moving = 0;
      w.need = Math.max(2, hook - def.y - 1.0);                            // (the hook ends at the chest of a man on the ground)
      if (gone && (w.state === 'down' || w.state === 'work')) w.state = 'back';
      if (w.state === 'back') { w.len -= HOIST.up * dt; w.moving = 1; if (w.len <= 0.15) { w.len = 0; w.moving = 0; w.state = 'idle'; } return; }
      if (w.state === 'idle') { if (!ok) return; w.state = 'down'; }
      if (w.state === 'down') {
        if (ok) { w.len = Math.min(w.need, w.len + HOIST.down * dt); w.moving = 0.6; }
        if (w.len >= w.need - 0.05) { w.state = 'work'; w.t = 0; }
      } else if (w.state === 'work') {
        w.len = w.need;                                                     // (the operator pays out and takes in: no slack, no pull)
        if (ok) w.t += dt;
        if (w.t >= def.work) { w.state = 'up'; w.t = 0; }
      } else if (w.state === 'up') {
        if (fast) return;
        const v = w.len < 1.6 ? HOIST.near : HOIST.up;
        w.len -= v * dt; w.moving = 1;
        if (w.len <= 0.15) { w.len = 0; w.state = 'in'; w.moving = 0; }
      }
    },
    /** 0..1 of the whole job, by time. */
    get share() {
      const td = w.need / HOIST.down, tu = w.need / HOIST.up, T = td + def.work + tu;
      if (w.state === 'idle' || w.state === 'back') return 0;
      if (w.state === 'down') return (w.len / HOIST.down) / T;
      if (w.state === 'work') return (td + w.t) / T;
      if (w.state === 'up') return clamp((td + def.work + (w.need - w.len) / HOIST.up) / T, 0, 0.99);
      return 1;
    },
    get hanging() { return w.state === 'up' || (w.state === 'down' && w.len > 0.05); },
  };
  return w;
}

/** People who come to the helicopter standing on the ground. def: { dist (m), speed (m/s), load (s at the door), fetch? { speed, work } :
 *  two of the crew go out for him with the stretcher, make him ready (work s) and carry him back } */
export function createBoarding(def) {
  const F = def.fetch;
  const b = {
    state: 'wait', gone: 0, t: 0, still: 0, need: def.dist,
    reset() { b.state = 'wait'; b.gone = 0; b.t = 0; b.still = 0; b.need = def.dist; },
    /** down: on its wheels and quiet. need: the way to the door from where they stand, m. */
    update(dt, down, need) {
      b.still = down ? b.still + dt : 0;
      if (b.state === 'wait') { if (b.still > 1.2) { b.state = F ? 'go' : 'come'; b.gone = 0; b.need = Math.max(2, need ?? def.dist); } } else if (b.state === 'go') {
        if (down) b.gone = Math.min(b.need, b.gone + F.speed * dt);
        if (b.gone >= b.need - 0.01) { b.state = 'pick'; b.t = 0; }
      } else if (b.state === 'pick') {
        b.t += dt;                                                        // (they work on, whatever the helicopter does)
        if (b.t >= F.work && down) { b.state = 'come'; b.gone = 0; }
      } else if (b.state === 'come') {
        if (down) b.gone = Math.min(b.need, b.gone + def.speed * dt);
        if (b.gone >= b.need - 0.01) { b.state = 'load'; b.t = 0; }
      } else if (b.state === 'load') {
        if (down) b.t += dt;
        if (b.t >= def.load) b.state = 'in';
      }
    },
    get share() {
      const go = F ? b.need / F.speed : 0, back = b.need / def.speed, T = go + (F ? F.work : 0) + back + def.load, past = T - back - def.load;
      return b.state === 'wait' ? 0 : b.state === 'go' ? b.gone / F.speed / T : b.state === 'pick' ? (go + Math.min(b.t, F.work)) / T : b.state === 'come' ? (past + b.gone / def.speed) / T : b.state === 'load' ? (past + back + b.t) / T : 1;
    },
  };
  return b;
}
