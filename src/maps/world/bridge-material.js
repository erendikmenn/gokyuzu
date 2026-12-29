// The bridge batch uses the terrain's sun, environment and roughness.
// A section stores the signed half width and its station along the
// road, in metres. The same coordinates follow a bend or a grade,
// remain fixed through a chart change and work on the far LOD too.
import * as T from 'three';

const deckVertex = /* glsl */`
// Decode the four byte colour attribute before interpolation. The
// station is biased so a short approach before station zero is valid.
vec4 encoded = floor(color * 255. + .5);
bool cable = encoded.a == 3.;
float side = (encoded.a == 1. || encoded.a == 5. || encoded.a == 7. ? -1. : 1.) * encoded.r / 8.;
float station = (encoded.g + 256.*encoded.b - 32768.) / 4.;
vBridge = encoded.a == 0. ? vec4(0.) :
          vec4(side,abs(side),station,cable ? -1. : 1.);
if (encoded.a == 4.) {
  vBridge = vec4(.25*encoded.g-32.,0.,.5*encoded.b-12.,2.);
  vColor.rgb = color.r * vec3(1.,.865,.71);
} else if (encoded.a > 0.) {
  vec3 albedo = cable ? vec3(.26,.242,.212) : vec3(.058,.056,.054);
  vColor.rgb = albedo * mix(1.,.115,uBridgeNight);
}
// The geometry is opaque. Interpolate the sunlight and lamp return
// in its unused opacity channel, then restore opacity in the fragment.
vColor.a=encoded.a >= 7. ? .045 : encoded.a >= 5. ? .24 : 1.;
`;

const dayPaint = /* glsl */`
diffuseColor.rgb *= vColor.a;
diffuseColor.a=1.;
vec2 spanPx = max(vec2(.03), fwidth(vBridge.xz));
float width = vBridge.y;
float across = abs(vBridge.x);
float margin = width - across;
// Project the mortar courses in metres in the tower frame, with
// staggered joints and a small amount of individual weathering.
// Fade the joints smoothly once a single pixel covers a full course.
if (vBridge.w > 1.995) {
  vec2 metres = vec2(1.98,.92);
  vec2 st = vBridge.xz / metres;
  st.x += fract(.561*floor(st.y));
  vec2 cell = floor(st);
  vec2 seam = abs(fract(st+.5)-.5)*metres;
  vec2 joint = 1.-smoothstep(vec2(.006),vec2(.045)+.45*spanPx,seam);
  joint *= min(vec2(1.),vec2(.16)/spanPx);
  float wash = fract(52.982*fract(dot(cell,vec2(.0671,.00584))));
  float shade = .9+.2*wash-.36*max(joint.x,joint.y);
  float nearStone = 1.-smoothstep(.35,.95,max(.5*spanPx.x,spanPx.y));
  diffuseColor.rgb *= mix(1.,shade,nearStone);
}
// The side faces share one edge with the road surface. Their other
// edge has a zero tag. Keep markings on the road.
float onDeck = 1.-smoothstep(.001,.003,abs(vBridge.w-1.));
float paintReturn = 0.;
if (onDeck > 0. && width > 2.6) {
  float rim = 1.-smoothstep(.04,.11+.5*spanPx.x,abs(margin-.57));
  float paintOpacity = min(1.,.23/spanPx.x);
  float lane = width > 6.5 ? width/2. : width;
  float divider = 1.-smoothstep(.04,.11+.5*spanPx.x,abs(across-lane));
  float dash = 1.-smoothstep(.95,1.35+.5*spanPx.y,abs(mod(vBridge.z,8.)-4.));
  // The detailed deck's raised centre stripe ends at station zero.
  // Its flush continuation in the recess shares the same light falloff.
  float centreMark = (1.-smoothstep(.23,.24,vColor.a))*step(3.21,width)*
                     (1.-smoothstep(.04,.11+.5*spanPx.x,across));
  float paint = max(centreMark,max(rim, divider*dash*step(6.51,width)));
  paintReturn = .78*onDeck*paint*paintOpacity;
  if (uBridgeNight < .5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.55,.54,.49)*vColor.a,paintReturn);
}
`;

const nightLights = /* glsl */`
if(uBridgeNight > .5) {
  // Preserve the lit stone and steel against the dark sky. A modelled
  // lamp may be bright, even when there is no direct light on the span.
  totalEmissiveRadiance += diffuseColor.rgb * (.36 + .58*step(.98,vColor.r));
  float cable = 1.-smoothstep(-1.,-.997,vBridge.w);
  if (onDeck > 0. || cable > 0.) {
    // Keep lamps in metres and integrate the light footprint over
    // the screen pixel. Thin lamps become a continuous faint line,
    // without stepping or an extra pass over the water.
    float period = cable>0. ? max(1.,width) : 34.;
    float along = abs(mod(vBridge.z,period)-.5*period);
    float x = cable>0. ? 0. : margin - .77;
    vec2 radius = cable>0. ? vec2(.95,.69) : vec2(1.12,1.36);
    vec2 px = vec2(cable>0. ? .15 : spanPx.x, spanPx.y);
    vec2 area = radius*radius + .17*px*px;
    vec2 delta = vec2(x,along);
    float core = exp2(-dot(delta,delta/area)) * radius.x*radius.y * inversesqrt(area.x*area.y);
    float far = smoothstep(.45*period,period,spanPx.y);
    core = mix(core,(radius.y/period)*1.94*exp2(-x*x/area.x)*radius.x*inversesqrt(area.x),far);
    float halo = exp2(-dot(delta,delta)/36.);
    float pool = exp2(-x*x/54.) * (.50 + .5*exp2(-along*along/94.));
    vec3 colour = mix(vec3(1.,.56,.24),vec3(1.,.82,.60),smoothstep(4.,8.,width));
    // Broad carriageways return light from both sides and the central
    // reservation. Without this term a span cuts a black rectangle
    // through the lit lanes just before and after the crossing.
    float arterial = smoothstep(3.5,9.,width);
    float centre = exp2(-across*across/48.) * arterial;
    float road = mix(.012,.058,arterial) + centre*(.006+.018*exp2(-along*along/34.));
    road += paintReturn * (.093 + .15*halo);
    vec3 spill = vColor.a * colour * (road+.63*core+.072*halo+.032*pool);
    vec3 cableGlow = vec3(1.,.82,.63) * (.026 + 1.99*core+.034*halo);
    vec3 lamps=onDeck*spill + cable*cableGlow;
#ifdef WORLD_TWILIGHT
    lamps*=uTwilightSun.w;
    lamps+=onDeck*(1.-uTwilightSun.w)*vec3(.021,.023,.027)*vColor.a;
#endif
    totalEmissiveRadiance += lamps;
  }
}
`;

export function bridgeMaterial(u) {
  const material=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,
    flatShading:true,roughness:.93,metalness:0});
  if(u.uTwilightSun)material.defines.WORLD_TWILIGHT=1;
  material.onBeforeCompile=shader=>{
    if(u.uTwilightSun) {
      shader.uniforms.uTwilightSun=u.uTwilightSun;
      shader.fragmentShader='uniform vec4 uTwilightSun;\n'+shader.fragmentShader;
    }
    shader.uniforms.uBridgeNight=u.uNight||{value:0};
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>','#include <common>\nuniform float uBridgeNight;\nvarying vec4 vBridge;')
      .replace('#include <color_vertex>','#include <color_vertex>\n'+deckVertex);
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>','#include <common>\nuniform float uBridgeNight;\nvarying vec4 vBridge;')
      .replace('#include <color_fragment>','#include <color_fragment>\n'+dayPaint)
      .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n'+nightLights);
  };
  material.customProgramCacheKey=()=> 'world-bridge-street-v3';
  return material;
}
