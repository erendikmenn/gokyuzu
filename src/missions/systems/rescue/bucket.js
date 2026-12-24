// The orange water bucket on the belly hook: how it hangs, swings, dips and fills (no picture: view.js). Numbers:
//   2,500 l: the army's S-70 goes to forest fires with a bucket of 2.5 t on its hook (news pictures and reports)
//   about 6 m from the hook to its bottom, lines and shell, the size of the makers' buckets of that class (estimate); no long line between
//   it hangs back by its drag: full it hardly moves at 70 kt, empty it trails far behind
import { clamp } from '../../util.js';

export const HOOK = { y: -1.0, z: 0.1 };                                                   // under the belly, in the aircraft's axes from its centre of gravity
export const BUCKET = { kg: 110, head: 0.25, lines: 4.65, shell: 1.3, radius: 0.86 };
export const LENGTH = BUCKET.head + BUCKET.lines + BUCKET.shell;                             // hook to bottom
export const REACH = LENGTH - HOOK.y;                                                       // m from the centre of gravity down to its bottom
const G = 9.81, DRAG = 1.27, MOST = 5.0;                                                    // 1/2 rho Cd A (kg/m); the drag's pull stays under 30 degrees

export function createBucket() {
  const b = {
    x: 0, z: 0, vx: 0, vz: 0,                                                              // where it hangs, m from right under the hook (world)
    sub: 0,                                                                                // share of the shell under the water
    reset(vx = 0, vz = 0, litres = 0) { b.vx = b.vz = 0; b.sub = 0; pull(vx, vz, litres); b.x = b.ax * LENGTH / G; b.z = b.az * LENGTH / G; },
    ax: 0, az: 0,
    /** y: height of the centre of gravity over the water (null over land); vx, vz: the helicopter's speed; ax, az: how it speeds up. */
    update(dt, y, vx, vz, ax, az, litres) {
      b.sub = y == null ? 0 : clamp((REACH - y) / BUCKET.shell, 0, 1);
      for (let left = Math.min(dt, 0.1); left > 1e-5; left -= 1 / 60) {
        const h = Math.min(left, 1 / 60); pull(vx, vz, litres);
        const damp = 0.42 + 2.4 * b.sub;
        if (b.sub > 0) { b.ax -= clamp(vx * 1.6, -4, 4) * b.sub; b.az -= clamp(vz * 1.6, -4, 4) * b.sub; }      // (the water holds it back)
        b.vx += (b.ax - clamp(ax, -6, 6) - G / LENGTH * b.x - damp * b.vx) * h; b.vz += (b.az - clamp(az, -6, 6) - G / LENGTH * b.z - damp * b.vz) * h;
        b.x += b.vx * h; b.z += b.vz * h;
      }
      const d = Math.hypot(b.x, b.z), most = LENGTH * 0.62; if (d > most) { b.x *= most / d; b.z *= most / d; b.vx *= 0.5; b.vz *= 0.5; }
    },
  };
  function pull(vx, vz, litres) { const v = Math.hypot(vx, vz), a = Math.min(MOST, DRAG * v * v / (BUCKET.kg + litres)), k = v > 0.1 ? a / v : 0; b.ax = -vx * k; b.az = -vz * k; }
  return b;
}
