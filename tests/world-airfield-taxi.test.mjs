// A perpendicular junction, a runway crossing, a bend and a line through
// an apron, using the same local coordinates delivered by the cover worker.
import assert from 'node:assert/strict';
import { Group, Raycaster, ShaderLib, Vector3 } from 'three';
import { airfieldPrograms, gameAirfield } from '../src/maps/world/game-airfield.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import './world-airfield-fixtures.mjs';

const tile={x:8192,y:8192,key:'8192-8192',slot:0};
const utm=freeGrid({lon:.010986328125,lat:-.01098632805768});
const encode = points=>new Float32Array(points.flatMap(([x,z])=>{
  const {lon,lat} = utm.inv(x,-z);
  return [lon/360*16384*4096, -8192/Math.PI*Math.asinh(Math.tan(lat*Math.PI/180))*4096];
}));
const airport={icao:'JUNCTION',elevation:80,runways:[{width:46,surface:'ASP',ends:[
  {x:-590,z:-1010,ident:'18'}, {x:-590,z:1010,ident:'36'},
]}]};
const survey={
  tile:[tile.x,tile.y], taxiRefs:['D','H5','X','',''], omitTaxi:[4],
  taxi:[
    encode([[-300,0],[360,0]]), encode([[0,-400],[0,400]]),
    encode([[-765,246],[352,246]]), encode([[80,-90],[175,-90],[224,-125],[235,-210]]),
    encode([[360,0],[-300,0]]),
  ],
  apron:[[encode([[140,210],[310,210],[310,285],[140,285]])]], gates:[],
};
const group=new Group(), field=gameAirfield(group,{id:airport.icao},[airport],utm,.95);
field.install(tile,survey);
field.update(field.gate);
group.updateMatrixWorld();
const taxi=group.getObjectByName('taxiways'), paint=taxi.getObjectByName('taxi-markings');
assert.ok(paint?.geometry.index,'one paint layer independent of pavement draw order');
assert.ok(taxi.renderOrder<paint.renderOrder && paint.renderOrder<group.children[0].children[1].renderOrder);
const ray=new Raycaster(new Vector3(),new Vector3(0,-1,0));
function ink(x,z) {
  ray.ray.origin.set(x,300,z);
  return ray.intersectObject(paint,false).length;
}
for (let d=-16; d<=16; d+=.5) {
  assert.ok(ink(d,0) && ink(0,d),'both centre lines survive every junction');
  if (Math.abs(d)<10 && Math.abs(d)>1) assert.ok(!ink(d,11.5) && !ink(11.5,d),'no transverse edge bars');
}
for (const p of [[80,11.5],[80,-11.5],[0,90],[175,-90],[224,-125],[235,-210],[173,246]]) {
  assert.ok(ink(...p),'missing ink at '+p);
}
assert.ok(!ink(190,257.5),'the apron has no false taxiway edge');
assert.equal(ink(66,0),1,'one visual centre line for the coincident reversed path');
ray.ray.origin.set(-590,300,246);
const course=group.children[0].children[1];
assert.equal(ray.intersectObjects([course,paint,taxi],false)[0].object,course,'the runway covers taxi paint');
const grain=course.material.roughnessMap;
let disposedGrain=0;
grain.addEventListener('dispose',()=>disposedGrain++);
for (const mesh of [group.getObjectByName('aprons'),taxi,paint]) {
  const shader={...ShaderLib.standard,uniforms:{}};
  mesh.material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.pavingGrain?.value===grain,true,mesh.name+' uses this field’s runway aggregate');
  assert.match(shader.vertexShader,/vPaving\s*=\s*position\.xz/);
  assert.match(shader.fragmentShader,/texture2D\(pavingGrain,\s*vPaving/);
}
const ref=field.taxiPaths();
const signs=group.getObjectByName('apt-signs-JUNCTION');
assert.ok(signs?.material.map,'one atlas in the tile containing the assigned stand');
// The approach warmup must match real signs and markings, without
// generating any airport atlas or duplicating a single strip of taxiway.
const hidden=airfieldPrograms(.95,{isWebGLRenderer:true});
for (const live of [paint,signs]) {
  const shader=mesh=>{
    const sh={...ShaderLib.standard,uniforms:{}};
    mesh.material.onBeforeCompile(sh);
    return [sh.vertexShader,sh.fragmentShader];
  };
  const key=live.material.customProgramCacheKey();
  const proxy=hidden.children.find(mesh=>mesh.material.customProgramCacheKey()===key);
  assert.ok(proxy,'missing retained shader for '+live.name);
  assert.equal(proxy.receiveShadow,live.receiveShadow);
  assert.equal(proxy.castShadow,live.castShadow);
  assert.equal(proxy.material.side,live.material.side);
  assert.equal(proxy.geometry,hidden.children[4].geometry);
  assert.deepEqual(shader(proxy),shader(live));
  if(live===paint)assert.equal(proxy.geometry.getAttribute('stripe').itemSize,2);
  else {
    assert.equal(proxy.material.map,hidden.children[5].material.map);
    assert.equal(proxy.material.emissiveMap,proxy.material.map);
    assert.equal(proxy.material.map.image,null);
  }
}
assert.equal(ref.length,5);
assert.deepEqual(ref.map(line=>line.length),[2,2,2,4,2]);
assert.deepEqual(ref[0],ref[4].slice().reverse(),'both originals remain available to ground routing');
field.install(tile,survey);
assert.equal(field.taxiPaths(),ref);
let released=0;
for (const r of [paint.material,paint.geometry,signs.material.map,signs.material,signs.geometry]) {
  r.addEventListener('dispose',()=>released++);
}
field.install(tile,null);
assert.equal(released,5,'shared map and emissiveMap are released exactly once');
assert.equal(disposedGrain,0,'the runway still owns the texture after tile eviction');
field.dispose();
console.log('PASS taxi centre and edge strokes at junctions, runway priority, bend continuity and slot disposal');

for (const stock of [false,true]) {
  const root=new Group();
  const f=gameAirfield(root,{id:airport.icao},[airport],utm,0,{
    renderer:{isWebGPURenderer:stock,capabilities:{maxTextureSize:16384}},
  });
  const fringe=()=>root.getObjectByName('taxi-verge');
  const connected={
    tile:[tile.x,tile.y],apron:[],taxiRefs:['C','D'],
    taxi:[encode([[0,0],[100,0]]),encode([[100,0],[200,0]])],
  };
  f.install(tile,connected);
  f.update(f.gate);
  const first=fringe();
  assert.equal(first.geometry.index.count/3,8,'two paved lengths with caps only at the free ends');
  assert.equal(f.taxiPaths().filter(path=>path.length===2).length,2);
  let disposed=0;
  first.geometry.addEventListener('dispose',()=>disposed++);
  f.install(tile,connected);
  f.update(f.gate);
  assert.equal(fringe(),first,'unchanged survey needs no upload');
  const t={x:8191,y:8192,key:'8191-8192',slot:1};
  const line=encode([[-1300,-400],[-1300,400]]);
  for(let i=0;i<line.length;i+=2) line[i]+=4096;
  f.install(t,{tile:[t.x,t.y],apron:[],taxiRefs:['H'],taxi:[line]});
  f.update(f.gate);
  assert.equal(disposed,1);
  const second=fringe();
  assert.equal(second.geometry.index.count/3,14);
  assert.equal(root.getObjectsByProperty('name','taxi-verge').length,1,'one draw across both slots');
  assert.equal(second.position.x,f.x);
  assert.equal(second.position.z,f.z);
  f.update({x:f.x+f.radius+8010,z:f.z});
  assert.equal(second.visible,false,'match the coverage window');
  f.install(t,null);
  f.update(f.gate);
  assert.equal(fringe().geometry.index.count/3,8);
  f.install(tile,null);
  f.update(f.gate);
  assert.equal(fringe(),undefined,'the last eviction releases the combined shoulder');
  f.dispose();
}
console.log('PASS field-wide verge across adjacent survey slots, open ends, ground paths and eviction');

// A T-junction inside a single long leg. Its end stations are clear on
// both sides, so a check restricted to the original vertices misses it.
for (const stock of [false,true]) {
  const root=new Group();
  const f=gameAirfield(root,{id:airport.icao},[airport],utm,0,{
    renderer:{isWebGPURenderer:stock,capabilities:{maxTextureSize:16384}},
  });
  f.install(tile,{tile:[tile.x,tile.y],apron:[],taxiRefs:['C','D'],taxi:[
    encode([[-200,0],[200,0]]),encode([[0,0],[0,220]]),
  ]});
  f.update(f.gate);
  const mesh=root.getObjectByName('taxiways');
  const {detail,position,uv}=mesh.geometry.attributes;
  assert.equal(mesh.geometry.index.count,12,'no extra asphalt or overlaid patch');
  assert.ok(Math.abs(position.getZ(0)-position.getZ(1)-26)<.001);
  for (let i=0;i<4;i++) {
    const outside=i%2;
    assert.equal(detail.getY(i),outside,'interrupt only the side meeting the branch');
    if (stock) {
      const map=mesh.material.map.image;
      assert.equal(map.height,2);
      const x=Math.floor(uv.getX(i)*map.width),y=Math.floor(uv.getY(i)*map.height);
      assert.equal(y,1-outside);
      assert.equal(map.data[4*(y*map.width+x)],outside?25:37);
    }
  }
  f.dispose();
}
console.log('PASS interrupted taxiway edge wear at a branch without widening or redrawing the pavement');

// A final 2.5 m stub at a bend is shorter than one clearance sample.
// Either survey order should reach the other edge without adding quads.
for (const reverse of [false,true]) {
  const root=new Group(), field=gameAirfield(root,{id:airport.icao},[airport],utm,0);
  const lead=[[-200,0],[-14,0],[8,0],[100,0]];
  field.install(tile,{tile:[tile.x,tile.y],apron:[],taxiRefs:['K','L'],taxi:[
    encode(reverse ? lead.reverse() : lead),encode([[0,-180],[0,180]]),
  ]});
  field.update(field.gate);
  root.updateMatrixWorld();
  const layer=root.getObjectByName('taxi-markings');
  assert.equal(layer.geometry.index.count/6,12,'four centre and eight existing edge ribbons');
  for (const k of [-1,1]) for (const side of [-11.5,11.5]) {
    for (const d of [10.9,11.7]) for (const [x,z] of [[k*d,side],[side,k*d]]) {
      ray.ray.origin.set(x,300,z);
      const hits=ray.intersectObject(layer,false);
      assert.equal(hits.length>0,d>11.5,'paint must meet its corner without crossing it '+[x,z,reverse]);
    }
  }
  field.dispose();
}
console.log('PASS taxiway corner clipping in both survey directions, no extra paint geometry');

// A fork on the outside of a curved intersection. The shorter arm
// disappears beneath the other branch before meeting the cross lane.
for (const reverse of [false,true]) {
  const root=new Group(), field=gameAirfield(root,{id:airport.icao},[airport],utm,0);
  const bend=[[-.3,29.2],[1.6,20.2],[5.9,10.8],[14.6,.6],[25,-11]];
  field.install(tile,{tile:[tile.x,tile.y],apron:[],taxiRefs:['K','L','M'],taxi:[
    encode(reverse ? bend.reverse() : bend),
    encode([[5.9,10.8],[9.9,2.9],[11.8,-3.7]]),
    encode([[-140,2.43],[140,-20.73]]),
  ]});
  field.update(field.gate);
  root.updateMatrixWorld();
  const layer=root.getObjectByName('taxi-markings');
  const hits=(x,z)=>{ray.ray.origin.set(x,300,z);return ray.intersectObject(layer,false).length;};
  for (const z of [3,3.5,4,4.5]) assert.ok(hits(-3-(z-2.6)*.46,z),'gap at the curved fork');
  assert.equal(hits(-2.72,2),0,'a tip must not cross the adjoining edge');
  field.dispose();
}
console.log('PASS curved fork tangent meets adjacent edge without projecting into the taxi lane');
