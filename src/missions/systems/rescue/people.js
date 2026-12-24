// The people of the rescue missions: one body of tubes over eleven bones, dressed by a list of colours and gear, moved by a
// few poses worked out from the time (no clips, no files). About 900 triangles each, one draw each.
import * as THREE from 'three';
import { workshop } from './shape.js';

const B = { hips: 0, chest: 1, head: 2, uaR: 3, faR: 4, uaL: 5, faL: 6, thR: 7, shR: 8, thL: 9, shL: 10 };
const JOINT = [[0, 0.96, 0, -1], [0, 1.14, 0, 0], [0, 1.52, 0.005, 1], [0.185, 1.43, 0, 1], [0.235, 1.15, 0, 3], [-0.185, 1.43, 0, 1], [-0.235, 1.15, 0, 5], [0.095, 0.92, 0, 0], [0.10, 0.50, 0, 7], [-0.095, 0.92, 0, 0], [-0.10, 0.50, 0, 9]];
const SKIN = '#c08a66';

/** What they wear. bulk: 1 a flight suit, 1.18 a winter coat. */
export const OUTFITS = {
  swimmer: { top: '#26415f', legs: '#1c2430', boots: '#1a1a1c', hands: SKIN, hair: '#1d1512', vest: '#ff5a10', collar: true },
  winchman: { top: '#d9480f', legs: '#d9480f', boots: '#17181a', hands: '#22262b', helmet: '#eef0f1', visor: true, straps: '#15181c', stripe: '#e9efe6' },
  operator: { top: '#4a5139', legs: '#4a5139', boots: '#17181a', hands: '#2a2e2a', helmet: '#3d4337', visor: true, straps: '#1b1f1c' },
  climber: { top: '#c81e1e', legs: '#1f2329', boots: '#3a3f46', hands: '#22262b', helmet: '#2a6fd0', bulk: 1.12, straps: '#1a1c1f' },
  pilot: { top: '#56603f', legs: '#4d5739', boots: '#17181a', hands: '#4d5739', helmet: '#d9d9d2', straps: '#23281f', collar: '#ff7a1a', gsuit: '#3f482f' },
  medic: { top: '#e8450e', legs: '#1b2a44', boots: '#17181a', hands: '#e9ecef', hat: '#1b2a44', bulk: 1.14, stripe: '#f2f4ef', pack: '#c8171d' },
  villager: { top: '#4b3a2c', legs: '#2a2d33', boots: '#1c1714', hands: '#33261d', hat: '#3a3f47', bulk: 1.2 },
  villager2: { top: '#2d4a3e', legs: '#35302c', boots: '#1c1714', hands: '#26302c', hat: '#7b2e2a', bulk: 1.2 },
  villager3: { top: '#6b2c3e', legs: '#38283a', boots: '#1c1714', hands: '#5a2636', hat: '#d8c9a8', scarf: true, bulk: 1.16 },
};

function body(o) {
  const w = workshop(), k = o.bulk || 1, H = B.hips, C = B.chest, top = o.top, legs = o.legs;
  const ring = (y, a, b, c, bone, x = 0, z = 0, sq = 0) => ({ at: [x, y, z], r: [a, b], c, bone, sq });
  // trunk
  w.tube([ring(0.83, 0.09, 0.08, legs, [H, H, 0]), ring(0.89, 0.165, 0.115, legs, [H, H, 0], 0, 0, 0.12), ring(0.97, 0.168 * k, 0.12 * k, top, [H, C, 0.1], 0, 0, 0.12), ring(1.07, 0.155 * k, 0.112 * k, top, [H, C, 0.55]), ring(1.19, 0.17 * k, 0.12 * k, top, [C, C, 0]), ring(1.31, 0.19 * k, 0.128 * k, top, [C, C, 0], 0, 0.004, 0.1), ring(1.38, 0.178 * k, 0.118 * k, top, [C, C, 0], 0, 0.006, 0.08), ring(1.43, 0.148, 0.102, top, [C, C, 0], 0, 0.008), ring(1.47, 0.10, 0.082, top, [C, C, 0], 0, 0.008), ring(1.50, 0.07, 0.068, top, [C, C, 0], 0, 0.006), ring(1.545, 0.052, 0.054, SKIN, [C, B.head, 0.7], 0, 0.002)], { seg: 12 });
  if (k > 1.13) w.tube([ring(0.76, 0.178, 0.135, top, [H, H, 0], 0, 0.004), ring(0.88, 0.182, 0.137, top, [H, H, 0]), ring(1.0, 0.176, 0.13, top, [H, C, 0.2])], { seg: 12, caps: false });
  // head: a face that is lighter than the hair, a nose, eyes
  const hair = o.hair || '#2b201a', face = (x, y, z) => ((z > 0.012 && y > 1.60) || y > 1.725 ? hair : SKIN), hd = [B.head, B.head, 0];
  w.tube([ring(1.535, 0.045, 0.05, SKIN, hd, 0, -0.006), ring(1.565, 0.058, 0.074, SKIN, hd, 0, -0.018), ring(1.60, 0.068, 0.088, face, hd, 0, -0.014), ring(1.65, 0.075, 0.097, face, hd, 0, -0.008), ring(1.70, 0.076, 0.097, face, hd, 0, -0.004), ring(1.74, 0.066, 0.086, face, hd), ring(1.768, 0.04, 0.052, face, hd)], { seg: 14 });
  w.box(0, 1.648, -0.112, 0.022, 0.042, 0.03, SKIN, { bone: hd, top: 0.5 });
  for (const s of [-1, 1]) w.box(s * 0.029, 1.674, -0.094, 0.02, 0.011, 0.02, '#1a1310', { bone: hd });
  if (o.helmet) {
    w.tube([ring(1.62, 0.098, 0.115, o.helmet, hd, 0, 0.022), ring(1.69, 0.106, 0.124, o.helmet, hd, 0, 0.008), ring(1.75, 0.098, 0.116, o.helmet, hd, 0, 0.004), ring(1.80, 0.07, 0.086, o.helmet, hd, 0, 0.004), ring(1.825, 0.03, 0.036, o.helmet, hd, 0, 0.004)], { seg: 12 });
    w.box(0, 1.652, -0.082, 0.135, 0.105, 0.072, SKIN, { bone: hd, top: 0.92 });      // (the opening)
    if (o.visor) w.box(0, 1.682, -0.128, 0.165, 0.055, 0.045, '#15191d', { bone: hd, top: 0.92 });
  } else if (o.hat) {
    w.tube([ring(1.685, 0.084, 0.106, o.hat, hd, 0, -0.002), ring(1.73, 0.083, 0.105, o.hat, hd), ring(1.775, 0.062, 0.078, o.hat, hd, 0, 0.004), ring(1.80, 0.025, 0.03, o.hat, hd, 0, 0.006)], { seg: 12 });
    if (o.scarf) w.tube([ring(1.49, 0.10, 0.10, o.hat, [C, B.head, 0.5], 0, 0.02), ring(1.57, 0.088, 0.09, o.hat, hd, 0, 0.034), ring(1.66, 0.09, 0.095, o.hat, hd, 0, 0.03), ring(1.72, 0.088, 0.106, o.hat, hd, 0, 0.006)], { seg: 12, caps: false });
  }
  // arms and legs
  for (const s of [1, -1]) {
    const ua = s > 0 ? B.uaR : B.uaL, fa = s > 0 ? B.faR : B.faL, th = s > 0 ? B.thR : B.thL, sh = s > 0 ? B.shR : B.shL, a = (k - 1) * 0.6 + 1;
    w.tube([ring(1.462, 0.030, 0.036, top, [C, ua, 0.4], s * 0.142), ring(1.435, 0.056 * a, 0.060 * a, top, [ua, C, 0.4], s * 0.172), ring(1.40, 0.062 * a, 0.066 * a, top, [ua, C, 0.2], s * 0.188), ring(1.36, 0.058 * a, 0.062 * a, top, [ua, ua, 0], s * 0.202), ring(1.24, 0.050 * a, 0.054 * a, top, [ua, ua, 0], s * 0.221), ring(1.15, 0.046 * a, 0.05 * a, top, [ua, fa, 0.5], s * 0.235), ring(1.06, 0.047 * a, 0.049 * a, top, [fa, fa, 0], s * 0.243), ring(0.93, 0.037 * a, 0.038 * a, top, [fa, fa, 0], s * 0.253), ring(0.905, 0.030, 0.034, o.hands, [fa, fa, 0], s * 0.255), ring(0.86, 0.026, 0.046, o.hands, [fa, fa, 0], s * 0.257, -0.006), ring(0.80, 0.020, 0.038, o.hands, [fa, fa, 0], s * 0.255, -0.012), ring(0.765, 0.012, 0.022, o.hands, [fa, fa, 0], s * 0.253, -0.014)], { seg: 8 });
    const L = o.gsuit || legs;
    w.tube([ring(0.95, 0.062, 0.07, legs, [H, th, 0.4], s * 0.082), ring(0.88, 0.088, 0.10, legs, [th, H, 0.35], s * 0.09), ring(0.76, 0.081, 0.093, legs, [th, th, 0], s * 0.095), ring(0.61, 0.066, 0.077, L, [th, th, 0], s * 0.098), ring(0.50, 0.057, 0.065, L, [th, sh, 0.5], s * 0.10), ring(0.38, 0.057, 0.066, L, [sh, sh, 0], s * 0.101, 0.01), ring(0.24, 0.048, 0.055, L, [sh, sh, 0], s * 0.102, 0.008), ring(0.23, 0.050, 0.058, o.boots, [sh, sh, 0], s * 0.102, 0.006), ring(0.10, 0.046, 0.056, o.boots, [sh, sh, 0], s * 0.102, 0.004)], { seg: 9 });
    w.tube([ring(0.055, 0.042, 0.052, o.boots, [sh, sh, 0], s * 0.102, 0.075), ring(0.06, 0.047, 0.060, o.boots, [sh, sh, 0], s * 0.103, 0.0, 0.25), ring(0.045, 0.050, 0.045, o.boots, [sh, sh, 0], s * 0.106, -0.10, 0.3), ring(0.034, 0.038, 0.034, o.boots, [sh, sh, 0], s * 0.107, -0.17, 0.3)], { seg: 8, axis: 'z' });
  }
  // what they carry
  const ch = [C, C, 0], band = (y, e, c, h = 0.05) => w.tube([ring(y, 0.185 * k + e, 0.128 * k + e, c, ch, 0, 0.004, 0.1), ring(y + h, 0.187 * k + e, 0.128 * k + e, c, ch, 0, 0.004, 0.1)], { seg: 12, caps: false });
  if (o.vest) w.tube([ring(1.08, 0.18, 0.14, o.vest, ch), ring(1.12, 0.205, 0.165, o.vest, ch), ring(1.28, 0.21, 0.172, o.vest, ch), ring(1.285, 0.212, 0.174, '#eef2ee', ch), ring(1.32, 0.212, 0.174, '#eef2ee', ch), ring(1.325, 0.21, 0.17, o.vest, ch), ring(1.41, 0.19, 0.155, o.vest, ch), ring(1.46, 0.13, 0.125, o.vest, ch)], { seg: 12 });
  if (o.collar) w.tube([ring(1.44, 0.135, 0.13, typeof o.collar === 'string' ? o.collar : o.vest, ch), ring(1.49, 0.128, 0.128, typeof o.collar === 'string' ? o.collar : o.vest, ch), ring(1.55, 0.105, 0.11, typeof o.collar === 'string' ? o.collar : o.vest, [C, B.head, 0.4], 0, 0.012)], { seg: 12, caps: false });
  if (o.stripe) { band(1.20, 0.006, o.stripe); }
  if (o.straps) { for (const s of [-1, 1]) w.box(s * 0.085, 1.27, -0.127 * k - 0.004, 0.045, 0.32, 0.02, o.straps, { bone: ch }); w.box(0, 1.19, -0.128 * k - 0.004, 0.24, 0.05, 0.022, o.straps, { bone: ch }); w.tube([ring(0.955, 0.177 * k, 0.128 * k, o.straps, [H, H, 0]), ring(1.0, 0.176 * k, 0.127 * k, o.straps, [H, H, 0])], { seg: 12, caps: false }); }
  if (o.pack) { w.box(0, 1.25, 0.21 * k, 0.30, 0.44, 0.19, o.pack, { bone: ch, top: 0.85 }); w.box(0, 1.17, 0.31 * k, 0.22, 0.2, 0.05, '#26292d', { bone: ch }); }
  return w.build({ skin: true });
}

const geos = new Map();
export const bodyOf = (name) => { let g = geos.get(name); if (!g) geos.set(name, g = body(OUTFITS[name])); return g; };

/** One of them. `at`: the group to put him in the world with (feet at its origin, looks along -z). */
export function createPerson(name, material) {
  const bones = JOINT.map(([x, y, z, p]) => { const b = new THREE.Bone(), q = p < 0 ? [0, 0, 0] : JOINT[p]; b.position.set(x - q[0], y - q[1], z - q[2]); return b; });
  JOINT.forEach((j, i) => { if (j[3] >= 0) bones[j[3]].add(bones[i]); });
  bones[0].updateMatrixWorld(true);
  const mesh = new THREE.SkinnedMesh(bodyOf(name), material);
  // (the bones stay in the body's own space: a thousand kilometres from the map's origin world matrices have steps of 12 cm)
  mesh.bindMode = THREE.DetachedBindMode; mesh.bind(new THREE.Skeleton(bones), new THREE.Matrix4());
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.7); mesh.name = `rescue_${name}`; mesh.castShadow = true;
  const R = (i, x, y = 0, z = 0) => bones[i].rotation.set(x, y, z), hips = JOINT[0][1];
  const seed = (name.length * 1.7) % 3;
  let phase = seed;
  return {
    at: mesh, bones,
    /** t: a clock that runs on; k: how hard (0..1; 'lie': from sitting to stretched out, whoever calls turns him on his back); low: how far he bends under the blades (0..1: 25 degrees) */
    pose(what, t, k = 1, low = 0) {
      const s = Math.sin(t * 1.6 + seed), h = bones[0]; h.position.set(0, hips, 0); h.rotation.set(0, 0, 0);
      R(1, -0.02, 0, 0); R(2, 0.02 * s, 0.05 * s, 0); R(3, 0.05, 0, -0.07); R(4, 0.24); R(5, 0.05, 0, 0.07); R(6, 0.24); R(7, 0, 0, 0.03); R(8, -0.03); R(9, 0, 0, -0.03); R(10, -0.03);
      const swing = Math.sin(t * 7.2);
      switch (what) {
        case 'wave': R(1, 0.05); R(2, 0.32); R(3, 0.1, 0, 2.55 + 0.35 * swing); R(4, 0, 0, 0.25 + 0.3 * swing); R(5, 0.1, 0, -2.55 - 0.35 * swing); R(6, 0, 0, -0.25 - 0.3 * swing); break;
        case 'hail': R(2, 0.3); R(3, 0.1, 0, 2.7 + 0.3 * swing); R(4, 0, 0, 0.2 + 0.35 * swing); break;
        case 'walk': case 'carry': case 'run': {
          const run = what === 'run', A = run ? 0.82 : 0.42; phase = t;
          const c = Math.sin(phase), d = Math.cos(phase), lift = (q) => (run ? 0.35 + 1.15 * Math.max(0, q) : 0.12 + 0.75 * Math.max(0, q));
          h.position.y = hips - 0.015 + (run ? 0.045 : 0.02) * Math.abs(d); h.rotation.set(0, 0.10 * c, 0); R(1, (run ? -0.26 : -0.07) - 0.40 * low, -0.16 * c); R(2, 0.02 * s + 0.24 * low, 0.05 * s); h.position.y -= 0.05 * low; h.rotation.x = -0.06 * low;
          R(7, A * c + (run ? 0.18 : 0), 0, 0.02); R(8, -lift(d)); R(9, -A * c + (run ? 0.18 : 0), 0, -0.02); R(10, -lift(-d));
          if (what === 'carry') { R(3, 0.12 * k + 0.44 * low, 0, 0.05); R(4, 0.12); R(5, 0.12 * k + 0.44 * low, 0, -0.05); R(6, 0.12); } else { R(3, -A * 0.9 * c, 0, -0.03); R(4, run ? 1.45 : 0.3); R(5, A * 0.9 * c, 0, 0.03); R(6, run ? 1.45 : 0.3); }
          break;
        }
        case 'sling': R(1, 0.10 + 0.04 * s); R(2, -0.12); R(3, 0.75, 0, 0.12); R(4, 1.35, 0, -0.35); R(5, 0.75, 0, -0.12); R(6, 1.35, 0, 0.35); R(7, 0.42 + 0.06 * s, 0, 0.05); R(8, -0.62); R(9, 0.30 - 0.06 * s, 0, -0.05); R(10, -0.5); break;
        case 'winch': R(1, 0.04); R(2, -0.18 + 0.1 * s); R(3, 2.75, 0, -0.10); R(4, 0.25); R(5, 0.55, 0, -0.35); R(6, 0.8, 0, 0.3); R(7, 0.25 + 0.05 * s, 0, 0.08); R(8, -0.35); R(9, 0.12, 0, -0.10); R(10, -0.22); break;
        case 'work': h.position.y = hips - 0.44; R(1, -0.38 + 0.05 * s); R(2, -0.25); R(3, 0.95 + 0.18 * Math.sin(t * 2.3), 0, 0.05); R(4, 0.55 + 0.2 * Math.sin(t * 2.9)); R(5, 0.9 + 0.2 * Math.sin(t * 2.6 + 1), 0, -0.05); R(6, 0.6); R(7, 1.45, 0, 0.06); R(8, -1.5); R(9, -0.12, 0, -0.06); R(10, -1.42); break;
        case 'lean': h.position.set(0, hips - 0.40, 0); R(1, -0.62 + 0.03 * s); R(2, -0.10); R(3, 0.9, 0, 0.35); R(4, 0.3); R(5, 1.5, 0, -0.75); R(6, 0.35); R(7, 1.35, 0, 0.12); R(8, -1.45); R(9, -0.1, 0, -0.05); R(10, -1.45); break;
        case 'sit': h.position.y = 0.22; R(1, 0.12 + 0.03 * s); R(3, 0.35, 0, 0.35); R(4, 0.5); R(5, 0.35, 0, -0.35); R(6, 0.5); R(7, 1.42, 0, 0.12); R(8, -0.35); R(9, 1.42, 0, -0.12); R(10, -0.5); break;
        case 'sitwave': h.position.y = 0.22; R(1, 0.06 + 0.05 * swing); R(2, 0.35); R(3, 0.1, 0, 2.5 + 0.4 * swing); R(4, 0, 0, 0.2 + 0.35 * swing); R(5, 0.3, 0, -0.5); R(6, 0.4); R(7, 1.42, 0, 0.12); R(8, -0.35); R(9, 1.42, 0, -0.12); R(10, -0.5); break;
        case 'crouch': h.position.y = hips - 0.34; h.position.z = 0.1; R(1, -0.55); R(2, 0.2); R(3, 1.6, 0, 0.2); R(4, 1.7, 0, -0.3); R(5, 1.6, 0, -0.2); R(6, 1.7, 0, 0.3); R(7, 1.05, 0, 0.08); R(8, -1.35); R(9, 0.85, 0, -0.08); R(10, -1.2); break;
        case 'lie': h.position.y = 0.22 + (hips - 0.22) * k; R(7, 1.42 * (1 - k), 0, 0.12 - 0.09 * k); R(8, -0.35 * (1 - k)); R(9, 1.42 * (1 - k), 0, 0.09 * k - 0.12); R(10, -0.5 * (1 - k)); R(1, 0.12 * (1 - k)); R(3, 0.25, 0, 0.10); R(4, 0.75, 0, -0.35); R(5, 0.25, 0, -0.10); R(6, 0.75, 0, 0.35); R(2, 0.05 * s, 0.1 * s); break;
        default: h.position.y += 0.004 * s; R(1, -0.02 + 0.012 * s);
      }
      h.updateMatrixWorld(true);
    },
    /** One stride of a walk is 1.45 m, of a run 2.7 m: the clock for pose() from the way gone. */
    stride(m, run) { return m / (run ? 2.7 : 1.45) * Math.PI * 2 + seed; },
  };
}
