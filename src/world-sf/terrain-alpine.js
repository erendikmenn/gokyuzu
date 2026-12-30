// ?terrainExp=alpine, loaded once for the day look. Only the land material changes. Reuse the three bands of detail.png
// (terrain_waves.py) and the vertex normals built from the bordered height grid, including on half grids.
import { snowRise } from './terrain-material.js';
import { NS, NV } from './terrain-heights.js';

// Change of grade across the vertex. One sample outside each edge belongs to the same DEM, so two neighbours see
// the same bowl. Neutral on a plane, positive in a gully. Reject coarse regional curvature and sub-metre quantization.
export function writeShelter(h, d, out, perim = null) {
  const scale = 127 * 2.5 / Math.max(16, d) * Math.min(1, 64 / d);
  for (let j = 0; j < NV; j++) for (let i = 0; i < NV; i++) {
    const s = (j + 1) * NS + i + 1;
    const bend = h[s - 1] + h[s + 1] + h[s - NS] + h[s + NS] - 4 * h[s];
    out[j * NV + i] = 128 + Math.round(Math.max(-127, Math.min(127, bend * scale)));
  }
  if (perim) for (let k = 0; k < perim.length; k++) out[NV * NV + k] = out[perim[k]];
  return out;
}

function patch(sh, batch) {
  const source = batch ? 'texelFetch(uGeoShelter, sfTexel, 0).r' : 'shelter';
  const decl = batch ? 'uniform highp sampler2D uGeoShelter;' : 'attribute float shelter;';
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nvarying float vShelter;\n' + decl)
    .replace('#include <project_vertex>', '#include <project_vertex>\nvShelter = ' + source + ';');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vShelter;\nvec3 sfRelief = vec3(0.0);' + (batch ? '\nuniform highp sampler2D uGeoShelter;' : ''))
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if (dot(sfRelief, sfRelief) > 0.0) normal = normalize(normal - mat3(viewMatrix) * sfRelief);`);
}

export function alpineMaterial(tr, lowland = '', pole = 1) {
  return { region: tr ? 1 : 2, patch, writeShelter, land: /* glsl */`
  // All derivatives outside the land / distance branches. Texture coordinates use metres, never tile UVs.
  float hx = dFdx(vSfWorld.y), hy = dFdy(vSfWorld.y);
  float relief = 0.0, strength = 0.0;
  vec3 up = vec3(0.0, 1.0, 0.0);
  if (img.a > 0.8 && (vSfWorld.y > 650.0
#ifdef SF_SNOW
      || vSfWorld.y > SF_SNOW - 700.0
#endif
  )) {
    up = normalize((vec4(normalize(vNormal), 0.0) * viewMatrix).xyz);
    float slope = 1.0 - up.y;
    float dry = smoothstep(0.8, 1.0, img.a);
    float green = smoothstep(0.08, 0.42, (2.0 * land.g - land.r - land.b) / max(2.0 * l, 0.001));
    float high = smoothstep(2050.0, 2850.0, vSfWorld.y);
    green *= 1.0 - high;
    float cliff = smoothstep(650.0, 1650.0, vSfWorld.y) * (1.0 - green)
      * mix(smoothstep(0.075, 0.24, slope), smoothstep(0.035, 0.125, slope), high);
    float above = -1000.0;
#ifdef SF_SNOW
    above = vSfWorld.y - (SF_SNOW + ${tr ? snowRise.glsl('vSfWorld') : '0.0'});
#endif
    if (cliff > 0.0 || above > -700.0) {
      // Dyadic rotations: 8192 m (terrain-far.js) is an integer number of repeats on both axes, even after rotation.
      const mat2 SF_R4 = mat2(0.5, -0.75, 0.75, 0.5);
      const mat2 SF_R5 = mat2(0.9375, 0.3125, -0.3125, 0.9375);
      const mat2 SF_R6 = mat2(-0.625, 0.78125, -0.78125, -0.625);
      vec3 drift = textureGrad(uDetailTex, SF_R4 * vSfWorld.xz / 2048.0, SF_R4 * sfGx / 2048.0, SF_R4 * sfGy / 2048.0).rgb - 0.5;
      vec3 bed = vec3(0.0), joint = vec3(0.0);
      float chip = 0.0;
      // Two inclined cuts across the same rock, bent by much longer waves. The coarse bands break the silhouette
      // of snow tongues, the fine bands roughen only the nearby faces. All reads have faded out before their cutoff.
      if (sfDist < 8500.0) {
        vec2 dip = vec2(0.28, 2.35) / 512.0;
        vec2 uv = SF_R5 * vSfWorld.xz / 512.0 + dip * vSfWorld.y + drift.bg * vec2(0.12, 0.045);
        bed = (textureGrad(uDetailTex, uv, SF_R5 * sfGx / 512.0 + dip * hx, SF_R5 * sfGy / 512.0 + dip * hy).rgb - 0.5)
          * (1.0 - smoothstep(3600.0, 8500.0, sfDist));
#if SF_WATER >= 1
        if (sfDist < 2400.0) {
          vec2 tilt = vec2(-1.45, 0.32) / 128.0;
          vec2 crossUv = SF_R6 * vSfWorld.xz / 128.0 + tilt * vSfWorld.y + bed.bg * vec2(0.19, 0.045);
          joint = (textureGrad(uDetailTex, crossUv, SF_R6 * sfGx / 128.0 + tilt * hx, SF_R6 * sfGy / 128.0 + tilt * hy).rgb - 0.5)
            * (1.0 - smoothstep(850.0, 2400.0, sfDist));
          if (sfDist < 500.0) chip = (textureGrad(uDetailTex, vSfWorld.xz / 32.0 + joint.bg * 0.08, sfGx / 32.0, sfGy / 32.0).g - 0.5)
            * (1.0 - smoothstep(100.0, 500.0, sfDist));
        }
#endif
      }
      // North is -Z. A prevailing westerly scours west faces and leaves snow in the lee. Flat uplands
      // have neither bias and much less scatter, so the spring line stays off the high towns.
      float shelter = vShelter;
#ifdef SF_GEO_ROW
      if (vSfTile.z < 0.0) {   // same texel as LIGHT_B for the half grid, clamped to this slot
        int slot = int(-0.5 - vSfTile.z);
        vec2 origin = vec2(ivec2(slot % SF_GEO_ROW, slot / SF_GEO_ROW) * 65);
        shelter = textureLod(uGeoShelter, (origin + clamp(vSfGrid, 0.0, 64.0) + 0.5) / vec2(textureSize(uGeoShelter, 0)), 0.0).r;
      }
#endif
      float hollow = (shelter * 255.0 - 128.0) / 127.0;
      float exposure = dot(up.xz, vec2(85.0, ${(-165 * pole).toFixed(1)})) + hollow * 74.0;
      float scatter = (drift.b * 350.0 + drift.g * 150.0) * mix(0.38, 1.0, smoothstep(0.005, 0.07, slope));
      float cracks = bed.g * 0.62 + joint.b * 0.38;
      float cold = above + exposure + scatter + cracks * 90.0 + clamp(l - 0.12, -0.12, 0.10) * 650.0 - green * 120.0;
      float ledge = slope - hollow * 0.055 + dot(drift.gr, vec2(0.09, 0.09)) + bed.b * 0.10 + cracks * 0.19 + joint.g * 0.085 + chip * 0.05;
      float shed = smoothstep(0.035, 0.075, slope) * smoothstep(0.112, 0.166, ledge);
      float cover = smoothstep(-65.0, 100.0, cold) * (1.0 - shed);
      float face = dry * cliff;
      float cleft = abs(cracks + drift.r * 0.35);
      float seam = 1.0 - smoothstep(0.008, 0.055, cleft);
      float tone = clamp(0.78 + drift.b * 0.55 + bed.b * 0.63 + cleft * 1.9 + bed.r * 0.38 + joint.g * 0.65 + chip - seam * 0.27, 0.30, 1.85);
      vec3 rock = vec3(0.089, 0.093, 0.106) * tone + vec3(0.023, 0.008, -0.012) * (drift.g + joint.b);
      land = mix(land, rock, face * 0.96);
      sfSnow = dry * cover;
      float dust = 0.985 + drift.g * 0.10 + bed.b * 0.12 + joint.g * 0.12 + chip * 0.15;
      land = mix(land, vec3(0.83, 0.90, 0.98) * dust, sfSnow * 0.95);

      // Height for shading only, in metres. Keep snow smoother than the fractured rock underneath.
      relief = drift.r * 1.5 + bed.b * 2.4 + cleft * 1.65 + bed.r * 0.12 + joint.g * 0.28 + chip * 0.06;
      strength = mix(face, 0.19, sfSnow) * (1.0 - smoothstep(3500.0, 8500.0, sfDist));
    }
  }
${lowland}  vec2 dh = vec2(dFdx(relief), dFdy(relief));
  if (strength > 0.0) {
    // Map the height differential back onto the surface. No tangent attribute, no change to geometry or water.
    vec3 dx = vec3(sfGx.x, hx, sfGx.y), dy = vec3(sfGy.x, hy, sfGy.y);
    vec3 tx = cross(dy, up), ty = cross(up, dx);
    float det = dot(dx, tx);
    vec3 grad = (tx * dh.x + ty * dh.y) * (sign(det) / max(abs(det), 1e-6));
    sfRelief = grad * (strength * inversesqrt(1.0 + 3.0 * dot(grad, grad)));
  }
` };
}
