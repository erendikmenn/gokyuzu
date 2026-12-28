import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as T from 'three';
import { equipment } from '../src/ground/ramp-equipment.js';
import { serviceRoads } from '../src/ground/ramp-traffic.js';
import { createRig } from '../src/aircraft/a350/model.js';
import { airframe } from './ground-airframe.mjs';

// Box separation is a conservative lower bound on the distance between
// triangle interiors, even across the spaces between vertices. Include the
// whole rubber jacket. The dry-break fitting intentionally touches the wing.
function separation(a,b) {
  return Math.hypot(...['x','y','z'].map(k=>Math.max(0,a.min[k]-b.max[k],b.min[k]-a.max[k])));
}
function clearance(model,hose,segments) {
  const min={body:Infinity,engine:Infinity,wing:Infinity};
  const a=new T.Vector3(), b=a.clone(), c=a.clone(), box=new T.Box3();
  for(const part of model.tris){
    const {index,attributes:{position}}=part.geometry, name=part.parent.name;
    const read=(p,i)=>p.fromBufferAttribute(position,index.getX(i)).applyMatrix4(part.matrixWorld);
    for(let i=0;i<index.count;i+=3){
      box.makeEmpty().expandByPoint(read(a,i)).expandByPoint(read(b,i+1)).expandByPoint(read(c,i+2));
      // The A350 has a single airframe primitive containing part of the
      // cowling. Include that whole region as well as the named nacelle,
      // fan, reverser and exhaust parts. Every triangle is tested.
      const engine=/^(nacelle|engine|fan_|reverser)/.test(name) ||
        name==='airframe' && box.max.x>model.engine-2.1 && box.min.x<model.engine+2.1 &&
        box.max.z>15 && box.min.z<24 && box.min.y<4.9;
      const key=engine?'engine':name==='fuselage'||box.max.x<3.2?'body':'wing';
      const gap=separation(box,hose);
      if(gap>=min[key])continue;
      // A dropped flap can approach the large box at the opposite end
      // from the raised nozzle. Refine with 48 segment boxes per payout interval.
      if(gap<.4) {
        for(const segment of segments)min[key]=Math.min(min[key],separation(box,segment));
      } else min[key]=gap;
    }
  }
  return min;
}

for(const id of ['a350','a320neo','b737']){
  const root=new T.Group(), gear=equipment(root,null,id), nose={x:0,y:0,z:0,h:0};
  const roads=serviceRoads(nose,id), path=roads.approach(nose);
  const hose=root.getObjectByName('refuelling-hose'), envelope=new T.Box3();
  const segments=Array.from({length:48*8},()=>new T.Box3()), v=new T.Vector3();
  const {position,normal}=hose.geometry.attributes;
  for(const y of [-.065,0,.05])for(let i=0;i<=96;i++){
    const k=.76+.24*i/96;
    gear.begin();
    gear.tanker({...path.tanker(k),y},nose,roads.layout.fuel,k);
    gear.finish();
    assert.equal(hose.visible,i!==0);
    if(!i)continue;
    assert.ok(position.array.every(Number.isFinite) && normal.array.every(Number.isFinite));
    hose.geometry.computeBoundingBox();
    const box=hose.geometry.boundingBox;
    assert.ok(box.min.y>=y-.001,'no hose below the apron');
    envelope.union(box);
    const base=48*Math.floor((i-1)/12);
    for(let j=0;j<position.count;j++){
      const ring=Math.floor(j/12);
      v.fromBufferAttribute(position,j);
      if(ring)segments[base+ring-1].expandByPoint(v);
      if(ring<48)segments[base+ring].expandByPoint(v);
    }
    if(k===1){
      const end=new T.Vector3(), start=new T.Vector3();
      const sides=12;
      for(let j=0;j<sides;j++){
        start.add(new T.Vector3().fromBufferAttribute(position,j));
        end.add(new T.Vector3().fromBufferAttribute(position,position.count-1-j));
      }
      const [d,x,h]=roads.layout.fuel, truck=path.tanker(1);
      assert.ok(start.divideScalar(sides).distanceTo(new T.Vector3(truck.x+.806,y+1.38,truck.z+4.738))<.001);
      assert.ok(end.divideScalar(sides).distanceTo(new T.Vector3(x,h+(id==='a350'?0:.18)-.42,-d))<.001);
    }
    for(const m of root.children.filter(m=>m.isInstancedMesh))assert.ok(m.count<=m.instanceMatrix.count);
  }
  for(const variant of id==='a350'?['']:['','.phone']){
    const file=new URL('../assets/aircraft/'+id+'/'+id+variant+'.glb',import.meta.url);
    if(!existsSync(file)){console.log('SKIP missing exterior',id+variant);continue;}
    const model=airframe(file);
    const gaps=clearance(model,envelope,segments);
    console.log(id+variant,'hose lower bounds (m)',gaps);
    assert.ok(gaps.body>3 && gaps.engine>1 && gaps.wing>.15);
    if(id==='a350') {
      // Exercise the animated GLB too. Ground services can follow an
      // arrival with surfaces still moving or an uncleaned configuration.
      const rig=createRig(model.root);
      for(const travel of [0,.25,.5,.75,1]){
        rig.update(.1,{onGround:true,gear:1,slats:travel,flaps:travel,spoilers:travel});
        rig.object.updateMatrixWorld(true);
        const lower=clearance(model,envelope,segments);
        console.log('A350 flap',travel,'clearance',lower.wing.toFixed(4));
        assert.ok(lower.body>3 && lower.engine>1 && lower.wing>.15);
      }
    }
    model.dispose();
  }
  gear.begin();
  gear.finish();
  assert.ok(!hose.visible);
  gear.dispose();
  assert.equal(root.children.length,0);
}
