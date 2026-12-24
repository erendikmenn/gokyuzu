// Rotor downwash near the ground: a ring of dust (soil), powder (snow), faint haze (paved ground) or spray (water) rolling outward from
// under the disc. One instanced draw; the puffs move in the vertex shader from their own phase, so the CPU writes a few
// uniforms and nothing is uploaded. Drawn only while the rotor turns low over the ground.
import * as THREE from 'three';
import { aerialParams } from '../../world-sf/environment-atmosphere.js';

const VS = /* glsl */`
  #include <common>
  #include <fog_pars_vertex>
  #include <logdepthbuf_pars_vertex>
  attribute vec4 aSeed;                         // azimuth, phase, two random numbers
  uniform float uTime, uLife, uK, uR, uNear, uRing, uBig; uniform vec3 uVel; uniform vec2 uSlope;
  varying vec2 vUv; varying float vA; varying float vSeed; varying float vUp;
  void main() {
    float rate = 0.8 + 0.4 * aSeed.z;
    float t = fract(uTime * rate / uLife + aSeed.y);
    float age = t * uLife / rate;
    float r = uR * (0.55 + 1.75 * pow(t, 0.7) * (0.65 + 0.7 * aSeed.w));
    float a = aSeed.x + 0.35 * t;
    vec2 o = vec2(cos(a), sin(a)) * r - uVel.xz * age * 0.85;
    float size = mix(0.9, 4.4, t) * (0.7 + 0.6 * aSeed.z) * uBig;
    float up = size * 0.32 + t * t * 2.6 * (0.25 + aSeed.w) * uBig;      // rolls up at the outer edge
    vec3 p = vec3(o.x, dot(uSlope, o) + up, o.y);                  // (from the mesh, under the rotor: app/smoke.js)
    float dCam = length(cameraPosition - modelMatrix[3].xyz - p);
    vA = uK * smoothstep(0.0, 0.14, t) * pow(1.0 - t, 1.4) * smoothstep(uNear, uNear * 3.5, dCam);
    float wave = uRing * step(aSeed.w, 0.45);                      // on water a part of them lies flat: short waves running outward
    // (seen along the water a flat piece is a scratch in the picture: it shows from above only, and not close by)
    vA *= mix(1.0, 0.85 * smoothstep(0.08, 0.34, (cameraPosition.y - modelMatrix[3].y) / max(dCam, 1.0)) * smoothstep(uNear * 3.0, uNear * 8.0, dCam), wave);
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 upV = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    p += (right * position.x + upV * position.y) * size * step(0.004, vA);
    vUv = position.xy; vSeed = aSeed.y * 40.0 + t * 1.6;
    vUp = up + upV.y * position.y * size;                         // height over the ground: soft foot
    vec2 out_ = vec2(cos(a), sin(a)), q = o + (vec2(-out_.y, out_.x) * position.x * 1.7 + out_ * position.y * 0.34) * size * step(0.004, vA);
    p = mix(p, vec3(q.x, 0.14, q.y), wave); vUp = mix(vUp, 1.0, wave);
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <logdepthbuf_vertex>
    #include <fog_vertex>
  }`;

const FS = /* glsl */`
  #include <common>
  #include <fog_pars_fragment>
  #include <logdepthbuf_pars_fragment>
  uniform vec3 uCol, uSun, uAmb; uniform float uShade;
  varying vec2 vUv; varying float vA; varying float vSeed; varying float vUp;
  void main() {
    #include <logdepthbuf_fragment>
    float n = sin(vUv.x * 4.3 + vSeed) * sin(vUv.y * 5.1 - vSeed * 1.3) + 0.5 * sin(vUv.x * 9.0 - vUv.y * 7.0 + vSeed * 2.1);
    float d = length(vUv) * (1.0 + 0.16 * n);
    float e = 1.0 - smoothstep(0.0, 1.0, d);
    float a = min(vA * e * (0.82 + 0.18 * n), 0.9) * clamp(vUp * 1.6, 0.0, 1.0);
    if (a < 0.004) discard;
    vec3 col = uCol * (uSun * (0.30 + uShade * vUv.y) + uAmb * 1.1);
    gl_FragColor = vec4(col, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`;

/** What the wash lifts: colour (linear albedo), how much of it, how big its clouds are (bigger: fewer of them) and how much darker they
 *  are below. White snow over white snow shows by its shaded side alone. pale: how far the light loses the colour of the sun in the cloud. */
export const WASH_KINDS = {
  soil: { color: [0.52, 0.42, 0.29], amount: 1.1, big: 1.4, shade: 0.2 },
  paved: { color: [0.46, 0.45, 0.42], amount: 0.13 },
  water: { color: [0.80, 0.86, 0.88], amount: 0.6 },
  snow: { color: [0.48, 0.54, 0.63], amount: 2.6, big: 1.7, shade: 0.28, pale: 0.75 },
};
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** What lies under the rotor. The world knows runways and buildings, not aprons and streets: beside either of them the ground
 *  counts as paved (a runway within APRON metres, a building within STREET). */
const APRON = 280, STREET = 45, AROUND = [[1, 0], [0.7, 0.7], [0, 1], [-0.7, 0.7], [-1, 0], [-0.7, -0.7], [0, -1], [0.7, -0.7]];
export function groundKind(world, x, z, ground = 0) {
  if (world.isWater && world.isWater(x, z) && ground <= 0.5) return 'water';
  if (world.snowAt && world.snowAt(x, z, ground)) return 'snow';      // (a mission with its own snow line says where it lies)
  const runway = (px, pz) => !!world.isOnRunway && world.isOnRunway(px, pz);
  if (runway(x, z)) return 'paved';
  for (const [dx, dz] of AROUND) {
    for (let r = 40; r <= APRON; r += 40) if (runway(x + dx * r, z + dz * r)) return 'paved';
    if (world.getObstacleHeight && world.getObstacleHeight(x + dx * STREET, z + dz * STREET) > ground + 3) return 'paved';
  }
  return 'soil';
}

/** Strength 0..1 of the wash on the ground: rotor height over it (m), rotor speed (share of 100 %), lever 0..1, speed (m/s). Over water it
 *  shows from higher up (a hoist at 13 m whitens the sea under it); with the lever down the flat pitch still stirs what is loose. */
export function washStrength(height, rpm, collective, speed, water = false) {
  return (water ? smooth(40, 8, height) : smooth(30, 5, height)) * smooth(0.45, 0.95, rpm) * (0.35 + 0.65 * smooth(0.12, 0.5, collective)) * smooth(20, 7, speed);
}

/** @param {{ phone?: boolean, radius?: number }} o */
export function createWash({ phone = false, radius = 8.18 } = {}) {
  const N = phone ? 36 : 110;
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const seed = new Float32Array(N * 4), frac = (x) => x - Math.floor(x);
  // (azimuth and phase from the plane-filling R2 sequence: the ring never gathers into arms)
  for (let i = 0; i < N; i++) seed.set([frac(i * 0.7548776662) * Math.PI * 2, frac(i * 0.5698402910), frac(Math.sin(i * 12.9898) * 43758.5453), frac(Math.sin(i * 78.233) * 12543.123)], i * 4);
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
  g.instanceCount = N;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uTime: { value: 0 }, uLife: { value: 2.3 }, uK: { value: 0 }, uR: { value: radius }, uNear: { value: phone ? 5 : 3 }, uRing: { value: 0 }, uBig: { value: 1 }, uShade: { value: 0.1 },
    uVel: { value: new THREE.Vector3() }, uSlope: { value: new THREE.Vector2() },
    uCol: { value: new THREE.Vector3(...WASH_KINDS.soil.color) }, uSun: { value: new THREE.Vector3(2.6, 2.4, 2.1) },
    uAmb: { value: new THREE.Vector3(0.32, 0.36, 0.42) },
  }]);
  const material = new THREE.ShaderMaterial({ name: 'uh60-wash', uniforms, vertexShader: VS, fragmentShader: FS,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true });
  material.customProgramCacheKey = () => 'uh60-wash';   // (the node path's port key, src/world-sf/node/aircraft.js)
  const mesh = new THREE.Mesh(g, material);
  mesh.name = 'rotor_wash';
  mesh.frustumCulled = false;
  mesh.renderOrder = 7;
  mesh.castShadow = mesh.receiveShadow = false;
  mesh.visible = false;
  mesh.matrixAutoUpdate = mesh.matrixWorldAutoUpdate = false;   // (placed in the world by update, whatever it hangs on)
  mesh.userData.ownGeometry = true;                             // (freed with the stand-in: disposeStandIn, src/app/main.js)
  const U = uniforms, col = new THREE.Vector3();
  let k = NaN, kind = 'soil', look = 0;
  const height = (world, x, z) => { const h = world.getGroundHeight ? world.getGroundHeight(x, z) : 0; return Number.isFinite(h) ? h : 0; };
  return {
    mesh,
    get strength() { return k || 0; },
    /** p: world position of the hub; vel: world velocity; state: { rpm, collective, speed }. Returns the hub's height over the ground. */
    update(dt, world, p, vel, state) {
      const h0 = height(world, p.x, p.z), up = p.y - h0;
      const want = washStrength(up, state.rpm, state.collective, state.speed, kind === 'water');
      const first = !(k >= 0);                                             // (a rig that takes over in the hover finds the dust in the air)
      if (first) k = want; else k += (want - k) * Math.min(1, dt * (want > k ? 1.6 : 0.9));      // it builds up and settles slowly
      mesh.visible = k > 0.02;
      if ((look -= dt) <= 0 && up < 60) { look = 0.4; kind = groundKind(world, p.x, p.z, h0); }
      if (!mesh.visible) return up;
      const K = WASH_KINDS[kind]; U.uTime.value += dt; U.uRing.value = kind === 'water' ? 1 : 0; g.instanceCount = Math.round(N / (K.big || 1) ** 1.5);
      const s = first ? 1 : Math.min(1, dt * 1.5);
      U.uK.value += (k * K.amount - U.uK.value) * (first ? 1 : Math.min(1, dt * 3));
      U.uCol.value.lerp(col.set(...K.color), s); U.uBig.value += ((K.big || 1) - U.uBig.value) * s; U.uShade.value += ((K.shade || 0.1) - U.uShade.value) * s;
      mesh.matrixWorld.makeTranslation(p.x, h0, p.z);
      U.uVel.value.copy(vel);
      const d = 9;
      U.uSlope.value.set((height(world, p.x + d, p.z) - height(world, p.x - d, p.z)) / (2 * d), (height(world, p.x, p.z + d) - height(world, p.x, p.z - d)) / (2 * d));
      if (aerialParams.sunColor) { const c = aerialParams.sunColor; U.uSun.value.fromArray(c); if (K.pale) U.uSun.value.lerp(col.setScalar((c[0] + c[1] + c[2]) / 3), K.pale); U.uAmb.value.fromArray(aerialParams.ambient); }
      return up;
    },
    dispose() { g.dispose(); material.dispose(); },
  };
}
