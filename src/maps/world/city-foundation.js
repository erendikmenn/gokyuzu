import { named } from './city-styles.js';

// The relief holds a large building in a flat city as a low hill. Its front
// goes on down to the street there, and is a retaining wall only where the
// ground falls by more than this share of the plan. On a smaller plan that is
// less than the one floor which keeps its windows anyway.
export const steepShare=.15,smallPlan=21;
// At least this much of a deep foundation is plain, in metres.
export const plinth=5;

// On a slope a house stands on a wall which follows the ground down, see
// fitToGrade. Keep the windows of one floor there, as houses on a slope have,
// of more floors on a deep drop, and draw the rest as plain masonry. The
// extrusion marks walls whose V is zero at the entrance: the low six bits of
// their alpha are the last V with windows, in halves. The alpha is over .5 on
// every other wall, and below a large plan on gentle ground. The light of the
// street is as strong along a foundation as at the entrance. Only there: V is
// negative on a hall, a blank wall or half a roof as well.
export function applyCityFoundation(material) {
  const before=material.onBeforeCompile,key=material.customProgramCacheKey();
  material.onBeforeCompile=function(shader,renderer) {
    before.call(this,shader,renderer);
    shader.vertexShader=shader.vertexShader
      .replace('varying vec3 vTint;','varying vec3 vTint;\nvarying float vFooting;')
      .replace('vTint = aTint.rgb;','vTint = aTint.rgb;\nvFooting = aTint.a>.998 ? 1e4 : aTint.a>.5 ? 1e3 : -.5*mod(floor(255.*aTint.a+.5),64.);');
    shader.fragmentShader=shader.fragmentShader
      .replace('varying vec3 vTint;','varying vec3 vTint;\nvarying float vFooting;')
      .replace('exp2(-0.74 * abs(vFacade.y))','exp2(-0.74 * (vFooting>5e3 ? abs(vFacade.y) : max(vFacade.y, 0.)))')
      .replace('vec4 cityAlb =',`bool footing=vFooting<1.&&vFacade.y<vFooting-.001;
if(footing)cityUV.z=${named.blank_stucco.index}.;
vec4 cityAlb =`)
      .replace('diffuseColor.rgb *= cityAlb.rgb * cityTint;',
        `if(footing)cityTint=mix(cityTint,vec3(.56,.52,.45),.75);
diffuseColor.rgb *= cityAlb.rgb * cityTint;`);
  };
  material.customProgramCacheKey=()=>'world-footing-'+key;
}
