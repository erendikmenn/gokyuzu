// The shared SF/İstanbul material draws land, native waves, lights, sun
// visibility, haze and snow. Only its tile coordinates and photo source
// change outside a prebuilt region.
import { createTerrainMaterial, terrainMaterialState, waterLevel, snowRise } from '../../world-sf/terrain-material.js';
import { NIGHT_GROUND_FRAG } from '../../world-sf/night_ground.js';
import { streetSurface } from '../../world-sf/street-surface.js';
import { terrainLighting } from '../../world-sf/terrain.js';
import { geoGLSL } from './precision.js';
import { coverShader } from './cover.js';
import { elevationInputs, displaceGround, fadeDepth } from './relief.js';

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

// Coarse coverage files have the marine mask composited into their RGB.
// New local images carry an explicit land mask, including on white coasts.
vec4 legacyLand(vec3 c, bool atlas) {
  float sea = smoothstep(.006,.052,c.b-c.r*1.52) *
              (1.-smoothstep(.017,.071,c.r)) * smoothstep(.001,.021,c.b-c.g*.90);
  if(atlas) {
    float l = dot(c,vec3(.2126,.7152,.0722));
    float lift=1.-smoothstep(.025,.23,l);
    c=mix(c,vec3(l),.22)*(.89+.39*lift)+vec3(.008,.010,.008)*lift;
  }
  return vec4(c,1.-sea);
}
int surveyIndex(vec2 tile, int first) {
  return first+int(mod(tile.x,3.))+3*int(mod(tile.y,3.));
}
vec4 photoLayer(vec4 under, vec2 geo, float n, int first, float weight) {
  if (weight<=.0) return under;
  vec2 uv=geo*n;
  vec2 tile=wrapCell(uGeoWhole*n+floor(uv),n);
  int i=surveyIndex(tile,first);
  vec4 tag=uPhotoPage[i];
  if (tag.z<=0. || any(notEqual(tag.xy,tile)))return under;
  vec2 f=fract(uv), edge=min(f,1.-f);
  for(int d=0;d<2;d++) {
    if(edge[d]>=.105)continue;
    vec2 stepTile=vec2(0.);
    stepTile[d]=sign(f[d]-.5);
    vec2 key=wrapCell(tile+stepTile,n);
    vec4 adj=uPhotoPage[surveyIndex(key,first)];
    float ready=all(equal(adj.xy,key))?min(1.,adj.z/max(.001,tag.z)):0.;
    weight*=mix(smoothstep(0.,.105,edge[d]),1.,ready);
  }
  vec4 c=textureLod(uWorldImages,vec3(f,float(i)),0.);
  if (tag.w<1.5) c=legacyLand(c.rgb,tag.w>.5);
  return mix(under,c,weight*smoothstep(0.,1.,tag.z));
}
vec2 photoUV(vec2 ll) {
  if(uLagoonOrigin.x<=-4.)return (ll-uCityBasis.xy)*uCityBasis.zw+.5;
  if(uLagoonOrigin.x==-3.)return (ll-vec2(.099927474,.444008240))/vec2(.052145052,.035983576);
  if(uLagoonOrigin.x==-1.)return (ll-vec2(.602346076,.362980269))/vec2(.045307848,.036039517);
  if(uLagoonOrigin.x==-2.)return (ll-vec2(.522476081,.524011144))/vec2(.053047838,.035977768);
  bool south=uLagoonOrigin.y>490000.;
  vec2 at=south?vec2(.09506834,.43302980):vec2(.09706598,.35922821);
  mat2 grid=south?mat2(.04574497,-.000813,-.00099609,-.03690117)
                 :mat2(.04578851,-.000815,-.00099973,-.03690067);
  return inverse(grid)*((ll-at)*vec2(1.,-1.));
}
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
    image=mix(image,legacyLand(rgb,true),reach*smoothstep(0.,1.,farTile.z));
  }
  image=photoLayer(image,geo,1.,0,1.);
  image=photoLayer(image,geo,4.,9,1.-smoothstep(17000.,37500.,range));
  image=photoLayer(image,geo,20.,18,1.-smoothstep(4900.,10500.,range));
  image=photoLayer(image,geo,50.,31,1.-smoothstep(1500.,3500.,range));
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
  vec4 features=vectorSample(geo,range,coverage);
  if (uNight>.5) {
    streetLights=features.rgb*features.a*coverage;
    image.a*=1.-coverage*(1.-features.a);
  } else if(coverage>.001) {
    float rd=6.-14.*features.r;
    float way=features.a*(255./32.);
    float bridge=step(5.5,way)*(1.-step(6.5,way));
    float landRoad=(1.-smoothstep(-.2,.2,rd))*(1.-bridge);
    float green=features.g*smoothstep(-.1,1.2,rd);
    image.a=mix(image.a,0.,features.b*coverage);
    image.a=mix(image.a,1.,max(green,landRoad)*coverage);
    float light=clamp(.5+dot(image.rgb,vec3(.85,1.45,.7)),.7,1.35);
    vec3 land=mix(image.rgb,vec3(.082,.135,.048)*light,.38*green*coverage);
    if(features.r>0.) {
      // The local overlays use the same signed distances and surface.
      // Compute derivatives outside branches and never fade the distance
      // itself when an adjacent tile is still being decoded.
      float sfExpPx=clamp(sqrt(length(gx)*length(gy)),.02,6.);
      float dist=length(vSfWorld-cameraPosition);
      float far=smoothstep(1500.,6000.,dist);
      float gNear=1.-smoothstep(40.,1200.,dist);
      float sfExpWay=way,rcl=way;
      float sfExpIn=coverage*(1.-bridge*features.b);
      float n1=textureGrad(uDetailTex,vSfWorld.xz/7.,gx/7.,gy/7.).r-.5;
${streetSurface}
      // Align the ground transition to the concrete on elevated spans.
      land=mix(land,vec3(.058,.056,.054),bridge*onRoad*sfExpIn);
      if(way<2.5) {
        float edge=1.-smoothstep(.06,.18+sfExpPx*.5,abs(rd+.66));
        float paint=features.g*smoothstep(1.2,2.6,-rd);
        paint+=edge*min(.85,.15/sfExpPx);
        land=mix(land,vec3(.63,.61,.55),paint*onRoad*gNear*sfExpIn);
      }
    }
    image.rgb=land;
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
#define SF_NIGHT_GAIN .91
#define SF_NIGHT_WATER .74
${NIGHT_GROUND_FRAG}
#undef SF_NIGHT_WATER
#undef SF_NIGHT_GAIN
#undef SF_NIGHT_LAND
  vec3 moon=vec3(.019,.025,.041);
  vec3 bounce=streetLights.b*vec3(.213,.144,.071);
  vec3 base=min(diffuseColor.rgb,vec3(.32))+.035;
  totalEmissiveRadiance+=base*(moon+bounce)*sfLandA;
  totalEmissiveRadiance+=vec3(.001,.003,.008)*(1.-sfLandA);
}
`;

function fragment(sh) {
  sh.fragmentShader=sh.fragmentShader
    .replace('uniform sampler2D uImg;','')
    .replace('float sfLandA;',aerial+'\nfloat sfLandA;')
    .replace('texture2D(uImg, vSfUv)','worldPhoto()')
    .replace(snowRise.glsl('vSfWorld'),'0.')
    .replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n'+surveyNight)
    .replace('#include <opaque_fragment>',`
      float reach = clamp(1.06*sqrt(3185500.*max(0.,cameraPosition.y)),80000.,320000.);
      diffuseColor.a*=(1.-uSurfaceFade)*(1.-smoothstep(.48*reach,.94*reach,length(vGroundOffset)));
      #include <opaque_fragment>`);
}

export function flightMaterial(ctx,shared) {
  const { sea, ground, handheld } = terrainLighting(ctx,shared);
  const state = {
    water:waterLevel(ctx.quality?.water), sea, ground, night:0, snow:handheld?0:1, alpine:null, exp:0,
    ocean:'    float ocean = (1.-smoothstep(.5,4.,abs(vSfWorld.y)))*coastHint;',
    // Reuse the active cloud-ground hook, not the last local map's flags.
    get clouds() { return terrainMaterialState.clouds; },
    survey:{key:'-survey-night-spill',vertex,fragment},
  };
  const material=createTerrainMaterial(shared,{},null,state);
  if(state.snow)material.defines.SF_SNOW='uSnowLine';
  material.defines.WORLD_FLIGHT=1;
  material.transparent=true;
  material.uniforms=shared;
  return material;
}
