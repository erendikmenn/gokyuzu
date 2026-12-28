import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import * as T from 'three';
import { createRamp } from '../src/ground/ramp.js';
import { apronSink } from '../src/ground/ramp-shadows.js';
import { buildGround, LAYERS, SINK } from '../src/world-sf/airports_ground.js';
import { gatePositions } from '../data/world/airfield-gates.js';
import { regionalGrid } from '../src/maps/world/region-grid.js';
import spec from '../src/aircraft/a350/spec.js';
import { loadField } from './ground-field.mjs';
import { loadRegionalTerrain } from './tr-data.mjs';

const child=(parent,name)=>{
  const g=new T.Group();
  g.name=name;parent.add(g);return g;
};

async function check(apt){
  const {fly}=loadRegionalTerrain();
  const [ref,,lon,lat,bx,by]=gatePositions.LTAC;
  assert.equal(ref,'116');
  const grid=regionalGrid(JSON.parse(readFileSync(new URL('../data/tr/region.json',import.meta.url))));
  const mark=grid.position({lon,lat}),back=grid.position({lon:bx,lat:by});
  const stop={...mark,h:Math.atan2(mark.x-back.x,back.z-mark.z)*180/Math.PI,ref};
  // Project the recorded aircraft attitude from the flight frame to
  // the regional grid. The apron triangles keep their original indices.
  const rot=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),(163.83574824-stop.h)*Math.PI/180);
  const flight={
    position:new T.Vector3(-130.7878+123.5746793865,955.083484-951.103,1250.7092-1275.594921583)
      .applyQuaternion(rot).add(new T.Vector3(stop.x,fly(stop.x,stop.z),stop.z)),
    quaternion:rot.multiply(new T.Quaternion(.004198908375704,-.9896110203188033,.030083724009419,.1405253257664)),
  };
  const {attributes:{position:src},index}=apt.ground.children.find(m=>m.name==='apt-apron').geometry;
  const data={'surf.apron.p':src.array.filter((_,i)=>i%3!==1),'surf.apron.i':index.array};
  // As in airport-ground.test, replace the lazy image requests inside
  // this isolated Node test. Only the real geometry and material are used.
  globalThis.createImageBitmap=async()=>({width:1,height:1});
  globalThis.fetch=async()=>new Response(new Uint8Array(1));
  const build=async terrainError=>(await buildGround(apt.meta,data,{terrain:{getHeight:fly},quality:{terrainError}})).group;
  const group=await build(1),coarse=await build(2.5);
  const apron=group.getObjectByName('apt-apron'),sink=apron.material.userData.uniforms.uSink.value;
  assert.ok(Math.abs(sink-.028)<1e-8 && SINK.from>50);
  const scene=new T.Scene(),library=new T.Group();
  for(const name of ['tug','fuel_truck'])child(library,name);
  const terrain=child(scene,'world-terrain'),region=child(terrain,'native-region-tr'),airports=child(region,'airports');
  const other=child(airports,'airport-other'),field=child(airports,'airport-LTAC');
  other.position.x=40000;other.add(coarse);
  const world={getGroundHeight:fly,terrain:{fields:[{regional:'tr',gate:{...stop,id:ref,stop}}]}};
  const ramp=createRamp({scene,world,loader:{loadGLTF:async()=>({scene:library})},spec},stop);
  await ramp.ready;
  const bay=scene.getObjectByName('ground-ops').children[0];
  const correction=apronSink(bay,LAYERS.apron.off);
  assert.equal(correction(),0,'ignore another visible airport');
  field.add(group);
  assert.equal(correction(),sink,'late regional pavement');
  assert.equal(apronSink(bay,LAYERS.apron.near)(),0,'never lower an already fitted datum twice');
  const draw=t=>{
    ramp.update({guide:{p:stop},...t},flight);
    scene.updateMatrixWorld(true);
  };
  // Vertical ray against buildGround's actual triangles, including the
  // close-view material displacement. Independent from the ramp's sampler.
  const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0));
  function gap(v){
    ray.ray.origin.set(v.x,1000,v.z);
    const [hit]=ray.intersectObject(apron,false);
    assert.ok(hit,'over measured concrete');
    return v.y-hit.point.y+sink;
  }
  draw({phase:'push',tug:1});
  const tug=scene.getObjectByName('tug'),wheels=tug.getObjectByName('tug-close').children[1];
  const rubber=wheels.geometry.attributes.position,v=new T.Vector3(),m=new T.Matrix4(),gaps=[];
  for(let i=0;i<4;i++){
    wheels.getMatrixAt(i,m);m.premultiply(wheels.matrixWorld);
    let low=Infinity;
    for(let j=0;j<rubber.count;j++){
      v.fromBufferAttribute(rubber,j).applyMatrix4(m);
      if(v.y<m.elements[13]-.51)low=Math.min(low,gap(v));
    }
    assert.ok(Math.abs(low)<.005,'visible tread gap '+low);
    gaps.push((low*1000).toFixed(2));
  }
  draw({phase:'refuel',tanker:1});
  const hose=scene.getObjectByName('refuelling-hose'),jacket=hose.geometry.attributes.position;
  let high=0;
  for(let i=17;i<=30;i++){
    let low=Infinity;
    for(let j=0;j<12;j++){
      v.fromBufferAttribute(jacket,12*i+j).applyMatrix4(hose.matrixWorld);
      low=Math.min(low,gap(v));
    }
    assert.ok(low>=0 && low<.006,'visible jacket gap '+low);
    high=Math.max(high,low);
  }
  const y=tug.position.y;
  region.visible=false;
  draw({phase:'refuel',tanker:.99});
  assert.ok(Math.abs(tug.position.y-y-sink)<1e-6,'unloaded region releases stationary wheels');
  region.visible=true;
  field.remove(group);field.add(coarse);
  assert.equal(correction(),0,'coarser survey has no near displacement');
  ramp.dispose();
  for(const layer of [coarse,group])layer.traverse(o=>{
    if(o.isMesh){o.geometry.dispose();o.material.dispose();}
  });
  console.log('PASS LTAC 116 close concrete, tyre gaps (mm)',gaps,'max seated hose gap (mm)',(1000*high).toFixed(2));
}
const local=p=>existsSync(new URL('../assets/'+p,import.meta.url));
const field=loadField('tr','LTAC');
if(field && local('tr/terrain/index.bin') && local('ist/terrain/index.json'))await check(field.apt);
else console.log('SKIP LTAC 116 native apron and terrain');
