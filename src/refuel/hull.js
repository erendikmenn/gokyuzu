// Solid tanker: the player's aircraft against the tanker's hull (capsules measured on the rig, kc135-rig.js) and its
// boom. The path between two frames is tested in the tanker's frame in steps shorter than a wing is thick, so no closing
// speed passes through it.
import { Quaternion, Vector3 } from 'three';

const STEP = 0.45;                           // m between two tests along the path
const HARD = 5;                              // m/s: a boom hit faster than this is not a scratch any more

/** Capsules of an aircraft in its model frame, from its measurements: fuselage, wing, fin. */
export function shapeOf(spec) {
  const L = spec.length ?? 16, r = (spec.fuselageRadius ?? 1.2) * 0.85, half = (spec.span ? spec.span / 2 : 1.5) - 0.3;
  const fin = Math.max(1, (spec.height ?? 4) - 1.6);
  return [
    { a: new Vector3(0, 0, -L * 0.47), b: new Vector3(0, 0, L * 0.45), r, body: true },
    { a: new Vector3(-half, 0, L * 0.09), b: new Vector3(half, 0, L * 0.09), r: 0.25 },
    { a: new Vector3(0, 0.6, L * 0.3), b: new Vector3(0, fin, L * 0.42), r: 0.2 },
  ];
}

const d1 = new Vector3(), d2 = new Vector3(), r0 = new Vector3();
/** Distance between the segments a-b and c-d. */
export function gap(a, b, c, d) {
  d1.subVectors(b, a); d2.subVectors(d, c); r0.subVectors(a, c);
  const A = d1.lengthSq(), E = d2.lengthSq(), f = d2.dot(r0), e = d1.dot(r0), k = d1.dot(d2), den = A * E - k * k;
  let s = den > 1e-9 ? Math.min(1, Math.max(0, (k * f - e * E) / den)) : 0;
  let t = (k * s + f) / E;
  if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -e / A)); } else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (k - e) / A)); }
  return Math.hypot(r0.x + d1.x * s - d2.x * t, r0.y + d1.y * s - d2.y * t, r0.z + d1.z * s - d2.z * t);
}

/**
 * hull: the rig's capsules. test(frame, view, boom, dt): 'hull' (a crash), 'boom' (a touch: it lets go), 'boom-hard' or
 * null. `clear` is the distance left to the hull while the aircraft is near it.
 */
export function createHull(hull, spec) {
  const parts = hull.map((c) => ({ a: new Vector3(...c.a), b: new Vector3(...c.b), r: c.r }));
  const shape = shapeOf(spec), now = new Vector3(), last = new Vector3(), at = new Vector3(), q = new Quaternion(), inv = new Quaternion();
  const caps = shape.map((c) => ({ a: new Vector3(), b: new Vector3(), r: c.r, body: c.body })), tubeEnd = new Vector3();
  const reach = 24 + Math.max(spec.length ?? 16, spec.span ?? 16) * 0.6;
  let known = false;
  const h = { clear: Infinity, reset() { known = false; h.clear = Infinity; }, test };
  function test(frame, view, boom, dt) {
    frame.local(view.position, now);
    h.clear = Infinity;
    if (!known) { last.copy(now); known = true; }
    const far = now.lengthSq() > reach * reach, path = last.distanceTo(now);
    // the closest the path comes to the tanker's middle
    if (far) {
      const t = path > 0 ? Math.min(1, Math.max(0, at.copy(last).negate().dot(d1.subVectors(now, last)) / (path * path))) : 0;
      if (path > 400 || at.lerpVectors(last, now, t).lengthSq() > reach * reach) { last.copy(now); return null; }
    }
    q.copy(inv.copy(frame.quaternion).invert()).multiply(view.quaternion);
    let hit = null;
    const n = Math.max(1, Math.ceil(path / STEP));
    if (boom.stowed < 1) tubeEnd.copy(boom.tip).lerp(boom.pivot, 1.2 / (boom.reach + boom.extend));
    for (let k = 1; k <= n && !hit; k++) {
      at.lerpVectors(last, now, k / n);
      if (at.lengthSq() > reach * reach) continue;
      for (let i = 0; i < shape.length; i++) { caps[i].a.copy(shape[i].a).applyQuaternion(q).add(at); caps[i].b.copy(shape[i].b).applyQuaternion(q).add(at); }
      for (const c of caps) {
        for (const p of parts) {
          const g = gap(c.a, c.b, p.a, p.b) - c.r - p.r;
          if (g < h.clear) h.clear = g;
          if (g < 0) { hit = 'hull'; break; }
        }
        if (hit) break;
        if (boom.stowed < 0.5 && !(c.body && boom.inside) && gap(c.a, c.b, boom.pivot, tubeEnd) < c.r + 0.25) hit = dt > 0 && path / dt > HARD ? 'boom-hard' : 'boom';
      }
    }
    last.copy(now);
    return hit;
  }
  return h;
}
