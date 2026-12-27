// Copernicus WorldDEM-90 visual relief. One 1-degree tile spans the whole near flight.
// Keep height data separate: it is never queried by the flight model.
import * as THREE from 'three';
import { geoGLSL } from './precision.js';
import { planTiles, streamTiles } from './surface-stream.js';
import { surfaceURL } from './surface-layer.js';

export const reliefVertex = geoGLSL + `
  varying vec3 vWorld;
  uniform highp sampler2DArray uHeights;
  uniform vec3 uRelief[9];
  uniform vec4 uWorldAnchor;
  uniform float uHeadroom;
  void main() {
    vec3 p = position;
    vec2 shift = uGeoPhase;
    if (uGeoBasis.x < .34) shift.x = 0.;
    vec2 q = p.xz*(144./95000.)-shift;
    vec2 outer = max(vec2(0.),(abs(q)-76.)/68.);
    vec2 scale = vec2(max(.34,uGeoBasis.x),1.);
    p.xz = q*46.3312834*scale + sign(q)*outer*outer*outer*88400.;
    vec2 uv = relativeUV(p.xz);
    vec2 cell = wrapCell(uGeoWhole+floor(uv),1.);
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
