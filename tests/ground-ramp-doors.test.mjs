import * as T from 'three';
import {airframe} from './ground-airframe.mjs';
import {bindDoors} from '../src/aircraft/a350/doors.js';
import {equipment} from '../src/ground/ramp-equipment.js';
import {serviceRoads} from '../src/ground/ramp-traffic.js';
import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';

const file=new URL('../assets/aircraft/a350/a350.glb',import.meta.url);
if(!existsSync(file))console.log('SKIP A350 door sweep (exterior unavailable)');
else {
  const model=airframe(file);
  const doors=['door_1L','door_AFT'].map(n=>model.root.getObjectByName(n));
  const turn=bindDoors(model.root,doors);
  const root=new T.Group(),gear=equipment(root,(p,y)=>new T.Vector3(p.x,y,p.z),'a350');
  const nose={x:0,z:0,y:0,h:0},roads=serviceRoads(nose,'a350'),path=roads.approach(nose);
  const train=path.train(1).map(p=>({...p,y:0})),stairs={...path.stairs(1),y:0};
  const unit=new T.Box3(new T.Vector3(-.5,-.5,-.5),new T.Vector3(.5,.5,.5));
  const tmp=new T.Box3(),bound=new T.Box3(),mx=new T.Matrix4(),color=new T.Color(),tri=new T.Triangle();
  // Transform actual door triangles into the box of each emitted part.
  // The same test encloses the rollers and struts in their tangent boxes.
  function check(door,name,i){
    const m=door.children[0],{index,attributes:{position:points}}=m.geometry;
    bound.setFromObject(m,true);
    for(const batch of root.children){
      if(!batch.visible||!['service-equipment','hoses-and-hitches'].includes(batch.name))continue;
      for(let j=0;j<batch.count;j++){
        batch.getMatrixAt(j,mx);
        if(!bound.intersectsBox(tmp.copy(unit).applyMatrix4(mx)))continue;
        mx.invert().multiply(m.matrixWorld);
        const read=(p,k)=>p.fromBufferAttribute(points,index.getX(k)).applyMatrix4(mx);
        for(let f=0;f<index.count;f+=3){
          read(tri.a,f);read(tri.b,f+1);read(tri.c,f+2);
          if(unit.intersectsTriangle(tri)){
            batch.getColorAt(j,color);
            assert.fail(name+' #'+color.getHexString()+' intersects '+door.name+' at step '+i);
          }
        }
      }
    }
  }
  // Crossing 44% of the truck approach starts the three-second hatch
  // opening. By disconnect the belt is fully docked under the raised door.
  for(let i=0;i<=120;i++){
    if(i)turn(.05,{doors:i<=60?1:0},true);
    model.root.updateMatrixWorld();
    gear.begin();gear.stairs(stairs,5.04,1);gear.finish();
    check(doors[0],'stairs',i);
    gear.begin();gear.bridge({x:-19,z:-11,floor:3.8},nose,roads.layout.door,1);gear.finish();
    check(doors[0],'bridge',i);
    gear.begin();
    gear.train(train,nose,roads.layout.hold,i<60?.44+i*.25/60:1,
        {phase:i<60?'docking':'disconnect',progress:(i-60)*.05/15.25});
    gear.finish();
    check(doors[1],'hold',i);
  }
  gear.dispose();
  model.dispose();
  console.log('PASS A350 GLB door sweep, stairs, boarding bridge, belt and hold liner, 121 poses');
}
