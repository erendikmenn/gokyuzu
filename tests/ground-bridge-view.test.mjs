import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3, Line3 } from 'three';
import { serviceShot } from '../src/ground/ramp-view.js';
import { ease, serviceLayout } from '../src/ground/ramp-traffic.js';
import { atStand } from '../src/ground/stands.js';

// Parked heads from regional TR geometry. Distances along and right from
// the reservation mark, measured after retracting the static tunnel.
const cabs={
  LTBJ:[-13.42,-10.4,3.8],LTBS:[.14,-11.38,4.9],LTAC:[-5.81,-13.43,5.1],
  LTDB:[-13.8,-19.37,3.8],LTFE:[9.4,-11.56,3.4],LTAJ:[10.89,-14.21,3.4],
};
let n=0;
for(const [site,[d,r,floor]] of Object.entries(cabs))for(const id of ['a350','b737','a320neo']){
  const mark={x:231129,z:-391800.2,h:163.83};
  const nose={...atStand(mark,id==='a350'?0:-11),h:mark.h};
  const bridge={...atStand(mark,d,r),floor};
  const [u,v,y]=serviceLayout(id).door;
  const pos=(p,y)=>new Vector3(p.x,y,p.z);
  const door=pos(atStand(nose,u,v),y);
  const cab=pos(bridge,floor);
  const sleeve=pos(atStand(nose,u,v-2.53),y);
  for(const aspect of [16/9,4/3,16/10,21/9]){
    const cam=new PerspectiveCamera(57,aspect,.5,6000);
    for(let i=0;i<=40;i++){
      const dock=i/40;
      const trip={guide:{p:nose},phase:'docking',dock};
      const {eye,focus}=serviceShot(trip,id,{bridge},aspect);
      const back=serviceShot({...trip,phase:'disconnect'},id,{bridge},aspect);
      assert.deepEqual(eye,back.eye);
      cam.position.copy(eye);cam.lookAt(focus.x,focus.y,focus.z);cam.updateMatrixWorld();
      const head=cab.clone().lerp(sleeve,ease(dock));
      const shaft=new Line3(cab,head);
      const nearest=i ? shaft.closestPointToPoint(cam.position,true,new Vector3()) : cab;
      assert.ok(nearest.distanceTo(cam.position)>4,'camera inside bridge');
      for(const p of [door,head.clone().add(new Vector3(0,1.2,0))]) {
        const q=p.clone().project(cam),x=(1+q.x)/2,y=(1-q.y)/2;
        assert.ok(x>.223 && x<.93 && y>.12 && y<.93 && Math.abs(q.z)<1,
          [site,id,aspect,dock,x,y].join(' '));
      }
      n++;
    }
  }
}
console.log('PASS bridge and door framing on connection and retraction',n);
