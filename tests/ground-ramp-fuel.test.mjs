import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as T from 'three';
import { equipment } from '../src/ground/ramp-equipment.js';
import { tankerTrim } from '../src/ground/ramp-fleet.js';
import { vehicle } from '../src/ground/ramp-vehicles.js';
import { rad, serviceRoads, station } from '../src/ground/ramp-traffic.js';
import { serviceShot } from '../src/ground/ramp-view.js';
import { createRig } from '../src/aircraft/a350/model.js';
import { airframe } from './ground-airframe.mjs';

// Box separation is a conservative lower bound on the distance between
// triangle interiors, even across the spaces between vertices. Include the
// whole rubber jacket. The dry-break fitting intentionally touches the wing.
function separation(a,b) {
  return Math.hypot(...['x','y','z'].map(k=>Math.max(0,a.min[k]-b.max[k],b.min[k]-a.max[k])));
}
function clearance(model,hose,segments,nacelle) {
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
      if(engine)nacelle?.union(box);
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

// The reversed approach has its tightest swing before payout. Bound the
// stowed components separately in truck space, then rotate each box into the
// aircraft frame. Combining different stops first would bridge empty space.
function transit(id,root,gear,nose,fuel,nacelle) {
  const library=new T.Group();
  library.name='fuel_truck';
  const truck=vehicle(library,root,'fuel_truck',()=>0,null,id);
  truck.move(nose);
  gear.begin();
  gear.tanker(nose,nose,fuel,0);
  gear.finish();
  root.updateMatrixWorld();
  const body=root.getObjectByName('fuel_truck-close').children[0];
  const boxes={
    truck:new T.Box3().setFromObject(body), lift:new T.Box3().setFromObject(root.getObjectByName('coupler-lift')),
    tail:new T.Box3(), head:new T.Box3(),
  };
  // Include the tyres at full steering lock as well as the mirrors.
  boxes.truck.expandByPoint(new T.Vector3(-1.56,0,0)).expandByPoint(new T.Vector3(1.56,0,0));
  const tmp=new T.Box3(), matrix=new T.Matrix4();
  for(const name of ['hoses-and-hitches','service-equipment']){
    const batch=root.getObjectByName(name);
    batch.geometry.computeBoundingBox();
    for(let i=0;i<batch.count;i++){
      batch.getMatrixAt(i,matrix);
      // First tube is the capped line. Truck lights, rails and roof
      // covers precede the folded supports in the hardware box batch.
      const key=name==='service-equipment'?(i<9?'truck':'head'):(i===0?'tail':'head');
      boxes[key].union(tmp.copy(batch.geometry.boundingBox).applyMatrix4(matrix));
    }
  }
  truck.dispose();
  const gap={truck:Infinity,lift:Infinity,tail:Infinity,head:Infinity};
  // guidance() measures displacement in the stand frame. Invert it here
  // to keep the GLB fixed, testing both edges of the parking tolerances.
  for(const h of [-6,-3,0,3,6])for(const x of [-1.8,0,1.8])for(const d of [-2.5,0,2.5]){
    const path=serviceRoads(station({...nose,h:-h},-d,-x),id).approach(nose);
    for(let i=0;i<=240;i++){
      const p=path.tanker(.76*i/240);
      matrix.makeRotationY(-p.h*rad).setPosition(p.x,0,p.z);
      for(const key in boxes){
        tmp.copy(boxes[key]).applyMatrix4(matrix);
        tmp.min.y-=.065;
        tmp.max.y+=.05;
        gap[key]=Math.min(gap[key],separation(tmp,nacelle));
      }
    }
  }
  console.log(id,'stowed engine clearance (m)',gap);
  for(const key in gap)assert.ok(Number.isFinite(gap[key]) && gap[key]>.15,id+' '+key+' intake clearance');
}

for(const id of ['a350','a320neo','b737']){
  const root=new T.Group(), gear=equipment(root,null,id), nose={x:0,y:0,z:0,h:0};
  const roads=serviceRoads(nose,id), path=roads.approach(nose);
  const hose=root.getObjectByName('refuelling-hose'), envelope=new T.Box3();
  const cart=root.getObjectByName('coupler-lift'), hardware=root.getObjectByName('hoses-and-hitches');
  const view=new T.Vector3().copy(serviceShot({guide:{p:nose},phase:'refuel',tanker:1},id).eye);
  const ray=new T.Raycaster(), centre=new T.Vector3(), matrix=new T.Matrix4();
  cart.geometry.computeBoundingBox();
  const segments=Array.from({length:48*8},()=>new T.Box3()), v=new T.Vector3();
  const {position,normal}=hose.geometry.attributes;
  const tri=new T.Triangle(), outward=new T.Vector3(), indices=hose.geometry.index.array;
  for(const y of [-.065,0,.05])for(let i=0;i<=96;i++){
    const k=.76+.24*i/96;
    gear.begin();
    gear.tanker({...path.tanker(k),y},nose,roads.layout.fuel,k);
    gear.finish();
    assert.ok(cart.visible && Math.abs(cart.position.y+cart.geometry.boundingBox.min.y-y)<.001);
    assert.equal(hose.visible,i!==0);
    if(!i)continue;
    if(i%8===0){
      root.updateMatrixWorld();
      for(let ring=0;ring<=48;ring++){
        centre.setScalar(0);
        for(let j=0;j<12;j++)centre.add(v.fromBufferAttribute(position,ring*12+j));
        centre.divideScalar(12);
        ray.set(view,v.subVectors(centre,view).normalize());
        ray.far=view.distanceTo(centre)-.021;
        // Six telescoping sleeves with one collar each precede the hose clamps.
        assert.ok(!ray.intersectObjects([cart,hardware],false)
          .some(hit=>hit.object===cart || hit.instanceId<12),id+' mast eclipses hose');
      }
      hardware.getMatrixAt(10,matrix);
      const saddle=v.set(0,0,.5).applyMatrix4(matrix);
      assert.ok(Math.abs(saddle.y-centre.y-.124)<.008,'lift follows nozzle');
    }
    assert.ok(position.array.every(Number.isFinite) && normal.array.every(Number.isFinite));
    // Check the actual face winding against the radial normal. In the
    // first few centimetres of travel a tight bend used to invert faces,
    // leaving a hole on the inner radius even though all centres cleared.
    for(let j=0;j<indices.length;j+=3){
      tri.a.fromBufferAttribute(position,indices[j]);
      tri.b.fromBufferAttribute(position,indices[j+1]);
      tri.c.fromBufferAttribute(position,indices[j+2]);
      assert.ok(tri.getNormal(outward).dot(v.fromBufferAttribute(normal,indices[j]))>.9,'fold in hose wall');
    }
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
      assert.ok(start.divideScalar(sides).distanceTo(new T.Vector3(truck.x+.806,y+1.38,truck.z+4.738-tankerTrim(id)))<.001);
      assert.ok(end.divideScalar(sides).distanceTo(new T.Vector3(x,h+(id==='a350'?0:.18)-.42,-d))<.001);
    }
    for(const m of root.children.filter(m=>m.isInstancedMesh))assert.ok(m.count<=m.instanceMatrix.count);
  }
  for(const variant of id==='a350'?['']:['','.phone']){
    const file=new URL('../assets/aircraft/'+id+'/'+id+variant+'.glb',import.meta.url);
    if(!existsSync(file)){console.log('SKIP missing exterior',id+variant);continue;}
    const model=airframe(file);
    const nacelle=new T.Box3(), gaps=clearance(model,envelope,segments,nacelle);
    console.log(id+variant,'hose lower bounds (m)',gaps);
    assert.ok(gaps.body>3 && gaps.engine>1 && gaps.wing>.15);
    transit(id,root,gear,nose,roads.layout.fuel,nacelle);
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
  assert.ok(!hose.visible && !cart.visible);
  gear.dispose();
  assert.equal(root.children.length,0);
}
