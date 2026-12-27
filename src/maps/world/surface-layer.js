import * as THREE from 'three';
import { isBlueMarble } from './world-atlas.js';
import { geoGLSL, geoParts } from './precision.js';
import { planTiles, planDistant, streamTiles } from './surface-stream.js';

// The optional local preview serves only this fixed path. Source builds use same-origin tiles.
const endpoint = () => {
  const local = ['localhost','127.0.0.1'].includes(location.hostname);
  return location.protocol === 'file:' || local && new URLSearchParams(location.search).get('worldSurface') === 'local'
    ? 'http://127.0.0.1:5860' : '';
};
export const surfaceURL = name => endpoint() + '/surface/' + name;
export const surfaceShader = geoGLSL + `
uniform highp sampler2DArray uWorldImages;
uniform vec3 uWorldCells[27];
#ifdef WORLD_FLIGHT
uniform vec3 uDistant[4];
#endif
uniform float uLandscape;
uniform float uMarble[9];
uniform vec4 uWorldAnchor;
uniform vec4 uWorldAxes;
vec2 geoAt(vec2 xz) {
  vec2 off = xz - uWorldAnchor.xy;
  return uGeoLocal + vec2(dot(off, uWorldAxes.xy), -dot(off, uWorldAxes.zw));
}
vec3 calibrateAtlas(vec3 colour) {
  // BMNG is a dark display composite. Lift shaded vegetation in linear light
  // and identify its navy ocean before blending the local Sentinel layers.
  // This transform never affects surveyed sites, legacy pages or n=1 COGs.
  {
    float water=smoothstep(.0015,.005,colour.b-max(colour.g,colour.r))
        *(1.-smoothstep(.004,.036,colour.r));
    float l=dot(colour,vec3(.23,.68,.09));
    float lift=1.-smoothstep(.015,.25,l);
    vec3 land=colour + lift*(.33*sqrt(max(colour,vec3(.0)))+vec3(.008,.009,.006));
    float grey=dot(land,vec3(.23,.68,.09));
    land=mix(land,vec3(grey),.21*lift);
    colour=mix(land,vec3(.004,.056,.097)+.26*colour,water);
  }
  return colour;
}
vec3 withLevel(vec3 rgb, vec2 uv, int start, float weight, inout float coarse) {
  float n = start==0 ? 1. : start==9 ? 4. : 20.;
  vec2 tile = wrapCell(uGeoWhole*n + floor(uv), n);
  int i = start + int(mod(tile.x,3.)) + 3 * int(mod(tile.y,3.));
  vec3 rec = uWorldCells[i];
  if (weight <= 0. || rec.z <= 0. || any(notEqual(rec.xy, tile))) return rgb;
  vec2 f = fract(uv);
  vec2 near = min(f,1.-f);
  // Feather only at a missing neighbour, never stripe a fully resident boundary.
  if (min(near.x,near.y)<.045) {
    vec2 shift = near.x < near.y ? vec2(sign(f.x-.5),0.) : vec2(0.,sign(f.y-.5));
    vec2 next = tile + shift;
    next.x = mod(next.x,start==0 ? 360. : start==9 ? 1440. : 7200.);
    vec3 other = uWorldCells[start + int(mod(next.x,3.)) + 3 * int(mod(next.y,3.))];
    float adj = all(equal(next,other.xy)) ? other.z : 0.;
    weight *= mix(smoothstep(.0,.045,min(near.x,near.y)),1.,adj);
  }
  vec3 tc = vec3(f,float(i));
  vec3 colour = textureLod(uWorldImages,tc,0.).rgb;
  if (start==0) {
    if (uMarble[i]>.5) colour=calibrateAtlas(colour);
    // Two valid neighbours may come from different sensors. Use the
    // matching edge on each side of the join instead of the map overview.
    for (int axis=0;axis<2;axis++) {
      if (near[axis]>=.017) continue;
      vec2 stepCell=vec2(0.);
      stepCell[axis]=sign(f[axis]-.5);
      vec2 next=wrapCell(tile+stepCell,1.);
      int j=int(mod(next.x,3.))+3*int(mod(next.y,3.));
      vec3 adj=uWorldCells[j];
      if (uMarble[j]==uMarble[i] || adj.z<=0. || any(notEqual(adj.xy,next))) continue;
      vec3 edge=textureLod(uWorldImages,vec3(clamp(f-stepCell,0.,1.),float(j)),0.).rgb;
      if (uMarble[j]>.5) edge=calibrateAtlas(edge);
      colour=mix(colour,edge,.5*(1.-smoothstep(0.,.017,near[axis]))*adj.z);
    }
  }
  // A bounded luminance filter keeps coastal water from bleeding onto the land.
  // Only sample the sharpest resident layer. Never wrap onto an unrelated tile.
  if (uLandscape>.5 && start==18 && min(near.x,near.y)>.002) {
    vec3 x = vec3(1./512.,0.,0.);
    vec3 y = x.yxz;
    vec3 surround = .25*(textureLod(uWorldImages,tc-x,0.).rgb + textureLod(uWorldImages,tc+x,0.).rgb
                       + textureLod(uWorldImages,tc-y,0.).rgb + textureLod(uWorldImages,tc+y,0.).rgb);
    const vec3 weights = vec3(.2126,.7152,.0722);
    float contrast = dot(colour-surround,weights) / (.047+dot(colour+surround,weights));
    colour *= 1.+clamp(contrast*1.45,-.25,.34);
    if (min(near.x,near.y)>.014) {
      vec3 broad=.25*(textureLod(uWorldImages,tc-5.*x,0.).rgb+textureLod(uWorldImages,tc+5.*x,0.).rgb
                     +textureLod(uWorldImages,tc-5.*y,0.).rgb+textureLod(uWorldImages,tc+5.*y,0.).rgb);
      float gain=dot(colour-broad,weights)/(.08+dot(colour+broad,weights));
      float land=1.-smoothstep(.012,.07,colour.b-colour.r*1.5);
      colour*=1.+land*clamp(gain*1.53,-.36,.38)*smoothstep(.014,.022,min(near.x,near.y));
    }
  }
  float strength=weight*smoothstep(0.,1.,rec.z);
  float softness=start==0 ? 1. : start==9 ? .46 : .0;
  coarse=mix(coarse,softness,strength);
  return mix(rgb,colour,strength);
}
vec3 terrainColor(vec3 base, vec2 uv, float distanceM, out float coarse) {
  coarse=1.;
  float weight=1.;
  #ifdef WORLD_FLIGHT
    // The three-cell footprint narrows towards the poles. Ease into the
    // global atlas in a circle before crossing any unloaded outer edge.
    vec2 delta=uv-uGeoLocal;
    float edge=length(delta*vec2(uGeoBasis.x,1.));
    weight=1.-smoothstep(.56,1.,edge/max(.0001,uGeoBasis.x));
    // Use the full water-masked five-degree image beyond the near crop,
    // before falling back to the low resolution globe at the horizon.
    if(weight<1.) {
      vec2 page=(uGeoWhole+uv)*.2;
      vec2 key=floor(page);
      key.x=mod(key.x,72.);
      int slot=int(mod(key.x,2.))+2*int(mod(key.y,2.));
      vec3 resident=uDistant[slot];
      if(resident.z>0. && all(equal(resident.xy,key))) {
        vec3 albedo=textureLod(uWorldImages,vec3(fract(page),float(27+slot)),0.).rgb;
        float reach=1.-smoothstep(1.65,2.48,length(delta));
        base=mix(base,calibrateAtlas(albedo),reach*smoothstep(0.,1.,resident.z));
      }
    }
  #endif
  vec3 c = withLevel(base,uv,0,weight,coarse);
  vec3 wide=c;
  c = withLevel(c,uv*4.,9,1.-smoothstep(13000.,27500.,distanceM),coarse);
  c = withLevel(c,uv*20.,18,1.-smoothstep(4000.,6350.,distanceM),coarse);
  // Suppress a bright neutral cloud residual only where the broader
  // image actually shows a dark tropical canopy. Preserve clearings.
  float forest=smoothstep(.014,.041,wide.g-max(wide.r,wide.b))
      *(1.-smoothstep(.105,.20,wide.g))*(1.-smoothstep(13.,24.,abs(90.-uGeoWhole.y-uv.y)));
  float cloud=smoothstep(.15,.34,min(c.b,min(c.r,c.g)))*(1.-smoothstep(.035,.10,c.r-c.b));
  return mix(c,wide,cloud*forest*.87);
}
`;

export function createSurfaceLayer(renderer, shared, game=false) {
  const distant=game && !!globalThis.irtifaAtlas && !!globalThis.irtifaHasAsset?.('atlas40/0-0');
  const maps = new THREE.DataArrayTexture(null,512,512,distant?31:27);
  maps.colorSpace = THREE.SRGBColorSpace;
  maps.magFilter = maps.minFilter = THREE.LinearFilter;
  maps.source.dataReady = false;
  maps.needsUpdate = true;
  renderer.initTexture(maps);
  const cells = Array.from({length:31},()=>new THREE.Vector3(-1,-1,0));
  const anchor = new THREE.Vector4(), axes = new THREE.Vector4();
  const [whole, local, basis, phase] = Array.from({length:4},()=>new THREE.Vector2());
  const origins=Array(cells.length);
  const marble = new Float32Array(9);
  shared.uMarble = { value:marble };
  shared.uLandscape = { value:1 };
  shared.uGeoWhole = { value:whole };
  shared.uGeoLocal = { value:local };
  shared.uGeoBasis = { value:basis };
  shared.uGeoPhase = { value:phase };
  shared.uWorldImages = { value:maps };
  shared.uWorldCells = { value:cells.slice(0,27) };
  shared.uDistant = { value:cells.slice(27) };
  shared.uWorldAnchor = { value:anchor };
  shared.uWorldAxes = { value:axes };
  const offset = new THREE.Vector3();
  const stream = streamTiles(async (tile, signal) => {
    if (tile.wide) return globalThis.irtifaAtlas({n:1,x:tile.x*5+2,y:tile.y*5+2,wholePage:true},signal);
    const id = 'v1/'+tile.key+'.webp';
    const bytes = await globalThis.irtifaSurface?.(id,signal);
    if (!bytes && globalThis.irtifaStage) return tile.n===1 ? globalThis.irtifaAtlas?.(tile,signal) || null : null;
    const res = bytes ? new Response(bytes) : await fetch(surfaceURL(id), { signal, credentials:'omit' });
    if (res.status === 204) return null;
    if (!res.ok) throw Error('Surface '+res.status);
    const image = await createImageBitmap(await res.blob(), { colorSpaceConversion:'none' });
    if (image.width === 512 && image.height === 512) return image;
    image.close();
    throw Error('Unexpected texture size');
  }, (tile,image) => {
    const source = new THREE.Texture(image);
    renderer.copyTextureToTexture(source,maps,null,offset.set(0,0,tile.slot));
    source.dispose();
    origins[tile.slot]=isBlueMarble(image)?'bmng':tile.n===1&&!globalThis.irtifaHasAsset?.('v1/'+tile.key+'.webp')?'legacy-atlas':'s2-'+tile.n;
    if (tile.slot<9) marble[tile.slot]=isBlueMarble(image) ? 1 : 0;
    cells[tile.slot].set(tile.x,tile.y,0);
  }, dt => {
    for (const cell of cells) if (cell.x >= 0 && cell.z < 1) cell.z = Math.min(1,cell.z+dt*1.85);
  }, globalThis.irtifaHasAsset ? t=>t.wide||globalThis.irtifaHasAsset('v1/'+t.key+'.webp') : null);
  let age=1, lastLon, lastLat;
  let live;
  function update(p, dt, x=0, z=0, projection=null, origin=p) {
    if (live!==globalThis.irtifaWorldLive) { live=globalThis.irtifaWorldLive; stream.plan([]); age=1; }
    geoParts(origin, whole, local, basis, phase);
    age += dt;
    anchor.set(x,z,p.lon,p.lat);
    if (projection) axes.copy(projection);
    else axes.set(1/(111320*Math.max(.05,Math.cos(p.lat*Math.PI/180))),0,0,-1/110900);
    if (age >= .18 || Math.abs(p.lon-lastLon)>.025 || Math.abs(p.lat-lastLat)>.025) {
      const dx = ((p.lon-lastLon+540)%360)-180 || 0;
      const clearance=p.altitudeM-Math.max(0,(stream.stats.meanHeight||0)-600);
      const plan=planTiles(p,clearance,dx,(lastLat-p.lat)||0);
      if(distant && p.altitudeM>1500) {
        plan.push(...planDistant(p));
        plan.sort((a,b)=>a.score-b.score);
      }
      stream.plan(plan);
      lastLon=p.lon; lastLat=p.lat; age=0;
    }
    stream.tick(dt);
    stream.stats.colourSource='overview';
    for(const [n,base] of [[20,18],[4,9],[1,0]]) {
      if(n===20 && p.altitudeM>7200 && stream.stats.loaded!==20) continue;
      const ix=(Math.floor((p.lon+180)*n)+360*n)%(360*n), iy=Math.min(180*n-1,Math.floor((90-p.lat)*n));
      const j=base+(ix%3)+3*(iy%3);
      if(cells[j].x===ix && cells[j].y===iy && cells[j].z>.5){stream.stats.colourSource=origins[j];break;}
    }
  }
  return { update, stats:stream.stats, dispose(){ stream.dispose(); maps.dispose(); } };
}
