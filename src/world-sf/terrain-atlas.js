// ?terrainExp=atlas. Regional inputs are constants for a flight, never a camera-position lookup.
// The imagery provides the local land cover. Latitude only sets which aspect stays cooler.
import { alpineMaterial } from './terrain-alpine.js';
import { atlasRegion } from './terrain-climate.js';
import { SNOW_LINE } from './terrain-material.js';
import { LOOKFX } from './lookfx.js';

export function atlasSeason(ctx, snowOn) {
  const tr = ctx.map?.id === 'tr';
  const climate = ctx.map?.terrainClimate;
  const { pole, wet, line } = atlasRegion({
    latitude: climate?.latitude ?? ctx.region?.origin?.lat ?? ctx.map?.region?.origin?.lat ?? (tr ? 39 : undefined),
    humidity: climate?.humidity,
    snowLine: tr ? SNOW_LINE : climate?.snowLine,
  });
  const snow = snowOn ? ctx.air?.snowLine ?? (ctx.quality?.deviceClass === 'phone' ? 0 : line) : 0;
  if (!LOOKFX.ground) return { snow, alpine: alpineMaterial(tr) };
  const device = ctx.quality?.deviceClass;
  const cap = ['phone', 'software', 'entry'].includes(device) ? 0 : device === 'tablet' ? 1 : device === 'integrated' ? 2 : 3;
  // Don't fade out dry high plateaus in a region with no snow metadata.
  const top = tr ? 2600 : line ? Math.max(650, line + 470) : 9000;
  const alpine = alpineMaterial(tr, lowland(pole, wet, top), pole);
  alpine.atlas = { pole, wet, cap, top, key: 't' + pole + 'w' + wet + 'p' + cap + 'r' + top };
  return { alpine, snow };
}

// Ground colours in linear light. Leave neutral pavement alone. Shift warm, open ground toward straw
// on exposed slopes, deepen the greens in gullies and lift the darkest canopy in shadow.
// Keep the alpine mix intact at the summit and wherever its snow already covers the ground.
function lowland(pole, wet, top) {
  return /* glsl */`
  if (img.a > 0.9 && sfDist < 18000.0 && vSfWorld.y < ${top.toFixed(1)}) {
    up = normalize((vec4(normalize(vNormal), 0.0) * viewMatrix).xyz);
    float grade = 1.0 - up.y;
    float invL = 1.0 / max(0.025, l);
    float leaf = smoothstep(0.12, 0.56, (2.0 * img.g - img.r - img.b) * invL);
    float straw = smoothstep(0.12, 0.53, (img.r - img.b) * invL);
    float bank = smoothstep(0.007, 0.105, grade);
    float rural = max(max(leaf, straw), bank);
    float weight = rural * smoothstep(0.9, 1.0, img.a) * (1.0 - sfSnow)
      * (1.0 - smoothstep(${(top - 650).toFixed(1)}, ${top.toFixed(1)}, vSfWorld.y)) * (1.0 - smoothstep(7500.0, 18000.0, sfDist));
    float bowl = (vShelter * 255.0 - 128.0) / 127.0;
    float moisture = clamp(${wet.toFixed(4)} - up.z * ${pole.toFixed(4)} * 0.42 + bowl * 0.32, 0.0, 1.0);
    float canopy = leaf * (1.0 - smoothstep(0.045, 0.14, l));
    vec3 soil = vec3(1.13, 1.015, 0.84) - vec3(0.16, 0.10, 0.025) * moisture;
    vec3 grass = vec3(1.05, 1.10, 0.87) + vec3(-0.31, -0.15, 0.13) * moisture;
    vec3 gain = mix(soil, grass, leaf) * (1.0 - 0.24 * bowl - 0.17 * bank * (1.0 - leaf));
    vec3 albedo = land * gain + vec3(0.008, 0.013, 0.009) * canopy;
#if SF_ATLAS > 0 && SF_WATER >= 1
    // Metres per pixel on the terrain, including foreshortened slopes. Take all derivatives
    // outside the branches. A parent band still has full weight wherever it bends a finer one.
    float span = sqrt(max(dot(sfGx, sfGx) + hx * hx, dot(sfGy, sfGy) + hy * hy));
    if (weight > 0.0 && sfDist < 9600.0 && span < 28.0) {
      const mat2 SF_R7 = mat2(0.875, -0.5, 0.5, 0.875);
      const mat2 SF_R8 = mat2(0.46875, 0.875, -0.875, 0.46875);
      const mat2 SF_R9 = mat2(-0.78125, 0.625, -0.625, -0.78125);
      float reach = (1.0 - smoothstep(4000.0, 9600.0, sfDist)) * (1.0 - smoothstep(9.0, 28.0, span));
      vec3 broad = textureGrad(uDetailTex, SF_R7 * vSfWorld.xz / 1024.0, SF_R7 * sfGx / 1024.0, SF_R7 * sfGy / 1024.0).rgb - 0.5;
      vec3 tuft = vec3(0.0);
      float grain = 0.0;
      float contrast = 0.0;
#if SF_ATLAS >= 2
      // Recover field edges from the photo's own four-texel average. Stay inside the photo,
      // reject mixed land/water and stop when the projected footprint approaches that mip.
      if (texels < 3.0 && uTile.y > 1.0) {
        vec2 edge = min(vSfUv, 1.0 - vSfUv) * 512.0;
        vec4 avg = textureLod(uImg, vSfUv, 2.0);
        vec3 y = vec3(0.2126, 0.7152, 0.0722);
        float delta = dot(img.rgb - avg.rgb, y) / max(0.055, dot(img.rgb + avg.rgb, y));
        contrast = clamp(delta, -0.28, 0.28) * smoothstep(0.95, 1.0, avg.a) * smoothstep(2.0, 5.0, min(edge.x, edge.y))
          * (1.0 - smoothstep(0.8, 3.0, texels)) * smoothstep(1.0, 4.0, uTile.y);
      }
      if (sfDist < 3200.0 && span < 7.0) {
        vec2 dip = vec2(0.19, 1.67) / 256.0;
        vec2 uv = SF_R8 * vSfWorld.xz / 256.0 + dip * vSfWorld.y + broad.bg * vec2(0.095, 0.026);
        tuft = (textureGrad(uDetailTex, uv, SF_R8 * sfGx / 256.0 + dip * hx, SF_R8 * sfGy / 256.0 + dip * hy).rgb - 0.5)
          * (1.0 - smoothstep(1150.0, 3200.0, sfDist)) * (1.0 - smoothstep(2.5, 7.0, span));
#if SF_ATLAS >= 3 && SF_WATER >= 2
        if (sfDist < 800.0 && span < 2.0) {
          vec2 fine = SF_R9 * vSfWorld.xz / 64.0 + tuft.bg * vec2(0.12, 0.031);
          grain = (textureGrad(uDetailTex, fine, SF_R9 * sfGx / 64.0, SF_R9 * sfGy / 64.0).g - 0.5)
            * (1.0 - smoothstep(200.0, 800.0, sfDist)) * (1.0 - smoothstep(0.5, 2.0, span));
        }
#endif
      }
#endif
      // Open stubble, rounded crowns and broken seams in the exposed, inclined beds.
      float stone = smoothstep(0.005, 0.065, grade) * (1.0 - 0.86 * leaf);
      float seam = tuft.g * 0.65 + broad.g * 0.57 + tuft.b * 0.85;
      float cleft = smoothstep(0.02, 0.32, -seam);
      float cover = broad.g * 0.38 + tuft.b * 0.34 + (moisture - 0.5) * 0.25;
      float crown = smoothstep(-0.35, 0.29, tuft.g * 0.85 + broad.r * 0.65 + cover) - 0.5;
      float field = broad.b * 0.21 + cover + broad.r * 0.28 + tuft.g * 0.34 + tuft.r * 0.35 + grain * 0.4;
      float colour = mix(field, crown * 0.68 + tuft.r * 0.52 + broad.b * 0.26 + grain * 0.6, canopy);
      colour = mix(colour, abs(seam) * 0.77 - 0.14 - cleft * 0.42 + broad.r * 0.57 + tuft.r * 0.64 + grain, stone);
      vec3 tint = vec3(0.24, 0.0, -0.27) * broad.b + vec3(-0.12, -0.055, 0.16) * stone;
      albedo *= clamp(1.0 + reach * (contrast + (colour + tint) * (1.0 - 2.0 * abs(contrast))), 0.42, 1.65);
      float mound = mix(broad.g * 0.67 + tuft.g * 0.24, crown * 0.68 + tuft.g * 0.23, canopy);
      mound = mix(mound, broad.g * 1.8 + abs(seam) * 0.94 - cleft * 0.23 + tuft.r * 0.13, stone);
      // Share alpine's bounded surface gradient. The DEM and the water normal never change.
      float amount = reach * weight * (1.0 - smoothstep(0.0, 0.6, strength));
      relief = mix(relief, mound + broad.r * 0.21 + tuft.r * 0.075 + grain * 0.06, amount);
      strength = max(strength, amount * 0.78 * (1.0 - smoothstep(0.5, 5.0, span)));
    }
#endif
    land = mix(land, albedo, weight);
  }
`;
}
