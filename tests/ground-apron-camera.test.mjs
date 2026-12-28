import assert from 'node:assert/strict';
import * as T from 'three';
import {serviceCamera,serviceShot} from '../src/ground/ramp-view.js';
import {serviceRoads,station} from '../src/ground/ramp-traffic.js';
import {atStand} from '../src/ground/stands.js';

const ground=123,rig={mode:'chase',select(m){this.mode=m;}};
for(const h of [0,90,256,344])for(const id of ['a350','b737','a320neo']){
  const p={x:893535.45,z:-3423111.9,h};
  const camera=new T.PerspectiveCamera(57,16/9,.5,6000);
  const trip={phase:'connect',guide:{p},stop:{bridge:true}};
  const {tug,tanker}=serviceRoads(p,id).bays;
  const points=[];
  for(const [vehicle,length,width] of [[tanker,4.75,1.3],[tug,3.2,1.5]]) {
    for(const a of [-length,length])for(const b of [-width,width]){
      const v=station(vehicle,a,b);
      points.push(new T.Vector3(v.x,ground,v.z));
    }
  }
  let probes=0;
  const along=atStand(p,1,0),cos=along.x-p.x,sin=along.z-p.z;
  let edge=19;
  const world={getGroundHeight:()=>ground,getObstacleHeight(x,z) {
    probes++;
    return (x-p.x)*cos+(z-p.z)*sin>=edge?ground+22:-Infinity;
  }};
  const director=serviceCamera(world,id,{watching(){}});
  director.toggle();
  for(const aspect of [16/9,4/3,16/10,21/9]){
    camera.aspect=aspect;camera.updateProjectionMatrix();
    assert.equal(director.film(rig,camera,trip),true);
    const along=(camera.position.x-p.x)*cos+(camera.position.z-p.z)*sin;
    assert.ok(along+2<edge||camera.position.y>ground+24);
    const before=probes,eye=camera.position.clone();
    for(let i=0;i<32;i++)director.film(rig,camera,trip);
    assert.equal(probes,before);
    assert.deepEqual(camera.position,eye);
    for(const point of points){
      const v=point.clone().project(camera);
      assert.ok(v.x>-.52&&v.x<.82&&v.y>-.9&&v.y<.75&&Math.abs(v.z)<1,JSON.stringify(v));
    }
  }
  const initial=camera.position.clone();
  edge=8;
  for(let i=0;i<44;i++)director.film(rig,camera,trip);
  assert.ok(initial.distanceTo(camera.position)>2);
  edge=50;
  const moved=camera.position.clone();
  for(let i=0;i<41;i++)director.film(rig,camera,trip);
  assert.deepEqual(camera.position,moved,'late geometry must not bounce the camera');
  trip.phase='docking';trip.dock=.96;
  const dock=serviceShot(trip,id,undefined,camera.aspect);
  director.film(rig,camera,trip);
  assert.equal(camera.position.x,dock.eye.x);
  assert.equal(camera.position.z,dock.eye.z);
  director.end();
  assert.equal(director.film(rig,camera,trip),undefined);
}
console.log('PASS terminal roof clearance, apron vehicle framing, delayed obstacles, stationary camera and docking reset');
