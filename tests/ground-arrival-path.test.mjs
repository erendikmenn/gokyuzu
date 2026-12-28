import assert from 'node:assert/strict';
import { groundPage, groundField, distance } from './ground-game.mjs';
import { planArrival } from '../src/ground/arrival-path.js';
import { worldApron } from '../src/ground/world-apron.js';
import { atStand, createStandAllocator } from '../src/ground/stands.js';
import { clearTowPath } from '../src/ground/guidance.js';
import { towOptions } from '../src/ground/tow-path.js';
import { sampleLane } from '../src/ground/taxi-driver.js';
import jet from '../src/aircraft/a350/spec.js';

groundPage();
for(const [id,ident,station] of [['LTFM','36',1350],['KSFO','28L',1850]]) {
  const {field,world,airport,ends} = groundField(id);
  const apt = worldApron(field,airport,world.terrain.object,jet);
  const stop = createStandAllocator(apt.meta).reserve(jet);
  const paths = apt.taxiPaths();
  const safe = towOptions(stop,jet,paths).filter(path=>clearTowPath(apt,world,jet,path));
  const r = ends.find(r=>r.ident===ident);
  const start = {x:r.px+station*r.dx,z:r.pz+station*r.dz,h:r.course*180/Math.PI,nose:stop.nose};
  const route = planArrival(paths,start,ends,jet,safe);
  assert.ok(route,id+' '+ident+' needs a connected exit');
  assert.equal(route.end.ident,ident);
  assert.ok(distance(route.points[0],start)<.01 && distance(route.points.at(-1),stop)<.01);
  assert.ok(route.hold>60 && route.hold<route.length-60);
  const handoff = sampleLane(route.points,route.hold);
  assert.ok(Math.abs((handoff.x-r.px)*r.dz-(handoff.z-r.pz)*r.dx)>r.width/2+jet.length);
  for(let i=1;i<route.points.length;i++){
    const a=route.points[i-1],b=route.points[i];
    assert.ok(b.s>a.s && Math.abs(b.s-a.s-distance(a,b))<.001);
  }
  // The measured lead-in is the only permitted way off the network.
  for(let s=route.hold;s<route.apron;s+=5){
    const p=sampleLane(route.points,s);
    assert.ok(!world.isOnRunway(p.x,p.z),'no taxi back onto a strip');
    assert.ok(paths.some(line=>line.some((q,i)=>{
      if(!i)return false;
      const a=line[i-1],x=q.x-a.x,z=q.z-a.z;
      const t=Math.max(0,Math.min(1,((p.x-a.x)*x+(p.z-a.z)*z)/(x*x+z*z)));
      return distance(p,{x:a.x+t*x,z:a.z+t*z})<2.9;
    })),'stay on mapped taxi lines');
  }
  assert.equal(planArrival([],start,ends,jet,safe),null);
  assert.equal(planArrival(paths,start,[],jet,safe),null);
  assert.equal(planArrival(paths,start,ends,jet,[]),null);
  assert.equal(planArrival(paths,{...start,h:start.h+60},ends,jet,safe),null,'no sideways runway start');
  const onExit=offset=>{
    const a=sampleLane(route.points,route.hold+offset),b=sampleLane(route.points,route.hold+offset+3);
    return {...a,h:Math.atan2(b.x-a.x,a.z-b.z)*180/Math.PI,nose:stop.nose};
  };
  const early=onExit(-30),tail=atStand(early,-early.nose-jet.length/2);
  assert.ok(!world.isOnRunway(early.x,early.z) && world.isOnRunway(tail.x,tail.z));
  assert.ok(!planArrival(paths,early,ends,jet,safe),'do not offer Ground with the tail still on the runway');
  const later=planArrival(paths,onExit(35),ends,jet,safe);
  assert.ok(later && !later.end && later.length<route.length,'resume from a mapped taxiway');
  console.log('PASS',id,ident,'→',stop.ref,'clear at',Math.round(route.hold),'m, total',Math.round(route.length),'m');
  field.dispose();
}
