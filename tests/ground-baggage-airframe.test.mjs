import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as T from 'three';
import { bindDoors } from '../src/aircraft/a350/doors.js';
import { rampDoors } from '../src/ground/ramp-doors.js';
import { equipment } from '../src/ground/ramp-equipment.js';
import { serviceRoads } from '../src/ground/ramp-traffic.js';
import { airframe } from './ground-airframe.mjs';

const nose={x:0,y:0,z:0,h:0};
const m=new T.Matrix4(), inverse=new T.Matrix4(), tri=new T.Triangle(), box=new T.Box3();
const cartBox=new T.Box3(new T.Vector3(-.81,.7,-1.49),new T.Vector3(.81,2.12,1.49));
const slab=new T.Box3(new T.Vector3(-.5,-.5,-.5),new T.Vector3(.5,.5,.5));
for(const id of ['a350','a320neo','b737'])for(const suffix of id==='a350'?['']:['','.phone']){
  const url=new URL('../assets/aircraft/'+id+'/'+id+suffix+'.glb',import.meta.url);
  if(!existsSync(url)){ console.log('SKIP missing airframe',id+suffix);continue; }
  const model=airframe(url),service=rampDoors(id);
  if(id==='a350')bindDoors(model.root,[model.root.getObjectByName('door_AFT')])(3,{doors:1},true);
  else service.update(model.root,{AFT:1},3);
  model.root.updateMatrixWorld(true);
  const roads=serviceRoads(nose,id), path=roads.approach(nose);
  const [d,x,y]=roads.layout.hold;
  const scene=new T.Group(), gear=equipment(scene,null,id);
  const hardware=scene.getObjectByName('baggage-fittings'),equipmentBoxes=scene.getObjectByName('service-equipment');
  const envelope=new T.Box3();
  for(const name of ['baggage-shell','baggage-fabric','baggage-fittings']){
    const g=scene.getObjectByName(name).geometry;
    g.computeBoundingBox();envelope.union(g.boundingBox);
  }
  // Restrict the broad phase to the live aperture, belt and cart route.
  // Test actual triangles, including the swing panel and wing root.
  const bay=new T.Box3(new T.Vector3(.1,.6,-d-1.6),new T.Vector3(27,y+.9,-d+24));
  const aircraft=[];
  model.root.traverseVisible(o=>{
    if(!o.isMesh || !box.setFromObject(o,true).intersectsBox(bay))return;
    const {index,attributes:{position}}=o.geometry;
    for(let j=0;j<(index||position).count;){
      for(const p of [tri.a,tri.b,tri.c]){
        p.fromBufferAttribute(position,index?index.getX(j):j).applyMatrix4(o.matrixWorld);
        j++;
      }
      box.setFromPoints([tri.a,tri.b,tri.c]);
      if(bay.intersectsBox(box))aircraft.push({bounds:box.clone(),face:tri.clone(),name:o.parent.name});
    }
  });
  assert.ok(aircraft.length>10);
  function clear(unit,pose,label){
    box.copy(unit).applyMatrix4(pose);
    inverse.copy(pose).invert();
    for(const {bounds,face,name} of aircraft){
      if(!box.intersectsBox(bounds))continue;
      tri.copy(face);
      for(const p of [tri.a,tri.b,tri.c])p.applyMatrix4(inverse);
      assert.ok(!unit.intersectsTriangle(tri),[id+suffix,label,'intersects',name].join(' '));
    }
  }
  for(let k=0;k<=160;k++)for(const cart of path.train(k/160).slice(1)){
    m.makeRotationY(-cart.h*Math.PI/180).setPosition(cart.x,.05,cart.z);
    clear(cartBox,m,'five-tier rack '+k);
  }
  const train=path.train(1).map(p=>({...p,y:.05}));
  const tint=new T.Color();
  for(let k=1;k<=240;k++){
    gear.begin();
    gear.train(train,nose,roads.layout.hold,1,{phase:'unloading',count:1,progress:k/240,bags:1});
    gear.finish();
    assert.equal(hardware.count,1);
    hardware.getMatrixAt(0,m);
    clear(envelope,m,'case '+k);
  }
  // A narrow-body bed remains visible throughout deployment. Its seven
  // slats rest on the plate and must fit the clipped corners even when
  // packed under the 737 plug. ground-ramp-doors checks the moving plug.
  if(id!=='a350')for(const closing of [false,true]){
    let previous;
    for(let k=0;k<=60;k++){
      const u=k/60, rollers=[];
      gear.begin();
      gear.train(train,nose,roads.layout.hold,closing?1:.78+.22*u,
        {phase:closing?'disconnect':'docking',progress:1.85*u/15.25});
      gear.finish();
      let plate;
      for(let j=0;j<equipmentBoxes.count;j++){
        equipmentBoxes.getMatrixAt(j,m);
        const a=m.elements;
        if(a[12]>=x-.09 || Math.abs(a[14]+d)>1)continue;
        equipmentBoxes.getColorAt(j,tint);
        clear(slab,m,'bed #'+tint.getHexString()+' at '+u);
        if(tint.getHex()===0x334352)plate=new T.Box3().copy(slab).applyMatrix4(m);
        if(tint.getHex()===0x79838a && Math.abs(a[5]-.044)<.00001)
          rollers.push(new T.Box3().copy(slab).applyMatrix4(m));
      }
      assert.ok(plate);
      assert.equal(rollers.length,7);
      for(const [i,b] of rollers.entries()){
        assert.ok(b.min.x>=plate.min.x && b.max.x<=plate.max.x);
        assert.ok(Math.abs(b.min.y-plate.max.y)<.00001);
        if(i)assert.ok(b.max.x<rollers[i-1].min.x,'slats overlap');
      }
      const span=rollers[0].max.x-rollers.at(-1).max.x;
      if(k===0 || k===60){
        const folded=id==='b737' && k===(closing?60:0);
        assert.ok(Math.abs(span-(folded?.468:.708))<.00001);
      }
      if(k)assert.ok(Math.abs(previous-span)<.0061,'jump on deployment');
      previous=span;
    }
  }
  gear.dispose();service.reset();model.dispose();
  console.log('PASS',id+suffix,'322 loaded cart poses and 240 hold/transfer poses');
}
