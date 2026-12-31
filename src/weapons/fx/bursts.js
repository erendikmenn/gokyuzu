// Bursts: in the air, on the ground, on water, and the smoke of pieces. All of it is one instanced draw of four kinds of quad:
//   PUFF   a heap of smoke lobes that burns while it is hot (the light sits in its folds, soot closes over it from outside)
//   JET    a spike of earth or water thrown out: a quad from where it left the ground to its head
//   RING   flat on the ground: dust or foam that runs outward, or the light of the fireball on the ground
//   FLASH  the first tenth of a second
// A burst writes its rows once; the vertex shader moves them. The rows of one burst lie from far to near as the camera stood then, and
// the bursts among each other too: when their order changes, or the camera has gone a good way round one, the rows change places.
//
// Pictures it is measured against: high explosive in the air is a flash of two or three film frames and then a dark, lumpy ball that
// turns grey; on the ground it is mostly earth: dark spikes fan out first, a fireball shows for under a second, a skirt of
// dust runs along the ground and a brown column climbs out of the middle; on water white spikes stand up and fall as veils.
import { createPool, VS_HEAD, VS_TAIL, FS_OUT } from './pool.js';
import { lobeTexture, noiseTexture } from './textures.js';
import { seeded } from './random.js';

export const PUFF = 0, JET = 1, RING = 2, FLASH = 3;
const NO_FLOOR = 1e4, FULL = 1.72, SHARES = 32, FADE = 0.6, GROUPS = 24;      // FULL: screens the puffs may cover in all

const VS = /* glsl */`${VS_HEAD}
  attribute vec4 aFrom, aVel, aSize, aCol, aHow, aMore; attribute vec3 aLand;      // aLand: how the ground rises to the east and to the south, when it must be gone (0: when its life ends)
  // aFrom: place, when born · aVel: m/s, slowed (1/s) · aSize: at birth, at the end (m), life (s), kind · aCol: colour, how hot (0..1)
  // aHow: a number of its own, rise (+) or fall (−) in m/s, how dense, height over the ground at birth · aMore: s until half cold (below 0: no fire lights it), colour factor at the end, rank 0..1, thinning (0 early .. 1 late)
  uniform vec3 uWind, uSun, uAmb, uSunDir; uniform float uKeep;
  varying vec2 vUv, vPic; varying vec4 vL, vHow; varying vec3 vC, vS, vUp; varying float vFire;
  void main() {
    float t = uTime - aFrom.w, life = max(aSize.z, 1e-3), k = t / life, on = step(0.0, t) * step(k, 1.0) * step(1e-3, aSize.z), T = max(t, 0.0), K = clamp(k, 0.0, 1.0);
    float kind = aSize.w, puff = step(kind, 0.5), jet = step(0.5, kind) * step(kind, 1.5), ring = step(1.5, kind) * step(kind, 2.5), flash = step(2.5, kind);
    float q = max(aVel.w, 1e-3), c = (1.0 - exp(-q * T)) / q, own = aHow.x;
    vec3 p = aFrom.xyz + aVel.xyz * c + uWind * (T - c) * (1.0 - ring);
    float climb = life * 0.45; p.y += aHow.y > 0.0 ? aHow.y * climb * (1.0 - exp(-T / climb)) * smoothstep(0.0, 0.8, T) : aHow.y * (T - c);
    float size = mix(aSize.x, aSize.y, puff > 0.5 ? 0.62 * (1.0 - exp(-T * 5.0)) + 0.38 * sqrt(K) : ring > 0.5 ? 1.0 - exp(-3.2 * K) : pow(K, 0.45));
    float w = own * 6.28 + T * 0.35 * (fract(own * 13.7) - 0.5), ground = aFrom.y - aHow.w + dot(aLand.xy, p.xz - aFrom.xz);
    p += vec3(sin(w * 3.0 + T * 0.5), 0.4 * sin(w * 5.0 + T * 0.4), cos(w * 4.0 + T * 0.45)) * size * 0.10 * smoothstep(0.3, 2.0, T) * puff;
    p.y = mix(p.y, max(p.y, ground + size * 0.12), puff);
    vec3 eye = fxEye() - p; float d = length(eye), px = fxPixel(d); eye /= max(d, 1e-3);
    // not more than the picture can bear: the higher ranks go when it fills up, all of them when the eye is inside
    float a = on * smoothstep(uKeep + 0.08, uKeep - 0.08, aMore.z) * smoothstep(size * 0.30 + 2.0, size * 1.1 + 6.0, d);
    a *= mix(1.0 - smoothstep(mix(0.12, 0.6, aMore.w), 1.0, K), 1.0 - K, max(ring, flash)) * mix(smoothstep(0.0, 0.03, T), 1.0, max(flash, ring)) * mix(1.0, clamp((aLand.z - uTime) / ${FADE.toFixed(2)}, 0.0, 1.0), step(1e-3, aLand.z));
    float heat = aCol.w * exp(-0.693 * T / max(aMore.x, 1e-3));
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec2 o = position.xy, b2 = o * vec2(0.80 + 0.45 * fract(own * 53.0), 0.80 + 0.45 * fract(own * 71.0)), f = vec2(fract(own * 37.0) < 0.5 ? -1.0 : 1.0, 1.0); float cs = cos(w), sn = sin(w);
    float show = step(0.004, a), S = max(mix(size, min(size, d * 0.45), flash), px * 0.7);
    // a spike: from its foot to its head, narrow below
    vec3 foot = aFrom.xyz + uWind * T * 0.3, head = max(p, vec3(-1e6, ground, -1e6)), axis = head - foot; float len = length(axis); vec3 way = axis / max(len, 1e-3), across = normalize(cross(way, eye) + vec3(1e-4, 0.0, 0.0));
    vec3 pj = foot + axis * (o.y * 0.54 + 0.5) + across * o.x * S, pb = p + (right * (cs * b2.x - sn * b2.y) + up * (sn * b2.x + cs * b2.y)) * S, pr = vec3(p.x + o.x * S, ground + dot(aLand.xy, o) * S + 0.25 + S * 0.004, p.z + o.y * S);
    p = mix(p, jet > 0.5 ? pj : ring > 0.5 ? pr : pb, show);
    ground = aFrom.y - aHow.w + dot(aLand.xy, p.xz - aFrom.xz);
    float m = floor(fract(own * 91.7) * 4.0);
    vPic = (clamp(o * f, -1.0, 1.0) * 0.485 + 0.5 + vec2(mod(m, 2.0), floor(m * 0.5))) * 0.5;
    vUv = o;
    vec3 l = (viewMatrix * vec4(uSunDir, 0.0)).xyz, h = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
    vL = vec4(vec2(cs * l.x + sn * l.y, cs * l.y - sn * l.x) * f, l.z, pow(max(-l.z, 0.0), 4.0) * 0.4);
    if (jet > 0.5) vL = vec4(dot(across, uSunDir), dot(way, uSunDir) * 0.4, dot(eye, uSunDir), 0.0);
    vUp = vec3(vec2(cs * h.x + sn * h.y, cs * h.y - sn * h.x) * f, aHow.w > 9000.0 ? 1e3 : (p.y - ground) / max(size * 0.45, 0.5));
    vHow = vec4(kind, heat, K, own);
    vFire = 1.6 * exp(-(uTime - aFrom.w) * 3.4) / (1.0 + 7.0 * uSun.g) * step(0.0, aMore.x);      // (the fire's light on the smoke and earth round it: by day the sun outshines it)
    vC = aCol.rgb * mix(1.0, aMore.y, smoothstep(0.02, 0.6, K));
    a *= mix(1.0, smoothstep(1.5, 5.0, len / max(S, 0.1)), jet * step(9000.0, aHow.w));      // (a thread of smoke that comes at the eye has no length to show)
    vS = vec3(a * aHow.z, clamp(len / max(S, 0.1), 1.0, 12.0), S);
${VS_TAIL}
  }`;
const FS = /* glsl */`
  #include <common>
  #include <fog_pars_fragment>
  #include <logdepthbuf_pars_fragment>
  uniform sampler2D tLobes, tNoise; uniform vec3 uSun, uAmb, uSunDir; uniform float uTime;
  varying vec2 vUv, vPic; varying vec4 vL, vHow; varying vec3 vC, vS, vUp; varying float vFire;
  vec3 burn(float T) {
    vec3 c = mix(vec3(0.0), vec3(0.75, 0.055, 0.006), smoothstep(0.05, 0.28, T)); c = mix(c, vec3(3.0, 0.62, 0.045), smoothstep(0.24, 0.52, T));
    c = mix(c, vec3(3.7, 1.02, 0.10), smoothstep(0.50, 0.95, T)); return mix(c, vec3(8.0, 5.2, 2.0), smoothstep(1.0, 1.5, T));
  }
  void main() {
    #include <logdepthbuf_fragment>
    float kind = vHow.x, heat = vHow.y, K = vHow.z, own = vHow.w, r2 = dot(vUv, vUv);
    // both pictures are read for every kind: no reads inside branches
    float jet = step(0.5, kind) * step(kind, 1.5), ring = step(1.5, kind) * step(kind, 2.5);
    vec2 nq = mix(mix(vUv * 0.42 + own * 7.0, vec2(vUv.x * 0.30 + own * 9.0, vUv.y * 0.085 * vS.y + own * 5.0 - K * 0.25), jet), vUv * 0.75 + own * 3.0, ring);
    vec3 n = texture2D(tNoise, nq).rgb - 0.5, n2 = texture2D(tNoise, nq * 2.7 + 0.31).rgb - 0.5;
    vec4 L = texture2D(tLobes, vPic + (vec2(n.r, n.g) * 0.13 + n2.rg * 0.045) * (0.6 + 0.6 * K));
    vec3 col; float a, add = 0.0;
    if (kind < 0.5) {
      float thin = 0.08 + 0.50 * smoothstep(0.12, 1.0, K);
      a = clamp((L.a * (1.0 - 0.35 * r2 * smoothstep(0.0, 0.5, K)) + (n.g * 0.75 + n2.g * 0.40) * (0.30 + 1.1 * K) - thin) * mix(1.8, 1.1, K), 0.0, 1.0) * smoothstep(1.0, 0.72, r2);      // (the bent outline must not reach the quad's own)
      vec3 N = L.rgb * 2.0 - 1.0; N.z = sqrt(max(1.0 - dot(N.xy, N.xy), 0.0)); N.xy += (vec2(n.r, n2.r) * 0.9 + n2.gb * 0.4) * 0.6;
      float lit = clamp(dot(N, vL.xyz) * 0.60 + 0.46, 0.05, 1.0), fold = smoothstep(0.0, 0.55, L.b);
      col = vC * (uSun * (0.36 * lit * lit * mix(0.55, 1.0, fold) + 0.015 + vL.w * (1.0 - L.a)) + uAmb * (0.62 + 0.30 * dot(N.xy, vUp.xy) + 0.2 * fold)) + vC * vec3(9.0, 3.0, 0.8) * vFire * (0.6 + n.g) * (0.35 + 0.65 * clamp(0.6 - dot(N.xy, vUp.xy), 0.0, 1.0));
      // hot inside: it shows where the lobes meet; what is outside has turned to soot first
      float roll = 1.0 - N.z, T = heat * 1.60 - (1.15 - heat) * (0.55 * L.b + 0.55 * r2) - 0.12 - 0.40 * roll - n.r * 0.95 * (1.0 - 0.6 * heat) - n2.r * 0.28;
      vec3 e = burn(T) * step(0.01, heat) * mix(1.0 - 0.62 * roll, 1.0, smoothstep(0.8, 1.1, heat));      // (rolls turn dark toward their edges)
      col = mix(col, col * 0.25, smoothstep(0.05, 0.5, T)) + e;
      add = 0.35 * smoothstep(0.6, 1.1, T);
    } else if (kind < 1.5) {
      float y = vUv.y * 0.5 + 0.5, x = vUv.x + n.r * 0.55 * y, wide = (0.22 + 0.60 * pow(y, 0.7)) * (1.0 - 0.80 * smoothstep(0.66, 1.0, y));
      float body = 1.0 - abs(x) / max(wide, 0.02) + n.g * (1.5 + 1.5 * K) + n2.g * (0.9 + K) + n2.b * (0.25 + 0.5 * K) - 0.55 * K;
      a = smoothstep(0.0, mix(0.35, 1.0, K), body) * smoothstep(1.0, 0.82, y + n2.r * 0.25) * smoothstep(0.0, 0.06, y);
      float s = clamp(x / max(wide, 0.02) + n2.r * 1.2, -1.0, 1.0), lit = clamp((s * vL.x + sqrt(1.0 - s * s) * vL.z + vL.y) * 0.55 + 0.5 + n2.g * 0.7, 0.05, 1.0);
      col = vC * (uSun * (0.34 * lit * lit + 0.02) + uAmb * (0.85 + n.g * 0.5)) + burn(heat * (1.25 - y) - n.g * 0.5 - 0.1) * step(0.01, heat) + vC * vec3(9.0, 3.0, 0.8) * vFire * (1.1 - y) * (0.7 + n.g);
    } else if (kind < 2.5) {
      float r = sqrt(r2), front = r + n.r * 0.34 + n2.g * 0.16;
      float dust = smoothstep(1.0, 0.80, front) * mix(1.0, smoothstep(0.15, 0.85, front), 0.75 * smoothstep(0.0, 0.4, K)) * smoothstep(1.0, 0.92, r), torn = smoothstep(-0.32, 0.25, n.g + n2.g * 0.8 + 0.12);
      a = dust * torn; col = vC * (uSun * 0.30 * max(uSunDir.y, 0.0) * (1.0 + n2.g) + uAmb * 0.95);
      float glow = exp(-r2 * 7.0) * (1.0 - r2) * heat; add = step(0.001, heat); col = mix(col, vec3(3.2, 1.35, 0.42), add); a = mix(a, max(glow, 0.0), add);
    } else {
      float r = sqrt(r2), ang = atan(vUv.y, vUv.x), ray = pow(0.5 + 0.5 * sin(ang * 5.0 + own * 40.0 + 2.0 * sin(ang * 3.0 + own * 9.0)), 3.0);
      float g = exp(-r2 * 26.0) * 1.3 + exp(-r * mix(9.0, 5.0, ray)) * 0.55 * max(1.0 - r2, 0.0);
      a = clamp(g, 0.0, 1.0); add = 1.0; col = mix(vec3(6.0, 2.6, 0.7), vec3(9.0, 8.2, 6.6), smoothstep(0.15, 0.7, g)) * step(r, 1.0);
    }
    a = clamp(a, 0.0, 1.0) * vS.x * mix(smoothstep(0.0, 1.0, vUp.z), 1.0, max(add, ring));
    if (a < 0.006) discard;
${FS_OUT}
  }`;

// an eight-sided piece just round the picture: a fifth less to cover than a square
const OCT = { position: [], index: [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 7] };
for (let i = 0; i < 8; i++) { const a = (i + 0.5) * Math.PI / 4; OCT.position.push(Math.cos(a) * 1.0824, Math.sin(a) * 1.0824, 0); }

export function createBursts({ n, lit: LIVE, light, wind, veil, streaks, camera, small }) {
  const pool = createPool({
    name: 'weapon-burst', n, order: 7, places: [0], shape: OCT, vs: VS, fs: FS,
    layout: [['aFrom', 4], ['aVel', 4], ['aSize', 4], ['aCol', 4], ['aHow', 4], ['aMore', 4], ['aLand', 3]],
    uniforms: { ...light.U, uWind: wind, uKeep: { value: 1.2 }, tLobes: { value: lobeTexture() }, tNoise: { value: noiseTexture() } },
  });
  const { data, stride } = pool, home = pool.mesh.position, U = pool.uniforms, W = wind.value;
  const MAX = 64, row = new Float32Array(MAX * stride), share = new Float32Array(SHARES), r = seeded(41);
  const part = small ? 0.5 : 1;                          // (phones: half the pieces, a little larger)
  const fat = small ? 1.22 : 1;
  let gx = 0, gz = 0, used = 0, top = 0, until = -1e9, cover = 0, now = 0, cx = 0, cy = 0, cz = 0, look = 0;
  // the bursts themselves: where, when born, when they must be gone, from where their rows were sorted; and as they are now: a ball round their smoke
  const G = Array.from({ length: GROUPS }, () => ({ on: false, x: 0, y: 0, z: 0, born: 0, gone: 0, rows: 0, ex: 0, ey: 0, ez: 1, d: 0, rank: 0, r: 0, seen: 0, lo: new Float64Array(3), hi: new Float64Array(3) }));
  const gid = new Uint8Array(n), near = new Float32Array(n), line = new Uint16Array(n), rank = new Uint8Array(GROUPS), copy = new Float32Array(n * stride), gid2 = new Uint8Array(n), near2 = new Float32Array(n);

  const begin = (p, t) => { used = 0; gx = gz = 0; now = t; cx = p.x; cy = p.y; cz = p.z; };
  const count = (k) => Math.max(1, Math.round(k * part));
  function put(kind, x, y, z, vx, vy, vz, slow, s0, s1, life, R, G, B, heat, rise, dense, over, cool, turn, rank, late, delay = 0) {
    if (used >= MAX) return;
    const j = used * stride; used++;
    if (kind === PUFF) { s0 *= fat; s1 *= fat; }
    if (over < NO_FLOOR) y += gx * x + gz * z;
    row[j] = cx + x - home.x; row[j + 1] = cy + y - home.y; row[j + 2] = cz + z - home.z; row[j + 3] = now + delay;
    row[j + 4] = vx; row[j + 5] = vy; row[j + 6] = vz; row[j + 7] = slow;
    row[j + 8] = s0; row[j + 9] = s1; row[j + 10] = life; row[j + 11] = kind;
    row[j + 12] = R; row[j + 13] = G; row[j + 14] = B; row[j + 15] = heat;
    row[j + 16] = r(); row[j + 17] = rise; row[j + 18] = dense; row[j + 19] = over < NO_FLOOR ? over + y - gx * x - gz * z : NO_FLOOR; row[j + 24] = gx; row[j + 25] = gz; row[j + 26] = 0;
    row[j + 20] = cool; row[j + 21] = turn; row[j + 22] = rank; row[j + 23] = late;
    if (now + delay + life > until) until = now + delay + life;
  }
  /** How near the row at j of D is to the eye within its burst: by where it will stand once it has slowed down. The ring lies under all, the flash over all. */
  function depth(D, j, g) {
    const q = Math.max(D[j + 7], 0.3), kind = D[j + 11];
    return (D[j] + home.x - g.x + D[j + 4] / q) * g.ex + (D[j + 1] + home.y - g.y + D[j + 5] / q) * g.ey + (D[j + 2] + home.z - g.z + D[j + 6] / q) * g.ez
      + (kind === RING ? -1e6 : kind === FLASH ? 1e6 : D[j + 15] > 0.7 ? 5 : kind === JET && D[j + 19] >= NO_FLOOR ? -30 : 0);      // (the hot ones a little forward: the fire shows between the spikes; threads of smoke start behind it)
  }
  const dead = (i, t) => { const j = i * stride, z = data[j + 26]; return t > data[j + 3] + data[j + 10] || (z > 0 && t > z) || !G[gid[i]].on; };
  function from(g) { const e = camera.matrixWorld.elements, x = e[12] - g.x, y = e[13] - g.y, z = e[14] - g.z, l = Math.hypot(x, y, z) || 1; g.d = l; g.nx = x / l; g.ny = y / l; g.nz = z / l; }
  /** The bursts from far to near. true: their order is another than before. */
  function order() {
    let k = 0, other = false; for (let i = 0; i < GROUPS; i++) if (G[i].on) { from(G[i]); let q = k++; while (q > 0 && G[rank[q - 1]].d < G[i].d) { rank[q] = rank[q - 1]; q--; } rank[q] = i; }
    for (let i = 0; i < k; i++) { if (G[rank[i]].rank !== i) other = true; G[rank[i]].rank = i; } return other;
  }
  /** The rows by burst, then within it; the dead ones go. */
  function arrange(t) {
    let m = 0; for (let i = 0; i < top; i++) if (!dead(i, t)) {
      let q = m++; const g = G[gid[i]].rank, z = near[i];
      while (q > 0) { const o = line[q - 1], h = G[gid[o]].rank; if (h < g || (h === g && near[o] <= z)) break; line[q] = o; q--; } line[q] = i;
    }
    for (const g of G) g.rows = 0;
    for (let i = 0; i < m; i++) { const o = line[i]; for (let k = 0, a = i * stride, b = o * stride; k < stride; k++) copy[a + k] = data[b + k]; gid2[i] = gid[o]; near2[i] = near[o]; G[gid[o]].rows++; }
    copy.fill(0, m * stride, Math.max(m, top) * stride); data.set(copy); gid.set(gid2); near.set(near2); if (top) { pool.touch(0); pool.touch(Math.max(m, top) - 1); } top = m;
    for (const g of G) if (g.on && !g.rows) g.on = false;
  }
  /** The oldest burst that is not yet on its way out, or of all. */
  function oldest(all) { let o = null; for (const g of G) if (g.on && (all || !g.gone) && (!o || g.born < o.born)) o = g; return o; }
  function leave(g, t) { g.gone = t + FADE; const k = G.indexOf(g); for (let i = 0; i < top; i++) if (gid[i] === k) { data[i * stride + 26] = g.gone; pool.touch(i); } }
  function commit() {
    arrange(now); let k = G.findIndex((g) => !g.on);
    // one after the other faster than the old ones fade: the new one comes with fewer pieces (the high ranks stay away)
    for (let most = 0.9; top + used > n && most > 0.35; most -= 0.1) { let m = 0; for (let i = 0; i < used; i++) if (row[i * stride + 22] < most) { if (m !== i) row.copyWithin(m * stride, i * stride, (i + 1) * stride); m++; } used = m; }
    while (k < 0 || top + used > n) { const g = oldest(true); g.on = false; arrange(now); k = G.findIndex((h) => !h.on); }      // (no room even so)
    const g = G[k]; g.x = cx; g.y = cy; g.z = cz; from(g); g.ex = g.nx; g.ey = g.ny; g.ez = g.nz;
    let lit = used; for (const h of G) if (h.on && !h.gone) lit += h.rows; for (let o; lit > LIVE && (o = oldest(false));) { lit -= o.rows; leave(o, now); }
    g.on = true; g.born = now; g.gone = 0; g.r = 0;
    for (let i = 0; i < used; i++, top++) { const a = i * stride, b = top * stride; for (let q = 0; q < stride; q++) data[b + q] = row[a + q]; gid[top] = k; near[top] = depth(data, b, g); pool.touch(top); }
    used = 0; order(); arrange(now);
  }
  let ux = 0, uy = 0, uz = 0;
  /** A way at random, evenly over the ball; low: over the ground only. */
  function anyWay(low = -1) { uy = low + (1 - low) * r(); const a = r() * 6.2832, s = Math.sqrt(Math.max(0, 1 - uy * uy)); ux = Math.cos(a) * s; uz = Math.sin(a) * s; }
  const some = (a, b) => a + (b - a) * r();

  function sparks(p, vx, vy, vz, k, speed, S, low) {
    for (let i = count(k); i > 0; i--) { anyWay(low); const v = speed * some(0.35, 1); streaks.add(p.x, p.y, p.z, ux * v + vx, uy * v + vy, uz * v + vz, now, some(1.2, 2.6), some(0.35, 1.1), 0.07 * S, 0.018, 0, 6, 3.0, 0.8, 9.8); }
  }
  /** Torn metal or clods that fly out; the first `smoking` of them draw a thread of smoke behind them. */
  function pieces(p, vx, vy, vz, k, speed, S, low, smoking, over, R, G, B) {
    k = count(k); smoking = Math.min(count(smoking), k);
    for (let i = 0; i < k; i++) {
      anyWay(low); const v = speed * some(0.4, 1), q = 0.55, x = ux * v + vx, y = uy * v + vy, z = uz * v + vz;
      streaks.add(p.x, p.y, p.z, x, y, z, now, q, some(2.2, 3.6), some(0.10, 0.34) * S, 0, 1, R, G, B, 9.8);
      if (i < smoking) put(JET, 0, 0, 0, x, y, z, 1.1, 0.3 * S, some(1.5, 2.4) * S, some(1.8, 2.8), 0.13, 0.125, 0.12, 0.5, -5, 0.8, over, 0.1, 2.6, 0.5 * r(), 0.1);
    }
  }

  return {
    pool,
    /** In the air. S 1: a ball about 12 m across; v: what it moves with. fuel 0..1: how much burns besides the explosive. */
    air(p, v, t, S, fuel) {
      begin(p, t); const vx = v ? v.x : 0, vy = v ? v.y : 0, vz = v ? v.z : 0, F = NO_FLOOR, soot = 1 - 0.72 * fuel;      // (fuel burns for 0.45 · kg^1/3 seconds and 5.8 · kg^1/3 m wide, Roberts: 2.3 s at 30 m; its smoke is black)
      put(FLASH, 0, 0, 0, vx * 0.3, vy * 0.3, vz * 0.3, 6, 17 * S, 11 * S, 0.11, 1, 1, 1, 0, 0, 1, F, 1, 1, 0, 0);
      for (let i = count(13 + 9 * fuel), k = 0; k < i; k++) {           // the burning ball: hottest within, its outside cools first
        anyWay(); const f = Math.cbrt((k + 0.5) / i), s = (8 + 27 * f) * S * (1 + 0.4 * fuel), hot = 1.12 - 0.34 * f, life = some(2.6, 4.6) * (1 + 0.9 * fuel);
        put(PUFF, ux * S, uy * S, uz * S, ux * s + vx * 0.4, uy * s + vy * 0.4, uz * s + vz * 0.4, 5.5, 1.5 * S, some(3.8, 6.0) * S * (1 + 0.35 * fuel), life, 0.085 * soot, 0.078 * soot, 0.072 * soot, hot, some(1, 3) * (1 + fuel), 0.92, F, (0.21 - 0.09 * f) * (1 + 1.5 * fuel + 6 * fuel * fuel) * Math.sqrt(S), 3.2 - 1.7 * fuel, r(), 0.35);
      }
      for (let i = count(9 - 4 * fuel), k = 0; k < i; k++) {            // dark smoke that outlives it
        anyWay(); const s = some(18, 50) * S;
        put(PUFF, 0, 0, 0, ux * s + vx * 0.4, uy * s + vy * 0.4, uz * s + vz * 0.4, 5.5, 1.1 * S, some(4.0, 6.4) * S, some(3.5, 6) * (1 + 0.6 * fuel), 0.10 * soot, 0.094 * soot, 0.09 * soot, 0.62, some(0.4, 1.4) * (1 + fuel), 0.7, F, 0.07 * (1 + 4 * fuel * fuel), 3.6 - 2 * fuel, k / i, 0.2);
      }
      sparks(p, vx * 0.5, vy * 0.5, vz * 0.5, 12, 170, S, -1);
      pieces(p, vx * 0.5, vy * 0.5, vz * 0.5, 5, 80, S, -1, 2, F, 0.12, 0.12, 0.125);
      commit();
    },
    /** On the ground, p on its surface. S 1: spikes about 45 m high. (R, G, B): the earth's colour, linear; up: the ground's normal, or nothing (level). */
    ground(p, t, S, R, G, B, fuel, up) {
      begin(p, t); if (up) { const y = Math.max(up.y, 0.35); gx = -up.x / y; gz = -up.z / y; }
      const D = 0.42;                                       // (fresh earth is darker than the ground it lies under)
      put(RING, 0, 0, 0, 0, 0, 0, 1, 34 * S, 40 * S, 0.55 + 0.5 * fuel, 1, 1, 1, 1, 0, 1, 0, 0.16 + 0.3 * fuel, 1, 0.95, 0);
      put(RING, 0, 0, 0, 0, 0, 0, 1, 5 * S, 44 * S, 5.5, R, G, B, 0, 0, 0.62, 0, 1, 1.1, 0.6, 0);
      put(FLASH, 0, 3 * S, 0, 0, 8, 0, 4, 30 * S, 20 * S, 0.12, 1, 1, 1, 0, 0, 1, 0, 1, 1, 0, 0);
      for (let i = count(17), k = 0; k < i; k++) {                      // spikes of earth, a fan
        const a = (k + r()) / i * 6.2832, lean = some(0.05, 0.9), s = some(56, 88) * Math.sqrt(S) * (1.15 - 0.45 * lean), h = Math.sin(lean) * s;
        put(JET, Math.cos(a) * S, 0, Math.sin(a) * S, Math.cos(a) * h, Math.cos(lean) * s, Math.sin(a) * h, 1.15 / Math.sqrt(S), 2.6 * S, some(7.5, 12) * S, some(2.4, 3.8), R * D, G * D, B * D, 0.5, -9.8 * 0.95, 0.95, 0, 0.09, 1.5, k / i * 0.8, 0.25);
      }
      for (let i = count(8 + 8 * fuel), k = 0; k < i; k++) {            // the fireball
        anyWay(0); const s = some(26, 56) * S;
        put(PUFF, ux * S, 1.5 * S, uz * S, ux * s, uy * s * 1.1 + 9, uz * s, 4.2, 2.6 * S, some(5.5, 8.6) * S, some(2.4, 4.2), 0.075, 0.066, 0.058, some(0.86, 1.04), some(3, 7), 0.95, 0, some(0.2, 0.34) * (1 + 1.6 * fuel + 3 * fuel * fuel * fuel) * Math.sqrt(S), 2.6 - 1.2 * fuel, k / i, 0.35);
      }
      for (let i = count(13), k = 0; k < i; k++) {                      // the skirt along the ground
        const a = (k + r()) / i * 6.2832, s = some(14, 44) * S;
        put(PUFF, Math.cos(a) * 2 * S, 1.2 * S, Math.sin(a) * 2 * S, Math.cos(a) * s, some(0, 3) + (gx * Math.cos(a) + gz * Math.sin(a)) * s, Math.sin(a) * s, 1.7, 1.8 * S, some(6, 10.5) * S, some(5, 8), R * 0.8, G * 0.8, B * 0.8, 0, some(0.3, 1.2), 0.66, 0, 1, 1.15, k / i, 0.1, 0.04);
      }
      for (let i = count(14), k = 0; k < i; k++) {                      // the column
        const f = (k + 0.5) / i, a = r() * 6.2832, w = some(0, 5) * S;
        put(PUFF, Math.cos(a) * w, 2 * S, Math.sin(a) * w, Math.cos(a) * 9 * S, f * 40 * S, Math.sin(a) * 9 * S, 1.3, 3 * S, some(8, 13) * S * (0.8 + 0.4 * f), some(6.5, 11), R * D * 1.15, G * D * 1.15, B * D * 1.15, 0.32 * (1 - f), some(1.6, 3.6), 0.86, 0, 0.16, 1.55, k / i, 0.2, 0.05);
      }
      sparks(p, 0, 12, 0, 9, 110, S, 0.1);
      pieces(p, 0, 8, 0, 9, 66 * Math.sqrt(S), S * 1.5, 0.25, 0, 0, R * 0.4, G * 0.4, B * 0.4);
      commit();
    },
    /** On water. S 1: a column about 50 m high. */
    water(p, t, S) {
      begin(p, t); const R = 0.86, G = 0.9, B = 0.92;
      put(RING, 0, 0, 0, 0, 0, 0, 1, 5 * S, 34 * S, 8, R, G, B, 0, 0, 0.8, 0, 1, 1, 0.3, 0);
      put(FLASH, 0, 1.5 * S, 0, 0, 5, 0, 4, 17 * S, 12 * S, 0.08, 1, 1, 1, 0, 0, 0.7, 0, 1, 1, 0, 0);
      for (let i = count(22), k = 0; k < i; k++) {                      // white spikes, the steep ones highest
        const a = r() * 6.2832, lean = k < i * 0.35 ? some(0.0, 0.16) : some(0.2, 1.0), s = (k < i * 0.35 ? some(76, 104) : some(48, 66)) * Math.sqrt(S) * (1.05 - 0.25 * lean), h = Math.sin(lean) * s;
        put(JET, Math.cos(a) * 1.5 * S, 0, Math.sin(a) * 1.5 * S, Math.cos(a) * h, Math.cos(lean) * s, Math.sin(a) * h, 1.25 / Math.sqrt(S), 2.6 * S, some(7, 11.5) * S, some(2.8, 4.4), R, G, B, 0, -9.8 * 0.85, 0.85, 0, -1, 1, k / i * 0.8, 0.2);
      }
      for (let i = count(12), k = 0; k < i; k++) {                      // the veil it leaves
        const f = (k + 0.5) / i, a = r() * 6.2832;
        put(PUFF, 0, 2 * S, 0, Math.cos(a) * 5 * S, f * 48 * S, Math.sin(a) * 5 * S, 1.5, 1.6 * S, some(4.6, 7.4) * S, some(3.4, 5.6), R, G, B, 0, -some(1.5, 4), 0.42, 0, -1, 1, k / i, 0, 0.12);
      }
      for (let i = count(11), k = 0; k < i; k++) {                      // the surge at its foot
        const a = (k + r()) / i * 6.2832, s = some(13, 26) * S;
        put(PUFF, Math.cos(a) * 2 * S, S, Math.sin(a) * 2 * S, Math.cos(a) * s, some(1, 6), Math.sin(a) * s, 1.5, 1.6 * S, some(4, 6.5) * S, some(3.5, 5.5), R, G, B, 0, -0.4, 0.6, 0, -1, 1, k / i, 0, 0.1);
      }
      commit();
    },
    /** Pieces alone, some of them smoking; over: how high above the ground (m), or nothing. */
    debris(p, v, t, S, over) {
      begin(p, t); const vx = v ? v.x : 0, vy = v ? v.y : 0, vz = v ? v.z : 0;
      pieces(p, vx, vy, vz, 10, 34, S, -0.6, 5, over ?? NO_FLOOR, 0.13, 0.13, 0.135); commit();
    },
    alive: (t) => t <= until,
    get cover() { return cover; },
    /** Once per frame: how many screens all the quads together cover, and from that how many of them stay; the order of the bursts; the balls round them. */
    budget(t, dt) {
      const e = camera.matrixWorld.elements, P = camera.projectionMatrix.elements, px = P[0], py = P[5]; let sum = 0;
      if (t > until && !top) { for (const v of veil.value) v.w = 0; return; }
      if (dt > 0 && (look -= dt) <= 0) {
        look = 0.2; let turn = order();
        for (const g of G) if (g.on && g.nx * g.ex + g.ny * g.ey + g.nz * g.ez < 0.75) { turn = true; g.ex = g.nx; g.ey = g.ny; g.ez = g.nz; const k = G.indexOf(g); for (let i = 0; i < top; i++) if (gid[i] === k) near[i] = depth(data, i * stride, g); }
        if (turn || t > until) arrange(t);
      }
      share.fill(0); for (const g of G) { g.lo.fill(1e9); g.hi.fill(-1e9); }
      for (let i = 0; i < top; i++) {
        const j = i * stride, life = data[j + 10], age = t - data[j + 3], kind = data[j + 11]; if (age < 0 || dead(i, t)) continue;
        const q = Math.max(data[j + 7], 1e-3), c = (1 - Math.exp(-q * age)) / q, K = age / life, s0 = data[j + 8], s1 = data[j + 9], fall = data[j + 17], climb = life * 0.45, w = kind === RING ? 0 : age - c;
        let s = s0 + (s1 - s0) * (kind === PUFF ? 0.62 * (1 - Math.exp(-age * 5)) + 0.38 * Math.sqrt(K) : kind === RING ? 1 - Math.exp(-3.2 * K) : Math.pow(K, 0.45));
        const X = data[j] + home.x + data[j + 4] * c + W.x * w, Z = data[j + 2] + home.z + data[j + 6] * c + W.z * w; let Y = data[j + 1] + home.y + data[j + 5] * c + (fall > 0 ? fall * climb * (1 - Math.exp(-age / climb)) * Math.min(1, age * 1.4) : fall * (age - c));
        const land = data[j + 1] - data[j + 19] + home.y + data[j + 24] * (X - home.x - data[j]) + data[j + 25] * (Z - home.z - data[j + 2]); if (Y < land) Y = land;
        if (kind === PUFF) { const g = G[gid[i]], r = s * 0.7; g.lo[0] = Math.min(g.lo[0], X - r); g.hi[0] = Math.max(g.hi[0], X + r); g.lo[1] = Math.min(g.lo[1], Y - r); g.hi[1] = Math.max(g.hi[1], Y + r); g.lo[2] = Math.min(g.lo[2], Z - r); g.hi[2] = Math.max(g.hi[2], Z + r); }
        const x = X - e[12], y = Y - e[13], z = Z - e[14], d = Math.hypot(x, y, z), D = -(x * e[8] + y * e[9] + z * e[10]); if (d < s * 0.3 + 2) continue;      // (the eye is in it: faded)
        let u = x * e[0] + y * e[1] + z * e[2], v = x * e[4] + y * e[5] + z * e[6], area, a, b, hu, hv;                    // on the picture: area (screens), middle and half sides (−1 .. 1)
        if (kind === JET) {
          const fx = data[j] + home.x + W.x * age * 0.3 - e[12], fy = data[j + 1] + home.y - e[13], fz = data[j + 2] + home.z + W.z * age * 0.3 - e[14], F = -(fx * e[8] + fy * e[9] + fz * e[10]); if (D < 1 && F < 1) continue;
          const D1 = Math.max(D, 1), F1 = Math.max(F, 1), u0 = (fx * e[0] + fy * e[1] + fz * e[2]) / F1 * px, v0 = (fx * e[4] + fy * e[5] + fz * e[6]) / F1 * py; u = u / D1 * px; v = v / D1 * py; const m = 2 / (D1 + F1), du = Math.abs(u - u0) / px, dv = Math.abs(v - v0) / py, L = Math.hypot(du, dv) || 1e-6;
          area = 1.79 * s * m * L * px * py / 4; a = (u + u0) / 2; b = (v + v0) / 2; hu = (du * 0.585 + 1.08 * s * m * dv / L) * px; hv = (dv * 0.585 + 1.08 * s * m * du / L) * py;
        } else {
          if (kind === FLASH) s = Math.min(s, d * 0.45);
          if (kind === RING) { const flat = Math.max(Math.abs(y) / d, 0.02), D1 = Math.max(D, s * 0.5); area = Math.min(1, 3.31 * s * s * flat * px * py / (4 * D1 * D1)); a = u / D1 * px; b = v / D1 * py; hu = 1.08 * s / D1 * px; hv = Math.max(hu * flat, 0.02); if (D < -s) continue; }
          else { if (D < 0.1) continue; const o = data[j + 16], bx = 0.80 + 0.45 * ((o * 53) % 1), by = 0.80 + 0.45 * ((o * 71) % 1); area = 3.31 * bx * by * s * s * px * py / (4 * D * D); a = u / D * px; b = v / D * py; hu = 1.02 * s / D * px; hv = 1.02 * s / D * py; }
        }
        const inU = Math.min(a + hu, 1) - Math.max(a - hu, -1), inV = Math.min(b + hv, 1) - Math.max(b - hv, -1); if (inU <= 0 || inV <= 0) continue;
        const cut = Math.min(1, inU / (2 * hu)) * Math.min(1, inV / (2 * hv)), part = Math.min(area * cut * (kind === JET ? (D < 6 ? 99 : 1.5 - 0.5 * cut) : 1), inU * inV / 4); sum += part; share[Math.min(SHARES - 1, (data[j + 22] * SHARES) | 0)] += part;      // (a spike is widest in the middle, and its ends are what lies outside; one that leans over the eye fills what it touches)
      }
      // the first ranks that together stay under the limit; a little more than what the soft edge of uKeep still lets through
      let keep = 1.2; cover = sum;
      if (sum > FULL) { let k = 0; cover = 0; while (k < SHARES && cover + share[k] <= FULL) cover += share[k++]; keep = k / SHARES - 0.08; }
      const u = U.uKeep; u.value = keep < u.value ? keep : u.value + (keep - u.value) * (dt > 0 ? Math.min(1, dt * 1.5) : 0);
      // the bursts that take most of the view, for what is drawn before or after them
      for (let k = 0; k < veil.value.length; k++) {
        let best = null, big = 0; for (const g of G) { if (!g.on || g.hi[0] < g.lo[0]) continue; const r = Math.max(g.hi[0] - g.lo[0], g.hi[1] - g.lo[1], g.hi[2] - g.lo[2]) / 2, a = r / Math.max(g.d, 1); if (g.seen !== -1 && a > big) { big = a; best = g; g.r = r; } }
        const v = veil.value[k]; if (!best) { v.w = 0; continue; } best.seen = -1; v.set((best.lo[0] + best.hi[0]) / 2 - home.x, (best.lo[1] + best.hi[1]) / 2 - home.y, (best.lo[2] + best.hi[2]) / 2 - home.z, best.r);
      }
      for (const g of G) g.seen = 0;
    },
    clear() { top = 0; until = -1e9; cover = 0; look = 0; U.uKeep.value = 1.2; for (const g of G) g.on = false; copy.fill(0); pool.clear(); },
    /** The clock begins again (nothing is in the air). */
    rewind() { this.clear(); },
  };
}
