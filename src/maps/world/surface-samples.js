import { streetSurface } from '../../world-sf/street-surface.js';

// Identical oriented photo lookup and road paint for regional meshes and the globe.
export const photoSamples = /* glsl */`// Coarse coverage files have the marine mask composited into their RGB.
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
`;

export const surveyStreets = /* glsl */`    float rd=6.-14.*features.r;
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
      // A 2.4 m path can be narrower than a z14 survey texel. Linear
      // filtering overestimates its distance at the centre line. Integrate
      // the footprint on these fine ways without blurring motorway paint.
      float metresPerTexel=(40030228.88/16384.)*uGeoBasis.x/(float(textureSize(uCoverMap,0).x)-2.);
      float narrow=smoothstep(3.1,4.4,way)*(1.-smoothstep(5.,5.55,way));
      float pathPixel=narrow*1.05*metresPerTexel;
      rd-=narrow*clamp((metresPerTexel-1.4)*.26,0.,.9);
      float sfExpPx=clamp(max(sqrt(length(gx)*length(gy)),pathPixel),.02,6.);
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
    image.rgb=land;`;
