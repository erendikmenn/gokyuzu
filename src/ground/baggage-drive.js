import * as T from 'three';
import { DECK, LANE, PITCH, RACK, column, slots } from './baggage-transfer.js';
import { forkHome, liftPose } from './baggage-motion.js';

const half=Math.PI/2, radius=.052, axle=DECK-radius;
const yellow=0xffba21, graphite=0x233546;
const bays=slots.slice(0,12);
const index=slot=>Math.round(2.5-slot.d/PITCH);
const branch=slot=>slot.rear || slot.d<0 ? 1 : -1;

// Keep the load-bearing crown of each steel roller at DECK. Only the
// rubber end sleeve with its witness stripe needs to turn. Below the
// shaft the chain housing masks the return, leaving the fork slots open.
export function driveGear({shape,box,count}){
  const stripe=new T.CylinderGeometry(.5,.5,1,2,1,true,half*.5,half);
  const rubber=new T.CylinderGeometry(.5,.5,1,6,1,true,half*1.5,3*half);
  const rim=new T.CircleGeometry(.039,10),mark=new T.PlaneGeometry();
  const gear=[];
  for(let i=0;i<6;i++){
    const z=-column(i),post=i===5?1.405:z+PITCH*.5;
    // The shoe runs on the outer face of the guard, never through a
    // runner. The exposed sheave turns as it travels up the guide.
    const rail=i===5?.786:.762;
    if(i===5)box(graphite,.774,1.521,post,.023,.951,.027);
    const shoe=box(yellow,rail+.018,forkHome+.029,post,.036,.123,.083);
    // A telescoping keep on the apron side of the frame closes across
    // the two tips as the forks enter the rack, then clears the opening.
    const mouth=post-.0415, end=mouth-.032, travel=end-(z-PITCH/6);
    const keep=box(yellow,rail+.018,forkHome,(mouth+end)*.5,.028,.046,.032);
    const pad=shape(mark,graphite,rail+.033,forkHome,end+.012,.023,.046,1,0,half);
    const hub=shape(rim,graphite,rail+.037,forkHome+.04,post,1,1,1,0,half);
    shape(mark,0xffecab,rail+.038,forkHome+.04,post,.068,.019,1,0,half);
    const drums=[];
    for(const s of [-1,0,1]){
      const at=z+s*PITCH/3;
      const start=shape(rubber,0x45535e,LANE+.2595,axle,at,.104,.142,.104,0,0,half);
      shape(stripe,yellow,LANE+.2595,axle,at,.104,.142,.104,0,0,half);
      drums.push({start,end:count(),at});
    }
    gear.push({shoe,keep,pad,hub,post,end,travel,drums});
  }
  for(const g of [stripe,rubber,rim,mark])g.dispose();
  return gear;
}

// A skipped LOD or multiple ticks before a render can leave both the
// operator and one or more banks in the pending list. Coalesce touching
// ranges without uploading the fixed chassis between disjoint regions.
export function markVertices(attr,first,end){
  let start=first*3,stop=end*3;
  const ranges=attr.updateRanges;
  for(let i=ranges.length-1;i>=0;i--){
    const r=ranges[i];
    if(r.start>stop || r.start+r.count<start)continue;
    start=Math.min(start,r.start);
    stop=Math.max(stop,r.start+r.count);
    ranges.splice(i,1);
  }
  attr.addUpdateRange(start,stop-start);
  attr.needsUpdate=true;
}

// Two turns per passing case, clutched in and out over 40 ms. Derive
// the line speed from the actual one-pitch trip, not the frame rate.
const speed=PITCH/bays.find(b=>!b.rear && b.d===column(1)).arrive;
const ramp=.04,turn=2*Math.PI*radius/speed,span=2*turn+ramp;
function spin(t){
  const distance=t<ramp?t*t/(2*ramp):t>span-ramp?2*turn-(span-t)**2/(2*ramp):t-ramp*.5;
  return distance*speed/radius;
}

export function cartDrive(mesh,rear){
  const {attributes:{position,normal},userData:{drive}}=mesh.geometry;
  const offset=drive[0].shoe,stop=drive.at(-1).drums.at(-1).end;
  const points=position.array.slice(3*offset,3*stop),normals=normal.array.slice(3*offset,3*stop);
  const bank=bays.filter(b=>b.rear===rear).map(b=>({
    ...drive[index(b)],d:b.d,arrive:b.arrive,dir:branch(b),top:forkHome,reach:0,angle:0,
  }));
  for(const a of [position,normal])a.setUsage(T.DynamicDrawUsage);
  // Rotate about the X axle in dolly coordinates, always from the bind
  // pose. Seeking or reversing a transfer cannot accumulate phase error.
  function rotate(start,end,y,z,angle,dy){
    const c=Math.cos(angle),s=Math.sin(angle);
    for(let i=start;i<end;i++){
      const j=(i-offset)*3,Y=points[j+1]-y,Z=points[j+2]-z;
      position.setXYZ(i,points[j],y+(dy??0)+c*Y-s*Z,z+s*Y+c*Z);
      if(dy!==undefined)continue; // flat sheave and stripe both face +X
      const ny=normals[j+1],nz=normals[j+2];
      normal.setXYZ(i,normals[j],c*ny-s*nz,s*ny+c*nz);
    }
  }
  return (run,total)=>{
    for(const b of bank){b.next=forkHome;b.extend=0;b.roll=0;}
    if(run)for(let i=run.first;i<total;i++){
      const slot=slots[i],time=run.age(i)-run.line.junction,t=time-slot.arrive;
      if(time<=-span)break;
      if(t>=slot.stow)continue;
      for(const b of bank){
        if(branch(slot)!==b.dir || slot.arrive<b.arrive)continue;
        const target=slot.rear===rear && slot.d===b.d;
        if(target && t>-.12){
          const {top,centre}=liftPose(slot,t);
          b.next=top;
          b.extend=(centre-LANE)/(RACK-LANE);
        }
        // Feed through intervening bays. At the destination the drums
        // have to stop as the forks reach the underside of the case.
        const u=time-b.arrive+(target?span:span*.5);
        if(u>0 && u<span)b.roll=b.dir*spin(u);
      }
    }
    for(const b of bank){
      const {shoe,keep,pad,hub,drums,post}=b;
      if(b.next!==b.top || b.extend!==b.reach){
        const dy=b.next-forkHome;
        for(let i=shoe;i<hub;i++){
          const j=3*(i-offset);
          position.setY(i,points[j+1]+dy);
          if(i>=keep && (i>=pad || points[j+2]<b.end+.001))
            position.setZ(i,points[j+2]-b.travel*b.extend);
        }
        rotate(hub,drums[0].start,forkHome+.04,post,-dy/.039,dy);
        markVertices(position,shoe,drums[0].start);
        b.top=b.next;
        b.reach=b.extend;
      }
      if(b.roll!==b.angle){
        for(const d of drums)rotate(d.start,d.end,axle,d.at,b.roll);
        for(const a of [position,normal])markVertices(a,drums[0].start,drums.at(-1).end);
        b.angle=b.roll;
      }
    }
  };
}
