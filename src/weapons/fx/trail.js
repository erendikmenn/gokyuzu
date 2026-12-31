// Smoke trails: behind a rocket motor (white, thick, short lived here) and behind something that burns (dark). Every trail is a
// ring of curved strips in one instanced draw. Neighbours share their end point, its direction and its age, so the strip has no
// kinks or gaps at 40 m a piece; the vertex shader widens it, lets the wind take it and makes it waver. Unlike src/app/smoke.js the
// anchor is the player alone: two trails kilometres apart do not pull the buffer to and fro.
//
// Pictures it is measured against: a solid motor's trail is a dense white rope with round lumps about as long as it is wide, sharp
// on the sunny side and blue-grey on the other; after a few seconds it bends, tears into beads and thins out.
import * as THREE from 'three';
import { createPool, PREMULTIPLIED, VS_VEIL, VS_HEAD, VS_TAIL, FS_OUT } from './pool.js';
import { noiseTexture } from './textures.js';

export const TRAIL = { desktop: { segments: 128, length: 40, life: 5 }, phone: { segments: 64, length: 80, life: 5 } };

const VS = /* glsl */`${VS_HEAD}${VS_VEIL}
  attribute vec4 aP0, aP1, aD0, aD1;       // ends (from the mesh) and when they were left; the way there and how far along the trail (m)
  attribute vec4 aLook;                    // how thick at either end, how dark (0 white .. 1 soot; −1: the tan smoke of a gun), how wide
  uniform float uLife, uBack; uniform vec3 uWind, uSun, uAmb, uSunDir;
  varying vec3 vP; varying vec4 vL; varying vec3 vK; varying vec3 vC; varying float vAlong;
  void main() {
    float x = position.x, L = distance(aP0.xyz, aP1.xyz), x2 = x * x, x3 = x2 * x;
    float age = max(uTime - mix(aP0.w, aP1.w, x), 0.0), s = mix(aD0.w, aD1.w, x), k = age / uLife;
    vec3 t0 = aD0.xyz * L, t1 = aD1.xyz * L;
    vec3 p = (2.0 * x3 - 3.0 * x2 + 1.0) * aP0.xyz + (x3 - 2.0 * x2 + x) * t0 + (3.0 * x2 - 2.0 * x3) * aP1.xyz + (x3 - x2) * t1;
    vec3 way = normalize((6.0 * x2 - 6.0 * x) * (aP0.xyz - aP1.xyz) + (3.0 * x2 - 4.0 * x + 1.0) * t0 + (3.0 * x2 - 2.0 * x) * t1 + vec3(0.0, 0.0, 1e-5));
    p += uWind * age + vec3(sin(s * 0.043) + 0.6 * sin(s * 0.019 + 2.0), 0.7 * sin(s * 0.037 + 1.0) + 0.5 * sin(s * 0.081), sin(s * 0.029 + 4.0) + 0.5 * sin(s * 0.067)) * 0.42 * age * smoothstep(0.1, 1.2, age);
    vec3 eye = fxEye() - p; float d = length(eye); eye /= max(d, 1e-3);
    vec3 side = cross(way, eye); float sl = length(side); side = sl > 1e-3 ? side / sl : normalize(cross(way, vec3(0.31, 0.9, 0.2)));
    float r = aLook.w * (0.28 + 1.5 * sqrt(age)) * (1.0 + 0.16 * sin(s * 0.11) * sin(s * 0.047 + 1.0)), least = fxPixel(d) * 0.8;
    float thick = mix(aLook.x, aLook.y, x); thick *= smoothstep(0.0, 0.7, thick);      // (it begins thin, not with a cut)
    // what fades does so in strength and keeps its width: a strip that narrows from one corner to the next shows a notch. It has no width only
    // where the corners beside it are gone too (one piece is a fifth of L long)
    float next = 0.25 * L, on = step(1e-4, aLook.x + aLook.y) * step(uTime - aP1.w, uLife) * step(4.0, d + next);
    // the same smoke over a wider rope; seen along the rope there is more of it in the way
    float tau = thick * 5.0 / (0.55 + r) * pow(1.0 - min(k, 1.0), 1.4) / max(sl, 0.18) * min(r / least, 1.0) * smoothstep(4.0, mix(80.0, 22.0, smoothstep(0.1, 0.6, sl)), d);
    float behind = fxBehind(p, fxEye(), 0.0); on *= mix(1.0, step(1e-4, fxBehind(p, fxEye(), next)), uBack); tau *= mix(1.0 - behind, behind, uBack);      // (drawn twice: what lies behind a burst before it, the rest after)
    p += side * position.y * max(r, least) * 1.25 * on;
    vAlong = clamp(dot(way, eye) / max(sl, 0.05), -5.0, 5.0) * r;
    vP = vec3(s, position.y * 1.25, max(r, least));
    vL = vec4(dot(side, uSunDir), dot(eye, uSunDir), side.y, eye.y);
    vK = vec3(tau, k, exp(-age * 22.0) * thick * (1.0 - abs(aLook.z)));
    vC = mix(vec3(0.93, 0.93, 0.92), aLook.z < 0.0 ? vec3(0.66, 0.47, 0.34) : vec3(0.075, 0.068, 0.062), abs(aLook.z));
${VS_TAIL}
  }`;
const FS = /* glsl */`
  #include <common>
  #include <fog_pars_fragment>
  #include <logdepthbuf_pars_fragment>
  uniform sampler2D tNoise; uniform vec3 uSun, uAmb;
  varying vec3 vP; varying vec4 vL; varying vec3 vK; varying vec3 vC; varying float vAlong;
  void main() {
    #include <logdepthbuf_fragment>
    // lumps about as long as the rope is wide: two sizes in metres, the small one leaves as it widens
    // where the look meets the round of the rope: from behind, a ring of lumps shows as a ring and not as a comb
    float round = sqrt(max(1.0 - vP.y * vP.y, 0.0)), slant = smoothstep(0.5, 2.5, abs(vAlong) / vP.z);
    vec2 q = vec2(vP.x + vAlong * round, vP.y * vP.z);
    float turn = asin(clamp(vP.y, -1.0, 1.0)) * 0.11;                               // (and round it: lumps, not threads of a screw)
    vec3 big = texture2D(tNoise, vec2(q.x * mix(0.016, 0.011, slant), mix(q.y * 0.034, turn, slant)) + 0.13).rgb - 0.5, fine = texture2D(tNoise, vec2(q.x * mix(0.050, 0.030, slant), mix(q.y * 0.083, turn * 2.3, slant))).rgb - 0.5;
    float soft = smoothstep(0.05, 0.75, vK.y), n = big.g * 1.1 * (1.0 + 0.1 * slant) + (fine.g * 0.75 + fine.b * 0.18) * (1.0 - 0.35 * slant);
    float y = vP.y, e = 1.0 - y * y + n * mix(0.75, 1.9, soft) - 0.10 * soft;
    float body = smoothstep(0.0, mix(0.35, 1.1, soft), e), a = body * (1.0 - exp(-vK.x * max(e, 0.0)));
    a *= smoothstep(1.25, 1.02, abs(y));
    if (a < 0.006) discard;
    float up = clamp(y + (big.r * 0.9 + fine.r * 0.7) * (1.0 - 0.2 * slant), -1.0, 1.0), to = sqrt(1.0 - up * up);
    float lit = clamp((up * vL.x + to * vL.y) * 0.62 + 0.50 + n * mix(0.35, 0.6, slant), 0.06, 1.0), sky = 0.86 + 0.22 * (up * vL.z + to * vL.w);
    float through = pow(max(-vL.y, 0.0), 3.0) * (1.0 - a) * 0.35;             // (the sun behind it: thin edges light up)
    vec3 col = vC * (uSun * (0.33 * lit * lit + 0.02 + through) + uAmb * sky);
    col += vec3(5.0, 2.1, 0.62) * vK.z * (0.7 + n);                           // (lit by the flame it comes out of)
    float add = 0.0;
${FS_OUT}
  }`;

// a strip of five pieces along x 0..1
const STEPS = 5, shape = { position: [], index: [] };
for (let i = 0; i <= STEPS; i++) shape.position.push(i / STEPS, -1, 0, i / STEPS, 1, 0);
for (let i = 0; i < STEPS; i++) { const k = i * 2; shape.index.push(k, k + 2, k + 3, k, k + 3, k + 1); }

export function createTrails({ slots, preset, light, wind, veil }) {
  const P = TRAIL[preset], n = P.segments;
  const pool = createPool({
    name: 'weapon-trail', n: slots * n, parts: slots, order: 8, places: [0, 4], shape, vs: VS, fs: FS,
    layout: [['aP0', 4], ['aP1', 4], ['aD0', 4], ['aD1', 4], ['aLook', 4]],
    uniforms: { ...light.U, uWind: wind, uLife: { value: P.life }, uBack: { value: 0 }, uVeil: veil, tNoise: { value: noiseTexture() } },
  });
  // the same rows and the same program once more, under the bursts; everything but uBack is shared
  const back = new THREE.Mesh(pool.mesh.geometry, new THREE.ShaderMaterial({ name: 'weapon-trail', uniforms: { ...pool.uniforms, uBack: { value: 1 } }, vertexShader: VS, fragmentShader: FS, fog: true, ...PREMULTIPLIED }));
  back.name = 'weapon-trail-back'; back.material.customProgramCacheKey = pool.material.customProgramCacheKey; back.frustumCulled = false; back.renderOrder = 6; back.castShadow = back.receiveShadow = false; back.visible = false;
  back.onBeforeRender = pool.mesh.onBeforeRender; back.onAfterRender = pool.mesh.onAfterRender; pool.mesh.add(back);
  const { data, stride } = pool, o = pool.mesh.position;
  const S = Array.from({ length: slots }, () => ({ next: 0, on: false, ended: -1e9, s: 0, x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1, t: 0, thick: 0 }));
  let last = -1e9;
  /** The piece from the last point left to p. */
  function write(k, p, d, now, thick, dark, wide, far) {
    const T = S[k], i = k * n + T.next, j = i * stride;
    data[j] = T.x - o.x; data[j + 1] = T.y - o.y; data[j + 2] = T.z - o.z; data[j + 3] = T.t;
    data[j + 4] = p.x - o.x; data[j + 5] = p.y - o.y; data[j + 6] = p.z - o.z; data[j + 7] = now;
    data[j + 8] = T.dx; data[j + 9] = T.dy; data[j + 10] = T.dz; data[j + 11] = T.s;
    data[j + 12] = d.x; data[j + 13] = d.y; data[j + 14] = d.z; data[j + 15] = T.s + far;
    data[j + 16] = T.thick; data[j + 17] = thick; data[j + 18] = dark; data[j + 19] = wide;
    pool.touch(i);
  }
  const keep = (T, p, d, now, thick) => { T.x = p.x; T.y = p.y; T.z = p.z; T.dx = d.x; T.dy = d.y; T.dz = d.z; T.t = now; T.thick = thick; };
  return {
    pool, back, preset: P,
    /** Where the smoke leaves now (p) and which way its source goes (d, unit); once per frame. */
    emit(k, p, d, now, thick, dark = 0, wide = 1) {
      const T = S[k]; last = now;
      if (!T.on) { T.on = true; keep(T, p, d, now, 0); }
      const far = Math.hypot(p.x - T.x, p.y - T.y, p.z - T.z);
      if (far > 600) { keep(T, p, d, now, 0); return; }                      // (it was put somewhere else: no strip across the map)
      write(k, p, d, now, thick, dark, wide, far);
      if (far >= P.length || (far > 1 && now - T.t > P.life / 24)) { T.next = (T.next + 1) % n; T.s += far; keep(T, p, d, now, thick); }
    },
    end(k, now) { const T = S[k]; if (!T.on) return; T.on = false; T.ended = now; T.next = (T.next + 1) % n; },
    /** Free again: ended, and its smoke has gone. */
    idle(k, now) { return !S[k].on && now - S[k].ended > P.life; },
    dispose() { back.material.dispose(); pool.dispose(); },
    alive(now) { return now - last <= P.life; },
    clear() { for (const T of S) { T.on = false; T.next = 0; T.s = 0; T.ended = -1e9; } last = -1e9; pool.clear(); },
    /** The clock begins again (nothing is in the air). The rows go too: left from "later" than now, they would be drawn as new. */
    rewind() { this.clear(); },
  };
}
