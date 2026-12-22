// The light of a storm (when and where: lightning.js): what it does to the clouds, the rain, the ground and the aircraft, and the channel one
// sees under the cloud. Nothing here ever makes the whole picture white: the light at a point is capped, and capped lower the nearer the
// discharge is to the eye.
import * as THREE from 'three';
import { createLightning, boltPath } from './lightning.js';

/** GLSL: stormLight(p) -> the light of a discharge that reaches p through the cloud or the rain. */
export const STORM_GLSL = /* glsl */`
uniform vec4 uBolt[2]; uniform vec3 uBoltC;   // x, y, z, how bright 0 .. 1
vec3 stormLight(vec3 p) {
  if (uBolt[0].w <= 0.0) return vec3(0.0);
  float s = 0.0; for (int i = 0; i < 2; i++) { vec3 d = p - uBolt[i].xyz; float r2 = dot(d, d); s += uBolt[i].w * exp(-sqrt(r2) / 5200.0) / (1.0 + r2 / 3.0e6); }
  return min(s, 0.85) * uBoltC;
}
`;
/** The uniforms every shader with STORM_GLSL shares. */
export const stormUniforms = (night) => ({ uBolt: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uBoltC: { value: night ? new THREE.Vector3(0.95, 1.02, 1.42) : new THREE.Vector3(1.25, 1.35, 1.75) } });

const POINTS = 220;
/** The channel: ribbons that face the eye, at least a pixel wide, solid (they write their depth, so clouds in front hide them and clouds behind do not). */
function createBolt() {
  const g = new THREE.BufferGeometry(), at = new Float32Array(POINTS * 6), to = new Float32Array(POINTS * 6), side = new Float32Array(POINTS * 4), index = new Uint16Array(POINTS * 6);
  const attr = (name, data, n) => { const a = new THREE.BufferAttribute(data, n); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
  const A = attr('position', at, 3), B = attr('aTo', to, 3), S = attr('aSide', side, 2), I = new THREE.BufferAttribute(index, 1); g.setIndex(I);
  const material = new THREE.ShaderMaterial({
    name: 'cloud-bolt', toneMapped: false, side: THREE.DoubleSide, uniforms: { uView: { value: new THREE.Vector2(1, 1) }, uLight: { value: 0 } },
    vertexShader: /* glsl */`
      attribute vec3 aTo; attribute vec2 aSide; uniform vec2 uView; uniform float uLight;
      #include <common>
      #include <logdepthbuf_pars_vertex>
      void main() {
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0), q = projectionMatrix * modelViewMatrix * vec4(aTo, 1.0);
        vec2 d = (q.xy / max(q.w, 1.0) - p.xy / max(p.w, 1.0)) * uView; d = length(d) > 1e-5 ? normalize(d) : vec2(0.0, 1.0);
        float px = max(0.7 + 0.9 * aSide.y, 5.0 * aSide.y * projectionMatrix[1][1] * uView.y * 0.5 / max(p.w, 1.0)) * (0.35 + 0.65 * uLight);
        gl_Position = p; gl_Position.xy += vec2(-d.y, d.x) * aSide.x * px / uView * 2.0 * p.w;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform float uLight;
      #include <common>
      #include <logdepthbuf_pars_fragment>
      void main() {
        #include <logdepthbuf_fragment>
        gl_FragColor = vec4(mix(vec3(0.62, 0.62, 0.85), vec3(0.97, 0.97, 1.0), uLight), 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(g, material); mesh.name = 'clouds-bolt'; mesh.frustumCulled = false; mesh.visible = false; mesh.castShadow = mesh.receiveShadow = false; mesh.matrixAutoUpdate = false;
  return {
    mesh, material,
    set(runs) {
      const o = runs[0][0]; let v = 0, i = 0; mesh.position.set(o.x, o.y, o.z); mesh.updateMatrix(); mesh.matrixWorldNeedsUpdate = true;   // (points relative to the first: exact far from the origin)
      for (const r of runs) for (let k = 0; k < r.length && v < POINTS; k++, v++) {
        const p = r[k], q = r[Math.min(k + 1, r.length - 1)], b = k === r.length - 1 ? r[k - 1] : p, dx = q.x - b.x, dy = q.y - b.y, dz = q.z - b.z;
        for (const e of [0, 1]) { at.set([p.x - o.x, p.y - o.y, p.z - o.z], (v * 2 + e) * 3); to.set([p.x - o.x + dx, p.y - o.y + dy, p.z - o.z + dz], (v * 2 + e) * 3); side.set([e ? 1 : -1, p.w], (v * 2 + e) * 2); }
        if (k) index.set([v * 2 - 2, v * 2 - 1, v * 2, v * 2, v * 2 - 1, v * 2 + 1], i), i += 6;
      }
      A.needsUpdate = B.needsUpdate = S.needsUpdate = I.needsUpdate = true; g.setDrawRange(0, i);
    },
  };
}

/**
 * @param {{scene, field, uniforms, night: boolean, groundAt: (x: number, z: number) => number, onThunder?: (s) => void}} o
 * update(dt, cam, size): once a frame, before anything of it is drawn; dt 0 while the game is paused. Returns the light (0 .. 1) at the camera.
 */
export function createStorm({ scene, field, uniforms, groundAt, onThunder }) {
  const still = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null, lightning = createLightning({ field, reduced: () => !!still && still.matches });
  const bolt = createBolt(), [one, two] = uniforms.uBolt.value; let t = 0, shown = 0;
  scene.add(bolt.mesh);
  const api = {
    lightning, bolt, pin: null,   // pin: a discharge held still (pictures, tests)
    update(dt, cam, width, height) {
      t += Math.min(dt, 0.1);
      const e = api.pin || lightning.step(t, cam);
      if (onThunder) for (const s of lightning.heard(t)) onThunder(s);
      if (!e || e.light < 0.004) { one.w = two.w = 0; bolt.mesh.visible = false; return 0; }
      const dx = e.x - cam.x, dy = e.y - cam.y, dz = e.z - cam.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz), near = 0.3 + 0.7 * Math.min(1, d / 5000);
      one.set(e.x, e.y, e.z, e.light * near);
      if (e.ground) two.set(e.x, e.base * 0.45, e.z, e.light * near * 0.45); else two.set(e.x + 1300 * (e.id % 3 - 1), e.y - 700, e.z + 1100 * (e.id % 2 * 2 - 1), e.light * near * 0.5);
      if (e.ground && !e.soft && e.light > 0.12) {
        if (shown !== e.id) { shown = e.id; bolt.set(boltPath(e, groundAt(e.x, e.z), field.seed)); }
        bolt.material.uniforms.uView.value.set(width, height); bolt.material.uniforms.uLight.value = Math.min(1, e.light * 1.2); bolt.mesh.visible = true;
      } else bolt.mesh.visible = false;
      return e.light * near / (1 + d * d / 6e7);
    },
    rest() { one.w = two.w = 0; bolt.mesh.visible = false; },
    dispose() { scene.remove(bolt.mesh); bolt.mesh.geometry.dispose(); bolt.material.dispose(); },
  };
  return api;
}
