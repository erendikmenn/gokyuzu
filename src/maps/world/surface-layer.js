import * as THREE from 'three';
import { planTiles, streamTiles } from './surface-stream.js';

// The optional local preview serves only this fixed path. Source builds use same-origin tiles.
export const surfaceURL = name => (location.protocol === 'file:' ? 'http://127.0.0.1:5860' : '') + '/surface/' + name;
export const surfaceShader = `
uniform highp sampler2DArray uWorldImages;
uniform vec3 uWorldCells[27];
uniform vec4 uWorldAnchor;
uniform vec4 uWorldAxes;
vec2 geoAt(vec2 xz) {
  vec2 off = xz - uWorldAnchor.xy;
  vec2 g = uWorldAnchor.zw + vec2(dot(off, uWorldAxes.xy), dot(off, uWorldAxes.zw));
  if (abs(g.y) > 90.) {
    g.x += 180.;
    g.y = sign(g.y)*(180.-abs(g.y));
  }
  return vec2(mod(g.x+180.,360.),clamp(90.-g.y,0.,179.99997));
}
vec3 withLevel(vec3 rgb, vec2 uv, int start, float weight) {
  vec2 tile = floor(uv);
  int i = start + int(mod(tile.x,3.)) + 3 * int(mod(tile.y,3.));
  vec3 rec = uWorldCells[i];
  if (weight <= 0. || rec.z <= 0. || any(notEqual(rec.xy, tile))) return rgb;
  return mix(rgb, textureLod(uWorldImages,vec3(fract(uv),float(i)),0.).rgb, weight*smoothstep(0.,1.,rec.z));
}
vec3 terrainColor(vec3 base, vec2 uv, float distanceM) {
  vec3 c = withLevel(base,uv,0,1.);
  c = withLevel(c,uv*4.,9,1.-smoothstep(13000.,27500.,distanceM));
  return withLevel(c,uv*20.,18,1.-smoothstep(3100.,5400.,distanceM));
}`;

export function createSurfaceLayer(renderer, shared) {
  const maps = new THREE.DataArrayTexture(null,512,512,27);
  maps.colorSpace = THREE.SRGBColorSpace;
  maps.magFilter = maps.minFilter = THREE.LinearFilter;
  maps.source.dataReady = false;
  maps.needsUpdate = true;
  renderer.initTexture(maps);
  const cells = Array.from({length:27},()=>new THREE.Vector3(-1,-1,0));
  const anchor = new THREE.Vector4(), axes = new THREE.Vector4();
  shared.uWorldImages = { value:maps };
  shared.uWorldCells = { value:cells };
  shared.uWorldAnchor = { value:anchor };
  shared.uWorldAxes = { value:axes };
  const offset = new THREE.Vector3();
  const stream = streamTiles(async (tile, signal) => {
    const id = 'v1/'+tile.key+'.webp';
    const bytes = globalThis.irtifaSurface?.(id);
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
    cells[tile.slot].set(tile.x,tile.y,0);
  }, dt => {
    for (const cell of cells) if (cell.x >= 0 && cell.z < 1) cell.z = Math.min(1,cell.z+dt*1.85);
  });
  let age=1, lastLon, lastLat;
  function update(p, dt, x=0, z=0, projection=null) {
    age += dt;
    anchor.set(x,z,p.lon,p.lat);
    if (projection) axes.copy(projection);
    else axes.set(1/(111320*Math.max(.05,Math.cos(p.lat*Math.PI/180))),0,0,-1/110900);
    if (age >= .18 || Math.abs(p.lon-lastLon)>.025 || Math.abs(p.lat-lastLat)>.025) {
      const dx = ((p.lon-lastLon+540)%360)-180 || 0;
      stream.plan(planTiles(p,p.altitudeM,dx,(lastLat-p.lat)||0));
      lastLon=p.lon; lastLat=p.lat; age=0;
    }
    stream.tick(dt);
  }
  return { update, stats:stream.stats, dispose(){ stream.dispose(); maps.dispose(); } };
}
