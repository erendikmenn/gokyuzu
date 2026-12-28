import assert from 'node:assert/strict';
import * as T from 'three';
import { transferSeconds } from '../src/ground/gate-load.js';
import { baggageRun } from '../src/ground/baggage-transfer.js';
import { nearFleet } from '../src/ground/ramp-fleet.js';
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
const cart=nearFleet('baggage_cart',[1.6,.22,.16,[1.1,-1.1]]);
const rack=cart.group.children[0], down=new T.Vector3(0,-1,0), ray=new T.Raycaster();
const worldToCart=new T.Matrix4(), p=new T.Vector3();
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
    assert.ok(trim.count<=count);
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
    let previous=phase==='unloading'?0:60;
    for(let k=0;k<=100;k++){
      const n=draw(phase,k/100,phase==='loading' ? .6*k : 60-.6*k);
      assert.ok(phase==='unloading' ? n>=previous : n<=previous);
      previous=n;
    }
    if(phase==='unloading') {
      assert.equal(previous,60);
      assert.equal(draw('empty',0,0),60);
      // Resolve the actual underside against both cantilevered runners.
      // Include the lowest slats and the uppermost shelves of each dolly.
      const seats=new Set();
      for(let i=0;i<60;i++){
        trim.getMatrixAt(i,matrix);
        const c=vehicles.slice(1).find(q=>Math.hypot(q.x-matrix.elements[12],q.z-matrix.elements[14])<1.5);
        assert.ok(c);
        worldToCart.makeRotationY(-c.h*Math.PI/180).setPosition(c.x,c.y,c.z).invert();
        p.setFromMatrixPosition(matrix).applyMatrix4(worldToCart);
        assert.ok(Math.abs(p.x-.354)<.0001);
        seats.add([vehicles.indexOf(c),p.y.toFixed(3),p.z.toFixed(3)].join('/'));
        for(const d of [-.14,.14])for(const x of [-.205,.205]){
          ray.set(new T.Vector3(p.x+x,p.y+.01,p.z+d),down);
          const hit=ray.intersectObject(rack,false)[0];
          assert.ok(hit && Math.abs(hit.distance-.01)<.0001,'both runners touch the case');
        }
      }
      assert.equal(seats.size,60);
    } else assert.equal(previous,0);
  }
  assert.equal(draw('unload',0,30),30);
  assert.equal(draw('unloading',0,30),30,'resume partial unloading');
  assert.equal(draw('unloading',1,0),60);
  for(let count=0;count<=60;count++){
    assert.equal(draw('load',0,0,count),count);
    assert.equal(draw('loading',0,0,count),count);
    assert.equal(draw('loading',1,count,count),0);
    assert.equal(draw('unload',0,count,count),0);
    assert.equal(draw('unloading',0,count,count),0);
    assert.equal(draw('unloading',1,0,count),count);
  }
  assert.equal(draw('loading',.5,0,1),1);
  assert.equal(draw('loading',1,1,1),0);
}
// Replay only the submitted BufferAttribute ranges on a CPU mirror. A
// culled batch can skip several frames, including a shrinking prefix.
// Every rendered matrix must still match its current full-buffer value.
{
  const nose={x:0,y:0,z:0,h:0}, roads=serviceRoads(nose,'a350');
  const vehicles=roads.approach(nose).train(1).map(p=>({...p,y:0}));
  const run=baggageRun('a350',60), steps=60*run.duration;
  const mirror=batches.map(m=>new Float32Array(m.instanceMatrix.array.length));
  for(const m of batches)m.instanceMatrix.clearUpdateRanges();
  let changed=0,full=0;
  function update(phase,bags,transfer){
    gear.begin();
    gear.train(vehicles,nose,roads.layout.hold,1,{phase,bags,count:60,transfer});
    gear.finish();
  }
  function flush(frame){
    for(const [index,m] of batches.entries()){
      if(!m.visible || (index===2 && frame>steps*.31 && frame<steps*.47))continue;
      const a=m.instanceMatrix, copy=mirror[index], length=m.count*16;
      assert.ok(a.updateRanges.length<=1);
      for(const {start,count} of a.updateRanges){
        assert.ok(start>=0 && count>0 && start+count<=a.array.length);
        copy.set(a.array.subarray(start,start+count),start);
        changed+=count;
      }
      a.clearUpdateRanges();
      full+=length;
      for(let i=0;i<length;i++)if(copy[i]!==a.array[i])assert.fail('stale '+m.name+' matrix '+i);
    }
  }
  update('empty',0);
  flush(0);
  const versions=batches.map(m=>m.instanceMatrix.version);
  update('load',0);
  assert.deepEqual(batches.map(m=>m.instanceMatrix.version),versions,'stationary racks require no upload');
  for(const loading of [true,false])for(let n=0;n<=steps;n++){
    update(loading?'loading':'unloading',run.seek(loading,n/steps),run);
    flush(n);
  }
  assert.ok(changed<full*.3,'limit updates to the moving end of the stream');
  console.log('PASS baggage matrix update ranges',changed*4,'of',full*4,'bytes, including fittings LOD re-entry');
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
  const bounds=Array.from({length:60},()=>new T.Box3());
  equipmentBoxes.geometry.computeBoundingBox();
  function clear(box,other,label){
    if(!box.intersectsBox(other))return;
    overlap.copy(box).intersect(other).getSize(delta);
    assert.ok(Math.min(delta.x,delta.y,delta.z)<.0001,id+' '+label+' crosses a case');
  }
  const [d,x]=roads.layout.hold, lane=train[1].x-.375;
  for(const phase of ['unloading','loading']){
    const previous=[], crossed=new Set(), belted=new Set();
    const lifted=new Set(), transfer=baggageRun(id,60);
    const steps=transferSeconds(60)*200;
    let trays=0,peakStep=0;
    for(let step=0;step<=steps;step++){
      const progress=step/steps;
      const bags=transfer.seek(phase==='loading',progress);
      loader.begin();
      loader.train(train,nose,roads.layout.hold,1,{phase,progress,count:60,bags,transfer});
      loader.finish();
      for(let i=0;i<hardware.count;i++){
        hardware.getMatrixAt(i,matrix);
        bounds[i].copy(envelope).applyMatrix4(matrix);
        for(let j=0;j<i;j++)if(bounds[i].intersectsBox(bounds[j]))clear(bounds[i],bounds[j],'case '+i+' vs '+j+' step '+step);
        const p=new T.Vector3().setFromMatrixPosition(matrix);
        if(previous[i]){
          const move=previous[i].distanceTo(p);
          peakStep=Math.max(peakStep,move);
          assert.ok(move<.02,id+' discontinuous case '+i+' at '+step+' delta '+move);
        }
        if(p.x<x+.15 && Math.abs(p.z+d)<.01)belted.add(i);
        if(Math.abs(p.z+d-1.92)<.23){
          assert.ok(Math.abs(p.x-lane)<.01 && Math.abs(p.y-.834)<.01);
          crossed.add(i);
        }
        previous[i]=p;
      }
      // Every tine, its actuator and its high-visibility end must
      // clear all cases, even during the empty return below a shelf.
      for(let j=0;j<equipmentBoxes.count;j++){
        equipmentBoxes.getMatrixAt(j,matrix);
        if(Math.abs(matrix.elements[5]-.02)>.0001 || Math.abs(matrix.elements[10]-.036)>.0001)continue;
        const shoulder=matrix.elements[12]+matrix.elements[0]*.5, top=matrix.elements[13];
        equipmentBoxes.getMatrixAt(j+1,matrix);
        assert.ok(Math.abs(shoulder-matrix.elements[12]+matrix.elements[0]*.5)<.00001);
        assert.equal(top,matrix.elements[13],'tine and end cap form a level, non-overlapping support');
        trays++;
        for(const k of [j-2,j-1,j,j+1]){
          equipmentBoxes.getMatrixAt(k,matrix);
          assert.ok(matrix.determinant()>0,'non-degenerate fork');
          tray.copy(equipmentBoxes.geometry.boundingBox).applyMatrix4(matrix);
          for(let i=0;i<hardware.count;i++){
            if(tray.intersectsBox(bounds[i]))clear(tray,bounds[i],'tray '+k+' vs '+i+' step '+step);
            if(k===j && Math.abs(tray.max.y-bounds[i].min.y)<.0001 &&
                tray.max.y>.84 && tray.min.z>bounds[i].min.z && tray.max.z<bounds[i].max.z &&
                tray.max.x>bounds[i].min.x && tray.min.x<bounds[i].max.x)lifted.add(i);
          }
        }
      }
    }
    assert.equal(belted.size,60);
    assert.equal(crossed.size,30);
    assert.equal(lifted.size,60);
    assert.ok(trays>10000);
    console.log('PASS',id,phase,steps,'steps, max movement',peakStep.toFixed(5),'m,',trays,'tines');
  }
  loader.dispose();
}
cart.dispose();
assert.ok(peak<=60*250 && peak<18000);
for(const m of [hard,soft])assert.ok((m.geometry.index.count+trim.geometry.index.count)/3<=250);
gear.dispose();
assert.equal(scene.children.length,0);
console.log('PASS three aircraft, paired fittings, stack contact, 3 instanced draws, peak',peak,'triangles');
