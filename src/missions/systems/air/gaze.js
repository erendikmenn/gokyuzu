// A pilot beside another aircraft looks at it: the chase and the cockpit view turn towards the one a step is about, as far as it needs to
// be inside the picture, and back when it is ahead again (src/ui/camera.js, glance()). The player's own look-around adds to it.
import { DEG, clamp, wrap180 } from '../../util.js';

const FAR = 1000, NEAR = 750, MOST = 60 * DEG, WIDE = 115 * DEG, SEAT = 75 * DEG, INSIDE = 0.6, SOFT = 0.9, FAST = 1.1;   // m, m, rad, rad, rad (from the seat: the canopy's rear frame begins 118 to 129 degrees round, half a picture further), share of the half picture, s, rad/s

/** rad to the left the view has to turn for an aircraft `ahead` and `left` m from us; back: m the camera stands behind us, half: rad. */
export function turnFor(ahead, left, back, half, most = MOST, inside = INSIDE) {
  const side = left < 0 ? -1 : 1, l = Math.abs(left), edge = half * inside, off = (y) => Math.atan2(l + back * Math.sin(y), ahead + back * Math.cos(y)) - y;
  if (off(0) <= edge) return 0;
  let a = 0, b = most;
  if (off(b) > edge) return side * most;
  for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (off(m) > edge) a = m; else b = m; }
  return side * b;
}

/** inside: how far from the middle of the picture it may stand (less where thumbs and buttons cover its sides). */
export function createGaze(rig, camera, inside = INSIDE) {
  let yaw = 0, at = null, most = MOST;
  return {
    get yaw() { return yaw; },
    /** Each frame while a step wants it seen; wide: even when it is behind our wing (their answer to a signal given from before it), or how far, rad. */
    on(craft, wide = false) { at = craft; most = wide === true ? WIDE : wide || MOST; },
    update(dt, p) {
      const c = at; at = null;
      const mode = rig.mode; let want = 0;
      if (c && c.visible && (mode === 'chase' || mode === 'cockpit')) {
        const dx = c.pos.x - p.pos.x, dz = c.pos.z - p.pos.z, d = Math.hypot(dx, dz);
        if (d < FAR && d > 5) {
          const b = wrap180(Math.atan2(dx, -dz) / DEG - p.hdg) * DEG, half = Math.atan(Math.tan((camera.fov || 60) * DEG / 2) * (camera.aspect || 1.6));
          want = turnFor(Math.cos(b) * d, -Math.sin(b) * d, mode === 'chase' ? 22 : 0, half, mode === 'cockpit' ? Math.min(most, SEAT) : most, inside) * clamp((FAR - d) / (FAR - NEAR), 0, 1);
        }
      }
      if (!yaw && !want) return;
      yaw += clamp((want - yaw) * (1 - Math.exp(-dt / SOFT)), -FAST * dt, FAST * dt);
      if (!want && Math.abs(yaw) < 0.002) yaw = 0;
      rig.glance(yaw);
    },
    clear() { at = null; if (yaw) { yaw = 0; rig.glance(0); } },
  };
}
