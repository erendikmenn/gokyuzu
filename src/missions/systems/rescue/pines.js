// The red pines round the forest fire (Pinus brutia): a thin bare trunk, orange higher up, and a loose crown in flat layers. One
// picture made here holds a branch full of needles, the crown from above and three whole trees from the side; near trees are a
// trunk with branches of cards, all others three crossed cards with the tree on them. One material, one draw for each kind.
import * as THREE from 'three';
import { rng } from '../../util.js';
import { detectDevice } from '../../../core/gpu-device.js';
import { switchedOff } from '../../../core/switches.js';

const H = 15.6, BARE = 6.2, WIDE = 6.4;                                    // height of the tree, of its bare trunk, width of its crown (m)
const THROUGH = 1.6;                                                       // (needles let light through as well: the wood is lighter by this than what it throws back)
const clampTo = (v) => Math.min(1, Math.max(0, v));

/** The flat layers of a crown: [x, y, z, half width, half height, turn]. */
function layers(seed) {
  const r = rng(seed), L = [];
  for (let k = 0; k < 6; k++) { const y = BARE + 0.9 + k * 1.52, w = [1.75, 2.3, 2.35, 2.1, 1.75, 1.35][k] * (0.88 + 0.24 * r()), n = k > 4 ? 1 : k > 3 || !k ? 2 : 3, a0 = r() * 6.283; for (let j = 0; j < n; j++) { const a = a0 + j / n * 6.283 + (r() - 0.5) * 0.7, q = n === 1 ? 0.15 : 0.60 * w; L.push([Math.cos(a) * q, y + (r() - 0.5) * 0.8, Math.sin(a) * q, w * (0.66 + 0.26 * r()), 0.58 + 0.16 * r(), a]); } }
  return L;
}
const bend_ = (y) => 0.35 * Math.sin(y * 0.21);                             // (no trunk is quite straight)

/** The picture: left above a branch from its foot (below) outward, right above the crown from above, below three trees from the side. rgb in light, a = how surely something is there. */
export function pinePicture(N = 512) {
  const px = new Float32Array(N * N * 4), r = rng(77), half = N / 2, u = N / 512;
  for (let i = 0; i < N * N; i++) { px[i * 4] = 0.20; px[i * 4 + 1] = 0.31; px[i * 4 + 2] = 0.10; }
  let box = [0, 0, N, N];
  const dot = (x, y, c, a) => { x = Math.round(x); y = Math.round(y); if (x < box[0] + 1 || y < box[1] + 1 || x >= box[2] - 1 || y >= box[3] - 1) return; const o = (y * N + x) * 4; for (let j = 0; j < 3; j++) px[o + j] = c[j]; px[o + 3] = Math.max(px[o + 3], a); };
  const line = (x, y, X, Y, c, a, w = 0) => { const n = Math.ceil(Math.hypot(X - x, Y - y)) + 1; for (let i = 0; i <= n; i++) { const p = x + (X - x) * i / n, q = y + (Y - y) * i / n; for (let j = -w; j <= w; j++) for (let k = -w; k <= w; k++) dot(p + j, q + k, c, a); } };
  const green = (l) => [0.215 * l + 0.015, 0.345 * l + 0.02, 0.105 * l], bark = (l) => [0.50 * l, 0.30 * l, 0.18 * l];
  /** Needles round the end of a twig. */
  const tuft = (x, y, l, n, a0, lit) => { for (let i = 0; i < n; i++) { const a = a0 + (r() - 0.5) * 4.6, q = l * (0.6 + 0.5 * r()); line(x, y, x + Math.cos(a) * q, y + Math.sin(a) * q, green(lit * (0.75 + 0.5 * r())), 0.62 + 0.2 * r()); } };
  // the branch: foot in the middle of the lower edge, twigs to both sides
  box = [0, 0, half, half];
  { const cx = half / 2, B = 246 * u; line(cx, 2, cx, B * 0.86, bark(0.8), 1, 1);
    for (let i = 0; i < 26; i++) { const t = 0.12 + 0.80 * i / 26, s = i % 2 ? 1 : -1, y = B * t, l = 104 * u * Math.sin(Math.min(1, 0.25 + t) * 2.6) * (0.7 + 0.4 * r()), a = 1.5708 - s * (0.95 - 0.35 * t), X = cx + Math.cos(a) * l, Y = y + Math.sin(a) * l * 0.8; line(cx, y, X, Y, bark(0.7), 0.95); for (let k = 0; k < 4; k++) { const q = 0.35 + 0.65 * k / 3 + 0.08 * (r() - 0.5); tuft(cx + (X - cx) * q + (r() - 0.5) * 12 * u, y + (Y - y) * q + (r() - 0.5) * 12 * u, 19 * u, 24, a, 0.72 + 0.5 * r()); } }
    tuft(cx, B * 0.88, 20 * u, 30, 1.57, 1.1); }
  /** A layer of a crown as a loose cloud of small tufts: c centre, w and h half sizes in pixels. */
  const cloud = (cx, cy, w, h, n, lit, l) => { for (let i = 0; i < n; i++) { const a = r() * 6.283, q = Math.sqrt(r()), X = Math.cos(a) * q, Y = Math.sin(a) * q; tuft(cx + X * w, cy + Y * h, l, 8, h < w * 0.7 ? 1.57 : a, lit * (0.78 + 0.30 * Y * (h < w * 0.7 ? 1 : 0) + 0.25 * r())); } };
  box = [half, 0, N, half];
  { const m = half / 2, k = half / (WIDE + 0.6), L = layers(41); for (const [x, y, z, w] of L) { const t = clampTo((y - BARE) / 8); cloud(half + m + x * k, m + z * k, w * k * 0.92, w * k * 0.92, 62, 0.62 + 0.5 * t, 6.5 * u); } }
  for (let v = 0; v < 3; v++) {
    const x0 = v * N / 3, cx = x0 + N / 6, ky = (half - 6) / (H + 0.6), kx = N / 3 / (WIDE + 0.6), Y = (y) => half + 3 + y * ky; box = [Math.round(x0), half, Math.round(x0 + N / 3), N];
    for (let y = 0; y < H - 0.8; y += 0.03) { const w = Math.max(0, Math.round((0.24 - 0.014 * y) * kx)); for (let j = -w; j <= w; j++) dot(cx + bend_(y) * kx + j, Y(y), bark(y > 7 ? 1.1 : 0.8), 1); }
    for (const [x, y, z, w, h] of layers(41 + v * 9).sort((a, b) => a[2] - b[2])) { line(cx + bend_(y - 0.7) * kx, Y(y - 0.9), cx + x * kx, Y(y), bark(0.75), 0.95); cloud(cx + x * kx, Y(y), w * kx * 0.94, h * ky * 1.12, 46, 0.66 + 0.28 * clampTo((z + 2) / 4) + 0.12 * clampTo((y - 6) / 8), 4.6 * u); }
  }
  return px;
}
/** The picture as a texture, its smaller sizes made so that a tree far away keeps as much of its needles as near by. */
export function pineTexture(N = 512, cut = 0.5) {
  const sr = (v) => 255 * clampTo(v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055), levels = []; let px = pinePicture(N), n = N;
  const share = (a, m, k) => { let c = 0; for (let i = 3; i < m * m * 4; i += 4) if (a[i] * k >= cut) c++; return c / (m * m); }, want = share(px, N, 1);
  for (;;) {
    let k = 1; if (n < N) { let lo = 0.3, hi = 8; for (let i = 0; i < 14; i++) { k = (lo + hi) / 2; if (share(px, n, k) > want) hi = k; else lo = k; } }
    const out = new Uint8Array(n * n * 4); for (let i = 0; i < n * n * 4; i += 4) { for (let j = 0; j < 3; j++) out[i + j] = sr(px[i + j]); out[i + 3] = 255 * clampTo(px[i + 3] * k); } levels.push({ data: out, width: n, height: n }); if (n === 1) break;
    const m = n / 2, q = new Float32Array(m * m * 4); for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) { const o = (y * m + x) * 4; let a = 0; const c = [0, 0, 0]; for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const p = ((y * 2 + j) * n + x * 2 + i) * 4, w = px[p + 3] + 0.02; a += px[p + 3]; for (let s = 0; s < 3; s++) c[s] += px[p + s] * w; } const w = a + 0.08; for (let s = 0; s < 3; s++) q[o + s] = c[s] / w; q[o + 3] = a / 4; }
    px = q; n = m;
  }
  const t = new THREE.DataTexture(levels[0].data, N, N); t.mipmaps = levels; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

/**
 * A card cut to what the picture shows on it: three quarters of a far tree's card are empty, and the card (GPU) worked on every pixel of them. Strips from
 * below to above, `rows` at most, each as wide as its widest place at the picture's sizes down to `least` pixels (a tree 22 pixels high on the
 * screen), with a texel round it for the soft edge between texels; placed so that they leave the least. box = [u0, v0, u1, v1]; returns [from, to, left, right] in shares of the card.
 */
export function cardStrips(levels, [u0, v0, u1, v1], { rows = 6, least = 64, cut = 0.5, fine = 64 } = {}) {
  const lo = new Float64Array(fine).fill(1), hi = new Float64Array(fine).fill(0), m = fine + 1;
  for (const { data, width: n } of levels.filter((q) => q.width >= least)) for (let y = Math.max(0, Math.floor(v0 * n)); y < Math.min(n, Math.ceil(v1 * n)); y++) {
    let a = -1, b = -1; for (let x = Math.max(0, Math.floor(u0 * n)), X = Math.min(n, Math.ceil(u1 * n)); x < X; x++) if (data[(y * n + x) * 4 + 3] >= cut * 255 - 1) { if (a < 0) a = x; b = x; } if (a < 0) continue;
    const l = ((a - 1) / n - u0) / (u1 - u0), h = ((b + 2) / n - u0) / (u1 - u0), at = (t) => (t / n - v0) / (v1 - v0) * fine;
    for (let r = Math.max(0, Math.floor(at(y - 1))), R = Math.min(fine, Math.ceil(at(y + 2))); r < R; r++) { lo[r] = Math.max(0, Math.min(lo[r], l)); hi[r] = Math.min(1, Math.max(hi[r], h)); }
  }
  const best = Array.from({ length: rows + 1 }, () => new Float64Array(m).fill(1e9)), via = best.map(() => new Uint8Array(m)); for (const q of best) q[0] = 0;   // (dynamic programme: k strips up to line b)
  for (let b = 1; b < m; b++) { let l = 1, h = 0; for (let a = b - 1; a >= 0; a--) { l = Math.min(l, lo[a]); h = Math.max(h, hi[a]); const c = Math.max(0, h - l) * (b - a); for (let k = 1; k <= rows; k++) if (best[k - 1][a] + c < best[k][b]) { best[k][b] = best[k - 1][a] + c; via[k][b] = a; } } }
  const out = []; for (let k = rows, b = fine; b > 0; k--) { const a = via[k][b]; let l = 1, h = 0; for (let r = a; r < b; r++) { l = Math.min(l, lo[r]); h = Math.max(h, hi[r]); } if (h > l) out.unshift([a / fine, b / fine, l, h]); b = a; }
  return out;
}

/** Geometry in one mesh: near = trunk and branches of cards; else the crossed cards (which: 0..2, the tree on them), cut to the picture's outline when its sizes are given; lit: how light they are painted. */
export function pineGeometry(near, which = 0, levels = null, lit = 1) {
  const pos = [], nor = [], uv = [], col = [], idx = [], M = new THREE.Vector3(0, 10, 0), n = new THREE.Vector3();
  const vert = (p, t, c, up = 0.35) => { n.set(p[0], (p[1] - M.y) * 0.55, p[2]).normalize(); n.y = Math.max(n.y, -0.1) + up + 0.25; n.normalize(); pos.push(...p); nor.push(n.x, n.y, n.z); uv.push(...t); col.push(c, c, c); return pos.length / 3 - 1; };
  const quad = (P, T, C, up) => { const q = P.map((p, i) => vert(p, T[i], C[i], up)); idx.push(q[0], q[1], q[2], q[0], q[2], q[3]); };
  /** The same quad, its strips only: what stands at their corners is what the whole one has at that place (it is two triangles, along 0-2). */
  const cutQuad = (P, T, C, up) => {
    const from = pos.length / 3, W = (P.forEach((p, i) => vert(p, T[i], C[i], up)), [[pos, 3], [nor, 3], [uv, 2], [col, 3]].map(([L, z]) => [L, z, L.splice(from * z)]));
    const at = (s, t) => { const k = t <= s ? [1 - s, s - t, t, 0] : [1 - t, 0, s, t - s]; for (const [L, z, F] of W) for (let j = 0; j < z; j++) L.push(k.reduce((sum, x, i) => sum + x * F[i * z + j], 0)); return pos.length / 3 - 1; };
    for (const [a, b, l, h] of cardStrips(levels, [T[0][0], T[0][1], T[2][0], T[2][1]])) { const c = [at(l, a), at(h, a), at(h, b), at(l, b)]; idx.push(c[0], c[1], c[2], c[0], c[2], c[3]); }
  };
  const e = 1 / 512;
  if (near) {
    // the trunk takes its colour from the trunk in the picture of the first tree, high up
    const tu = [1 / 6 + 0.5 * e, 0.5 + 9.2 / 32.4], S = 5; let last = null;
    for (const [y, w] of [[-0.6, 0.27], [3, 0.215], [7, 0.165], [11, 0.105], [15.0, 0.03]]) { const row = []; for (let i = 0; i < S; i++) { const a = i / S * 6.283, p = [bend_(y) + Math.cos(a) * w, y, Math.sin(a) * w]; pos.push(...p); nor.push(Math.cos(a), 0.1, Math.sin(a)); uv.push(...tu); const c = 0.72 + 0.4 * clampTo((y - 3) / 6); col.push(c, c, c); row.push(pos.length / 3 - 1); } if (last) for (let i = 0; i < S; i++) { const j = (i + 1) % S; idx.push(last[i], row[i], row[j], last[i], row[j], last[j]); } last = row; }
    const T = [[e, e], [0.5 - e, e], [0.5 - e, 0.5 - e], [e, 0.5 - e]];
    for (const [x, y, z, w, h, a] of layers(41)) {
      const d = [Math.cos(a), Math.sin(a)], s = [-d[1], d[0]], lit = 0.80 + 0.28 * clampTo((y - BARE) / 8), foot = [bend_(y) - d[0] * 0.1, y - 0.75, -d[1] * 0.1], tip = [x + d[0] * w, y + 0.25, z + d[1] * w], W = w * 1.08;
      // three cards on each branch: spread flat, and two that lean to its sides, for who looks from beside it
      quad([[foot[0] - s[0] * W, foot[1] + 0.35, foot[2] - s[1] * W], [foot[0] + s[0] * W, foot[1] + 0.35, foot[2] + s[1] * W], [tip[0] + s[0] * W, tip[1], tip[2] + s[1] * W], [tip[0] - s[0] * W, tip[1], tip[2] - s[1] * W]], T, [0.72 * lit, 0.72 * lit, lit, lit], 0.8);
      for (const q of [-1, 1]) { const o = [s[0] * q * 0.55 * W, s[1] * q * 0.55 * W], up = h * 1.5, k = 0.45; quad([[x - d[0] * w * 0.9 + o[0] * k, y - h, z - d[1] * w * 0.9 + o[1] * k], [x + d[0] * w * 0.9 + o[0] * k, y - h, z + d[1] * w * 0.9 + o[1] * k], [x + d[0] * w * 0.9 + o[0], y - h + up * 1.35, z + d[1] * w * 0.9 + o[1]], [x - d[0] * w * 0.9 + o[0], y - h + up * 1.35, z - d[1] * w * 0.9 + o[1]]], [[0.02, 0.12], [0.48, 0.12], [0.48, 0.44], [0.02, 0.44]], [0.66 * lit, 0.66 * lit, lit, lit], 0.45); }
    }
  } else {
    const w = (WIDE + 0.6) / 2, u0 = which / 3 + e, u1 = (which + 1) / 3 - e, v0 = 0.5 + 2 * e, v1 = 1 - e, h0 = -0.15, h1 = H + 0.7, card = levels ? cutQuad : quad;
    for (const a of [0.4, 1.97]) { const c = Math.cos(a) * w, s = Math.sin(a) * w; card([[-c, h0, -s], [c, h0, s], [c, h1, s], [-c, h1, -s]], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], [0.85 * lit, 0.85 * lit, lit, lit], 0.45); }
    const y = 11.2, d = 1.1; card([[-w, y - d, -w], [w, y - d, -w], [w, y - d, w], [-w, y - d, w]], [[0.5 + e, e], [1 - e, e], [1 - e, 0.5 - e], [0.5 + e, 0.5 - e]], [lit, lit, lit, lit], 1.2);      // (its crown, for who looks down on it)
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  return g;
}

/** How the wood is drawn, by the address or the card's maker: { plain: painted as needles that only scatter light, on cut cards (else as before 24 December 2026), twice: in two passes (below) }. */
export function pineWay(early, search = typeof location === 'undefined' ? '' : location.search, d = detectDevice()) {
  const way = new URLSearchParams(search).get('pines'), plain = way !== '0' && !switchedOff('pines', d, { search });
  return { plain, twice: !!early && plain && way !== 'once' && !switchedOff('twice', d, { search }) };
}

/**
 * Cards lit from outside the crown on both faces, trees that give way under the rotor (uWash = place from the mesh, strength), burnt ones that have lost their needles.
 * pass: 'whole' does it all at once. A wood stands in many layers, and the card (GPU) lit each of them for the one that is seen: 'depth' only notes which needle is the
 * nearest, 'paint' then lights that one alone (both must put a corner in the very same place: invariant).
 */
function pineMaterial(map, uniforms, smooth, pass = 'whole') {
  // needles only scatter light: with the standard material's sheen ('sheen') the wood stood pale against the sun, as light as with its colour set to black, and it cost more
  const look = { map, vertexColors: true, side: THREE.DoubleSide }, cut = { alphaTest: 0.5, alphaToCoverage: smooth };
  const m = pass === 'sheen' ? new THREE.MeshStandardMaterial({ ...look, ...cut, roughness: 0.92, metalness: 0, envMapIntensity: 0.6 }) : pass === 'depth' ? new THREE.MeshBasicMaterial({ ...look, ...cut, colorWrite: false }) : new THREE.MeshLambertMaterial({ ...look, color: new THREE.Color(THROUGH, THROUGH, THROUGH), ...(pass === 'paint' ? { depthFunc: THREE.EqualDepth, depthWrite: false } : cut) });
  const exact = pass === 'depth' || pass === 'paint';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${exact ? 'invariant gl_Position; ' : ''}uniform vec4 uWash; uniform float uTime; varying float vBurnt;`).replace('#include <project_vertex>', /* glsl */`
      vBurnt = 0.0;
      #ifdef USE_INSTANCING
        vec3 base = instanceMatrix[3].xyz; vec2 away = base.xz - uWash.xz; float dd = length(away), hh = max(transformed.y - 2.0, 0.0) * 0.06, k = uWash.w * smoothstep(34.0, 6.0, dd) * hh;
        vec3 push = vec3((away / max(dd, 1.0)) * k * 1.6 + vec2(sin(uTime * 9.0 + base.x), cos(uTime * 8.0 + base.z)) * (k * 0.55 + hh * 0.05), 0.0);
        vec3 own = vec3(push.x, 0.0, push.y) * mat3(instanceMatrix); transformed.xz += own.xz / dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz);   // (into the axes of the tree, that stands turned: it leaned any way)
      #endif
      #ifdef USE_INSTANCING_COLOR
        vBurnt = 1.0 - smoothstep(0.11, 0.2, instanceColor.r);
      #endif
      #include <project_vertex>`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vBurnt;')
      .replace('#include <alphatest_fragment>', 'diffuseColor.a -= vBurnt * 0.22;\n#include <alphatest_fragment>')                  // (needles are less sure than twigs in the picture)
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
  };
  m.customProgramCacheKey = () => (exact ? 'rescue-pine-exact' : 'rescue-pine'); return m;
}

/** How far outside the wood a place is, 0 in its middle: u along the front, v up the slope, H half its length (m). */
export const farOf = (u, v, half) => Math.max(0, Math.abs(u) - half + 20) / 150 + Math.max(0, v - 80) / 190 + Math.max(0, -v - 80) / 100;

/** Red pines round the fire: n of them, thinner with the distance; the burnt ones are black and bare (settle()). early: the card drops what is hidden before it paints it (no log depth). */
export function createForest({ fire, origin, groundAt, isWater, n, near = 110, shadows, camera, smooth = false, size = 512, early = false, way = pineWay(early) }) {
  const r = rng(29), list = [], U = fire.U, V = fire.V, W = fire.half + 230;
  // an even scatter, denser near the front, single trees out in the open
  for (let i = 0; list.length < n && i < n * 12; i++) {
    const a = (i * 0.7548776662) % 1, b = (i * 0.5698402910) % 1, u = (a * 2 - 1) * W + (r() - 0.5) * 8, v = -270 + b * 720 + (r() - 0.5) * 8, far = farOf(u, v, fire.half);
    if (r() > Math.exp(-far * far * 1.3) + 0.03) continue;
    const x = U.dx * u + V.dx * v, z = U.dz * u + V.dz * v;
    if (isWater && isWater(origin.x + x, origin.z + z)) continue;
    list.push({ x, z, y: groundAt(origin.x + x, origin.z + z) - origin.y, s: 0.68 + 0.40 * r(), a: r() * 6.283, t: 0.72 + 0.42 * r(), h: r(), k: 0, w: Math.floor(r() * 3) });
  }
  const uniforms = { uWash: { value: new THREE.Vector4(0, 0, 0, 0) }, uTime: { value: 0 } }, m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const place = (t) => { const w = t.s * (1.10 + 0.40 * t.h) * (1 - 0.35 * t.k); return m.compose(p.set(t.x, t.y - 0.3, t.z), q.setFromAxisAngle(up, t.a), s.set(w, t.s, w)); };
  const group = new THREE.Group(); group.name = 'fire_pines'; group.position.copy(origin);
  const M = new Float32Array(list.length * 16), C = new Float32Array(list.length * 3), map = pineTexture(size), mats = (way.twice ? ['paint', 'depth'] : [way.plain ? 'whole' : 'sheen']).map((pass) => pineMaterial(map, uniforms, smooth, pass));
  // near ones whole, that alone cast a shadow; the others by which of the three trees they are, a little darker where the near ones shade themselves
  const KIND = [pineGeometry(true), ...[0, 1, 2].map((w) => pineGeometry(false, w, way.plain ? map.mipmaps : null, way.plain && shadows ? 0.85 : 1))].map((geo, l) => {
    const at = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 16), 16), cols = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 3), 3); at.setUsage(THREE.DynamicDrawUsage); cols.setUsage(THREE.DynamicDrawUsage);
    const mesh = (mat, name, order) => { const im = new THREE.InstancedMesh(geo, mat, 0); im.instanceMatrix = at; im.instanceColor = cols; im.name = name; im.frustumCulled = false; im.renderOrder = order; group.add(im); return im; };
    const all = mats.map((mat, i) => (i ? mesh(mat, 'fire_pine_depth', -3.5) : mesh(mat, 'fire_pine', -3 + l))); all[0].receiveShadow = !l; all[all.length - 1].castShadow = !!shadows && !l;      // (the shadow is cast by the one that knows the needles' outline)
    return { mats: at, cols, all, n: 0 };
  });
  const eye = new THREE.Vector3(1e9, 0, 0), look = new THREE.Vector3(), NEAR = near * near;
  /** Who is near and who is far now: the lists the card draws from. */
  const sort = (first) => {
    look.copy(camera ? camera.position : origin).sub(origin); eye.copy(look); for (const L of KIND) L.n = 0;
    for (let i = 0; i < list.length; i++) {
      const t = list[i], d = (t.x - eye.x) ** 2 + (t.y - eye.y) ** 2 + (t.z - eye.z) ** 2, L = KIND[d < NEAR ? 0 : 1 + t.w], a = L.mats.array, c = L.cols.array, o = L.n * 16, k = i * 16; for (let j = 0; j < 16; j++) a[o + j] = M[k + j];
      c[L.n * 3] = C[i * 3]; c[L.n * 3 + 1] = C[i * 3 + 1]; c[L.n * 3 + 2] = C[i * 3 + 2]; L.n++;
    }
    if (first) for (const L of KIND) if (!L.n) { L.mats.array.set(M.subarray(0, 16)); L.cols.array.set(C.subarray(0, 3)); L.n = 1; }   // (each kind drawn once before the flight)
    for (const L of KIND) { for (const im of L.all) { im.count = L.n; im.visible = L.n > 0; } for (const b of [L.mats, L.cols]) { b.clearUpdateRanges(); b.addUpdateRange(0, L.n * b.itemSize); b.needsUpdate = L.n > 0; } }
  };
  const colour = (i, t) => { const k = t.k, g = (1 - k) * t.t * 0.42; C[i * 3] = g * (0.80 + 0.24 * t.h) + k * 0.085; C[i * 3 + 1] = g + k * 0.085; C[i * 3 + 2] = g * (1.06 - 0.24 * t.h) + k * 0.075; };
  let at = 0, moved = false, wait = 0;
  const f = {
    group, list, uniforms,
    reset() { list.forEach((t, i) => { t.k = 0; const b = fire.burntAt(origin.x + t.x, origin.z + t.z); if (b > 0) t.k = b * (0.75 + 0.25 * t.t); place(t).toArray(M, i * 16); colour(i, t); }); sort(true); wait = 0.4; },
    /** k trees a frame: do they stand on the ground, does the fire have them? */
    settle(k, dt) {
      uniforms.uTime.value = (uniforms.uTime.value + dt) % 600;
      for (let j = 0; j < k; j++) {
        const t = list[at], x = origin.x + t.x, z = origin.z + t.z, y = groundAt(x, z) - origin.y;
        if (Math.abs(y - t.y) > 0.3) { t.y = y; place(t).toArray(M, at * 16); moved = true; }
        const b = fire.burntAt(x, z); if (b > t.k + 0.08) { t.k = Math.min(1, b); colour(at, t); place(t).toArray(M, at * 16); moved = true; }
        at = (at + 1) % list.length;
      }
      wait -= dt || 0.016; if (wait <= 0 && (moved || camera && look.copy(camera.position).sub(origin).distanceToSquared(eye) > 220)) { wait = 0.4; moved = false; sort(!(dt > 0)); }
    },
    wash(x, z, k) { uniforms.uWash.value.set(x - origin.x, 0, z - origin.z, k); },
    dispose() { for (const L of KIND) for (const im of L.all) { im.geometry.dispose(); im.dispose(); } for (const m of mats) m.dispose(); map.dispose(); },
  };
  f.reset();
  return f;
}
