// Exercise the actual compact worker attributes and streamed material.
// The optional archive includes both named suspension bridges.
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import * as T from 'three';
import { archiveTile, available } from './world-bridge-archive.mjs';
import { vectors, road, tile, footway } from './world-bridge-fixtures.mjs';
import { bridgeGeometry } from '../src/maps/world/bridge-geometry.js';
import { gameBridges } from '../src/maps/world/game-bridges.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { CABLE, SPAN, STATION, STONE } from '../src/maps/world/bridge-format.js';

const line=[[1400,2048],[2696,2048]];
const bytes=vectors([[road,line]]);
for(const night of [false,true]) {
  const mesh=bridgeGeometry(bytes,{...tile,night});
  const {band,position,color,stations}=mesh;
  assert.equal(band.length*3,position.length*2);
  assert.ok(band instanceof Int16Array);
  let j=0,last=-Infinity;
  for(let i=0;i<stations.length;i+=STATION) {
    assert.equal(band[j*2],-5.5*32);
    assert.equal(band[j*2+2],5.5*32);
    const centre=band[j*2+1]/4;
    assert.equal(band[j*2+1],band[j*2+3]);
    assert.ok(centre>last);
    last=centre;
    j=stations[i+4];
  }
  assert.ok(Math.abs(last-1296*40030228.88/2**26)<.13);
  assert.ok(color[0]<=(night?3:16),'road albedo calibrated to shared asphalt');
}
const walk=bridgeGeometry(vectors([[footway,line]]),tile);
assert.ok(walk.band.every((v,i)=>i%2===1||v===0),'footpaths get no motorway paint');
console.log('PASS metre-aligned street lights on the physical deck only');

const site={lat:tile.lat,lon:.010986328};
const grid=freeGrid(site),group=new T.Group(),stats={};
const u={uNight:{value:1}};
const route=gameBridges(group,grid,()=>0,stats,u,{quality:{id:'high'}});
const plan=bridgeGeometry(bytes,{...tile,night:true});
route.install(tile,plan);
const mesh=group.children[0],band=mesh.geometry.attributes.color;
assert.deepEqual([...band.array.slice(0,8)],[44,0,128,1,44,0,128,2]);
assert.equal(band.array.byteLength,mesh.geometry.attributes.position.count*4);
assert.equal(stats.bridgeBufferBytes,mesh.geometry.index.array.byteLength+
  Object.values(mesh.geometry.attributes).reduce((bytes,a)=>bytes+a.array.byteLength,0));
const version=band.version;
route.reproject({x:530,z:-384});
assert.equal(band.version,version,'chart movement does not invalidate static lighting');
assert.deepEqual([...band.array.slice(0,8)],[44,0,128,1,44,0,128,2]);
assert.ok(mesh.material.isMeshStandardMaterial && mesh.material.flatShading);
const shader={...T.ShaderLib.standard,uniforms:{}};
mesh.material.onBeforeCompile(shader);
assert.equal(shader.uniforms.uBridgeNight,u.uNight);
assert.ok(shader.fragmentShader.includes('diffuseColor.a=1.;'),'opaque geometry through the portal');
assert.ok(shader.fragmentShader.includes('onDeck*spill + cable*cableGlow'));
assert.equal(group.children.length,1);
route.dispose();
console.log('PASS one bridge draw, shared sun and night uniform, stationary optical data');

// The alpha tags of both portal vertices keep the existing station
// and carriageway width. Reprojection cannot turn them into cables.
const bore={class:'primary',brunnel:'tunnel',layer:-1};
for(const reverse of [true,false]) {
  const deck=reverse?[...line].reverse():line;
  const g=bridgeGeometry(vectors([[road,deck],[bore,[line[1],[2940,2048]]]]),tile);
  const layer=gameBridges(group,grid,()=>0,{},u,{quality:{id:'high'}});
  layer.install(tile,g);
  const attr=group.children[0].geometry.attributes.color;
  const tags=[];
  for(let i=3;i<attr.array.length;i+=4)if(attr.array[i]>=5)tags.push(i);
  assert.equal(tags.length,6);
  const [a,b,c,d,e,f]=tags;
  assert.deepEqual(tags.map(i=>attr.array[i]),[5,6,5,6,7,8]);
  const station=i=>((attr.array[i-2]+256*attr.array[i-1])-32768)/4;
  assert.equal(station(a),station(c));
  assert.equal(station(b),station(d));
  assert.equal(station(e),station(f));
  assert.ok(Math.abs(station(e)-station(c)-(reverse?-8.69:8.69))<.25);
  assert.equal(attr.array[e-3],43);assert.equal(attr.array[f-3],43);
  assert.deepEqual([attr.array[a-3],attr.array[a],attr.array[b-3],attr.array[b]],[44,5,44,6]);
  const version=attr.version;
  layer.reproject({x:550,z:-252});
  assert.equal(attr.version,version);
  layer.dispose();
  assert.equal(group.children.length,0);
}
console.log('PASS tunnel entrance shade at either end in the unchanged upload layout');

if(available) {
  const t=archiveTile(4824,6160),data=gunzipSync(t.bytes);
  for(const cityProfile of ['software','low','medium','high'])for(const night of [false,true]) {
    const g=bridgeGeometry(data,{...t,night,cityProfile,size:cityProfile==='low'?512:768});
    assert.equal(g.band.length*3,g.position.length*2);
    let spans=0,necklace=0,stonework=0;
    for(let i=0;i<g.spans.length;i+=SPAN) {
      if(g.spans[i+3]!==3)continue;
      spans++;
      let cable=0,road=0,start=Infinity,end=-Infinity,period;
      for(let j=g.spans[i+4];j<g.spans[i+5];j++) {
        const tag=Math.abs(g.band[2*g.index[j]]);
        if(tag>CABLE) {
          const station=g.band[2*g.index[j]+1]/4;
          period=(tag-CABLE)/8;
          start=Math.min(start,station);
          end=Math.max(end,station);
          cable++;
        } else if(tag>=STONE) {
          assert.ok(tag-STONE<=255);
          const y=g.band[2*g.index[j]+1];
          assert.ok(y>=0 && y<=255);
          stonework++;
        } else if(tag>0)road++;
      }
      if(period<20)necklace+=2*Math.round((end-start)/period);
      assert.ok(cable>0 && road>0,'both deck and cable survive far LOD '+cityProfile);
    }
    assert.equal(spans,2);
    assert.ok(stonework>80,'tower masonry retained on every budget');
    assert.equal(necklace,166,'Brooklyn Bridge necklace spacing at '+cityProfile);
  }
  console.log('PASS the two East River spans retain deck and cable light bands in all eight budgets');
}
