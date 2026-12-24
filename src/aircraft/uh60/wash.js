// Rotor downwash near the ground: a ring of dust (soil), powder (snow), faint haze (paved ground) or spray (water) rolling outward from
// under the disc. One instanced draw; the puffs move in the vertex shader from their own phase, so the CPU writes a few
// uniforms and nothing is uploaded. Drawn only while the rotor turns low over the ground. On water the first of them is one
// flat piece as wide as REACH rotor radii (a phone's is narrower): the calm dark eye under the rotor, the white ring of torn water round it and the
// streaks that run out from there; the others are the spray standing on the ring. On soil and snow the same piece is a veil driven along the ground.
import * as THREE from 'three';
import { aerialParams } from '../../world-sf/environment-atmosphere.js';
import { openWater } from '../../flight/open-water.js';

const VS = /* glsl */`
  #include <common>
  #include <fog_pars_vertex>
  #include <logdepthbuf_pars_vertex>
  attribute vec4 aSeed;                         // azimuth, phase, two random numbers
  uniform float uTime, uLife, uK, uR, uNear, uRing, uHaze, uBig; uniform vec3 uVel; uniform vec2 uSlope;
  varying vec2 vUv; varying float vA; varying float vSeed; varying float vUp; varying float vFlat;
  void main() {
    vFlat = step(0.001, uRing + uHaze) * step(aSeed.x + aSeed.y, 0.0);      // (the first one alone starts at 0, 0)
    float rate = 0.8 + 0.4 * aSeed.z;
    float t = fract(uTime * rate / uLife + aSeed.y);
    float age = t * uLife / rate;
    float r = uR * (0.55 + 0.4 * uRing + 1.75 * pow(t, 0.7) * (0.65 + 0.7 * aSeed.w));
    float a = aSeed.x + 0.35 * t;
    vec2 o = vec2(cos(a), sin(a)) * r - uVel.xz * age * 0.85;
    float size = mix(0.9, 4.4, t) * (0.7 + 0.6 * aSeed.z) * uBig;
    float up = size * 0.32 + t * t * 2.6 * (0.25 + aSeed.w) * uBig;      // rolls up at the outer edge
    vec3 p = vec3(o.x, dot(uSlope, o) + up, o.y);                  // (from the mesh, under the rotor: app/smoke.js)
    float dCam = length(cameraPosition - modelMatrix[3].xyz - p);
    vA = uK * smoothstep(0.0, 0.14, t) * pow(1.0 - t, 1.4) * smoothstep(uNear, uNear * 3.5, dCam);
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 upV = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    p += (right * position.x + upV * position.y) * size * step(0.004, vA);
    vUv = position.xy; vSeed = aSeed.y * 40.0 + t * 1.6;
    vUp = up + upV.y * position.y * size;                         // height over the ground: soft foot
    vec2 q = position.xy * mix(2.8, REACH, uRing);                 // (rotor radii: on land it ends sooner, and lies along the slope)
    vA = mix(vA, min(uK, 1.0), vFlat); vUv = mix(vUv, q, vFlat); vSeed = mix(vSeed, uTime, vFlat);
    p = mix(p, vec3(q.x * uR, dot(uSlope, q * uR) + mix(0.5, 0.16, uRing), q.y * uR), vFlat);
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <logdepthbuf_vertex>
    #include <fog_vertex>
  }`;

const FS = /* glsl */`
  #include <common>
  #include <fog_pars_fragment>
  #include <logdepthbuf_pars_fragment>
  uniform vec3 uCol, uSun, uAmb; uniform float uShade, uRing, uHaze;
  varying vec2 vUv; varying float vA; varying float vSeed; varying float vUp; varying float vFlat;
  float cell(float a, float r) { return fract(sin(a * 127.1 + mod(r, 97.0) * 311.7) * 43758.5453); }
  float polar(float a, float r, float n) {      // smooth noise round the hub: n cells round, closed
    float x = a * n, i = floor(x), j = floor(r), u = x - i, v = r - j, i1 = mod(i + 1.0, n); u = u * u * (3.0 - 2.0 * u); v = v * v * (3.0 - 2.0 * v);
    return mix(mix(cell(i, j), cell(i1, j), u), mix(cell(i, j + 1.0), cell(i1, j + 1.0), u), v);
  }
  void main() {
    #include <logdepthbuf_fragment>
    float rr = length(vUv), fine = clamp(1.3 - fwidth(rr) * 9.0, 0.0, 1.0);
    if (vFlat > 0.5) {
      if (rr > REACH * 0.976) discard;                    // rr: rotor radii from the hub; vSeed: the time
      float ang = fract(atan(vUv.y, vUv.x) / 6.2831853 + 1.0);
      float sea = step(0.5, uRing), turn = ang * 6.2831853, wide = 0.5 + 0.28 * sin(turn * 5.0 + rr * 2.3 - vSeed * 1.7) + 0.22 * sin(turn * 8.0 - rr * 3.1 + vSeed * 2.3), bent = fract(ang + 1.0 + sea * 0.006 * sin(rr * 5.0 - vSeed * 2.0 + 2.0 * sin(turn * 7.0))), thin = polar(bent, rr * mix(1.9, 6.0, sea) - vSeed * mix(1.5, 5.0, sea), mix(17.0, 90.0, sea)), dust = mix(0.5, polar(bent, rr * mix(4.6, 12.0, sea) - vSeed * mix(3.4, 6.5, sea), mix(58.0, 210.0, sea)), fine);
      float torn = 0.42 * thin + 0.38 * dust + 0.20 * wide, lace = clamp(1.25 - fwidth(rr) * 55.0, 0.0, 1.0) * sea;
      if (lace > 0.01) torn += lace * (0.34 * polar(bent, rr * 27.0 - vSeed * 9.0, 430.0) + 0.20 * polar(ang, rr * 61.0 - vSeed * 13.0, 970.0) - 0.27);      // (close by, foam is a lace of small bubbles, not blurred rays)
      float ring = smoothstep(0.62, 1.12, rr + 0.12 * wide) * (1.0 - smoothstep(1.15, 2.7, rr - 0.3 * wide));
      float foam = ring * (0.24 + 0.64 * smoothstep(0.34, 0.70, torn)) + (1.0 - ring) * smoothstep(1.2, 1.9, rr) * (1.0 - smoothstep(REACH * 0.52, REACH * 0.976, rr)) * 0.34 * smoothstep(0.52, 0.80, torn);
      float eye = 1.0 - smoothstep(0.5, 1.15, rr);
      float swell = (sin(turn * 3.0 + rr * 4.0 - vSeed * 0.9) + sin(turn * 2.0 - rr * 7.0 + vSeed * 1.3)) * min(rr * 3.0, 1.0);      // (ripples in torn arcs at uneven distances, not rings of a target)
      foam = max(foam, eye * fine * 0.020 * smoothstep(-0.5, 1.3, swell) * smoothstep(-0.2, 1.0, sin(rr * (23.0 + 16.0 * rr) - vSeed * 8.0 + 2.3 * sin(vUv.x * 5.3 + vSeed) + 2.3 * sin(vUv.y * 4.7 - vSeed * 0.8) + swell)));
      foam *= uRing;
      float dark = eye * 0.42 * (1.0 - foam) * uRing;
      // on land: what the wind drives along the ground, one veil from under the disc out past it, that the puffs rise from
      float veil = uHaze * smoothstep(0.3, 1.0, rr + 0.12 * wide) * (1.0 - smoothstep(1.0, 2.7, rr - 0.25 * wide)) * (0.45 + 0.55 * smoothstep(0.28, 0.72, torn)), al = foam + dark + veil;
      if (al * vA < 0.004) discard;
      vec3 white = uCol * (uSun * 0.36 + uAmb * 1.1), deep = vec3(0.012, 0.035, 0.055) * (uSun * 0.3 + uAmb);
      gl_FragColor = vec4((deep * dark + white * foam + uCol * (uSun * mix(0.30 - uShade * 0.5, 0.36 + uShade * 0.6, smoothstep(0.3, 0.7, torn)) + uAmb * 1.1) * veil) / al, al * vA);
    } else {
    float n = sin(vUv.x * 4.3 + vSeed) * sin(vUv.y * 5.1 - vSeed * 1.3) + 0.5 * sin(vUv.x * 9.0 - vUv.y * 7.0 + vSeed * 2.1);
    float d = length(vUv) * (1.0 + 0.16 * n);
    float e = 1.0 - smoothstep(0.0, 1.0, d);
    if (uRing > 0.5) e *= smoothstep(0.16, 0.92, 0.55 * polar(vUv.x * 0.5 + 0.5, vUv.y * 1.6 + vSeed * 1.7, 4.0) + 0.45 * polar(vUv.x * 0.5 + 0.5, vUv.y * 4.0 + vSeed * 3.1, 9.0) + 0.35 * e);      // (spray is torn, a cloud of dust is round)
    float a = min(vA * e * (0.82 + 0.18 * n), 0.9) * clamp(vUp * 1.6, 0.0, 1.0);
    if (a < 0.004) discard;
    vec3 col = uCol * (uSun * (0.30 + uShade * vUv.y) + uAmb * 1.1);
    gl_FragColor = vec4(col, a);
    }
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`;

/** What the wash lifts: colour (linear albedo), how much of it, how big its clouds are (bigger: fewer of them) and how much darker they
 *  are below. White snow over white snow shows by its shaded side alone. pale: how far the light loses the colour of the sun in the cloud. haze: the veil along the ground. */
export const WASH_KINDS = {
  soil: { color: [0.52, 0.42, 0.29], amount: 1.7, big: 1.4, shade: 0.2, haze: 0.8 },
  paved: { color: [0.46, 0.45, 0.42], amount: 0.13 },
  water: { color: [0.80, 0.86, 0.88], amount: 1.6, big: 1.2, shade: 0.13 },
  snow: { color: [0.48, 0.54, 0.63], amount: 2.6, big: 1.7, shade: 0.28, pale: 0.75, haze: 0.85 },
};
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** What lies under the rotor. The world knows runways and buildings, not aprons and streets: beside either of them the ground
 *  counts as paved (a runway within APRON metres, a building within STREET). */
const APRON = 280, STREET = 45, AROUND = [[1, 0], [0.7, 0.7], [0, 1], [-0.7, 0.7], [-1, 0], [-0.7, -0.7], [0, -1], [0.7, -0.7]];
export function groundKind(world, x, z, ground = 0) {
  if (openWater(world, x, z, ground)) return 'water';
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
    uTime: { value: 0 }, uLife: { value: 2.3 }, uK: { value: 0 }, uR: { value: radius }, uNear: { value: phone ? 5 : 3 }, uRing: { value: 0 }, uHaze: { value: 0 }, uBig: { value: 1 }, uShade: { value: 0.1 },
    uVel: { value: new THREE.Vector3() }, uSlope: { value: new THREE.Vector2() },
    uCol: { value: new THREE.Vector3(...WASH_KINDS.soil.color) }, uSun: { value: new THREE.Vector3(2.6, 2.4, 2.1) },
    uAmb: { value: new THREE.Vector3(0.32, 0.36, 0.42) },
  }]);
  const material = new THREE.ShaderMaterial({ name: 'uh60-wash', uniforms, defines: { REACH: phone ? '2.8' : '4.2' }, vertexShader: VS, fragmentShader: FS,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true });
  material.customProgramCacheKey = () => 'uh60-wash';   // (the node path's port key, src/world-sf/node/aircraft.js)
  const mesh = new THREE.Mesh(g, material);
  mesh.name = 'rotor_wash';
  mesh.frustumCulled = false;
  mesh.renderOrder = 7;                                         // (over water 5, before the smoke of a flare on it: update)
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
    /** p: world position of the hub; vel: world velocity; state: { rpm, collective, speed, light: half the puffs (the low and medium settings; a phone has a third as it is): the flat piece fills the gaps }. Returns the hub's height over the ground. */
    update(dt, world, p, vel, state) {
      const h0 = height(world, p.x, p.z), up = p.y - h0;
      const want = washStrength(up, state.rpm, state.collective, state.speed, kind === 'water');
      const first = !(k >= 0);                                             // (a rig that takes over in the hover finds the dust in the air)
      if (first) k = want; else k += (want - k) * Math.min(1, dt * (want > k ? 1.6 : 0.9));      // it builds up and settles slowly
      mesh.visible = k > 0.02;
      if ((look -= dt) <= 0 && up < 60) { look = 0.4; kind = groundKind(world, p.x, p.z, h0); }
      if (!mesh.visible) return up;
      const K = WASH_KINDS[kind]; U.uTime.value += dt; mesh.renderOrder = kind === 'water' ? 5 : 7; const few = state.light && !phone; g.instanceCount = Math.round(N * (few || phone && kind !== 'paved' ? 0.5 : K.haze ? 0.6 : 1) / (K.big || 1) ** 1.5);
      const s = first ? 1 : Math.min(1, dt * 1.5);
      U.uRing.value += ((kind === 'water' ? 1 : 0) - U.uRing.value) * s; U.uHaze.value += ((K.haze || 0) - U.uHaze.value) * s;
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
