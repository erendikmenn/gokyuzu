// The shared SF/İstanbul material draws land, native waves, lights, sun
// visibility, haze and snow. The survey supplies its own grid, imagery
// and, in daylight, the relief on nearby mountain slopes.
import { createTerrainMaterial, terrainMaterialState, waterLevel, snowRise } from '../../world-sf/terrain-material.js';
import { LOOKFX } from '../../world-sf/lookfx.js';
import { NIGHT_GROUND_FRAG } from '../../world-sf/night_ground.js';
import { photoSamples, streetSamples, surveyStreets } from './surface-samples.js';
import { terrainLighting } from '../../world-sf/terrain.js';
import { geoGLSL } from './precision.js';
import { coverShader } from './cover.js';
import { elevationInputs, displaceGround, fadeDepth } from './relief.js';
import { shelfGLSL, shelfDepth } from './coast-shelf.js';
import { slopeSurvey } from './slope-detail.js';

const vertexTop = geoGLSL + elevationInputs + `
attribute vec4 iGroundBox;
varying vec2 vGroundOffset;
varying float vSunVis;
varying vec2 vSfUv;
varying vec3 vSfWorld;
`;

const vertexStart = `
vec3 p = vec3(iGroundBox.x + position.x*iGroundBox.z, 0., iGroundBox.y + position.z*iGroundBox.w);
float vOcclusion;
vec3 vTerrainNormal;
vec2 scale = vec2(max(.08,uGeoBasis.x),1.);
{
  ${displaceGround}
}
vGroundOffset = p.xz;
vSfUv = p.xz/5120.;
vSunVis = 1. - .78*vOcclusion;
// Drop only the skirt vertices. Terrain under an airport remains level.
p.y += position.y * clamp(iGroundBox.w/40.,9.,900.);
vec3 objectNormal = vTerrainNormal;
`;
function vertex(s) {
  return s.replace('#include <common>', '#include <common>\n'+vertexTop)
    .replace('#include <beginnormal_vertex>', vertexStart)
    .replace('#include <begin_vertex>', 'vec3 transformed = p;')
    .replace('#include <project_vertex>', '#include <project_vertex>\nvSfWorld=(modelMatrix*vec4(transformed,1.)).xyz;')
    .replace('#include <logdepthbuf_vertex>', '#include <logdepthbuf_vertex>\n'+fadeDepth);
}

const aerial = geoGLSL + coverShader + `
varying vec2 vGroundOffset;
uniform highp sampler2DArray uWorldImages;
uniform vec4 uPhotoPage[40];
uniform sampler2D uEarth, uLagoon;
uniform float uSurfaceFade, uSnowLine, uLagoonBlend, uNight;
uniform vec2 uLagoonOrigin;
uniform vec4 uCityBasis;
float coastHint = 0.;
vec3 streetLights = vec3(0.);
// Retain local contrast under moonlight without adding ambient light
// over water. The nonlinear response lifts unlit roofs, not urban spill.
vec3 surveyBounce(vec3 albedo, float spill) {
  vec3 base=clamp(albedo,0.,.32);
  vec3 moon=(sqrt(base)+.135)*vec3(.033,.046,.078);
  vec3 bounce=(base+.108)*spill*vec3(.431,.300,.168);
  return moon+bounce;
}

// SF night lighting expects square-root lamp channels. Our sRGB array
// has already been decoded to linear power. For reflected rays use the
// open-world offset relative to this fragment, preserving the short
// displacement even if the coordinate chart spans an entire ocean.
vec2 sfNightAt(vec2 xz,vec2 gx,vec2 gy,float px) {
  return sqrt(streetLights.rg);
}
vec2 sfNightLod(vec2 xz,float lod) {
  vec2 delta=vGroundOffset+(xz-vSfWorld.xz);
  float opacity;
  vec4 f=vectorSample(relativeUV(delta),length(delta),opacity);
  vec2 source=mix(f.rg,vec2(.57,.26)*f.b,clamp(lod*.22,0.,1.));
  return sqrt(source*opacity*f.a);
}

${shelfGLSL}
${photoSamples}
${streetSamples}
vec4 worldPhoto() {
  vec2 geo=relativeUV(vGroundOffset);
  vec2 absolute=uGeoWhole+geo;
  float range=length(vGroundOffset);
  vec3 pixel=texture2D(uEarth,vec2(absolute.x/360.,1.-absolute.y/180.)).rgb;
  vec4 image=legacyLand(pixel*.72,true);
  vec2 page=absolute*.2;
  vec2 key=wrapCell(floor(page),.2);
  int index=27+int(mod(key.x,2.))+2*int(mod(key.y,2.));
  vec4 farTile=uPhotoPage[index];
  if(farTile.z>0. && all(equal(farTile.xy,key))) {
    vec3 rgb=textureLod(uWorldImages,vec3(fract(page),float(index)),0.).rgb;
    float reach=1.-smoothstep(1.7,2.43,length(geo-uGeoLocal));
    image=blendSurvey(image,legacyLand(rgb,true),reach*smoothstep(0.,1.,farTile.z));
  }
  image=photoLayer(image,geo,1.,0,1.);
  float support=1.;
  image=photoLayer(image,geo,4.,9,1.-smoothstep(17000.,37500.,range),support);
  image=photoLayer(image,geo,20.,18,1.-smoothstep(4900.,10500.,range),support);
  image=photoLayer(image,geo,50.,31,1.-smoothstep(1500.,3500.,range),support);
  vec2 px=photoUV(geo);
  vec2 ax=dFdx(px),ay=dFdy(px);
  float edge=max(abs(px.x-.5),abs(px.y-.5));
  float localWeight=uLagoonBlend*(1.-smoothstep(.36,.50,edge));
  if (localWeight>.0 && image.a>.01) {
    vec4 aerial=textureGrad(uLagoon,px,ax,ay);
    image.rgb=mix(image.rgb,aerial.rgb,localWeight*aerial.a*image.a);
  }
  vec2 gx=dFdx(vGroundOffset),gy=dFdy(vGroundOffset);
  float coverage;
  vec3 streetTap;
  vec4 features=vectorSample(geo,range,coverage,streetTap);
  if(coverage>.001) {
    // A vector ocean polygon defines dry holes and islands as well as
    // the water. Restore those holes only where RGB guessed the shoreline.
    if(uNight<.5 && (features.b>.001 || image.a<.999) && abs(vSfWorld.y)<42.) {
      shelfNear=coastProximity(streetTap)*coverage*(1.-smoothstep(7.,42.,abs(vSfWorld.y)));
    }
    float shore=uCoverSlots[int(streetTap.z)].w;
    float land=uNight>.5 ? features.a : 1.-features.b;
    float strength=coverage*(1.-explicitCoast);
    if(shore>0. && strength>.001 && image.a<.995 && land>.003) {
      float filled=(1.-image.a)*land*strength;
      vec3 coarse=textureGrad(uDetailTex,geo*vec2(251.,317.),gx/345.,gy/345.).rgb-.5;
      vec3 fine=textureGrad(uDetailTex,geo*vec2(977.,1333.),gx/97.,gy/97.).rgb-.5;
      float scrub=smoothstep(-.24,.25,coarse.g+fine.r*.47);
      vec3 ground=mix(vec3(.047,.063,.029),vec3(.136,.135,.088),scrub);
      ground*=clamp(1.+.71*coarse.r+.56*fine.g,.65,1.34);
      image.rgb=mix(image.rgb,ground,filled);
      image.a=mix(image.a,1.,strength);
    }
  }
  if (uNight>.5) {
    streetLights=features.rgb*features.a*coverage;
    image.a*=1.-coverage*(1.-features.a);
  } else if(coverage>.001) {
${surveyStreets}
  }
  coastHint=clamp(1.-image.a,0.,1.);
  return image;
}
`;

// Use the same warm/LED albedo response and reflected street/facade
// rays as SF. Only the source lookup differs. Keep unlit terrain visible
// by moonlight, with a weak warmer component near the actual city.
const surveyNight = /* glsl */`
if(uNight>.5) {
#define SF_NIGHT_LAND 1
#define SF_NIGHT_GAIN 1.32
#define SF_NIGHT_WATER .74
${NIGHT_GROUND_FRAG}
#undef SF_NIGHT_WATER
#undef SF_NIGHT_GAIN
#undef SF_NIGHT_LAND
  totalEmissiveRadiance+=surveyBounce(diffuseColor.rgb,streetLights.b)*sfLandA;
  totalEmissiveRadiance+=vec3(.001,.003,.008)*(1.-sfLandA);
}
`;

function fragment(sh) {
  sh.fragmentShader=sh.fragmentShader
    .replace('uniform sampler2D uImg;','')
    .replace('float sfLandA;',aerial+'\nfloat sfLandA;')
    .replace('texture2D(uImg, vSfUv)','worldPhoto()')
    .replace(/vec3 dEnc = textureGrad\(uDepthTex, [^;]+;/,shelfDepth)
    .replace('wcol = mix(uWaterShallow, deep,',`vec3 shelfColor=mix(uWaterShallow,vec3(.015,.128,.125),.82*dEnc.b);
    wcol = mix(shelfColor, deep,`)
    .replace('wcol, uWaterShallow * 1.35','wcol, shelfColor * 1.35')
    .replace('float surfZone = ocean *','float surfZone = ocean * .055 *')
    .replace(snowRise.glsl('vSfWorld'),'0.')
    .replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n'+surveyNight)
    .replace('#include <opaque_fragment>',`
      float reach = clamp(1.06*sqrt(3185500.*max(0.,cameraPosition.y)),80000.,320000.);
      diffuseColor.a*=(1.-uSurfaceFade)*(1.-smoothstep(.48*reach,.94*reach,length(vGroundOffset)));
      #include <opaque_fragment>`);
}

const plain = {key:'-survey-night-spill-shelf',vertex,fragment};
const slopes = slopeSurvey(plain);

export function flightMaterial(ctx,shared) {
  const { sea, ground, handheld } = terrainLighting(ctx,shared);
  // Classic and cinema both have a daytime sun. Keep the original program
  // on the small presets and allow a like-for-like flight with ?worldSlope=0.
  const eligible = LOOKFX.ground && !handheld && !ctx.night && !ctx.nightK &&
    !['tablet','entry','software'].includes(ctx.quality?.deviceClass) &&
    new URLSearchParams(globalThis.location?.search).get('worldSlope')!=='0';
  const survey = () => eligible && ctx.quality?.id!=='low' && ctx.quality?.water!=='simple' ? slopes : plain;
  const state = {
    water:waterLevel(ctx.quality?.water), sea, ground, night:0, snow:handheld?0:1, alpine:null, exp:0,
    ocean:'    float ocean = (1.-smoothstep(.5,4.,abs(vSfWorld.y)))*coastHint;',
    // Reuse the active cloud-ground hook, not the last local map's flags.
    get clouds() { return terrainMaterialState.clouds; },
    survey:survey(),
  };
  const material=createTerrainMaterial(shared,{},null,state);
  // The survey mesh survives live preset changes. The SF cache key includes
  // state.survey.key, so the two programs can be switched back and forth.
  if(eligible)material.onBeforeRender=()=>{
    const next=survey();
    if(next===state.survey)return;
    state.survey=next;
    material.needsUpdate=true;
  };
  if(state.snow)material.defines.SF_SNOW='uSnowLine';
  material.defines.WORLD_FLIGHT=1;
  material.transparent=true;
  material.uniforms=shared;
  return material;
}
