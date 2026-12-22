// The world's air for the clouds: the haze of the ground and the sky (environment-atmosphere.js puts it into three's fog chunk), taken from
// the chunk as it stands when the clouds are made. A change of the haze reaches the clouds without a word here.
import * as THREE from 'three';
import { ATMO } from './environment-atmosphere.js';

/** GLSL: cloudAir(col, ray) = the haze between the eye and a point `ray` metres away, over the light `col` coming from there. Needs USE_FOG. */
export function cloudAirGLSL() {
  const chunk = THREE.ShaderChunk.fog_pars_fragment.replace(/\bvarying\s+(float|vec3)\s+(vFog\w+);/g, '$1 $2;');
  return /* glsl */`
#define SF_FOG_PX 1
${chunk}
vec3 cloudAir(vec3 col, vec3 ray) {
  vFogRay = ray;
  vFogDepth = length(ray);
  vFogCamOD = exp(-max(cameraPosition.y, -5.0) / vec3(${[ATMO.HR, ATMO.HM, ATMO.HH].map((x) => x.toFixed(1)).join(',')}));
  return sfAerial(col);
}
`;
}

/** GLSL for the end of a composite: linear light -> what the canvas shows. */
export const TO_SCREEN_GLSL = /* glsl */`
vec3 toScreen(vec3 c) {
  #ifdef TONE_MAPPING
    c = toneMapping(c);
  #endif
  return linearToOutputTexel(vec4(c, 1.0)).rgb;
}
`;
