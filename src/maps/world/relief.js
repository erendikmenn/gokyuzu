// Copernicus WorldDEM-90 visual relief. One 1-degree tile spans the whole near flight.
// Keep height data separate: it is never queried by the flight model.
import * as THREE from 'three';
import { planTiles, streamTiles } from './surface-stream.js';
import { surfaceURL } from './surface-layer.js';

export const reliefVertex = `
  varying vec3 vWorld;
  uniform highp sampler2DArray uHeights;
  uniform vec3 uRelief[9];
  uniform vec4 uWorldAnchor;
  uniform float uHeadroom;
  void main() {
    vec3 p = position;
    // Denser grid under the camera. Edges taper towards distant terrain.
    p.xz *= .069 + .931*pow(abs(p.xz)/95000.,vec2(2.));
    vec2 ll = radians(uWorldAnchor.zw);
    vec2 off = p.xz*vec2(1.,-1.)/6371008.8;
    float r = max(1.e-8,length(off));
    vec2 dir = off/r;
    float c = cos(ll.y), s = sin(ll.y), u = sin(r), v = cos(r);
    float phi = asin(clamp(s*v+c*u*dir.y,-1.,1.));
    float lambda = ll.x+atan(u*dir.x,c*v-s*u*dir.y);
    vec2 uv = vec2(mod(degrees(lambda)+180.,360.),clamp(90.-degrees(phi),0.,179.99997));
    vec2 cell = floor(uv);
    int layer = int(mod(cell.x,3.))+3*int(mod(cell.y,3.));
    vec3 rec = uRelief[layer];
    if (rec.z > .0 && all(equal(rec.xy,cell))) {
      vec2 st = fract(uv);
      float h = textureLod(uHeights,vec3(st+.5/1200.,float(layer)),0.).r;
      float edge = min(min(st.x,st.y),min(1.-st.x,1.-st.y));
      p.y += clamp(h,-450.,uHeadroom)*smoothstep(.0,.004,edge)*smoothstep(.0,1.,rec.z);
    }
    vWorld = (modelMatrix * vec4(p,1.)).xyz;
    gl_Position = projectionMatrix*viewMatrix*vec4(vWorld,1.);
  }
`;

export function relief(renderer, uniforms) {
  const heights = new THREE.DataArrayTexture(null,1200,1200,9);
  heights.format = THREE.RedFormat;
  heights.type = THREE.HalfFloatType;
  heights.magFilter = heights.minFilter = THREE.LinearFilter;
  heights.source.dataReady = false;
  heights.needsUpdate = true;
  renderer.initTexture(heights);
  const cells = Array.from({length:9},()=>new THREE.Vector3(-1,-1,0));
  uniforms.uRelief = { value:cells };
  uniforms.uHeights = { value:heights };
  uniforms.uHeadroom = { value:8000 };
  const stream = streamTiles(async (tile,signal) => {
    const id = 'v1/dem/'+tile.x+'/'+tile.y+'.gz';
    const bytes = globalThis.irtifaSurface?.(id);
    const res = bytes ? new Response(bytes) : await fetch(surfaceURL(id),{signal,credentials:'omit'});
    if (!res.ok || !res.body) return null;
    const block = await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    if (block.byteLength !== 1200*1200*2) throw Error('DEM size');
    return { block, close(){} };
  }, (tile, data) => {
    const src = new THREE.DataTexture(new Uint16Array(data.block),1200,1200,THREE.RedFormat,THREE.HalfFloatType);
    renderer.copyTextureToTexture(src,heights,null,new THREE.Vector3(0,0,tile.slot));
    src.dispose();
    cells[tile.slot].set(tile.x,tile.y,0);
  }, dt => {
    for (const c of cells) if (c.x >= 0) c.z = Math.min(1,c.z+dt*.74);
  });
  let age = 1;
  return { update(p,dt) {
    uniforms.uHeadroom.value = p.altitudeM-260;
    age += dt;
    if (age > .3) {
      stream.plan(planTiles(p,18000).slice(0,4));
      age = 0;
    }
    stream.tick(dt);
  }, dispose() { stream.dispose(); heights.dispose(); } };
}
