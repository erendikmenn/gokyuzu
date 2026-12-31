// Two aircraft at the free flight's tanker, one after the other (mission.air.refuel: the id of somebody in the cast): the
// leader is on the boom when the player arrives. The player waits on the left and a little behind; the leader lets go,
// drops back and moves over to the tanker's right wing, where he waits in turn; then the boom is the player's. When the
// player is done too (or sends the tanker away) the leader is his neighbour again. (The usual order at a tanker: join and
// wait on the left, reform on the right.)
//
// src/refuel/ stays as it is and knows nothing of him. While it is his turn the refuelling is shown a boom that is not
// free (`stage` 'ready') and whose operator follows the leader's receptacle; and the way in, which the virtual pilot and the
// cues follow, ends at the waiting place. He sits in the tanker's own frame: nothing trembles between him and the boom.
//
//   l = createLeader(id, trip)      l.watch(dt, air)   once a frame, after everybody has flown
//   l.waits: it is his turn         l.left: he is off the boom
// He lets go once the player waits at his place on the left (or has been near it for a while: nobody has to be that exact).
import { Vector3, Quaternion } from 'three';
import { receiverFor } from '../../../refuel/receivers.js';
import { G } from './craft.js';
import { clamp } from '../../util.js';
import { $t } from '../../../i18n/index.js';

// metres from the middle of the boom's contact envelope, in the tanker's frame: +x right, +y up, +z aft
const WAIT = new Vector3(-34, -4, 34);
const WAY = [[0, 0, 0, 0], [5, 1.5, -3, 9], [11, 17, -6, 17], [18, 38, -1, 8], [26, 48, 3, -6]];      // s, x, y, z
const NEAR = 260, PLACE = 45, PATIENCE = 30, HELLO = 1.5, FREE = 9.5;      // m: he comes; m around the waiting place: he is there; s he may take for it; s from his words to letting go; s until the boom is the next one's
const ahead = new Vector3(0, 0, -1), up = new Vector3(0, 1, 0);

/** One coordinate of the smooth way between two of its points: u 0..1 of the h seconds from a to b; p, n: the points before and after. */
function along(k, u, h, p, a, b, n) {
  const ma = p ? (b[k] - p[k]) / (b[0] - p[0]) * h : 0, mb = n ? (n[k] - a[k]) / (n[0] - a[0]) * h : 0, u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * a[k] + (u3 - 2 * u2 + u) * ma + (3 * u2 - 2 * u3) * b[k] + (u3 - u2) * mb;
}
/** His place t seconds after letting go (< 0: still on the boom), with the hands of somebody who flies. */
export function placeAt(t, clock, out) {
  let i = 0;
  while (i < WAY.length - 2 && t > WAY[i + 1][0]) i++;
  const p = WAY[i - 1], a = WAY[i], b = WAY[i + 1], n = WAY[i + 2], h = b[0] - a[0], u = clamp((t - a[0]) / h, 0, 1);
  return out.set(along(1, u, h, p, a, b, n) + 0.16 * Math.sin(clock * 0.53) + 0.06 * Math.sin(clock * 1.31 + 1), along(2, u, h, p, a, b, n) + 0.13 * Math.sin(clock * 0.71 + 2), along(3, u, h, p, a, b, n) + 0.2 * Math.sin(clock * 0.37 + 4));
}

export function createLeader(id, current) {
  const port = new Vector3(), speed = new Vector3(), was = new Vector3(), next = new Vector3(), bend = new Vector3(), v = new Vector3(), side = new Vector3(), lean = new Quaternion();
  let craft = null, join = null, trip = null, boom = null, mouth = null, state = '', t = 0, clock = 0, linked = 0, close = 0;
  const l = {
    get waits() { return state === 'link' || state === 'off'; },
    get left() { return state === 'off' || state === 'right'; },
    watch(dt, air) {
      const c = air.find(id);
      if (!c) return;
      if (c !== craft) { craft = c; join = c.brain; c.brain = null; trip = null; state = 'far'; }      // (a new flight: he is up ahead, on his way to it)
      if (state === 'free' || !(dt > 0)) return;
      const T = current();
      if (T !== trip) { if (trip) return free(); if (T) take(T); }
      if (!trip) return;
      t += dt; clock += dt;
      const gone = T.range;
      if (state === 'link') {
        linked = boom.stage === 'contact' ? linked + dt : 0;
        close = gone < NEAR ? close + dt : 0;
        if ((T.port.distanceTo(v.copy(boom.contact).add(WAIT)) < PLACE || close > PATIENCE || gone < 40) && (linked > 3 || t > 40)) { state = 'off'; t = 0; }
      } else if (state === 'off') {
        if (t >= HELLO) boom.disconnect('full');
        if (t >= HELLO + FREE) {
          state = 'right'; T.unit.boom = boom; T.note = $t('Sıra sende · Ön temas noktasına'); T.noteT = 4;
          if (T.way.stage === 'join' && gone < 160 && T.port.z > boom.contact.z + 8) T.way.stage = 'pre';      // (from the waiting place straight to it)
        }
      }
      if (l.waits && gone < 600) { T.note = state === 'off' ? $t('Lider ayrılıyor · Yerinde kal') : $t('Sıra liderde · Solunda bekle'); T.noteT = 0.5; }
      sit(T);
    },
  };

  function take(T) {
    trip = T; state = 'link'; t = clock = linked = close = 0; boom = T.unit.boom; mouth = new Vector3(...receiverFor(craft.type).port);
    const step = (dt) => { boom.easy = true; boom.step(dt, port, speed); };
    T.unit.boom = new Proxy(boom, {
      get: (b, k) => (k === 'step' ? step : k === 'stage' ? (b.stage === 'stowed' ? 'stowed' : 'ready') : b[k]),
      set: (b, k, x) => { b[k] = x; return true; },
    });
    const w = T.way, update = w.update, c = boom.contact;
    w.update = (dt, p, s, b) => {
      update(dt, p, s, b);
      if (!l.waits) return;
      if (w.stage !== 'back') w.stage = 'join';
      if (p.z < 40 || p.distanceTo(c) > 330) return;      // (ahead of it or far: the usual way, below and behind)
      const d = p.distanceTo(w.point.copy(c).add(WAIT));
      w.close = clamp(d * 0.12, 1.2, 14); w.brake = 0.6; w.tight = d < 60;
    };
    craft.step = (h) => { craft.t += h; };
  }

  /** Put him where he belongs in the tanker's frame of this frame, and tell the boom where his receptacle is. */
  function sit(T) {
    const c = craft, f = T.unit.frame, e = 0.2, s = state === 'link' ? -1 : t - HELLO;
    placeAt(s - e, clock - e, was); placeAt(s + e, clock + e, next); placeAt(s, clock, port);
    speed.copy(next).sub(was).multiplyScalar(0.5 / e); bend.copy(next).add(was).addScaledVector(port, -2).multiplyScalar(1 / (e * e));
    port.add(boom.contact);
    f.pointVelocity(port, c.va); c.va.add(v.copy(speed).applyQuaternion(f.quaternion)); c.acc.copy(f.acceleration);
    c.up.copy(up).applyQuaternion(lean.setFromAxisAngle(ahead, Math.atan2(bend.x, G))).applyQuaternion(f.quaternion);      // (he leans into his way over)
    side.copy(c.va).normalize(); c.up.addScaledVector(side, -c.up.dot(side)).normalize();
    c.n = c.ng = clamp(v.copy(f.acceleration).setY(f.acceleration.y + G).length() / G, 0.8, 1.4); c.p = 0; c.throttle = 0.55; c.burner = 0; c.brake = 0;
    c.derive();
    c.pos.copy(mouth).applyQuaternion(c.quat).negate().add(f.world(port, v));
  }

  /** His own wings again. */
  function free() {
    if (trip.unit.boom !== boom) { trip.unit.boom = boom; boom.lower(false); boom.disconnect('done'); }
    delete craft.step; craft.brain = join; trip = null; state = 'free';
  }
  return l;
}
