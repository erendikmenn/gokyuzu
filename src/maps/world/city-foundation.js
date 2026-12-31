import { named } from './city-styles.js';

// The relief holds a large building in a flat city as a low hill. Its front
// goes on down to the street there, and is a retaining wall only where the
// ground falls by more than this share of the plan. On a smaller plan that is
// less than the one floor which keeps its windows anyway.
export const steepShare=.15,smallPlan=21;

// On a slope a house stands on a wall which follows the ground down, see
// fitToGrade. Keep the windows of one floor there, as houses on a slope have,
// and draw the rest as plain masonry. The extrusion marks walls whose V is
// zero at the entrance: their alpha is the last V with windows, in halves.
// It is over .5 on every other wall, and below a large plan on gentle ground.
export function applyCityFoundation(material) {
  const before=material.onBeforeCompile,key=material.customProgramCacheKey();
  material.onBeforeCompile=function(shader,renderer) {
    before.call(this,shader,renderer);
    shader.vertexShader=shader.vertexShader
      .replace('varying vec3 vTint;','varying vec3 vTint;\nvarying float vFooting;')
      .replace('vTint = aTint.rgb;','vTint = aTint.rgb;\nvFooting = aTint.a>.5 ? 1e4 : -127.5*aTint.a;');
    shader.fragmentShader=shader.fragmentShader
      .replace('varying vec3 vTint;','varying vec3 vTint;\nvarying float vFooting;')
      .replace('vec4 cityAlb =',`bool footing=vFooting<1.&&vFacade.y<vFooting-.001;
if(footing)cityUV.z=${named.blank_stucco.index}.;
vec4 cityAlb =`)
      .replace('diffuseColor.rgb *= cityAlb.rgb * cityTint;',
        `if(footing)cityTint=mix(cityTint,vec3(.56,.52,.45),.75);
diffuseColor.rgb *= cityAlb.rgb * cityTint;`);
  };
  material.customProgramCacheKey=()=>'world-footing-'+key;
}
