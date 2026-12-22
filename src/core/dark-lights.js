// Lights that are off cost nothing per pixel. The light count is part of a program's key, so the cockpit, flare and
// landing lights stay in the scene at intensity 0 (no compile hitch when one comes on), and three.js then runs the
// whole BRDF for each of them on every lit pixel and adds zero. It already computes `directLight.visible` (false for a
// black light, or out of range / outside the cone): skip the BRDF then. The picture is the same. Import this before any
// module that copies the chunk (terrain-material.js). ?darklights=1 keeps three's own loop (A/B measurements).
import * as THREE from 'three';

const CALL = 'RE_Direct( directLight,';
/** The chunk with the point and spot loops guarded (three's own text if its shape is not the expected one). */
export function skipDarkLights(chunk) {
  const at = (s) => chunk.indexOf(s);
  const point = at('getPointLightInfo('), spot = at('getSpotLightInfo('), sun = at('getSunLightInfo(');
  if (point < 0 || spot < point || sun < spot) return chunk;
  let out = chunk;
  for (const from of [spot, point]) {   // (from the back: earlier positions stay valid)
    const i = out.indexOf(CALL, from);
    if (i < 0) return chunk;
    out = `${out.slice(0, i)}if ( directLight.visible ) ${out.slice(i)}`;
  }
  return out;
}
const off = typeof location !== 'undefined' && new URLSearchParams(location.search).get('darklights') === '1';
if (!off) THREE.ShaderChunk.lights_fragment_begin = skipDarkLights(THREE.ShaderChunk.lights_fragment_begin);
