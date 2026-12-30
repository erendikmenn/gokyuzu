import * as THREE from 'three';
import { uploadContext } from '../../core/canvas-upload.js';

// Separate streams keep a change to the infield from moving every tyre print.
export function randomFor(strip, layer) {
  let state = 2166136261;
  const key = [strip.field?.id, strip.ends[0].ident, strip.length, layer].join('/');
  for (const ch of key) state = Math.imul(state ^ ch.charCodeAt(0), 16777619);
  return () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
}

export function paintMap(w, h, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  paint(uploadContext(canvas));
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

// One tile for both materials. R is aggregate, G is mottling at four scales.
// Wrap each lattice independently so all mip levels join at the boundary.
export function grainMap(strip) {
  const random = randomFor(strip, 'stone');
  const n = strip.field?.streamed ? 128 : 256, pixels = new Uint8Array(n * n * 2);
  const noise = Uint8Array.from({ length: n * n }, () => random() * 256);
  const at = (x, y) => noise[(y & (n - 1)) * n + (x & (n - 1))];
  const mix = (a, b, t) => a + (b - a) * t;
  function sample(x, y, step) {
    const a = x - x % step, b = y - y % step, f = (x - a) / step;
    return mix(mix(at(a, b), at(a + step, b), f),
      mix(at(a, b + step), at(a + step, b + step), f), (y - b) / step);
  }
  for (let y = 0, i = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      pixels[i++] = at(x, y);
      pixels[i++] = sample(x, y, 32) * .4 + sample(x, y, 16) * .28 +
        sample(x, y, 8) * .19 + sample(x, y, 4) * .13;
    }
  }
  const map = new THREE.DataTexture(pixels, n, n, THREE.RGFormat);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = map.needsUpdate = true;
  return map;
}

const verge = `
  vec2 edge = min(vMapUv, 1. - vMapUv) * fieldSize;
  vec2 drift = vec2(metres.x + .19 * metres.y, metres.y - .19 * metres.x);
  float cloud = texture2D(roughnessMap, drift / vec2(183., 269.)).g - .5;
  float soil = texture2D(roughnessMap, metres / 711.).g - .5;
  float fleck = cloud * .84 + soil * .76 + patchNoise * .85 + grit * .54;
  diffuseColor.rgb *= 1. + clamp(fleck, -.53, .5);
  // The two sides have different setbacks to leave space for the taxiway.
  float apron = smoothstep(apronRange.x - 23., apronRange.x, metres.y)
    * (1. - smoothstep(apronRange.y, apronRange.y + 23., metres.y));
  float inset = airfieldSide * metres.x > 0. ? mix(33., 6., apron) : 80.;
  float rim = min(edge.x / inset, edge.y / 215.);
  diffuseColor.a *= smoothstep(.01, 1., rim + clamp(soil * .65 + cloud * .76 + patchNoise * .32, -.32, .32))
    * smoothstep(0., .15, rim);
`;

const wearingCourse = `
  // Filter the transverse cutter marks before they become subpixel on final.
  float grooves = metres.y * 5.;
  float cut = (1. - smoothstep(.055, .22, abs(fract(grooves) - .5)))
    * (1. - smoothstep(.15, .8, fwidth(grooves)));
  float wear = texture2D(roughnessMap, metres / vec2(6.7, 116.)).g - .5;
  diffuseColor.rgb *= 1. + clamp(.59 * grit + .48 * patchNoise + .41 * wear - .17 * cut, -.56, .46);
`;

// Retain standard lighting, fog and aircraft shadows. The extra texture lives
// on the material so the view's normal texture disposal also covers it.
export function fieldMaterial(map, grain, width, length, plan) {
  const side = plan?.side;
  const material = new THREE.MeshStandardMaterial({ map, roughnessMap: grain, roughness: .92 });
  if (side) {
    // Blend in the opaque queue between the satellite floor and pavement.
    // A transparent pass can overpaint a distant runway at equal depth.
    material.depthWrite = false;
    material.blending = THREE.CustomBlending;
    material.blendSrc = THREE.SrcAlphaFactor;
    material.blendDst = THREE.OneMinusSrcAlphaFactor;
    material.blendSrcAlpha = THREE.OneFactor;
  }
  material.customProgramCacheKey = () => side ? 'airfield-verge' : 'airfield-paving';
  material.onBeforeCompile = shader => {
    shader.uniforms.fieldSize = { value: new THREE.Vector2(width, length) };
    if (plan) {
      shader.uniforms.airfieldSide = { value: side };
      shader.uniforms.apronRange = { value: new THREE.Vector2(plan.start, plan.end).subScalar(plan.length / 2) };
    }
    shader.fragmentShader = 'uniform vec2 fieldSize, apronRange; uniform float airfieldSide;\n' +
      shader.fragmentShader.replace('#include <roughnessmap_fragment>', `
        vec2 metres = (vMapUv - .5) * fieldSize;
        float grit = texture2D(roughnessMap, metres / 9.).r - .5;
        float patchNoise = texture2D(roughnessMap, metres / 31.).g - .5;
        float roughnessFactor = clamp(roughness + grit * .15 + patchNoise * .18, .67, 1.);
        ${side ? verge : wearingCourse}
      `);
  };
  return material;
}
