// The same survey can be delivered to several fields in game-terrain.
// Keep their routing inputs, but show each complete feature only once.
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { Group, Raycaster, Vector3 } from 'three';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { airportRecord } from '../src/maps/world/game-map.js';
import { airportGeometry } from '../src/maps/world/airport-geometry.js';
import { available, directory, tiles } from './world-airfield-archive.mjs';
import { release, resources } from './world-airfield-resources.mjs';
import './world-airfield-fixtures.mjs';

const utm=freeGrid({lon:.010986328125,lat:-.01098632805768});
const tile={x:8192,y:8192,key:'8192-8192',slot:0};
const encode = points=>new Float32Array(points.flatMap(([x,z])=>{
  const {lon,lat}=utm.inv(x,-z);
  return [lon/360*16384*4096, -8192/Math.PI*Math.asinh(Math.tan(lat*Math.PI/180))*4096];
}));
const slab=(x,z)=>encode([[x-32,z-20],[x+32,z-20],[x+32,z+20],[x-32,z+20]]);
const plan={
  tile:[tile.x,tile.y], taxiRefs:['A','B','C'], gates:[],
  taxi:[-880,0,880].map(x=>encode([[x-60,0],[x+60,0]])),
  apron:[-880,0,880].map(x=>[slab(x,130)]),
  buildings:[[18,slab(0,-190)]],anchors:[0,-190],
};
function field(group,streamed) {
  const x=streamed?425:-425, icao=streamed?'EAST':'WEST';
  const airport={icao,elevation:streamed?13:41,runways:[{width:35,surface:'ASP',ends:[
    {x,z:-550,ident:'18'},{x,z:550,ident:'36'},
  ]}]};
  return gameAirfield(group,{id:icao,streamed},[airport],utm,1);
}
const ray=new Raycaster(new Vector3(),new Vector3(0,-1,0));
function layers(scene,name,x,z) {
  const surfaces=[];
  scene.updateMatrixWorld();
  scene.traverseVisible(m=>{ if (m.name===name) surfaces.push(m); });
  ray.ray.origin.set(x+2,300,z+.03);
  return ray.intersectObjects(surfaces,false).map(h=>Math.round(h.point.y));
}
for (const detached of [false,true]) {
  const root=new Group(), group=new Group(), solo=new Group();
  const east=field(group,true), west=field(root,false), separate=field(solo,false);
  if (!detached) root.add(group);
  // A different terrain with identical worker inputs remains independent.
  separate.install(tile,plan);
  east.install(tile,plan);
  east.update(east.gate);
  const roads=east.taxiPaths(), gate=structuredClone(east.gate);
  const observed=new Map();
  const track=()=>{
    for (const item of resources(group)) {
      if (!observed.has(item)) {
        observed.set(item,0);
        item.addEventListener('dispose',()=>observed.set(item,observed.get(item)+1));
      }
      assert.equal(observed.get(item),0,'live resource');
    }
  };
  track();
  const indices=east.apronMeshes().map(g=>g.index.count);
  assert.deepEqual(indices,[12]);
  assert.deepEqual(layers(group,'taxiways',0,0),[13]);
  west.install(tile,plan);
  if (detached) root.add(group);
  for (const f of [east,west,separate]) f.update(f.gate);
  track();
  for (const [name,z] of [['taxiways',0],['taxi-markings',0],['aprons',130]]) {
    assert.deepEqual(layers(root,name,0,z),[41],name+' belongs to selected field');
    assert.deepEqual(layers(root,name,-880,z),[41]);
    assert.deepEqual(layers(root,name,880,z),[13]);
    assert.deepEqual(layers(solo,name,0,z),[41]);
  }
  assert.deepEqual(layers(root,'terminals',0,-190),[59]);
  assert.equal(east.taxiPaths(),roads);
  assert.deepEqual(east.apronMeshes().map(g=>g.index.count),indices);
  assert.deepEqual(east.gate,gate);
  west.install(tile,null);
  east.update(east.gate);
  track();
  assert.deepEqual(layers(root,'aprons',0,130),[13]);
  assert.deepEqual(layers(root,'terminals',0,-190),[31]);
  assert.equal(east.taxiPaths(),roads);
  west.install(tile,plan);
  east.update(east.gate);
  track();
  assert.deepEqual(layers(root,'aprons',0,130),[41]);
  let rebuilt=0;
  group.addEventListener('childadded',event=>{
    if (event.child.name==='aeroways-'+tile.key) rebuilt++;
  });
  west.install(tile,null);
  east.install(tile,null);
  east.update(east.gate);
  assert.equal(rebuilt,0,'a terrain-wide eviction cannot rebuild the outgoing tile');
  release(east,group);
  for (const [item,n] of observed) assert.equal(n,1,item.type+' release');
  release(west,root);
  release(separate,solo);
}
console.log('PASS shared z14 pavement and terminal ownership before and after mount, eviction and recovery');

if (available) for (const [id,nearby] of [['KELP','KBIF'],['EDTX','EDTY'],['HECW','HESX']]) {
  const f=await directory.get(id), grid=freeGrid(f);
  const a=airportRecord(f,grid), b=airportRecord(await directory.get(nearby),grid);
  const main=new Group(), group=new Group();
  const selected=gameAirfield(main,a.field,[a.airport],grid);
  const neighbour=gameAirfield(group,{...b.field,streamed:true},[b.airport],grid);
  for (const t of tiles(f)) {
    const survey=airportGeometry(gunzipSync(t.bytes),{...t,size:768});
    selected.install(t,survey);
    neighbour.install(t,survey);
  }
  const original=neighbour.taxiPaths();
  const points=p=>p.map(v=>Math.round(v.x*10)+','+Math.round(v.z*10)).join('|');
  const paths=new Set(selected.taxiPaths().map(points));
  const common=original.filter(p=>paths.has(points(p))).length;
  assert.ok(common>0,id+' requires a shared survey');
  main.add(group);
  selected.update(selected.gate);
  neighbour.update(selected.gate);
  assert.equal(neighbour.taxiPaths(),original);
  main.updateMatrixWorld();
  const owners=new Map();
  main.traverseVisible(m=>{
    if (!['taxiways','taxi-markings','aprons','terminals'].includes(m.name)) return;
    let p=m.parent;
    while (p && !p.name.startsWith('aeroways-')) p=p.parent;
    if (!p) return;
    const {index,drawRange,attributes:{position}}=m.geometry;
    const k=m.matrixWorld.elements;
    const point=j=>{
      const i=index.getX(j);
      return Math.round((k[12]+position.getX(i))*100)+','+Math.round((k[14]+position.getZ(i))*100);
    };
    for (let i=0;i<Math.min(drawRange.count,index.count);i+=3) {
      const key=m.name+[point(i),point(i+1),point(i+2)].sort().join('/');
      if (owners.has(key)) assert.equal(owners.get(key),p.parent,id+' duplicated face '+key);
      else owners.set(key,p.parent);
    }
  });
  assert.ok(owners.size>0);
  release(neighbour,group);
  release(selected,main);
  console.log('PASS',id,nearby,common,'shared paths, no double faces in',owners.size,'projected triangles');
}
