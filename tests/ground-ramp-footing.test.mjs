import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import * as T from 'three';
import { marshaller } from '../src/ground/ramp-crew.js';
import { contactShadows } from '../src/ground/ramp-shadows.js';
import { regionalGrid } from '../src/maps/world/region-grid.js';
import { gatePositions } from '../data/world/airfield-gates.js';
import { loadRegionalTerrain } from './tr-data.mjs';

const m=new T.Matrix4(),c=new T.Color(),v=new T.Vector3();
function exercise(id,h,terrain,native=false){
  const root=new T.Group(),patches=contactShadows(root),stop={x:0,z:0,h};
  let reads=0,datum=.05;
  const floor=p=>terrain(p)+datum;
  const crew=marshaller(root,(p,y)=>{
    reads++;
    return new T.Vector3(p.x,terrain(p)+datum-.05+y,p.z);
  },.05,id,patches.shadow);
  const person=root.getObjectByName('ramp-marshal'),shade=root.getObjectByName('apron-contact');
  const {position,color}=person.geometry.attributes;
  const soles=[[],[]];
  const draw=(k,back)=>{
    patches.begin();
    crew.draw(stop,'rest',k,back);
    patches.finish();
    root.updateMatrixWorld(true);
  };
  draw(0,false);
  for(let i=0;i<color.count;i++)if(c.fromBufferAttribute(color,i).getHex()===0x161b22)
    soles[+(position.getX(i)>0)].push(i);
  assert.ok(soles.every(list=>list.length>20));
  let previous,speed=0,peak=0;
  const tolerance=native?.001:.00001;
  for(let frame=0;frame<=1020;frame++){
    const before=reads;
    draw(frame<=480?frame/480:(1020-frame)/540,frame>480);
    assert.ok(reads-before<=9,'one body datum and at most two new footprints');
    const p=person.parent.position;
    if(previous)speed=Math.max(speed,p.distanceTo(previous)*60);
    previous=p.clone();
    // Rigid soles have two surfaces. Check most of the bottom surface
    // for each shoe, not just the deepest corner of the planted heel.
    const gaps=soles.map(list=>list.map(i=>{
      v.fromBufferAttribute(position,i).applyMatrix4(person.matrixWorld);
      return v.y-floor(v);
    }).sort((a,b)=>a-b));
    for(const a of gaps)assert.ok(a[0]>-tolerance && a[0]<.115,'sole height '+a[0]);
    const low=Math.min(...gaps.map(a=>a[Math.floor(a.length*.42)]));
    peak=Math.max(peak,Math.abs(low),...gaps.map(a=>-a[0]));
    assert.ok(peak<tolerance,'heel and toe on one surface '+peak);
    assert.equal(shade.count,3);
    if(!native)for(let i=0;i<3;i++){
      shade.getMatrixAt(i,m);
      for(const x of [-1,1])for(const z of [-1,1]){
        v.set(x,0,z).applyMatrix4(m);
        assert.ok(Math.abs(v.y-floor(v)-.026)<.00006,'shadow corner left the incline');
      }
    }
  }
  assert.ok(speed<1.55,'body velocity '+speed);
  assert.ok(reads<5600,'reuse planted contacts during steps');
  const version=position.version,initial=reads;
  for(let i=0;i<120;i++)draw(0,true);
  assert.equal(position.version,version);
  assert.ok(reads-initial<=120,'no idle sole probes');
  const height=person.parent.position.y;
  datum+=.163;
  draw(0,true);
  assert.ok(Math.abs(person.parent.position.y-height-.163)<.000001,'settled terrain refresh');
  crew.dispose();patches.dispose();
  assert.equal(root.children.length,0);
  if(native)console.log('PASS',id,'LTAC soles, peak error',(peak*1000).toFixed(3),'mm,',
    speed.toFixed(3),'m/s,',initial,'terrain reads in 1022 frames');
}
for(const id of ['a350','a320neo','b737']){
  for(const h of [30,126,202,316])exercise(id,h,p=>951+.09*p.x-.1*p.z);
}
const available=p=>existsSync(new URL('../assets/'+p,import.meta.url));
if(available('tr/terrain/index.bin') && available('ist/terrain/index.json')){
  const {fly}=loadRegionalTerrain();
  const grid=regionalGrid(JSON.parse(readFileSync(new URL('../data/tr/region.json',import.meta.url))));
  const [ref,,lon,lat,bx,by]=gatePositions.LTAC;
  assert.equal(ref,'116');
  const mark=grid.position({lon,lat}),back=grid.position({lon:bx,lat:by});
  const h=Math.atan2(mark.x-back.x,back.z-mark.z)*180/Math.PI;
  for(const id of ['a350','a320neo','b737'])exercise(id,h,p=>fly(mark.x+p.x,mark.z+p.z),true);
}else console.log('SKIP LTAC 116 marshaller on regional terrain');
