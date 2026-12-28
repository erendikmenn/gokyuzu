import assert from 'node:assert/strict';
import * as T from 'three';
import { existsSync, readFileSync } from 'node:fs';
import { glbJson } from '../tools/assets/lib/glb-contacts.mjs';
import { baggageRun } from '../src/ground/baggage-transfer.js';
import { createRamp } from '../src/ground/ramp.js';
import { station } from '../src/ground/ramp-traffic.js';
import { airportFiles } from '../src/world-sf/airports_ground.js';
import { loadProps } from './ground-vehicles.mjs';

const file=new URL('../'+airportFiles.props,import.meta.url);
const far=new Map();
let source;
const loader={loadGLTF:async()=>({scene:source})};
// loadProps decodes the attributes used by the wheel rig, not the index.
// Read the actual index counts for the distant, compressed meshes.
async function readFleet(){
  source=await loadProps(file);
  const doc=glbJson(readFileSync(file));
  source.traverse(o=>{
    if(!o.isMesh)return;
    const node=doc.nodes.find(n=>n.name===o.name);
    const parts=doc.meshes[node.mesh].primitives;
    assert.equal(parts.length,1);
    far.set(o.name,doc.accessors[parts[0].indices].count/3);
  });
  assert.equal(far.size,5);
}

// Exercise both painted vehicles, including placards normally omitted in Node.
const canvas={getContext:()=>({fillRect(){},fillText(){}})};
const camera=new T.PerspectiveCamera(57,1360/768,.5,6000);
function cost(scene,eye){
  camera.position.set(eye.x,5,eye.z);
  camera.updateMatrixWorld();
  scene.traverse(o=>{if(o.isLOD)o.update(camera);});
  let draws=0,casters=0,triangles=0,shadows=0;
  scene.traverseVisible(o=>{
    if(!o.isMesh)return;
    assert.ok(o.material.isMaterial);
    assert.ok(!o.material.transparent || o.material.side!==T.DoubleSide || o.material.forceSinglePass);
    const g=o.geometry;
    if(o.isInstancedMesh)assert.ok(o.count>0 && o.count<=o.instanceMatrix.count,o.name);
    const n=(far.get(o.name)??(g.index?.count??g.attributes.position.count)/3)*
      (o.isInstancedMesh?o.count:1);
    assert.ok(Number.isInteger(n) && n>0,o.name);
    draws++;
    triangles+=n;
    if(o.castShadow){casters++;shadows+=n;}
  });
  return [draws,casters,triangles,shadows];
}
function* sequence(stop,id){
  const dock={dock:1,carts:1};
  function* moving(phase){
    const transfer=baggageRun(id,60), loading=phase==='loading';
    for(let i=0;i<=100;i++){
      const bags=transfer.seek(loading,i/100);
      yield {phase,...dock,progress:(loading?bags:60-bags)/60,bags,transfer};
    }
  }
  yield {phase:'taxi',guide:{p:stop,left:10}};
  yield {phase:'connect'};
  for(let i=1;i<=32;i++)yield {phase:'docking',dock:i/32,carts:i/32,bags:60};
  yield {phase:'unload',...dock,bags:60};
  yield* moving('unloading');
  yield {phase:'empty',...dock};
  for(let i=0;i<=192;i++)yield {phase:'refuel',...dock,tanker:1-Math.abs(96-i)/96,fuelTarget:30000};
  yield {phase:'load',...dock};
  yield* moving('loading');
  yield {phase:'loaded',...dock,bags:60};
  for(let i=0;i<=32;i++)yield {phase:'disconnect',...dock,progress:3.25*i/32/15.25,bags:60};
  for(let i=31;i>=0;i--)yield {phase:'disconnect',dock:i/32,carts:i/32,progress:1-12*i/32/15.25,bags:60};
  for(let i=0;i<=64;i++)yield {phase:'hook',tug:i/64,bags:60};
  yield {phase:'push',tug:1,bags:60};
  const p=station(stop,-39,7,49);
  for(const angle of [-.87,0,.73])yield {phase:'towing',tug:1,guide:{p},towAngle:angle,bags:60};
  for(let i=64;i>=0;i--)yield {phase:'unhook',tug:i/64,guide:{p},bags:60};
}

// Baseline at 29dfbb25 in the same sequence. Count the complete set of
// level-selected meshes before frustum culling. One material and one pass
// per mesh. Columns are draws, casters, triangles and casting triangles.
const limits={
  bridge:{
    refuel:[[29,22,81490,78492],[15,13,28208,27880]],
    bags:  [[28,21,79102,76248],[14,12,25820,25636]],
    dock:  [[25,18,61926,59072],[11, 9, 8644, 8460]],
    tow:   [[25,18,58850,56016],[11, 9, 5568, 5404]],
  },
  stairs:{
    refuel:[[32,24,90076,86600],[16,14,28160,27852]],
    bags:  [[31,23,87688,84356],[15,13,25772,25608]],
    dock:  [[28,20,70512,67180],[12,10, 8596, 8432]],
    tow:   [[28,20,69472,66140],[12,10, 7556, 7392]],
  },
};
const peak=(a,b)=>b.map((v,i)=>Math.max(a?.[i]||0,v));
async function exercise(id,mode){
  const spec=(await import('../src/aircraft/'+id+'/spec.js')).default;
  const maxima=[];
  for(const location of ['local','tr','world']){
    const stop={x:location==='world'?-9317826.52:-123.47,z:location==='world'?4168205.07:326.4,h:286,ref:'25'};
    const gate={...stop,id:stop.ref,stop};
    const world={getGroundHeight:()=>1.25};
    if(location==='local')world.layers=[{airports:[{meta:{origin:[stop.x,stop.z],fitted:true}}]}];
    else world.terrain={fields:[{regional:location==='tr'?'tr':null,gate}]};
    const scene=new T.Scene(), cab=mode==='bridge'?{...station(stop,.142,-11.378),floor:4.9}:null;
    const ramp=createRamp({scene,world,spec,loader},stop,cab);
    await ramp.ready;
    const eyes=[station(stop,-12,7),station(stop,-320,20)];
    const near=scene.getObjectByName('coupler-lift'),low=scene.getObjectByName('coupler-lift-far');
    const lamps=scene.getObjectByName('apron-work-lights');
    assert.equal(scene.getObjectsByProperty('name','service-placards').length,2);
    scene.traverse(o=>assert.ok(!o.isLight));
    for(const step of sequence(stop,id)){
      ramp.update({guide:{p:stop},count:60,bags:0,...step},{fuel:22500});
      scene.updateMatrixWorld(true);
      assert.ok(near.matrixWorld.equals(low.matrixWorld));
      assert.ok(lamps.count<=4);
      if(step.tanker===1){
        assert.equal(lamps.count,4);
        assert.ok(scene.getObjectByName('refuelling-hose').visible);
        assert.equal(scene.getObjectByName('baggage-shell').count+scene.getObjectByName('baggage-fabric').count,60);
      }
      const stage=step.phase==='refuel'?'refuel':step.tug!==undefined?'tow':
        ['docking','unload','loaded','disconnect'].includes(step.phase)?'dock':'bags';
      for(const [i,eye] of eyes.entries()){
        const totals=cost(scene,eye), cap=limits[mode][stage][i];
        assert.equal(near.visible,!i);
        assert.equal(low.visible,!!i);
        assert.ok(totals.every((v,j)=>v<=cap[j]),[id,mode,location,step.phase,i,totals,'cap',cap].join(' '));
        maxima[i]=peak(maxima[i],totals);
      }
    }
    ramp.dispose();
    assert.equal(scene.children.length,0);
  }
  console.log('PASS stand budgets',id,mode,'close',maxima[0],'far',maxima[1]);
}

if(existsSync(file)){
  await readFleet();
  const previous=globalThis.document;
  try{
    globalThis.document={createElement:()=>canvas};
    for(const id of ['a350','a320neo','b737'])for(const mode of ['bridge','stairs'])await exercise(id,mode);
  }finally{
    if(previous===undefined)delete globalThis.document;
    else globalThis.document=previous;
  }
}else console.log('SKIP full fleet budget, missing '+airportFiles.props);
