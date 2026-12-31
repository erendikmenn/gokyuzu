import { streetSurface } from '../../world-sf/street-surface.js';

// Identical oriented photo lookup and road paint for regional meshes and the globe.
export const photoSamples = /* glsl */`// Coarse coverage files have the marine mask composited into their RGB.
// New local images carry an explicit land mask, including on white coasts.
#ifdef WORLD_FLIGHT
float explicitCoast=0.;
// The same for the pages with less than 15 m between two pixels.
float closeCoast=0.;
// Colour survives transparent S2 pixels. Extract only cyan / turquoise
// light over a matching water mask, before land-weighted blending.
float waterTint=0.;
vec4 inlandPhoto=vec4(0.);
#endif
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
// Water has its own colour in the flight material. Interpolate land
// coverage as before, but only let visible land contribute to its tint.
// Keep RGB under two wet samples for piers that restore coverage later.
vec4 blendSurvey(vec4 under,vec4 page,float weight) {
  float land=mix(under.a,page.a,weight);
  if(weight<1. && under.a!=page.a && land>0.)weight=weight*page.a/land;
  return vec4(mix(under.rgb,page.rgb,weight),land);
}
int surveyIndex(vec2 tile, int first) {
  // Skew only the 4/degree survey ring. See photoSlot in photo-window.js.
  if(first==9)return 9+int(mod(tile.x+3.*tile.y,9.));
  return first+int(mod(tile.x,3.))+3*int(mod(tile.y,3.));
}
float photoOpacity(vec2 neighbour,float n,int first,float kind) {
  vec2 key=wrapCell(neighbour,n);
  vec4 adj=uPhotoPage[surveyIndex(key,first)];
  // Packed atlas, RGB composites and explicit land masks have different
  // grades. Both sides of a mixed seam must meet on their common parent.
  if(any(notEqual(adj.xy,key)) || adj.w!=kind)return 0.;
  return smoothstep(0.,1.,adj.z);
}
#ifdef WORLD_FLIGHT
// The physical array clamps its outer half texel. Complete that linear
// footprint on the adjacent page only after photoOpacity checked its
// geographic coordinates, age and channel convention.
vec4 edgeTexel(vec2 tile,vec2 f,vec2 stepCell,float n,int first) {
  int slot=surveyIndex(wrapCell(tile+stepCell,n),first);
  return textureLod(uWorldImages,vec3(clamp(f-stepCell,0.,1.),float(slot)),0.);
}

// The 5° overview is a separate 2×2 ring. Decode each RGB coast first.
// Filtering across the two source colours would turn the outer land pixel
// into a second shoreline. Missing slots contribute just the globe below.
vec4 atlasTexel(vec4 image,vec2 tile,vec2 f,vec2 offset,float reach) {
  vec2 key=wrapCell(tile+offset,.2);
  vec2 uv=clamp(f-offset,0.,1.);
  if(key.y<0.) { key.y=0.;uv.y=0.; }
  if(key.y>=36.) { key.y=35.;uv.y=1.; }
  int index=27+int(mod(key.x,2.))+2*int(mod(key.y,2.));
  vec4 farTile=uPhotoPage[index];
  if(farTile.z>0. && all(equal(farTile.xy,key))) {
    vec3 rgb=textureLod(uWorldImages,vec3(uv,float(index)),0.).rgb;
    image=blendSurvey(image,legacyLand(rgb,true),reach*smoothstep(0.,1.,farTile.z));
  }
  return image;
}
vec4 atlasLayer(vec4 under,vec2 geo,float reach) {
  if(reach<=0.)return under;
  vec2 origin=floor(uGeoWhole*.2);
  vec2 page=(uGeoWhole-5.*origin+geo)*.2;
  vec2 tile=origin+floor(page), f=fract(page);
  vec2 tap=.5-min(f,1.-f)*vec2(textureSize(uWorldImages,0).xy);
  vec2 dir=sign(f-.5);
  vec4 c=atlasTexel(under,tile,f,vec2(0.),reach);
  if(tap.x>0.)
    c=blendSurvey(c,atlasTexel(under,tile,f,vec2(dir.x,0.),reach),tap.x);
  if(tap.y>0.) {
    vec4 row=atlasTexel(under,tile,f,vec2(0.,dir.y),reach);
    if(tap.x>0.)row=blendSurvey(row,atlasTexel(under,tile,f,dir,reach),tap.x);
    c=blendSurvey(c,row,tap.y);
  }
  return c;
}
#endif
vec4 photoLayer(vec4 under, vec2 geo, float n, int first, float weight, inout float support) {
  float parent=support;
  support=0.;
  if (weight<=.0) return under;
  vec2 uv=geo*n;
  vec2 tile=wrapCell(uGeoWhole*n+floor(uv),n);
  int i=surveyIndex(tile,first);
  vec4 tag=uPhotoPage[i];
  if (tag.z<=0. || any(notEqual(tag.xy,tile)))return under;
  vec2 f=fract(uv), edge=min(f,1.-f);
  vec4 c=textureLod(uWorldImages,vec3(f,float(i)),0.);
  // A fine page may end together with its parent. Allow up to twice
  // the feather distance there, never on an intact join. Parent support
  // is geographic availability, independent of sea/land alpha.
  edge*=mix(.5,1.,parent);
  float opacity=smoothstep(0.,1.,tag.z);
  if(min(edge.x,edge.y)<.105) {
    vec2 dir=sign(f-.5);
    float x=edge.x<.105 ? photoOpacity(tile+vec2(dir.x,0.),n,first,tag.w) : 1.;
    float y=edge.y<.105 ? photoOpacity(tile+vec2(0.,dir.y),n,first,tag.w) : 1.;
    float diagonal=1.;
    if(max(edge.x,edge.y)<.105 && min(x,y)>0.)diagonal=photoOpacity(tile+dir,n,first,tag.w);
    if(min(min(x,y),diagonal)<opacity)
      opacity=surveyJoin(opacity,x,y,diagonal,smoothstep(vec2(0.),vec2(.105),edge));
#ifdef WORLD_FLIGHT
    // S2 uses a land mask. A submerged neighbour can lower coverage but
    // must not darken the visible bank. Do not widen this footprint when
    // the parent is missing and the geographic fade above becomes wider.
    if(tag.w>1.5 && opacity>0.) {
      vec2 tap=.5-min(f,1.-f)*vec2(textureSize(uWorldImages,0).xy);
      if(tap.x>0. && x>0.)
        c=blendSurvey(c,edgeTexel(tile,f,vec2(dir.x,0.),n,first),tap.x);
      if(tap.y>0. && y>0.) {
        vec4 row=edgeTexel(tile,f,vec2(0.,dir.y),n,first);
        if(tap.x>0. && x>0. && diagonal>0.)
          row=blendSurvey(row,edgeTexel(tile,f,dir,n,first),tap.x);
        c=blendSurvey(c,row,tap.y);
      }
    }
#endif
  }
  support=weight*opacity;
  if (tag.w<1.5) c=legacyLand(c.rgb,tag.w>.5);
#ifdef WORLD_FLIGHT
  // Preserve surveyed alpha even when a legacy parent is still visible.
  explicitCoast=mix(explicitCoast,step(1.5,tag.w),support);
  closeCoast=mix(closeCoast,step(1.5,tag.w)*step(15.,n),support);
  float tint=0.;
  if(tag.w>1.5 && c.a<.9) {
    float blue=min(c.g,c.b);
    tint=(1.-smoothstep(.1,.9,c.a))*smoothstep(.018,.106,blue-c.r)
      *smoothstep(.037,.25,blue)*(1.-smoothstep(.07,.22,abs(c.g-c.b)));
  }
  waterTint=mix(waterTint,tint,support);
  // Keep the measured wet colour before land compositing. A dry
  // parent is not a source of sediment colour for a wet child.
  float wet=step(1.5,tag.w)*(1.-smoothstep(.06,.65,c.a));
  inlandPhoto=mix(inlandPhoto,vec4(c.rgb*wet,wet),support);
  return blendSurvey(under,c,support);
#else
  // Regional detail uses alpha as photo availability over native land.
  return mix(under,c,support);
#endif
}
vec4 photoLayer(vec4 under, vec2 geo, float n, int first, float weight) {
  float support=1.;
  return photoLayer(under,geo,n,first,weight,support);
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

// As in SF's local ground, the distances are linear and the class
// numbers are categorical. Resolve each of the four classes first:
// halfway between a motorway and a viaduct there is no new sidewalk.
// The one-pixel MVT gutter keeps every neighbour in this array layer.
export const streetSamples = /* glsl */`
vec4 surveyClasses(vec3 tap,out float footway) {
  ivec3 p=ivec3(floor(tap));
  vec2 f=fract(tap.xy);
  vec4 w=vec4((1.-f.x)*(1.-f.y),f.x*(1.-f.y),(1.-f.x)*f.y,f.x*f.y);
  vec2 a=texelFetch(uCoverMap,p,0).ra;
  vec2 b=texelFetch(uCoverMap,p+ivec3(1,0,0),0).ra;
  vec2 d=texelFetch(uCoverMap,p+ivec3(0,1,0),0).ra;
  vec2 e=texelFetch(uCoverMap,p+ivec3(1,1,0),0).ra;
  vec4 c=floor(vec4(a.y,b.y,d.y,e.y)*(255./32.)+.5);
  vec4 roads=w*step(vec4(.5),c)*vec4(lessThan(c,vec4(4.5)));
  float total=dot(roads,vec4(1.));
  // An unclassified paved area keeps its stone finish.
  float way=total>0.?dot(roads,c)/total:5.;
  float raised=dot(w,vec4(equal(c,vec4(6.))));
  // Canvas fills leave alpha at 255 both on a plaza and on bare
  // ground. Only pavement has a non-zero red channel. Give that area
  // its own weight before a tiny road sample can claim the whole quad.
  vec4 plaza=step(vec4(7.5),c)*smoothstep(vec4(.01),vec4(.36),vec4(a.x,b.x,d.x,e.x));
  footway=dot(w,vec4(equal(c,vec4(5.))));
  float walks=footway+dot(w,plaza);
  float paint=dot(roads,vec4(lessThan(c,vec4(2.5))));
  return vec4(way,raised,walks,paint);
}
vec4 surveyClasses(vec3 tap) {
  float footway;
  return surveyClasses(tap,footway);
}
vec4 surveyFinish(vec3 land,float rd,float sfExpPx,float sfExpWay,
                  float gNear,float n1,float sfExpIn,float far) {
  float rcl=sfExpWay;
${streetSurface}
  return vec4(land,onRoad);
}
`;

export const surveyStreets = /* glsl */`    float rd=6.-14.*features.r;
    vec4 types=vec4(0.);
    if(features.r>0.)types=surveyClasses(streetTap);
    float way=types.x,bridge=types.y,walk=types.z;
    float landRoad=(1.-smoothstep(-.2,.2,rd))*(1.-bridge);
    float green=min(1.,features.g*2.)*smoothstep(-.1,1.2,rd);
    image.a=mix(image.a,0.,features.b*coverage);
    image.a=mix(image.a,1.,max(green,landRoad)*coverage);
    float light=clamp(.5+dot(image.rgb,vec3(.85,1.45,.7)),.7,1.35);
    vec3 land=mix(image.rgb,vec3(.082,.135,.048)*light,.32*green*coverage);
    // The daylight worker writes lot distance only on empty terrain.
    // No roof or garden may turn the underlying water mask into land.
    if(features.a<.999 && features.a>=.875 && features.r==0.) {
      float lot=clamp((1.-features.a)*(255./31.),0.,1.);
      float body=smoothstep(.68,.825,lot);
      float contact=smoothstep(.28,.62,lot)*(1.-body);
      float lawn=smoothstep(0.,.28,lot)*(1.-smoothstep(.29,.53,lot));
      float tanSoil=smoothstep(.006,.072,land.r-land.g);
      vec3 verge=mix(vec3(.13,.162,.076),vec3(.354,.274,.179),tanSoil);
      vec3 base=mix(land,verge*light,lawn*.43)*(1.-contact*.43);
      vec3 top=mix(vec3(.13,.121,.112),vec3(.42,.393,.354),smoothstep(.78,1.,lot));
      base=mix(base,top,body*mix(.35,.8,smoothstep(980.,2450.,range)));
      land=mix(land,base,coverage*image.a*(1.-green)*(1.-features.b));
    }
    // An open meadow keeps its photo colour. The understorey of a mapped
    // forest receives filtered light and the SF detail grain. Integer
    // repeats per degree keep both texture phases stable at grid changes,
    // with no dependence on the moving aircraft or on the current z14 tile.
    float stand=smoothstep(.61,.96,features.g)*smoothstep(.7,2.1,rd)*(1.-features.b);
    float shade=stand*coverage*(1.-smoothstep(720.,3500.,range));
    if(shade>.001) {
      vec3 coarse=textureGrad(uDetailTex,geo*vec2(251.,317.),gx/345.,gy/345.).rgb-.5;
      float fine=textureGrad(uDetailTex,geo*vec2(857.,1087.),gx/100.,gy/100.).g-.5;
      float opening=smoothstep(-.28,.33,coarse.b+.42*coarse.r);
      float luminance=clamp(.45+dot(image.rgb,vec3(.68,1.6,.41)),.53,1.24);
      vec3 floorColor=mix(vec3(.031,.052,.021),vec3(.091,.103,.042),opening);
      floorColor*=luminance*(1.+.56*coarse.g+.31*fine);
      land=mix(land,floorColor,shade*(.72-.16*opening));
    }
    if(features.r>0.) {
      // The local overlays use the same signed distances and surface.
      // Compute derivatives outside branches and never fade the distance
      // itself when an adjacent tile is still being decoded.
      // A 2.4 m path can be narrower than a z14 survey texel. Linear
      // filtering overestimates its distance at the centre line. Integrate
      // the footprint on these fine ways without blurring motorway paint.
      float metresPerTexel=(40030228.88/16384.)*uGeoBasis.x/(float(textureSize(uCoverMap,0).x)-2.);
      float narrow=mix(smoothstep(3.1,4.4,way),1.,walk)*(1.-bridge);
      float pathPixel=narrow*1.05*metresPerTexel;
      rd-=narrow*clamp((metresPerTexel-1.4)*.26,0.,.9);
      float sfExpPx=clamp(max(sqrt(length(gx)*length(gy)),pathPixel),.02,6.);
      float dist=length(vSfWorld-cameraPosition);
      float far=smoothstep(1500.,6000.,dist);
      float gNear=1.-smoothstep(40.,1200.,dist);
      float sfExpIn=coverage*(1.-bridge*features.b);
      float n1=textureGrad(uDetailTex,vSfWorld.xz/7.,gx/7.,gy/7.).r-.5;
      vec4 asphalt=surveyFinish(land,rd,sfExpPx,way,gNear,n1,sfExpIn,far);
      if(walk>0.&&way<4.5) {
        vec4 paving=surveyFinish(land,rd,sfExpPx,5.,gNear,n1,sfExpIn,far);
        asphalt.rgb=mix(asphalt.rgb,paving.rgb,walk);
      }
      float onRoad=asphalt.a;
      // At approach height a dark strip can fill an entire pixel.
      // Weather small streets towards the light level of the aerial
      // image. Keep the native finish up close and paint lines last.
      float residential=smoothstep(1.6,3.35,way);
      float groundLight=clamp(dot(land,vec3(.25,.61,.14)),.048,.47);
      float wear=smoothstep(90.,560.,dist)*(1.-walk)*(1.-bridge)*sfExpIn;
      float patina=wear*onRoad*mix(.25,.56,residential);
      vec3 exposed=mix(vec3(.108,.111,.112),vec3(.256,.239,.208),smoothstep(.05,.44,groundLight));
#ifdef WORLD_FLIGHT
      // Distinguish the shoulder at approach height. Sub-pixel
      // roads retain the original finish in the distance.
      float focus=1.-smoothstep(1.15,3.95,sfExpPx);
      float outside=(1.-smoothstep(.05,.93+.45*sfExpPx,abs(rd+.16)));
      vec3 shoulder=mix(exposed,land,.37);
#endif
      land=mix(asphalt.rgb,exposed,patina);
#ifdef WORLD_FLIGHT
      land=mix(land,shoulder,0.25*outside*focus*wear*(1.-features.b));
#endif
      // Align the ground transition to the concrete on elevated spans.
      land=mix(land,vec3(.058,.056,.054),bridge*onRoad*sfExpIn);
      if(types.a>0.) {
        float edge=1.-smoothstep(.06,.18+sfExpPx*.5,abs(rd+.66));
        float paint=features.g*smoothstep(1.2,2.6,-rd);
        paint+=edge*min(.85,.15/sfExpPx);
#ifdef WORLD_FLIGHT
        paint=min(1.,paint*(1.+0.24*smoothstep(85.,295.,dist)*focus));
#endif
        land=mix(land,vec3(.63,.61,.55),paint*types.a*onRoad*gNear*sfExpIn);
      }
    }
    image.rgb=land;`;
