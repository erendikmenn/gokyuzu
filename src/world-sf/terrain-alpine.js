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
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vShelter;');
  if (batch) sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform highp sampler2D uGeoShelter;');
}

export function alpineMaterial(tr) {
  return { region: tr ? 1 : 2, patch, writeShelter, land: /* glsl */`
  if (img.a > 0.8 && (vSfWorld.y > 650.0
#ifdef SF_SNOW
      || vSfWorld.y > SF_SNOW - 700.0
#endif
  )) {
    vec3 up = normalize((vec4(normalize(vNormal), 0.0) * viewMatrix).xyz);
    float slope = 1.0 - up.y;
    float dry = smoothstep(0.8, 1.0, img.a);
    float green = smoothstep(0.08, 0.42, (2.0 * land.g - land.r - land.b) / max(2.0 * l, 0.001));
    float cliff = smoothstep(650.0, 1650.0, vSfWorld.y) * smoothstep(0.075, 0.24, slope) * (1.0 - green);
    float above = -1000.0;
#ifdef SF_SNOW
    above = vSfWorld.y - (SF_SNOW + ${tr ? snowRise.glsl('vSfWorld') : '0.0'});
#endif
    if (cliff > 0.0 || above > -700.0) {
      vec3 drift = textureGrad(uDetailTex, SF_R2 * vSfWorld.xz / 2048.0, SF_R2 * sfGx / 2048.0, SF_R2 * sfGy / 2048.0).rgb - 0.5;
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
      float exposure = dot(up.xz, vec2(85.0, -165.0)) + hollow * 74.0;
      float scatter = (drift.b * 360.0 + drift.g * 170.0) * mix(0.38, 1.0, smoothstep(0.005, 0.07, slope));
      float cold = above + exposure + scatter + clamp(l - 0.12, -0.12, 0.10) * 650.0 - green * 120.0;
      float shed = smoothstep(0.10, 0.21, slope + drift.g * 0.14 - hollow * 0.045);
      float cover = smoothstep(-100.0, 145.0, cold) * (1.0 - shed);
      vec3 rock = vec3(0.116, 0.109, 0.104) * (1.0 + drift.b * 0.65 + drift.g * 0.45);
      land = mix(land, rock, dry * cliff * 0.86);
      sfSnow = dry * cover;
      land = mix(land, vec3(0.87, 0.92, 0.98) * (1.0 + drift.g * 0.10), sfSnow * 0.94);
    }
  }
` };
}
