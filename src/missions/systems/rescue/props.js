// The things of the rescue missions: raft, parachute, stretcher, hoist, water bucket, village houses.
// Built from code (shape.js), coloured at the vertices; everything shares one or two materials.
import * as THREE from 'three';
import { workshop } from './shape.js';
import { rng } from '../../util.js';
import { BUCKET } from './bucket.js';

const M4 = () => new THREE.Matrix4();
const rot = (x, y, z, px = 0, py = 0, pz = 0) => M4().makeRotationFromEuler(new THREE.Euler(x, y, z)).setPosition(px, py, pz);
/** Snow on roofs and banks: as white as the snow of the ground under the sun (terrain-material.js SNOW_GAIN). */
export const SNOW = [1.02, 1.10, 1.24];
export const materials = (snow = false) => {
  const body = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 }), cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
  if (!snow) return { body, cloth };
  // snow all round: what stands in it gets the light it throws back, a wall half of it, what faces down all of it (bounce: snowLight() in fx.js)
  const bounce = { value: new THREE.Vector3() };
  for (const m of [body, cloth]) {
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uBounce = bounce;
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uBounce;')
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse += diffuseColor.rgb * uBounce * (0.5 - 0.5 * dot(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));');
    };
    m.customProgramCacheKey = () => 'rescue-snowlit';
  }
  return { body, cloth, bounce };
};
/** Cloth that stands in the wind (tent, parachute): uBlow = how far it is pushed over (m for a metre of height, in its own axes), how hard it flaps, time. */
export function windCloth() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, side: THREE.DoubleSide }), U = m.userData.uBlow = { value: new THREE.Vector4() };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uBlow = U;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 uBlow; attribute float aSoft;').replace('#include <begin_vertex>', /* glsl */`#include <begin_vertex>
      { float hh = max(position.y - 0.15, 0.0) * aSoft, f = sin(uBlow.w * 7.3 + position.x * 2.1 + position.z * 1.7) + 0.6 * sin(uBlow.w * 11.9 - position.x * 3.7 + position.z * 2.9);
        transformed.xz += uBlow.xy * hh * (1.0 + 0.45 * f); transformed.y += uBlow.z * hh * 0.16 * f; }`);
  };
  m.customProgramCacheKey = () => 'rescue-wind-cloth';
  return m;
}
/** aSoft: what of it is cloth (1) and what stands still (0). */
const soft = (g, of = () => 1) => { const p = g.attributes.position; g.setAttribute('aSoft', new THREE.Float32BufferAttribute(Array.from({ length: p.count }, (_, i) => of(p.getX(i), p.getY(i), p.getZ(i))), 1)); return g; };
/** Faces that meet smooth into each other where their colours are the same. */
function soften(g) {
  const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color, at = new Map();
  const key = (i) => `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)},${c.getX(i).toFixed(2)},${c.getY(i).toFixed(2)}`;
  for (let i = 0; i < p.count; i++) { const k = key(i), s = at.get(k) || at.set(k, new THREE.Vector3()).get(k); s.x += n.getX(i); s.y += n.getY(i); s.z += n.getZ(i); }
  for (let i = 0; i < p.count; i++) { const s = at.get(key(i)), l = s.length() || 1; n.setXYZ(i, s.x / l, s.y / l, s.z / l); }
  return g;
}
/** A ring of tube in the ground plane (an eight-sided raft tube). */
function torus(w, R, r, y, c, n = 16, m = 8, sz = 1, a0 = 0) {
  for (let i = 0; i < n; i++) {
    const a = a0 + i / n * 6.2832, b = a0 + (i + 1) / n * 6.2832, p = [];
    for (const q of [a, b]) for (let j = 0; j < m; j++) { const t = j / m * 6.2832; p.push([Math.cos(q) * (R + r * Math.cos(t)), y + r * Math.sin(t), Math.sin(q) * (R + r * Math.cos(t)) * sz]); }
    for (let j = 0; j < m; j++) { const k = (j + 1) % m; w.poly([p[j], p[k], p[m + k], p[m + j]], c); }
  }
}

/** A boat's liferaft for six under its tent, eight-sided, 2.8 m across: the door looks along -z. The waterline is at y = 0. */
export function raftGeometry() {
  const w = workshop(), N = 8, at = (i, R, y) => { const a = (i + 0.5) / N * 6.2832 - Math.PI / 2; return [Math.cos(a) * R, y, Math.sin(a) * R]; };
  torus(w, 1.2, 0.2, 0.12, '#ff5a0c', N, 8, 1, 0.5 / N * 6.2832); torus(w, 1.2, 0.17, 0.44, '#1d2126', N, 8, 1, 0.5 / N * 6.2832);
  const floor = []; for (let i = N; i > 0; i--) floor.push(at(i, 1.15, 0.08)); w.poly(floor, '#2b3138');
  // the tent: seven sides down to the tube, the eighth one is the door with its flap rolled up; both faces of the cloth
  const top = [0, 1.42, 0.05], both = (p, c, d) => w.poly(p, c).poly([...p].reverse(), d);
  for (let i = 0; i < N - 1; i++) both([at(i, 1.24, 0.56), at(i, 0.78, 1.12), at(i + 1, 0.78, 1.12), at(i + 1, 1.24, 0.56)], i % 2 ? '#ff6a10' : '#f75c08', '#b9470c');
  for (let i = 0; i < N; i++) both([at(i, 0.78, 1.12), top, at(i + 1, 0.78, 1.12)], i % 2 ? '#ff7a1c' : '#ff6a10', '#b9470c');
  const l = at(N - 1, 0.80, 1.09), r = at(N, 0.80, 1.09); w.box(0, l[1], (l[2] + r[2]) / 2 - 0.03, 0.62, 0.09, 0.09, '#d84f08');
  // reflecting tape sewn on every other side, and the grab line that hangs in loops round the tube
  for (let i = 0; i < N - 1; i += 2) { const A = at(i, 1.24, 0.56), B = at(i, 0.78, 1.12), C = at(i + 1, 0.78, 1.12), D = at(i + 1, 1.24, 0.56), q = (u, v) => [0, 1, 2].map((k) => ((A[k] * (1 - v) + B[k] * v) * (1 - u) + (D[k] * (1 - v) + C[k] * v) * u) * (k === 1 ? 1 : 1.008) + (k === 1 ? 0.008 : 0)); w.poly([q(0.28, 0.52), q(0.28, 0.61), q(0.72, 0.61), q(0.72, 0.52)], '#dfe6e2'); }
  for (let i = 0; i < N; i++) for (let j = 0; j < 4; j++) { const p = (k) => { const u = k / 4, a = at(i, 1.42, 0), b = at(i + 1, 1.42, 0); return [a[0] * (1 - u) + b[0] * u, 0.42 - 0.5 * u * (1 - u), a[2] * (1 - u) + b[2] * u]; }, a = p(j), b = p(j + 1), t = 0.014; both([[a[0], a[1] - t, a[2]], [b[0], b[1] - t, b[2]], [b[0], b[1] + t, b[2]], [a[0], a[1] + t, a[2]]], '#e9e2cc', '#e9e2cc'); }
  w.box(0, 1.47, 0.05, 0.07, 0.1, 0.07, '#f4f6f0');
  return w.build();
}
/** Dye marker on the water round the raft: a flat stain. */
export function dyeGeometry() { return new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2); }

/** A parachute canopy lying on the ground, half filled by the wind: twenty-eight gores that bulge between their seams, seven of a colour, the skirt drawn in at every line; lines to the harness. */
export function chuteGeometry() {
  const w = workshop(), n = 56, m = 8, C = [['#e06a1c', '#cf5c13'], ['#ebe7da', '#d6d1c1'], ['#5f6b45', '#525e3a'], ['#c2a473', '#b09262']], P = [];
  for (let j = 0; j <= m; j++) {
    const row = [];
    for (let i = 0; i < n; i++) {
      const a = i / n * 6.2832, q = j / m, puff = i % 2 ? Math.sin(q * 2.4 + 0.2) : -0.35 * q, fold = 0.07 * Math.sin(a * 5 + q * 7) + 0.05 * Math.sin(a * 9 - q * 11), R = 3.6 * Math.sin(q * 1.5) * (1 + 0.035 * puff - (i % 2 ? 0 : 0.03) * q), lift = Math.max(0, Math.cos(a - 0.6));
      row.push([Math.cos(a) * R * 1.05, 1.55 * Math.cos(q * 1.55) * (0.25 + 0.75 * lift) + 0.13 + 0.13 * puff + (0.09 + fold) * q, Math.sin(a) * R * 0.9]);
    }
    P.push(row);
  }
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const k = (i + 1) % n; w.poly([P[j][i], P[j][k], P[j + 1][k], P[j + 1][i]], C[Math.floor(i / 14)][(i >> 1) & 1]); }
  for (let i = 0; i < n; i += 4) { const a = P[m][i]; w.poly([a, [a[0] + 0.02, a[1] + 0.02, a[2]], [7.2, 0.15, 1.2]], '#d8d6cc'); }
  return soft(soften(w.build()));
}
/** The soft dark spot under somebody who stands or sits: where no shadow is drawn (far off, phones) he still stands on the ground; beside his real shadow it is small, only where he touches it. */
export function footShade(car = false) {
  const N = 32, px = new Uint8Array(N * N * 4), side = (q) => { const t = Math.min(1, Math.max(0, (1 - Math.abs(q)) * 2.4)); return t * t * (3 - 2 * t); };      // (car: even under all of it, soft along its four sides)
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const x = (i + 0.5) / N * 2 - 1, y = (j + 0.5) / N * 2 - 1, d = Math.min(1, Math.hypot(x, y)); px[(i * N + j) * 4 + 3] = 255 * (car ? 0.72 * side(x) * side(y) : 0.62 * (1 - d * d) ** 2); }
  const map = new THREE.DataTexture(px, N, N); map.magFilter = map.minFilter = THREE.LinearFilter; map.needsUpdate = true;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(car ? 3 : 1.5, car ? 6.9 : 1.3).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map, color: 0x0a1018, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  m.name = 'foot_shade'; m.renderOrder = 2; return m;
}

/** The stretcher (2 m); `full`: with its blankets and the patient, whose head is modelled with it. Handles along z. */
export function stretcherGeometry(full = true) {
  const w = workshop();
  for (const s of [-1, 1]) w.box(s * 0.26, 0, 0, 0.04, 0.04, 2.5, '#b9bec2');
  w.box(0, 0.0, 0, 0.5, 0.03, 1.9, '#d9601a');
  if (!full) { w.box(0, 0.06, 0.55, 0.42, 0.1, 0.34, '#a33a2c'); return w.build(); }   // (the blanket, folded)
  const R = (z, a, b, c, y = 0.13) => ({ at: [0, y, z], r: [a, b], c });
  w.tube([R(0.86, 0.13, 0.11, '#a33a2c'), R(0.7, 0.19, 0.13, '#a33a2c'), R(0.2, 0.21, 0.14, '#a33a2c'), R(-0.35, 0.235, 0.15, '#a33a2c'), R(-0.56, 0.20, 0.12, '#d8dadb'), R(-0.62, 0.08, 0.07, '#d8dadb')], { seg: 10, axis: 'z' });
  w.tube([R(-0.62, 0.05, 0.05, '#c08a66', 0.14), R(-0.70, 0.075, 0.085, '#c08a66', 0.14), R(-0.80, 0.08, 0.095, '#c08a66', 0.14), R(-0.86, 0.08, 0.095, '#3b3b46', 0.14), R(-0.93, 0.04, 0.05, '#3b3b46', 0.14)], { seg: 10, axis: 'z' });
  w.box(0, 0.05, -0.80, 0.36, 0.07, 0.3, '#eceff0');
  for (const z of [-0.2, 0.45]) w.box(0, 0.15, z, 0.47, 0.29, 0.06, '#20262c', { top: 0.6 });
  return w.build();
}

/** The four straps from the hook to the ends of the stretcher under it; the hook is a little to the side, where the winchman hangs. */
export function bridleGeometry(h = 1.05, side = 0.42) {
  const w = workshop(), t = 0.012;
  for (const x of [-0.26, 0.26]) for (const z of [-0.95, 0.95]) { const a = side + x * 0.06, b = z * 0.02; w.poly([[a - t, h, b], [a + t, h, b], [x + t, 0.02, z], [x - t, 0.02, z]], '#d9a01a').poly([[a, h, b - t], [a, h, b + t], [x, 0.02, z + t], [x, 0.02, z - t]], '#d9a01a'); }
  return w.build();
}

/** The hoist over the right cabin door, in the aircraft's axes from its centre of gravity (winch.js HOIST: where the cable leaves). */
export function hoistGeometry(H) {
  const w = workshop(), y = H.y + 0.12;
  w.box(1.05, y + 0.02, H.z, 0.5, 0.09, 0.12, '#4a5139'); w.box((1.2 + H.x) / 2, y, H.z, H.x - 1.0, 0.07, 0.09, '#4a5139');
  w.box(0.98, y - 0.16, H.z, 0.10, 0.34, 0.16, '#3d4337');
  w.tube([{ at: [H.x - 0.02, y - 0.02, H.z + 0.20], r: [0.115, 0.115], c: '#2f342c' }, { at: [H.x - 0.02, y - 0.02, H.z - 0.20], r: [0.115, 0.115], c: '#2f342c' }], { seg: 12, axis: 'z' });
  w.box(H.x, y - 0.11, H.z, 0.09, 0.10, 0.09, '#15181a');
  return w.build();
}
/** The hook with its weight and the rescue sling, hanging from its own origin. */
export function hookGeometry() {
  const w = workshop(), R = (y, r, c) => ({ at: [0, y, 0], r: [r, r], c });
  w.tube([R(-0.02, 0.02, '#1c1f21'), R(-0.05, 0.055, '#d33a12'), R(-0.17, 0.055, '#d33a12'), R(-0.21, 0.02, '#1c1f21')], { seg: 8 });
  w.box(0, -0.27, 0, 0.03, 0.12, 0.06, '#9aa0a3');
  return w.build();
}

/** The orange water bucket (bucket.js), from its rim (y = 0) down: cloth over battens, open at the top, the valve's sleeve at its foot. */
export function bucketGeometry(B = BUCKET) {
  const w = workshop(), n = 18, C = ['#ee6a14', '#e55f0f'], R = [[0, 0.93], [-0.10, 0.965], [-0.55, 1.0], [-0.95, 0.97], [-1.12, 0.82], [-1.17, 0.34]].map(([y, r]) => [y, r * B.radius]);
  const at = (i, r, y) => { const a = i / n * 6.2832; return [Math.cos(a) * r, y, Math.sin(a) * r]; };
  for (let k = 0; k + 1 < R.length; k++) for (let i = 0; i < n; i++) { const [y0, r0] = R[k], [y1, r1] = R[k + 1]; w.poly([at(i, r0, y0), at(i + 1, r0, y0), at(i + 1, r1, y1), at(i, r1, y1)], k === 0 ? '#2b2f33' : k === 4 ? '#b9480c' : C[i % 2]); }
  for (let i = 0; i < n; i += 3) { const a = i / n * 6.2832; w.box(0, 0, 0, 0.035, 1.0, 0.05, '#23282c', { m: rot(0, -a, 0, Math.cos(a) * B.radius * 1.005, -0.6, Math.sin(a) * B.radius * 1.005) }); }      // (battens)
  w.tube([{ at: [0, -1.16, 0], r: [0.30, 0.30], c: '#22272b' }, { at: [0, -B.shell, 0], r: [0.24, 0.24], c: '#22272b' }], { seg: 12 });
  return w.build();
}
/** Its lines from the hook (y = 0) to the rim (y = -1, the length is the view's), and the head with the valve's motor. */
export function linesGeometry(B = BUCKET) {
  const w = workshop(), n = 9, h = B.head / (B.head + B.lines), t = 0.013;
  w.tube([{ at: [0, 0, 0], r: [0.05, 0.05], c: '#8e9498' }, { at: [0, -h * 0.3, 0], r: [0.05, 0.05], c: '#8e9498' }, { at: [0, -h * 0.32, 0], r: [0.16, 0.13], c: '#d7a21a' }, { at: [0, -h, 0], r: [0.16, 0.13], c: '#d7a21a' }], { seg: 10 });
  for (let i = 0; i < n; i++) {
    const a = i / n * 6.2832, x = Math.cos(a), z = Math.sin(a), p = [x * 0.13, -h, z * 0.11], q = [x * B.radius * 0.94, -1, z * B.radius * 0.94];
    w.poly([[p[0] - z * t, p[1], p[2] + x * t], [p[0] + z * t, p[1], p[2] - x * t], [q[0] + z * t, q[1], q[2] - x * t], [q[0] - z * t, q[1], q[2] + x * t]], '#1d2124');
    w.poly([[p[0] - x * t, p[1], p[2] - z * t], [p[0] + x * t, p[1], p[2] + z * t], [q[0] + x * t, q[1], q[2] + z * t], [q[0] - x * t, q[1], q[2] - z * t]], '#1d2124');
  }
  w.poly([[0, -h, 0.02], [0, -h, -0.02], [0, -1.16, -0.02], [0, -1.16, 0.02]], '#23282c');                                 // (the cord to the valve)
  return w.build();
}

/** Where a house's chimney ends, in the house's own axes. */
export const stackOf = (kind) => { const sx = [9.5, 8, 12][kind], sz = [7, 7.5, 6.5][kind], h = [2.9, 3.1, 2.7][kind]; return [sx * 0.3, h + (kind === 1 ? 2.8 : 1.8), sz * 0.12]; };
/** Village houses of the high east: stone or whitewashed walls, flat earth roofs or tin gables, all under snow. Unit: metres. */
export function houseGeometry(kind) {
  const w = workshop(), snow = SNOW, wall = ['#a39a8c', '#c9bfae', '#8d7f6d'][kind], sx = [9.5, 8, 12][kind], sz = [7, 7.5, 6.5][kind], h = [2.9, 3.1, 2.7][kind];
  w.box(0, h / 2 - 1.2, 0, sx, h + 2.4, sz, wall);                                          // (its foot goes 2.4 m into the slope)
  if (kind === 1) {
    const H = h + 1.9, e = 0.45, X = sx / 2 + e, Z = sz / 2 + e;
    w.poly([[-X, h, -Z], [-X, H, 0], [X, H, 0], [X, h, -Z]], snow).poly([[-X, H, 0], [-X, h, Z], [X, h, Z], [X, H, 0]], snow);
    w.poly([[-X, h - 0.05, -Z], [-X, h - 0.05, Z], [-X, H - 0.05, 0]], wall).poly([[X, h - 0.05, Z], [X, h - 0.05, -Z], [X, H - 0.05, 0]], wall);
    for (const s of [-1, 1]) w.box(0, h - 0.06, s * Z, sx + 2 * e, 0.16, 0.08, '#7c3d2e');
  } else { w.box(0, h + 0.10, 0, sx + 0.7, 0.22, sz + 0.7, '#6b5c4a'); w.box(0, h + 0.40, 0, sx + 0.6, 0.42, sz + 0.6, snow, { top: 0.93, topz: 0.92 }); }
  w.box(sx * 0.3, h + (kind === 1 ? 1.9 : 0.9), sz * 0.12, 0.5, 1.5, 0.5, '#6f6457'); w.box(sx * 0.3, h + (kind === 1 ? 2.72 : 1.72), sz * 0.12, 0.6, 0.16, 0.6, snow);
  for (const s of [-1, 1]) for (const q of [-0.3, 0.05, 0.32]) if (!(s < 0 && q === 0.05)) { w.box(sx * q, h * 0.52, s * (sz / 2 + 0.012), 0.95, 0.95, 0.05, '#1c2126'); w.box(sx * q, h * 0.52 - 0.54, s * (sz / 2 + 0.05), 1.15, 0.1, 0.14, snow); }
  w.box(sx * 0.05, 0.95, -(sz / 2 + 0.012), 0.95, 2.0, 0.06, '#5a3b26');
  w.box(-sx * 0.32, 0.12, -(sz / 2 + 0.7), 2.6, 1.0, 1.2, snow, { top: 0.4, topz: 0.3 });                          // (what the wind and the shovel piled up)
  return w.build();
}
/** Haystacks and woodpiles under snow, poles: the small things between the houses. */
export function stackGeometry() { const w = workshop(), R = (y, r, c) => ({ at: [0, y, 0], r: [r, r * 0.9], c }); w.tube([R(-0.6, 1.9, '#8d7746'), R(0.7, 2.0, '#8d7746'), R(1.5, 1.7, SNOW), R(2.3, 0.9, SNOW), R(2.6, 0.2, SNOW)], { seg: 10 }); return w.build(); }

/** A smoke canister burning on the ground, and the pilot's yellow helmet bag beside it. */
export function flareGeometry() { const w = workshop(); w.tube([{ at: [0, 0, 0], r: [0.05, 0.05], c: '#d8541a' }, { at: [0, 0.22, 0], r: [0.05, 0.05], c: '#d8541a' }], { seg: 8 }); w.box(0.5, 0.12, 0.2, 0.34, 0.24, 0.3, '#5b6547', { top: 0.8 }); return w.build(); }
/** The climber's things: a rope, a tent of bright cloth half snowed in, an ice axe with a cloth. */
export function campGeometry() {
  const w = workshop();
  // the tent: a low dome of eight cloths over its poles, in small pieces, so that the wind can shake it; the door zipped shut on the lee side
  const N = 32, K = 6, at = (i, j) => { const a = i / N * 6.2832, q = j / K * 1.5708, u = (i % 4) / 4, r = 1.28 * Math.max(0, Math.cos(q)) ** 0.72 * (1 - 0.09 * Math.sin(u * 3.1416) * Math.sin(q * 1.6 + 0.3)); return [Math.cos(a) * r, 1.06 * Math.sin(q), Math.sin(a) * r]; };
  for (let j = 0; j < K; j++) for (let i = 0; i < N; i++) { const s = i >> 2, door = s === 1 && j < 4, c = j === K - 1 ? '#c8351c' : door ? (i % 4 === 1 || i % 4 === 2 ? '#a92c18' : '#c8351c') : s % 2 ? '#e8a016' : '#f0b522', p = [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)]; w.poly(j === K - 1 ? [p[0], p[1], p[3]] : p, c); }
  // the snow the wind has laid against it
  { const S = (i, r, y) => { const a = i / N * 6.2832, k = 1 + 0.10 * Math.sin(a * 3 + 1) + 0.05 * Math.sin(a * 7); return [Math.cos(a) * r * k, y * (0.8 + 0.5 * Math.sin(a * 2 + 0.6) ** 2), Math.sin(a) * r * k]; }, R = [[1.16, 0.27], [1.36, 0.17], [1.70, 0.02], [2.05, -0.16]];
    for (let k = 0; k + 1 < R.length; k++) for (let i = 0; i < N; i++) w.poly([S(i, ...R[k + 1]), S(i, ...R[k]), S(i + 1, ...R[k]), S(i + 1, ...R[k + 1])], '#e6ebf2'); }
  w.box(-1.9, 0.26, 0.9, 0.34, 0.52, 0.24, '#2c6fb5', { top: 0.85 }); w.box(-1.9, 0.20, 0.76, 0.24, 0.22, 0.06, '#26292d');      // (his pack stays here)
  w.tube([{ at: [2.1, 0, 0.4], r: [0.02, 0.02], c: '#8a8f94' }, { at: [2.1, 0.95, 0.4], r: [0.02, 0.02], c: '#8a8f94' }], { seg: 5 }); w.poly([[2.1, 0.93, 0.4], [2.1, 0.60, 0.4], [2.75, 0.74, 0.5]], '#ff4a10');
  return soft(soften(w.build()), (x) => (x < -1.6 ? 0 : 1));
}
