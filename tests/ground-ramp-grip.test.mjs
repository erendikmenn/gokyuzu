import assert from 'node:assert/strict';
import * as T from 'three';
import { nearFleet } from '../src/ground/ramp-fleet.js';

const tractor=nearFleet('tug',[2.9,.55,.45,[2,-2]]);
const shell=tractor.group.children[0],g=shell.geometry;
const {position,normal,color}=g.attributes,index=g.index;
const initial=position.array.slice(),paint=color.version;
tractor.roll(0,-.55);
assert.equal(position.updateRanges.length,1);
const [{start,count}]=position.updateRanges;
assert.ok(count<=3*550 && start>0 && start+count<initial.length,'bounded controls upload');
const at=i=>new T.Vector3().fromBufferAttribute(position,start/3+i);
const mean=vs=>vs.reduce((a,b)=>a.add(b),new T.Vector3()).divideScalar(vs.length);
const hub=mean(Array.from({length:24},(_,i)=>at(i))); // cross-spoke box
const inverse=new T.Quaternion(),inWheel=p=>p.clone().sub(hub).applyQuaternion(inverse);
const rimGap=p=>Math.hypot(Math.hypot(p.x,p.y)-.162,p.z)-.016;
// Locate each lathed sleeve via its uniform colour. Average the eight
// distinct meridians, omitting the duplicated closing vertex.
const c=new T.Color(),uniform=0x23334d,arms=[];
const paintAt=i=>c.fromBufferAttribute(color,start/3+i).getHex();
for(let i=1;i<count/3;i++)if(paintAt(i)===uniform && paintAt(i-1)!==uniform)arms.push(i);
assert.equal(arms.length,2);
const section=(i,n)=>mean(Array.from({length:8},(_,j)=>at(i+j*n)));
const down=new T.Vector3(0,-1,0),old=[null,null],extrema=[Infinity,-Infinity];
let closest=Infinity,peak=0,bind;
for(let step=0;step<=220;step++){
  const angle=(Math.min(step,220-step)-55)/100;
  tractor.roll(step/9,angle);
  inverse.setFromEuler(new T.Euler(-.834,0,angle)).invert();
  // The whole spoke and both hands must be fixed in the wheel frame,
  // even when one tyre is travelling faster than its opposite.
  const points=Array.from({length:arms[0]},(_,i)=>inWheel(at(i)));
  bind??=points;
  for(const [i,p] of points.entries())assert.ok(p.distanceTo(bind[i])<.000001,'slipped grip');
  for(const [k,from] of arms.entries()){
    const side=k?1:-1;
    const palm=points.filter((p,i)=>side*p.x>0 && paintAt(i)===0xbd805b);
    const quadrants=[0,0,0,0];
    for(const p of palm){
      const gap=rimGap(p);
      assert.ok(gap>-.003 && gap<.043,'skin conforms to rim');
      if(Math.abs(gap)<.003)
        quadrants[Number(p.z>0)*2+Number(Math.hypot(p.x,p.y)>.162)]++;
    }
    assert.ok(quadrants.every(n=>n>=3),'contact inside and outside, front and back');
    assert.ok(palm.some(p=>p.z<-.029) && palm.some(p=>p.z>.05),'wrapped fingers and raised palm');
    const shoulder=section(from+4,7).lerp(section(from+5,7),.015/.041);
    const elbow=section(from+2,7),sleeve=from+7*9;
    const forearm=section(sleeve+4,5).lerp(section(sleeve+3,5),.008/.046);
    const wrist=section(sleeve+1,5).lerp(section(sleeve+2,5),.009/.013);
    assert.ok(elbow.distanceTo(forearm)<.000001,'two sleeves share one elbow');
    assert.ok(Math.abs(shoulder.distanceTo(elbow)-.258)<.000001);
    assert.ok(Math.abs(wrist.distanceTo(elbow)-.233)<.000001);
    assert.ok(elbow.clone().sub(shoulder).dot(down)>.018);
    assert.ok(palm.some(p=>p.distanceTo(inWheel(wrist))<.015),'wrist seated in palm');
    for(let j=from;j<(arms[k+1]??count/3);j++)
      closest=Math.min(closest,rimGap(inWheel(at(j))));
    if(old[k])peak=Math.max(peak,wrist.distanceTo(old[k]));
    old[k]=wrist;
    if(k){
      extrema[0]=Math.min(extrema[0],elbow.y);
      extrema[1]=Math.max(extrema[1],elbow.y);
    }
  }
  assert.deepEqual(position.updateRanges,[{start,count}]);
  assert.deepEqual(normal.updateRanges,position.updateRanges);
  assert.equal(g.index,index);
  assert.equal(color.version,paint);
  if(step===55 || step===165)assert.deepEqual(position.array,initial,'exact return to centre');
}
assert.ok(closest>.003 && peak<.0021 && extrema[1]-extrema[0]>.15);
assert.deepEqual(position.array.subarray(0,start),initial.subarray(0,start));
assert.deepEqual(position.array.subarray(start+count),initial.subarray(start+count));
const version=[position.version,normal.version];
for(let i=0;i<240;i++)tractor.roll(i*.025,-.55);
assert.deepEqual([position.version,normal.version],version,'rolling at fixed lock never resends the driver');
tractor.dispose();
console.log('PASS 221 steering poses, sleeve clearance',(closest*1000).toFixed(2),
  'mm,',2*count*4,'bytes per changed lock, no updates at fixed lock');
