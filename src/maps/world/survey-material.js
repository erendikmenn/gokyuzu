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
import { landStart, pavementFull, pavementStart, pierShader, pierSlot, sandFull, sandStart } from './coast-contact.js';
import { slopeSurvey } from './slope-detail.js';
import { twilightSun, twilightSky } from './twilight.js';

const vertexTop = geoGLSL + elevationInputs + `
attribute vec4 iGroundBox;
varying vec2 vGroundOffset;
varying vec2 vUphill;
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
vUphill = -vTerrainNormal.xz;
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

const aerial = geoGLSL + coverShader + pierShader + `
varying vec2 vGroundOffset;
varying vec2 vUphill;
uniform highp sampler2DArray uWorldImages;
uniform vec4 uPhotoPage[40];
uniform sampler2D uEarth, uLagoon;
uniform float uSurfaceFade, uSnowLine, uLagoonBlend, uNight, uShelfSolar;
#ifdef WORLD_TWILIGHT
uniform vec4 uTwilightSun;
#endif
uniform vec2 uLagoonOrigin;
uniform vec4 uCityBasis;
float coastHint = 0.;
float riverCrest=0.;
vec4 channel=vec4(0.);
#if SF_WATER >= 1
vec4 riverEdge=vec4(0.);
vec2 bankSample(vec3 tap,vec2 size,vec2 shift) {
  return textureLod(uCoverMap,vec3((tap.xy+.5+shift)/size,tap.z),0.).rb;
}
#endif
vec2 waterFlow=vec2(0.);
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
// Sample the local sand colour only inside a mapped dry beach gap.
// Reuse the existing 20-page survey and reject blue water and black
// voids. Clamping to the resident page avoids fetching unrelated slots.
vec3 localStrand(vec2 geo) {
  const vec3 sand=vec3(.76,.718,.605);
  vec2 at=geo*20.;
  vec2 key=wrapCell(uGeoWhole*20.+floor(at),20.);
  int i=surveyIndex(key,18);
  vec4 tag=uPhotoPage[i];
  if(tag.z<=0. || tag.w<1.5 || any(notEqual(tag.xy,key)))return sand;
  vec3 tint=vec3(0.);
  float weight=0.;
  for(int j=0;j<8;j++) {
    float theta=.7853981634*float(j);
    vec2 offset=vec2(cos(theta)/max(.25,uGeoBasis.x),sin(theta));
    vec2 f=fract(at)+offset*.019;
    if(any(lessThan(f,vec2(.001))) || any(greaterThan(f,vec2(.999))))continue;
    vec4 c=textureLod(uWorldImages,vec3(f,float(i)),0.);
    float trust=smoothstep(.43,.85,c.r)*smoothstep(-.06,.015,c.r-c.b);
    tint+=c.rgb*trust;
    weight+=trust;
  }
  return mix(sand,(tint+.36*sand)/(weight+.36),smoothstep(0.,1.,tag.z));
}
// The colour of the ground next to water that lies on a slope: a few taps
// uphill in the finest picture that shows land there. Else plain ground.
vec3 bankColour(vec2 geo,vec2 uphill) {
  const vec3 plain=vec3(.092,.099,.058);
  vec3 tint=vec3(0.);
  float weight=0.;
  for(int layer=0;layer<3 && weight<.5;layer++) {
    float n=layer==0 ? 20. : layer==1 ? 4. : 1.;
    int first=18-9*layer;
    vec2 at=geo*n,key=wrapCell(uGeoWhole*n+floor(at),n);
    int i=surveyIndex(key,first);
    vec4 tag=uPhotoPage[i];
    if(tag.z<=0. || tag.w<1.5 || any(notEqual(tag.xy,key)))continue;
    for(int j=1;j<5;j++) {
      // 35 to 200 m from here, twice as far with 200 m between two pixels.
      vec2 f=fract(at)+uphill*(float(j*j)*11.+24.)*(layer==2 ? 2. : 1.)*n/111195.;
      if(any(lessThan(f,vec2(.001))) || any(greaterThan(f,vec2(.999))))continue;
      vec4 c=textureLod(uWorldImages,vec3(f,float(i)),0.);
      float trust=smoothstep(.6,.95,c.a)*tag.z/float(j);
      tint+=c.rgb*trust;
      weight+=trust;
    }
  }
  return (tint+.04*plain)/(weight+.04);
}
vec4 worldPhoto() {
  // The slope of the drawn triangle. Derivatives belong before any branch.
  vec3 face=cross(dFdx(vSfWorld),dFdy(vSfWorld));
  float climb=length(face.xz)/max(abs(face.y),1e-6);
  vec2 geo=relativeUV(vGroundOffset);
  vec2 absolute=uGeoWhole+geo;
  float range=length(vGroundOffset);
  vec3 pixel=texture2D(uEarth,vec2(absolute.x/360.,1.-absolute.y/180.)).rgb;
  vec4 image=legacyLand(pixel*.72,true);
  float reach=1.-smoothstep(1.7,2.43,length(geo-uGeoLocal));
  image=atlasLayer(image,geo,reach);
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
    vec2 rim=vec2(0.);
    if(((uNight<.5 && features.b>.001) || image.a<.999) && abs(vSfWorld.y)<42.) {
      rim=coastProximity(streetTap);
      // Fade before the cover switches to night lamp masks at sunset.
      if(uNight<.5)shelfNear=rim.r*coverage*smoothstep(0.,.04,uShelfSolar)
        *(1.-smoothstep(7.,42.,abs(vSfWorld.y)));
    }
    float shore=floor(uCoverSlots[int(streetTap.z)].w);
    float land=uNight>.5 ? features.a : 1.-features.b;
    // Cloud masks and overexposed white sand can leave rectangular
    // holes even inside an explicit land mask. Only infill a mapped
    // beach near the sea, and require dry, unpaved high-res coverage.
    if(explicitCoast>.001 && rim.g>${sandStart} && land>${landStart} && image.a<.995 && abs(vSfWorld.y)<14.) {
      float confidence=coverage*explicitCoast*smoothstep(${sandStart},${sandFull},rim.g)
        *smoothstep(${landStart},1.,land)*(1.-smoothstep(4.,14.,abs(vSfWorld.y)));
      // Footways are drawn over the sand below. Suppress only paved
      // centres or raised decks, never the antialiased path shoulders.
      if(uNight<.5 && features.r>${pavementStart}) {
        float footway;
        surveyClasses(streetTap,footway);
        confidence*=1.-smoothstep(${pavementStart},${pavementFull},features.r)*(1.-footway);
      }
      vec3 grains=textureGrad(uDetailTex,geo*vec2(977.,1333.),gx/97.,gy/97.).rgb-.5;
      vec3 color=localStrand(geo)*(1.+grains.r*.17+grains.g*.12);
      image=blendSurvey(image,vec4(color,1.),confidence*(1.-image.a));
    }
    // Filter sediment colour only within a known inland water mask.
    // Only neutral highlights over a measured drop receive foam.
    float channelSupport=coverage*explicitCoast*smoothstep(14.,34.,vSfWorld.y)
      *(1.-smoothstep(uSnowLine-110.,uSnowLine,vSfWorld.y))
      *smoothstep(0.,.045,uShelfSolar)*(1.-smoothstep(8500.,18500.,range));
    if(uNight<.5 && shore<.5 && features.b>.5 && explicitCoast>.15 && vSfWorld.y>14.) {
      float white=min(image.r,min(image.g,image.b));
      float neutral=1.-smoothstep(.12,.42,max(image.r,max(image.g,image.b))-white);
      riverCrest=channelSupport*smoothstep(.5,.96,features.b)*image.a*neutral*smoothstep(.047,.40,white);
    }
    // A measured wet bank may extend beyond the narrower vector.
    // Reuse both masks for colour only. Foam stays inside the channel.
    float wetChannel=max(smoothstep(.5,.96,features.b),smoothstep(.03,.72,inlandPhoto.a));
    if(uNight<.5 && shore<.5 && wetChannel*channelSupport>.001) {
      // In a mapped channel retain hue, not individual bright banks.
      vec3 sampleRGB=inlandPhoto.rgb/max(.001,inlandPhoto.a);
      float supported=smoothstep(.06,.84,inlandPhoto.a);
      float brightness=dot(sampleRGB,vec3(.2126,.7152,.0722));
      vec3 hue=clamp(sampleRGB/max(.028,brightness),vec3(.53),vec3(1.33));
      vec3 waterHue=mix(vec3(.83,1.08,.91),hue,.43*supported);
      float mineral=0.073*(1.+.31*supported*clamp(6.*(brightness-.086),-1.,1.));
      // Coarse water lacks the moving specular detail that breaks
      // up a broad field of colour on the higher presets.
      float dose=SF_WATER>0 ? .50 : .17;
      channel=vec4(waterHue*mineral,channelSupport*wetChannel*dose);
    }
#if SF_WATER >= 1
    // Damp sediment on the inside edge of an inland channel.
    // Where the photograph is wet too, this is not a bank.
    // Opposing samples cancel across a narrow channel. Reduce their
    // radius near a tile edge so both sides use the buffered overlap.
    if(uNight<.5 && shore<.5 && image.a>.15 && features.b>.001 && features.r<.28
      && explicitCoast>.15 && vSfWorld.y>14. && range<2200.) {
      vec2 size=vec2(textureSize(uCoverMap,0).xy);
      float stepM=(40030228.88/16384.)*uGeoBasis.x/(size.x-2.);
      vec3 grit=textureGrad(uDetailTex,geo*vec2(1517.,1699.),gx/66.,gy/66.).rgb-.5;
      vec2 outward=min(streetTap.xy,size-1.-streetTap.xy);
      vec2 d=min(outward,vec2(clamp((3.25+4.2*grit.g)/stepM,.5,3.2)));
      vec2 west=bankSample(streetTap,size,vec2(-d.x,0.));
      vec2 east=bankSample(streetTap,size,vec2(d.x,0.));
      vec2 north=bankSample(streetTap,size,vec2(0.,-d.y));
      vec2 south=bankSample(streetTap,size,vec2(0.,d.y));
      float delta=length(vec2(west.y-east.y,north.y-south.y));
      float shoreEdge=smoothstep(.03,1.,delta);
      float road=max(features.r,max(max(west.x,east.x),max(north.x,south.x)));
      float local=(1.-smoothstep(.10,.39,road))*(1.-smoothstep(780.,2200.,range))
        *coverage*explicitCoast*smoothstep(14.,34.,vSfWorld.y)
        *smoothstep(0.,.045,uShelfSolar)*(1.-smoothstep(uSnowLine-110.,uSnowLine,vSfWorld.y));
      float grains=clamp(.84+grit.r*.77+grit.b*.51,.44,1.18);
      vec3 mud=vec3(.213,.208,.173);
      vec3 silt=mix(mud,clamp(image.rgb*.74,mud*.56,mud*1.57),.56*image.a);
      riverEdge=vec4(silt*grains,0.77*shoreEdge*local*smoothstep(.15,.84,image.a)*(1.-.34*smoothstep(.58,1.,features.b)));
    }
#endif
    // Inland a picture with 200 m to 1 km between two pixels carries the
    // water of a lake up the slopes around it. The survey knows the shore
    // better. A finer picture with a land mask keeps the last word: it shows
    // water which the survey lacks. So does any picture at sea level, like
    // the wheel contact. A cell with sea follows the same rule above it:
    // the slope of a fjord must not change along the edge of a cell.
    float strength=coverage*max(shore>0. ? 1.-explicitCoast : 0.,(1.-closeCoast)*smoothstep(.5,4.,abs(vSfWorld.y)));
    if(strength>.001 && image.a<.995 && land>.003) {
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
    // Restore the dry deck over a fully transparent photograph, even
    // when there is no adjacent beach. Never emit the marker as a lamp.
    // Resolve marker coverage before filtering. Multiplying two
    // interpolated channels would count an edge's transparency twice.
    if(fract(uCoverSlots[int(streetTap.z)].w)==${pierSlot} && min(features.r,features.g)>0.) {
      float pier=coverage*pierArea(streetTap);
      image=mix(image,vec4(.14,.13,.11,1.),pier);
      if(pier>0.)streetLights*=1.-pier;
    }
  } else if(coverage>.001) {
${surveyStreets}
  }
  // Heights with 90 m between two posts carry a steep shore out into the
  // water. Keep the water level: what the map calls sea but lies above it,
  // and what it calls a lake but lies above that, is the foot of the shore.
  if(uNight<.5 && image.a<.999 && climb>.03) {
    float dry=(1.-coverage)*smoothstep(.3,.5,climb)*smoothstep(4.,8.,vSfWorld.y);
    if(coverage>.001) {
      vec2 level=levelWater(streetTap);
      dry+=coverage*max(level.x*smoothstep(1.5,4.,vSfWorld.y),level.y*smoothstep(.6,2.4,vSfWorld.y-uLakeLevel[int(streetTap.z)]));
    }
    if(dry>.001) {
      // Smooth between posts. One direction per triangle shows as facets.
      vec2 uphill=vUphill/max(1e-4,length(vUphill));
      vec3 grain=textureGrad(uDetailTex,geo*vec2(977.,1333.),gx/97.,gy/97.).rgb-.5;
      vec3 bank=bankColour(geo,vec2(uphill.x/max(.25,uGeoBasis.x),uphill.y))*(1.+.35*grain.r+.2*grain.g);
      image.rgb=mix(bank,image.rgb,image.a);
      image.a=mix(image.a,1.,dry);
    }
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
#ifdef WORLD_TWILIGHT
#define SF_NIGHT_GAIN (1.32*uTwilightSun.w)
#define SF_NIGHT_WATER (.74*uTwilightSun.w)
#else
#define SF_NIGHT_GAIN 1.32
#define SF_NIGHT_WATER .74
#endif
${NIGHT_GROUND_FRAG}
#undef SF_NIGHT_WATER
#undef SF_NIGHT_GAIN
#undef SF_NIGHT_LAND
  vec3 landGlow=surveyBounce(diffuseColor.rgb,streetLights.b);
  vec3 waterGlow=vec3(.001,.003,.008);
#ifdef WORLD_TWILIGHT
${twilightSky}
  // Light the actual albedo and banks without projecting street light
  // onto open water. The moving reflected ray follows the existing waves.
  vec3 base=sqrt(clamp(diffuseColor.rgb,0.,.70));
  base=mix(vec3(dot(base,vec3(.25,.63,.12))),base,.54);
  vec3 slopeN=inverseTransformDirection(normal,viewMatrix);
  float facing=max(0.,dot(slopeN,lowSun));
  vec3 lastSky=(base+.11)*(skyDome+sunset*facing);
  // Arterials are stored as lamp footprints after sunset. Retain a
  // little asphalt contrast before the lamps become the primary light.
  float road=smoothstep(.09,.56,max(streetLights.r,streetLights.g));
  lastSky*=1.-.22*road*(1.-smoothstep(.01,.32,dusk));
  landGlow=mix(lastSky*carry,landGlow,dusk);
  if(sfLandA<1.) {
    vec3 Vw=normalize(cameraPosition-vSfWorld);
    vec3 ray=reflect(-Vw,sfWaterN);
    float grazing=1.-clamp(dot(Vw,sfWaterN),0.,1.);
    float rim=pow2(max(0.,dot(ray,lowSun)));
    vec3 reflected=skyDome*vec3(.75,.88,1.18)+sunset*rim*rim*(1.35+1.2*grazing);
    waterGlow=mix(reflected*carry*(.204+.37*grazing*grazing+.08*(1.-clamp(ray.y,0.,1.))),waterGlow,dusk);
  }
#endif
  totalEmissiveRadiance+=landGlow*sfLandA;
  totalEmissiveRadiance+=waterGlow*(1.-sfLandA);
}
#ifdef WORLD_TWILIGHT
else {
${twilightSky}
  vec3 base=sqrt(clamp(diffuseColor.rgb,0.,.70));
  vec3 land=(base+.11)*skyDome;
  vec3 water=skyDome*vec3(.25,.30,.36);
  totalEmissiveRadiance+=mix(water,land,sfLandA)*carry;
}
#endif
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
    .replace('float swash =', `if(waterTint>.001 && seaLvl>.001 && uNight<.5) {
      float clarity=seaLvl*waterTint*smoothstep(0.,.085,uShelfSolar)*smoothstep(.65,.87,uGeoBasis.x);
      // At apron height the coarse water pixels can exceed 100 m.
      // Retain local wave detail instead of enlarging a block of colour.
      float detail=mix(.26,.86,smoothstep(800.,6300.,sfDist));
      wcol=mix(wcol,vec3(.058,.305,.29),clarity*detail);
    }
    float swash =`)
    .replace('float maxSlope =', `riverCrest*=smoothstep(.038,.15,faceSlope);
  waterFlow=fn.xz/max(.16,length(fn.xz));
  float maxSlope =`)
    .replace('    if (uDebug > 0.5) sfDbg =', `    if(channel.a>.001) {
      float ripple=clamp(1.25*dot(sfWaterN.xz,vec2(.82,-.74)),-.16,.16);
      // Let the existing whitewater survive at steep drops.
      wcol=mix(wcol,channel.rgb*(1.+ripple),channel.a*(1.-.65*riverCrest));
    }
#if SF_WATER >= 1
    wcol=mix(wcol,riverEdge.rgb,riverEdge.a);
#endif
    if(riverCrest>.001) {
      // Alternate two moving wave phases. Each resets only while the
      // other phase is fully visible, even in rapidly changing flow.
      float phase=fract(uTime*.24);
      vec2 drift=.21*waterFlow;
      vec2 first=textureGrad(uWaveTex,vSfWorld.xz / 97.0 - drift*phase,sfGx/97.,sfGy/97.).rb;
      vec2 nextWave=textureGrad(uWaveTex,vSfWorld.xz / 97.0 - drift*fract(phase+.5),sfGx/97.,sfGy/97.).rb;
      vec2 sheet=mix(nextWave,first,1.-smoothstep(0.,1.,abs(2.*phase-1.)));
      float lace=smoothstep(.32,.69,.60*sheet.r+.40*sheet.g);
      float spray=riverCrest*(.08+.92*lace);
      wcol=mix(wcol,vec3(.50,.645,.64),spray);
    }
    if (uDebug > 0.5) sfDbg =`)
    .replace(snowRise.glsl('vSfWorld'),'0.')
    .replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n'+surveyNight)
    .replace('#include <opaque_fragment>',`
      float reach = clamp(1.06*sqrt(3185500.*max(0.,cameraPosition.y)),80000.,320000.);
      diffuseColor.a*=(1.-uSurfaceFade)*(1.-smoothstep(.48*reach,.94*reach,length(vGroundOffset)));
      #include <opaque_fragment>`);
}

const plain = {key:'-survey-night-spill-twilight',vertex,fragment};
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
  const solar=ctx.sunDirection?.y ?? (ctx.night ? -1 : 1);
  const dusk=twilightSun(ctx);
  if(dusk)shared.uTwilightSun=dusk;
  const material=createTerrainMaterial(shared,{uShelfSolar:{value:solar}},null,state);
  if(dusk)material.defines.WORLD_TWILIGHT=1;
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
