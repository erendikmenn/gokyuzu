// Decode the cover worker's shore distance in the World terrain shader.
import { coastSide, coastRim, coastCells, coastStep } from './coast-field.js';

// The original single depth pixel represented open water everywhere.
// Near an ocean polygon estimate a visual shelf width from the coast
// distance. These values never enter the flight or collision model.
export const shelfGLSL=/* glsl */`
float shelfNear=0.;
vec2 shelfTile(ivec2 slot,vec2 st,vec2 address,ivec2 offset) {
  ivec2 tile=(slot+offset+uCoverSide)%uCoverSide;
  vec4 key=uCoverSlots[tile.x+uCoverSide*tile.y];
  vec2 index=address+vec2(offset);
  if(key.w<1.5 || key.z<=0. || any(notEqual(key.xy,vec2(mod(index.x,16384.),index.y))))return vec2(0.);
  vec2 pixel=vec2(tile)*${coastSide}.+${coastRim}.+(st-vec2(offset))*${coastCells}.;
  return textureLod(uDepthTex,pixel/float(textureSize(uDepthTex,0).x),0.).rg*key.z;
}
vec2 coastProximity(vec3 tap) {
  ivec2 slot=ivec2(int(tap.z)%uCoverSide,int(tap.z)/uCoverSide);
  vec4 owner=uCoverSlots[int(tap.z)];
  // No local ocean polygon, or an inland water pixel next to a beach.
  // Neither can inherit a neighbouring offshore halo.
  if(owner.w<.5)return vec2(0.);
  vec2 address=owner.xy;
  vec2 st=(tap.xy-.5)/vec2(textureSize(uCoverMap,0).xy-2);
  vec2 near=shelfTile(slot,st,address,ivec2(0));
  if(near.r<.001 && near.g>0. && near.g<.26)return vec2(0.);
  vec2 edge=min(st,1.-st);
  const float span=${coastRim-.5}/${coastCells}.;
  ivec2 dir=ivec2(sign(st-.5));
  if(edge.x<span)near=max(near,shelfTile(slot,st,address,ivec2(dir.x,0)));
  if(edge.y<span)near=max(near,shelfTile(slot,st,address,ivec2(0,dir.y)));
  if(max(edge.x,edge.y)<span)near=max(near,shelfTile(slot,st,address,dir));
  return near;
}
// Which mapped water has a level surface: x the sea, y a lake. A river or
// a lagoon in a tile with sea carries the veto of the shore field.
uniform float uLakeLevel[25];
vec2 levelWater(vec3 tap) {
  vec4 owner=uCoverSlots[int(tap.z)];
  ivec2 slot=ivec2(int(tap.z)%uCoverSide,int(tap.z)/uCoverSide);
  vec2 st=(tap.xy-.5)/vec2(textureSize(uCoverMap,0).xy-2);
  vec2 pixel=vec2(slot)*${coastSide}.+${coastRim}.+st*${coastCells}.;
  bool lake=owner.w<-.5;
  if(!lake && owner.w<1.5)return vec2(0.);
  vec2 f=textureLod(uDepthTex,pixel/float(textureSize(uDepthTex,0).x),0.).rg;
  if(lake)return vec2(0.,f.r);
  return vec2(f.r<.001 && f.g>0. && f.g<.26 ? 0. : 1.,0.);
}
`;

export const shelfDepth=/* glsl */`
    vec3 dEnc=vec3(159./255.,1.,0.);
    if(shelfNear>.001) {
      float metres=(1.-shelfNear)*(255./${coastStep}.)*(40030228.88/16384./${coastCells}.)*uGeoBasis.x;
      float grade=smoothstep(.06,.41,shelfNear);
      float clearWater=smoothstep(.07,.127,uWaterShallow.g);
      // Retain the SF estuary palette offshore, at piers and on
      // hard shorelines. Lower latitudes with a mapped natural strand
      // use a little of the clear-water scattering at the beach.
      dEnc.b=smoothstep(.74,.94,shelfNear)*smoothstep(.77,.922,uGeoBasis.x)*(1.-clearWater);
      clearWater+=dEnc.b*.81;
      // Scale the footprint in metres: small cells in the far north
      // must not produce a luminous fringe all around steep islands.
      float exposure=smoothstep(.56,.80,uGeoBasis.x);
      float slope=mix(.299,.111,clearWater);
      float frontal=smoothstep(.61,.91,shelfNear);
      grade*=mix(.65,1.,clearWater)*mix(.66,1.,frontal)*mix(.52,1.,exposure);
      dEnc.r=mix(dEnc.r,sqrt(min(.38,(metres*slope+.45)/60.)),grade);
      dEnc.g=mix(dEnc.g,sqrt((18.+metres*2.4)/2000.),grade);
    }`;
