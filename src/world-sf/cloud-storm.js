// The light of a storm (when and where: lightning.js): what it does to the clouds, the rain, the ground and the aircraft, and the channel one
// sees under the cloud. Nothing here ever makes the whole picture white: the light at a point is capped, and much lower for an eye in the
// cloud, where the flash is all one sees (BRIGHTEST).
import * as THREE from 'three';
import { createLightning, boltPath } from './lightning.js';

/** GLSL: stormLight(p, near) -> the light of a discharge that reaches p through the air; near: m^2 over which it has halved. */
export const STORM_GLSL = /* glsl */`
uniform vec4 uBolt[2]; uniform vec3 uBoltC; uniform float uBoltTop;   // x, y, z, how bright 0 .. 1; colour; no point gets more light than this
vec3 stormLight(vec3 p, float near) {
  if (uBolt[0].w <= 0.0) return vec3(0.0);
  float s = 0.0; for (int i = 0; i < 2; i++) { vec3 d = p - uBolt[i].xyz; float r2 = dot(d, d); s += uBolt[i].w * exp(-sqrt(r2) / 5200.0) / (1.0 + r2 / near); }
  return min(s, uBoltTop) * uBoltC;
}
`;
/** The most light at a point: seen from outside, a storm is a part of the picture; to an eye in the cloud it is all of it, and there the flash is a dull glow. */
export const BRIGHTEST = { outside: 0.85, inside: 0.2 };
/** The uniforms every shader with STORM_GLSL shares. Dark until a storm lights them: rain without one has nobody to put them out (and w is 1 if not said). */
export const stormUniforms = (night) => ({ uBolt: { value: [new THREE.Vector4(0, 0, 0, 0), new THREE.Vector4(0, 0, 0, 0)] }, uBoltTop: { value: BRIGHTEST.outside }, uBoltC: { value: night ? new THREE.Vector3(0.95, 1.02, 1.42) : new THREE.Vector3(1.25, 1.35, 1.75) } });

const PIECES = 320;
/** The channel: every piece of it a bar with round ends, worked out in pixels: a white core at least a pixel wide and the air that glows round it. */
function createBolt(front) {
  const g = new THREE.BufferGeometry(), a = new Float32Array(PIECES * 16), b = new Float32Array(PIECES * 16), corner = new Float32Array(PIECES * 8), index = new Uint16Array(PIECES * 6);
  for (let k = 0; k < PIECES; k++) { corner.set([-1, 0, 1, 0, -1, 1, 1, 1], k * 8); index.set([0, 1, 2, 2, 1, 3].map((n) => k * 4 + n), k * 6); }
  const attr = (name, data, n) => { const t = new THREE.BufferAttribute(data, n); t.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, t); return t; };
  const A = attr('aFrom', a, 4), B = attr('aTo', b, 4); attr('aCorner', corner, 2); g.setIndex(new THREE.BufferAttribute(index, 1));   // (w: how strong the channel is there, 0 .. 1)
  // drawn over clouds and rain (it outshines any rain), so it asks the clouds' picture itself what stands before it
  const material = new THREE.ShaderMaterial({
    name: 'cloud-bolt', toneMapped: false, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    uniforms: { uView: { value: new THREE.Vector2(1, 1) }, uLight: { value: 0 }, tLight: { value: null }, tFront: { value: null } },
    vertexShader: /* glsl */`
      attribute vec4 aFrom, aTo; attribute vec2 aCorner; uniform vec2 uView; uniform float uLight; flat varying vec4 vEnds, vSize; varying float vFar;
      #include <common>
      #include <logdepthbuf_pars_vertex>
      void main() {
        vec4 a = projectionMatrix * modelViewMatrix * vec4(aFrom.xyz, 1.0), b = projectionMatrix * modelViewMatrix * vec4(aTo.xyz, 1.0); vec2 w = vec2(aFrom.w, aTo.w);
        if (min(a.w, b.w) < 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        vec2 p = (a.xy / a.w * 0.5 + 0.5) * uView, q = (b.xy / b.w * 0.5 + 0.5) * uView, d = q - p; d = length(d) > 1e-3 ? normalize(d) : vec2(0.0, 1.0);
        vec2 r = max(0.55 + 1.05 * w, 7.0 * w * projectionMatrix[1][1] * uView.y * 0.5 / vec2(a.w, b.w)) * (0.5 + 0.5 * uLight), R = r * 7.0 + 12.0 * w;
        float far = max(R.x, R.y); vec2 at = (aCorner.y < 0.5 ? p - d * far : q + d * far) + vec2(-d.y, d.x) * aCorner.x * far;
        vEnds = vec4(p, q); vSize = vec4(r, R); gl_Position = aCorner.y < 0.5 ? a : b; vFar = gl_Position.w; gl_Position.xy = (at / uView * 2.0 - 1.0) * gl_Position.w;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform vec2 uView; uniform float uLight; uniform sampler2D tLight, tFront; flat varying vec4 vEnds, vSize; varying float vFar;
      #include <common>
      #include <logdepthbuf_pars_fragment>
      void main() {
        #include <logdepthbuf_fragment>
        vec2 uv = gl_FragCoord.xy / uView, p = gl_FragCoord.xy - vEnds.xy, l = vEnds.zw - vEnds.xy; float h = clamp(dot(p, l) / max(dot(l, l), 1e-4), 0.0, 1.0), d = length(p - l * h), r = mix(vSize.x, vSize.y, h), x = max(0.0, 1.0 - d / mix(vSize.z, vSize.w, h));
        float hid = textureLod(tFront, uv, 0.0).r < vFar ? textureLod(tLight, uv, 0.0).a : 0.0, core = clamp(r + 0.5 - d, 0.0, 1.0);
        gl_FragColor = vec4(mix(vec3(0.64, 0.62, 1.0) * (0.62 * x * x * x + 0.10 * x), vec3(0.96, 0.96, 1.0) * min(1.0, 0.45 + 0.4 * r), core) * uLight * (1.0 - hid), 0.0);
      }`,
  });
  const mesh = new THREE.Mesh(g, material); mesh.name = 'clouds-bolt'; mesh.frustumCulled = false; mesh.visible = false; mesh.castShadow = mesh.receiveShadow = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = 1.7;
  mesh.onBeforeRender = () => { const f = front && front(); if (f) for (const k of ['tLight', 'tFront']) material.uniforms[k].value = f[k].value; };
  return {
    mesh, material,
    set(runs) {
      const o = runs[0][0]; let v = 0; mesh.position.set(o.x, o.y, o.z); mesh.updateMatrix(); mesh.matrixWorldNeedsUpdate = true;   // (points relative to the first: exact far from the origin)
      const put = (to, p) => { for (let n = 0; n < 4; n++) to.set([p.x - o.x, p.y - o.y, p.z - o.z, p.w], (v * 4 + n) * 4); };
      for (const r of runs) for (let k = 1; k < r.length && v < PIECES; k++, v++) { put(a, r[k - 1]); put(b, r[k]); }
      A.needsUpdate = B.needsUpdate = true; g.setDrawRange(0, v * 6);
    },
  };
}

/**
 * @param {{scene, field, uniforms, night: boolean, groundAt: (x: number, z: number) => number, insideAt?: (p) => number, onStrike?: (e) => void, onThunder?: (s) => void}} o
 * update(dt, cam, size): once a frame, before anything of it is drawn; dt 0 while the game is paused. Returns the light (0 .. 1) at the camera.
 */
export function createStorm({ scene, field, uniforms, groundAt, insideAt = () => 0, onStrike, onThunder, front }) {
  const still = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null, lightning = createLightning({ field, reduced: () => !!still && still.matches });
  const bolt = createBolt(front), [one, two] = uniforms.uBolt.value; let t = 0, shown = 0, seen = 0;
  scene.add(bolt.mesh);
  const api = {
    lightning, bolt, pin: null,   // pin: a discharge held still (pictures, tests)
    update(dt, cam, width, height) {
      t += Math.min(dt, 0.1);
      const e = api.pin || lightning.step(t, cam);
      if (onStrike && e && !api.pin && e.id !== seen) { seen = e.id; onStrike(e); }
      if (onThunder) for (const s of lightning.heard(t)) onThunder(s);
      if (!e || e.light < 0.004) { one.w = two.w = 0; bolt.mesh.visible = false; return 0; }
      const dx = e.x - cam.x, dy = e.y - cam.y, dz = e.z - cam.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz), near = 0.3 + 0.7 * Math.min(1, d / 5000);
      uniforms.uBoltTop.value = BRIGHTEST.outside + (BRIGHTEST.inside - BRIGHTEST.outside) * insideAt(cam);
      one.set(e.x, e.y, e.z, e.light * near);
      if (e.ground) two.set(e.x, e.base * 0.45, e.z, e.light * near * 0.45); else { const X = e.x2 - cam.x, Y = e.y2 - cam.y, Z = e.z2 - cam.z; two.set(e.x2, e.y2, e.z2, e.light * 0.8 * (0.3 + 0.7 * Math.min(1, Math.sqrt(X * X + Y * Y + Z * Z) / 5000))); }
      if (e.ground && !e.soft && e.light > 0.12) {
        if (shown !== e.id) { shown = e.id; bolt.set(boltPath(e, groundAt, field.seed)); }
        bolt.material.uniforms.uView.value.set(width, height); bolt.material.uniforms.uLight.value = Math.min(1, e.light * 1.2); bolt.mesh.visible = true;
      } else bolt.mesh.visible = false;
      return e.light * near / (1 + d * d / 6e7);
    },
    rest() { one.w = two.w = 0; bolt.mesh.visible = false; },
    dispose() { scene.remove(bolt.mesh); bolt.mesh.geometry.dispose(); bolt.material.dispose(); },
  };
  return api;
}
