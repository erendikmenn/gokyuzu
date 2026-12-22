// The world's air for the clouds: the haze of the ground and the sky (environment-atmosphere.js puts it into three's fog chunk), taken from
// the chunk as it stands when the clouds are made. A change of the haze reaches the clouds without a word here.
import * as THREE from 'three';
import { ATMO } from './environment-atmosphere.js';

/** GLSL: cloudAir(col, ray) = the haze between the eye and a point `ray` metres away, over the light `col` coming from there. Needs USE_FOG. */
export function cloudAirGLSL(night = false) {
  const chunk = THREE.ShaderChunk.fog_pars_fragment.replace(/\bvarying\s+(float|vec3)\s+(vFog\w+);/g, '$1 $2;');
  return /* glsl */`
#define SF_FOG_PX 1
${chunk}
vec3 cloudAir(vec3 col, vec3 ray) {
  vFogRay = ray;
  vFogDepth = length(ray);
  vFogCamOD = exp(-max(cameraPosition.y, -5.0) / vec3(${[ATMO.HR, ATMO.HM, ATMO.HH].map((x) => x.toFixed(1)).join(',')}));
  ${night ? `// (the night's air takes blue away and puts no light in its place until far out: right for the dark ground, but clouds in moonlight would turn
  // mustard half way to the horizon. They fade evenly)
  vec3 air = sfAerial(vec3(0.0)), T = sfAerial(vec3(1.0)) - air; return col * mix(vec3(T.g), T, 0.2) + air;` : 'return sfAerial(col);'}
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
