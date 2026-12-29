// Exercise wet and dry masks and their use in the World lighting shader.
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
const at=(f,x,y,channel=0)=>f?.[2*((R+y)*W+R+x)+channel]||0;

test('open sea, dry land and absent coverage have no synthetic shore',()=>{
  for(const wet of [true,false])assert.equal(coastField(mask(768,()=>wet),768),undefined);
  assert.equal(coastField(new Uint8Array(),768),undefined);
});

test('distance fades on either side without changing the water mask, road, grass or lot channels',()=>{
  const bytes=mask(N+2,x=>x>=64),before=bytes.slice();
  const f=coastField(bytes,N+2);
  assert.deepEqual(bytes,before);
  assert.equal(f.length,2*W*W);
  assert.equal(at(f,63,23),at(f,64,23));
  for(let j=0;j<8;j++){
    assert.ok(at(f,64+j,32)>at(f,65+j,32));
    assert.equal(at(f,64+j,32),at(f,63-j,32));
  }
  assert.equal(at(f,76,32),0);
  assert.equal(Math.max(...f.slice(0,2*W)),0);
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
    assert.match(f,/if\(uNight<\.5\)shelfNear=rim\.r\*coverage\*smoothstep\(-\.066,\.04,uShelfSolar\)/);
    assert.match(f,/explicitCoast>\.001 && rim\.g>\.45 && land>0\.97 && image\.a<\.995 && abs\(vSfWorld\.y\)<14\./);
    assert.match(f,/textureLod\(uDepthTex,/);
    assert.doesNotMatch(f,/textureGrad\(uDepthTex/);
  }
  assert.equal(fragment(createTerrainMaterial(shared,{})),original);
});

function coastLayer(properties,x0,x1) {
  return {extent:N,length:1,feature:()=>({type:3,properties,
    loadGeometry:()=>[[{x:x0,y:0},{x:x1,y:0},{x:x1,y:N},{x:x0,y:N},{x:x0,y:0}]]})};
}
const ocean=coastLayer({class:'ocean'},64,N);
const beach=coastLayer({class:'sand',subclass:'beach'},3,64);

test('a lake two samples beyond a beach must not inherit an ocean shelf',()=>{
  for(const size of [512,768]){
    const bytes=mask(size,x=>x*N/(size-2)<25 || x*N/(size-2)>=27);
    const water=coastLayer({class:'ocean'},0,25);
    const beach=coastLayer({class:'sand',subclass:'beach'},25,27);
    const f=coastField(bytes,size,beach,water);
    assert.ok(at(f,24,65)>0);
    assert.equal(at(f,25,65,1),255);
    for(let x=27;x<N;x++){
      assert.equal(at(f,x,65),0);
      assert.ok(at(f,x,65,1)>0 && at(f,x,65,1)<.26*255);
    }
  }
});

test('only an actual, nearby marine beach carries a dry correction mask',()=>{
  const day=mask(N+2,x=>x>=64), before=day.slice();
  const f=coastField(day,N+2,beach,ocean);
  assert.equal(at(f,63,43,1),255);
  assert.equal(at(f,58,43,1),255);
  assert.equal(at(f,24,43,1),0);
  assert.equal(at(f,64,43,1),0);
  assert.equal(at(f,N,43,1),0);
  assert.deepEqual(day,before);
  for(const properties of [{class:'sand'},{class:'sand',subclass:'dune'},
    {class:'glacier'},{class:'ice'},{class:'industrial'},{class:'rock'},{class:'wetland'}]) {
    const other=coastLayer(properties,3,64);
    const g=coastField(day,N+2,other,ocean);
    assert.equal(at(g,62,43,1),0);
  }
  for(const properties of [{class:'lake'},{class:'river'},{class:'salt_pond'},
    {class:'lake',intermittent:1}]) {
    const other=coastLayer(properties,64,N);
    assert.equal(coastField(day,N+2,beach,other),undefined);
  }
});

test('the dark mask reads only wet alpha, cannot glow, and never enables a daylight shelf',()=>{
  const night=mask(N+2,()=>true);
  for(let i=0;i<night.length;i+=4) {
    night[i+1]=255;
    night[i+3]=(i/4)%(N+2)<65?255:0;
  }
  const before=night.slice();
  assert.equal(coastField(night,N+2,null,ocean,true),undefined);
  const field=coastField(night,N+2,beach,ocean,true);
  assert.equal(at(field,62,43,1),255);
  assert.equal(at(field,65,43,1),0);
  for(let i=0;i<field.length;i+=2)if(field[i]!==0)assert.fail('unexpected night glow');
  assert.deepEqual(night,before);
});
