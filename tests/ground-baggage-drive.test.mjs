import assert from 'node:assert/strict';
import * as T from 'three';
import { createRamp } from '../src/ground/ramp.js';
import { serviceShot } from '../src/ground/ramp-view.js';
import { baggageRun, slots, DECK, LANE, PITCH, RACK, column } from '../src/ground/baggage-transfer.js';
import { BAG_INTERVAL } from '../src/ground/gate-load.js';

const library=new T.Group();
for(const name of ['baggage_tractor','baggage_cart']){
  const group=new T.Group(); group.name=name; library.add(group);
}
const loader={loadGLTF:async()=>({scene:library})},world={getGroundHeight:()=>0};
const nose={x:0,z:0,h:0},guide={p:nose};
const camera=new T.PerspectiveCamera(57,1360/768,.5,6000);
const ray=new T.Raycaster(),m=new T.Matrix4(),v=new T.Vector3(),tint=new T.Color();

// Simulate skipped renders. An upload of the operator must not erase
// pending vertices of the lift or vice versa when the LOD returns.
function mirror(body){
  const {attributes:{position,normal},userData:{drive}}=body.geometry;
  const copies=[position,normal].map(attr=>[attr,attr.array.slice()]);
  return ()=>{
    for(const [attr,copy] of copies){
      for(const {start,count} of attr.updateRanges){
        assert.ok(start>=drive[0].shoe*3 && count>0 && start+count<=copy.length);
        copy.set(attr.array.subarray(start,start+count),start);
      }
      assert.deepEqual(copy,attr.array);
      attr.clearUpdateRanges();
    }
  };
}

const close=(a,b)=>assert.ok(Math.abs(a-b)<.000005,a+' != '+b);
const home=.728,axle=DECK-.052;
for(const id of ['a350','a320neo','b737']){
  const scene=new T.Scene(),ramp=createRamp({scene,world,loader,spec:{id}},nose);
  await ramp.ready;
  const bodies=scene.getObjectsByProperty('name','baggage_cart-close').map(g=>g.children[0]);
  const boxes=scene.getObjectByName('service-equipment'),copies=bodies.map(mirror);
  const frame=(phase,transfer,bags=0,count=60)=>{
    ramp.update({guide,carts:1,count,bags,phase,transfer});
    scene.updateMatrixWorld(true);
  };
  frame('load');
  const shot=serviceShot({guide,phase:'loading'},id,ramp.actors,camera.aspect);
  camera.position.copy(shot.eye);camera.lookAt(shot.focus.x,shot.focus.y,shot.focus.z);
  camera.updateMatrixWorld();
  scene.traverse(o=>{if(o.isLOD)o.update(camera);});
  const opaque=[];
  scene.traverseVisible(o=>{if(o.isMesh && !o.material.transparent)opaque.push(o);});
  const at=body=>v.setFromMatrixPosition(body.matrixWorld).clone();
  const banks=bodies.flatMap((body,rear)=>{
    const {attributes:{position:p,normal},userData:{drive}}=body.geometry;
    return drive.map((g,i)=>({
      ...g,p,normal,body,base:at(body),z:-column(i),dir:rear || i>=3?1:-1,
      angle:0,turn:0,low:Infinity,high:-Infinity,
    }));
  });
  assert.equal(banks.length,12);
  let frames=0,tips=0;
  // Inspect the actual fork instances, independently of the drive clock.
  function check(sign){
    for(const b of banks)b.tips=0;
    for(let i=0;i<boxes.count;i++){
      boxes.getColorAt(i,tint);
      if(tint.getHex()!==0xffbf37)continue;
      boxes.getMatrixAt(i,m);
      const [x,y,z]=m.elements.slice(12,15);
      const b=banks.find(b=>Math.abs(z-b.base.z-b.z)<.08);
      assert.ok(b);
      close(Math.abs(z-b.base.z-b.z),PITCH/6);
      const top=y-b.base.y+.01;
      close(b.p.getY(b.hub),top+.04);
      const reach=(x+m.elements[0]/2-b.base.x-.366-LANE)/(RACK-LANE);
      assert.ok(reach>=-.00001 && reach<=1.00001);
      const edge=b.post-.0735;
      close(b.p.getZ(b.pad),edge+.0235-reach*(edge-b.z+PITCH/6));
      b.tips++;tips++;
    }
    for(const b of banks){
      const {p,normal,hub,post,drums}=b;
      const y=p.getY(hub)-.04;
      if(!b.tips)close(y,home);
      else assert.equal(b.tips,2);
      b.low=Math.min(b.low,y);b.high=Math.max(b.high,y);
      // The exposed sheave tracks vertical travel even on an empty return.
      const stripe=drums[0].start-1;
      const angle=Math.atan2(p.getZ(stripe)-post,p.getY(stripe)-y-.04);
      b.rest??=angle;
      close(Math.cos(angle-b.rest+(y-home)/.039),1);
      for(const {start,end,at} of drums){
        const k=end-1;
        const a=Math.atan2(p.getZ(k)-at,p.getY(k)-axle);
        if(start===drums[0].start){
          const delta=Math.atan2(Math.sin(a-b.angle),Math.cos(a-b.angle));
          if(sign)assert.ok(delta*b.dir*sign>-.00001,'roller reversed under load');
          b.turn+=Math.abs(delta);b.angle=a;
        }else close(a,b.angle);
        if(frames%9)continue;
        for(let j=start;j<end;j++){
          assert.ok(p.getY(j)<=DECK+.000001 && Math.abs(p.getZ(j)-at)<PITCH/6-.02);
          close(p.getY(j)-axle,.052*normal.getY(j));
          close(p.getZ(j)-at,.052*normal.getZ(j));
        }
      }
    }
    if(++frames%23===0)for(const flush of copies)flush();
  }
  check(0);
  for(const loading of [false,true]){
    const phase=loading?'loading':'unloading',run=baggageRun(id,60);
    const steps=Math.ceil(run.duration*30);
    for(const b of banks)b.turn=0;
    for(let i=0;i<=steps;i++){
      const bags=run.seek(loading,i/steps);
      frame(phase,run,bags);
      check(loading?-1:1);
      if(i%71===0){
        const version=banks.map(b=>b.p.version);
        frame(phase,run,bags);
        assert.deepEqual(banks.map(b=>b.p.version),version,'paused frame wrote geometry');
      }
    }
    for(const b of banks){
      assert.ok(b.turn>59,'all five tiers drive the rollers');
      assert.ok(b.high-b.low>1.16);
      close(b.p.getY(b.hub),home+.04);
    }
  }
  // Verify the outer face is actually visible at the top of each guide
  // from the service shot, including the populated rack in front of it.
  let travel=Infinity;
  for(const slot of slots.slice(-12)){
    const run=baggageRun(id,60);
    const t=(slot.id*BAG_INTERVAL+run.line.junction+slot.arrive+slot.slide)/(run.duration*run.rate);
    frame('unloading',run,run.seek(false,t));
    const b=banks.find(b=>b.body===bodies[+slot.rear] && b.z===-slot.d);
    const target=v.fromBufferAttribute(b.p,b.hub).applyMatrix4(b.body.matrixWorld).clone();
    const q=target.clone().project(camera);
    assert.ok(q.x>-.52 && q.x<.822 && q.y<.756 && q.y>-.90);
    ray.set(camera.position,v.subVectors(target,camera.position).normalize());
    ray.far=target.distanceTo(camera.position)+.005;
    const hit=ray.intersectObjects(opaque,false)[0];
    assert.ok(hit?.object===b.body && hit.point.distanceTo(target)<.004,'hidden lift '+slot.id);
    const parked=target.clone();parked.y=b.base.y+home+.04;
    travel=Math.min(travel,(q.y-parked.project(camera).y)*384);
  }
  assert.ok(travel>45 && tips>4000);
  for(const loading of [false,true])for(const u of [.055,.24,.71,.987]){
    const run=baggageRun(id,37,loading?0:12);
    const bags=run.seek(loading,u),left=run.clear(bags);
    for(let i=0;i<=80;i++){
      run.rewind=left*i/80;
      frame(loading?'loading':'unloading',run,bags,37);
      check(0);
    }
    for(const b of banks)close(b.p.getY(b.hub),home+.04);
  }
  frame('loaded',null,60);
  for(const flush of copies)flush();
  ramp.dispose();
  console.log('PASS',id,frames,'frames,',tips,'synchronised tips, minimum lift travel',travel.toFixed(1),'px');
}
