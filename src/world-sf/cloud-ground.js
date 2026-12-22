// What the clouds do to the world below them: their shade on the ground (a map cloud-volume.js works out, read by the terrain's shader), what
// their rain makes wet, and the sunlight that is left where the aircraft is. The terrain knows only a hook (terrain-material.js: terrainMaterialState.clouds).
import * as THREE from 'three';
import { terrainMaterialState } from './terrain-material.js';
import { FLOOR } from './cloud-volume.js';
import { RAIN_MAP_GLSL } from './cloud-rain-map.js';
import { STORM_GLSL } from './cloud-storm.js';

const PARS = /* glsl */`
uniform sampler2D uCloudShade; uniform vec4 uCloudAt; uniform vec4 uCloudSun;   // x0, z0, 1 / size, on; metres sideways per metre up to the sun, 1 / the light left at the aircraft, the light left beyond the map
uniform float uCloudOver;   // how much of the sky a sheet of cloud covers
float sfCloudOpen(vec3 w) {   // the share of the sun's light that gets through
  vec2 uv = (w.xz + uCloudSun.xy * (${FLOOR.toFixed(1)} - w.y) - uCloudAt.xy) * uCloudAt.z, e = min(uv, 1.0 - uv);
  return mix(1.0, mix(uCloudSun.w, texture2D(uCloudShade, uv).r, smoothstep(0.0, 0.08, min(e.x, e.y))), uCloudAt.w);
}
/** What comes from the sky, seen from under a cloud: grey. */
vec3 sfUnderCloud(vec3 c, float open) { float k = uCloudOver * uCloudAt.w * (1.0 - smoothstep(0.4, 0.95, open)); return mix(c, vec3(dot(c, vec3(0.25, 0.5, 0.25))) * vec3(0.97, 1.0, 1.04), 0.85 * k); }
`;
const SUN = 'directLight.color *= mix( 1.0, vSunVis, uSunVisOn );', END = '#include <lights_fragment_end>', LAND = 'material.specularF90 = mix(1.0, uLandSpec, sfLandA);';
/** How wet the ground is at xz, 0 .. 1: rain leans with the wind, so what falls here left the cloud a little upwind (a few hundred metres: left out). */
const WET = `${RAIN_MAP_GLSL}\nfloat sfWetAt(vec2 xz) { return smoothstep(0.02, 0.22, rainMap(xz, 0.0).x); }\n`;

/**
 * Ask the terrain's materials for the shade. `terrain`: the layer's object, whose materials are there already; beyond: the mean light outside
 * the map; over: how much of the sky is covered by a sheet; rain: the map's uniforms (cloud-rain.js), or null where it never rains; storm: those of cloud-storm.js.
 */
export function shadeGround(terrain, shade, sunDir, { beyond = 1, over = 0, rain = null, storm = null } = {}) {
  const up = Math.max(sunDir.y, 0.08), uniforms = { uCloudShade: { value: shade.texture }, uCloudAt: { value: shade.at }, uCloudSun: { value: new THREE.Vector4(sunDir.x / up, sunDir.z / up, 1, beyond) }, uCloudOver: { value: over }, ...rain, ...storm };
  terrainMaterialState.clouds = (sh) => {
    if (!sh.fragmentShader.includes(SUN)) return;
    Object.assign(sh.uniforms, uniforms);
    sh.fragmentShader = sh.fragmentShader.replace('varying vec3 vSfWorld;', 'varying vec3 vSfWorld;' + PARS + (rain ? WET : '') + (storm ? STORM_GLSL : '')).replaceAll(SUN, SUN + ' directLight.color *= sfCloudOpen( vSfWorld ) * uCloudSun.z;')
      .replace(END, `{ float open = sfCloudOpen( vSfWorld ); radiance = sfUnderCloud( radiance, open ) * mix( 1.0, 0.75 + 0.25 * open, uCloudOver ); iblIrradiance = sfUnderCloud( iblIrradiance, open ); ${storm ? 'reflectedLight.directDiffuse += material.diffuseColor * stormLight( vSfWorld ) * 0.4;' : ''} }\n${END}`);
    // wet land: darker, and with a sheen of the grey sky at a low angle
    if (rain) sh.fragmentShader = sh.fragmentShader.replace(LAND, `${LAND}\n{ float wet = sfWetAt( vSfWorld.xz ) * sfLandA; material.diffuseColor *= 1.0 - 0.34 * wet; material.specularF90 = mix( material.specularF90, 0.55, wet ); material.roughness = mix( material.roughness, 0.42, wet ); }`);
  };
  const seen = new Set();
  terrain.traverse((o) => { for (const m of [].concat(o.material || [])) if (m.name === 'sf-terrain' && !seen.has(m)) { seen.add(m); m.needsUpdate = true; } });
  return uniforms;
}

/**
 * Wet runways, taxiways and aprons (airports_ground.js: the materials called apt-*, which come and go with the airports). They darken and
 * mirror the sky, in the puddles most. `airports`: their layer's object. Returns look(): call it now and then for the ones that came in.
 */
export function wetPavements(airports, uniforms) {
  const seen = new WeakSet();
  const wet = (m) => {
    const before = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m);
    m.onBeforeCompile = (sh, r) => {
      before.call(m, sh, r);
      if (!sh.fragmentShader.includes('varying vec2 vWxz;')) return;
      Object.assign(sh.uniforms, uniforms);
      sh.fragmentShader = sh.fragmentShader.replace('varying vec2 vWxz;', 'varying vec2 vWxz;' + PARS + WET)
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
{ float wet = sfWetAt( vWxz ), a = texture2D( tMacro, vWxz / 31.0 ).r, b = texture2D( tMacro, vWxz / 190.0 + 0.4 ).r, pool = smoothstep( 0.50, 0.66, a * 0.55 + b * 0.45 );
  material.diffuseColor *= 1.0 - 0.5 * wet; material.roughness = mix( material.roughness, mix( 0.24, 0.05, pool ), wet ); material.specularColor = mix( material.specularColor, vec3( 0.03 ), wet ); material.specularColorBlended = material.specularColor; }`)
        .replace(END, `{ float open = sfCloudOpen( vec3( vWxz.x, 0.0, vWxz.y ) ); radiance = sfUnderCloud( radiance, open ); iblIrradiance = sfUnderCloud( iblIrradiance, open ); }\n${END}`);
    };
    m.customProgramCacheKey = () => key() + 'wet';
    m.needsUpdate = true;
  };
  return () => airports.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) if (m && /^apt-/.test(m.name) && !seen.has(m)) { seen.add(m); if (/^apt-(runway|taxiway|apron|pad|blast|shoulder|paint)$/.test(m.name)) wet(m); } });
}

/**
 * How much of the sunlight reaches a point, 0.2 .. 1, from the list of clouds: the way to the sun through each puff, no texture and no
 * reading back. Good to a tenth or so, which is all the light on one aircraft needs.
 */
export function sunAt(field, p, sunDir) {
  const up = Math.max(sunDir.y, 0.08), reach = Math.min(16000, Math.max(0, 11500 - p.y) / up), x1 = p.x + sunDir.x * reach, z1 = p.z + sunDir.z * reach; let through = 0;
  for (const c of field.cells(Math.min(p.x, x1) - 200, Math.min(p.z, z1) - 200, Math.max(p.x, x1) + 200, Math.max(p.z, z1) + 200)) for (const q of c.puffs) {
    // the ray in the puff's own frame, scaled to a unit ball
    const dx = p.x - q.x, dz = p.z - q.z, k = 0.86;   // (lobes cut into the body: the cloud one sees is a little smaller)
    const ox = (dx * q.c + dz * q.s) / (q.rx * k), oz = (-dx * q.s + dz * q.c) / (q.rz * k), oy = (p.y - q.y) / (q.ry * k);
    const vx = (sunDir.x * q.c + sunDir.z * q.s) / (q.rx * k), vz = (-sunDir.x * q.s + sunDir.z * q.c) / (q.rz * k), vy = sunDir.y / (q.ry * k);
    const a = vx * vx + vy * vy + vz * vz, b = ox * vx + oy * vy + oz * vz, e = b * b - a * (ox * ox + oy * oy + oz * oz - 1);
    if (e <= 0) continue;
    const s = Math.sqrt(e), t1 = (-b + s) / a; let t0 = Math.max(0, (-b - s) / a);
    if (p.y + sunDir.y * t1 < q.base) continue;
    if (p.y < q.base) t0 = Math.max(t0, (q.base - p.y) / up);
    if (t1 > t0) through += (t1 - t0) * (q.wisp > 0.5 ? 0.0012 : 0.02);
  }
  return 0.2 + 0.8 * Math.exp(-0.5 * through);
}
