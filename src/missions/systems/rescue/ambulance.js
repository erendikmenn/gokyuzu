// The ambulance of the 112 service that waits where the missions end: a white high-roofed van with a red band all round, a dark grille,
// mirrors, plates and its lettering (no emblem of anybody). Length 5.9 m, forward is -z.
import * as THREE from 'three';
import { workshop } from './shape.js';

/** Section of the van from the bumper to the rear doors: [z, half width below, half width above, underside, top]. */
const BODY = [[-2.95, 0.86, 0.80, 0.42, 0.98], [-2.78, 0.95, 0.90, 0.36, 1.16], [-1.95, 0.99, 0.95, 0.34, 1.34], [-1.86, 0.99, 0.95, 0.34, 1.38]];
export function ambulanceGeometry() {
  const w = workshop(), W = '#e9edef', red = '#c81e18', glass = '#141c23', dark = '#1a1d20', belt = [0.86, 1.12];
  const side = (z0, z1, x0, x1, y0, y1, X0, X1, Y0, Y1, c) => { for (const s of [1, -1]) { const p = [[s * x0, y0, z0], [s * x1, y1, z0], [s * X1, Y1, z1], [s * X0, Y0, z1]]; w.poly(s > 0 ? p : p.reverse(), c); } };
  // bonnet and wings: white, the band of the sides runs over them to the grille
  for (let i = 0; i + 1 < BODY.length; i++) { const [a, b] = [BODY[i], BODY[i + 1]], y = (r, k) => Math.min(r[4] - 0.02, belt[k]); side(a[0], b[0], a[1], a[1], a[3], y(a, 0), b[1], b[1], b[3], y(b, 0), W); side(a[0], b[0], a[1], a[1], y(a, 0), y(a, 1), b[1], b[1], y(b, 0), y(b, 1), red); side(a[0], b[0], a[1], a[2], y(a, 1), a[4], b[1], b[2], y(b, 1), b[4], W); w.poly([[-a[2], a[4], a[0]], [-b[2], b[4], b[0]], [b[2], b[4], b[0]], [a[2], a[4], a[0]]], W); }
  const [z0, l, u, y0, y1] = BODY[0]; w.poly([[-l, y0, z0], [-u, y1, z0], [u, y1, z0], [l, y0, z0]], W);
  w.box(0, 0.79, z0 - 0.012, 1.06, 0.24, 0.05, dark); for (const y of [0.74, 0.80, 0.86]) w.box(0, y, z0 - 0.04, 0.98, 0.018, 0.02, '#8b9195'); w.box(0, 0.50, z0 - 0.03, 1.74, 0.22, 0.10, '#2b2f33'); w.box(0, 0.36, z0 + 0.10, 1.66, 0.14, 0.2, dark);
  for (const s of [-1, 1]) { w.box(s * 0.69, 0.80, z0, 0.31, 0.27, 0.06, '#33393d'); w.box(s * 0.69, 0.81, z0 - 0.02, 0.24, 0.18, 0.08, '#dfe6e6'); w.box(s * 0.845, 0.84, z0 + 0.05, 0.06, 0.18, 0.16, '#d88a1c'); w.box(s * 0.62, 0.50, z0 - 0.085, 0.14, 0.09, 0.02, '#f4f3e4'); }
  // windscreen, doors with their windows, the high roof
  const A = [[-1.86, 0.93, 1.38], [-1.12, 0.84, 2.10]]; w.poly([[-0.93, 1.38, -1.86], [-0.84, 2.10, -1.12], [0.84, 2.10, -1.12], [0.93, 1.38, -1.86]], glass);
  w.poly([[-0.84, 2.10, -1.12], [-0.82, 2.46, -0.72], [0.82, 2.46, -0.72], [0.84, 2.10, -1.12]], W);
  side(-1.86, -1.12, 0.99, 0.95, 1.12, 1.38, 0.99, 0.95, 1.12, 1.38, W); for (const s of [1, -1]) { const p = [[s * 0.95, 1.38, -1.86], [s * 0.84, 2.10, -1.12], [s * 0.95, 1.38, -1.12]]; w.poly(s > 0 ? p : p.reverse(), glass); }
  side(-1.86, 2.58, 0.99, 0.99, 0.34, belt[0], 0.99, 0.99, 0.34, belt[0], W); side(-1.86, 2.58, 0.995, 0.995, belt[0], belt[1], 0.995, 0.995, belt[0], belt[1], red);
  side(-1.12, 2.58, 0.99, 0.95, belt[1], 1.38, 0.99, 0.95, belt[1], 1.38, W); side(-1.12, -0.28, 0.95, 0.84, 1.38, 2.10, 0.95, 0.84, 1.38, 2.10, glass); side(-0.28, 2.58, 0.95, 0.84, 1.38, 2.10, 0.95, 0.84, 1.38, 2.10, W); side(-1.12, -0.72, 0.84, 0.84, 2.10, 2.12, 0.84, 0.82, 2.10, 2.46, W); side(-0.72, 2.58, 0.84, 0.82, 2.10, 2.46, 0.84, 0.82, 2.10, 2.46, W);
  w.poly([[-0.82, 2.46, -0.72], [-0.82, 2.46, 2.58], [0.82, 2.46, 2.58], [0.82, 2.46, -0.72]], W); w.box(0, 2.475, 1.2, 1.3, 0.03, 1.6, '#d7dbdd');
  w.poly([[0.99, 0.34, 2.58], [0.95, 1.38, 2.58], [0.84, 2.10, 2.58], [0.82, 2.46, 2.58], [-0.82, 2.46, 2.58], [-0.84, 2.10, 2.58], [-0.95, 1.38, 2.58], [-0.99, 0.34, 2.58]], W);
  w.box(0, (belt[0] + belt[1]) / 2, 2.585, 1.92, belt[1] - belt[0], 0.03, red); w.box(0, 1.2, 2.60, 0.02, 1.7, 0.02, '#8b9195'); w.box(0, 0.40, 2.62, 1.9, 0.16, 0.14, dark); for (const s of [-1, 1]) { w.box(s * 0.44, 1.72, 2.59, 0.62, 0.46, 0.03, glass); w.box(s * 0.89, 1.32, 2.59, 0.10, 0.40, 0.04, '#b21a14'); w.box(s * 0.08, 1.24, 2.62, 0.03, 0.16, 0.04, dark); }
  // sliding door, handles, the thin blue line over the band, mirrors on their arms
  for (const s of [-1, 1]) { w.box(s * 0.998, 1.16, 0.75, 0.012, 0.035, 3.6, '#1d4ea0'); w.box(s * 0.985, 1.42, -0.28, 0.02, 2.0, 0.018, '#aeb4b8', { top: 1 }); w.box(s * 0.99, 1.24, -0.42, 0.03, 0.04, 0.16, dark); w.box(s * 1.06, 1.56, -1.50, 0.18, 0.04, 0.05, dark); w.box(s * 1.19, 1.60, -1.50, 0.10, 0.34, 0.16, dark); w.box(s * 1.19, 1.61, -1.415, 0.07, 0.27, 0.01, '#9fb0bb'); }
  // wheels in their dark arches
  for (const s of [-1, 1]) for (const z of [-1.95, 1.55]) {
    const n = 16, P = (R, x) => Array.from({ length: n }, (_, i) => { const a = i / n * 6.2832; return [s * x, 0.36 + Math.sin(a) * R, z + Math.cos(a) * R]; });
    const out = P(0.36, 1.0), inn = P(0.36, 0.76), arch = P(0.43, 0.993), rim = P(0.21, 1.005), hub = P(0.06, 1.012), f = (L, c) => w.poly(s > 0 ? [...L].reverse() : L, c);
    f(arch, dark); f(out, '#17191b'); f(rim, '#b4b9bc'); f(hub, '#5b6064'); for (let i = 0; i < n; i++) { const k = (i + 1) % n, L = [out[i], out[k], inn[k], inn[i]]; w.poly(s > 0 ? L : L.reverse(), '#17191b'); }
  }
  w.box(0, 2.53, -0.55, 1.44, 0.05, 0.34, dark); w.box(0, 2.52, 2.35, 1.2, 0.08, 0.2, '#2057c8');
  return w.build();
}

/** The lettering, one small picture: AMBULANS, 112, the two plates. Null where there is no canvas (tests). */
function letters() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d'); if (!g) return null;
  g.clearRect(0, 0, 512, 256); g.textBaseline = 'middle'; g.textAlign = 'center';
  const text = (s, x, y, size, wide, hue) => { g.fillStyle = hue; g.font = `800 ${size}px "Helvetica Neue", Arial, "Segoe UI", Roboto, sans-serif`; g.save(); g.translate(x, y); g.scale(Math.min(1.25, wide / Math.max(1, g.measureText(s).width)), 1); g.fillText(s, 0, 2); g.restore(); };
  text('AMBULANS', 256, 44, 82, 496, '#c81e18'); text('112', 128, 154, 118, 236, '#c81e18');
  g.fillStyle = '#f4f5f3'; g.fillRect(266, 112, 236, 54); g.fillStyle = '#1b3f9c'; g.fillRect(266, 112, 26, 54); text('ACL 112', 396, 139, 44, 196, '#101214'); text('ACİL SAĞLIK', 384, 214, 40, 236, '#1d4ea0');
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
/** Cards with the lettering, a hand's breadth of nothing before the paint: [middle, right, up, width, height, picture]. */
function cards() {
  const pos = [], nor = [], uv = [], idx = [], T = { name: [0, 0, 512, 88], n112: [0, 92, 256, 216], plate: [266, 112, 502, 166], care: [260, 186, 508, 242] }, a = new THREE.Vector3(), b = new THREE.Vector3();
  const put = (m, r, u, w, h, k) => { const [x0, y0, x1, y1] = T[k], n = a.fromArray(r).cross(b.fromArray(u)).normalize(), at = pos.length / 3; for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { for (let q = 0; q < 3; q++) pos.push(m[q] + r[q] * i * w / 2 + u[q] * j * h / 2); nor.push(n.x, n.y, n.z); uv.push((i < 0 ? x0 : x1) / 512, 1 - (j < 0 ? y1 : y0) / 256); } idx.push(at, at + 1, at + 2, at, at + 2, at + 3); };
  // (the sides lean in by 0.11 on 0.72 above the belt)
  const lean = (s) => { const l = Math.hypot(0.11, 0.72); return [-s * 0.11 / l, 0.72 / l, 0]; };
  for (const s of [-1, 1]) { const r = [0, 0, -s], up = lean(s); put([s * 0.902, 1.74, 1.62], r, up, 1.62, 0.29, 'name'); put([s * 0.902, 1.74, 0.24], r, up, 0.78, 0.46, 'n112'); put([s * 0.836, 2.28, 1.1], r, [0, 1, 0], 1.3, 0.24, 'care'); }
  put([0, 1.268, -2.36], [-1, 0, 0], [0, 0.21, 0.978], 1.36, 0.27, 'name'); put([0, 0.50, -3.045], [-1, 0, 0], [0, 1, 0], 0.52, 0.12, 'plate');
  put([0, 2.29, 2.60], [1, 0, 0], [0, 1, 0], 1.3, 0.24, 'name'); put([-0.44, 0.62, 2.60], [1, 0, 0], [0, 1, 0], 0.52, 0.12, 'plate'); put([0.52, 0.64, 2.60], [1, 0, 0], [0, 1, 0], 0.50, 0.26, 'n112');
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
/** The van with its lettering and the two blue lights: { group, blue }. */
export function createAmbulance(body) {
  const group = new THREE.Group(), van = new THREE.Mesh(ambulanceGeometry(), body), map = letters(); group.name = 'ambulance'; van.castShadow = van.receiveShadow = true; group.add(van);
  if (map) { const m = new THREE.Mesh(cards(), new THREE.MeshStandardMaterial({ map, transparent: true, alphaTest: 0.04, roughness: 0.6, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false })); m.name = 'ambulance_letters'; group.add(m); }
  const blue = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.15, 0.26), new THREE.MeshBasicMaterial({ color: 0x3f7dff, toneMapped: false })); blue.position.set(0, 2.63, -0.55); group.add(blue);
  return { group, blue };
}
