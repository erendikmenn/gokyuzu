// The 737-800 at night, seen from outside (../night-skin.js): which lamps shine on its skin, and the lit cabin behind its windows.
//
// 737NG FCOM vol. 2, 1.40: logo lights "on the top of each horizontal stabilizer surface to point light on both sides of the vertical
// stabilizer"; wing lights "on the fuselage and illuminate the leading edge of the wing"; red and green position lights at the wing tips, white
// ones at the aft tip of both wings; three white strobes (wing tips, tail cone); two red anticollision lights (top and bottom of the fuselage).
// The model has them all at these places but the wing lights: theirs here is an estimate, as is every power.
import * as THREE from 'three';

export const NIGHT_SKIN = {
  type: 'b737', skin: /^(fuselage|tail|nacelle|wing|stab)$/, leave: /^(lens_|glass|fd_|crew|screen)/, look: { paint: 0.75, edge: 0.6 },
  lamps: [
    { at: [2.99, 1.92, 18.68], aim: [0.1, 5.0, 18.0], power: 9, color: [1, 0.96, 0.88], front: 12 },      // logo
    { at: [2.15, -0.1, -6.9], aim: [4.4, -0.8, -3.6], power: 9, floor: -2.4, front: -6.8 },               // wing
  ],
};

/** The cabin's windows, m in the rig's frame: stations and height from the model (blender/aircraft/b737/shape.py: _WINDOWS, WIN_Z), the skin's
 *  distance from the middle measured on it (it narrows at both ends). */
const Z = [-11.34, -10.83, -10.32, -9.81, -9.30, -8.79, -8.25, -7.69, -7.13, -6.56, -5.98, -5.45, -4.90, -4.33, -3.78, -2.72, -2.21, -1.72, -1.21, -0.25, 0.38,
  0.96, 1.50, 2.03, 2.55, 3.07, 3.59, 4.12, 4.66, 5.22, 5.77, 6.34, 6.91, 7.45, 7.96, 8.48, 8.98, 9.50, 10.02, 10.53, 11.03, 11.54];
const NARROW = { '-11.34': -0.034, '-10.83': -0.015, '-10.32': -0.007, '-9.81': -0.002, 8.98: 0.003, 9.5: 0.005, 10.02: 0.003, 10.53: -0.011, 11.03: -0.032, 11.54: -0.054 };
const MID = 0.725, HALF = [0.100, 0.142], RIM = 12, side = (y) => 0.033 + Math.sqrt(3.408 - (y - 0.40) ** 2) + 0.012;      // (an arc through the measured points, 12 mm above the painted pane)

/** One mesh that glows by itself, drawn on night pages alone. A few blinds are down; each window has its own brightness (reading lights, screens). */
export function cabinWindows() {
  const at = [], color = [], index = []; let seed = 7; const pick = (n) => { seed = (seed * 16807) % 2147483647; return seed % n; };
  for (const z of Z) for (const k of [1, -1]) {
    const shut = [0, 0, 0, 0, 0, 0.3, 0.55, 1][pick(8)], level = [0.45, 0.7, 0.85, 1][pick(4)]; if (shut === 1) continue;
    const h = HALF[1] * (1 - shut), mid = MID - HALF[1] + h, n = at.length / 3;
    for (let i = 0; i <= RIM; i++) {
      const a = (i + 0.5) / RIM * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a), r = i === RIM ? 0 : (Math.abs(c) ** 3 + Math.abs(s) ** 3) ** (-1 / 3);      // (round corners; the last point is the middle)
      const y = mid + h * r * s, e = level * (0.72 + 0.28 * r * s); at.push(k * (side(y) + (NARROW[z] || 0)), y, z + HALF[0] * r * c); color.push(e, 0.80 * e, 0.52 * e);
      if (i < RIM) index.push(n + RIM, n + (k > 0 ? (i + 1) % RIM : i), n + (k > 0 ? i : (i + 1) % RIM));
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3)); g.setIndex(index);
  const o = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ name: 'cabin_glow', vertexColors: true })); o.name = 'cabin_glow'; return o;
}
