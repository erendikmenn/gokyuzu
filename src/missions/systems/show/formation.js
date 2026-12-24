// The player's place in a formation of four (the missing man): number three, right behind the leader. While he holds it, the
// refuelling's virtual pilot (src/refuel/assist-pilot.js) flies stick and lever to the place and the player's stick moves
// that place a few metres: he sits in the formation with any device, hands off too. Over the point he has the aircraft to
// himself. The others fly the way there and go on; the place stays empty.
import { Vector3 } from 'three';
import { createAssistPilot } from '../../../refuel/assist-pilot.js';
import { route, gentle, wing } from '../air/pilots.js';
import { DEG } from '../../util.js';
import { PLACES, beside } from './places.js';

/** def: { type, paint, path: [{ x, z }] from the start on, alt m, kt true airspeed, over: { x, z } } */
export function createFormation(def, { env, spec, flight }) {
  const pilot = createAssistPilot(spec), own = new Vector3(), fwd = new Vector3(), rgt = new Vector3(), lastR = new Vector3();
  const goal = { position: new Vector3(), velocity: new Vector3(), acceleration: new Vector3(), close: 12, brake: 1.5, tight: true };
  const out = { pitch: 0, roll: 0, yaw: 0, throttle: 0.6, brake: 0, airbrake: false };
  const f = {
    lead: null, spot: goal.position, gap: Infinity, over: false, held: true,
    reset() {
      const air = env.sys.air, p = def.path, hdg = Math.atan2(p[1].x - p[0].x, -(p[1].z - p[0].z)) / DEG;
      const put = (id, at, brain) => air.spawn({ id, type: def.type, paint: def.paint, x: at.x, y: def.alt + (at.up || 0), z: at.z, hdg, kt: def.kt, brain });
      const at = (q) => ({ ...beside(p[0], hdg, q), up: q.up });
      f.lead = put('bir', p[0], gentle(route(p.slice(1), { alt: def.alt, kt: def.kt }), { rate: 10, climb: 6, g: 1.6 }));
      put('iki', at(PLACES.two), wing(f.lead, PLACES.two)); put('dort', at(PLACES.four), wing(f.lead, PLACES.four));
      own.set(0, 0, 0); f.over = false; f.held = true; f.gap = 0; pilot.brake = false; f.fresh = true;
    },
    update(dt) {
      const L = f.lead, u = flight();
      if (!L || !u) return;
      fwd.copy(L.vel).normalize(); rgt.set(-fwd.z, 0, fwd.x).normalize();
      const p = PLACES.three;
      goal.position.copy(L.pos).addScaledVector(fwd, -p.back + own.z).addScaledVector(rgt, p.right + own.x); goal.position.y += p.up + own.y;
      goal.velocity.copy(L.vel); goal.acceleration.copy(L.acc);
      // (out here a turn adds to the leader's speed what the arm sweeps)
      if (dt > 0) { if (!f.fresh) goal.velocity.addScaledVector(lastR.sub(rgt).multiplyScalar(-1 / dt), p.right).clampLength(0, 400); lastR.copy(rgt); f.fresh = false; }
      f.gap = goal.position.distanceTo(u.position);
      if (!f.over && dt > 0 && (L.pos.x - def.over.x) * fwd.x + (L.pos.z - def.over.z) * fwd.z > -L.vel.length() * 0.6) { f.over = true; f.held = false; }
    },
    control(inp, dt) {
      const u = flight();
      if (!f.held || !f.lead || !u) return inp;
      const free = (x) => (Math.abs(x) < 0.06 ? 0 : x), ease = Math.min(1, dt * 0.7);
      own.x += (free(inp.roll) * 12 - own.x) * ease; own.y += (free(inp.pitch) * 8 - own.y) * ease;
      goal.tight = f.gap < 60; goal.close = goal.tight ? 6 : 25;
      pilot.step(dt, u, u.position, goal, out);
      return Object.assign(f.inp ||= {}, inp, out);
    },
    /** The camera under the three that fly on, the empty place in the middle of the picture. */
    seen(camera) {
      const L = f.lead; fwd.copy(L.vel).normalize(); rgt.set(-fwd.z, 0, fwd.x).normalize();
      const o = PLACES.three, at = own.copy(L.pos).addScaledVector(fwd, -o.back * 0.6).addScaledVector(rgt, o.right * 0.5);
      camera.position.copy(at).addScaledVector(fwd, 62).addScaledVector(rgt, 14); camera.position.y -= 88;
      camera.lookAt(at);
    },
  };
  return f;
}
