// The two pictures the weapon effects read, made once at the start: a tile of cloud noise and four heaps of round lobes
// (a burst's smoke looks like a cauliflower: Rayleigh-Taylor lobes, bright in the folds while it burns).
import * as THREE from 'three';
import { seeded } from './random.js';

const N = 128;
let noiseTex = null, lobeTex = null;

/** Tileable value noise: r coarse (4 + 8 cells), g finer (8 + 16 + 32), b finest (32 + 64), 0..1 each. */
export function noiseTexture() {
  if (noiseTex) return noiseTex;
  const r = seeded(7), out = new Uint8Array(N * N * 4);
  const layer = (c) => {
    const g = Float32Array.from({ length: c * c }, r);
    return (x, y) => {
      const u = x / N * c, v = y / N * c, i = Math.floor(u), j = Math.floor(v), f = u - i, h = v - j;
      const s = f * f * (3 - 2 * f), t = h * h * (3 - 2 * h), i1 = (i + 1) % c, j1 = (j + 1) % c;
      return (g[i + j * c] * (1 - s) + g[i1 + j * c] * s) * (1 - t) + (g[i + j1 * c] * (1 - s) + g[i1 + j1 * c] * s) * t;
    };
  };
  const a = layer(4), b = layer(8), c = layer(16), d = layer(32), e = layer(64);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = (y * N + x) * 4, B = b(x, y), D = d(x, y);
    out[k] = 255 * (a(x, y) * 0.6 + B * 0.4);
    out[k + 1] = 255 * (B * 0.5 + c(x, y) * 0.32 + D * 0.18);
    out[k + 2] = 255 * (D * 0.6 + e(x, y) * 0.4); out[k + 3] = 255;
  }
  noiseTex = finish(new THREE.DataTexture(out, N, N));
  noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping;
  return noiseTex;
}
function finish(t) { t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; }

/** 2 × 2 heaps. rg: which way the surface faces (x right, y up), b: 0 in a fold .. 1 on top of a lobe, a: how thick. */
export function lobeTexture() {
  if (lobeTex) return lobeTex;
  const S = N * 2, out = new Uint8Array(S * S * 4), r = seeded(23), no = noiseTexture().image.data;
  const H = new Float32Array(N * N), T = new Float32Array(N * N), F = new Float32Array(N * N);
  const nz = (x, y, q, f, c) => no[((((y * f) | 0) + q * 31 & 127) * N + (((x * f) | 0) + q * 57 & 127)) * 4 + c] / 255 - 0.5;
  const at = (x, y) => H[Math.min(N - 1, Math.max(0, y)) * N + Math.min(N - 1, Math.max(0, x))];
  for (let q = 0; q < 4; q++) {
    H.fill(0); T.fill(0); F.fill(0);
    // big lobes in the middle, small ones on top of them and round the edge; the highest one wins (a fold where two meet)
    for (let i = 0; i < 90; i++) {
      const f = (i + 0.5) / 90, small = i % 3 > 0, a = i * 2.39996 + q * 1.7 + r() * 0.9, d = 0.74 * Math.sqrt(f) * (0.8 + 0.3 * r());
      const w = Math.min(0.96 - d, (small ? 0.17 : 0.34) * (0.65 + 0.6 * r()) * (1.1 - 0.35 * f)); if (w <= 0.03) continue;
      const cx = Math.cos(a) * d, cy = Math.sin(a) * d, cz = 0.75 * Math.sqrt(Math.max(0, 1 - d * d * 1.3)) + (small ? 0.06 : -0.12);
      const px = (cx + 1) * N / 2, py = (cy + 1) * N / 2, R = w * N / 2;
      for (let y = Math.max(0, Math.floor(py - R)); y < Math.min(N, py + R); y++) for (let x = Math.max(0, Math.floor(px - R)); x < Math.min(N, px + R); x++) {
        const dx = (x + 0.5 - px) / R, dy = (y + 0.5 - py) / R, h2 = 1 - dx * dx - dy * dy; if (h2 <= 0) continue;
        const h = Math.sqrt(h2), z = cz + h * w, k = y * N + x;
        if (z > H[k]) { H[k] = z; F[k] = h; }
        T[k] += h * w * 2.4;
      }
    }
    for (let k = 0; k < H.length; k++) H[k] += nz(k % N, (k / N) | 0, q, 1.7, 1) * 0.05;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = (x + 0.5) / N * 2 - 1, v = (y + 0.5) / N * 2 - 1, k = y * N + x, o = (((q >> 1) * N + y) * S + (q & 1) * N + x) * 4;
      let a = -(at(x + 1, y) - at(x - 1, y)) * N / 4 * 0.75 + u * 0.5, b = -(at(x, y + 1) - at(x, y - 1)) * N / 4 * 0.75 + v * 0.5;
      const m = Math.hypot(a, b), g = m > 1.5 ? 1.5 / m : 1; a *= g; b *= g; const l = 1 / Math.sqrt(a * a + b * b + 1), rr = u * u + v * v;
      const edge = Math.min(1, Math.max(0, 1 - rr) * 3);
      out[o] = 127.5 + 127.5 * a * l; out[o + 1] = 127.5 + 127.5 * b * l;
      out[o + 2] = 255 * Math.min(1, Math.max(0, F[k] + nz(x, y, q, 2.1, 1) * 0.3));
      out[o + 3] = rr > 0.98 ? 0 : 255 * Math.min(1, Math.max(0, (1 - Math.exp(-T[k] * 1.5)) * Math.sqrt(edge) + nz(x, y, q, 1.3, 1) * 0.25 * edge));
    }
  }
  return (lobeTex = finish(new THREE.DataTexture(out, S, S)));
}
