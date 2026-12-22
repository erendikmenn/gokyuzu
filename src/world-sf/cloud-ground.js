// What the clouds do to the world below them: their shade on the ground (a map cloud-volume.js works out, read by the terrain's shader), and
// the sunlight that is left where the aircraft is. The terrain knows only a hook (terrain-material.js: terrainMaterialState.clouds).
import * as THREE from 'three';
import { terrainMaterialState } from './terrain-material.js';
import { FLOOR } from './cloud-volume.js';

const PARS = /* glsl */`
uniform sampler2D uCloudShade; uniform vec4 uCloudAt; uniform vec4 uCloudSun;   // x0, z0, 1 / size, on; metres sideways per metre up to the sun, 1 / the light left at the aircraft, the light left beyond the map
float sfCloudShade(vec3 w) {
  vec2 uv = (w.xz + uCloudSun.xy * (${FLOOR.toFixed(1)} - w.y) - uCloudAt.xy) * uCloudAt.z, e = min(uv, 1.0 - uv);
  return mix(1.0, mix(uCloudSun.w, texture2D(uCloudShade, uv).r, smoothstep(0.0, 0.08, min(e.x, e.y))), uCloudAt.w) * uCloudSun.z;
}
`;
const SUN = 'directLight.color *= mix( 1.0, vSunVis, uSunVisOn );';

/** Ask the terrain's materials for the shade. `terrain`: the layer's object, whose materials are there already; beyond: the mean light outside the map. */
export function shadeGround(terrain, shade, sunDir, beyond = 1) {
  const up = Math.max(sunDir.y, 0.08), uniforms = { uCloudShade: { value: shade.texture }, uCloudAt: { value: shade.at }, uCloudSun: { value: new THREE.Vector4(sunDir.x / up, sunDir.z / up, 1, beyond) } };
  terrainMaterialState.clouds = (sh) => {
    if (!sh.fragmentShader.includes(SUN)) return;
    Object.assign(sh.uniforms, uniforms);
    sh.fragmentShader = sh.fragmentShader.replace('varying vec3 vSfWorld;', 'varying vec3 vSfWorld;' + PARS).replaceAll(SUN, SUN + ' directLight.color *= sfCloudShade( vSfWorld );');
  };
  const seen = new Set();
  terrain.traverse((o) => { for (const m of [].concat(o.material || [])) if (m.name === 'sf-terrain' && !seen.has(m)) { seen.add(m); m.needsUpdate = true; } });
  return uniforms;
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
