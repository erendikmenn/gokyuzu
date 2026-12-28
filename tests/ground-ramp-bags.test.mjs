import assert from 'node:assert/strict';
import * as T from 'three';
import { equipment } from '../src/ground/ramp-equipment.js';
import { serviceRoads } from '../src/ground/ramp-traffic.js';

const scene = new T.Scene();
const gear = equipment(scene);
const batches = ['baggage-shell','baggage-fabric','baggage-fittings'].map(name=>scene.getObjectByName(name));
const [hard,soft,trim] = batches;
const shellColors=[hard.instanceColor,soft.instanceColor];
assert.ok(shellColors.every(c=>c?.isInstancedBufferAttribute));
assert.ok(!trim.instanceColor && batches.every(m=>!m.visible && !m.count));
const matrix = new T.Matrix4();
let peak=0;
for(const m of batches) {
  assert.ok(m.isInstancedMesh && m.castShadow && m.receiveShadow);
  for(const a of Object.values(m.geometry.attributes)) assert.ok(a.array.every(Number.isFinite));
}
for(const id of ['a350','a320neo','b737']) {
  const nose={x:37,y:2,z:95,h:117};
  const roads=serviceRoads(nose,id);
  const vehicles=roads.approach(nose).train(1).map(p=>({...p,y:nose.y}));
  function draw(phase,progress,bags,count=60) {
    gear.begin();
    gear.train(vehicles,nose,roads.layout.hold,1,{phase,progress,bags,count});
    gear.finish();
    assert.equal(hard.count+soft.count,trim.count);
    assert.equal(hard.instanceColor,shellColors[0]);
    assert.equal(soft.instanceColor,shellColors[1]);
    assert.ok(trim.count<=Math.min(count,16));
    const physical=new Set();
    let triangles=0;
    for(const m of batches) {
      assert.ok(m.count<=m.instanceMatrix.count);
      assert.equal(m.visible,!!m.count);
      triangles+=m.count*m.geometry.index.count/3;
      for(let i=0;i<m.count;i++) {
        m.getMatrixAt(i,matrix);
        assert.ok(matrix.elements.every(Number.isFinite) && matrix.determinant()>0);
        const key=matrix.elements.join(',');
        if(m!==trim) physical.add(key);
        else assert.ok(physical.delete(key),'each set of wheels and handles has exactly one shell');
      }
    }
    assert.equal(physical.size,0);
    peak=Math.max(peak,triangles);
    return trim.count;
  }
  assert.equal(draw('unload',0,60),0);
  for (const phase of ['unloading','loading']) {
    let previous=phase==='unloading'?0:16;
    for(let k=0;k<=100;k++){
      const n=draw(phase,k/100,phase==='loading' ? .6*k : 60-.6*k);
      assert.ok(phase==='unloading' ? n>=previous : n<=previous);
      previous=n;
    }
    if(phase==='unloading') {
      assert.equal(previous,16);
      assert.equal(draw('empty',0,0),16);
      const bottom=[];
      for(let i=0;i<16;i++){
        trim.getMatrixAt(i,matrix);
        const y=matrix.elements[13];
        if(i%8<4){
          assert.ok(Math.abs(y-nose.y-.731)<.001,'rests on slatted trolley floor');
          bottom[i]=y+matrix.elements[5]*.312;
        } else assert.ok(Math.abs(y-bottom[i-4])<.001,'stack height follows case size');
      }
    } else assert.equal(previous,0);
  }
  assert.equal(draw('unload',0,30),8);
  assert.equal(draw('unloading',0,30),8,'resume partial unloading');
  assert.equal(draw('unloading',1,0),16);
  assert.equal(draw('loading',0,0,0),0);
  assert.equal(draw('loading',.5,0,1),1);
  assert.equal(draw('loading',1,1,1),0);
}
// Cross the convex crest in both directions. The case starts on the
// inboard rollers, stays outside the rear liner, and clears the final shaft.
{
  const bay=new T.Scene(), feeder=equipment(bay,undefined,'a350');
  const nose={x:0,y:0,z:0,h:0}, roads=serviceRoads(nose,'a350');
  const train=roads.approach(nose).train(1).map(p=>({...p,y:0}));
  const hold=roads.layout.hold, fittings=bay.getObjectByName('baggage-fittings');
  const point=new T.Vector3(), vertices=fittings.geometry.attributes.position;
  const centre=new T.Vector3(), direction=new T.Vector3();
  for(const phase of ['unloading','loading']) for(let k=1;k<=120;k++) {
    const progress=phase==='unloading'?k/1000:1-k/1000;
    feeder.begin();
    feeder.train(train,nose,hold,1,{phase,progress,bags:1-k/1000,count:1});
    feeder.finish();
    assert.equal(fittings.count,1);
    fittings.getMatrixAt(0,matrix);
    centre.setFromMatrixPosition(matrix);
    direction.setFromMatrixColumn(matrix,2);
    if(k===1) {
      assert.ok(centre.x<hold[1]-.3 && Math.abs(centre.y-hold[2]-.107)<.002);
      for(let i=0;i<vertices.count;i++)
        assert.ok(point.fromBufferAttribute(vertices,i).applyMatrix4(matrix).x>hold[1]-.73);
    }
    const u=(hold[1]-centre.x)/direction.x;
    if(Math.abs(u)<.28)
      assert.ok(Math.abs(centre.y+u*direction.y-hold[2]-.107)<.002,'case rests on the crest');
  }
  feeder.dispose();
  assert.equal(bay.children.length,0);
}
// Track physical identities all the way across the inter-cart bridge.
// At 200 samples/s there must be no jump at either end of the feed.
for(const id of ['a350','a320neo','b737']) {
  const root=new T.Group(), loader=equipment(root,undefined,id);
  const nose={x:0,y:0,z:0,h:0}, roads=serviceRoads(nose,id);
  const train=roads.approach(nose).train(1).map(q=>({...q,y:0}));
  const hardware=root.getObjectByName('baggage-fittings');
  const equipmentBoxes=root.getObjectByName('service-equipment');
  const envelope=new T.Box3(), tray=new T.Box3(), overlap=new T.Box3(), delta=new T.Vector3();
  for(const name of ['baggage-fittings','baggage-shell','baggage-fabric']){
    const {geometry}=root.getObjectByName(name);
    geometry.computeBoundingBox();
    envelope.union(geometry.boundingBox);
  }
  const bounds=Array.from({length:16},()=>new T.Box3());
  equipmentBoxes.geometry.computeBoundingBox();
  function clear(box,other,label){
    if(!box.intersectsBox(other))return;
    overlap.copy(box).intersect(other).getSize(delta);
    assert.ok(Math.min(delta.x,delta.y,delta.z)<.0001,id+' '+label+' crosses a case');
  }
  const [d,x]=roads.layout.hold, lane=train[1].x-.375;
  for(const phase of ['unloading','loading']){
    const previous=[], crossed=new Set(), belted=new Set();
    let trays=0;
    for(let step=0;step<=1000;step++){
      loader.begin();
      loader.train(train,nose,roads.layout.hold,1,{phase,progress:step/1000,count:60,bags:phase==='loading'?0:60});
      loader.finish();
      for(let i=0;i<hardware.count;i++){
        hardware.getMatrixAt(i,matrix);
        bounds[i].copy(envelope).applyMatrix4(matrix);
        for(let j=0;j<i;j++)clear(bounds[i],bounds[j],'case');
        const p=new T.Vector3().setFromMatrixPosition(matrix);
        if(previous[i])assert.ok(previous[i].distanceTo(p)<.066,id+' discontinuous case '+i);
        if(p.x<x+.15 && Math.abs(p.z+d)<.01)belted.add(i);
        if(Math.abs(p.z+d-1.92)<.23){
          assert.ok(Math.abs(p.x-lane)<.01 && Math.abs(p.y-.834)<.01);
          crossed.add(i);
        }
        previous[i]=p;
      }
      // At zero heading identify each transverse lifting tray by its
      // footprint. It and the ram immediately below must clear both tiers.
      for(let j=0;j<equipmentBoxes.count;j++){
        equipmentBoxes.getMatrixAt(j,matrix);
        if(Math.abs(matrix.elements[0]-.48)>.0001 || Math.abs(matrix.elements[5]-.026)>.0001)continue;
        trays++;
        for(const k of [j,j+1]){
          equipmentBoxes.getMatrixAt(k,matrix);
          tray.copy(equipmentBoxes.geometry.boundingBox).applyMatrix4(matrix);
          for(let i=0;i<hardware.count;i++)clear(tray,bounds[i],'tray');
        }
      }
    }
    assert.equal(belted.size,16);
    assert.equal(crossed.size,8);
    assert.ok(trays>100);
  }
  loader.dispose();
}
assert.ok(peak<18000);
gear.dispose();
assert.equal(scene.children.length,0);
console.log('PASS three aircraft, paired fittings, stack contact, 3 instanced draws, peak',peak,'triangles');
