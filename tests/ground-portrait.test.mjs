// Portrait acceptance: measure the visible action against the panel and
// instruments, not simply the centre of the optical axis.
import assert from 'node:assert/strict';
import {PerspectiveCamera,Vector3,Box3,Ray} from 'three';
import {serviceCamera} from '../src/ground/ramp-view.js';
import {serviceLayout,serviceRoads,station,rad} from '../src/ground/ramp-traffic.js';

const world={getGroundHeight:()=>0,terrain:{fields:[{gate:{icao:'KJFK'},inServiceArea:()=>false}]}};
const stop={x:0,z:0,h:0},rig={mode:'chase'};
const before=Object.getOwnPropertyDescriptor(globalThis,'innerHeight');
let frames=0;
try {
  for(const [width,height,card,foot] of [
    [390,560,374,438],[320,568,404,466],[360,640,387,532],[375,667,387,560],
    [390,844,387,720],[430,840,387,717],[768,1024,387,858],
  ]) {
    globalThis.innerHeight=height;
    for(const id of ['a350','a320neo','b737']){
      const pilot=new PerspectiveCamera(57,width/height,.5,6000);
      const director=serviceCamera(world,id,{watching(){}});
      const t={phase:'connect',icao:'KJFK',stop,guide:{p:stop},tug:1,tanker:1,dock:1};
      const roads=serviceRoads(stop,id);
      const actors={tanker:roads.approach(stop).tanker(1)};
      const {door,fuel,hold}=serviceLayout(id);
      const mask=width+'×'+height+' '+id;
      function take(phase) {
        t.phase=phase;
        assert.ok(director.film(rig,pilot,t,actors));
        assert.equal(pilot.fov,57);
        frames++;
      }
      function verify(name,p,y,top=card,bottom=foot){
        const q=new Vector3(p.x,y,p.z).project(pilot);
        const row=(1-q.y)*height/2;
        assert.ok(Math.abs(q.z)<1 && Math.abs(q.x)<1 && row>top && row<bottom,
          mask+' '+name+' behind controls at '+Math.round((1+q.x)*width/2)+','+Math.round(row));
      }
      director.toggle();
      take('connect');
      verify('nose',stop,2);
      take('docking');
      verify('1L',station(stop,...door),door[2],card-32,foot+10);
      take('loading');
      verify('belt',station(stop,...hold),hold[2],card-48);
      for(const cart of roads.approach(stop).train(1))for(const d of [-1.5,1.5])for(const r of [-.8,.8])
        verify('bag cart',station(cart,d,r),.2,card-48);
      take('refuel');
      const socket=station(stop,...fuel);
      verify('socket',socket,fuel[2],card-12);
      verify('bottom of hose',socket,.09,card-12);
      for(const d of [-4.75,4.75])for(const r of [-1.3,1.3])
        verify('whole truck',station(actors.tanker,d,r),1.2,card-12);
      take('push');
      // The 430 px E20 shot used to point straight through the parked
      // truck. Transform the viewer and hitch into its local frame.
      const bay=roads.bays.tanker;
      const origin=new Vector3(bay.x,0,bay.z),up=new Vector3(0,1,0);
      const local=p=>p.clone().sub(origin).applyAxisAngle(up,bay.h*rad);
      const a=local(pilot.position),b=local(new Vector3(0,.43,-1.6));
      const block=new Box3(new Vector3(-1.4,0,-5),new Vector3(1.4,3.65,5));
      const hit=new Ray(a,b.clone().sub(a).normalize()).intersectBox(block,new Vector3());
      assert.ok(!hit || hit.distanceTo(a)>a.distanceTo(b),mask+' parked tanker blocks tug pin');
      director.toggle();
      assert.ok(!director.film(rig,pilot,t,actors));
      assert.equal(rig.mode,'chase');
      director.toggle();
      take('push');
      director.end();
    }
  }
} finally {
  if(before)Object.defineProperty(globalThis,'innerHeight',before);
  else delete globalThis.innerHeight;
}
console.log('PASS',frames,'portrait service frames, hose, truck, tow and crew panel clearance');
