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
  float fine=0.;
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
  // Keep the finest grain in the tint. Fade the native horizontal
  // ledges out early so they don't stripe the transition to exposed rock.
  float chip=.16*joint.g+.07*fine*bed.r;
  float ledge=.55*bed.g+.35*joint.b;
  float slopeMix=slopeWeight*(2.-slopeWeight);
`;

const shade = /* glsl */`
  if(slopeWeight>0.) {
    // Sediment gathers in hollows. Avoid outlining every zero crossing
    // of the noise with a dark seam.
    float silt=max(0.,.5*joint.b-bed.b-.2*joint.g);
    float stone=.16*bed.b+.1*joint.b+.85*chip;
    vec3 minerals=stone+vec3(.05,.01,-.05)*(bed.b-joint.b);
    vec3 drift=vec3(.05*bed.g+.025*joint.g)-vec3(.1,.12,.15)*silt;
    land*=1.+slopeWeight*mix(minerals,drift,sfSnow);

    // Signed slopes across and along the fall line. The two sides of a
    // rib turn in opposite directions. Differencing noisy heights instead
    // would hold the same gradient across each pair of screen pixels.
    float rib=(joint.b-.65*bed.g)*(1.+.75*bed.b);
    vec2 rock=vec2(.33*rib+.115*joint.g,.11*bed.b+.17*ledge-.083*joint.g);
    vec2 ice=vec2(.1*rib+.018*joint.g,.04*bed.b+.05*ledge);
    vec2 relief=mix(rock,ice,sfSnow);

    // Both tangent axes have length sin(inclination). Normalize them
    // together, fading out on flats and bounding the steepest perturbation.
    vec3 n=normalize(vNormal), vertical=viewMatrix[1].xyz;
    float up=dot(n,vertical);
    vec3 uphill=vertical-up*n;
    vec3 grad=cross(n,vertical)*relief.x+uphill*relief.y;
    grad*=inversesqrt(.075+dot(uphill,uphill)+mix(12.,96.,sfSnow)*dot(grad,grad));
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
        .replace(/float rip = (textureGrad\(uDetailTex,[^;]+);/, `float rip=chip;
        if(slopeWeight<1.)rip=mix($1,rip,slopeMix);`)
        .replace(/vec3 st = (textureGrad\(uDetailTex, q, qx, qy\)[^;]+);/, `vec3 st=vec3(0.,ledge+.1*joint.g,.3*bed.b+.16*joint.g);
          if(slopeWeight<1.)st=mix($1,st,slopeMix);`)
        .replace('vec3 wcol = vec3(0.0);', shade+'$&')
        .replace('#include <normal_fragment_maps>', `$&
if(slopeWeight>0.)normal=normalize(normal+slopeDelta);`);
    },
  };
}
