// ?terrainExp=atlas. Regional inputs are constants for a flight, never a camera-position lookup.
// The imagery provides the local land cover. Latitude only sets which aspect stays cooler.
import { alpineMaterial } from './terrain-alpine.js';
import { SNOW_LINE } from './terrain-material.js';

const bounded = (v, lo, hi, fallback) => Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fallback;
export function atlasRegion({ latitude, humidity, snowLine } = {}) {
  const pole = bounded(latitude / 30, -1, 1, 0);
  const wet = bounded(humidity, 0, 1, 0.5);
  return { pole, wet, line: bounded(snowLine, 0, 9000, 0) };
}

export function atlasSeason(ctx, snowOn) {
  const tr = ctx.map?.id === 'tr';
  const { pole, wet, line } = atlasRegion(tr ? { latitude: 39, snowLine: SNOW_LINE } : ctx.map?.terrainClimate);
  const snow = snowOn ? ctx.air?.snowLine ?? (ctx.quality?.deviceClass === 'phone' ? 0 : line) : 0;
  const alpine = alpineMaterial(tr);
  alpine.atlas = { pole, wet, key: 't' + pole + 'w' + wet };
  alpine.land += lowland(pole, wet);
  return { alpine, snow };
}

// Ground colours in linear light. Leave neutral pavement alone. Shift warm, open ground toward straw
// on exposed slopes, deepen the greens in gullies and lift the darkest canopy in shadow.
// Keep the alpine mix intact at the summit and wherever its snow already covers the ground.
function lowland(pole, wet) {
  return /* glsl */`
  if (img.a > 0.9 && sfDist < 18000.0 && vSfWorld.y < 2600.0) {
    vec3 n = normalize((vec4(normalize(vNormal), 0.0) * viewMatrix).xyz);
    float grade = 1.0 - n.y;
    float invL = 1.0 / max(0.025, l);
    float leaf = smoothstep(0.12, 0.56, (2.0 * img.g - img.r - img.b) * invL);
    float straw = smoothstep(0.12, 0.53, (img.r - img.b) * invL);
    float bank = smoothstep(0.007, 0.105, grade);
    float rural = max(max(leaf, straw), bank);
    float weight = rural * smoothstep(0.9, 1.0, img.a) * (1.0 - sfSnow)
      * (1.0 - smoothstep(1950.0, 2600.0, vSfWorld.y)) * (1.0 - smoothstep(7500.0, 18000.0, sfDist));
    float bowl = (vShelter * 255.0 - 128.0) / 127.0;
    float moisture = clamp(${wet.toFixed(4)} - n.z * ${pole.toFixed(4)} * 0.42 + bowl * 0.32, 0.0, 1.0);
    float canopy = leaf * (1.0 - smoothstep(0.045, 0.14, l));
    vec3 soil = vec3(1.13, 1.015, 0.84) - vec3(0.16, 0.10, 0.025) * moisture;
    vec3 grass = vec3(1.05, 1.10, 0.87) + vec3(-0.31, -0.15, 0.13) * moisture;
    vec3 gain = mix(soil, grass, leaf) * (1.0 - 0.24 * bowl - 0.17 * bank * (1.0 - leaf));
    land = mix(land, land * gain + vec3(0.004, 0.008, 0.005) * canopy, weight);
  }
`;
}
