// Shading only. summits.py packs cos(slope) beside RG elevation. The survey
// vertex already reads it. Retain the aspect of the continuous DEM, bringing
// its inclination towards the finer survey without importing a baked sun.
// Pack the east/south fall line (corrected for longitude) around the tilt.
const tilt = /* glsl */`
varying vec3 vSlopeTilt;
float slopeTilt(float up, float measured) {
  // Scaling the horizontal normal by (1+k) changes its normalized
  // vertical component by -k*up*(1-up*up) to first order. Limit the
  // correction near the flats where an 8-bit cosine is imprecise.
  if(measured<=0.)return 0.;
  return clamp(.8*(up-measured)/max(.1,up*(1.-up*up)),-.32,.42);
}
`;

const inputs = /* glsl */`
varying vec3 vSlopeTilt;
vec2 slopeGeo;
float slopeOpen;
vec3 slopeDelta = vec3(0.);
float slopeWeight = 0.;

float slopeReach(float range, float span, float height, float grade, float line, float leaf) {
  float stone = smoothstep(.018,.12,grade)*(1.-.78*leaf);
  float drift = smoothstep(.0015,.025,grade)*smoothstep(line-550.,line-120.,height);
  return max(stone,drift)*smoothstep(420.,1250.,height)
    *(1.-smoothstep(3500.,7800.,range))*(1.-smoothstep(7.,20.,span));
}
float slopeFine(float range, float span) {
  return (1.-smoothstep(1900.,4600.,range))*(1.-smoothstep(2.5,9.,span));
}
float slopeGround(vec4 features, float coverage, float city) {
  float occupied=max(max(features.r,features.g),max(features.b,1.-features.a));
  return (1.-coverage*smoothstep(0.,.04,occupied))*(1.-city);
}
`;

// worldPhoto has already resolved the geodetic position and cover. Roads,
// parks, woodland, water and building lots have their own surface treatments.
const site = /* glsl */`
  // Trace a short way upstream on the DEM. On a 45° face this offsets
  // both cuts by ~11 m. The horizontal normal vanishes on level ground.
  slopeGeo=geo-.00014*vSlopeTilt.xz;
  slopeOpen=slopeGround(features,coverage,uLagoonOrigin.x<=-4.?localWeight:0.);
`;

// Integer turns per degree on each axis. Neither a whole-degree carry nor a
// change of flight chart moves the pattern. Use the two independent, oblique
// cuts of detail.png to break up ledges. No projection along height contours.
const strata = /* glsl */`
  vec2 rockDx=dFdx(slopeGeo), rockDy=dFdy(slopeGeo);
  vec3 eyeDx=dFdx(-vViewPosition), eyeDy=dFdy(-vViewPosition);
  vec3 bed=vec3(0.), joint=vec3(0.);
  vec2 relief=vec2(0.);
  float fine=0., fracture=0.;
  if(sfDist<7800. && vSfWorld.y>420. && min(img.a,sfLandA)>=1. && slopeOpen>0.
      && uNight<.5 && uDebug<.5 && textureSize(uDetailTex,0).x>1) {
    float grade=1.-dot(normalize(vNormal),viewMatrix[1].xyz);
    float span=sqrt(max(dot(eyeDx,eyeDx),dot(eyeDy,eyeDy)));
    float leaf=smoothstep(.08,.4,(2.*img.g-img.r-img.b)/max(.05,2.*l));
    slopeWeight=slopeReach(sfDist,span,vSfWorld.y,grade,uSnowLine,leaf)
      *slopeOpen*(1.-uSurfaceFade)*smoothstep(.16,.38,uGeoBasis.x);
    if(slopeWeight>0.) {
      const mat2 bedding=mat2(41.,-17.,29.,67.);
      bed=textureGrad(uDetailTex,bedding*slopeGeo,bedding*rockDx,bedding*rockDy).rgb-.5;
      fine=slopeFine(sfDist,span);
    }
  }
  // Broad channels meander through the finer cut. Include their bend in
  // the footprint, even across a foreshortened face.
  vec2 bend=mat2(.15,-.068,.014,.026)*bed.bg;
  vec2 bendDx=dFdx(bend), bendDy=dFdy(bend);
  if(fine>0.) {
    const mat2 joints=mat2(128.,96.,-137.,183.);
    vec2 cut=joints*slopeGeo+bend;
    joint=(textureGrad(uDetailTex,cut,joints*rockDx+bendDx,joints*rockDy+bendDy).rgb-.5)*fine;
  }
  // Metres of apparent relief. Fractures are minima between rock ribs.
  // Snow bridges them, retaining much longer, rounder folds.
  if(slopeWeight>0.) {
    fracture=abs(.84*bed.g+.57*joint.b);
    relief.x=5.*bed.b+4.6*fracture+1.2*abs(joint.g+.57*fine*bed.r)+.15*joint.r;
    relief.y=3.*bed.b+1.55*bed.g+.68*joint.b+.19*joint.g;
  }
`;

const shade = /* glsl */`
  // Differentiate both surfaces before applying the snow coverage. Otherwise
  // every edge of the mask becomes a cliff. Derivatives stay in uniform flow.
  vec2 dhx=dFdx(relief), dhy=dFdy(relief);
  if(slopeWeight>0.) {
    float fissure=1.-smoothstep(.005,.068,fracture);
    float stone=clamp(.24*bed.b+.16*joint.b+.14*joint.g+fine*(.035-.20*fissure),-.26,.21);
    vec3 minerals=stone+vec3(.085,.012,-.09)*(bed.b-joint.b);
    vec3 drift=vec3(.11*bed.g+.07*joint.b)-vec3(.085,.060,.034)*(.5-bed.b);
    land*=1.+slopeWeight*mix(minerals,drift,sfSnow);

    // The view-space surface gradient follows the actual chart rotation and
    // foreshortening. Reduce the component along the fall line on bare faces
    // to leave longer downhill ribs. Bound the tilt at grazing angles.
    vec3 n=normalize(vNormal), vertical=viewMatrix[1].xyz;
    vec3 tx=cross(eyeDy,n), ty=cross(n,eyeDx);
    float det=dot(eyeDx,tx);
    vec2 dh=mix(vec2(dhx.x,dhy.x),vec2(dhx.y,dhy.y),sfSnow);
    vec3 grad=(tx*dh.x+ty*dh.y)*(sign(det)/max(abs(det),1.e-6));
    float up=dot(n,vertical);
    vec3 uphill=vertical-up*n;
    grad-=uphill*(.54*(1.-sfSnow)*dot(grad,uphill)/max(.06,dot(uphill,uphill)));
    grad*=inversesqrt(1.+mix(8.,64.,sfSnow)*dot(grad,grad));
    slopeDelta=slopeWeight*(vSlopeTilt.y*(n-up*vertical)-grad);
  }
`;

export function slopeSurvey(base) {
  return {
    key:base.key+'-slope',
    vertex(source) {
      return base.vertex(source)
        .replace('varying vec2 vGroundOffset;', '$&'+tilt)
        .replace('vec3 vTerrainNormal;', '$&\nvSlopeTilt.y=0.;')
        .replace('vGroundOffset = p.xz;', '$&\nvSlopeTilt.xz=vTerrainNormal.xz/scale;')
        .replace('vec4 code=textureLod(uPeak,st,0.);', `$&
        vSlopeTilt.y=slopeTilt(vTerrainNormal.y,code.b)*smoothstep(0.,.13,margin)*uPeakArea.w;`);
    },
    fragment(sh) {
      base.fragment(sh);
      // Reuse the two samples for SF's nearby ripples and ledge tint.
      // Keep the original samples beyond the fade and on protected surfaces.
      sh.fragmentShader=sh.fragmentShader
        .replace('vec4 worldPhoto() {', inputs+'$&')
        .replace('  coastHint=clamp', site+'$&')
        .replace('#ifdef SF_SNOW', strata+'$&')
        .replace(/float rip = (textureGrad\(uDetailTex,[^;]+);/, `float rip=.24*joint.g+.12*fine*bed.r;
        if(slopeWeight<1.)rip=mix($1,rip,slopeWeight);`)
        .replace(/vec3 st = (textureGrad\(uDetailTex, q, qx, qy\)[^;]+);/, `vec3 st=vec3(0.,.6*bed.g+.4*joint.b,.34*bed.b+.22*joint.g);
          if(slopeWeight<1.)st=mix($1,st,slopeWeight);`)
        .replace('vec3 wcol = vec3(0.0);', shade+'$&')
        .replace('#include <normal_fragment_maps>', `$&
if(slopeWeight>0.)normal=normalize(normal+slopeDelta);`);
    },
  };
}
