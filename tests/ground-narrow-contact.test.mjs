// Unlike the A350, these models don't define service_* nodes. Intersect
// the actual equipment with their exterior Draco triangles on both LODs.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { Color, Matrix4, Quaternion, Ray, Vector3 } from 'three';
import { glbJson, nodePositions } from '../tools/assets/lib/glb-contacts.mjs';
import { airportFiles } from '../src/world-sf/airports_ground.js';
import airbus from '../src/aircraft/a320neo/spec.js';
import boeing from '../src/aircraft/b737/spec.js';
import { groundGame } from './ground-game.mjs';
import { loadProps } from './ground-vehicles.mjs';

const models=new URL('../assets/aircraft/',import.meta.url);
const vehicles=new URL('../'+airportFiles.props,import.meta.url);
const read=name=>readFileSync(new URL(import.meta.resolve('three/addons/libs/draco/gltf/'+name)));

// Return the stair landing lip, upper conveyor axle and top of the
// hose fitting in aircraft coordinates, including the actual parked pitch.
async function equipmentPoints(spec,loader) {
  const g=groundGame('LTFM',{spec,loader});
  const {f,scene,press,until,ops}=g;
  assert.ok(g.request());
  await ops.prepareBay();
  press('next');until('connect');press('next');until('unload');
  assert.equal(ops.active.access,'stairs');
  function pick(name,tint,tip){
    const batch=scene.getObjectByName(name),m=new Matrix4(),c=new Color(),points=[];
    batch.updateWorldMatrix(true,false);
    const inverse=f.quaternion.clone().invert();
    for(let i=0;i<batch.count;i++){
      batch.getColorAt(i,c);
      if(c.getHex()!==tint)continue;
      batch.getMatrixAt(i,m);
      m.premultiply(batch.matrixWorld);
      points.push(tip.clone().applyMatrix4(m).sub(f.position).applyQuaternion(inverse));
    }
    assert.ok(points.length);
    return points.sort((a,b)=>b.y-a.y)[0];
  }
  const door=pick('service-equipment',0x212832,new Vector3(0,.5,.5));
  const hold=pick('hoses-and-hitches',0x79838a,new Vector3());
  press('next');until('empty');press('next');until('refuel',()=>ops.active.tanker===1);
  const fuel=pick('hoses-and-hitches',0x303641,new Vector3(0,0,.5));
  g.dispose();
  return {door,hold,fuel};
}

function measure(draco,decoder,bytes,json,node,queries){
  const transform=new Matrix4();
  for(let n=node;n;n=json.nodes.find(p=>p.children?.includes(json.nodes.indexOf(n)))){
    const local=n.matrix ? new Matrix4().fromArray(n.matrix) : new Matrix4().compose(
      new Vector3(...(n.translation||[0,0,0])),new Quaternion(...(n.rotation||[0,0,0,1])),
      new Vector3(...(n.scale||[1,1,1])));
    transform.premultiply(local);
  }
  const p=json.meshes[node.mesh].primitives[0],ext=p.extensions.KHR_draco_mesh_compression;
  const view=json.bufferViews[ext.bufferView],start=28+bytes.readUInt32LE(12)+(view.byteOffset||0);
  const mesh=new draco.Mesh(),v=new draco.DracoFloat32Array(),face=new draco.DracoInt32Array();
  assert.ok(decoder.DecodeArrayToMesh(bytes.subarray(start,start+view.byteLength),view.byteLength,mesh).ok());
  const attr=decoder.GetAttributeByUniqueId(mesh,ext.attributes.POSITION);
  assert.ok(decoder.GetAttributeFloatForAllPoints(mesh,attr,v));
  const points=Array.from({length:v.size()/3},(_,i)=>
    new Vector3(v.GetValue(i*3),v.GetValue(i*3+1),v.GetValue(i*3+2)).applyMatrix4(transform));
  const hit=new Vector3();
  for(let i=0;i<mesh.num_faces();i++){
    decoder.GetFaceFromMesh(mesh,i,face);
    const a=points[face.GetValue(0)],b=points[face.GetValue(1)],c=points[face.GetValue(2)];
    for(const q of queries)if(q.ray.intersectTriangle(a,b,c,false,hit))q.gap=Math.min(q.gap,hit.distanceTo(q.tip));
  }
  for(const obj of [v,face,mesh])draco.destroy(obj);
}

if(!existsSync(vehicles))console.log('SKIP external apron vehicles unavailable');
else {
  const scene=await loadProps(vehicles);
  const init=runInNewContext(read('draco_wasm_wrapper.js')+';DracoDecoderModule',{TextDecoder});
  const draco=await init({wasmBinary:read('draco_decoder.wasm')});
  const decoder=new draco.Decoder(),errors=[];
  for(const spec of [airbus,boeing]){
    const {id}=spec;
    const {door,hold,fuel}=await equipmentPoints(spec,{loadGLTF:async()=>({scene})});
    for(const variant of ['','.phone']){
      const file=new URL(id+'/'+id+variant+'.glb',models);
      if(!existsSync(file)){console.log('SKIP',id+variant);continue;}
      const bytes=readFileSync(file),json=glbJson(bytes),nose=nodePositions(json).contact_nose;
      const check=(key,tip,x,y)=>({key,tip,gap:Infinity,
        ray:new Ray(tip.clone().addScaledVector(new Vector3(x,y,0),-2),new Vector3(x,y,0))});
      const fuselage=[check('stairs',door,1,0),check('belt',hold,-1,0)],wing=[check('fuel',fuel,0,1)];
      measure(draco,decoder,bytes,json,json.nodes.find(n=>n.name==='fuselage'),fuselage);
      measure(draco,decoder,bytes,json,json.nodes.find(n=>n.name===(id==='b737'?'wings':'wing_R')),wing);
      // Fuel cap painted at span 12.8 m and 35% chord in b737/textures.py.
      if(id==='b737' && Math.hypot(fuel.x-12.8,fuel.z-nose[2]-17.883)>.06)errors.push(id+' fuel cap');
      for(const {key,gap} of [...fuselage,...wing]){
        if(gap>.04)errors.push(id+variant+' '+key+' '+gap.toFixed(3));
      }
      console.log(id+variant,'stairs, belt, fuel (m)',...[...fuselage,...wing].map(q=>q.gap.toFixed(3)));
    }
  }
  draco.destroy(decoder);
  assert.deepEqual(errors,[]);
  console.log('PASS narrow-body stairs, belt and fuel fitting reach the aircraft exterior');
}
