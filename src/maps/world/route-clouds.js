// The route camera always looks down. March only between the tops and the condensation level.
// One periodic volume in Earth-fixed axes follows the ground, including across the date line.
import * as THREE from 'three';
import { ROUTE_RADIUS_M, surfaceAxes } from './geo.js';

const BASE = 2100, TOP = 4700, PERIOD = 32768;
const SIZE = 96, SEEDS = 820;

// Distance to scattered centres, truncated in clear air. Splat each ball through the tile
// boundaries instead of searching the neighbourhood of every voxel. Build a few per update.
function billows() {
  const data = new Uint8Array(SIZE ** 3);
  const texture = new THREE.Data3DTexture(data, SIZE, SIZE, SIZE);
  texture.format = THREE.RedFormat;
  texture.wrapS = texture.wrapT = texture.wrapR = THREE.RepeatWrapping;
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  let seed = 3587, count = 0;
  function coordinate() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed * SIZE / 4294967296;
  }
  function ball(cx, cy, cz) {
    const r = 14;
    for (let z = Math.ceil(cz-r); z < cz+r; z++) {
      const layer = (z+SIZE) % SIZE * SIZE;
      for (let y = Math.ceil(cy-r); y < cy+r; y++) {
        const row = (layer + (y+SIZE) % SIZE) * SIZE;
        const d2 = (y-cy)**2 + (z-cz)**2;
        if (d2 >= r*r) continue;
        for (let x = Math.ceil(cx-r); x < cx+r; x++) {
          const i = row + (x+SIZE) % SIZE;
          const v = 255 - Math.sqrt(d2 + (x-cx)**2) * (255/r);
          if (v > data[i]) data[i] = v;
        }
      }
    }
  }
  return { texture, ready() {
    if (count === SEEDS) return true;
    const end = Math.min(count + 48, SEEDS);
    for (; count < end; count++) ball(coordinate(),coordinate(),coordinate());
    if (count === SEEDS) texture.needsUpdate = true;
    return count === SEEDS;
  } };
}

const vertexShader = /* glsl */`
uniform mat4 uInvProj;
varying vec3 vRay;
#ifdef USE_LOGARITHMIC_DEPTH_BUFFER
  uniform float logDepthBufFC;
#endif
void main() {
  vec4 eye = uInvProj * vec4(position.xy, 1., 1.);
  vRay = (eye.xyz / -eye.z) * mat3(viewMatrix);
  // Behind the entire aircraft. Fixed vertex depth permits early rejection on opaque parts.
  vec4 nearCloud = projectionMatrix * vec4(0., 0., -420., 1.);
  float z = nearCloud.z / nearCloud.w;
  #ifdef USE_LOGARITHMIC_DEPTH_BUFFER
    z = log2(421.) * logDepthBufFC - 1.;
  #endif
  gl_Position = vec4(position.xy, z, 1.);
}`;

const fragmentShader = /* glsl */`
uniform highp sampler3D uVolume;
uniform mat3 uAxes;
uniform vec3 uOrigin;
uniform float uFade;
varying vec3 vRay;
const float base = ${BASE}.0, top = ${TOP}.0;
const vec3 sun = normalize(vec3(-25., 48., 19.));

float lobe(vec3 q) { return textureLod(uVolume, q, 0.).r; }
float body(vec3 p, out vec3 q) {
  float h = (p.y-base) / (top-base);
  q = uOrigin + uAxes * (p / ${PERIOD}.0);
  vec3 centre = q + uAxes[1] * ((base+850.-p.y) * .58 / ${PERIOD}.0);
  float crown = max(h-.26, 0.);
  float d = (lobe(centre)-.64) * 4600. - 2920.*crown*crown;
  return min(d, (p.y-base)*2.8);
}
float skin(float d, vec3 q) {
  return d + 960.*(lobe(q*4.)-.59) + 440.*(lobe(q*9.)-.56) + 195.*(lobe(q*19.)-.54);
}
float sunlight(vec3 p) {
  float optical = 0.;
  float stepM = 90.;
  for (int j=0; j<4; j++) {
    vec3 q;
    float d = body(p + sun*stepM, q);
    if (j < 2) d = skin(d, q);
    optical += stepM * smoothstep(-35., 170., d);
    stepM *= 2.25;
  }
  return .68*exp(-.005*optical) + .32*exp(-.0013*optical);
}
void main() {
  vec3 ray = normalize(vRay);
  float down = max(-ray.y, .001);
  float t = max(650., (cameraPosition.y-top)/down);
  float end = min(72000., (cameraPosition.y-base)/down);
  float trans = 1.;
  vec3 light = vec3(0.);
  for (int i=0; i<90; i++) {
    if (t >= end || trans < .015) break;
    vec3 p = cameraPosition + ray*t;
    vec3 q;
    float d = body(p, q);
    if (d < -670.) { t += max(200., -d-550.); continue; }
    d = skin(d, q);
    float stride = max(48. + .0018*t, -d*.48);
    if (d > 0.) {
      float h = (p.y-base)/(top-base);
      float density = smoothstep(0., 155., d) * smoothstep(0., .08, h);
      float a = 1.-exp(-.009 * density * stride * smoothstep(650., 1800., t));
      float lit = sunlight(p);
      vec3 colour = vec3(.21,.29,.41) + h*vec3(.31,.32,.35) + lit*vec3(.72,.66,.54);
      colour = mix(vec3(.60,.735,.84), colour, exp(-t*.000016));
      light += trans*a*colour;
      trans *= 1.-a;
    }
    t += stride;
  }
  float alpha = 1.-trans;
  if (alpha < .002) discard;
  gl_FragColor = vec4(light/alpha, alpha*uFade);
  #include <colorspace_fragment>
}`;

export function createRouteClouds(renderer, scene) {
  const noise = billows();
  const axes = new THREE.Matrix3(), origin = new THREE.Vector3();
  const uniforms = {
    uAxes:{ value:axes }, uOrigin:{ value:origin }, uInvProj:{ value:null },
    uVolume:{ value:noise.texture }, uFade:{ value:0 },
  };
  const material = new THREE.ShaderMaterial({
    name:'route-clouds', uniforms, vertexShader, fragmentShader,
    transparent:true, depthWrite:false, toneMapped:false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2,2),material);
  mesh.frustumCulled = mesh.visible = false;
  mesh.renderOrder = -1;
  scene.add(mesh);
  let disposed = false;
  function update(point, dt, camera) {
    mesh.visible = false;
    if (disposed || camera.position.y <= BASE || !noise.ready()) return;
    surfaceAxes(point,axes);
    origin.setFromMatrix3Column(axes,1).multiplyScalar(ROUTE_RADIUS_M / PERIOD);
    origin.set(origin.x%1,origin.y%1,origin.z%1);
    uniforms.uInvProj.value = camera.projectionMatrixInverse;
    uniforms.uFade.value = Math.min(1,uniforms.uFade.value + Math.max(0,dt)*2);
    mesh.visible = true;
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    scene.remove(mesh);
    mesh.geometry.dispose();
    material.dispose();
    noise.texture.dispose();
  }
  return { update, dispose };
}
