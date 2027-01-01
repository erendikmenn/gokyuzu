// Baked once per field from the existing lamp survey. A single-channel
// irradiance sample on the receiver replaces additive, sometimes floating
// pool quads. No colour, paint or shadow is baked into the map.
import * as THREE from 'three';

const ramps = new Set();
const here = new THREE.Vector3(), inverse = new THREE.Matrix4();
const radius = 63, limit = 384;

function irradiance(floods, gain) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of floods) {
    x0 = Math.min(x, x0); x1 = Math.max(x, x1);
    z0 = Math.min(z, z0); z1 = Math.max(z, z1);
  }
  const step = Math.max(4, (Math.max(x1 - x0, z1 - z0) + 2 * radius) / (limit - 4));
  const pad = radius + step;
  const w = Math.ceil((x1 - x0 + 2 * pad) / step), h = Math.ceil((z1 - z0 + 2 * pad) / step);
  const data = new Uint8Array(w * h);
  x0 -= pad; z0 -= pad;
  for (const [x, z, height = 25] of floods) {
    const u = (x - x0) / step - .5, v = (z - z0) / step - .5;
    const n = radius / step, h2 = Math.max(100, height * height);
    for (let j = Math.ceil(v - n); j <= v + n; j++) {
      for (let i = Math.ceil(u - n); i <= u + n; i++) {
        const r2 = ((i - u) ** 2 + (j - v) ** 2) * step * step;
        if (r2 >= radius * radius) continue;
        const d2 = h2 + r2;
        const edge = 1 - THREE.MathUtils.smoothstep(r2, 42 ** 2, radius ** 2);
        const light = 255 * gain * edge * h2 / (d2 * Math.sqrt(d2 / h2));
        const k = j * w + i;
        data[k] = Math.min(255, data[k] + Math.round(light));
      }
    }
  }
  const map = new THREE.DataTexture(data, w, h, THREE.RedFormat);
  map.name = 'apron-irradiance';
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return { map, grid: new THREE.Vector4(x0, z0, 1 / (step * w), 1 / (step * h)) };
}

function receive(mat, { map, grid }) {
  const before = mat.onBeforeCompile;
  const key = mat.customProgramCacheKey();
  mat.customProgramCacheKey = () => key + '/apron';
  mat.onBeforeCompile = (sh, renderer) => {
    before.call(mat, sh, renderer);
    sh.uniforms.tRampLight = { value: map };
    sh.uniforms.uRampGrid = { value: grid };
    sh.vertexShader = 'uniform vec4 uRampGrid;\nvarying vec2 vRampLight;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vRampLight = (position.xz - uRampGrid.xy) * uRampGrid.zw;`);
    sh.fragmentShader = 'uniform sampler2D tRampLight;\nvarying vec2 vRampLight;\n' +
      sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.indirectDiffuse += material.diffuseColor * vec3(.53,.44,.32) *
          texture2D(tRampLight, vRampLight).r;`);
  };
}

// The same program without a survey, to be linked before an apron needs it.
export function rampReceiver(material) {
  receive(material, { map: new THREE.Texture(), grid: new THREE.Vector4() });
  return material;
}

// Meshes share the local xz frame and lifetime of the apron. The airport
// streamer disposes geometries even where materials are shared or cached.
export function lightRamp(floods, meshes, height, gain = 1) {
  const anchor = meshes[0];
  if (!anchor || !floods?.length) return false;
  const ramp = { ...irradiance(floods, gain), anchor, height };
  for (const m of meshes) if (m) receive(m.material, ramp);
  ramps.add(ramp);
  anchor.geometry.addEventListener('dispose', function drop() {
    this.removeEventListener('dispose', drop);
    ramps.delete(ramp);
    ramp.map.dispose();
  });
  return true;
}

// Bilinear sample of the same light for the airframe. Transform to the
// airport's local frame, including World fields that have moved or rotated.
export function apronLightAt(position, scene) {
  let k = 0;
  for (const { anchor, map, grid, height } of ramps) {
    if (!anchor.visible || !anchor.parent) continue;
    // Streaming hides the field root or detaches its intact subtree
    // before disposing the geometry. Neither can illuminate the plane.
    let root = anchor.parent;
    while (root.visible && root.parent) root = root.parent;
    if (!root.visible || (scene && root !== scene)) continue;
    here.copy(position).applyMatrix4(inverse.copy(anchor.matrixWorld).invert());
    const { data, width, height: rows } = map.image;
    const u = (here.x - grid.x) * grid.z * width - .5;
    const v = (here.z - grid.y) * grid.w * rows - .5;
    if (u < 0 || u >= width - 1 || v < 0 || v >= rows - 1) continue;
    const i = Math.floor(u), j = Math.floor(v), t = j * width + i;
    const a = THREE.MathUtils.lerp(data[t], data[t + 1], u - i);
    const b = THREE.MathUtils.lerp(data[t + width], data[t + width + 1], u - i);
    const light = THREE.MathUtils.lerp(a, b, v - j);
    if (light > 0) {
      const gap = Math.abs(here.y - height(here.x, here.z));
      k = Math.max(k, light * (1 - THREE.MathUtils.smoothstep(gap, 7, 28)));
    }
  }
  return k / 255;
}
