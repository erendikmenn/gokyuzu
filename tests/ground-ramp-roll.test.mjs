import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as T from 'three';
import { station, rad } from '../src/ground/ramp-traffic.js';
import { vehicle } from '../src/ground/ramp-vehicles.js';
import { airportFiles } from '../src/world-sf/airports_ground.js';
import { loadProps } from './ground-vehicles.mjs';

const file=new URL('../'+airportFiles.props,import.meta.url);
const library=existsSync(file)?await loadProps(file):new T.Group();
if(!library.children.length)library.name='tug';
const bind=library.getObjectByName('tug_body')?.geometry.attributes.position;
const root=new T.Group(),m=new T.Matrix4(),v=new T.Vector3();
const axes=new T.Euler(0,0,0,'YXZ'),centreOfWheel=new T.Vector3(),actual=new T.Vector3();
const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x));
let queries=0;
const grade=.12;
function fixture(slope=0){
  const tug=vehicle(library,root,'tug',p=>{queries++;return 125-slope*p.z;});
  const wheels=root.getObjectByName('tug-close').children[1];
  const far=root.getObjectByName('tug_body')?.geometry.attributes;
  function measure(i){
    wheels.getMatrixAt(i,m);
    const side=i%2?-1:1;
    const yaw=Math.atan2(-side*m.elements[2],side*m.elements[0]);
    const top=v.set(0,1,0).transformDirection(m);
    const angle=Math.atan2(top.x*Math.sin(yaw)+top.z*Math.cos(yaw),top.y);
    return {angle,yaw};
  }
  return {tug,wheels,far,measure};
}

for(const radius of [-11,11]){
  const {tug,wheels,far,measure}=fixture();
  const centre={x:-9323456.408,z:6023456.101};
  const step=.004;
  const start=queries,matrices=wheels.instanceMatrix;
  const before=matrices.version,oldFar=far?.position.version;
  for(let i=0;i<=360;i++){
    // Centre of curvature on the extended rear axle. Pass through
    // north, then retrace the same arc with reverse wheel travel.
    const n=Math.min(i,360-i),h=(358+n*step/rad)%360;
    const rear=station({...centre,h},0,-radius);
    tug.move(station(rear,2));
    for(let j=0;j<4;j++){
      const {angle,yaw}=measure(j);
      const r=radius-(j%2?1:-1)*1.237;
      const path=Math.sign(r)*Math.hypot(r,j<2?4:0)*n*step;
      const steer=j<2 && i ? -Math.atan(4/r) : 0;
      assert.ok(Math.abs(yaw-steer)<.00001,'wheel '+j+' heading '+yaw+' vs '+steer);
      assert.ok(Math.abs(wrap(angle+path/.55))<.00002,'wheel '+j+' distance on curve');
      if(far && i%30===0){
        centreOfWheel.set(j%2?1.245:-1.245,.55,j<2?-2:2);
        let tested=0;
        for(let k=0;k<bind.count;k++){
          v.fromBufferAttribute(bind,k).sub(centreOfWheel);
          if(Math.abs(Math.abs(v.x)-.225)>.008 || Math.abs(Math.hypot(v.y,v.z)-.55)>.008)continue;
          v.applyEuler(axes.set(-path/.55,steer,0)).add(centreOfWheel);
          assert.ok(v.distanceTo(actual.fromBufferAttribute(far.position,k))<.00002,'same distant GLB motion');
          tested++;
        }
        assert.ok(tested>=16,'real tread sampled');
      }
    }
  }
  assert.equal(queries-start,5*361);
  assert.ok(matrices.version-before<=361 && matrices.array.byteLength===256);
  if(far)assert.ok(far.position.version-oldFar<=361);
  const idle=[matrices.version,far?.position.version,far?.normal?.version];
  const rest=station(station({...centre,h:358},0,-radius),2);
  for(let i=0;i<100;i++)tug.move(rest);
  assert.deepEqual([matrices.version,far?.position.version,far?.normal?.version],idle);
  tug.dispose();
}
{
  const {tug,measure}=fixture(grade);
  const p={x:0,z:0,h:0};
  for(let i=0;i<=200;i++){
    p.z=-i*.035;
    tug.move(p);
    for(let j=0;j<4;j++){
      const {angle,yaw}=measure(j);
      assert.ok(Math.abs(yaw)<.00001);
      assert.ok(Math.abs(wrap(angle-p.z*Math.hypot(1,grade)/.55))<.00001,'distance along slope');
    }
  }
  tug.dispose();
}
assert.equal(root.children.length,0);
console.log('PASS 923 tug poses, both turn directions, reversed arcs, heading wrap, slope travel and idle uploads');
