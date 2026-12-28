// The Türkiye scene keeps its original land/water coverage, terrain LOD,
// airports and shade. Extra detail reads the *same resident* aerial and road
// tiles as long-haul flight. The İstanbul survey and its perimeter are kept.
import { Vector3,Vector4 } from 'three';
import { geoGLSL } from './precision.js';
import { coverShader } from './cover.js';
import { photoSamples, streetSamples, surveyStreets } from './surface-samples.js';
import { landLight } from './land-light.js';
import { outsideInset } from './tr-occupancy.js';

// Quadratic inverse of each native survey at the camera. Coefficients are
// small angular offsets about an integral degree, never float lon/lat.
// Refit in kilometre blocks; neither a distant departure nor long-running
// updates can accumulate error. Offsets use kilometres for a stable basis.
export function fitRegion(grid,x,z) {
  const at=(i,j)=>grid.point(x+i*1000,z+j*1000);
  const c=at(0,0), e=at(1,0),w=at(-1,0),n=at(0,-1),s=at(0,1);
  const ne=at(1,-1),se=at(1,1),sw=at(-1,1),nw=at(-1,-1);
  function fit(k,sign) {
    const a=c[k],dx=(e[k]-w[k])*.5,dz=(s[k]-n[k])*.5;
    const xx=(e[k]+w[k])*.5-a,zz=(s[k]+n[k])*.5-a;
    return [dx,dz,xx,zz,(se[k]+nw[k]-sw[k]-ne[k])*.25].map(d=>d*sign);
  }
  return {origin:[c.lon+180,90-c.lat],east:fit('lon',1),south:fit('lat',-1)};
}

const declarations = geoGLSL + coverShader + /* glsl */`
uniform vec4 uRegionalOrigin;
uniform vec4 uRegionalEast, uRegionalSouth;
uniform vec3 uRegionalCross;
vec2 regionalUV(vec2 xz) {
  vec2 off=(xz-uRegionalOrigin.xy)*.001;
  vec4 t=vec4(off,off*off);
  return uRegionalOrigin.zw+vec2(dot(t,uRegionalEast),dot(t,uRegionalSouth))+off.x*off.y*uRegionalCross.xy;
}
float regionalWeight(vec2 xz) {
  vec2 d=abs(xz-vec2(2048.,-8192.))-65536.;
  return uRegionalCross.z*smoothstep(50.,1550.,max(d.x,d.y));
}
`;

const daylight = /* glsl */`
uniform highp sampler2DArray uWorldImages;
uniform vec4 uPhotoPage[40];
uniform sampler2D uLagoon;
uniform float uLagoonBlend;
uniform vec2 uLagoonOrigin;
uniform vec4 uCityBasis;
${photoSamples}
${streetSamples}
`;

// A world-only patch of the base colour. Never use the imagery mask to
// alter the original water edge or rebuild an airport surface.
const detail = /* glsl */`
{
  vec2 geo=regionalUV(vSfWorld.xz);
  vec2 px=photoUV(geo);
  vec2 ax=dFdx(px),ay=dFdy(px);
  vec2 gx=dFdx(vSfWorld.xz),gy=dFdy(vSfWorld.xz);
  float range=length(cameraPosition - vSfWorld);
  float span=regionalWeight(vSfWorld.xz)*(1.-smoothstep(5100.,9200.,range))*smoothstep(.09,.84,img.a);
  if(span>.0) {
    vec4 image=vec4(img.rgb,1.);
    // Coarser 55/220 m coverage would blur the photographic base.
    vec4 source=photoLayer(vec4(img.rgb,0.),geo,20.,18,1.);
    source=photoLayer(source,geo,50.,31,1.-smoothstep(1800.,3700.,range));
    float covered=smoothstep(.53,.96,source.a);
    image.rgb=mix(image.rgb,source.rgb,.84*covered);
    float edge=max(abs(px.x-.5),abs(px.y-.5));
    float inset=uLagoonBlend*(1.-smoothstep(.37,.5,edge));
    if(inset>.001) {
      vec4 air=textureGrad(uLagoon,px,ax,ay);
      image.rgb=mix(image.rgb,air.rgb,air.a*inset*.97);
    }
    float coverage;
    vec3 streetTap;
    vec4 features=vectorSample(geo,range,coverage,streetTap);
    if(coverage>.001) {
${surveyStreets.replace('vSfWorld-cameraPosition','vSfWorld - cameraPosition')}
    }
    img.rgb=mix(img.rgb,image.rgb,span);
  }
}
`;
const lights = /* glsl */`
{
  float blend=regionalWeight(vSfWorld.xz);
  if(blend>0.) {
    float w;
    float range=length(vSfWorld - cameraPosition);
    vec4 road=vectorSample(regionalUV(vSfWorld.xz),range,w);
    nl=mix(nl,road.rg*road.a,blend*w*.96);
    // Keep the native far city and the original İstanbul survey intact.
    // The indirect channel follows the same feathering as the real roads.
    vec3 ambient=surveyBounce(diffuseColor.rgb,road.b*road.a*w);
    totalEmissiveRadiance+=ambient*sfLandA*blend*(1.-smoothstep(8000.,24000.,range));
  }
}
`;

export function regionalSurface(grid,source) {
  const origin=new Vector4(),east=new Vector4(),south=new Vector4(),cross=new Vector3();
  const uniforms={uRegionalOrigin:{value:origin},uRegionalEast:{value:east},
    uRegionalSouth:{value:south},uRegionalCross:{value:cross}};
  const night=source.uNight.value>.5;
  for(const name of ['uGeoWhole','uGeoLocal','uGeoBasis','uGeoPhase',
    'uCoverMap','uCoverSlots','uCoverAnchor','uCoverSide','uSlotShift','uCoverLead',
    'uWorldImages','uPhotoPage','uLagoon','uLagoonBlend','uLagoonOrigin','uCityBasis']){
    uniforms[name]=source[name];
  }
  let coeff;
  function update({x,z}) {
    cross.z=0;
    if(!outsideInset(x,z,9000))return;
    const ix=Math.round(x/1000)*1000,iz=Math.round(z/1000)*1000;
    if(!coeff || ix!==origin.x || iz!==origin.y){
      coeff=fitRegion(grid,ix,iz);
      origin.set(ix,iz,0,0);
      east.fromArray(coeff.east);south.fromArray(coeff.south);
      cross.set(coeff.east[4],coeff.south[4],0);
    }
    cross.z=1;
  }
  function patch(shader) {
    Object.assign(shader.uniforms,uniforms);
    const marker=night?'nl *= nl;':'float texels = length(fwidth(vSfUv * 512.0));';
    if(!shader.fragmentShader.includes(marker))return;
    shader.fragmentShader=declarations+(night?landLight:daylight)+shader.fragmentShader.replace(
      marker,night?marker+lights:detail+marker);
  }
  // The whole degree can change after the regional grid has updated in
  // the same frame. Bind the residual to the actual page table at draw.
  const value=uniforms.uRegionalOrigin;
  Object.defineProperty(value,'value',{get(){
    if(coeff){
      const d=source.uGeoWhole.value;
      origin.z=coeff.origin[0]-d.x;origin.w=coeff.origin[1]-d.y;
    }
    return origin;
  }});
  return {patch,update,night};
}
