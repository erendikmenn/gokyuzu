import test from 'node:test';
import assert from 'node:assert/strict';
import {coastField,coastCells,coastRim,coastSide} from '../src/maps/world/coast-field.js';
const N=coastCells,R=coastRim,W=coastSide;
function mask(size,wet) {
  const bytes=new Uint8Array(size*size*4);
  for(let j=0;j<size;j++)for(let i=0;i<size;i++) {
    const p=(j*size+i)*4;
    bytes[p]=i%256;bytes[p+1]=j%256;bytes[p+2]=wet(i-1,j-1)?255:0;bytes[p+3]=160;
  }
  return bytes;
}
const at=(f,x,y)=>f?.[(R+y)*W+R+x]||0;

test('open sea, dry land and absent coverage have no synthetic shore',()=>{
  for(const wet of [true,false])assert.equal(coastField(mask(768,()=>wet),768),undefined);
  assert.equal(coastField(new Uint8Array(),768),undefined);
});

test('distance fades on either side without changing the water mask, road, grass or lot channels',()=>{
  const bytes=mask(N+2,x=>x>=64),before=bytes.slice();
  const f=coastField(bytes,N+2);
  assert.deepEqual(bytes,before);
  assert.equal(f.length,W*W);
  assert.equal(at(f,63,23),at(f,64,23));
  for(let j=0;j<8;j++){
    assert.ok(at(f,64+j,32)>at(f,65+j,32));
    assert.equal(at(f,64+j,32),at(f,63-j,32));
  }
  assert.equal(at(f,76,32),0);
  assert.equal(Math.max(...f.slice(0,W)),0);
});

test('a beach contributes through the halo into adjacent and diagonal offshore slots',()=>{
  const f=coastField(mask(N+2,(x,y)=>x>124||y>126),N+2);
  assert.ok(at(f,N+1,47)>0);
  assert.ok(at(f,N+1,N+2)>0);
  assert.equal(at(f,N+R-1,N+R-1),0);
  assert.equal(at(f,-R,3),0);
});

test('sand reinforces only a local stretch of the coast',()=>{
  const bytes=mask(N+2,x=>x>=64);
  function beach(kind) {
    return {extent:N,length:1,feature:()=>({type:3,properties:{class:kind,subclass:kind==='sand'?'beach':kind},
      loadGeometry:()=>[[{x:58,y:30},{x:64,y:30},{x:64,y:40},{x:58,y:40},{x:58,y:30}]]})};
  }
  const sand=coastField(bytes,N+2,beach('sand'));
  const stone=coastField(bytes,N+2,beach('rock'));
  assert.equal(at(sand,64,36),244);
  assert.ok(at(sand,72,36)>at(stone,72,36));
  assert.equal(at(sand,64,90),at(stone,64,90));
  assert.equal(coastField(mask(N+2,()=>true),N+2,beach('sand')),undefined);
});

test('a steep or paved edge gains less reflected light than an adjoining wooded coast',()=>{
  const bytes=mask(N+2,x=>x>=64);
  for(let i=0;i<bytes.length;i+=4) {
    bytes[i]=0;
    bytes[i+1]=i%(4*(N+2))<260?255:0;
  }
  const full=coastField(bytes,N+2);
  const hard=bytes.slice();
  for(let y=18;y<45;y++)hard[(y*(N+2)+64)*4]=200;
  const edge=coastField(hard,N+2);
  assert.ok(at(full,64,23)>at(edge,64,23));
  assert.equal(at(full,64,66),at(edge,64,66));
});

test('a separate inland lake sharing a tile with the sea keeps its original depth',()=>{
  const bytes=mask(N+2,x=>x<25 || x>80);
  const layer={extent:N,length:1,feature:()=>({type:3,properties:{class:'ocean'},
    loadGeometry:()=>[[{x:0,y:0},{x:25,y:0},{x:25,y:N},{x:0,y:N},{x:0,y:0}]]})};
  const field=coastField(bytes,N+2,null,layer);
  assert.ok(at(field,25,64)>0);
  assert.equal(at(field,80,64),0);
});

test('the shelf reuses the existing depth sampler, leaving regional bathymetry intact',async()=>{
  const T=await import('three');
  const {createTerrainShared,createTerrainMaterial}=await import('../src/world-sf/terrain-material.js');
  const {flightMaterial}=await import('../src/maps/world/survey-material.js');
  const shared=createTerrainShared({rootMinX:0,rootMinZ:0});
  const fragment=material=>{
    try{
      const shader={...T.ShaderLib.standard,uniforms:{}};
      material.onBeforeCompile(shader);
      return shader.fragmentShader;
    } finally { material.dispose(); }
  };
  const original=fragment(createTerrainMaterial(shared,{}));
  assert.doesNotMatch(original,/coastProximity/);
  assert.match(original,/textureGrad\(uDepthTex/);
  for(const id of ['high','low'])for(const night of [false,true]) {
    const quality={id,deviceClass:'desktop',water:id==='low'?'simple':'full'};
    const f=fragment(flightMaterial({quality,night,daylight:!night},shared));
    assert.equal(f.match(/uniform sampler2D uDepthTex;/g)?.length,1);
    assert.match(f,/uNight<\.5[^{}]+\{\s*shelfNear=coastProximity/);
    assert.match(f,/textureLod\(uDepthTex,/);
    assert.doesNotMatch(f,/textureGrad\(uDepthTex/);
  }
  assert.equal(fragment(createTerrainMaterial(shared,{})),original);
});
